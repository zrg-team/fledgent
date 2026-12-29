/** Short facts in one line. One that has no room is left out, so none is cut in the middle. */
export function Parts({ of }: { of: (string | number | false | undefined)[] }) {
  return (
    <small className="parts">
      {of.filter(Boolean).map((fact, i) => (
        <span key={i}>{(i ? ' · ' : '') + fact}</span>
      ))}
    </small>
  )
}
