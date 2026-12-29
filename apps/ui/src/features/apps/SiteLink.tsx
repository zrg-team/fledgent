import { ExternalLink } from 'lucide-react'

/** The page of whoever makes a tool or a program. */
export function SiteLink({ site }: { site: string }) {
  return (
    <a
      className="iconBtn small"
      href={'https://' + site}
      target="_blank"
      rel="noreferrer"
      aria-label={site}
      data-tip={site}
    >
      <ExternalLink />
    </a>
  )
}
