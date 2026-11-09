import { useId, type ReactNode } from 'react'

export const guestControl = 'mt-1 h-11 w-full rounded-sm border border-rule bg-paper px-3 text-g-base aria-invalid:border-error'

/** A labelled guest-site field with an optional hint and inline server error beneath it. */
export function GuestField({ label, hint, errors, children }: { label: string; hint?: string; errors?: string[]; children: (id: string, describedBy?: string) => ReactNode }) {
  const id = useId()
  const messageId = `${id}-message`
  const message = errors?.[0] ?? hint
  return (
    <div>
      <label id={`${id}-label`} htmlFor={id} className="block font-medium">
        {label}
      </label>
      {children(id, message ? messageId : undefined)}
      {message && (
        <p id={messageId} className={errors?.length ? 'mt-1 text-g-sm text-error' : 'mt-1 text-g-sm text-muted'}>
          {message}
        </p>
      )}
    </div>
  )
}
