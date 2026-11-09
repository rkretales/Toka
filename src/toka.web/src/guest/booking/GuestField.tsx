import { CircleAlert } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export const guestControl = 'mt-1 h-11 w-full rounded-sm border border-rule bg-paper px-3 text-g-base aria-invalid:border-error'

/**
 * A labelled guest-site field with an optional hint, and an error beneath it with an icon (never
 * colour alone). `name` is the field's name in the API, so a form can match errors to it and move
 * focus to the first one.
 */
export function GuestField({ label, hint, error, errors, name, optional = false, children }: { label: string; hint?: string; error?: string; errors?: string[]; name?: string; /** Marked in the label, so a guest can tell what they may skip. */ optional?: boolean; children: (id: string, describedBy: string | undefined, invalid: boolean) => ReactNode }) {
  const { t } = useTranslation()
  const id = useId()
  const messageId = `${id}-message`
  const problem = error ?? errors?.[0]
  const message = problem ?? hint
  return (
    <div data-field={name}>
      <label id={`${id}-label`} htmlFor={id} className="block font-medium">
        {label}
        {optional && <span className="font-normal text-muted">{` (${t('form.optional')})`}</span>}
      </label>
      {children(id, message ? messageId : undefined, problem !== undefined)}
      {problem ? (
        <p id={messageId} className="mt-1 flex items-start gap-1.5 text-g-sm text-error">
          <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0" />
          {problem}
        </p>
      ) : (
        message && (
          <p id={messageId} className="mt-1 text-g-sm text-muted">
            {message}
          </p>
        )
      )}
    </div>
  )
}

/** The line above a form's submit button that says something needs fixing, with an icon. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex max-w-prose items-start gap-2 text-error">
      <CircleAlert size={18} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

