/** What a board is called, and where the way out of it leads. */
import { computed } from 'vue'
import { levelText } from '../../data/levels.ts'
import type { Shape } from '../../engine/shape.ts'
import { dayOf, placeOf } from '../../game/campaign.ts'
import { listed, pick, t } from '../../i18n/index.ts'
import { dateInWords, dayInWords, dayNamed, monthInWords, today } from '../level/days.ts'
import { zoneOf } from '../level/zone.ts'

/** `tier`: how hard a board is that belongs to no level, 1 to 9. */
export function namesOf(slot: string, { n }: Shape, tier = 1) {
  const place = placeOf(slot), day = dayOf(slot), size = `${n} × ${n}`, level = () => t('days.level', { n: day!.rung })
  /** On a phone two small lines: the id over the name of the level, the day over how hard its board is, or a word over the size. */
  const id = computed(() => (place ? slot : day ? dayInWords(day.date) : t('play.own')))
  const below = computed(() => (place ? pick(levelText(place.level).name) : day ? level() : size))
  const rank = computed(() => (place ? pick(levelText(place.level).rank) : day ? level() : ''))
  return {
    place, size, id, below, rank,
    /** For the tab and for a screen reader. */
    title: computed(() => listed(day ? dayNamed(day.date) : id.value, below.value)),
    /** On a wide window one large number, and the name over it. */
    big: place ? slot : day ? String(Number(day.date.slice(8))) : size,
    name: computed(() => (place ? below.value : day ? monthInWords(day.date) : t('play.own'))),
    /** A sheet of paper lies about for longer than a day. */
    printed: computed(() => ({ id: day ? dateInWords(day.date) : id.value, name: below.value, rank: day ? '' : rank.value })),
    zone: zoneOf(place?.level ?? day?.rung ?? tier),
    home: place ? `/level/${place.level}` : !day ? '/open' : day.date === today.value ? '/daily' : `/daily/${day.date}`,
  }
}
export type Names = ReturnType<typeof namesOf>
