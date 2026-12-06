/** Lower-case particles that belong to a family name: Jan de Vries is de Vries, never Vries. */
const particles = new Set(['de', 'den', 'der', 'des', 'du', 'la', 'le', 'van', 'von', 'zu', 'te', 'ten', 'ter', "'t", 'op', 'del', 'della', 'di', 'da', 'dos', 'das'])

/** The family name is what the floor calls a party by: its particles kept, a booking's trailing "family" dropped. */
export function familyName(guestName: string) {
  const parts = guestName.trim().split(/\s+/).filter(Boolean)
  if (parts.length > 1 && /^family$/i.test(parts.at(-1)!)) parts.pop()
  let start = Math.max(parts.length - 1, 0)
  while (start > 0 && particles.has(parts[start - 1])) start--
  return parts.slice(start).join(' ')
}
