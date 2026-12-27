/**
 * The way from the page to the worker that thinks. The board never waits for it: an answer is a promise. Where a browser
 * lets no worker start, the page thinks by itself.
 */
import type { Letter, Reply } from './brain.worker.ts'
import type { Answers, Ask, Questions } from './think.ts'

export type { Advice, Lead, Worth } from './think.ts'
export interface Brain { ask<A extends Ask>(ask: A, question: Questions[A]): Promise<Answers[A]> }

interface Waiting { letter: Letter; done: (answer: never) => void; failed: (error: Error) => void }

export function createBrain(open: () => Worker): Brain {
  const waiting = new Map<number, Waiting>()
  let worker: Worker | null | undefined, count = 0

  /** Null when no worker can be had, now and from now on. */
  function start(): Worker | null {
    if (worker !== undefined) return worker
    try {
      worker = open()
      worker.addEventListener('message', ({ data }: MessageEvent<Reply>) => {
        const own = waiting.get(data.id)
        waiting.delete(data.id)
        if ('failed' in data) own?.failed(new Error(data.failed)); else own?.done(data.answer as never)
      })
      // It could not be loaded or has broken: what still waits is worked out here
      worker.addEventListener('error', event => { event.preventDefault(); worker?.terminate(); worker = null; for (const own of [...waiting.values()]) void alone(own) })
    } catch { worker = null }
    return worker
  }
  async function alone({ letter: { id, ask, question }, done, failed }: Waiting): Promise<void> {
    waiting.delete(id)
    try { const { think } = await import('./think.ts'); done(think(ask, question as never) as never) } catch (error) { failed(error as Error) }
  }
  return {
    ask: (ask, question) => new Promise((done, failed) => {
      // Vue's own objects cannot be sent; these are plain already
      const own: Waiting = { letter: { id: ++count, ask, question }, done: done as (answer: never) => void, failed }, to = start()
      if (!to) { void alone(own); return }
      waiting.set(count, own)
      to.postMessage(own.letter)
    }),
  }
}
/** One worker for all boards of a visit. */
export const brain = createBrain(() => new Worker(new URL('./brain.worker.ts', import.meta.url), { type: 'module' }))
