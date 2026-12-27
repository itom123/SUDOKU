/** The parts of Cloudflare that the server uses. They are named here, so that tests and the local server can stand in for them. */
export interface Result<Row> { results: Row[] }
export interface Statement {
  bind(...values: (string | number | null)[]): Statement
  first<Row>(): Promise<Row | null>
  run(): Promise<unknown>
}
export interface Database {
  prepare(sql: string): Statement
  /** One transaction: all statements in order, or none. */
  batch<Row>(statements: Statement[]): Promise<Result<Row>[]>
}
export interface Limiter { limit(options: { key: string }): Promise<{ success: boolean }> }
export interface Assets { fetch(request: Request): Promise<Response> }

export interface Env {
  DB: Database
  ASSETS: Assets
  /** Counts sign-ins by network. */
  SIGN_IN: Limiter
  /** Counts sign-ins by name, with more room than one network has: a stranger alone cannot use up the tries of a player. */
  SIGN_IN_NAME: Limiter
  /** Where the accounts live. */
  LIBRARY_ORIGIN: string
}
/** Work that may go on after the answer was sent. */
export interface Context { waitUntil(task: Promise<unknown>): void }
