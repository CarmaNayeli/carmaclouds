import type { ReactNode } from 'react'

export type Step = { title: string; body: ReactNode }

// Written out in full so Tailwind keeps them.
const MARKER: Record<string, string> = {
  'text-[#16a75a]': 'marker:text-[#16a75a]',
  'text-[#e91e8c]': 'marker:text-[#e91e8c]',
  'text-[#a855f7]': 'marker:text-[#a855f7]',
  'text-orange-400': 'marker:text-orange-400',
}

/** Numbered instructions. `color` is a Tailwind text color class. */
export default function Steps({ color, steps }: { color: string; steps: Step[] }) {
  return (
    <ol className={`space-y-4 text-gray-400 list-decimal pl-7 marker:font-semibold marker:text-xl ${MARKER[color] ?? ''}`}>
      {steps.map((step) => (
        <li key={step.title} className="pl-1">
          <strong className="text-white">{step.title}</strong>
          <div className="mt-1">{step.body}</div>
        </li>
      ))}
    </ol>
  )
}
