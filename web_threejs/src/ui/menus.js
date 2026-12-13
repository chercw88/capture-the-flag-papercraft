import {
  ENEMY_AI_PROFILES,
  MatchPhase,
  PALETTE,
  Team,
  getDifficultyProfile,
} from '../game/constants.js';
import { MAP_LIST, getMapDef } from '../game/maps.js';
import { audioEngine } from '../game/audio.js';

// Handcrafted Paper-Craft Title Screen (4-Map Selector + Difficulty Clarity), Pause Menu,
// Comfort Settings Modal, and Victory 6-Player Stats Summary with Next Map button.

export class MenuUI {
  constructor(uiLayer, matchCtrl, settingsApi = null) {
    this.uiLayer = uiLayer;
    this.matchCtrl = matchCtrl;
    this.settingsApi = settingsApi;

    this._mapButtons = [];
    this._diffButtons = [];
    this._pauseDiffButtons = [];
    this._settingButtons = [];
    this._buildTitle();
    this._buildPause();
    this._buildVictory();
    this._buildSettingsDialog();
    this.syncMapAndDifficulty();
  }

  _buildTitle() {
    this.titleOverlay = document.createElement('div');
    this.titleOverlay.className = 'menu-overlay';
    this.titleOverlay.dataset.role = 'title-overlay';

    const card = document.createElement('div');
    card.className = 'paper-card title-card';
    card.dataset.role = 'title-card';
    this.titleCardEl = card;

    const pill = document.createElement('div');
    pill.className = 'pill';
    pill.textContent = '3v3 PAPER-CRAFT PAINTBALL • v10 (4 Maps • Three.js + Blender)';

    const h1 = document.createElement('h1');
    h1.className = 'hero-title';
    h1.textContent = 'CAPTURE THE FLAG';

    const sub = document.createElement('p');
    sub.className = 'hero-sub';
    sub.textContent = 'Grab the Cobalt Flag, splatter rivals with paintballs, collect superpowers, and bring it home!';

    // 4-Map Selector Row + 1-line Map Caption
    const mapGroup = document.createElement('div');
    mapGroup.className = 'selector-group';

    const mapRow = document.createElement('div');
    mapRow.className = 'map-row';
    mapRow.dataset.role = 'map-row';
    MAP_LIST.forEach((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'paper-btn map-btn';
      btn.dataset.map = m.id;
      const badgeHtml = m.hasWater
        ? `<span class="map-btn-badge map-btn-badge--water">${m.badge || 'WATER'}</span>`
        : `<span class="map-btn-badge">${m.badge || 'MAP'}</span>`;
      btn.innerHTML = `<span class="map-btn-name">${m.name}</span>${badgeHtml}`;
      btn.addEventListener('click', () => {
        audioEngine.playSfx('ui_click', -7.0);
        this.matchCtrl.setMap(m.id);
        this.syncMapAndDifficulty();
      });
      mapRow.appendChild(btn);
      this._mapButtons.push(btn);
    });

    this.mapDescEl = document.createElement('div');
    this.mapDescEl.className = 'selector-desc';
    this.mapDescEl.dataset.role = 'map-desc';

    mapGroup.append(mapRow, this.mapDescEl);

    // Difficulty Selector Row + 1-line Difficulty Caption
    const diffGroup = document.createElement('div');
    diffGroup.className = 'selector-group';

    const diffRow = document.createElement('div');
    diffRow.className = 'diff-row';
    diffRow.dataset.role = 'diff-row';
    ENEMY_AI_PROFILES.forEach((prof, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'paper-btn diff-btn';
      btn.dataset.diff = String(idx);
      btn.textContent = prof.label;
      btn.addEventListener('click', () => {
        audioEngine.playSfx('ui_click', -7.0);
        this.matchCtrl.setDifficulty(idx);
        this.syncMapAndDifficulty();
      });
      diffRow.appendChild(btn);
      this._diffButtons.push(btn);
    });

    this.diffDescEl = document.createElement('div');
    this.diffDescEl.className = 'selector-desc';
    this.diffDescEl.dataset.role = 'diff-desc';

    diffGroup.append(diffRow, this.diffDescEl);

    const actionsRow = document.createElement('div');
    actionsRow.className = 'title-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'paper-btn play-btn';
    playBtn.dataset.role = 'play-btn';
    playBtn.textContent = 'PLAY 3v3 MATCH';
    playBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -5.0);
      this.matchCtrl.startNewMatch();
    });

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'paper-btn paper-btn--cardboard settings-trigger-btn';
    settingsBtn.dataset.role = 'settings-btn';
    settingsBtn.dataset.action = 'open-settings';
    settingsBtn.textContent = 'SETTINGS';
    settingsBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -6.0);
      this.openSettings();
    });

    actionsRow.append(playBtn, settingsBtn);

    const tip = document.createElement('p');
    tip.className = 'control-tip';
    tip.textContent = 'Mobile: Big Twin-Stick Wheels + DASH   |   Desktop: WASD + Mouse + Space';

    card.append(pill, h1, sub, mapGroup, diffGroup, actionsRow, tip);
    this.titleOverlay.appendChild(card);
    this.uiLayer.appendChild(this.titleOverlay);
  }

  syncMapAndDifficulty() {
    this._refreshMapButtons();
    this._refreshDiffButtons();
  }

  onMapChanged() {
    this._refreshMapButtons();
  }

  onDifficultyChanged() {
    this._refreshDiffButtons();
  }

  _refreshMapButtons() {
    const activeDef = getMapDef(this.matchCtrl.mapId);
    const activeId = activeDef?.id || this.matchCtrl.mapId;
    this._mapButtons.forEach((btn) => {
      const id = btn.dataset.map;
      const def = getMapDef(id);
      const active = id === activeId;
      btn.classList.toggle('paper-btn--aqua', active && Boolean(def?.hasWater));
      btn.classList.toggle('paper-btn--blue', active && !def?.hasWater);
      btn.classList.toggle('paper-btn--cardboard', !active);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (this.mapDescEl && activeDef) {
      this.mapDescEl.textContent = `${activeDef.fullName} — ${activeDef.subtitle}`;
    }
    if (this.pauseMapBadgeEl && activeDef) {
      this.pauseMapBadgeEl.textContent = `MAP: ${activeDef.fullName.toUpperCase()}`;
    }
  }

  _refreshDiffButtons() {
    const prof = getDifficultyProfile(this.matchCtrl.difficulty);
    this._diffButtons.forEach((btn, i) => {
      const active = i === this.matchCtrl.difficulty;
      btn.classList.toggle('paper-btn--blue', active);
      btn.classList.toggle('paper-btn--cardboard', !active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    this._pauseDiffButtons.forEach((btn, i) => {
      const active = i === this.matchCtrl.difficulty;
      btn.classList.toggle('paper-btn--blue', active);
      btn.classList.toggle('paper-btn--cardboard', !active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (this.diffDescEl && prof) {
      this.diffDescEl.textContent = prof.desc;
    }
  }

  _buildPause() {
    this.pauseOverlay = document.createElement('div');
    this.pauseOverlay.className = 'menu-overlay menu-overlay--dark';
    this.pauseOverlay.hidden = true;

    const card = document.createElement('div');
    card.className = 'paper-card pause-card';

    const h2 = document.createElement('h2');
    h2.className = 'pause-title';
    h2.textContent = 'MATCH PAUSED';

    this.pauseMapBadgeEl = document.createElement('div');
    this.pauseMapBadgeEl.className = 'pause-map-badge';
    this.pauseMapBadgeEl.dataset.role = 'pause-map-badge';
    this.pauseMapBadgeEl.textContent = 'MAP: STUDIO COURTYARD';

    const pauseDiffRow = document.createElement('div');
    pauseDiffRow.className = 'pause-diff-row';
    pauseDiffRow.dataset.role = 'pause-diff-row';
    ENEMY_AI_PROFILES.forEach((prof, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'paper-btn pause-diff-btn';
      btn.dataset.diff = String(idx);
      btn.textContent = prof.label;
      btn.addEventListener('click', () => {
        audioEngine.playSfx('ui_click', -7.0);
        this.matchCtrl.setDifficulty(idx);
        this.syncMapAndDifficulty();
      });
      pauseDiffRow.appendChild(btn);
      this._pauseDiffButtons.push(btn);
    });

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'paper-btn paper-btn--green';
    resumeBtn.textContent = 'RESUME';
    resumeBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -6.0);
      this.matchCtrl.setPaused(false);
    });

    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'paper-btn paper-btn--blue';
    restartBtn.textContent = 'RESTART MATCH';
    restartBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -6.0);
      this.matchCtrl.startNewMatch();
    });

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'paper-btn paper-btn--cardboard settings-trigger-btn';
    settingsBtn.dataset.role = 'pause-settings-btn';
    settingsBtn.dataset.action = 'open-settings';
    settingsBtn.textContent = 'SETTINGS';
    settingsBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -6.0);
      this.openSettings();
    });

    const titleBtn = document.createElement('button');
    titleBtn.type = 'button';
    titleBtn.className = 'paper-btn paper-btn--ink';
    titleBtn.textContent = 'MAIN TITLE';
    titleBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -6.0);
      this.matchCtrl.returnToTitle();
    });

    card.append(h2, this.pauseMapBadgeEl, pauseDiffRow, resumeBtn, restartBtn, settingsBtn, titleBtn);
    this.pauseOverlay.appendChild(card);
    this.uiLayer.appendChild(this.pauseOverlay);
  }

  _buildSettingsDialog() {
    this.settingsDialog = document.createElement('dialog');
    this.settingsDialog.className = 'paper-card settings-dialog';
    this.settingsDialog.dataset.role = 'settings-modal';
    this.settingsDialog.setAttribute('closedby', 'any');
    this.settingsDialog.setAttribute('aria-labelledby', 'settings-dialog-title');

    const header = document.createElement('div');
    header.className = 'settings-header';

    const title = document.createElement('h1');
    title.id = 'settings-dialog-title';
    title.className = 'settings-title';
    title.textContent = 'COMFORT SETTINGS';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'paper-btn paper-btn--ink settings-close-btn';
    closeBtn.dataset.role = 'settings-close';
    closeBtn.setAttribute('aria-label', 'Close Settings');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -7.0);
      this.settingsDialog.close();
    });

    header.append(title, closeBtn);

    const body = document.createElement('div');
    body.className = 'settings-rows';

    const groups = [
      {
        key: 'wheelSize',
        label: 'WHEEL SIZE',
        options: [
          { label: 'COMPACT', value: 'compact' },
          { label: 'LARGE', value: 'large' },
          { label: 'XL', value: 'xl' },
        ],
        parse: (v) => v,
      },
      {
        key: 'aimSensitivity',
        label: 'AIM SENSITIVITY',
        options: [
          { label: '0.7x', value: '0.7' },
          { label: '1.0x', value: '1.0' },
          { label: '1.3x', value: '1.3' },
        ],
        parse: (v) => Number(v),
      },
      {
        key: 'minimap',
        label: 'MINIMAP',
        options: [
          { label: 'ON', value: 'true' },
          { label: 'OFF', value: 'false' },
        ],
        parse: (v) => v === 'true',
      },
      {
        key: 'haptics',
        label: 'HAPTICS',
        options: [
          { label: 'ON', value: 'true' },
          { label: 'OFF', value: 'false' },
        ],
        parse: (v) => v === 'true',
      },
      {
        key: 'graphics',
        label: 'GRAPHICS',
        options: [
          { label: 'HIGH', value: 'high' },
          { label: 'ECO', value: 'eco' },
        ],
        parse: (v) => v,
      },
    ];

    for (const grp of groups) {
      const row = document.createElement('div');
      row.className = 'settings-row';

      const lbl = document.createElement('span');
      lbl.className = 'settings-row-label';
      lbl.textContent = grp.label;

      const pills = document.createElement('div');
      pills.className = 'settings-pill-group';

      for (const opt of grp.options) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'paper-btn settings-opt-btn';
        btn.textContent = opt.label;
        btn.dataset.setting = grp.key;
        btn.dataset.value = opt.value;
        btn.addEventListener('click', () => {
          audioEngine.playSfx('ui_click', -7.0);
          const nextVal = grp.parse(opt.value);
          if (this.settingsApi?.applySettings) {
            const updated = this.settingsApi.applySettings({ [grp.key]: nextVal });
            this.syncSettings(updated);
          }
          if (grp.key === 'haptics' && nextVal) {
            audioEngine.haptic?.(14);
          }
        });
        pills.appendChild(btn);
        this._settingButtons.push(btn);
      }

      row.append(lbl, pills);
      body.appendChild(row);
    }

    const footer = document.createElement('form');
    footer.method = 'dialog';
    footer.className = 'settings-footer';
    const doneBtn = document.createElement('button');
    doneBtn.type = 'submit';
    doneBtn.value = 'done';
    doneBtn.className = 'paper-btn paper-btn--green settings-done-btn';
    doneBtn.dataset.role = 'settings-done';
    doneBtn.textContent = 'DONE';
    doneBtn.setAttribute('autofocus', '');
    footer.appendChild(doneBtn);

    this.settingsDialog.append(header, body, footer);

    this.settingsDialog.addEventListener('close', () => {
      this.settingsDialog.returnValue = '';
    });

    // Progressive-enhancement fallback for browsers without <dialog closedby="any">
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const r = this.settingsDialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      this.settingsDialog.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e);
      });
      this.settingsDialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e)) {
          this.settingsDialog.close();
        }
        pressedOutside = false;
      });
    }

    this.uiLayer.appendChild(this.settingsDialog);
    if (this.settingsApi?.getSettings) {
      this.syncSettings(this.settingsApi.getSettings());
    }
  }

  openSettings() {
    if (this.settingsApi?.getSettings) {
      this.syncSettings(this.settingsApi.getSettings());
    }
    if (!this.settingsDialog.open) {
      this.settingsDialog.showModal();
    }
  }

  closeSettings() {
    if (this.settingsDialog.open) {
      this.settingsDialog.close();
    }
  }

  syncSettings(settings) {
    if (!settings) return;
    for (const btn of this._settingButtons) {
      const key = btn.dataset.setting;
      const raw = btn.dataset.value;
      let isMatch = false;
      if (key === 'aimSensitivity') {
        isMatch = Math.abs(Number(raw) - Number(settings.aimSensitivity)) < 0.05;
      } else if (key === 'minimap' || key === 'haptics') {
        isMatch = (raw === 'true') === Boolean(settings[key]);
      } else {
        isMatch = raw === String(settings[key]);
      }
      btn.classList.toggle('paper-btn--blue', isMatch);
      btn.classList.toggle('paper-btn--cardboard', !isMatch);
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    }
  }

  _buildVictory() {
    this.victoryOverlay = document.createElement('div');
    this.victoryOverlay.className = 'menu-overlay menu-overlay--dark';
    this.victoryOverlay.hidden = true;

    const card = document.createElement('div');
    card.className = 'paper-card victory-card';

    this.vicTitleEl = document.createElement('h2');
    this.vicTitleEl.className = 'victory-title';
    this.vicTitleEl.textContent = 'CORAL VICTORY!';

    this.vicScoreEl = document.createElement('div');
    this.vicScoreEl.className = 'victory-score';

    this.vicStatsEl = document.createElement('div');
    this.vicStatsEl.className = 'victory-stats';

    const rosters = document.createElement('div');
    rosters.className = 'victory-rosters';
    this.redSquadEl = document.createElement('div');
    this.redSquadEl.className = 'victory-squad';
    this.blueSquadEl = document.createElement('div');
    this.blueSquadEl.className = 'victory-squad victory-squad--blue';
    rosters.append(this.redSquadEl, this.blueSquadEl);

    const actions = document.createElement('div');
    actions.className = 'victory-actions';

    const againBtn = document.createElement('button');
    againBtn.type = 'button';
    againBtn.className = 'paper-btn';
    againBtn.textContent = 'PLAY AGAIN';
    againBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -5.0);
      this.matchCtrl.startNewMatch();
    });

    const nextMapBtn = document.createElement('button');
    nextMapBtn.type = 'button';
    nextMapBtn.className = 'paper-btn paper-btn--blue';
    nextMapBtn.dataset.role = 'next-map-btn';
    nextMapBtn.textContent = 'NEXT MAP';
    nextMapBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -5.0);
      this.matchCtrl.setMap(this.matchCtrl.getNextMapId());
      this.matchCtrl.startNewMatch();
    });

    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'paper-btn paper-btn--cardboard';
    homeBtn.textContent = 'TITLE';
    homeBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -5.0);
      this.matchCtrl.returnToTitle();
    });

    actions.append(againBtn, nextMapBtn, homeBtn);
    card.append(this.vicTitleEl, this.vicScoreEl, this.vicStatsEl, rosters, actions);
    this.victoryOverlay.appendChild(card);
    this.uiLayer.appendChild(this.victoryOverlay);
  }

  _renderSquad(el, title, entries) {
    el.innerHTML = `<div class="victory-squad-hdr">${title}</div>`;
    for (const e of entries) {
      const row = document.createElement('div');
      row.className = 'victory-squad-row';
      row.innerHTML = `<span>${e.short}${e.isPlayer ? ' ★' : ''}</span><span>${e.kills}</span>`;
      el.appendChild(row);
    }
  }

  onPhaseChanged(phase) {
    this.titleOverlay.hidden = phase !== MatchPhase.TITLE;
    this.pauseOverlay.hidden = phase !== MatchPhase.PAUSED;
    this.victoryOverlay.hidden = phase !== MatchPhase.VICTORY;
    this.syncMapAndDifficulty();

    if (phase === MatchPhase.PLAYING || phase === MatchPhase.VICTORY) {
      this.closeSettings();
    }

    if (phase === MatchPhase.VICTORY) {
      const mc = this.matchCtrl;
      const redWon = mc.winnerTeam === Team.RED;
      this.vicTitleEl.textContent = redWon ? 'CORAL VICTORY!' : 'COBALT WINS!';
      this.vicTitleEl.style.color = redWon ? PALETTE.RED_PRIMARY : PALETTE.BLUE_PRIMARY;
      this.vicScoreEl.textContent = `CORAL  ${mc.scores[0]}   -   ${mc.scores[1]}  COBALT`;
      this.vicStatsEl.textContent =
        `Your Kills: ${mc.playerTags}   |   Flags Captured: ${mc.playerCaptures}   |   Returns: ${mc.playerReturns}   |   Team Kills: ${mc.redTotalTags} - ${mc.blueTotalTags}`;
      this._renderSquad(this.redSquadEl, 'CORAL SQUAD KILLS', mc.redRosterStats);
      this._renderSquad(this.blueSquadEl, 'COBALT SQUAD KILLS', mc.blueRosterStats);
    }
  }
}
