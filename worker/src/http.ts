/** Every way the server can say no. The client owns the words. */
export type Refusal =
  | 'bad_request' | 'check_failed' | 'invalid_credentials' | 'signed_out' | 'forbidden' | 'not_found' | 'wrong_method'
  | 'invalid_code' | 'weak_password' | 'username_taken'
  | 'too_large' | 'wrong_type' | 'slow_down' | 'server_error' | 'library_offline'

type Fields = { [name: string]: string }

export const json = (body: unknown, status = 200, headers: Fields = {}): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } })
/** An answer that says no. It can be returned or thrown. */
export const refuse = (status: number, code: Refusal, headers?: Fields): Response => json({ error: { code } }, status, headers)

/** The bytes of a message, or null when there are more than `most`. The length that the sender claims is only a hint. */
export async function readBytes(message: Request | Response, most: number): Promise<Uint8Array | null> {
  if (Number(message.headers.get('Content-Length')) > most) return null
  const parts: Uint8Array[] = []
  let size = 0
  const reader = message.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > most) { await reader.cancel(); return null }
    parts.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const part of parts) { all.set(part, at); at += part.byteLength }
  return all
}
/** Undefined when the bytes are no JSON. The parser's own message is dropped on purpose: it quotes the text. */
export function parse(bytes: Uint8Array): unknown {
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) } catch { return undefined }
}

/** Refuses a write that another site could have sent. */
export function guard(request: Request, origin: string): void {
  if (request.headers.get('Origin') !== origin) throw refuse(403, 'forbidden')
  if (request.headers.get('Content-Type')?.split(';', 1)[0]!.trim().toLowerCase() !== 'application/json') throw refuse(415, 'wrong_type')
}
export async function readJson(request: Request, most: number): Promise<unknown> {
  const bytes = await readBytes(request, most).catch(() => { throw refuse(400, 'bad_request') }) // the sender broke off
  if (!bytes) throw refuse(413, 'too_large')
  const body = parse(bytes)
  if (body === undefined) throw refuse(400, 'bad_request')
  return body
}

/**
 * Browsers let only us set a `__Host-` name, but a sister site has two ways around that. One is a wide space of Unicode before
 * the name: so it has to match sign for sign, and `trim` must not be used. The other is a cookie without a name whose value
 * looks like ours: so when there are two, neither counts.
 */
export function cookieOf(request: Request, name: string): string | null {
  const [found, other] = (request.headers.get('Cookie') ?? '').matchAll(new RegExp(`(?:^|;) *${name}=([^; ]*)`, 'g'))
  return found && !other ? found[1]! : null
}
