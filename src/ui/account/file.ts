import { dateHere } from '../../game/records.ts'
import { t } from '../../i18n/index.ts'
import { exportFile, importFile } from '../app/session.ts'
import { toast } from '../app/toast.ts'

/** Hands all progress over as a file. A phone does that with a sheet of its own, which also works for a game with an icon: that has no list of downloads. */
export async function saveFile(): Promise<void> {
  const name = `ag-sudoku-${dateHere(Date.now())}.json`, file = new File([exportFile()], name, { type: 'application/json' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] }))
    try { await navigator.share({ files: [file] }); return } catch (error) { if ((error as DOMException).name === 'AbortError') return }
  const url = URL.createObjectURL(file), link = document.createElement('a')
  Object.assign(link, { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
/** Merges the file that the player has picked. */
export async function openFile(field: HTMLInputElement): Promise<void> {
  const file = field.files?.[0]
  field.value = '' // so that the same file can be picked once more
  if (!file) return
  const good = importFile(await file.text().catch(() => ''))
  toast(t(good ? 'fileAdded' : 'fileWrong'), { icon: good ? 'check' : 'exclamationTriangle' })
}
