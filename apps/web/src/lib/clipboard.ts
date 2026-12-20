/**
 * Copies text. The async Clipboard API only exists in secure contexts
 * (https, or localhost); a preview served over plain http on a LAN or
 * tailnet address has no `navigator.clipboard`, so fall back to the old
 * select-and-copy on a hidden textarea (inside the open dialog, if any).
 * Resolves false if neither works.
 */
export async function copyText(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Permission denied or not focused: try the fallback.
    }
  }
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '0'
  area.style.left = '0'
  area.style.opacity = '0'
  // A modal <dialog> makes everything outside it inert: a textarea in <body> can't be
  // focused or selected while one is open, so the copy silently fails. Put it inside the
  // top-most open dialog instead (the one the user clicked in).
  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]')
  const host = dialogs.length ? dialogs[dialogs.length - 1] : document.body
  host.appendChild(area)
  area.focus({ preventScroll: true })
  const selection = document.getSelection()
  const previous = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  area.select()
  area.setSelectionRange(0, text.length)
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  }
  area.remove()
  if (previous && selection) {
    selection.removeAllRanges()
    selection.addRange(previous)
  }
  return copied
}
