import * as test from "bun:test"
import { convert } from "./convert.ts"
import { inline, jiraToHtml } from "./jira.ts"

const raw = String.raw
const link = (url: string, text = url) =>
  `<a href="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`

function rendersInline(cases: [input: string, expected: string][]) {
  for (const [input, expected] of cases) {
    test.expect(inline(input)).toEqual(expected)
  }
}

test.describe('inline', () => {
  test.it('should render text styles', () => {
    rendersInline([
      ['*b*', '<strong>b</strong>'],
      ['_i_', '<em>i</em>'],
      ['-s-', '<del>s</del>'],
      ['+u+', '<ins>u</ins>'],
      ['^p^', '<sup>p</sup>'],
      ['~b~', '<sub>b</sub>'],
      ['??c??', '<cite>c</cite>'],
    ])
  })

  test.it('should nest text styles in either order', () => {
    rendersInline([
      ['*_x_*', '<strong><em>x</em></strong>'],
      ['_*x*_', '<em><strong>x</strong></em>'],
    ])
  })

  test.it('should leave markup inside monospace alone', () => {
    rendersInline([
      ['{{a_b_c *x*}}', '<code>a_b_c *x*</code>'],
      ['{{{id}}}', '<code>{id}</code>'],
    ])
  })

  test.it('should render colors and drop invalid ones', () => {
    rendersInline([
      [raw`{color:#00875a}{{\{id\}}}{color}`, '<span style="color:#00875a"><code>{id}</code></span>'],
      ['{color:red}*b*{color}', '<span style="color:red"><strong>b</strong></span>'],
      ['{color:red;x:y}t{color}', 't'],
    ])
  })

  test.it('should honor backslash escapes and line breaks', () => {
    rendersInline([
      [raw`my\_\_key`, 'my__key'],
      [raw`\*b\*`, '*b*'],
      [raw`a\\b`, 'a<br>b'],
    ])
  })

  test.it('should render links without altering the URL', () => {
    const url = 'https://e.com/a_b_c'
    rendersInline([
      [`[T|${url}]`, link(url, 'T')],
      [`[*T*|${url}]`, link(url, '<strong>T</strong>')],
      [`[${url}|${url}|smart-link]`, link(url)],
      ['[https://e.com]', link('https://e.com')],
      ['see https://e.com/_a_/-b-/*c*/d.', `see ${link('https://e.com/_a_/-b-/*c*/d')}.`],
      ['[mail|mailto:a@e.com]', link('mailto:a@e.com', 'mail')],
    ])
  })

  test.it('should not link unsafe URLs', () => {
    test.expect(inline('[x|javascript:alert(1)]')).not.toContain('<a')
    test.expect(inline('!javascript:alert(1)!')).not.toContain('<img')
    test.expect(inline('[x|https://e.com/"onclick="alert(1)]')).not.toContain('"onclick')
  })

  test.it('should render remote images', () => {
    rendersInline([
      ['!https://e.com/a.png|width=100!', '<img src="https://e.com/a.png" alt="">'],
      ['!https://e.com/a.png!', '<img src="https://e.com/a.png" alt="">'],
    ])
  })

  test.it('should show unresolvable references and unknown macros as text', () => {
    for (const text of ['!shot.png!', '[~jdoe]', '[~jdoe] and [~amy]', '[^f.pdf]', '{unknown}']) {
      test.expect(inline(text)).toEqual(text)
    }
  })

  test.it('should escape HTML', () => {
    rendersInline([['<img onerror=x>', '&lt;img onerror=x&gt;']])
  })

  test.it('should leave markup characters in ordinary text alone', () => {
    for (const text of ['snake_case_name', 'well-known-fact', '2 * 3 * 4', 'a - b - c']) {
      test.expect(inline(text)).toEqual(text)
    }
  })
})

/** Compare structure only: whitespace between tags is not significant. */
const render = (...lines: string[]) => jiraToHtml(lines.join('\n')).replace(/>\s+</g, '><')
const count = (html: string, part: string) => html.split(part).length - 1

