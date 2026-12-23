import { onCopyClick } from './copy-button'
import { jiraToHtml } from './jira'
declare const document: {
  getElementById(id: string): {
    value: string
    innerHTML: string
    innerText: string
    addEventListener(event: string, fn: () => void): void
  }
}
declare const navigator: {
  clipboard: { write(items: ClipboardItem[]): Promise<void> }
}
declare class ClipboardItem {
  constructor(items: Record<string, Blob>)
}
const input = document.getElementById('input')
const preview = document.getElementById('preview')

function render() {
  preview.innerHTML = jiraToHtml(input.value)
}

input.addEventListener('input', render)
render() // browsers restore textarea contents on reload

// Both formats, so rich editors keep the formatting and plain ones get clean text.
onCopyClick(() => navigator.clipboard.write([new ClipboardItem({
  'text/html': new Blob([preview.innerHTML], { type: 'text/html' }),
  'text/plain': new Blob([preview.innerText], { type: 'text/plain' }),
})]))
