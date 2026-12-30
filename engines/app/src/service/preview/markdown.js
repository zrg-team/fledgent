// Local links work as ordinary links in a browser. Inside Fledgent the file tree, title,
// source editor and Ask agent must all follow a link to another file.
for (const link of document.querySelectorAll('article a[href]')) {
  const href = link.getAttribute('href')
  if (/^https?:/.test(href)) {
    link.target = '_blank'
  } else if (href.startsWith('/') && link.pathname === location.pathname) {
    link.href = link.hash || '#'
  } else if (href.startsWith('/') && parent !== window) {
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      parent.postMessage({ fledgent: { file: link.href } }, '*')
    })
  }
}
