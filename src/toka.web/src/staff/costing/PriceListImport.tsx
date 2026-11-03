import { useId, type ChangeEvent } from 'react'
import { ApiProblem } from '../../app/api'
import { useImportPriceList } from './costingApi'

/** Uploads a supplier CSV (name, price_per_unit, effective_from) and says plainly what it did. */
export function PriceListImport() {
  const inputId = useId()
  const upload = useImportPriceList()

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) void file.text().then((csv) => upload.mutate(csv))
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
    : upload.error instanceof ApiProblem
      ? upload.error.title
      : ''

  return (
    <div className="flex flex-wrap items-center gap-3">
      <label htmlFor={inputId} className="font-medium">
        Import supplier price list (CSV)
      </label>
      <input id={inputId} type="file" accept=".csv,text/csv" onChange={choose} className="text-s-xs file:mr-2 file:h-8 file:rounded-sm file:border file:border-rule file:bg-paper file:px-3" />
      <p role="status" className="w-full text-s-xs text-muted">
        {upload.isPending ? 'Importing…' : summary}
      </p>
    </div>
  )
}
