import Image from 'next/image'

export default function CloudHeader({ name, die, children }: { name: string; die: string; children: React.ReactNode }) {
  return (
    <section className="flex items-center gap-4">
      <Image src={die} alt="" width={80} height={80} className="shrink-0" />
      <div>
        <h2 className="text-3xl font-bold mb-2 text-white">{name}</h2>
        <p className="text-gray-400 text-lg leading-relaxed">{children}</p>
      </div>
    </section>
  )
}
