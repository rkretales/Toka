import en from '../../locales/en.json'

const labels: Record<string, string> = en.allergen

/**
 * An allergen's English name as the guest menu prints it ("Soy", "Tree nuts"), not its API code
 * ("soybeans", "nuts"). The staff app is English only, so it reads the English strings directly.
 */
export const allergenLabel = (code: string) => labels[code] ?? code

/** A list of allergens for a table cell or summary line: "Fish, Soy". */
export const allergenList = (codes: readonly string[]) => codes.map(allergenLabel).join(', ')
