/** A grid of short feature cards. `color` and `hover` are Tailwind classes. */
export default function Features({ color, hover, items }: { color: string; hover: string; items: [string, string][] }) {
  return (
    <section>
      <h3 className="text-2xl font-semibold mb-4 text-white">Features</h3>
      <div className="grid md:grid-cols-2 gap-4">
        {items.map(([title, text]) => (
          <div key={title} className={`bg-black border border-gray-800 rounded-lg p-4 transition-colors ${hover}`}>
            <h4 className={`font-semibold mb-2 ${color}`}>{title}</h4>
            <p className="text-gray-400 text-sm">{text}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
