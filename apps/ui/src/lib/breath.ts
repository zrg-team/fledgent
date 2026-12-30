/** Work that takes longer than this is cut into parts, so the page can answer in between. */
export const slice = 5

/** Lets the browser draw and hear what somebody does. A timer would wait longer than that takes. */
export const breath = () =>
  new Promise<void>((go) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      go()
    }
    port2.postMessage(0)
  })
