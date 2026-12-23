import hljs from 'highlight.js'

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, char => HTML_ESCAPES[char]!)
}

const ESCAPABLE = String.raw`[\\{}\[\]*_+\-^~?!|#]`

/** Stand-ins for set-aside code blocks. URLs must stop here or block HTML would land in an attribute. */
const CODE_MARKS = String.raw`\uE002\uE003`

/** Markup whose contents must not be touched by text styles, tried left to right. */
const TOKENS = new RegExp([
  String.raw`(?<lineBreak>\\\\)`,
  String.raw`\\(?<escaped>${ESCAPABLE})`,
  String.raw`\{\{(?<mono>(?:\\.|[^\\\n{]|\{(?!\{))+?)\}\}(?!\})`,
  String.raw`\[(?:(?<linkText>[^\[\]|\n]+)\|)?(?<linkUrl>(?:https?:\/\/|mailto:|#)[^\]|\s${CODE_MARKS}]+)(?:\|[^\]\n]*)?\]`,
  String.raw`!(?<image>https?:\/\/[^\s!|${CODE_MARKS}]+)(?:\|[^!\n]*)?!`,
  String.raw`(?<url>https?:\/\/[^\s<>"{}|\\^\[\]${CODE_MARKS}]*[^\s<>"{}|\\^\[\].,;:!?)'*_${CODE_MARKS}])`,
].join('|'), 'gi')

/**
 * Plain markers only count at word edges, so snake_case and well-known stay literal.
 * Jira's editor writes braced markers such as {*}b{*}, which count anywhere.
 */
const TEXT_STYLES = ([
  ['*', 'strong'],
  ['_', 'em'],
  ['-', 'del'],
  ['+', 'ins'],
  ['^', 'sup'],
  ['~', 'sub'],
  ['??', 'cite'],
] as const).map(([marker, tag]) => {
  const delimiter = marker.replace(/./g, char => `\\x${char.charCodeAt(0).toString(16)}`)
  const open = String.raw`(?:\{${delimiter}\}|(?<![\p{L}\p{N}])${delimiter}(?=\S))`
  const close = String.raw`(?:\{${delimiter}\}|(?<=\S)${delimiter}(?![\p{L}\p{N}]))`
  return {
    pattern: new RegExp(String.raw`${open}([^${delimiter}\n]+?)${close}`, 'gu'),
    html: `<${tag}>$1</${tag}>`,
  }
})

const COLOR = /\{color:([^{}\n]*)\}((?:(?!\{color)[\s\S])*)\{color\}/g
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]+)$/i

