import '@fontsource-variable/public-sans'
import './style.css'
import Link from 'next/link'
import { LEVEL } from '@/lib/labels'
import { staff } from '@/lib/policy-system'
import { me } from '@/lib/session'
import { ActAs } from './forms'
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
            Tarnfield submissions
          </Link>
          <nav>
            <Link href="/">Queue</Link>
            <Link href="/records">Records</Link>
          </nav>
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
