<template>
  <main class="screen ranking">
    <h1 class="sr-only">{{ t('rank.title') }}</h1>
    <PlayerCard v-if="chosen" :key="chosen" :row="chosenRow" :card="cards.get(chosen) ?? null" :mine="ownRow" :mine-card="ownRow ? cards.get(ownRow.id) ?? null : null" :trouble="cardTrouble" :from="from" @close="close" @compare="ownRow && askCard(ownRow.id)" />
    <div class="ranking-page" :data-foot="foot ? '' : undefined">
      <!-- One large thing on the axis, and what it is under it: the rank, without a rank the score, and where nothing is known of the player, words. -->
      <section class="ranking-reading" :style="{ '--signs': reading.big.length }">
        <p class="sr-only">{{ reading.spoken }}</p>
        <p v-if="reading.words" class="ranking-said" aria-hidden="true">{{ reading.words }}</p>
        <div v-else class="ranking-number" :data-solid="reading.share === undefined || undefined" aria-hidden="true"><strong class="ink-big" :style="bearings(reading.big)"><GlitchValue v-if="reading.share === undefined" :value="reading.big" /><Gauge v-else :value="reading.big" :shares="[reading.share]" /></strong></div>
        <p v-if="reading.under" class="ranking-under" aria-hidden="true">{{ reading.under }}</p>
        <p v-for="twin in twins" :key="twin.side" class="ranking-twin" :data-side="twin.side"><b><GlitchValue :value="twin.value" /></b><span>{{ twin.word }}</span></p>
      </section>
      <Segments v-model="span" class="ranking-spans" :label="t('rank.spans')" :options="spans" bare><template #default="{ option }"><span class="ranking-span">{{ option.label }}<small>{{ option.note }}</small></span></template></Segments>
      <List ref="list" :lines="lines" :span="shown" :board="board" :coming="!isHere(span)" :notes="notes" />
      <component :is="foot.href ? 'a' : 'button'" v-if="foot && 'act' in foot" class="ranking-act ink-button" data-foot :type="foot.href ? undefined : 'button'" :href="foot.href" @click="foot.go?.()">{{ foot.act }}</component>
      <p v-else-if="foot" class="ranking-line" role="status">{{ foot.line }}<button v-if="foot.go" type="button" class="text-button" @click="foot.go">{{ t('retry') }}</button></p>
    </div>
  </main>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { STAGES, dailyBoard } from '../../data/boards.ts'
import { dailyId } from '../../game/campaign.ts'
import { parTime } from '../../game/score.ts'
import { listed, t } from '../../i18n/index.ts'
import { rankingApi, type RankingRefusal, type RankRow, type Span } from '../../net/ranking.ts'
import { clock } from '../app/format.ts'
import { go, route } from '../app/router.ts'
import { askSignIn, session, sheet } from '../app/session.ts'
import GlitchValue from '../brand/GlitchValue.vue'
import { today } from '../level/days.ts'
import Gauge from '../micro/Gauge.vue'
import Segments from '../motion/Segments.vue'
import { bearings } from '../parts/bearing.ts'
import { ask, askCard, cards, heard, trouble } from '../ranking/answers.ts'
import { deviceRow, weekOf } from '../ranking/device.ts'
import List, { type Line } from '../ranking/List.vue'
import { startOutbox, waiting } from '../ranking/outbox.ts'
import PlayerCard from '../ranking/PlayerCard.vue'
import { ownRank } from '../ranking/standing.ts'
import type { Marks } from '../ranking/tape.ts'
import { recall, remember } from '../ranking/view.ts'
import { inWords, nameOf, number, playing, timeAt, timeOf } from '../ranking/words.ts'

const SPANS: readonly Span[] = ['day', 'week', 'all'], WEEK = 7 * 86_400_000
/** The span that was looked at last; at first the whole time. */
const span = ref(SPANS.find(one => one === recall('span')) ?? 'all')
watch(span, now => remember('span', now))
/** Each span with what it counts. */
const spans = computed(() => {
  const ends = heard.week?.value.until ?? weekOf(Date.now()) + WEEK
  const notes = { day: inWords(Date.parse(`${today.value}T12:00:00`), { day: 'numeric', month: 'short' }), week: t('rank.ends', { when: `${inWords(ends, { weekday: 'short' })} ${timeAt(ends)}` }), all: t('rank.rowBoards', { n: STAGES.length }) }
  return SPANS.map(value => ({ value, label: t(`rank.${value}`), note: notes[value] }))
})
/** The board of today: its par in seconds, and how many digits it asks for. Both are 0 where there is no board, and `day` says for which day that is known. */
const board = shallowRef({ day: '', par: 0, digits: 0 })
watch(today, async day => {
  const file = await dailyBoard(day).catch(() => null)
  if (day === today.value) board.value = { day, par: file ? parTime(file.effort) / 1000 : 0, digits: file ? [...file.givens].filter(sign => sign === '.').length : 0 }
}, { immediate: true })

