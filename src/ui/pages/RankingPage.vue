<template>
  <main class="screen ranking">
    <h1 class="sr-only">{{ t('rank.title') }}</h1>
    <PlayerCard v-if="chosen" :key="chosen" :row="chosenRow" :card="cards.get(chosen) ?? null" :mine="ownRow" :mine-card="ownRow ? cards.get(ownRow.id) ?? null : null" :trouble="cardTrouble" @close="close" @compare="ownRow && askCard(ownRow.id)" />
    <div class="ranking-page" :data-foot="foot ? '' : undefined" :data-player="guest ? undefined : ''">
      <!-- Where others are ranked the list has the large digits, and here stands one line under the choice. Else one large thing on the axis, and what it is under it: the rank, without a rank the score, and where nothing is known of the player, words. -->
      <section class="ranking-reading" :data-line="line || undefined" :style="{ '--signs': reading.big.length }">
        <p class="sr-only">{{ reading.spoken }}</p>
        <p v-if="reading.words" class="ranking-said" aria-hidden="true"><Sentence :text="reading.words" /></p>
        <div v-else-if="!line" class="ranking-number" :data-solid="reading.share === undefined || undefined" aria-hidden="true"><strong class="ink-big" :style="bearings(reading.big)"><GlitchValue v-if="reading.share === undefined" :value="reading.big" /><Gauge v-else :value="reading.big" :shares="[reading.share]" /></strong></div>
        <p v-if="reading.under" class="ranking-under" aria-hidden="true">{{ reading.under }}</p>
        <p v-for="twin in twins" :key="twin.side" class="ranking-twin" :data-side="twin.side"><b><GlitchValue :value="twin.value" /></b><span>{{ twin.word }}</span></p>
      </section>
      <Segments v-model="view" class="ranking-spans" :label="t('rank.spans')" :options="views" bare><template #default="{ option }"><span class="ranking-span">{{ option.label }}<small :data-short="option.exact ? '' : undefined">{{ option.note }}</small><small v-if="option.exact" class="ranking-exact">{{ option.exact }}</small></span></template></Segments>
      <List ref="list" :lines="lines" :view="shown" :podium="podium" :coming="shown !== view || !here" :notes="notes" />
      <component :is="foot.href ? 'a' : 'button'" v-if="foot && 'act' in foot" class="ranking-act ink-button" data-foot :type="foot.href ? undefined : 'button'" :href="foot.href" @click="foot.go?.()">{{ foot.act }}</component>
      <p v-else-if="foot" class="ranking-line" role="status"><Sentence :text="foot.line" /><button v-if="foot.go" type="button" class="text-button" @click="foot.go">{{ t('retry') }}</button></p>
    </div>
  </main>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { STAGES } from '../../data/boards.ts'
import { dayNumber, isOpen } from '../../data/days.ts'
import { dayId, dayOf, placeOf } from '../../game/campaign.ts'
import { listed, t } from '../../i18n/index.ts'
import type { RankingRefusal, RankRow } from '../../net/ranking.ts'
import { clock } from '../app/format.ts'
import { go, howCome, route, stepBack } from '../app/router.ts'
import { faceIn, isNameless, showAs } from '../account/appearance.ts'
import { askName, askSignIn, rungFor, session, sheet } from '../app/session.ts'
import { notice } from '../app/toast.ts'
import GlitchValue from '../brand/GlitchValue.vue'
import { today } from '../level/days.ts'
import Gauge from '../micro/Gauge.vue'
import Segments from '../motion/Segments.vue'
import { changePage } from '../motion/transition.ts'
import { bearings } from '../parts/bearing.ts'
import Sentence from '../parts/Sentence.vue'
import { ask, askCard, cards, heard, trouble } from '../ranking/answers.ts'
import { shareOf } from '../ranking/bar.ts'
import { deviceRow, weekOf } from '../ranking/device.ts'
import List, { type Line } from '../ranking/List.vue'
import { startOutbox, waiting } from '../ranking/outbox.ts'
import PlayerCard from '../ranking/PlayerCard.vue'
import { ownRank } from '../ranking/standing.ts'
import { VIEWS, dateIn, keepView, lastView, type View } from '../ranking/view.ts'
import { boardName, endOf, inWords, levelName, nameOf, number, playing, timeAt, timeOf } from '../ranking/words.ts'

