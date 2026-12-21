import type { ReactNode } from 'react'

export type Step = { title: string; body: ReactNode }

/** Numbered instructions. `color` is a Tailwind text color class. */
export default function Steps({ color, steps }: { color: string; steps: Step[] }) {
  return (
    <ol className="space-y-4 text-gray-400">
      {steps.map((step, i) => (
        <li key={step.title} className="flex items-start">
          <span className={`${color} font-semibold mr-3 text-xl leading-6`}>{i + 1}.</span>
          <div className="min-w-0">
            <strong className="text-white">{step.title}</strong>
            <div className="mt-1">{step.body}</div>
          </div>
        </li>
      ))}
    </ol>
  )
}
