/** Puts the keyboard into the terminal that is in use, if there is one on the page. */
export function focusTerminal() {
  document.querySelector<HTMLElement>('.tmPane[data-active="true"] .terminalBox textarea')?.focus()
}
