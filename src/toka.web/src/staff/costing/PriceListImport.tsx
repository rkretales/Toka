import { Upload } from 'lucide-react'
import { useId, useState, type ChangeEvent } from 'react'
import { staffProblem } from '../ui/problems'
import { useImportPriceList } from './costingApi'

/**
 * Uploads a supplier CSV (name, price_per_unit, effective_from) and says plainly what it did.
 *
 * The file input stays a real one, so keyboards and screen readers get the browser's own control;
 * it is only hidden visually, behind a secondary button (its label) that shows its focus, and the
 * chosen file, once there is one, is named beside it.
 */
export function PriceListImport() {
  const inputId = useId()
  const hintId = useId()
  const upload = useImportPriceList()
  const [fileName, setFileName] = useState<string | null>(null)

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      setFileName(file.name)
      void file.text().then((csv) => upload.mutate(csv))
    }
    // Cleared, so choosing the same file again (after fixing it) imports it again.
    event.target.value = ''
  }

  const summary = upload.data
    ? [
        `${upload.data.imported} ${upload.data.imported === 1 ? 'price' : 'prices'} imported.`,
        upload.data.unknownIngredients.length > 0 ? `Not found: ${upload.data.unknownIngredients.join(', ')}.` : '',
        ...upload.data.invalidLines.map((l) => `Line ${l.line}: ${l.message}`),
      ]
        .filter(Boolean)
        .join(' ')
    : upload.isError
      ? staffProblem(upload.error, 'The price list could not be read.')
      : ''

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <input id={inputId} type="file" accept=".csv,text/csv" aria-describedby={hintId} onChange={choose} className="peer sr-only" />
      <label
        htmlFor={inputId}
        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm border border-field-edge px-3 hover:bg-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-shu"
      >
        <Upload size={16} strokeWidth={1.5} aria-hidden="true" />
        Import supplier price list (CSV)
      </label>
      {/* Nothing is said until a file is chosen: "No file chosen" read as the browser's own control. */}
      {fileName && <span className="min-w-0 truncate text-s-xs">{fileName}</span>}
      <p id={hintId} className="w-full text-s-xs text-muted">
        Columns: name, price_per_unit, effective_from.
      </p>
      <p role="status" className="w-full text-s-xs text-muted empty:hidden">
        {upload.isPending ? 'Importing…' : summary}
      </p>
    </div>
  )
}
