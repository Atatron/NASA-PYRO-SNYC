// A link to a file that the server works out.
import type { AnchorHTMLAttributes, MouseEvent } from 'react'
import { fileOfOwnArea } from '../globe/ownArea'

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }

/** `download` keeps the visitor on the page when the server refuses: the browser reports it in its list of downloads. */
export function FileLink({ href, onClick, ...rest }: Props) {
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (fileOfOwnArea(href)) e.preventDefault()
  }
  return <a {...rest} href={href} download onClick={go} />
}