const WEEK = 7 * 86_400_000
const view = ref(lastView()), now = ref(Date.now())
watch(view, keepView)
/** Each view with what it counts. Where there is room, the week says the hour of its end as well. */
const views = computed(() => {
  const inShort = (one: View) => inWords(Date.parse(`${dateIn(one)}T12:00:00`), { day: 'numeric', month: 'short' }), end = endOf(heard.week?.value.until ?? weekOf(now.value) + WEEK)
  // Yesterday goes on for the players whose clocks are behind.
  const notes: Record<View, string> = { yesterday: isOpen(dateIn('yesterday'), now.value) ? t('rank.open') : inShort('yesterday'), day: inShort('day'), week: t('rank.ends', end), all: t('rank.rowBoards', { n: STAGES.length }) }
  // Before the first day of all there was none.
  return VIEWS.filter(one => one !== 'yesterday' || dayNumber(dateIn(one)) >= 0).map(value => ({ value, label: t(`rank.${value}`), note: notes[value], ...(value === 'week' && { exact: t('rank.endsAt', end) }) }))
})

/* ----- what is known */
const guest = computed(() => !session.player)
const isHere = (one: View): boolean => guest.value || Boolean(heard[one] ?? trouble.value)
/** The view that stands on the page. As long as the ranking of the chosen one is not here, it is the one before. */
const shown = ref(view.value), here = computed(() => isHere(shown.value))
/**
 * The first choice is answered at once. However fast others follow, two pictures of the list stand so many ms apart: less than three in a second, as in the
 * instrument, so that nothing flashes, and each has arrived before the next one sets out. The block of the choice waits for nothing.
 */
const APART = 350
let changedAt = -APART, waits = 0
function show(): void {
  clearTimeout(waits)
  if (shown.value === view.value || !isHere(view.value)) return
  const ms = changedAt + APART - performance.now()
  if (ms > 0) { waits = window.setTimeout(show, ms); return }
  changedAt = performance.now()
  shown.value = view.value
}
watch(() => [view.value, isHere(view.value)], show)
onBeforeUnmount(() => clearTimeout(waits))
/** The day that is shown, or ''. `open`: runs still come in. `unplayed`: and one of the player's can be among them. */
const date = computed(() => dateIn(shown.value)), open = computed(() => isOpen(date.value, now.value)), unplayed = computed(() => open.value && !session.archive.played.has(date.value))
const ranking = computed(() => (guest.value ? undefined : heard[shown.value]?.value))
/** One's own row is always there. When a day is over and the row is still empty, it has nothing to say any more. */
const rows = computed(() => (ranking.value?.rows ?? []).filter(row => row.boards || !date.value || open.value))
const own = computed(() => (guest.value ? deviceRow(shown.value === 'yesterday' ? 'day' : shown.value, date.value, '') : ranking.value?.rows.find(row => row.me))), ranked = computed(() => !guest.value && Boolean(own.value?.boards))
/** Nobody else stands in the ranking, or nobody knows who. */
const lone = computed(() => here.value && !rows.value.some(row => row.boards && !row.me))
/** Others are ranked: then the list has the first three in large digits, and one thing dominates. */
const podium = computed(() => here.value && !guest.value && !lone.value)
/** One line is the whole reading. Before the first answer as well: nearly always others are ranked, and then nothing has to move. */
const line = computed(() => podium.value || (!guest.value && !here.value))
/** A board waits whose run would bring the player into this ranking: that of the day, or the next one of the campaign. And the way to it. */
const invited = computed(() => (date.value ? unplayed.value : Boolean(session.next)))
const offered = computed(() => rungFor(date.value).rung), toPlay = computed(() => (date.value ? { act: t(shown.value === 'yesterday' ? 'rank.play.yesterday' : 'rank.play.day'), href: `/play/${dayId(date.value, offered.value)}` } : { act: t('hub.play'), href: `/play/${session.next}` }))
/** On a day everybody has the board of his own level. Whoever has played none has the one that waits for him; when the day is over none does. */
const rungOf = (row?: RankRow): number | undefined => (!date.value ? undefined : row?.boards ? row.rung : open.value ? offered.value : undefined)
const cardOf = (row: RankRow): string => `/ranking#${encodeURIComponent(row.id)}`
const lines = computed((): Line[] => {
  const mine = own.value, first = rows.value[0]?.score ?? 0
  if (!here.value) return []
  if (lone.value) return [{ key: mine?.id || 'me', rank: ranked.value ? String(mine!.rank) : '–', row: mine, rung: rungOf(mine), ...(mine?.boards ? { share: 1, href: '/record', spoken: spokenOf(mine) } : { share: 0, bare: true }) }]
  return rows.value.map((row): Line => {
    const plays = row.me && !row.boards && invited.value
    return { key: row.id, rank: row.boards ? String(row.rank) : '–', row, share: shareOf(row.score, first), ...(row.me && row.boards && nextOf(row)), rung: rungOf(row), plays, ...(plays && !date.value && { board: session.next! }), href: plays ? toPlay.value.href : row.me ? '/record' : cardOf(row), spoken: spokenOf(row, plays) }
  })
})
/** How far it is to the next rank. The first one has nobody before him, and reads how far the second is behind. */
function nextOf(mine: RankRow): { next?: Line['next'] } {
  const at = rows.value.indexOf(mine), ahead = rows.value[at - 1], behind = rows.value[at + 1], other = ahead ?? behind
  if (!other?.boards) return {}
  const far = number(Math.abs(other.score - mine.score)), word = ahead ? t('rank.toNext', { n: ahead.rank }) : t('rank.lead')
  return { next: { far, word, href: cardOf(other), spoken: listed(`${far} ${word}`, nameOf(other)) } }
}
function spokenOf(row: RankRow, plays = false): string {
  const now = row.now ? [t('rank.rowNow', { board: playing(row.now) })] : []
  if (!row.boards) return listed(nameOf(row), t('rank.unranked'), ...now, plays ? listed(toPlay.value.act, date.value ? levelName(offered.value) : boardName(session.next!)) : '')
  return listed(guest.value ? listed(nameOf(row), t('rank.score', { n: number(row.score) })) : t('rank.row', { rank: row.rank, name: nameOf(row), score: number(row.score) }), ...(date.value ? [levelName(row.rung), t('rank.rowDay', { time: clock(timeOf(row)) })] : [t('rank.rowBoards', { n: row.boards })]), ...now)
}

