import '@fontsource-variable/instrument-sans'
import './style.css'
import Link from 'next/link'
import { LEVEL } from '@/lib/labels'
import { staff } from '@/lib/policy-system'
import { me } from '@/lib/session'
import { ActAs } from './forms'
import { Nav } from './nav'
export const metadata = {
  title: 'Tarnfield submissions',
  description: 'Submission intake and underwriting triage',
}
export const dynamic = 'force-dynamic'
export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await me()
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/" className="brand">
            <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="#fff" />
              <path d="M8 9h16v4h-6v11h-4V13H8z" fill="#1c2566" />
            </svg>
            Tarnfield submissions
          </Link>
          <Nav />
          <ActAs
            current={user.id}
            people={staff.map((s) => ({ id: s.id, label: `${s.name}, ${LEVEL[s.role].toLowerCase()}` }))}
          />
        </header>
        <main>{children}</main>
      </body>
    </html>
  )
}
