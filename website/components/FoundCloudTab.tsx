import CloudHeader from './CloudHeader'
import CopyUrl from './CopyUrl'
import Features from './Features'
import Steps from './Steps'

export default function FoundCloudTab({ goHome }: { goHome: () => void }) {
  return (
    <div className="space-y-8">
      <CloudHeader name="FoundCloud" die="/foundcloud-die.png">
        Your DiceCloud characters as real actors in Foundry VTT. It is a Foundry module that works together with the
        browser extension.
      </CloudHeader>

      <section>
        <h3 className="text-2xl font-semibold mb-4 text-white">How to use it</h3>
        <Steps color="text-orange-400" steps={[
          {
            title: 'Install the browser extension and sync a character',
            body: (
              <>
                The <button onClick={goHome} className="text-orange-400 hover:underline">Home tab</button> shows how.
                Make a CarmaClouds account too: it is how Foundry finds your characters.
              </>
            ),
          },
          {
            title: 'Install the module',
            body: (
              <>
                In Foundry&rsquo;s setup screen, go to Add-on Modules, click &ldquo;Install Module&rdquo; and paste this manifest URL.
                Then turn FoundCloud on in your world under Manage Modules.
                <CopyUrl
                  label="FoundCloud manifest URL"
                  url="https://carmaclouds.com/foundry-module/module.json"
                  button="bg-orange-400 hover:bg-orange-300 text-black"
                />
              </>
            ),
          },
          {
            title: 'Import your character',
            body: 'In your world, click the orange "Import from FoundCloud" tab at the edge of the window, sign in with your CarmaClouds account and click the download button next to the character.',
          },
          {
            title: 'Play',
            body: 'After you change the character on DiceCloud, sync it there again, then click "Sync with DiceCloud" at the top of its sheet in Foundry.',
          },
        ]} />
        <p className="text-gray-500 text-sm mt-6">
          Works with Foundry 11 to 14 and the D&amp;D 5e system. Every release is tested on Foundry 12, 13 and 14.
        </p>
      </section>

      <Features color="text-orange-400" hover="hover:border-orange-400" items={[
        ['A complete import', 'Abilities, skills, hit points, armor class, classes, spells, features, items, languages, resistances and the portrait'],
        ['Works with Foundry', 'Rolls go to the Foundry chat and initiative to the combat tracker, and attacks and spells use the D&D 5e system'],
        ['Switches and prepared spells', 'Turn Rage or Bless on and the numbers follow. Prepare spells from a list. Both stay the same on Roll20 and Owlbear Rodeo if you like'],
        ['Two sheets', "The FoundCloud sheet shows everything on one page. The D&D 5e system's own sheet works too"],
        ['Keeps what happened in play', 'Syncing again keeps hit points, spell slots, coins, notes and items you added in Foundry'],
      ]} />
    </div>
  )
}
