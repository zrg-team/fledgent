/** The preview frame is untrusted. Only accept a project path for the normal Files API. */
export function projectLink(origin: string, href: unknown) {
  if (typeof href !== 'string' || !href.startsWith(origin + '/')) return
  try {
    const url = new URL(href)
    // Pages and PDFs have direct URLs. Other files have a viewer around them.
    const path = decodeURIComponent(url.pathname.replace(/^\/(?:__fledgent\/view\/)?/, ''))
    if (!path || /(^|\/)\.|[\\:\0]/.test(path) || path.startsWith('__fledgent/')) return
    return { path, previewHash: url.hash }
  } catch {
    return
  }
}
