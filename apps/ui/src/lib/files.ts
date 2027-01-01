/** A whole file as a data URL. */
export const dataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })

/** The files in the clipboard, unless it is text that was copied. */
export function pastedFiles(data: DataTransfer | null) {
  const files = [...(data?.files ?? [])],
    text = data?.getData('text/plain') ?? ''
  // A table brings a picture of itself along. macOS adds the name of a copied file as text.
  return text && !files.some((f) => text.includes(f.name)) ? [] : files
}
