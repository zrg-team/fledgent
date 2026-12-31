/** The folder window of the system, as far as one needs it. Nothing in it comes from the visitor's computer. */
Fl.picker = (parent, mac) => {
  const { h, icon } = Fl.ui
  return new Promise((done) => {
    const { places } = Fl.computer
    let place = places[0],
      chosen = ''
    const list = h('div.osList', { role: 'listbox', 'aria-label': 'Folders' }),
      side = h('nav.osSide', { 'aria-label': 'Places' }),
      path = h('div.osPath'),
      name = h('output'),
      says = h('p.osSays', { role: 'status' }),
      go = h('button.go', { type: 'button', disabled: true, onclick: () => close(chosen) }, mac ? 'Open' : 'Select Folder')
    const old = document.activeElement
    function close(value) {
      back.remove()
      old?.focus?.()
      done(value)
    }
    function pick(item, el) {
      chosen = item[0]
      list.querySelectorAll('[aria-selected=true]').forEach((x) => x.setAttribute('aria-selected', 'false'))
      el.setAttribute('aria-selected', 'true')
      name.textContent = chosen
      says.textContent = item[2] ?? ''
      go.disabled = false
    }
    function show(next) {
      place = next
      chosen = name.textContent = says.textContent = ''
      go.disabled = true
      side.replaceChildren(
        h('small', 'Quick access'),
        ...places.map((p) => h('button', { type: 'button', 'aria-current': p === place || null, onclick: () => show(p) }, icon(p.icon), p.name)),
      )
      path.replaceChildren(icon('hard-drive'), icon('chevron-right'), 'you', icon('chevron-right'), place.name)
      list.replaceChildren(
        h('div.osHeads', { 'aria-hidden': 'true' }, h('span', 'Name'), h('span', 'Date modified'), h('span', 'Type')),
        ...place.list.map((item) =>
          h(
            'button.osItem',
            { type: 'button', role: 'option', 'aria-selected': 'false', onclick: (e) => pick(item, e.currentTarget), ondblclick: () => close(item[0]) },
            h('span', h('i.yellow'), h('span.cut', item[0])),
            h('span', item[1]),
            h('span', 'Folder'),
          ),
        ),
      )
      list.scrollTop = 0
    }
    const os = h(
      'div.os',
      { role: 'dialog', 'aria-label': 'Select a folder', 'aria-modal': 'true' },
      h('div.osBar', h('span', mac ? 'Choose a folder' : 'Select a folder'), h('button', { type: 'button', 'aria-label': 'Close', onclick: () => close() }, icon('x'))),
      side,
      h('div.osTools', path),
      list,
      h('div.osEnd', says, h('span', 'Folder:'), name, mac ? [h('button', { type: 'button', onclick: () => close() }, 'Cancel'), go] : [go, h('button', { type: 'button', onclick: () => close() }, 'Cancel')]),
    )
    const back = h('div.osBack', { onclick: (e) => e.target === back && close() }, os)
    back.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close()
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const all = [...list.querySelectorAll('.osItem')],
        next = all[all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)]
      if (next) {
        e.preventDefault()
        next.focus()
        next.click()
      }
    }
    show(place)
    parent.append(back)
    list.querySelector('.osItem').focus({ preventScroll: true })
  })
}
