/**
 * Choices that belong to the window and not to the data, such as the language and the theme.
 * The local web UI gets a new port on every run, and localStorage is separate for each port.
 * A cookie is shared across ports. The desktop app relies on localStorage instead.
 */
export function saved(key: string): string | undefined {
  try {
    const cookie = document.cookie.split('; ').find((x) => x.startsWith(key + '='))
    return cookie?.slice(key.length + 1) || localStorage.getItem(key) || undefined
  } catch {
    // Storage can be blocked. The default applies.
    return undefined
  }
}

/** `value` has only letters, digits, - and _, so that a cookie can hold it as it is. */
export function save(key: string, value: string) {
  try {
    document.cookie = `${key}=${value}; path=/; max-age=31536000; samesite=strict`
    localStorage.setItem(key, value)
  } catch {
    // The choice still applies until the window closes.
  }
}
