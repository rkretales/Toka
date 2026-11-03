import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'

const control = 'mt-1 h-8 w-full rounded-sm border border-rule bg-paper px-2 aria-invalid:border-error'

type FieldProps = { label: string; errors?: string[]; hint?: string }

function Field({ label, errors, hint, children }: FieldProps & { children: (ids: { id: string; describedBy?: string }) => ReactNode }) {
  const id = useId()
  const messageId = `${id}-message`
  const message = errors?.[0] ?? hint
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {children({ id, describedBy: message ? messageId : undefined })}
      {message && (
        <p id={messageId} className={errors?.length ? 'mt-1 text-s-xs text-error' : 'mt-1 text-s-xs text-muted'}>
          {message}
        </p>
      )}
    </div>
  )
}

export function TextField({ label, errors, hint, ...input }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} errors={errors} hint={hint}>
      {({ id, describedBy }) => (
        <input id={id} aria-describedby={describedBy} aria-invalid={errors?.length ? true : undefined} className={control} {...input} />
      )}
    </Field>
  )
}

export function SelectField({ label, errors, hint, children, ...select }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} errors={errors} hint={hint}>
      {({ id, describedBy }) => (
        <select id={id} aria-describedby={describedBy} aria-invalid={errors?.length ? true : undefined} className={control} {...select}>
          {children}
        </select>
      )}
    </Field>
  )
}