/* ----- the reading */
/** `share`: how full the number stands. A score has none unless it is 0: its commas hang under the line, where no vessel reaches. */
interface Reading { big: string; share?: number; under?: string; words?: string; spoken: string }
const reading = computed((): Reading => {
  const mine = own.value
  if (mine && ranked.value) { const big = String(mine.rank), { of } = ranking.value!, under = podium.value ? t(date.value ? 'rank.playersDay' : 'rank.players', { n: of }) : t('rank.of', { n: number(of) }); return { big, share: 1, under, spoken: listed(t('rank.card', { n: big }), under) } }
  if (mine) {
    const big = number(mine.score), level = date.value && (mine.boards || unplayed.value) ? levelName(rungOf(mine)) : ''
    // One board is enough, and nobody has to guess that.
    const first = !guest.value && !date.value && invited.value ? t('rank.first') : ''
    const under = first ? first : podium.value ? t(date.value ? 'rank.playersDay' : 'rank.players', { n: ranking.value!.of - 1 }) : guest.value && (mine.boards || !date.value) ? listed(t('rank.onDevice'), level || t('rank.rowBoards', { n: mine.boards })) : listed(t('rank.points'), level, lone.value ? '' : t('rank.unranked'))
    return { big, ...(!mine.score && { share: 0 }), under, spoken: listed(t('rank.unranked'), t('rank.score', { n: big }), guest.value ? under : first || level) }
  }
  // Nothing is known of the player, and this says why. While the answer is on its way, his rank stands there as it was heard last.
  if (podium.value) { const under = t(date.value ? 'rank.playersDay' : 'rank.players', { n: ranking.value!.of }); return { big: '', under, spoken: listed(t('rank.unranked'), under) } }
  const words = ranking.value ? t('rank.unranked') : here.value ? t(trouble.value === 'offline' ? 'rank.offline' : trouble.value === 'signed_out' ? 'refused.signed_out' : 'rank.failed') : ''
  if (words || shown.value !== 'all' || !ownRank.value) return { big: '', words, spoken: words }
  const under = t('rank.card', { n: ownRank.value })
  return { big: '', under, spoken: under }
})
/** Of a player who is alone in the ranking. */
interface Twin { side: 'left' | 'right'; value: string; word: string }
const twins = computed((): Twin[] => {
  const mine = own.value
  if (!mine || !ranked.value || podium.value) return []
  return [{ side: 'left', value: number(mine.score), word: t('rank.points') }, date.value ? { side: 'right', value: mine.tempo.toFixed(2), word: t('rank.tempo') } : { side: 'right', value: number(mine.boards), word: t('rank.boards', { n: mine.boards }) }]
})

