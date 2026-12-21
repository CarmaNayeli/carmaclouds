'use client'

import { useState } from 'react'

/** An address to paste elsewhere, with a copy button. `button` holds the button's color classes. */
export default function CopyUrl({ label, url, button }: { label: string; url: string; button: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  return (
    <div className="flex flex-wrap gap-2 mt-2">
      <input
        type="text"
        aria-label={label}
        value={url}
        readOnly
        onFocus={(e) => e.target.select()}
        className="flex-1 min-w-0 basis-64 bg-black border border-gray-600 rounded px-3 py-2 text-gray-300 font-mono text-sm"
      />
      <button onClick={copy} className={`${button} font-medium px-4 py-2 rounded transition-colors`}>
        {copied ? 'Copied!' : 'Copy'}
      </button>
    </div>
  )
}
