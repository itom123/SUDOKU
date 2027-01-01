/**
 * The server of the tests: worker/test/dev.ts with as many players as there are tests, so that no test finds what another
 * one has left. `player-nameless-` has no display name, and then the service gives the user name in its place. Every name that begins with "player-" can sign in; its password is "password of" and the name.
 *   node e2e/serve.ts   E2E_PORT and E2E_DIST say where and what
 */
import { startDev } from '../worker/test/dev.ts'
import { send } from '../worker/test/fake-library.ts'

const { library, origin } = await startDev({ port: Number(process.env.E2E_PORT ?? 28788), dist: process.env.E2E_DIST ?? 'dist' })
library.instead.login = (_, response) => {
  const { identifier, password, turnstile_token } = JSON.parse(library.calls.at(-1)!.body) as { [field: string]: string }
  if (turnstile_token !== 'ok') return send(response, 400, { error: { code: 'invalid_request' } })
  if (!identifier?.startsWith('player-') || password !== `password of ${identifier}`) return send(response, 401, { error: { code: 'invalid_credentials' } })
  send(response, 200, { ok: true, role: 'reader', user: { id: identifier, username: identifier, displayName: identifier.startsWith('player-nameless-') ? identifier : 'Test Player', email: `${identifier}@example.org`, role: 'reader', status: 'active' } }, ['babel_session=open; Path=/; HttpOnly; Secure'])
}
console.log(`Tests on ${origin}`)