/* ----- one act or one line at the foot, and in the free corner of the picture why nobody stands there */
type Foot = { act: string; go?: () => void; href?: string } | { line: string; go?: () => void }
/** Boards that would count here, were they not played as a guest: they are in the account, but in no ranking. */
const uncounted = computed(() => Array.from(session.records.values()).some(({ stage, first }) => (date.value ? open.value && dayOf(stage)?.date === date.value : placeOf(stage) !== null && (shown.value === 'all' || first >= weekOf(now.value)))))
/** What waits to be counted, or what counts from now on. */
const later = computed(() => (waiting.value ? t('rank.waiting', { n: waiting.value }) : ranking.value && !ranked.value && uncounted.value ? t('rank.fromNow') : ''))
const foot = computed((): Foot | null => {
  // Before there is anything to compare there is something to play.
  if (guest.value) return unplayed.value ? toPlay.value : { act: t('rank.signIn'), go: askSignIn }
  if (trouble.value === 'signed_out' || session.sync === 'signed-out') return { act: t('signInAgain'), go: askSignIn }
  if (ranking.value && !ranking.value.mine.shown) return { act: t('rank.join'), go: join }
  if (trouble.value === 'offline') return ranking.value ? { line: t('rank.offlineAt', { time: timeAt(heard[shown.value]!.at) }) } : null // it comes back by itself, and the reading says so
  if (trouble.value) return ranking.value ? { line: t('rank.failed'), go: look } : { act: t('retry'), go: look }
  // A ranking without anybody invites the player to be the first.
  if (lone.value && !ranked.value && invited.value) return toPlay.value
  if (ranking.value && isNameless(faceIn(ranking.value))) return { act: t('rank.name'), go: askName }
  // What the picture says already is not said once more under it.
  return later.value && !notes.value.length ? { line: later.value } : null
})
/** The words in the picture where nobody is ranked. A player who is alone in the ranking has his own row there, and no words. Yesterday is not over yet as long as it is open: then somebody may still come. */
const notes = computed(() => (ranking.value && lone.value && !ranked.value ? [t(`rank.empty.${shown.value === 'yesterday' && open.value ? 'all' : shown.value}`), later.value].filter(Boolean) : []))
async function join() {
  const answer = await showAs({ shown: true, name: ranking.value?.mine.name ?? null }, session.player?.id)
  if (answer.ok) look(); else trouble.value = answer.code
}

