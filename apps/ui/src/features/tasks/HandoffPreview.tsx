import { createElement, type ReactNode } from 'react'
import MarkdownIt, { type Token } from 'markdown-it'
import { Code } from '../../components/Code'
import { handoffText } from './model'

const md = new MarkdownIt({ html: false })

/** Render only Markdown structure. Never load images, insert HTML or pass
 * arbitrary attributes from a client's transcript to the page. */
export function handoffPreview(body: string) {
  const headings: string[] = []
  function render(tokens: Token[]) {
    let i = 0
    function group(): ReactNode[] {
      const out: ReactNode[] = []
      while (i < tokens.length) {
        const key = i
        const token = tokens[i++]
        const { type, tag, content, nesting } = token
        if (nesting === -1) break
        if (type === 'inline') out.push(render(token.children ?? []))
        else if (type === 'softbreak' || type === 'hardbreak') out.push(<br key={key} />)
        else if (type === 'hr') out.push(<hr key={key} />)
        else if (type === 'code_inline') out.push(<code key={key}>{content}</code>)
        else if (type === 'code_block' || type === 'fence')
          out.push(<Code key={key} text={content.trimEnd()} lang={token.info.split(/\s/)[0]} />)
        else if (type === 'image') out.push(content || token.attrGet('src'))
        else if (!nesting) out.push(content)
        else {
          const inner = tokens[i]
          const children = group()
          if (token.hidden) out.push(children)
          else if (type === 'link_open') {
            const href = String(token.attrGet('href') ?? '')
            out.push(
              /^https?:\/\//i.test(href) ? (
                <a key={key} href={href} title={href} target="_blank" rel="noreferrer">
                  {children}
                </a>
              ) : (
                <span key={key} title={href}>
                  {children}
                </span>
              ),
            )
          } else if (type === 'heading_open' && token.level === 0) {
            const label = inner.children?.map((t) => t.content).join('') || inner.content
            const index = headings.push(label) - 1
            out.push(createElement(tag, { key, 'data-section': index, tabIndex: -1 }, children))
          } else if (type === 'ordered_list_open')
            out.push(
              <ol key={key} start={Number(token.attrGet('start') ?? 1)}>
                {children}
              </ol>,
            )
          else if (type === 'table_open')
            out.push(
              <div className="ftReviewTable" key={key}>
                <table>{children}</table>
              </div>,
            )
          else out.push(createElement(tag, { key }, children))
        }
      }
      return out
    }
    return group()
  }
  const content = render(md.parse(handoffText(body), {}))
  return { content, headings }
}