/* ----- what is known */
const guest = computed(() => !session.player)
const isHere = (one: Span): boolean => (one !== 'day' || board.value.day === today.value) && (guest.value || Boolean(heard[one] ?? trouble.value))
/** The span that stands on the page. As long as the ranking of the chosen one is not here, it is the one before. */
const shown = ref(span.value), here = computed(() => isHere(shown.value))
watch(() => [span.value, isHere(span.value)] as const, ([one, is]) => { if (is) shown.value = one })
const ranking = computed(() => (guest.value ? undefined : heard[shown.value]?.value)), rows = computed(() => ranking.value?.rows ?? [])
const own = computed(() => (guest.value ? deviceRow(shown.value, today.value, '') : rows.value.find(row => row.me))), ranked = computed(() => !guest.value && Boolean(own.value?.boards))
/** Nobody else stands in the ranking, or nobody knows who. Then the campaign itself is the picture, with one's own runs in it. */
const lone = computed(() => here.value && !rows.value.some(row => row.boards && !row.me))
const lines = computed((): Line[] => {
  const mine = own.value
  if (!here.value) return []
  if (lone.value) return [{ key: mine?.id || 'me', rank: String(mine?.rank ?? ''), row: mine, lone: true, bare: !ranked.value, ...(mine && (guest.value || ranked.value) && { href: '/record', spoken: spokenOf(mine) }) }]
  return rows.value.map((row, i): Line => {
    const plays = row.me && !row.boards && shown.value === 'day'
    return { key: row.id, rank: row.boards ? String(row.rank) : '–', row, lead: i === 0, plays, href: plays ? `/play/${dailyId(today.value)}` : row.me ? '/record' : `/ranking#${encodeURIComponent(row.id)}`, spoken: spokenOf(row, plays) }
  })
})
function spokenOf(row: RankRow, plays = false): string {
  const now = row.now ? [t('rank.rowNow', { board: playing(row.now) })] : []
  if (!row.boards) return listed(nameOf(row), t('rank.unranked'), ...now, plays ? t('rank.playDay') : '')
  return listed(guest.value ? listed(nameOf(row), t('rank.score', { n: number(row.score) })) : t('rank.row', { rank: row.rank, name: nameOf(row), score: number(row.score) }), shown.value === 'day' ? t('rank.rowDay', { time: clock(timeOf(row)) }) : t('rank.rowBoards', { n: row.boards }), ...now)
}

/* ----- the reading */
const around = computed(() => { const at = rows.value.findIndex(row => row.me); return { ahead: rows.value[at - 1], behind: at < 0 ? undefined : rows.value[at + 1] } })
/** How far the player has come from the one behind to the one ahead. The leader is full. */
const climbed = computed(() => {
  const { ahead, behind } = around.value, low = behind?.score ?? 0
  return own.value && ahead && ahead.score > low ? (own.value.score - low) / (ahead.score - low) : 1
})
/** `share`: how full the number stands. A score has none unless it is 0: its commas hang under the line, where no vessel reaches. */
interface Reading { big: string; share?: number; under?: string; words?: string; spoken: string }
const reading = computed((): Reading => {
  const mine = own.value
  if (mine && ranked.value) { const big = String(mine.rank), under = t('rank.of', { n: number(ranking.value!.of) }); return { big, share: climbed.value, under, spoken: `${t('rank.card', { n: big })} ${under}` } }
  if (mine) {
    const big = number(mine.score), under = guest.value ? listed(t('rank.onDevice'), t('rank.rowBoards', { n: mine.boards })) : listed(t('rank.points'), lone.value ? '' : t('rank.unranked'))
    return { big, ...(!mine.score && { share: 0 }), under, spoken: listed(t('rank.unranked'), t('rank.score', { n: big }), guest.value ? under : '') }
  }
  // Nothing is known of the player, and this says why. While the answer is on its way, his rank stands there as it was heard last.
  const words = ranking.value ? t('rank.unranked') : here.value ? t(trouble.value === 'offline' ? 'rank.offline' : trouble.value === 'signed_out' ? 'refused.signed_out' : 'rank.failed') : ''
  if (words || shown.value !== 'all' || !ownRank.value) return { big: '', words, spoken: words }
  return { big: String(ownRank.value), share: 0, spoken: t('rank.card', { n: ownRank.value }) }
})
const twins = computed(() => {
  const mine = own.value, { ahead, behind } = around.value
  if (!mine || !ranked.value) return []
  return [{ side: 'left', value: number(mine.score), word: t('rank.points') }, ahead ? { side: 'right', value: number(ahead.score - mine.score), word: t('rank.toNext', { n: ahead.rank }) }
    : behind?.boards ? { side: 'right', value: number(mine.score - behind.score), word: t('rank.lead') }
      : { side: 'right', value: number(mine.boards), word: t('rank.boards', { n: mine.boards }) }]
})

