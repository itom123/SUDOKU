/** What stands in the place of the keys when the game has something to ask or to show: a sentence, and two acts. */
import { computed } from 'vue'
import { t, type Key } from '../../i18n/index.ts'
import { explain } from './explain.ts'
import type { Panel, Table } from './table.ts'

export interface Asked {
  /** `quiet` and `act` stand at the foot. Where both of them do something, `way` is the way out, under the sentence. */
  shows: { text: string; quiet: string; act: string; way?: string; name?: string; href?: string; steps?: number; thinking?: boolean; even?: boolean }
  quiet(): void
  act(): void
}
type Of<K extends Panel['is']> = Extract<Panel, { is: K }>
const ACCEPT: Readonly<Record<Of<'ask'>['what'], Key>> = { hint: 'ask.showHint', check: 'pause.check', fill: 'pause.fill', help: 'ask.accept' }

export function askedOn(table: Table) {
  const close = table.dismiss
  function hint(): Asked {
    const now = table.hint.value, step = table.step.value
    if (!now || !step) return { shows: { text: t(table.failed.value ? 'hint.failed' : 'hint.thinking'), quiet: t('close'), act: '', thinking: table.thinking.value, ...(!table.failed.value && { steps: 0 }) }, quiet: close, act() {} }
    const { stage } = now, { where, see, follow } = explain(step, table.shape, table.leadsOn.value), { technique } = step
    return {
      shows: {
        text: stage === 1 ? where : stage === 2 ? see : follow, steps: stage, quiet: t('close'), act: t(stage === 1 ? 'hint.what' : stage === 2 ? 'hint.follows' : table.leadsOn.value ? 'hint.goOn' : 'hint.do'),
        ...(stage > 1 && { name: t(`technique.${technique}`), href: `/lessons/${technique}` }),
      },
      quiet: close, act: () => table.more(),
    }
  }
  /** Wrong digits: go back to where there were none, see them, or look for them oneself. */
  const mend = (text: string): Asked => ({ shows: { text, quiet: t('check.back'), act: t('check.show'), way: t('check.self'), even: true }, quiet: () => table.mend('back'), act: () => table.mend('show') })
  return computed((): Asked | null => {
    const panel = table.panel.value
    switch (panel?.is) {
      case 'hint': return hint()
      case 'ask': return { shows: { text: t(`ask.${panel.what}`), quiet: t('ask.no'), act: t(ACCEPT[panel.what]) }, quiet: close, act: panel.go }
      case 'mode': return { shows: { text: t(`mode.down.${panel.mode}`), quiet: t('cancel'), act: t(`mode.${panel.mode}`) }, quiet: close, act: () => table.stepTo(panel.mode) }
      case 'fill': return { shows: { text: t('fill.ask'), quiet: t('fill.keep'), act: t('fill.replace'), way: t('ask.no'), even: true }, quiet: () => table.fill(true), act: () => table.fill(false) }
      case 'again': return { shows: { text: t('again.ask'), quiet: t('cancel'), act: t('pause.again') }, quiet: close, act: () => table.again() }
      case 'full': return mend(t('check.full'))
      case 'wrong': return mend(t('check.wrong', { n: panel.count }))
      case 'mistake': return mend(t('hint.mistake', { n: panel.count }))
      default: return null
    }
  })
}