function anchor(url: string, html: string): string {
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${html}</a>`
}

export function inline(text: string): string {
  return format(text, true)
}

/** `linkify` is off inside link text, since anchors cannot nest. */
function format(text: string, linkify: boolean): string {
  // Private-use characters mark where finished HTML goes back in.
  const finished: string[] = []
  const hold = (html: string) => `\uE000${finished.push(html) - 1}\uE001`

  let html = text.replace(/[\uE000\uE001]/g, '').replace(TOKENS, (match, ...args) => {
    const token = args.at(-1) as Record<string, string | undefined>
    if (token.lineBreak) return hold('<br>')
    if (token.escaped) return hold(escapeHtml(token.escaped))
    if (token.mono) {
      const code = token.mono.replace(new RegExp(String.raw`\\(${ESCAPABLE})`, 'g'), '$1')
      return hold(`<code>${escapeHtml(code)}</code>`)
    }
    if (token.image) return hold(`<img src="${escapeHtml(token.image)}" alt="">`)
    const url = token.linkUrl ?? token.url!
    const label = token.linkText ? format(token.linkText, false) : escapeHtml(url)
    return hold(linkify ? anchor(url, label) : label)
  })

  html = escapeHtml(html)
  for (const { pattern, html: replacement } of TEXT_STYLES) {
    html = html.replace(pattern, replacement)
  }
  html = html.replace(COLOR, (_, color: string, body: string) =>
    SAFE_COLOR.test(color) ? `<span style="color:${color}">${body}</span>` : body)

  return html.replace(/\uE000(\d+)\uE001/g, (_, index) => finished[Number(index)]!)
}

const VERBATIM = /(?<![\\{])\{(code|noformat)(?::([^{}\n]*))?\}([\s\S]*?)(?:\{\1\}(?!\})|$)/g
// A tag is not a macro when escaped, or when it is monospace such as {{quote}}.
const CONTAINER = /(?<![\\{])\{(quote|panel)(?::([^{}\n]*))?\}/g
const VERBATIM_MARK = /(\uE002\d+\uE003)/

const HEADING = /^\s*h([1-6])\.(?:\s+(.*))?$/
const RULE = /^\s*-{4,}\s*$/
const QUOTE_LINE = /^\s*bq\.\s+(.*)$/
const TABLE_ROW = /^\s*\|/
const ROW_END = /(?<!\\)\|\s*$/
const LIST_ITEM = /^\s*([*#]+|-)\s+(.*)$/
const BLOCK_STARTS = [HEADING, RULE, QUOTE_LINE, TABLE_ROW, LIST_ITEM]

/** Pipes inside escapes, monospace, links and image options do not end a cell. */
const CELL_PARTS = /\\.|\{\{(?:(?!\{\{).)*?\}\}|\[[^\[\]]*\]|!(?:https?:\/\/[^\s!|]+|[^\s!|]+\.\w+)\|[^!|]*!|(\|\|?)/g

/**
 * Render Jira wiki markup as HTML. Never throws on malformed markup:
 * unclosed blocks run to the end and unknown macros show as text.
 */
export function jiraToHtml(markup: string): string {
  // Code is set aside first so nothing else interprets its contents.
  const verbatim: string[] = []
  const text = markup
    .replace(/\r\n?/g, '\n')
    .replace(/[\uE002\uE003]/g, '')
    .replace(VERBATIM, (_, macro: string, params: string | undefined, body: string) => {
      const code = body.replace(/^[ \t]*\n/, '').trimEnd()
      const html = macro === 'code' ? highlight(code, params) : `<pre><code>${escapeHtml(code)}</code></pre>`
      return `\uE002${verbatim.push(html) - 1}\uE003`
    })

  return renderContainers(text).replace(/\uE002(\d+)\uE003/g, (_, index) => verbatim[Number(index)]!)
}

function macroParam(params: string | undefined, name: string): string | undefined {
  const prefix = `${name}=`
  return params?.split('|').find(param => param.startsWith(prefix))?.slice(prefix.length)
}

function highlight(code: string, params: string | undefined): string {
  const language = macroParam(params, 'language') ?? params?.split('|').find(param => !param.includes('='))
  if (!language || !hljs.getLanguage(language)) {
    return `<pre><code class="hljs">${escapeHtml(code)}</code></pre>`
  }
  return `<pre><code class="hljs ${language}">${hljs.highlight(code, { language }).value}</code></pre>`
}

/** Quotes and panels share one tag for open and close, so each ends at its next tag. */
function renderContainers(text: string): string {
  let html = ''
  let position = 0
  while (true) {
    const open = matchFrom(CONTAINER, text, position)
    if (!open) return html + renderLines(text.slice(position))

    html += renderLines(text.slice(position, open.index))
    const [tag, macro, params] = open
    const start = open.index + tag.length
    const close = matchFrom(new RegExp(String.raw`(?<![\\{])\{${macro}(:[^{}\n]*)?\}`, 'g'), text, start)
    const body = renderContainers(text.slice(start, close?.index))

    if (macro === 'quote') {
      html += `<blockquote>${body}</blockquote>`
    } else {
      const title = macroParam(params, 'title')
      html += `<aside class="panel">${title ? `<strong class="panel-title">${inline(title)}</strong>` : ''}${body}</aside>`
    }
    if (!close) return html
    // A tag with parameters opens the next block rather than closing this one.
    position = close[1] ? close.index : close.index + close[0].length
  }
}

function matchFrom(pattern: RegExp, text: string, position: number): RegExpExecArray | null {
  pattern.lastIndex = position
  return pattern.exec(text)
}

function renderLines(text: string): string {
  const lines = text.split('\n')
  let html = ''
  let index = 0

  const startsBlock = (line: string) => BLOCK_STARTS.some(pattern => pattern.test(line))
  /** Take following lines that are plain text, up to a blank line or new block. */
  const takeText = () => {
    const start = index
    while (index < lines.length && lines[index]!.trim() && !startsBlock(lines[index]!)) index++
    return lines.slice(start, index)
  }

  /** A cell may hold line breaks: the row then runs on to the line that ends with its closing pipe. */
  const takeRow = () => {
    const start = index++
    if (!ROW_END.test(lines[start]!)) {
      let end = index
      while (end < lines.length && lines[end]!.trim() && !TABLE_ROW.test(lines[end]!)) {
        if (ROW_END.test(lines[end++]!)) {
          index = end
          break
        }
      }
    }
    return lines.slice(start, index).join('\n')
  }

  while (index < lines.length) {
    const line = lines[index]!
    const heading = line.match(HEADING)
    const quote = line.match(QUOTE_LINE)
    if (!line.trim()) {
      index++
    } else if (heading) {
      html += `<h${heading[1]}>${inlineLines(heading[2] ?? '')}</h${heading[1]}>`
      index++
    } else if (RULE.test(line)) {
      html += '<hr>'
      index++
    } else if (quote) {
      html += `<blockquote>${renderParagraph(quote[1]!)}</blockquote>`
      index++
    } else if (TABLE_ROW.test(line)) {
      let rows = ''
      while (index < lines.length && TABLE_ROW.test(lines[index]!)) rows += renderRow(takeRow())
      html += `<table><tbody>${rows}</tbody></table>`
    } else if (LIST_ITEM.test(line)) {
      const items: ListItem[] = []
      let item: RegExpMatchArray | null
      while ((item = lines[index]?.match(LIST_ITEM) ?? null) && !RULE.test(lines[index]!)) {
        index++
        items.push({ markers: item[1]!, text: [item[2]!, ...takeText()].join('\n') })
      }
      html += renderList(items)
    } else {
      html += renderParagraph(takeText().join('\n'))
    }
  }
  return html
}

function inlineLines(text: string): string {
  return inline(text.trim()).replace(/\n*(\uE002\d+\uE003)\n*/g, '$1').replace(/\n/g, '<br>')
}

/** Code blocks cannot sit inside a paragraph, so they split it. */
function renderParagraph(text: string): string {
  return text.split(VERBATIM_MARK)
    .filter(part => part.trim())
    .map(part => VERBATIM_MARK.test(part) ? part : `<p>${inlineLines(part)}</p>`)
    .join('')
}

function renderRow(line: string): string {
  const row = line.trim()
  let html = ''
  let tag = ''
  let start = 0
  for (const match of row.matchAll(CELL_PARTS)) {
    const delimiter = match[1]
    if (!delimiter) continue
    if (tag) html += `<${tag}>${renderCell(row.slice(start, match.index))}</${tag}>`
    tag = delimiter === '||' ? 'th' : 'td'
    start = match.index + delimiter.length
  }
  // A trailing pipe closes the row; without one the last cell is still open.
  if (start < row.length) html += `<${tag}>${renderCell(row.slice(start))}</${tag}>`
  return `<tr>${html}</tr>`
}

function renderCell(text: string): string {
  const cell = text.trim()
  return cell.split('\n').some(line => LIST_ITEM.test(line)) ? renderLines(cell) : inlineLines(cell)
}

type ListItem = { markers: string; text: string }

function renderList(items: ListItem[]): string {
  const tagOf = (marker: string) => marker === '#' ? 'ol' : 'ul'
  let html = ''
  let open = ''
  const closeTo = (depth: number) => {
    while (open.length > depth) {
      html += `</li></${tagOf(open.at(-1)!)}>`
      open = open.slice(0, -1)
    }
  }

  for (const { markers, text } of items) {
    let shared = 0
    while (shared < markers.length && markers[shared] === open[shared]) shared++
    closeTo(shared)
    if (shared === markers.length) html += '</li><li>'
    for (const marker of markers.slice(shared)) html += `<${tagOf(marker)}><li>`
    open = markers
    html += inlineLines(text)
  }
  closeTo(0)
  return html
}
