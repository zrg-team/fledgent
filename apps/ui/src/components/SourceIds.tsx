/** The names under which sessions or lines of a file are kept. */
export function SourceIds({ ids }: { ids: string[] }) {
  return (
    <div className="refList">
      {ids.map((id) => (
        <code key={id}>{id}</code>
      ))}
    </div>
  )
}
