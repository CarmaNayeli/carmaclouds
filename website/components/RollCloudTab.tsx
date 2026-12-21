import CloudHeader from './CloudHeader'
import Features from './Features'
import Steps from './Steps'

export default function RollCloudTab({ goHome }: { goHome: () => void }) {
  return (
    <div className="space-y-8">
      <CloudHeader name="RollCloud" die="/rollcloud-die.png">
        Your DiceCloud character sheet in its own window on Roll20. It is part of the browser extension, so there
        is nothing else to install.
      </CloudHeader>

      <section>
        <h3 className="text-2xl font-semibold mb-4 text-white">How to use it</h3>
        <Steps color="text-[#e91e8c]" steps={[
          {
            title: 'Install the browser extension and sync a character',
            body: <>The <button onClick={goHome} className="text-[#e91e8c] hover:underline">Home tab</button> shows how.</>,
          },
          {
            title: 'Push it to Roll20',
            body: 'Click the CarmaClouds icon in your browser, go to the RollCloud tab and click "Push to Roll20".',
          },
          {
            title: 'Open the sheet',
            body: 'Open your game on Roll20 and click the "Character Sheet" button. If the game was already open, reload it first.',
          },
          {
            title: 'Play',
            body: 'Click an ability, skill, attack or spell, and the roll goes to the Roll20 chat.',
          },
        ]} />
      </section>

      <Features color="text-[#e91e8c]" hover="hover:border-[#e91e8c]" items={[
        ['Rolls in the Roll20 chat', 'Abilities, saves, skills, attacks, damage and spells, with advantage, modifiers and spell slots worked out for you'],
        ['Keeps track of play', 'Hit points, death saves, spell slots, resources, conditions, concentration and rests'],
        ['Edit as you play', 'Change your inventory, spells, features and companions. Equip an item and your armor class and attacks change with it'],
        ['House rules', "Turn off what your table doesn't use, such as counting ammunition or coin weight"],
      ]} />
    </div>
  )
}
