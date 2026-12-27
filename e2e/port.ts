import { createServer } from 'node:net'

/** A port that nobody uses, between 20000 and 32000. */
export async function freePort(): Promise<number> {
  for (;;) {
    const port = 20_000 + Math.floor(Math.random() * 12_000)
    const free = await new Promise<boolean>(done => {
      const probe = createServer().once('error', () => done(false)).listen(port, 'localhost', () => probe.close(() => done(true)))
    })
    if (free) return port
  }
}
