/** Compiled, never run: the real bindings of Cloudflare fit the small interfaces of src/env.ts. */
import type { D1Database, ExecutionContext, RateLimit } from '@cloudflare/workers-types'
import type { Context, Database, Limiter } from '../src/env.ts'

export const fits = (db: D1Database, limit: RateLimit, context: ExecutionContext): [Database, Limiter, Context] => [db, limit, context]
