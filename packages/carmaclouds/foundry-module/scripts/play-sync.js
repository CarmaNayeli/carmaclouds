/**
 * Keeps what a character has now (HP, hit dice, spell slots, resources, limited
 * uses, prepared spells) with the character in the cloud, so the Sync button on the Roll20,
 * Owlbear Rodeo and Foundry sheets can make them the same.
 *
 * What is compared and written is worked out in cc-core.js (sheet-sync.js in the
 * CarmaClouds source); this does Foundry's side: actors, hooks and messages.
 * Only for actors imported from DiceCloud, by someone who owns the actor here and
 * is signed in to the account the character belongs to.
 */

import { irOf } from './stored-ir.js';

const SAVE_DELAY_MS = 2000;
const LOOK_MS = 10000;

export class PlaySync {
  constructor(foundcloud, loadCore = () => import('./cc-core.js')) {
    this.foundcloud = foundcloud;
    this.loadCore = loadCore;
    this.saving = new Map(); // actor id -> timer
    this.looking = new Set(); // actor ids
  }

  get bridge() {
    return this.foundcloud.bridge;
  }

  idOf(actor) {
    return actor?.type === 'character' ? actor.getFlag('foundcloud', 'diceCloudId') || null : null;
  }

  /** Whether this user can keep this actor's values. */
  async canSync(actor) {
    return !!this.idOf(actor) && actor.isOwner && !!this.bridge?.isConnected() && await this.bridge.isAuthenticated();
  }

  start() {
    Hooks.on('updateActor', (actor) => this.changed(actor));
    // A spell prepared on Foundry's own sheet. What this module changes says so itself.
    Hooks.on('updateItem', (item, changes, options, userId) => {
      const id = item.type === 'spell' && item.getFlag('foundcloud', 'id');
      const on = changes.system?.prepared ?? changes.system?.preparation?.prepared;
      if (id && on !== undefined && userId === game.user.id && !options?.foundcloud) this.chose(item.parent, [[id, !!on]]);
    });
    for (const hook of ['createItem', 'updateItem', 'deleteItem']) {
      Hooks.on(hook, (item) => this.changed(item.parent));
    }
    for (const hook of ['renderActorSheet', 'renderActorSheetV2']) Hooks.on(hook, (sheet) => this.look(sheet.actor));
    setInterval(() => {
      if (document.hidden) return;
      for (const actor of game.actors) if (actor.sheet?.rendered) this.look(actor);
    }, LOOK_MS);
  }

  /** Something on the actor changed: save it a moment later, so a burst is one request. */
  changed(actor) {
    if (!this.idOf(actor) || !actor.isOwner) return;
    clearTimeout(this.saving.get(actor.id));
    this.saving.set(actor.id, setTimeout(() => {
      this.saving.delete(actor.id);
      this.save(actor).catch((error) => console.warn('FoundCloud | Could not save HP and resources to the cloud:', error));
    }, SAVE_DELAY_MS));
  }

  async playNow(actor) {
    const core = await this.loadCore();
    return core.actorPlay(actor, irOf(actor), actor.getFlag('foundcloud', 'syncedAt') || 0);
  }

  async save(actor, savedAt = Date.now()) {
    if (!await this.canSync(actor)) return;
    const { chosen, sync } = this.choicesOf(actor);
    await this.bridge.saveLiveState(this.idOf(actor), 'foundcloud', {
      savedAt, play: await this.playNow(actor), ...(chosen.length || sync ? { state: { chosen, ...(sync ? { sync } : {}) } } : {}),
    });
  }

  // ---- the same spells prepared on every sheet (choice-sync.js in the CarmaClouds source) ----

  /** What the player last prepared here and when, and the setting: { chosen, sync }. */
  choicesOf(actor) {
    try {
      const { chosen, sync } = JSON.parse(actor.getFlag('foundcloud', 'choices') || '{}');
      return { chosen: chosen || [], sync: sync || null };
    } catch {
      return { chosen: [], sync: null };
    }
  }

  /** One change to them after the other. `change` gets { chosen, sync } and the core, and gives them back. */
  keep(actor, change) {
    this.keeping = (this.keeping || Promise.resolve()).then(async () => {
      await actor.setFlag('foundcloud', 'choices', JSON.stringify(change(this.choicesOf(actor), await this.loadCore())));
    }).catch((error) => console.warn('FoundCloud | Could not note the prepared spells:', error));
    return this.keeping;
  }

  /** The player prepared these spells or not, [[id, on]], here and now. */
  chose(actor, choices) {
    if (!this.idOf(actor)) return undefined;
    const now = Date.now();
    return this.keep(actor, ({ chosen, sync }, core) => ({
      chosen: choices.reduce((list, [id, on]) => core.noteChosen(list, 'prepare', id, on, now), chosen), sync,
    }));
  }

  sameSpells(actor) {
    return !!this.choicesOf(actor).sync?.[0];
  }

