/** What a board is called, and where the way out of it leads. */
import { computed } from 'vue'
import { levelText } from '../../data/levels.ts'
import type { Shape } from '../../engine/shape.ts'
import { dateOf, placeOf } from '../../game/campaign.ts'
import { pick, t } from '../../i18n/index.ts'
import { dayInWords, monthInWords, monthOf, strengthOf, today, weekdays } from '../level/days.ts'
import { zoneOf } from '../level/zone.ts'

/** `tier`: how hard a board is that belongs to no level, 1 to 9. */
export function namesOf(slot: string, { n }: Shape, tier = 1) {
  const place = placeOf(slot), date = dateOf(slot), size = `${n} × ${n}`
  /** On a phone two small lines: the id over the name of the level, or the day, or the size. */
  const id = computed(() => (place ? slot : date ? t('markDaily') : t('play.own')))
  const below = computed(() => (place ? pick(levelText(place.level).name) : date ? dayInWords(date) : size))
  return {
    place, size, id, below,
    /** On a wide window one large number, and the name over it. */
    big: place ? slot : date ? String(Number(date.slice(8))) : size,
    name: computed(() => (place ? below.value : date ? monthInWords(date) : t('play.own'))),
    rank: computed(() => (place ? pick(levelText(place.level).rank) : date ? weekdays.value[strengthOf(date) - 1]! : '')),
    zone: zoneOf(place?.level ?? tier),
    home: place ? `/level/${place.level}` : !date ? '/open' : monthOf(date) === monthOf(today.value) ? '/daily' : `/daily/${monthOf(date)}`,
  }
}
export type Names = ReturnType<typeof namesOf>
