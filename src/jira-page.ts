import { jiraToHtml } from './jira'
declare const document: {
  getElementById(id: string): {
    value: string
    innerHTML: string
    addEventListener(event: string, fn: () => void): void
  }
}
const input = document.getElementById('input')
const preview = document.getElementById('preview')

function render() {
  preview.innerHTML = jiraToHtml(input.value)
}

input.addEventListener('input', render)
render() // browsers restore textarea contents on reload
