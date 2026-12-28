import { locale } from '../../i18n/index.ts'

/**
 * Where the lines of a Chinese sentence may end. Chinese writes no space between its words, so a browser ends a line anywhere, also
 * inside a word (其他玩|家). Here a space without width stands between the words, and Sentence.vue lets a line end only there.
 * `word-break: keep-all` alone is no cure: Safari then finds no place at all in a sentence without spaces, and where a clause is longer
 * than the line every browser puts its comma at the start of the next one.
 */
export const PLACE = '\u200b'
/**
 * The dictionary of the browser knows the common words; of the others it leaves single signs. Such a sign holds on to what stands before
 * it (账·号, 候选·数, 225·个). What leads holds on to what follows: a number, a sign that points, the small words before a noun or a verb
 * (两·行, 同·一个, 在·那里, 可·删), a bracket, and every single sign at the start of a clause.
 */
const LEADS = /^[一二两三四五六七八九十几第这那哪该某每各本此同另在从由把被将与和或并且但若就都才也只不未已可必能要请再还则“‘《（(]$/
/** These hold on to both sides: 个 stands between a number and its noun. */
const JOINS = /^[个·×-]$/, MARK = /^\p{P}+$/u
/** Words of this game that the dictionary would cut in the wrong place, as in 盘|面上, and the initial of a name. */
const OWN = /(盘面|用户名|解题|交会|之和|相和|三十六|\b[A-Z]\.)/
let cutter: Intl.Segmenter | undefined
/** The sentence with its places. In the other languages, and in a browser without a dictionary, it stays as it is. */
export function byWords(sentence: string): string {
  if (locale.value !== 'zh' || !('Segmenter' in Intl)) return sentence
  cutter ??= new Intl.Segmenter('zh-Hans', { granularity: 'word' })
  let out = '', space = '', starts = true, leads = true
  const parts = sentence.split(OWN).flatMap((part, i) => (i % 2 ? part : Array.from(cutter!.segment(part), ({ segment }) => segment)))
  for (const segment of parts) {
    if (/^[\s\u200b]+$/.test(segment)) { space = segment.replace(PLACE, ''); continue }
    const single = segment.length === 1, joins = JOINS.test(segment), mark = MARK.test(segment) && !joins && !LEADS.test(segment)
    const ahead = single && !mark && !joins && (starts || LEADS.test(segment)), holds = leads || mark || (single && !ahead)
    out += (space ? (holds ? '\u00a0' : space) : holds ? '' : PLACE) + segment
    leads = joins || ahead; space = ''
    // A list goes on: 2、6 stays whole.
    starts = mark && segment !== '、'
  }
  return out + space
}
