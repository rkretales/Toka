import { ApiProblem } from '../../app/api'

/** "Name (English)" → "name (English)"; an acronym ("VAT category") keeps its capitals. */
const lowerFirst = (label: string) => (/^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label)

/**
 * The framework's own validation text ("The En field is required.", "The field GrossPrice must be
 * between 0.01 and 100000.") names C# properties, not what the user sees; this says it in the
 * field's own words. A message the API wrote for people passes through unchanged.
 */
export function friendly(message: string, label: string) {
  const rules: [RegExp, (...parts: string[]) => string][] = [
    [/^The .+ field is required\.$/, () => `Enter the ${lowerFirst(label)}.`],
    [/^The field .+ must be between (\S+) and (\S+)\.$/, (low, high) => `Enter a number from ${low} to ${high}.`],
    [/is not a valid e-?mail address/i, () => 'Enter an email address like name@example.com.'],
    [/maximum length of '?(\d+)'?/, (most) => `Keep it to ${most} characters or fewer.`],
    [/minimum length of '?(\d+)'?/, (least) => `Enter at least ${least}.`],
    [/^The .+ field is not a valid /, () => `Check the ${lowerFirst(label)}.`],
    [/^The value '.*' is not valid/, () => `Check the ${lowerFirst(label)}.`],
  ]
  for (const [pattern, say] of rules) {
    const match = pattern.exec(message)
    if (match) return say(...match.slice(1))
  }
  return message
}

/** What to say above a form's button when the server refused: never a framework title, never a fault's text. */
export function staffProblem(error: unknown, fallback: string) {
  if (!(error instanceof ApiProblem)) return fallback
  if (error.code === 'validation.failed' || Object.keys(error.errors).length > 0) return 'Check the highlighted fields.'
  if (error.status >= 500 || error.code === 'request.unreadable') return 'That did not go through. Try again in a moment.'
  return error.title
}
