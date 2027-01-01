'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from './icons'

/** The two main pages. The one you are in is marked. */
export function Nav() {
  const path = usePathname(),
    records = path.startsWith('/records') || path.endsWith('/record')
  return (
    <nav aria-label="Main">
      <Link href="/" aria-current={records ? undefined : 'page'}>
        <Icon name="queue" /> Queue
      </Link>
      <Link href="/records" aria-current={records ? 'page' : undefined}>
        <Icon name="record" /> Records
      </Link>
    </nav>
  )
}
