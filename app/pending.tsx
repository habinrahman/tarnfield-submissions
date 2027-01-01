'use client'
import { useLinkStatus } from 'next/link'

/** A thin line across the top of the screen while something loads. */
export const LoadingLine = () => (
  <span className="loading" role="status">
    <span className="sr">Loading</span>
  </span>
)
/** Shows the line from a click until the next page is ready. Goes inside a link. */
export const Pending = () => (useLinkStatus().pending ? <LoadingLine /> : null)
