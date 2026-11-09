/**
 * A translated line with a reference in it ("Quote TC-7KQ2"), where the reference never breaks at
 * its hyphen: the words around it wrap as usual, the reference stays whole.
 */
export function WithReference({ text, reference }: { text: (reference: string) => string; reference: string }) {
  const marker = '\u0000'
  const [before, after = ''] = text(marker).split(marker)
  return (
    <>
      {before}
      <span className="whitespace-nowrap">{reference}</span>
      {after}
    </>
  )
}
