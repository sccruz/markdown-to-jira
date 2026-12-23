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

/** Markup whose contents must not be touched by text styles, tried left to right. */
const TOKENS = new RegExp([
  String.raw`(?<lineBreak>\\\\)`,
  String.raw`\\(?<escaped>${ESCAPABLE})`,
  String.raw`\{\{(?<mono>(?:\\.|[^\\\n{]|\{(?!\{))+?)\}\}(?!\})`,
  String.raw`\[(?:(?<linkText>[^\[\]|\n]+)\|)?(?<linkUrl>(?:https?:\/\/|mailto:|#)[^\]|\s]+)(?:\|[^\]\n]*)?\]`,
  String.raw`!(?<image>https?:\/\/[^\s!|]+)(?:\|[^!\n]*)?!`,
  String.raw`(?<url>https?:\/\/[^\s<>"{}|\\^\[\]]*[^\s<>"{}|\\^\[\].,;:!?)'*_])`,
].join('|'), 'gi')

/** Style markers only count at word edges, so snake_case and well-known stay literal. */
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
  const content = String.raw`(?=\S)([^${delimiter}\n]+)(?<=\S)`
  return {
    pattern: new RegExp(String.raw`(?<![\p{L}\p{N}])${delimiter}${content}${delimiter}(?![\p{L}\p{N}])`, 'gu'),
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
