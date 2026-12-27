import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Database, Result, Statement } from '../src/env.ts'

type Value = string | number | null
interface Bound extends Statement { sql: string; values: Value[] }

export interface LocalD1 extends Database {
  /** The SQLite below, for a look inside. */
  raw: DatabaseSync
  close(): void
}

const MIGRATIONS = new URL('../migrations/', import.meta.url)
/** Runs the migrations that this file has not seen yet. */
function migrate(raw: DatabaseSync): void {
  const names = readdirSync(MIGRATIONS).filter(name => name.endsWith('.sql')).sort()
  const { user_version: done } = raw.prepare('PRAGMA user_version').get() as { user_version: number }
  for (const name of names.slice(done)) raw.exec(readFileSync(new URL(name, MIGRATIONS), 'utf8'))
  raw.exec(`PRAGMA user_version = ${names.length}`)
}

/**
 * D1 over the SQLite of Node. As with the real one, every call takes a while (`pause`), a batch is one transaction,
 * and a wrong number of values is an error.
 */
export function openD1(file = ':memory:', pause: () => Promise<unknown> = () => Promise.resolve()): LocalD1 {
  const raw = new DatabaseSync(file)
  migrate(raw)

  function execute({ sql, values }: Bound): Result<never> {
    const wanted = Math.max(0, ...Array.from(sql.matchAll(/\?(\d+)/g), match => Number(match[1])))
    if (values.length !== wanted) throw new Error('D1_ERROR: Wrong number of parameter bindings for SQL query.')
    try {
      return { results: raw.prepare(sql).all(...values).map(row => ({ ...row })) as never[] }
    } catch (error) { throw new Error(`D1_ERROR: ${(error as Error).message}`) }
  }
  async function later<T>(work: () => T): Promise<T> {
    await pause()
    const result = work()
    await pause()
    return result
  }
  const statement = (sql: string, values: Value[]): Bound => ({
    sql, values,
    bind: (...next) => statement(sql, next),
    first: <Row>() => later(() => (execute(statement(sql, values)).results[0] ?? null) as Row | null),
    run: () => later(() => execute(statement(sql, values))),
  })
  return {
    raw,
    close: () => raw.close(),
    prepare: sql => statement(sql, []),
    batch: <Row>(statements: Statement[]) => later(() => {
      raw.exec('BEGIN IMMEDIATE')
      try {
        const results = statements.map(one => execute(one as Bound)) as Result<Row>[]
        raw.exec('COMMIT')
        return results
      } catch (error) { raw.exec('ROLLBACK'); throw error }
    }),
  }
}