/* ----- one act or one line at the foot, and in the free corner of the picture why nobody stands there */
type Foot = { act: string; go?: () => void; href?: string } | { line: string; go?: () => void }
/** What waits to be counted. Whoever has played as a guest finds his boards in his account, but not here. */
const later = computed(() => (waiting.value ? t('rank.waiting', { n: waiting.value }) : ranking.value && !ranked.value && session.records.size ? t('rank.fromNow') : ''))
const foot = computed((): Foot | null => {
  if (guest.value) return { act: t('rank.signIn'), go: askSignIn }
  if (trouble.value === 'signed_out' || session.sync === 'signed-out') return { act: t('signInAgain'), go: askSignIn }
  if (ranking.value && !ranking.value.mine.shown) return { act: t('rank.join'), go: join }
  if (trouble.value === 'offline') return ranking.value ? { line: t('rank.offlineAt', { time: timeAt(heard[shown.value]!.at) }) } : null // it comes back by itself, and the reading says so
  if (trouble.value) return ranking.value ? { line: t('rank.failed'), go: look } : { act: t('retry'), go: look }
  // A ranking without anybody invites the player to be the first.
  const next = shown.value === 'day' ? dailyId(today.value) : session.next
  if (lone.value && !ranked.value && next) return { act: t(shown.value === 'day' ? 'rank.playDay' : 'hub.play'), href: `/play/${next}` }
  return later.value ? { line: later.value } : null
})
const notes = computed(() => (ranking.value && lone.value ? [t(`rank.empty.${shown.value}`), later.value].filter(Boolean) : []))
async function join() {
  const answer = await rankingApi.show({ shown: true, name: ranking.value?.mine.name ?? null, player: session.player?.id })
  if (answer.ok) look(); else trouble.value = answer.code
}

/* ----- asking: at once, for each span, and every half minute as long as somebody looks */
const look = (): void => { if (!document.hidden) void ask(span.value) }
watch(() => [span.value, session.player?.id, today.value], look, { immediate: true })
watch(() => session.sync === 'signed-out', over => { if (!over) look() })
watch(waiting, (now, before) => { if (now < before) look() })
// In the settings the player may have changed his name or left the ranking.
watch(sheet, open => { if (!open) look() })
let beat: ReturnType<typeof setInterval> | undefined
onMounted(() => { startOutbox(); beat = setInterval(look, 30_000); window.addEventListener('online', look); document.addEventListener('visibilitychange', look) })
onBeforeUnmount(() => { clearInterval(beat); window.removeEventListener('online', look); document.removeEventListener('visibilitychange', look) })

