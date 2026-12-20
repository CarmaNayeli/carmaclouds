/**
 * Keeps what a character has now (HP, hit dice, spell slots, resources, limited
 * uses) with the character in the cloud, so the Sync button on the Roll20,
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
    await this.bridge.saveLiveState(this.idOf(actor), 'foundcloud', { savedAt, play: await this.playNow(actor) });
  }

  /** Take what another sheet sent, and see that there is something saved to compare with. */
  async look(actor) {
    if (!this.idOf(actor) || this.looking.has(actor.id)) return;
    this.looking.add(actor.id);
    try {
      if (!await this.canSync(actor)) return;
      const id = this.idOf(actor);
      const { sharedAt, offered } = await this.bridge.readSyncTimes(id);
      if (sharedAt > (actor.getFlag('foundcloud', 'syncedAt') || 0)) {
        const core = await this.loadCore();
        const shared = core.waitingSync(await this.bridge.readLiveState(id), actor.getFlag('foundcloud', 'syncedAt'));
        if (!shared) return;
        await this.take(actor, shared.from === 'foundcloud' ? null : shared.play, shared.at);
        ui.notifications.info(`FoundCloud: ${actor.name} was synced from another sheet.`);
      } else if (!offered && !this.saving.has(actor.id)) {
        await this.save(actor, 0);
      }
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
      const { actor: update, items } = core.actorUpdates(actor, irOf(actor), play);
      await actor.update(update);
      if (items.length) await actor.updateEmbeddedDocuments('Item', items);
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
