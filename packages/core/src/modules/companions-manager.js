/**
 * Companions Manager Module
 *
 * Handles companion/familiar display and interaction.
 * - Displays companion stats, abilities, and actions
 * - Provides attack and damage roll buttons for companion actions
 *
 * Loaded as a plain script (no ES6 modules) to export to window.
 */

(function() {
  'use strict';

  /**
   * Build and display companions list
   * @param {Array} companions - Array of companion objects
   */
  function buildCompanionsDisplay(companions) {
    const container = document.getElementById('companions-container');
    const section = document.getElementById('companions-section');

    // Show the companions section
    section.style.display = 'block';

    container.innerHTML = '';

    companions.forEach(companion => {
      debug.log('DEBUG: Companion object in popup:', companion);
      debug.log('DEBUG: Companion abilities:', companion.abilities);
      debug.log('DEBUG: Companion abilities keys:', Object.keys(companion.abilities));

      const companionCard = document.createElement('div');
      companionCard.className = 'action-card';
      companionCard.style.background = 'var(--bg-card)';
      companionCard.style.borderColor = 'var(--border-card)';

      // Header with name and basic info
      const header = document.createElement('div');
      header.className = 'action-header';
      header.style.cursor = 'pointer';

      const nameDiv = document.createElement('div');
      nameDiv.innerHTML = `
        <div class="action-name">${escapeHTML(companion.name)}</div>
        <div style="font-size: 0.85em; color: var(--text-secondary); font-style: italic;">
          ${escapeHTML(companion.size)} ${escapeHTML(companion.type)}${companion.alignment ? ', ' + escapeHTML(companion.alignment) : ''}
        </div>
      `;

      header.appendChild(nameDiv);
      companionCard.appendChild(header);

      // Stats block
      const statsDiv = document.createElement('div');
      statsDiv.className = 'action-description expanded';
      statsDiv.style.display = 'block';
      statsDiv.style.background = 'var(--bg-secondary)';
      statsDiv.style.padding = '12px';
      statsDiv.style.borderRadius = '4px';
      statsDiv.style.marginTop = '10px';

      let statsHTML = '<div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 10px;">';

      // AC, HP, Speed
      if (companion.ac) statsHTML += `<div><strong>AC:</strong> ${escapeHTML(companion.ac)}</div>`;
      if (companion.hpMax && companion.hpCurrent !== undefined) statsHTML += `<div><strong>HP:</strong> ${escapeHTML(companion.hpCurrent)} / ${escapeHTML(companion.hpMax)}</div>`;
      else if (companion.hp || companion.hpMax) statsHTML += `<div><strong>HP:</strong> ${escapeHTML(companion.hp || companion.hpMax)}</div>`;
      if (companion.speed) statsHTML += `<div style="grid-column: span 3;"><strong>Speed:</strong> ${escapeHTML(companion.speed)}</div>`;

      statsHTML += '</div>';

      // Abilities
      if (Object.keys(companion.abilities).length > 0) {
        statsHTML += '<div style="display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; text-align: center; margin: 10px 0; padding: 8px; background: var(--bg-tertiary); border-radius: 4px;">';
        ['str', 'dex', 'con', 'int', 'wis', 'cha'].forEach(ability => {
          if (companion.abilities[ability]) {
            const abil = companion.abilities[ability];
            statsHTML += `
              <div>
                <div style="font-weight: bold; font-size: 0.75em; color: var(--text-secondary);">${ability.toUpperCase()}</div>
                <div style="font-size: 1.1em; color: var(--text-primary);">${abil.score}</div>
                <div style="font-size: 0.9em; color: var(--accent-success);">(${abil.modifier >= 0 ? '+' : ''}${abil.modifier})</div>
              </div>
            `;
          }
        });
        statsHTML += '</div>';
      }

      // Senses, Languages, PB
      if (companion.senses) statsHTML += `<div style="margin: 5px 0; color: var(--text-primary);"><strong>Senses:</strong> ${escapeHTML(companion.senses)}</div>`;
      if (companion.languages) statsHTML += `<div style="margin: 5px 0; color: var(--text-primary);"><strong>Languages:</strong> ${escapeHTML(companion.languages)}</div>`;
      if (companion.proficiencyBonus) statsHTML += `<div style="margin: 5px 0; color: var(--text-primary);"><strong>Proficiency Bonus:</strong> +${companion.proficiencyBonus}</div>`;

      // Features
      if (companion.features && companion.features.length > 0) {
        statsHTML += '<div style="margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border-color);">';
        companion.features.forEach(feature => {
          statsHTML += `<div style="margin: 8px 0; color: var(--text-primary);"><strong>${escapeHTML(feature.name)}.</strong> ${escapeHTML(feature.description)}</div>`;
        });
        statsHTML += '</div>';
      }

      // Actions with attack buttons
      if (companion.actions && companion.actions.length > 0) {
        statsHTML += '<div style="margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border-color); color: var(--text-primary);"><strong>Actions</strong></div>';
        companion.actions.forEach(action => {
          // "+4" or "-1"; companions added on the sheet may have no bonus or no reach.
          const bonus = Number(action.attackBonus);
          const hasBonus = action.attackBonus !== null && action.attackBonus !== '' && Number.isFinite(bonus);
          const signedBonus = hasBonus ? `${bonus >= 0 ? '+' : ''}${bonus}` : '';
          const line = [
            `<strong>${escapeHTML(action.name)}.</strong>`,
            hasBonus ? `${escapeHTML(action.kind || 'Attack')}: ${signedBonus} to hit${action.reach ? `, ${escapeHTML(action.reach)}` : ''}.` : '',
            action.hitText || action.damage ? `<em>Hit:</em> ${escapeHTML(action.hitText || action.damage)}` : '',
          ].filter(Boolean).join(' ');
          statsHTML += `
            <div style="margin: 10px 0; padding: 8px; background: var(--bg-action); border: 1px solid var(--accent-danger); border-radius: 4px;">
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <div style="color: var(--text-primary);">
                  ${line}
                </div>
                <div style="display: flex; gap: 8px;">
                  ${hasBonus ? `<button class="attack-btn companion-attack-btn" data-name="${escapeHTML(companion.name)} - ${escapeHTML(action.name)}" data-bonus="${bonus}">Attack</button>` : ''}
                  ${action.damage ? `<button class="damage-btn companion-damage-btn" data-name="${escapeHTML(companion.name)} - ${escapeHTML(action.name)}" data-damage="${escapeHTML(action.damage)}">Damage</button>` : ''}
                </div>
              </div>
            </div>
          `;
        });
      }

      statsDiv.innerHTML = statsHTML;
      companionCard.appendChild(statsDiv);

      // Add event listeners for attack/damage buttons
      companionCard.querySelectorAll('.companion-attack-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const name = btn.dataset.name;
          const bonus = parseInt(btn.dataset.bonus, 10) || 0;

          // Announce companion attack
          const announcement = `&{template:default} {{name=${characterData.name}'s ${name} attacks!}} {{Type=Companion Attack}}`;
          const messageData = {
            action: 'announceSpell',
            message: announcement,
            color: characterData.notificationColor
          };

          sendToRoll20(messageData);

          roll(`${name} - Attack`, `1d20${bonus >= 0 ? '+' : ''}${bonus}`);
        });
      });

      companionCard.querySelectorAll('.companion-damage-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const name = btn.dataset.name;
          const damage = btn.dataset.damage;

          // Announce companion damage
          const announcement = `&{template:default} {{name=${characterData.name}'s ${name} deals damage!}} {{Type=Companion Damage}}`;
          const messageData = {
            action: 'announceSpell',
            message: announcement,
            color: characterData.notificationColor
          };

          sendToRoll20(messageData);

          roll(`${name} - Damage`, damage);
        });
      });

      container.appendChild(companionCard);
    });
  }

  // Export function to globalThis
  Object.assign(globalThis, {
    buildCompanionsDisplay
  });

  debug.log('Companions Manager module loaded');

})();
