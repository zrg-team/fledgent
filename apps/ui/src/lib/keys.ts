export const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.userAgent)

/** A shortcut as it stands on the keyboard. */
export const keyName = (key: string) => (mac ? '⌘ ' : 'Ctrl ') + key
export const escapeKey = 'Esc'
export const tabKey = 'Tab'
/** Starts a new line where Enter alone sends the text. */
export const lineKey = (mac ? '⇧' : 'Shift') + ' ↵'