test.describe('jiraToHtml', () => {
  test.it('should render headings, paragraphs and rules', () => {
    test.expect(render('h2. Hi *x*')).toEqual('<h2>Hi <strong>x</strong></h2>')
    test.expect(render('a', 'b', '', 'c')).toEqual('<p>a<br>b</p><p>c</p>')
    test.expect(render('a', '----', 'b')).toEqual('<p>a</p><hr><p>b</p>')
  })

  test.it('should render nested and mixed lists', () => {
    test.expect(render('* a', '** b', '* c')).toEqual('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>')
    test.expect(render('# a', '#* b')).toEqual('<ol><li>a<ul><li>b</li></ul></li></ol>')
    test.expect(render('- a', '- b')).toEqual('<ul><li>a</li><li>b</li></ul>')
    test.expect(render('* a', '# b')).toEqual('<ul><li>a</li></ul><ol><li>b</li></ol>')
  })

  test.it('should keep continuation lines and code inside their list item', () => {
    test.expect(render('# a', 'more', '# b')).toEqual('<ol><li>a<br>more</li><li>b</li></ol>')
    test.expect(render('# a', '{noformat}', 'x', '{noformat}', '# b'))
      .toEqual('<ol><li>a<pre><code>x</code></pre></li><li>b</li></ol>')
  })

  test.it('should render tables with or without trailing pipes', () => {
    const expected = '<table><tbody><tr><th>H</th><th>I</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>'
    test.expect(render('||H||I||', '|1|2|')).toEqual(expected)
    test.expect(render('||H||I', '|1|2')).toEqual(expected)
  })

  test.it('should not split table cells on pipes inside markup', () => {
    const html = render('|[t|https://e.com]|{{a|b}}|!https://e.com/a.png|width=5!|' + raw`c\|d|`)
    test.expect(count(html, '<td>')).toEqual(4)
    test.expect(html).toContain('href="https://e.com"')
    test.expect(html).toContain('<code>a|b</code>')
    test.expect(html).toContain('<td>c|d</td>')
  })

  test.it('should render quotes', () => {
    const expected = '<blockquote><p>hi</p></blockquote>'
    test.expect(render('bq. hi')).toEqual(expected)
    test.expect(render('{quote}hi{quote}')).toEqual(expected)
  })

  test.it('should render panels', () => {
    test.expect(render('{panel:title=T|borderStyle=solid}', '* a', '{panel}'))
      .toEqual('<aside class="panel"><strong class="panel-title">T</strong><ul><li>a</li></ul></aside>')
    test.expect(render('{panel}', 'a', '{panel}')).toEqual('<aside class="panel"><p>a</p></aside>')
  })

  test.it('should highlight code using either language syntax', () => {
    for (const open of ['{code:language=java|theme=RDark}', '{code:java}']) {
      const html = render(open, 'int x;', '{code}')
      test.expect(html).toContain('<pre><code class="hljs java">')
      test.expect(html).toContain('hljs-type')
    }
    test.expect(render('{code:nope}', 'x', '{code}')).toEqual('<pre><code class="hljs">x</code></pre>')
  })

  test.it('should treat code and noformat contents literally', () => {
    const html = render('{code}', '{quote} *x* <b>', '', '  h1. y', '{code}')
    test.expect(html).toEqual('<pre><code class="hljs">{quote} *x* &lt;b&gt;\n\n  h1. y</code></pre>')
    test.expect(render('{noformat}*x*{noformat}')).toEqual('<pre><code>*x*</code></pre>')
  })

  test.it('should render code inside a quote', () => {
    test.expect(render('{quote}', '{code}', '{quote}', '{code}', '{quote}'))
      .toEqual('<blockquote><pre><code class="hljs">{quote}</code></pre></blockquote>')
  })

  test.it('should run unclosed blocks to the end', () => {
    test.expect(render('{code}', 'x')).toEqual('<pre><code class="hljs">x</code></pre>')
    test.expect(render('{quote}', 'x')).toEqual('<blockquote><p>x</p></blockquote>')
    test.expect(render('{panel}', 'x')).toEqual('<aside class="panel"><p>x</p></aside>')
    test.expect(render('')).toEqual('')
  })

  test.it('should not mistake monospace macro names for blocks', () => {
    for (const name of ['code', 'noformat', 'quote', 'panel']) {
      test.expect(render(`a {{${name}}} b`)).toEqual(`<p>a <code>${name}</code> b</p>`)
      test.expect(render(`{quote}{{${name}}}{quote}`)).toEqual(`<blockquote><p><code>${name}</code></p></blockquote>`)
    }
    test.expect(render('{code}', 'use {{code}} here', '{code}')).toContain('use {{code}} here</code>')
  })

  test.it('should treat CRLF like LF', () => {
    test.expect(jiraToHtml('h1. A\r\n\r\n* b\r\n* c')).toEqual(jiraToHtml('h1. A\n\n* b\n* c'))
  })

  test.it('should render the output of convert()', () => {
    const html = jiraToHtml(convert([
      '# Title', '', '**bold** and `{id}`', '', '- a', '  - b', '- c', '',
      '| H | I |', '|---|---|', '| 1 | 2 |', '', '```ts', 'const x = 1', '```',
    ].join('\n')))
    for (const part of [
      '<h1>Title</h1>', '<strong>bold</strong>', '<code>{id}</code>', '<ul><li>b</li></ul>',
      '<th>H</th>', '<td>2</td>', '<code class="hljs typescript">',
    ]) {
      test.expect(html).toContain(part)
    }
    for (const leftover of ['{code', '{color', '||']) {
      test.expect(html).not.toContain(leftover)
    }
  })

  test.it('should stay fast on large malformed input', () => {
    for (const piece of ['*a _b {{c [d|', '{color:red}', '{quote}', '{panel:title=a}', '{code:', '|a[b{{c']) {
      const start = performance.now()
      jiraToHtml(piece.repeat(5000))
      test.expect(performance.now() - start).toBeLessThan(1000)
    }
  })
})

