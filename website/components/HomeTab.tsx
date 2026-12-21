import Steps from './Steps'

type Tab = 'home' | 'dicecloud' | 'rollcloud' | 'owlcloud' | 'foundcloud'

const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="bg-gray-800 px-1.5 py-0.5 rounded text-xs">{children}</code>
)
const Bold = ({ children }: { children: React.ReactNode }) => (
  <strong className="text-gray-200">{children}</strong>
)

function InstallCard({ title, href, download, button, steps, note }: {
  title: string; href: string; download: boolean; button: string; steps: React.ReactNode[]; note: React.ReactNode
}) {
  return (
    <div className="bg-gray-900 border border-gray-700 rounded-lg p-5">
      <h4 className="font-semibold text-white mb-3">{title}</h4>
      <a
        href={href}
        download={download || undefined}
        className="inline-block bg-[#16a75a] hover:bg-[#1bc76a] text-black font-medium px-6 py-3 rounded-lg transition-colors mb-4"
      >
        {button}
      </a>
      <ol className="space-y-2 text-gray-400 text-sm">
        {steps.map((step, i) => (
          <li key={i} className="flex items-start">
            <span className="text-[#16a75a] mr-2 font-bold">{i + 1}.</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <p className="text-gray-500 text-sm mt-3">{note}</p>
    </div>
  )
}

const CLOUDS: { tab: Tab; name: string; text: string; color: string; hover: string }[] = [
  { tab: 'rollcloud', name: 'RollCloud', text: 'Roll20: your sheet in its own window. Nothing else to install.', color: 'text-[#e91e8c]', hover: 'hover:border-[#e91e8c]' },
  { tab: 'owlcloud', name: 'OwlCloud', text: 'Owlbear Rodeo: your sheet in a panel beside the map.', color: 'text-[#a855f7]', hover: 'hover:border-[#a855f7]' },
  { tab: 'foundcloud', name: 'FoundCloud', text: 'Foundry VTT: your characters as Foundry actors.', color: 'text-orange-400', hover: 'hover:border-orange-400' },
]

export default function HomeTab({ setActiveTab }: { setActiveTab: (tab: Tab) => void }) {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-3xl font-bold mb-4 text-white">Play your DiceCloud characters anywhere</h2>
        <p className="text-gray-400 text-lg leading-relaxed">
          CarmaClouds is a free browser extension that brings your DiceCloud V2 characters to Roll20, Owlbear Rodeo
          and Foundry VTT. Sync a character with one click, then roll, cast and keep track of everything from the
          same sheet on all three.
        </p>
        <p className="text-gray-400 mt-4">
          Never used DiceCloud, or found this through my other work?{' '}
          <button onClick={() => setActiveTab('dicecloud')} className="text-[#16a75a] hover:underline">
            Read what DiceCloud is and why it&rsquo;s worth it
          </button>
          . You need a character there first.
        </p>
      </section>

      <section className="bg-black border border-[#16a75a] rounded-lg p-6">
        <h3 className="text-2xl font-semibold mb-2 text-[#16a75a]">1. Install the browser extension</h3>
        <p className="text-gray-400 mb-6">
          It isn&rsquo;t in the browser stores yet, so you install it from here. You need a computer: it doesn&rsquo;t
          work in phone browsers.
        </p>
        <div className="grid md:grid-cols-2 gap-6">
          <InstallCard
            title="Chrome and Edge"
            href="/carmaclouds-chrome.zip"
            download
            button="Download for Chrome/Edge"
            steps={[
              <><Bold>Unzip</Bold> the file into a folder you will keep. The browser runs the extension from there</>,
              <>Go to <Code>chrome://extensions</Code>, or <Code>edge://extensions</Code> in Edge</>,
              <>Turn on <Bold>Developer mode</Bold></>,
              <>Click <Bold>Load unpacked</Bold> and choose the unzipped folder</>,
            ]}
            note={<>To update, download it again, replace the files in the folder, and click the extension&rsquo;s reload button on the same page.</>}
          />
          <InstallCard
            title="Firefox"
            href="/carmaclouds-firefox.xpi"
            download={false}
            button="Install for Firefox"
            steps={[
              <>Click the button above in Firefox</>,
              <>When Firefox asks, allow the installation and click <Bold>Add</Bold></>,
            ]}
            note={<>Signed by Mozilla, and updates by itself. If Firefox saves the file instead, go to <Code>about:addons</Code>, click the gear icon and choose &ldquo;Install Add-on From File&rdquo;.</>}
          />
        </div>
      </section>

      <section className="bg-black border border-gray-800 rounded-lg p-6">
        <h3 className="text-2xl font-semibold mb-4 text-[#16a75a]">2. Sync a character</h3>
        <Steps color="text-[#16a75a]" steps={[
          {
            title: 'Connect to DiceCloud',
            body: <>Log in at <a href="https://dicecloud.com" target="_blank" rel="noopener noreferrer" className="text-[#16a75a] hover:text-[#1ec96e]">dicecloud.com</a> and keep the tab open. Click the CarmaClouds icon in your browser, then the lock at the top, and click &ldquo;Connect with DiceCloud&rdquo;.</>,
          },
          {
            title: 'For Owlbear Rodeo and Foundry VTT, make a CarmaClouds account',
            body: <>In the same window, go to the Account tab, enter an email address and a password, and click &ldquo;Sign Up&rdquo;. It is separate from your DiceCloud login. You don&rsquo;t need it for Roll20.</>,
          },
          {
            title: 'Sync',
            body: <>Open your character on DiceCloud and click the green &ldquo;Sync to CarmaClouds&rdquo; button. If you don&rsquo;t see it, reload the page.</>,
          },
        ]} />
        <p className="text-gray-500 text-sm mt-6">
          Sync again whenever you change the character on DiceCloud.
        </p>
      </section>

      <section>
        <h3 className="text-2xl font-semibold mb-4 text-[#16a75a]">3. Choose where you play</h3>
        <div className="grid md:grid-cols-3 gap-6">
          {CLOUDS.map(({ tab, name, text, color, hover }) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`bg-black border border-gray-800 rounded-lg p-6 transition-colors text-left cursor-pointer ${hover}`}
            >
              <h4 className={`text-xl font-semibold mb-3 ${color}`}>{name}</h4>
              <p className="text-gray-400">{text}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="bg-black border border-gray-800 rounded-lg p-6">
        <h3 className="text-2xl font-semibold mb-4 text-white">Good to know</h3>
        <ul className="space-y-3 text-gray-400 list-disc pl-5 marker:text-[#16a75a]">
          <li><Bold>One character, every table.</Bold> Hit points, spell slots and resources can be synced between Roll20, Owlbear Rodeo and Foundry VTT with a button.</li>
          <li><Bold>Your data is yours.</Bold> No ads and no tracking, and you can delete everything we store from inside the extension. The <a href="/privacy" className="text-[#16a75a] hover:text-[#1ec96e]">privacy policy</a> has the details.</li>
          <li><Bold>Free and open source.</Bold> The code is on <a href="https://github.com/CarmaNayeli/carmaclouds" target="_blank" rel="noopener noreferrer" className="text-[#16a75a] hover:text-[#1ec96e]">GitHub</a>, along with <a href="https://github.com/CarmaNayeli/carmaclouds/releases" target="_blank" rel="noopener noreferrer" className="text-[#16a75a] hover:text-[#1ec96e]">what&rsquo;s new in each version</a>.</li>
          <li><Bold>Want a table to play at?</Bold> I run games online at <a href="https://coyotesandcandles.com/open-tables" target="_blank" rel="noopener noreferrer" className="text-[#16a75a] hover:text-[#1ec96e]">Coyotes &amp; Candles</a>, and its tabletop reads DiceCloud characters directly.</li>
          <li><Bold>A fan project.</Bold> CarmaClouds isn&rsquo;t affiliated with DiceCloud, Roll20, Owlbear Rodeo or Foundry VTT.</li>
        </ul>
      </section>
    </div>
  )
}
