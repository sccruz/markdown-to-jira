# Jira Preview Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a page that renders pasted Jira wiki markup live, with a hamburger menu to switch between it and the converter.

**Architecture:** `src/jira.ts` is a pure markup → HTML function: a line-based block parser that calls an inline formatter. `src/jira.html` and `src/jira-page.ts` wire it to a textarea and preview. The menu is static HTML using `<details>`, so it needs no JavaScript.

**Tech Stack:** Bun 1.5.0, TypeScript, highlight.js 11.9.0 (existing), `bun:test`

**Spec:** `docs/superpowers/specs/2026-12-23-jira-preview-design.md`

## Global Constraints

- No new dependencies. No changes to `src/convert.ts` or `cli.ts`.
- All input is HTML-escaped before it reaches the output.
- Links: `http:`, `https:`, `mailto:` and `#anchor` only. Images: `http:` and `https:` only. Anything else shows as text.
- Colors must match `/^(#[0-9a-f]{3,8}|[a-z]+)$/i`; otherwise drop the color and keep the text.
- Unknown macros show as plain text. Nothing throws on malformed input.
- Rendered HTML must not use `<div>` or `<section>`: `src/style.css` styles both globally. Panels use `<aside class="panel">`.

## Review Focus

- CRLF line endings from a Windows paste: render the same as LF (Task 2).
- Ordinary words with markup characters (`snake_case_name`, `well-known-fact`, `2 * 3 * 4`): stay literal (Task 1).
- URLs containing `_`, `-` or `*`: stay intact, not italicized (Task 1).
- A `[text|url]` link inside a table cell: its pipe does not split the cell (Task 2).
- A large paste with many unclosed markers: renders in under a second (Task 2).

---

### Task 1: Inline formatter

**Files:**
- Create: `src/jira.ts`
- Test: `src/jira.test.ts`

**Interfaces:**
- Produces: `inline(text: string): string` and `escapeHtml(text: string): string`, both exported from `src/jira.ts`.

- [ ] **Step 1: Write the failing tests**, one `test.it` per group:

| Input | Expected `inline()` output |
|---|---|
| `*b*` / `_i_` / `-s-` / `+u+` | `<strong>b</strong>` / `<em>i</em>` / `<del>s</del>` / `<ins>u</ins>` |
| `^p^` / `~b~` / `??c??` | `<sup>p</sup>` / `<sub>b</sub>` / `<cite>c</cite>` |
| `*_x_*` | `<strong><em>x</em></strong>` |
| `{{a_b_c *x*}}` | `<code>a_b_c *x*</code>` |
| `{color:#00875a}{{\{id\}}}{color}` | `<span style="color:#00875a"><code>{id}</code></span>` |
| `{color:red;x:y}t{color}` | `t` |
| `my\_\_key` | `my__key` |
| `[T\|https://e.com/a_b_c]` | `<a href="https://e.com/a_b_c" target="_blank" rel="noopener noreferrer">T</a>` |
| `[https://e.com]` and bare `https://e.com` | the same `<a>` form, with the URL as text |
| `[x\|javascript:alert(1)]` | contains no `<a` |
| `!https://e.com/a.png\|width=100!` | `<img src="https://e.com/a.png" alt="">` |
| `!shot.png!`, `[~jdoe]`, `[^f.pdf]`, `{unknown}` | unchanged text |
| `<img onerror=x>` | `&lt;img onerror=x&gt;` |
| `snake_case_name`, `well-known-fact`, `2 * 3 * 4` | unchanged |

(`\|` in this table is a plain `|` in the test.)