/* ----- the card of a player: its address is /ranking#id, so the way back is that of the browser */
const list = useTemplateRef('list')
const idHere = (): string => { try { return session.player ? decodeURIComponent(location.hash.slice(1)) : '' } catch { return '' } }
const chosen = ref(idHere()), cardTrouble = ref<RankingRefusal | null>(null), from = shallowRef<Marks | null>(null)
const ownRow = computed(() => heard.all?.value.rows.find(row => row.me) ?? null)
const chosenRow = computed(() => cards.get(chosen.value) ?? heard.all?.value.rows.find(row => row.id === chosen.value) ?? null)
let came = false
watch(route, to => { if (to.page === 'ranking') { chosen.value = idHere(); came = Boolean(chosen.value) } })
watch(chosen, async (id, before) => {
  cardTrouble.value = null
  if (id) {
    if (!before) from.value = list.value?.leave(id) ?? null
    if (!heard.all) void ask('all')
    void askCard(id).then(code => { if (chosen.value === id) cardTrouble.value = code })
    return
  }
  if (!before) return
  await nextTick()
  list.value!.back(before)
}, { immediate: true })
watch(() => session.player, now => { if (!now) chosen.value = '' })
function close() { if (came) history.back(); else go('/ranking', { replace: true }) }
</script>
<style>
.ranking { container-type: size; }
/* Behind a card the list is not there, from the moment the card is put in: it has the whole room when it is measured. */
.player-card + .ranking-page.ranking-page { display: none; }
.ranking-page { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.ranking-page > * { flex: none; }
/* The act at the foot goes on under the bar of the phone. Without one the last row ends above it. */
.ranking-page:not([data-foot]) { padding-bottom: env(safe-area-inset-bottom); }
/* The reading. It belongs to the list and not to the marks, so it stands closer to that. The number keeps its place whatever it is: a rank as high as the room, a score smaller,
   because its commas hang down, and both not wider than the page. */
.ranking-reading { --size: clamp(72px, 14cqh, 120px); --beside: 104px; --head: 32px; position: relative; display: grid; grid-template-rows: round(var(--size) * 0.73, 1px) 14px; justify-items: center; row-gap: 12px; padding: var(--head) 16px 12px; }
@container (max-height: 640px) { .ranking-reading { --head: 24px; } }
.ranking-number { display: grid; place-content: center; height: 100%; font-size: min(var(--size), (100cqw - 2 * var(--beside)) / var(--signs) / 0.54); line-height: 0.73; }
.ranking-number[data-solid] { font-size: min(var(--size) * 0.8, (100cqw - 32px) / var(--signs) / 0.54); }
/* Its box is exactly as high as the digits, whatever the browser makes of the height of their font. So all numbers of the reading begin on one line. */
.ranking-number > .ink-big { text-box: trim-both cap alphabetic; }
.ranking-twin > b { text-box: trim-start cap alphabetic; }
/* The digits of a vessel are drawn by their outline. The two colours of the glitch would show through them and fill them. */
.ranking .gauge-part .glitch-value > span:last-child { text-shadow: none; }
.ranking-said { grid-row: 1 / 3; align-self: center; max-width: 30ch; font-size: 20px; line-height: 28px; font-weight: 600; text-align: center; text-wrap: balance; }
.ranking-under, .ranking-twin > span, .ranking-span > small { font-size: 11px; line-height: 14px; font-weight: 400; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.ranking-under { grid-row: 2; white-space: nowrap; }
.ranking-twin { position: absolute; top: var(--head); display: grid; gap: 4px; }
.ranking-twin > b { font-size: 20px; line-height: 20px; font-weight: 600; }
.ranking-twin[data-side='left'] { left: 16px; }
.ranking-twin[data-side='right'] { right: 16px; text-align: right; }
.ranking-spans.segments { display: grid; }
.ranking-spans .segments-field { min-height: 44px; padding: 0 4px; line-height: 18px; }
.ranking-span { display: grid; justify-items: center; }
/* A hair of paper stands between the act and the ink in the picture. */
.ranking-page > .ranking-act { margin-top: 2px; }
.ranking-line { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: calc(44px + env(safe-area-inset-bottom)); padding: 0 16px env(safe-area-inset-bottom); font-size: 11px; line-height: 14px; text-wrap: balance; }
.ranking-line > button { flex: none; }
/* Wide: the reading left on its own, the tapes right of it. The margins are those of the instrument, so that nothing moves aside when a card opens. */
@container (min-aspect-ratio: 6 / 5) {
  .ranking-page { --margin: clamp(24px, round(down, 4.5cqw, 16px), 96px); --read: clamp(176px, 21cqw, 320px); display: grid; grid-template: 44px 24px minmax(0, 1fr) auto / max(var(--margin), env(safe-area-inset-left)) var(--read) minmax(0, 1fr) max(var(--margin), env(safe-area-inset-right)); padding-top: 12px; }
  .ranking-page > * { grid-column: 3; }
  /* The number stands in the middle of the height, whatever stands under it. */
  .ranking-reading { --size: min(148px, 34cqh); grid-column: 2; grid-row: 1 / -1; grid-template-rows: 1fr round(var(--size) * 0.73, 1px) auto auto 1fr; justify-items: start; row-gap: 0; padding: 0; }
  .ranking-number { grid-row: 2; justify-content: start; font-size: min(var(--size), (var(--read) - 24px) / var(--signs) / 0.54); }
  .ranking-number[data-solid] { font-size: min(var(--size) * 0.8, (var(--read) - 24px) / var(--signs) / 0.54); }
  /* Its ink stands over the ink of the words. */
  .ranking-number > .ink-big { margin-inline: calc(var(--before, 0) * -1em) 0; }
  .ranking-said { grid-row: 2 / 4; max-width: calc(var(--read) - 24px); text-align: left; }
  .ranking-under { grid-row: 3; margin-top: 16px; }
  .ranking-twin[data-side] { position: static; grid-row: 4; margin-top: 24px; text-align: left; }
  .ranking-twin[data-side='right'] { grid-row: 5; align-self: start; }
  /* As wide as half the list, or as its words need. */
  .ranking-spans.segments { width: max(50%, min(100%, 372px)); }
}
@container (min-aspect-ratio: 6 / 5) and (max-height: 360px) { .ranking-under { margin-top: 12px; } .ranking-twin[data-side] { margin-top: 8px; } }
@media (forced-colors: active) { .ranking-span > small { color: inherit; } }
@media print { .ranking-page > :is(.ranking-act, .ranking-line) { display: none; } }
</style>
