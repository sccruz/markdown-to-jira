import * as test from "bun:test"
import { inline } from "./jira.ts"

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
