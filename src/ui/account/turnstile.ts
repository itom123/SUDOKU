/** Cloudflare Turnstile, the check that the shared identity service asks for at sign-in. The script is loaded when the sheet opens, never before. */
const SOURCE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
/** The shared identity service's key; its widget accepts our host. */
export const SITE_KEY = '0x4AAAAAAG6-qNz8Qh34-9zc'

export interface Options {
  sitekey: string
  theme: 'light' | 'dark'
  language: string
  size: 'flexible'
  /** A form field of its own is not needed: the token goes out with our own request. */
  'response-field': false
  callback(token: string): void
  'expired-callback'(): void
  /** True keeps the widget from writing the error to the console. */
  'error-callback'(code: string): boolean
  'unsupported-callback'(): void
  'before-interactive-callback'(): void
}
export interface Turnstile { render(element: HTMLElement, options: Options): string | undefined; reset(widget: string): void; remove(widget: string): void }
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<Turnstile> | undefined
/** Rejects when a blocker or the network keeps the script away. Another call then tries again. */
export function loadTurnstile(patience = 12_000): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((ready, failed) => {
    const script = document.createElement('script')
    const give = () => { clearTimeout(timer); if (window.turnstile) ready(window.turnstile); else { script.remove(); failed(new Error('Turnstile is blocked')) } }
    const timer = setTimeout(give, patience)
    Object.assign(script, { src: SOURCE, async: true, onload: give, onerror: give })
    document.head.append(script)
  }).catch(error => { loading = undefined; throw error })
  return loading
}
