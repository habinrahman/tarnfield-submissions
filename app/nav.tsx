'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from './icons'
import { Pending } from './pending'

/** The two main pages. The one you are in is marked. */
export function Nav() {
  const path = usePathname(),
    records = path.startsWith('/records') || path.endsWith('/record'),
    queue = !records && (path === '/' || path.startsWith('/s/'))
  return (
    <nav aria-label="Main">
      <Link href="/" aria-current={queue ? 'page' : undefined}>
        <Icon name="queue" /> Queue <Pending />
      </Link>
      <Link href="/records" aria-current={records ? 'page' : undefined}>
        <Icon name="record" /> Records <Pending />
      </Link>
    </nav>
  )
}
