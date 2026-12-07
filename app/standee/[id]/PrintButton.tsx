'use client';

export default function PrintButton() {
  return <button className="btn primary no-print" onClick={() => window.print()}>Print (A6 card)</button>;
}
