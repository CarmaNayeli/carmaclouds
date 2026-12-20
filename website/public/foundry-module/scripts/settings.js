/**
 * FoundCloud Settings Manager
 * Handles module configuration and user preferences
 */

export class FoundCloudSettings {
  constructor() {
    this.namespace = 'foundcloud';
  }

  /**
   * Register all module settings
   */
  async register() {
    console.log('FoundCloud | Registering settings...');

    // First load flag
    game.settings.register(this.namespace, 'firstLoad', {
      name: 'First Load',
      scope: 'client',
      config: false,
      type: Boolean,
      default: true
    });

    // The layout from before the standard view
    game.settings.register(this.namespace, 'oldLayout', {
      name: 'Use the old sheet layout',
      hint: 'Show the FoundCloud sheet as it was before the standard view that Roll20 and Owlbear Rodeo have',
      scope: 'client',
      config: true,
      type: Boolean,
      default: false,
      onChange: () => this.redraw()
    });

    game.settings.register(this.namespace, 'theme', {
      name: 'Sheet theme',
      hint: 'Colors of the FoundCloud sheets',
      scope: 'client',
      config: true,
      type: String,
      choices: { dark: 'Dark', light: 'Light' },
      default: 'dark',
      onChange: () => this.redraw()
    });

    // Show import notifications
    game.settings.register(this.namespace, 'showImportNotifications', {
      name: 'Show Import Notifications',
      hint: 'Show notifications when characters are imported or synced. Problems are always shown',
      scope: 'client',
      config: true,
      type: Boolean,
      default: true
    });

    // Import spells automatically
    game.settings.register(this.namespace, 'importSpells', {
      name: 'Import Spells',
      hint: 'Automatically import spells when syncing characters',
      scope: 'world',
      config: true,
      type: Boolean,
      default: true
    });

    // Import items automatically
    game.settings.register(this.namespace, 'importItems', {
      name: 'Import Equipment',
      hint: 'Automatically import equipment and items when syncing characters',
      scope: 'world',
      config: true,
      type: Boolean,
      default: true
    });

    // Import class features
    game.settings.register(this.namespace, 'importFeatures', {
      name: 'Import Class Features',
      hint: 'Automatically import class features when syncing characters',
      scope: 'world',
      config: true,
      type: Boolean,
      default: true
    });

    // Override existing data
    game.settings.register(this.namespace, 'overrideExisting', {
      name: 'Replace what changed in Foundry',
      hint: 'When syncing with DiceCloud, replace HP, spell slots, uses, coins, equipped items and notes with what DiceCloud has. Off, they stay as they are in Foundry unless they changed in DiceCloud, too',
      scope: 'world',
      config: true,
      type: Boolean,
      default: false
    });

    // Note: DiceCloud User ID setting removed - now using Supabase authentication

    console.log('FoundCloud | Settings registered');
  }

  /** Draw open sheets again, with another layout or theme. */
  redraw() {
    for (const actor of game.actors) {
      const { sheet } = actor;
      if (!sheet?.rendered || !('isStandard' in sheet)) continue;
      sheet.theme = this.get('theme');
      sheet.view = null;
      sheet.render(false);
    }
  }

  /**
   * Check if this is the first load
   * @returns {boolean}
   */
  isFirstLoad() {
    return game.settings.get(this.namespace, 'firstLoad');
  }

  /**
   * Mark first load as complete
   */
  setFirstLoadComplete() {
    game.settings.set(this.namespace, 'firstLoad', false);
  }

  /**
   * Get a setting value
   * @param {string} key - Setting key
   * @returns {*}
   */
  get(key) {
    return game.settings.get(this.namespace, key);
  }

  /**
   * Set a setting value
   * @param {string} key - Setting key
   * @param {*} value - Setting value
   */
  async set(key, value) {
    await game.settings.set(this.namespace, key, value);
  }
}
