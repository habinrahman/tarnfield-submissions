'use client'
export const Print = () => (
  <button className="quiet" onClick={() => window.print()}>
    Print or save as PDF
  </button>
)
