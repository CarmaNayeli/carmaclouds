/**
 * Dice for the OwlCloud sheet and chat window: reads formulas from DiceCloud,
 * rolls them with Dice+ (3D dice) when the room has it, or here when it doesn't.
 *
 * Plain script: loaded before popover.js and chat.js as window.OwlDice.
 * Dice+ protocol: https://dice-plus.missinglinkdev.com/learn-more#extension-integration
 */
(function (root) {
  'use strict';

  const FUNCTIONS = {
    floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs, min: Math.min, max: Math.max,
  };
  const MAX_DICE = 100;

  function tokenize(text) {
    const pattern = /\s*(?:(\d+(?:\.\d+)?)|(?:math\.)?(floor|ceil|round|abs|min|max)(?![a-z])|(kh|kl|d)(?=[\s\d(])|([-+*/(),]))/gy;
    const tokens = [];
    let end = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (match[1] !== undefined) tokens.push({ type: 'number', value: Number(match[1]) });
      else if (match[2]) tokens.push({ type: 'function', value: match[2] });
      else tokens.push({ type: match[3] || match[4] });
      end = pattern.lastIndex;
    }
    return text.slice(end).trim() === '' ? tokens : null;
  }

  /**
   * Read a formula such as "2d20kh1 + 1d4 - 1" or "floor(2d6 / 2)".
   * Gives { node, notation }, or null when it isn't something that can be rolled.
   * `notation` is the same formula as plain dice notation, or null when only we
   * can work it out (dice inside a multiplication or function).
   */
  function parse(formula) {
    const tokens = tokenize(String(formula ?? '').toLowerCase());
    if (!tokens || !tokens.length) return null;
    let i = 0;
    const peek = () => tokens[i]?.type;
    const fail = () => { throw new Error('not a dice formula'); };
    const expect = (type) => (peek() === type ? tokens[i++] : fail());

    const number = (value) => ({ kind: 'number', value });
    const isNumber = (node) => node.kind === 'number';

    function sum() {
      let left = product();
      while (peek() === '+' || peek() === '-') {
        const op = tokens[i++].type;
        const right = product();
        left = isNumber(left) && isNumber(right)
          ? number(op === '+' ? left.value + right.value : left.value - right.value)
          : { kind: 'op', op, left, right };
      }
      return left;
    }
    function product() {
      let left = signed();
      while (peek() === '*' || peek() === '/') {
        const op = tokens[i++].type;
        const right = signed();
        left = isNumber(left) && isNumber(right)
          ? number(op === '*' ? left.value * right.value : left.value / right.value)
          : { kind: 'op', op, left, right };
      }
      return left;
    }
    function signed() {
      if (peek() === '+') { i++; return signed(); }
      if (peek() !== '-') return dice();
      i++;
      const value = signed();
      return isNumber(value) ? number(-value.value) : { kind: 'op', op: '-', left: number(0), right: value };
    }
    function dice() {
      const count = peek() === 'd' ? number(1) : primary();
      if (peek() !== 'd') return count;
      i++;
      const sides = primary();
      if (!isNumber(count) || !isNumber(sides)) fail();
      const n = Math.floor(count.value);
      const s = Math.floor(sides.value);
      if (!(n >= 0 && n <= MAX_DICE && s >= 1 && s <= 1000)) fail();
      const node = { kind: 'dice', count: n, sides: s };
      if (peek() === 'kh' || peek() === 'kl') {
        node.keep = tokens[i++].type;
        node.keepCount = expect('number').value;
        if (!(Number.isInteger(node.keepCount) && node.keepCount >= 1 && node.keepCount <= n)) fail();
      }
      return n === 0 ? number(0) : node;
    }
    function primary() {
      const token = tokens[i++] || fail();
      if (token.type === 'number') return number(token.value);
      if (token.type === '(') {
        const node = sum();
        expect(')');
        return node;
      }
      if (token.type !== 'function') fail();
      expect('(');
      const args = [sum()];
      while (peek() === ',') { i++; args.push(sum()); }
      expect(')');
      return args.every(isNumber)
        ? number(FUNCTIONS[token.value](...args.map((a) => a.value)))
        : { kind: 'function', name: token.value, args };
    }

    try {
      const node = sum();
      if (i !== tokens.length || (isNumber(node) && !Number.isFinite(node.value))) return null;
      return { node, notation: notationOf(node) };
    } catch {
      return null;
    }
  }

  /** "2d6+1d4-1" for a plain sum of dice and numbers, else null. */
  function notationOf(node) {
    const dice = [];
    let flat = 0;
    const walk = (n, sign) => {
      if (n.kind === 'number') flat += sign * n.value;
      else if (n.kind === 'dice') dice.push({ sign, text: `${n.count}d${n.sides}${n.keep ? n.keep + n.keepCount : ''}` });
      else if (n.kind === 'op' && n.op === '+') return walk(n.left, sign) && walk(n.right, sign);
      else if (n.kind === 'op' && n.op === '-') return walk(n.left, sign) && walk(n.right, -sign);
      else return false;
      return true;
    };
    if (!walk(node, 1) || !dice.length || !Number.isInteger(flat)) return null;
    // Dice+ wants a roll first, not a minus.
    dice.sort((a, b) => b.sign - a.sign);
    if (dice[0].sign < 0) return null;
    return dice.map((d, i) => (i ? (d.sign < 0 ? '-' : '+') : '') + d.text).join('')
      + (flat ? (flat > 0 ? '+' : '') + flat : '');
  }

  /** Roll a parsed formula here. `random` gives 0 up to 1. */
  function rollHere(parsed, random = Math.random) {
    const groups = [];
    const value = (node) => {
      if (node.kind === 'number') return node.value;
      if (node.kind === 'dice') {
        const dice = Array.from({ length: node.count }, () => ({ value: Math.floor(random() * node.sides) + 1, kept: true }));
        if (node.keep) {
          const order = dice.map((d, i) => i).sort((a, b) => (dice[b].value - dice[a].value) * (node.keep === 'kh' ? 1 : -1));
          for (const i of order.slice(node.keepCount)) dice[i].kept = false;
        }
        groups.push({ label: `${node.count}d${node.sides}`, sides: node.sides, dice });
        return dice.reduce((total, d) => total + (d.kept ? d.value : 0), 0);
      }
      if (node.kind === 'function') return FUNCTIONS[node.name](...node.args.map(value));
      const left = value(node.left);
      const right = value(node.right);
      return node.op === '+' ? left + right : node.op === '-' ? left - right : node.op === '*' ? left * right : left / right;
    };
    const total = value(parsed.node);
    return { total: Math.floor(total), groups, source: 'here' };
  }

  /**
   * DiceCloud leaves a few names in its formulas that only mean something when
   * cast or used. Fill in those we know; the rest stay, and parse() says no.
   */
  function fillIn(formula, { abilityMod = 0, slotLevel = 1 } = {}) {
    return String(formula ?? '')
      .replace(/#?spellList\.abilityMod\b/gi, `(${Number(abilityMod) || 0})`)
      .replace(/\bslotLevel\b/gi, String(Number(slotLevel) || 1))
      .replace(/~criticalHit\b/gi, '0')
      // Older syncs saved floor(3) as floor3.
      .replace(/\b(floor|ceil|round)(\d+(?:\.\d+)?)/gi, '$1($2)')
      .trim();
  }

  /**
   * The number added to an attack's d20. Syncs have saved it as "7", "+7",
   * "1d20+7", "1d20 + 4 + 3" and "use_spell_attack_bonus". Null: no attack.
   */
  function attackBonus(attackRoll, spellAttackBonus = 0) {
    const text = String(attackRoll ?? '').trim();
    if (!text) return null;
    if (text === 'use_spell_attack_bonus') return Number(spellAttackBonus) || 0;
    const parsed = parse(text.replace(/\b1?d20(k[hl]1)?\b/i, '0'));
    if (parsed && parsed.node.kind === 'number') return Math.floor(parsed.node.value);
    return Number(text.match(/[+-]\s*\d+/)?.[0].replace(/\s/g, '')) || 0;
  }

  const signedText = (n) => `${n >= 0 ? '+' : ''}${n}`;

  /** What each die showed: "2d20: 17, (4)", with dice that don't count in brackets. */
  function describe(groups) {
    return (groups || []).map((group) => {
      const dice = (group.dice || []).map((d) => (d.kept === false ? `(${d.value})` : d.value)).join(', ');
      return `${group.isNegative ? '-' : ''}${group.label || group.diceType || 'Dice'}: ${dice}`;
    }).join('\n');
  }

  /** The d20 that counts, if this was one d20 (or the better or worse of two). */
  function keptD20(groups) {
    const group = (groups || []).find((g) => g.sides === 20 || /d20$/i.test(g.diceType || ''));
    const kept = (group?.dice || []).filter((d) => d.kept !== false);
    return kept.length === 1 ? Number(kept[0].value) : null;
  }

  /**
   * Rolls for one window. `OBR` is Owlbear's SDK, `source` our extension id.
   * Dice+ answers on `${source}/roll-result`; every open OwlCloud window in the
   * room hears it, so results are matched by roll id.
   */
  function createRoller(OBR, source, { timeoutMs = 15000 } = {}) {
    const waiting = new Map(); // roll id -> callback({ result } or { error })
    let ready = false;
    const newId = (kind) => `${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;

    const settle = (id, answer) => {
      const done = waiting.get(id);
      if (!done) return;
      waiting.delete(id);
      done(answer);
    };
    const onResult = (event) => {
      // { rollId, result: { totalValue, groups } }; older versions sent it flat.
      const data = event.data || {};
      const result = data.result || data;
      if (Number.isFinite(Number(result.totalValue))) settle(data.rollId ?? result.rollId, { result });
    };
    OBR.broadcast.onMessage(`${source}/roll-result`, onResult);
    OBR.broadcast.onMessage('dice-plus/roll-result', onResult); // older Dice+
    OBR.broadcast.onMessage(`${source}/roll-error`, (event) => {
      // A warning (about how the dice look) doesn't stop the roll.
      if (!event.data?.warning) settle(event.data?.rollId, { error: event.data?.error || 'failed' });
    });
    // Our own question arrives on this channel too: only `ready` is an answer.
    OBR.broadcast.onMessage('dice-plus/isReady', (event) => {
      if (event.data?.ready === true) ready = true;
    });

    async function askReady() {
      try {
        await OBR.broadcast.sendMessage('dice-plus/isReady', { requestId: newId('ready'), timestamp: Date.now() }, { destination: 'ALL' });
      } catch (error) {
        console.warn('Could not ask for Dice+:', error);
      }
    }

    async function withDicePlus(notation) {
      const rollId = newId('roll');
      let timer;
      const answer = new Promise((resolve) => {
        waiting.set(rollId, resolve);
        timer = setTimeout(() => settle(rollId, { error: 'no answer' }), timeoutMs);
      });
      try {
        const [playerId, playerName] = await Promise.all([OBR.player.getId(), OBR.player.getName()]);
        await OBR.broadcast.sendMessage('dice-plus/roll-request', {
          rollId, playerId, playerName,
          rollTarget: 'everyone',
          diceNotation: notation,
          showResults: false, // the OwlCloud chat shows them
          timestamp: Date.now(),
          source,
        }, { destination: 'ALL' });
      } catch (error) {
        settle(rollId, { error });
      }
      const { result, error } = await answer;
      clearTimeout(timer);
      if (result) return { total: Number(result.totalValue), groups: result.groups || [], source: 'dice+' };
      console.warn('Dice+ did not roll this, rolling here instead:', error);
      if (error === 'no answer') { ready = false; askReady(); }
      return null;
    }

    /** Roll a formula. Gives { total, groups, notation }, or null if it can't be rolled. */
    async function roll(formula) {
      const parsed = parse(formula);
      if (!parsed) return null;
      const result = (ready && parsed.notation && await withDicePlus(parsed.notation)) || rollHere(parsed);
      return { ...result, notation: parsed.notation || String(formula).trim() };
    }

    return { roll, askReady, isReady: () => ready };
  }

  root.OwlDice = { parse, rollHere, fillIn, attackBonus, describe, keptD20, signedText, createRoller };
})(typeof window !== 'undefined' ? window : globalThis);