  /** Turn the setting on or off, for every sheet. Resolves to whether it could be. */
  async setSameSpells(actor, on) {
    if (!await this.canSync(actor).catch(() => false)) {
      ui.notifications.warn('FoundCloud: sign in to the account this character belongs to first.');
      return false;
    }
    await this.keep(actor, ({ chosen, sync }, core) => this.withSetting(core, actor, chosen, core.setSync(sync, on)));
    await this.look(actor);
    return true;
  }

  /** Turned on: what was prepared here before counts too, as older than anything chosen since. */
  withSetting(core, actor, chosen, sync) {
    return { chosen: sync?.[0] ? core.seedChosen(chosen, core.preparedChoices(core.preparedIR(actor, irOf(actor)) || { actions: [] })) : chosen, sync };
  }

  /** Take the spells that were prepared later on another sheet, if the setting says so. */
  async takeChoices(actor, others) {
    if (!others || !irOf(actor)) return;
    const core = await this.loadCore();
    await this.keeping;
    const { chosen, sync } = this.choicesOf(actor);
    const taken = core.fromOthers(chosen, sync, others.map((o) => ({ ...o, chosen: (o.chosen || []).filter(([op]) => op === 'prepare') })));
    const turned = JSON.stringify(taken.sync) !== JSON.stringify(sync);
    if (!turned && !taken.choices.length) return;
    await this.keep(actor, (now) => {
      const next = turned ? this.withSetting(core, actor, now.chosen, taken.sync) : now;
      return { ...next, chosen: core.keepChosen(next.chosen, taken.choices) };
    });
    const prepared = new Map(core.preparedIR(actor, irOf(actor)).actions.filter((a) => typeof a.spell?.prepared === 'boolean').map((a) => [a.id, a]));
    const change = taken.choices.filter(([, id, on]) => prepared.has(id) && prepared.get(id).spell.prepared !== on);
    if (!change.length) return;
    const { actor: update, items } = core.prepareUpdates(actor, change.map(([, id, on]) => [id, on]));
    if (Object.keys(update).length) await actor.update(update);
    if (items.length) await actor.updateEmbeddedDocuments('Item', items, { foundcloud: true });
    ui.notifications.info(`FoundCloud: from ${taken.from}: ${core.describeChosen(change, (id) => prepared.get(id).name)}`);
  }

  /** Take what another sheet sent, and see that there is something saved to compare with. */
  async look(actor) {
    if (!this.idOf(actor) || this.looking.has(actor.id)) return;
    this.looking.add(actor.id);
    try {
      if (!await this.canSync(actor)) return;
      const id = this.idOf(actor);
      const { sharedAt, offered, others } = await this.bridge.readSyncTimes(id);
      if (sharedAt > (actor.getFlag('foundcloud', 'syncedAt') || 0)) {
        const core = await this.loadCore();
        const shared = core.waitingSync(await this.bridge.readLiveState(id), actor.getFlag('foundcloud', 'syncedAt'));
        if (!shared) return;
        await this.take(actor, shared.from === 'foundcloud' ? null : shared.play, shared.at);
        ui.notifications.info(`FoundCloud: ${actor.name} was synced from another sheet.`);
        return;
      }
      if (!offered && !this.saving.has(actor.id)) await this.save(actor, 0);
      await this.takeChoices(actor, others);
    } catch (error) {
      console.warn('FoundCloud | Could not look for changes from other sheets:', error);
    } finally {
      this.looking.delete(actor.id);
    }
  }

  /** Put what another sheet has on the actor (null: nothing), and note which sync that was. */
  async take(actor, play, at) {
    if (play) {
      const core = await this.loadCore();
      const ir = irOf(actor);
      const before = ir && core.preparedIR(actor, ir);
      const { actor: update, items } = core.actorUpdates(actor, ir, play);
      await actor.update(update);
      if (items.length) await actor.updateEmbeddedDocuments('Item', items, { foundcloud: true });
      // The spells it changed count as chosen now, as on the other sheets.
      const was = new Map((before?.actions || []).map((a) => [a.id, a.spell?.prepared]));
      const changed = ir ? core.preparedIR(actor, ir).actions.filter((a) => a.spell?.prepared !== was.get(a.id)) : [];
      if (changed.length) await this.chose(actor, changed.map((a) => [a.id, a.spell.prepared]));
    }
    if (at) await actor.setFlag('foundcloud', 'syncedAt', at);
  }

  /** The Sync button. */
  async sync(actor) {
    const id = this.idOf(actor);
    if (!id) return;
    const notify = (text, kind) => ui.notifications[kind === 'error' ? 'error' : 'info'](`FoundCloud: ${text}`);
    if (!await this.bridge?.isAuthenticated().catch(() => false)) {
      this.foundcloud.ui.showAuthDialog();
      return;
    }
    const core = await this.loadCore();
    await core.syncSheets({
      app: 'foundcloud', name: actor.name, h: core.h, notify,
      playNow: () => core.actorPlay(actor, irOf(actor), actor.getFlag('foundcloud', 'syncedAt') || 0),
      read: () => this.bridge.readLiveState(id),
      share: (shared) => this.bridge.saveLiveState(id, 'shared', shared),
      take: (from, at) => this.take(actor, from, at),
    });
  }
}
