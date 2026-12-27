import { think, type Ask, type Questions } from './think.ts'

export interface Letter { id: number; ask: Ask; question: Questions[Ask] }
export type Reply = { id: number; answer: unknown } | { id: number; failed: string }

self.addEventListener('message', ({ data: { id, ask, question } }: MessageEvent<Letter>) => {
  let reply: Reply
  try { reply = { id, answer: think(ask, question as never) } } catch (error) { reply = { id, failed: String(error) } }
  self.postMessage(reply)
})
