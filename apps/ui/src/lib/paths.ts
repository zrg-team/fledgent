/** The last two parts of a path are enough to recognise a folder. */
export const shortPath = (folder: string) => {
  const parts = folder.split(/[\\/]/).filter(Boolean)
  return parts.length > 2 ? '…/' + parts.slice(-2).join('/') : folder
}
/** The name of a folder or a file. */
export const lastPart = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
