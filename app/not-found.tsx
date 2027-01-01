import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="page missing">
      <h1>We could not find that page</h1>
      <p>The address may be wrong, or that file does not exist.</p>
      <Link href="/" className="button">
        Go to the queue
      </Link>
    </div>
  )
}
