const Link = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-[#16a75a] hover:text-[#1ec96e]">{children}</a>
)

const GOOD: [string, string][] = [
  ['It does the math', 'Your character is built from parts: your class, your race, your feats, each item. Every number on the sheet is worked out from them, and DiceCloud shows where each one comes from. Take off your armor and your armor class drops by itself.'],
  ['It does what your character does', 'Rage, Bless and Hunter\u2019s Mark are switches that change the right numbers while they are on. Spells, limited uses, spell slots and hit dice are all tracked, and come back on a rest.'],
  ['Homebrew is welcome', 'You can add anything: a magic item your GM made up, a house-ruled feat, a whole new class. It works with the rest of the sheet just like the official rules do.'],
  ['Free and open', 'DiceCloud is free to use, and its code is open source. It is kept running by its Patreon supporters.'],
]

export default function DiceCloudTab({ goHome }: { goHome: () => void }) {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-3xl font-bold mb-4 text-white">What is DiceCloud?</h2>
        <p className="text-gray-400 text-lg leading-relaxed">
          <Link href="https://dicecloud.com">DiceCloud</Link> is a free online character sheet for Dungeons &amp; Dragons
          5th edition, made by Thaum (<Link href="https://github.com/ThaumRystra/DiceCloud">ThaumRystra</Link>). You build your
          character there once, and it keeps everything up to date as you play and level up. CarmaClouds is a separate
          fan project: it takes the characters you make on DiceCloud to the table you play at.
        </p>
      </section>

      <section>
        <h3 className="text-2xl font-semibold mb-4 text-white">Why I built tools for it</h3>
        <div className="space-y-4 text-gray-400 leading-relaxed">
          <p>
            Most character sheets are a form you fill in. DiceCloud understands your character. It knows that your
            Strength goes into your attacks, that the ring you are wearing adds to your saves, and that Shield only
            counts while it is up. Change one thing and everything that depends on it follows.
          </p>
          <p>
            That makes it the best place I know to keep a character. These days I mostly run games in{' '}
            <Link href="https://coyotesandcandles.com">Coyotes &amp; Candles</Link>, my own virtual tabletop, which reads DiceCloud characters by itself. But nearly everyone else plays
            on Roll20, Owlbear Rodeo or Foundry, and copying numbers over by hand loses exactly what makes DiceCloud good.
            So I keep CarmaClouds going for them: it brings the whole character along, with its switches, prepared
            spells and limited uses, and keeps it in step on every table.
          </p>
        </div>
      </section>

      <section className="bg-black border border-amber-400/60 rounded-lg p-6">
        <h3 className="text-2xl font-semibold mb-3 text-amber-300">Looking for a game? Try Coyotes &amp; Candles</h3>
        <p className="text-gray-400 leading-relaxed">
          <Link href="https://coyotesandcandles.com">Coyotes &amp; Candles</Link> is where I run tabletop games online, with
          Alli and a small team of game masters: one-shots and ongoing campaigns over video, beginner friendly and
          welcoming to LGBTQ+ and neurodivergent players. Its own tabletop reads your DiceCloud character directly, so
          you can bring the character you built here and play it there, with nothing else to install.
        </p>
        <a
          href="https://coyotesandcandles.com/open-tables"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block mt-4 bg-amber-400 hover:bg-amber-300 text-black font-medium px-5 py-2.5 rounded-lg transition-colors"
        >
          See the open tables
        </a>
      </section>

      <section>
        <h3 className="text-2xl font-semibold mb-4 text-white">What makes it good</h3>
        <div className="grid md:grid-cols-2 gap-4">
          {GOOD.map(([title, text]) => (
            <div key={title} className="bg-black border border-gray-800 rounded-lg p-4">
              <h4 className="font-semibold mb-2 text-[#16a75a]">{title}</h4>
              <p className="text-gray-400 text-sm">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-black border border-[#16a75a] rounded-lg p-6">
        <h3 className="text-2xl font-semibold mb-4 text-[#16a75a]">New to DiceCloud?</h3>
        <ol className="space-y-3 text-gray-400 list-decimal pl-5 marker:text-[#16a75a] marker:font-bold">
          <li>Make a free account at <Link href="https://dicecloud.com">dicecloud.com</Link>.</li>
          <li>Create a character and add your class, race and background from the libraries there. Libraries are collections of rules content you can switch on for your characters.</li>
          <li>When your character is ready, come back to the <button onClick={goHome} className="text-[#16a75a] hover:underline">Home tab</button> to install CarmaClouds and sync it.</li>
        </ol>
        <p className="text-gray-500 text-sm mt-4">
          If DiceCloud is useful to you, consider supporting it on <Link href="https://www.patreon.com/dicecloud">Patreon</Link>.
          That is what pays for its servers and its development. CarmaClouds isn&rsquo;t affiliated with DiceCloud, and
          questions about CarmaClouds belong <Link href="https://github.com/CarmaNayeli/carmaclouds/issues">here</Link>, not with Thaum.
        </p>
      </section>
    </div>
  )
}
