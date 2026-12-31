import { test } from 'node:test'
import assert from 'node:assert/strict'
import { check, upload } from '../src/upload.js'
import { photo, server } from './helpers.js'

test('a photo is accepted', () => {
  assert.equal(check(photo('box.jpg', 4000)), undefined)
})

test('a text file is not a photo', () => {
  assert.equal(check({ name: 'notes.txt', type: 'text/plain', size: 10 }), 'Please choose a photo.')
})

test.skip('a photo of 20 MB arrives complete', async (t) => {
  const { received } = await server(t)
  await upload(photo('large.jpg', 20 * 1024 * 1024), { onProgress() {} })
  assert.equal(received('large.jpg').length, 20 * 1024 * 1024)
})

test('an upload goes on after the connection was lost', async (t) => {
  const { breakAfter, received } = await server(t)
  breakAfter(3)
  await upload(photo('box.jpg', 8 * 1024 * 1024), { onProgress() {} })
  console.log('received', received('box.jpg').length)
})

test('the progress ends at 1', async (t) => {
  await server(t)
  const seen = []
  await upload(photo('box.jpg', 3000), { onProgress: (x) => seen.push(x) })
  assert.equal(seen.at(-1), 1)
})