/* ----- asking: at once, for each view, and every half minute as long as somebody looks */
function look(): void {
  if (document.hidden) return
  now.value = Date.now()
  void ask(view.value)
}
watch(() => [view.value, session.player?.id, today.value], look, { immediate: true })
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
const chosen = ref(idHere()), cardTrouble = ref<RankingRefusal | null>(null)
const ownRow = computed(() => heard.all?.value.rows.find(row => row.me) ?? null)
const chosenRow = computed(() => cards.get(chosen.value) ?? heard.all?.value.rows.find(row => row.id === chosen.value) ?? null)
/** `aim`: whose card stands here, or is on its way. The browser tells a way back twice, as a step in its history and as another hash, and one movement answers both. */
let came = false, aim = chosen.value
watch(route, to => { if (to.page === 'ranking') { came = Boolean(idHere()); void turn() } })
/** The card lies deeper than the list, and one takes the place of the other behind an edge, like two pages. */
async function turn(): Promise<void> {
  const id = idHere(), before = chosen.value, { drawn } = howCome()
  if (id === aim) return
  aim = id
  if (id && !before) list.value?.leave(id)
  await changePage(async () => {
    if (id !== aim) return // he has gone on meanwhile
    chosen.value = id
    await nextTick()
    if (!id) list.value?.back(before)
  }, drawn || (id && before) ? null : { way: id ? 'deeper' : 'back', parts: notice.value || document.querySelector('.sheet-room') ? [] : ['marks'] })
}
watch(chosen, id => {
  cardTrouble.value = null
  if (!id) return
  if (!heard.all) void ask('all')
  void askCard(id).then(code => { if (chosen.value === id) cardTrouble.value = code })
}, { immediate: true })
watch(() => session.player, now => { if (!now) aim = chosen.value = '' })
function close() { if (came) stepBack(); else go('/ranking', { replace: true }) }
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
.ranking-said { grid-row: 1 / 3; align-self: center; max-width: 30ch; font-size: 20px; line-height: 28px; font-weight: 600; text-align: center; text-wrap: balance; }
.ranking-under, .ranking-twin > span, .ranking-span > small { font-size: 11px; line-height: 14px; font-weight: 400; color: color-mix(in srgb, currentColor var(--ag-ink-3-share), transparent); }
.ranking-under { grid-row: 2; white-space: nowrap; }
.ranking-twin { position: absolute; top: var(--head); display: grid; gap: 4px; }
.ranking-twin > b { font-size: 20px; line-height: 20px; font-weight: 600; }
.ranking-twin[data-side='left'] { left: 16px; }
.ranking-twin[data-side='right'] { right: 16px; text-align: right; }
/* For a player the choice stands first. It keeps its place whatever a view has to say, or it would go away from under the finger. */
.ranking-page[data-player] > .ranking-spans { order: -1; margin-top: 12px; }
/* One line: how many they are, or what makes the player one of them. */
.ranking-reading[data-line] { display: block; min-height: 32px; padding: 12px 16px 4px; text-align: center; }
.ranking-spans.segments { display: grid; container-type: inline-size; }
.ranking-spans .segments-field { min-height: 44px; padding: 0 4px; line-height: 18px; }
.ranking-span { display: grid; justify-items: center; }
.ranking-span > .ranking-exact { display: none; }
@container (min-width: 440px) { .ranking-span > .ranking-exact { display: block; } .ranking-span > [data-short] { display: none; } }
/* On the narrowest phones the four English words stand as close as the ranks do, so that each keeps some air in its field. */
@container (max-width: 359px) { .segments-field > .ranking-span:lang(en) { letter-spacing: -0.04em; } .ranking-span > small { letter-spacing: 0; } }
/* A hair of paper stands between the act and the ink in the picture. */
.ranking-page > .ranking-act { margin-top: 2px; }
.ranking-line { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: calc(44px + env(safe-area-inset-bottom)); padding: 0 16px env(safe-area-inset-bottom); font-size: 11px; line-height: 14px; text-wrap: balance; }
.ranking-line > button { flex: none; }
/* Wide: the reading left on its own, the players right of it. The margins are those of the instrument, so that nothing moves aside when a card opens. */
@container (min-aspect-ratio: 6 / 5) {
  .ranking-page { --margin: clamp(24px, round(down, 4.5cqw, 16px), 96px); --read: clamp(176px, 21cqw, 320px); display: grid; grid-template: 44px 8px minmax(0, 1fr) auto /max(var(--margin), env(safe-area-inset-left)) var(--read) minmax(0, 1fr) max(var(--margin), env(safe-area-inset-right)); padding-top: 12px; }
  @supports not (width: round(33.3%, 1px)) { .ranking-page { --margin: clamp(24px, 4.5cqw, 96px); } }
  .ranking-page > * { grid-column: 3; }
  /* A player has the choice over the whole width. The line stands at the right end of it, and the list goes from wall to wall. */
  .ranking-page[data-player] > .ranking-reading { grid-row: 3 / -1; }
  .ranking-page:has(> [data-line]) { --read: 0px; }
  .ranking-page > .ranking-reading.ranking-reading[data-line] { grid-column: 3; grid-row: 1; display: block; min-height: 0; align-self: center; justify-self: end; padding: 0 16px 0 0; text-align: right; }
  .ranking-reading[data-line] > .ranking-under { max-width: none; margin: 0; white-space: nowrap; }
  /* The number stands in the middle of the height, whatever stands under it. */
  .ranking-reading { --size: min(148px, 34cqh); grid-column: 2; grid-row: 1 / -1; grid-template-rows: 1fr round(var(--size) * 0.73, 1px) auto auto 1fr; justify-items: start; row-gap: 0; padding: 0; }
  .ranking-number { grid-row: 2; justify-content: start; font-size: min(var(--size), (var(--read) - 24px) / var(--signs) / 0.54); }
  .ranking-number[data-solid] { font-size: min(var(--size) * 0.8, (var(--read) - 24px) / var(--signs) / 0.54); }
  /* Its ink stands over the ink of the words. */
  .ranking-number > .ink-big { margin-inline: calc(var(--before, 0) * -1em) 0; }
  .ranking-said { grid-row: 2 / 4; max-width: calc(var(--read) - 24px); text-align: left; }
  .ranking-under { grid-row: 3; max-width: calc(var(--read) - 24px); margin-top: 16px; white-space: normal; text-wrap: balance; }
  .ranking-twin[data-side] { position: static; grid-row: 4; margin-top: 24px; text-align: left; }
  .ranking-twin[data-side='right'] { grid-row: 5; align-self: start; }
  /* As wide as half the list, or as its words need. */
  .ranking-spans.segments { width: max(50%, min(100%, 480px)); }
  .ranking-page[data-player] > .ranking-spans { grid-column: 2 / 4; grid-row: 1; max-width: calc(100% - 264px); margin-top: 0; }
}
@container (min-aspect-ratio: 6 / 5) and (max-height: 360px) { .ranking-under, .ranking-twin[data-side] { margin-top: 12px; } }
@media (forced-colors: active) { .ranking-span > small { color: inherit; } }
@media print { .ranking-page > :is(.ranking-act, .ranking-line) { display: none; } }
</style>
