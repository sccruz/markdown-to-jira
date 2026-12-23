declare const document: {
  getElementById(id: string): {
    innerText: string
    addEventListener(event: string, fn: () => void): void
  }
}

/** Run `copy` when the page's copy button is clicked and briefly show how it went. */
export function onCopyClick(copy: () => Promise<void>) {
  const status = document.getElementById('copy_status')
  let clearStatus: ReturnType<typeof setTimeout> | undefined

  document.getElementById('copy').addEventListener('click', async () => {
    try {
      await copy()
      status.innerText = 'Copied!'
    } catch {
      status.innerText = 'Copy failed'
    }
    clearTimeout(clearStatus)
    clearStatus = setTimeout(() => { status.innerText = '' }, 1500)
  })
}