test.describe('Jira editor and layout edge cases', () => {
  test.it('should keep code blocks out of URL attributes', () => {
    const code = '<pre><code class="hljs">x</code></pre>'
    const url = 'https://e.com/a'
    test.expect(render(`* ${url}{code}x{code}`)).toEqual(`<ul><li>${link(url)}${code}</li></ul>`)
    test.expect(render(`|${url}{code}x{code}|`)).toContain(`<td>${link(url)}${code}</td>`)
    test.expect(render(`h1. ${url}{code}x{code}`)).toEqual(`<h1>${link(url)}${code}</h1>`)
    for (const markup of [`* [t|${url}{code}x{code}]`, `* !${url}{code}x{code}!`]) {
      test.expect(render(markup)).not.toMatch(/(href|src)="[^"]*</)
    }
  })

  test.it('should render braced style markers, even inside words', () => {
    rendersInline([
      ['{*}Title{*}', '<strong>Title</strong>'],
      ['a{*}b{*}c', 'a<strong>b</strong>c'],
      ['*b{*}c', '<strong>b</strong>c'],
      ['a{*}b*', 'a<strong>b</strong>'],
      ['{*}{_}x{_}{*}', '<strong><em>x</em></strong>'],
      ['{-}s{-} {+}u{+}', '<del>s</del> <ins>u</ins>'],
    ])
  })

  test.it('should keep multi-line cells in one table', () => {
    test.expect(render('|a', 'b|c|', '|d|e|'))
      .toEqual('<table><tbody><tr><td>a<br>b</td><td>c</td></tr><tr><td>d</td><td>e</td></tr></tbody></table>')
    test.expect(render('|x|* a', '* b|'))
      .toEqual('<table><tbody><tr><td>x</td><td><ul><li>a</li><li>b</li></ul></td></tr></tbody></table>')
  })

  test.it('should end a table without trailing pipes at the next text line', () => {
    test.expect(render('|1|2', 'text'))
      .toEqual('<table><tbody><tr><td>1</td><td>2</td></tr></tbody></table><p>text</p>')
  })

  test.it('should not merge cells that contain exclamation marks', () => {
    test.expect(render('|x!=y|z!=w|')).toContain('<td>x!=y</td><td>z!=w</td>')
    test.expect(render('|!isActive|!isDeleted|')).toContain('<td>!isActive</td><td>!isDeleted</td>')
  })
})
