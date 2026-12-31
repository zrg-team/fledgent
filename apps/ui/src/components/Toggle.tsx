export function Toggle({
  on,
  flip,
  label,
  disabled,
}: {
  on: boolean
  flip: React.MouseEventHandler<HTMLButtonElement>
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="switch"
      aria-label={label}
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={flip}
    >
      <span />
    </button>
  )
}
