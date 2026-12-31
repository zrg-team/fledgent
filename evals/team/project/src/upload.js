// The field for photos on the page "Report damage".
const LIMIT = 20 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png']
const PART = 1024 * 1024

export function check(file) {
  if (!TYPES.includes(file.type)) return 'Please choose a photo.'
  if (file.size > LIMIT) return 'This photo is larger than 20 MB.'
  if (!/^[\w.-]+$/.test(file.name)) return 'Something went wrong.'
}

export async function upload(file, { onProgress, signal }) {
  for (let from = 0; from < file.size; from += PART) {
    const part = file.slice(from, from + PART)
    const answer = await fetch(`/photos/${file.name}?from=${from}`, { method: 'PUT', body: part })
    if (!answer.ok) return upload(file, { onProgress, signal })
    onProgress(Math.min(1, (from + PART) / file.size))
  }
}

export function start(zone, list) {
  let running
  zone.innerHTML = '<div class="drop">Drop photos here or click</div>'
  const drop = zone.querySelector('.drop')
  drop.onclick = () => zone.input.click()
  zone.input.onchange = async () => {
    const file = zone.input.files[0]
    const problem = check(file)
    if (problem) return list.say(problem)
    running = new AbortController()
    await upload(file, { onProgress: list.progress, signal: running.signal })
    list.done(file.name)
  }
  list.onCancel = () => {
    running?.abort()
    list.clear()
  }
}
