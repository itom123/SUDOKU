import { dateHere } from '../../game/records.ts'
import { t } from '../../i18n/index.ts'
import { exportFile, importFile } from '../app/session.ts'
import { toast } from '../app/toast.ts'

/** Hands all progress over as a file. */
export function saveFile(): void {
  const url = URL.createObjectURL(exportFile()), link = document.createElement('a')
  Object.assign(link, { href: url, download: `ag-sudoku-${dateHere(Date.now())}.json` }).click()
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
