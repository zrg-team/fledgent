/** Runs inside the website, so it can only use what is in here. */
function countWords() {
  const text = (document.querySelector('article, main') ?? document.body).innerText
  return text.split(/\s+/).filter(Boolean).length
}

const $ = (id) => document.getElementById(id)
const { speed = 220 } = await chrome.storage.local.get('speed')
$('speed').value = speed

let words = 0
function show() {
  const minutes = Math.max(1, Math.round(words / (Number($('speed').value) || 220)))
  $('time').textContent = `${minutes} min`
  $('about').textContent = `${words.toLocaleString()} words on this page`
}
$('speed').addEventListener('input', () => {
  chrome.storage.local.set({ speed: Number($('speed').value) || 220 })
  show()
})

try {
  // With activeTab a click on the icon is the permission, for this one page.
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: countWords,
  })
  words = result
  show()
} catch {
  // Chrome keeps extensions out of its own pages and of the store.
  $('time').textContent = 'Not here'
  $('about').textContent = 'Open an article first. This page can not be read.'
}
