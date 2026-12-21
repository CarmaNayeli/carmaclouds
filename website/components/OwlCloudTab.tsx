import CloudHeader from './CloudHeader'
import CopyUrl from './CopyUrl'
import Features from './Features'
import Steps from './Steps'

export default function OwlCloudTab({ goHome }: { goHome: () => void }) {
  return (
    <div className="space-y-8">
      <CloudHeader name="OwlCloud" die="/owlcloud-die.png">
        Your DiceCloud character sheet in a panel beside the map in Owlbear Rodeo. It is an Owlbear extension that
        works together with the browser extension.
      </CloudHeader>

      <section>
        <h3 className="text-2xl font-semibold mb-4 text-white">How to use it</h3>
        <Steps color="text-[#a855f7]" steps={[
          {
            title: 'Install the browser extension and sync a character',
            body: (
              <>
                The <button onClick={goHome} className="text-[#a855f7] hover:underline">Home tab</button> shows how.
                Make a CarmaClouds account too: it is how Owlbear finds your characters.
              </>
            ),
          },
          {
            title: 'Add OwlCloud to Owlbear Rodeo',
            body: (
              <>
                In your Owlbear Rodeo profile, click &ldquo;Add Extension&rdquo; and paste this address. Then turn OwlCloud on in
                your room&rsquo;s extensions.
                <CopyUrl
                  label="OwlCloud install address"
                  url="https://carmaclouds.com/extension/owlbear-extension/manifest.json"
                  button="bg-[#9333ea] hover:bg-[#a855f7] text-white"
                />
              </>
            ),
          },
          {
            title: 'Sign in',
            body: 'Open the OwlCloud panel in your room and sign in with your CarmaClouds account. This is not your DiceCloud login.',
          },
          {
            title: 'Play',
            body: 'Pick your character and roll. The whole room sees the rolls in the OwlCloud chat.',
          },
        ]} />
      </section>

      <Features color="text-[#a855f7]" hover="hover:border-[#a855f7]" items={[
        ['A chat for the room', 'Rolls, spells and actions show up for everyone who has OwlCloud open'],
        ['3D dice', 'Rolls use 3D dice when your room also has the Dice+ extension'],
        ['Tokens', "Click your character's portrait to put its token on the map"],
        ['Keeps track of play', 'Hit points, spell slots, resources and conditions are still there next session, and can be synced with Roll20 and Foundry VTT'],
      ]} />
    </div>
  )
}