- [ ] **Step 2: Run** `bun test src/jira.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement** `escapeHtml` and `inline`.

Tokenize monospace, links, images, bare URLs and backslash escapes first, swapping each for a private-use placeholder so later rules can't touch its contents. Strip those placeholder characters from the raw input. Then escape HTML, apply the text styles, and restore placeholders. A style marker opens only at a non-word boundary followed by a non-space, and closes only after a non-space at a non-word boundary.

- [ ] **Step 4: Run** `bun test`. Expected: all pass, including the 12 existing tests.

- [ ] **Step 5: Commit** `feat: add Jira inline markup renderer`

### Task 2: Block renderer

**Files:**
- Modify: `src/jira.ts`
- Test: `src/jira.test.ts`

**Interfaces:**
- Consumes: `inline`, `escapeHtml` from Task 1; `convert(markdown: string): string` from `src/convert.ts` (tests only).
- Produces: `jiraToHtml(markup: string): string`

- [ ] **Step 1: Write the failing tests** (compare with whitespace between tags removed):

| Case | Input | Expected |
|---|---|---|
| Heading | `h2. Hi *x*` | `<h2>Hi <strong>x</strong></h2>` |
| Paragraphs | `a\nb\n\nc` | `<p>a<br>b</p><p>c</p>` |
| Rule | `----` | `<hr>` |
| Nested list | `* a\n** b\n* c` | `<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>` |
| Mixed list | `# a\n#* b` | `<ol><li>a<ul><li>b</li></ul></li></ol>` |
| Dash list | `- a\n- b` | `<ul><li>a</li><li>b</li></ul>` |
| Table | `\|\|H\|\|I\|\|\n\|1\|[t\|https://e.com]\|` | one `<tr>` with 2 `<th>`, one with 2 `<td>`, link intact |
| Table, no trailing pipe | `\|\|H\|\|I\n\|1\|2` | the same 2 × 2 shape |
| Quote | `bq. hi` and `{quote}hi{quote}` | `<blockquote><p>hi</p></blockquote>` |
| Panel | `{panel:title=T}\n* a\n{panel}` | `<aside class="panel"><strong class="panel-title">T</strong><ul><li>a</li></ul></aside>` |
| Code | `{code:language=java\|theme=RDark}` and `{code:java}` | both give `<pre><code class="hljs java">` |
| Code contents | `{quote}`, `*x*` and `<b>` inside `{code}` | literal and escaped; no `<blockquote>`, `<strong>` or `<b>` |
| Noformat | `{noformat}*x*{noformat}` | `<pre><code>*x*</code></pre>` |
| Unclosed | `{code}\nx`, `{quote}\nx`, `{panel}\nx` | no throw; block runs to the end and contains `x` |
| CRLF | `h1. A\r\n\r\nb` | same as the LF version |
| Round trip | `convert()` of a heading, bold, inline code `{id}`, nested list, table, quote and `ts` fence | contains the matching tags; no leftover `{code`, `{color` or `{quote}` |
| Large input | `'*a _b {{c [d\|'.repeat(5000)` | finishes in under 1000 ms |

- [ ] **Step 2: Run** `bun test src/jira.test.ts`. Expected: new tests FAIL, `jiraToHtml` not exported.

- [ ] **Step 3: Implement** `jiraToHtml`.

Normalize line endings, then walk the lines. Block macros match before line rules, may open and close on one line, and quote and panel bodies recurse through `jiraToHtml`. Accept leading whitespace before list markers, since `convert()` emits ` * item`. Highlight with `hljs.highlight` when `hljs.getLanguage` knows the language, otherwise escape.

- [ ] **Step 4: Run** `bun test` and `bunx tsc --noEmit`. Expected: all pass, exit 0.

- [ ] **Step 5: Commit** `feat: add Jira block markup renderer`

### Task 3: Page, menu and build wiring

**Files:**
- Create: `src/jira.html`, `src/jira-page.ts`
- Modify: `src/index.html`, `src/style.css`, `build.ts`, `serve.ts`, `README.md`, `CLAUDE.md`

**Interfaces:**
- Consumes: `jiraToHtml(markup: string): string` from `src/jira.ts`

- [ ] **Step 1: Create the page.** `src/jira.html` copies the `<head>` of `index.html` with title `Jira Preview` and script `jira-page.ts`. Body: `<body class="two-pane">`, the header below, `<textarea id="input" placeholder="Paste Jira markup here...">`, and `<div id="preview">`, each in a `<section>` as in `index.html`. `jira-page.ts` sets `preview.innerHTML = jiraToHtml(input.value)` on `input` and once on load, since browsers restore textarea contents.

- [ ] **Step 2: Add the header to both pages**, with `aria-current="page"` on the current page's link and `<h1>` text `Markdown → Jira` or `Jira Preview`:

```html
<header>
  <details class="menu">
    <summary aria-label="Menu">☰</summary>
    <nav>
      <a href="./">Markdown → Jira</a>
      <a href="jira.html">Jira Preview</a>
    </nav>
  </details>
  <h1>Jira Preview</h1>
</header>
```

- [ ] **Step 3: Style it.** The body grid gains an `auto` header row spanning all columns, with panes filling the remaining height instead of `100vh`. `.two-pane` has 2 columns. The menu overlays the panes. Add dark-theme styles for `.panel`, `.panel-title`, tables and blockquotes. Keep a visible keyboard focus outline on the menu.

- [ ] **Step 4: Wire it up.** Add `src/jira.html` to `entrypoints` in `build.ts` and a `"/jira.html"` route in `serve.ts`.

- [ ] **Step 5: Verify.** `bun test`, `bunx tsc --noEmit` and `bun build.ts` pass; `dist/index.html` and `dist/jira.html` both exist. Run `bun --hot serve.ts` and check in a browser: the menu switches pages both ways, pasted markup renders, the converter still works, and neither page scrolls as a whole.

- [ ] **Step 6: Document** the page in `README.md` and the new files in `CLAUDE.md`.

- [ ] **Step 7: Commit** `feat: add Jira preview page and navigation menu`
