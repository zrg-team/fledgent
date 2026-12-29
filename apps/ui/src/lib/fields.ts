/** Fields with letters, but not the one in which a terminal gets its keys. */
const fields = 'input:not([type=checkbox], [type=radio], [type=range], [type=file]), textarea'

/** Whether the keyboard is in a text field. The first Escape empties or leaves it, and no page. */
export const inField = ({ target }: Event) =>
  target instanceof Element && target.matches(fields) && !target.closest('.xterm')
