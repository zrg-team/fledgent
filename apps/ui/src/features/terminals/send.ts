import { terminal } from '../../services/api'

/** Clients take a pasted text as one piece, so that a new line does not send it too early. */
const pasted = (text: string) => `\x1b[200~${text.replace(/[^\P{Cc}\n]/gu, ' ')}\x1b[201~`
/** A client still puts the text in place when the Enter key comes at the same moment. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 180))

/** Gives a request to a session that runs, as if the user had typed it. */
export async function sendTo(id: string, text: string) {
  await terminal.write(id, pasted(text))
  await settle()
  await terminal.write(id, '\r')
}
