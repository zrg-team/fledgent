import type { ProjectHost } from '../../../ui/src/services/host'

// A detached document preserves the head and body without loading or executing project code.
// Every read is checked by the same Rust project boundary as the source viewer.
export const canPreview = (path: string) => /\.html?$/i.test(path)
export function preview(unavailable: string): ProjectHost['preview'] {
  return async (path, read) => {
    if (!canPreview(path)) throw Error(unavailable)
    const source = await read(path)
    if (source.cut) throw Error(unavailable)
    const page = document.implementation.createHTMLDocument()
    page.documentElement.innerHTML = source.text
    for (const tag of page.querySelectorAll('base,meta[http-equiv],iframe,object,embed')) tag.remove()
    const base = new URL(path.split('/').map(encodeURIComponent).join('/'), 'https://project.invalid/')
    const dependencies = new Map<string, Promise<string>>()
    for (const el of page.querySelectorAll('script[src],link[rel=stylesheet][href]')) {
      const script = el.localName === 'script'
      const attribute = script ? 'src' : 'href'
      const relative = el.getAttribute(attribute)!
      el.removeAttribute(attribute)
      const url = URL.parse(relative, base)
      if (!url || url.origin !== base.origin) continue
      const name = decodeURIComponent(url.pathname.slice(1))
      if (!(script ? /\.(js|mjs)$/i : /\.css$/i).test(name)) continue
      let data = dependencies.get(name)
      if (!data) {
        if (dependencies.size >= 32) throw Error(unavailable)
        data = read(name).then((file) => {
          if (file.cut) throw Error(unavailable)
          return (
            'data:' +
            (script ? 'text/javascript' : 'text/css') +
            ';charset=utf-8,' +
            encodeURIComponent(file.text)
          )
        })
        dependencies.set(name, data)
      }
      el.setAttribute(attribute, await data)
    }
    const policy =
      "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'"
    const meta = page.createElement('meta')
    meta.httpEquiv = 'Content-Security-Policy'
    meta.content = policy
    page.head.prepend(meta)
    // There is no URL for review messages or for opening outside the iframe.
    return { url: '', page: '<!doctype html>' + page.documentElement.outerHTML }
  }
}
