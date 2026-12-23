# Jira Preview page

Status: approved 2026-12-23

## Intent

Paste Jira wiki markup and see it rendered, next to the existing Markdown → Jira converter.

## Goals

- New page `jira.html`: markup input on the left, live rendered preview on the right.
- Hamburger menu on both pages: "Markdown → Jira" and "Jira Preview".
- The converter page keeps its current URL and behavior.

## Non-goals

- Jira → Markdown conversion.
- Matching Jira's own styling; the preview uses the app's dark theme.
- Resolving attachments, mentions or issue keys. They show as text.
- Changes to the `md2jira` CLI.

## Approaches

1. **Own renderer in `src/jira.ts` (chosen).** No new dependency, handles this app's exact output and half-typed markup. We own the edge cases.
2. **`@thornfe/jiramark`.** Closest npm fit, but throws on unclosed blocks, which breaks a live preview, and its README flags unresolved licensing provenance.
3. **Jira → Markdown → existing preview.** Least code, but loses colors and panels.

## Design

- `src/jira.ts` exports `jiraToHtml(markup: string): string`. Pure function, no DOM.
- Supported: headings, bold, italic, strikethrough, underline, superscript, subscript, citation, monospace, colors, links, images, nested and mixed lists, tables, `bq.`, `{quote}`, `{panel}`, `{code}` with highlight.js, `{noformat}`, horizontal rules, backslash escapes.
- Unknown macros show as plain text. Unclosed blocks never throw.
- All input is HTML-escaped. Only http, https, mailto and in-page anchor links become links; only http and https images load. Color values are validated before use in a style.
- Build and dev server each gain an entry for `jira.html`.

## Testing

Unit tests per markup type, plus unclosed blocks, escaping, unsafe URLs, and rendering the output of `convert()`. Existing tests stay green. Both pages checked in a build and on the dev server.
