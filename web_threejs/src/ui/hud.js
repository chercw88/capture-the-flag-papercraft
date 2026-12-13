import * as THREE from 'three';
import {
  ARENA_HALF_D,
  ARENA_HALF_W,
  BLUE_BASE_POS,
  FlagState,
  MatchPhase,
  PALETTE,
  RED_BASE_POS,
  Team,
  WIN_SCORE,
  getDifficultyProfile,
} from '../game/constants.js';
import { getMapDef } from '../game/maps.js';
import { audioEngine } from '../game/audio.js';
import { PaperWheelJoystick } from './joystick.js';

// Handcrafted Paper-Craft Gameplay HUD:
// - Top Coral vs Cobalt Scoreboard + Gold Pips + Timer (with subtle Map • Difficulty caption)
// - Top 6-Player Killboard Strip (YOU, Pip, Bram vs Zed, Nori, Tuck)
// - Animated Multi-Kill Streak Paper Ribbon + Event Feed Ribbon
// - Top-Left KILLS | FLAGS Badge + Live Paper-Craft Tactical Minimap (with river & bridges!)
// - Floating Projected Damage Tags (-20 / -18 / KO!) + Reticle Hitmarker Ticks
// - Bottom HP Card (with gold damage-drain trail & low-HP pulse) + Superpower Countdown Bar + Water Wading Pill + Carry Banner
// - HUGE Left Move & Right Manual Aim Wheels + Tactile DASH / JUMP! Button
// - Offscreen Flag Edge Pointers + Target Reticle Overlay + Utility Buttons

export class GameHUD {
  constructor(uiLayer, matchCtrl) {
    this.uiLayer = uiLayer;
    this.matchCtrl = matchCtrl;

    this._feedTimer = 0;
    this._streakTimer = 0;
    this._lastHp = 100;
    this._hpPct = 1.0;
    this._hpTrailPct = 1.0;
    this._hpFlashTimer = 0;
    this._hudAnimTime = 0;
    this._activePowerupId = '';
    this._powerupTimeLeft = 0;
    this._lastRedKillsSum = 0;
    this._lastBlueKillsSum = 0;
    this._isJumpStyled = false;
    this.minimapVisible = true;

    this._hitmarkerTimer = 0;
    this._hitmarkerDuration = 0.22;
    this._hitmarkerIsKill = false;
    this._hitmarkerWorldPos = new THREE.Vector3();
    this._damageTags = [];

    this._projVec = new THREE.Vector3();

    this._buildDom();
    this.updateMatchBadge();
  }

  _buildDom() {
    this.root = document.createElement('div');
    this.root.className = 'hud-root';
    this.root.dataset.wheelSize = 'large';
    this.root.hidden = true;
    this.uiLayer.appendChild(this.root);

    // Subtle warm edge vignette & damage flash border
    const vig = document.createElement('div');
    vig.className = 'hud-vignette';
    this.root.appendChild(vig);

    this.damageFlashEl = document.createElement('div');
    this.damageFlashEl.className = 'hud-damage-flash';
    this.root.appendChild(this.damageFlashEl);

    // Crisp 2D Target Reticle & Hitmarker overlay canvas
    this.reticleCanvas = document.createElement('canvas');
    this.reticleCanvas.className = 'hud-reticle-canvas';
    this.root.appendChild(this.reticleCanvas);
    this.reticleCtx = this.reticleCanvas.getContext('2d');

    // Floating projected combat damage tags layer (-20 / -18 / KO!)
    this.damageLayer = document.createElement('div');
    this.damageLayer.className = 'damage-tag-layer';
    this.root.appendChild(this.damageLayer);

    // Top-center stack: Scoreboard + 6-Player Killboard Strip + Streak Ribbon + Event Feed
    const topStack = document.createElement('div');
    topStack.className = 'hud-top-stack';
    this.root.appendChild(topStack);

    const scoreBar = document.createElement('div');
    scoreBar.className = 'hud-scoreboard';
    topStack.appendChild(scoreBar);

    const redWing = this._makeScoreWing(Team.RED);
    scoreBar.appendChild(redWing.el);
    this.redScoreEl = redWing.scoreEl;
    this.redFlagEl = redWing.flagEl;
    this.redPips = redWing.pips;

    const timerCard = document.createElement('div');
    timerCard.className = 'timer-card';
    timerCard.innerHTML = `<div class="timer-cap" data-role="timer-cap">COURTYARD • STD</div><div class="timer-val">03:00</div>`;
    this.timerCapEl = timerCard.querySelector('.timer-cap');
    this.timerValEl = timerCard.querySelector('.timer-val');
    scoreBar.appendChild(timerCard);

    const blueWing = this._makeScoreWing(Team.BLUE);
    scoreBar.appendChild(blueWing.el);
    this.blueScoreEl = blueWing.scoreEl;
    this.blueFlagEl = blueWing.flagEl;
    this.bluePips = blueWing.pips;

    // 6-Player Per-Player Killboard Strip directly below scoreboard
    this.killboardStrip = document.createElement('div');
    this.killboardStrip.className = 'killboard-strip';
    this.killboardStrip.dataset.role = 'killboard-strip';
    this.redKillWing = document.createElement('div');
    this.redKillWing.className = 'kill-wing kill-wing--red';
    this.blueKillWing = document.createElement('div');
    this.blueKillWing.className = 'kill-wing kill-wing--blue';
    this.killboardStrip.append(this.redKillWing, this.blueKillWing);
    topStack.appendChild(this.killboardStrip);

    // Animated Paper-Ribbon Multi-Kill Streak Banner (never obscures center reticle)
    this.streakBanner = document.createElement('div');
    this.streakBanner.className = 'streak-ribbon';
    this.streakBanner.dataset.role = 'streak-banner';
    this.streakBanner.hidden = true;
    topStack.appendChild(this.streakBanner);

    // Event Feed Ribbon
    this.feedEl = document.createElement('div');
    this.feedEl.className = 'hud-feed';
    this.feedEl.hidden = true;
    topStack.appendChild(this.feedEl);

    // Top-Left Stack: KILLS | FLAGS Badge + Live Paper-Craft Tactical Minimap
    this.topLeftStack = document.createElement('div');
    this.topLeftStack.className = 'hud-top-left';
    this.root.appendChild(this.topLeftStack);

    this.statsCard = document.createElement('div');
    this.statsCard.className = 'hud-stats-card';
    this.statsCard.dataset.role = 'stats-card';
    this.statsCard.innerHTML = `
      <span class="stat-pair"><span class="stat-lbl">KILLS</span><span class="stat-val stat-val--kills">0</span></span>
      <span class="stat-divider">|</span>
      <span class="stat-pair"><span class="stat-lbl">FLAGS</span><span class="stat-val stat-val--flags">0</span></span>
    `;
    this.killsValEl = this.statsCard.querySelector('.stat-val--kills');
    this.flagsValEl = this.statsCard.querySelector('.stat-val--flags');
    this.topLeftStack.appendChild(this.statsCard);

    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.className = 'hud-minimap';
    this.minimapCanvas.dataset.role = 'minimap';
    this.minimapCanvas.setAttribute('aria-label', 'Tactical Arena Minimap');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.topLeftStack.appendChild(this.minimapCanvas);

    // Top-Right Utility Buttons: TOUCH/KEYS, SFX/MUTE, Pause
    const utilBar = document.createElement('div');
    utilBar.className = 'hud-util-bar';
    this.root.appendChild(utilBar);

    this.touchToggleBtn = document.createElement('button');
    this.touchToggleBtn.type = 'button';
    this.touchToggleBtn.className = 'paper-btn paper-btn--cardboard hud-util-btn';
    this.touchToggleBtn.textContent = 'TOUCH';
    this.touchToggleBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -8.0);
      this.matchCtrl.showTouchControls = !this.matchCtrl.showTouchControls;
      this.touchLayer.hidden = !this.matchCtrl.showTouchControls;
      this.touchToggleBtn.textContent = this.matchCtrl.showTouchControls ? 'TOUCH' : 'KEYS';
    });

    this.muteBtn = document.createElement('button');
    this.muteBtn.type = 'button';
    this.muteBtn.className = 'paper-btn paper-btn--green hud-util-btn';
    this.muteBtn.textContent = 'SFX';
    this.muteBtn.addEventListener('click', () => {
      const m = audioEngine.toggleMute();
      this.muteBtn.textContent = m ? 'MUTE' : 'SFX';
    });

    const pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.className = 'paper-btn paper-btn--ink hud-util-btn';
    pauseBtn.textContent = '||';
    pauseBtn.setAttribute('aria-label', 'Pause Match');
    pauseBtn.addEventListener('click', () => {
      audioEngine.playSfx('ui_click', -8.0);
      this.matchCtrl.setPaused(true);
    });

    utilBar.append(this.touchToggleBtn, this.muteBtn, pauseBtn);

    // Bottom-Center Stack: Carry Banner, Water Wading Pill, Superpower Active Pill, HP Card
    const botStack = document.createElement('div');
    botStack.className = 'hud-bottom-center';
    this.root.appendChild(botStack);

    this.carryBanner = document.createElement('div');
    this.carryBanner.className = 'carry-banner';
    this.carryBanner.textContent = 'CARRYING COBALT FLAG — RUN HOME!';
    this.carryBanner.hidden = true;
    botStack.appendChild(this.carryBanner);

    this.waterBanner = document.createElement('div');
    this.waterBanner.className = 'water-banner';
    this.waterBanner.dataset.role = 'water-banner';
    this.waterBanner.innerHTML = `<span class="water-banner-dot"></span><span>WADING IN WATER • SLOW</span>`;
    this.waterBanner.hidden = true;
    botStack.appendChild(this.waterBanner);

    this.powerupPill = document.createElement('div');
    this.powerupPill.className = 'powerup-pill';
    this.powerupPill.dataset.role = 'powerup-banner';
    this.powerupPill.hidden = true;
    this.powerupPill.innerHTML = `
      <div class="powerup-head">
        <span class="powerup-dot"></span>
        <span class="powerup-label">IMMUNITY 5.0s</span>
      </div>
      <div class="powerup-track"><div class="powerup-fill"></div></div>
    `;
    this.powerupDot = this.powerupPill.querySelector('.powerup-dot');
    this.powerupLbl = this.powerupPill.querySelector('.powerup-label');
    this.powerupFill = this.powerupPill.querySelector('.powerup-fill');
    botStack.appendChild(this.powerupPill);

    this.hpCard = document.createElement('div');
    this.hpCard.className = 'hp-card';
    this.hpCard.dataset.role = 'hp-card';
    this.hpCard.innerHTML = `
      <span class="hp-tag">HP</span>
      <div class="hp-track">
        <div class="hp-trail"></div>
        <div class="hp-fill"></div>
      </div>
      <span class="hp-val">100</span>
    `;
    this.hpTrailEl = this.hpCard.querySelector('.hp-trail');
    this.hpFillEl = this.hpCard.querySelector('.hp-fill');
    this.hpValEl = this.hpCard.querySelector('.hp-val');
    botStack.appendChild(this.hpCard);

    // Center Respawn Countdown Banner
    this.respawnBanner = document.createElement('div');
    this.respawnBanner.className = 'respawn-banner';
    this.respawnBanner.textContent = 'TAGGED OUT! REFOLDING IN 3.5s';
    this.respawnBanner.hidden = true;
    this.root.appendChild(this.respawnBanner);

    // Offscreen Flag Edge Pointers
    this.flagPointers = [0, 1].map((t) => {
      const el = document.createElement('div');
      el.className = `flag-pointer ${t === 0 ? 'flag-pointer--red' : 'flag-pointer--blue'}`;
      el.textContent = t === 0 ? 'CORAL FLAG' : 'COBALT FLAG';
      el.hidden = true;
      this.root.appendChild(el);
      return el;
    });

    // Mobile Twin-Stick Touch Layer (HUGE Move & Aim Wheels + DASH/JUMP! button)
    this.touchLayer = document.createElement('div');
    this.touchLayer.className = 'touch-layer';
    this.root.appendChild(this.touchLayer);

    this.moveWheel = new PaperWheelJoystick({
      isAimStick: false,
      accentColor: PALETTE.RED_PRIMARY,
      deadzone: 0.08,
      followThumb: true,
      onChange: (vx, vy, active) => {
        this.matchCtrl.setTouchMove(vx, vy, active);
      },
    });
    this.touchLayer.appendChild(this.moveWheel.element);

    this.aimWheel = new PaperWheelJoystick({
      isAimStick: true,
      accentColor: PALETTE.GOLD,
      deadzone: 0.06,
      manualDragThresholdPx: 10,
      followThumb: false,
      onPress: () => {
        this.matchCtrl.notifyTouchAimTap();
      },
      onChange: (vx, vy, active) => {
        this.matchCtrl.setTouchAim(vx, vy, active);
      },
    });
    this.touchLayer.appendChild(this.aimWheel.element);

    // Tactile Paper-Cut DASH / JUMP! Button cleanly above right Aim Wheel
    this.dashBtn = document.createElement('button');
    this.dashBtn.type = 'button';
    this.dashBtn.className = 'paper-btn dash-btn';
    this.dashBtn.dataset.role = 'dash-btn';
    this.dashBtn.innerHTML = `<span class="dash-btn-label">DASH</span><span class="dash-btn-cd"></span>`;
    this.dashLabelEl = this.dashBtn.querySelector('.dash-btn-label');
    this.dashCdEl = this.dashBtn.querySelector('.dash-btn-cd');
    this.dashBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.matchCtrl.triggerPlayerDash();
    });
    this.touchLayer.appendChild(this.dashBtn);
  }

  _makeScoreWing(team) {
    const el = document.createElement('div');
    el.className = `score-wing ${team === Team.RED ? 'score-wing--red' : 'score-wing--blue'}`;

    const info = document.createElement('div');
    info.className = 'score-wing-info';
    const nameEl = document.createElement('div');
    nameEl.className = 'score-team-name';
    nameEl.textContent = team === Team.RED ? 'CORAL TEAM' : 'COBALT TEAM';
    const flagEl = document.createElement('div');
    flagEl.className = 'score-flag-status';
    flagEl.textContent = 'FLAG: SAFE';
    const pipsWrap = document.createElement('div');
    pipsWrap.className = 'score-pips';
    const pips = [];
    for (let i = 0; i < WIN_SCORE; i++) {
      const pip = document.createElement('span');
      pip.className = 'score-pip';
      pipsWrap.appendChild(pip);
      pips.push(pip);
    }
    info.append(nameEl, flagEl, pipsWrap);

    const scoreEl = document.createElement('div');
    scoreEl.className = 'score-num';
    scoreEl.textContent = '0';

    if (team === Team.RED) el.append(info, scoreEl);
    else el.append(scoreEl, info);

    return { el, scoreEl, flagEl, pips };
  }

  applySettings(settings) {
    if (!settings) return;
    this.root.dataset.wheelSize = settings.wheelSize || 'large';
    this.aimWheel.setAimSensitivity(settings.aimSensitivity ?? 1.0);
    this.setMinimapEnabled(settings.minimap !== false);
    this.moveWheel.refreshLayout();
    this.aimWheel.refreshLayout();
    if (this.minimapVisible && !this.root.hidden) {
      this._drawMinimap();
    }
  }

  setMinimapEnabled(enabled) {
    this.minimapVisible = Boolean(enabled);
    this.minimapCanvas.hidden = !this.minimapVisible;
  }

  updateMatchBadge() {
    if (!this.timerCapEl) return;
    const mapDef = this.matchCtrl.arena?.getMapDef?.() || getMapDef(this.matchCtrl.mapId);
    const prof = getDifficultyProfile(this.matchCtrl.difficulty);
    const mapTag = (mapDef?.name || 'COURTYARD').toUpperCase();
    const diffTag = prof.shortLabel || (prof.id === 'STANDARD' ? 'STD' : prof.id);
    this.timerCapEl.textContent = `${mapTag} • ${diffTag}`;
  }

  onMapChanged() {
    this.updateMatchBadge();
    if (this.minimapVisible && !this.root.hidden) {
      this._drawMinimap();
    }
  }

  onDifficultyChanged() {
    this.updateMatchBadge();
  }

  onPhaseChanged(phase) {
    const playing = phase === MatchPhase.PLAYING;
    this.root.hidden = !playing;
    this.touchLayer.hidden = !this.matchCtrl.showTouchControls;
    if (!playing) {
      this.moveWheel.reset();
      this.aimWheel.reset();
      this._hpFlashTimer = 0;
      this.damageFlashEl.style.opacity = '0';
      this._activePowerupId = '';
      this._powerupTimeLeft = 0;
      this.powerupPill.hidden = true;
      this.waterBanner.hidden = true;
      this.streakBanner.hidden = true;
      this._streakTimer = 0;
      this._hitmarkerTimer = 0;
      this._clearDamageTags();
      this._setJumpBtnStyle(false);
    } else {
      this.updateMatchBadge();
      this.moveWheel.refreshLayout();
      this.aimWheel.refreshLayout();
      if (this.minimapVisible) this._drawMinimap();
    }
  }

  _clearDamageTags() {
    for (const tag of this._damageTags) {
      tag.el.remove();
    }
    this._damageTags.length = 0;
  }

  onHitFeedback(victim, damage, isKill) {
    if (!victim || !victim.position) return;

    this._hitmarkerIsKill = Boolean(isKill);
    this._hitmarkerDuration = isKill ? 0.34 : 0.22;
    this._hitmarkerTimer = this._hitmarkerDuration;
    this._hitmarkerWorldPos.set(victim.position.x, (victim.position.y || 0) + 0.95, victim.position.z);

    const tagEl = document.createElement('div');
    tagEl.className = `damage-tag${isKill ? ' damage-tag--ko' : ''}`;
    tagEl.dataset.role = 'damage-tag';
    tagEl.textContent = isKill ? 'KO!' : `-${Math.max(1, Math.round(damage))}`;
    this.damageLayer.appendChild(tagEl);

    const tag = {
      el: tagEl,
      worldPos: new THREE.Vector3(
        victim.position.x + (Math.random() - 0.5) * 0.28,
        (victim.position.y || 0) + 1.88,
        victim.position.z
      ),
      age: 0,
      life: isKill ? 0.95 : 0.78,
      isKill: Boolean(isKill),
    };
    this._damageTags.push(tag);
    if (this._damageTags.length > 12) {
      const old = this._damageTags.shift();
      old.el.remove();
    }

    const cam = this.matchCtrl.cameraRig?.camera;
    if (cam) {
      this._positionDamageTag(tag, cam, window.innerWidth, window.innerHeight);
    }
  }

  onStreakBanner(label, count) {
    if (!label) {
      this.streakBanner.hidden = true;
      this._streakTimer = 0;
      return;
    }
    this.streakBanner.textContent = label;
    this.streakBanner.className = 'streak-ribbon';
    if (count >= 4) this.streakBanner.classList.add('streak-ribbon--unstoppable');
    else if (count === 3) this.streakBanner.classList.add('streak-ribbon--triple');
    else this.streakBanner.classList.add('streak-ribbon--double');
    this.streakBanner.hidden = false;
    this.streakBanner.classList.remove('is-anim');
    void this.streakBanner.offsetWidth;
    this.streakBanner.classList.add('is-anim');
    this._streakTimer = 2.4;
  }

  onScoreChanged(redScore, blueScore) {
    this.redScoreEl.textContent = String(redScore);
    this.blueScoreEl.textContent = String(blueScore);
    this.redPips.forEach((p, i) => p.classList.toggle('is-filled', i < redScore));
    this.bluePips.forEach((p, i) => p.classList.toggle('is-filled', i < blueScore));
  }

  onTimerChanged(secondsLeft, isOvertime) {
    if (isOvertime) {
      this.timerValEl.textContent = 'OT!';
      this.timerValEl.classList.add('is-urgent');
    } else {
      const total = Math.max(0, Math.floor(secondsLeft));
      const m = Math.floor(total / 60);
      const s = total % 60;
      this.timerValEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      this.timerValEl.classList.toggle('is-urgent', secondsLeft < 20);
    }
  }

  onFlagStatusChanged(team, state) {
    const el = team === Team.RED ? this.redFlagEl : this.blueFlagEl;
    if (state === 'AT_BASE') el.textContent = 'FLAG: SAFE';
    else if (state === 'CARRIED') el.textContent = 'FLAG: STOLEN!';
    else el.textContent = 'FLAG: DROPPED';
  }

  onFeedEvent(text, accentColor) {
    this.feedEl.textContent = text;
    this.feedEl.style.background = accentColor || PALETTE.DARK_INK;
    this.feedEl.style.color = accentColor === PALETTE.GOLD ? PALETTE.DARK_INK : PALETTE.PAPER_WHITE;
    this.feedEl.hidden = false;
    this._feedTimer = 3.2;
  }

  onPlayerStats(kills, captures) {
    this.killsValEl.textContent = String(kills);
    this.flagsValEl.textContent = String(captures);
    if (kills > 0 || captures > 0) {
      this.statsCard.classList.remove('is-pop');
      void this.statsCard.offsetWidth;
      this.statsCard.classList.add('is-pop');
      setTimeout(() => this.statsCard.classList.remove('is-pop'), 180);
    }
  }

  onRosterKills(redEntries, blueEntries, animate) {
    this._renderKillWing(this.redKillWing, redEntries);
    this._renderKillWing(this.blueKillWing, blueEntries);

    const redSum = redEntries.reduce((acc, e) => acc + (e.kills || 0), 0);
    const blueSum = blueEntries.reduce((acc, e) => acc + (e.kills || 0), 0);
    if (animate) {
      if (redSum > this._lastRedKillsSum) this._popEl(this.redKillWing);
      if (blueSum > this._lastBlueKillsSum) this._popEl(this.blueKillWing);
    }
    this._lastRedKillsSum = redSum;
    this._lastBlueKillsSum = blueSum;
  }

  _renderKillWing(container, entries) {
    container.innerHTML = '';
    entries.forEach((e, idx) => {
      if (idx > 0) {
        const sep = document.createElement('span');
        sep.className = 'kill-sep';
        sep.textContent = '•';
        container.appendChild(sep);
      }
      const span = document.createElement('span');
      span.className = `kill-entry${e.isPlayer ? ' kill-entry--player' : ''}`;
      span.innerHTML = `<span>${e.short}</span><span class="kill-count">${e.kills}</span>`;
      container.appendChild(span);
    });
  }

  _popEl(el) {
    el.classList.remove('is-pop');
    void el.offsetWidth;
    el.classList.add('is-pop');
    setTimeout(() => el.classList.remove('is-pop'), 180);
  }

  onPlayerPowerup(id, label, timeLeft, duration, accent) {
    const active = Boolean(id) && timeLeft > 0.01;
    const newlyActivated = active && id !== this._activePowerupId;
    this._activePowerupId = active ? id : '';
    this._powerupTimeLeft = active ? timeLeft : 0;

    this.powerupPill.hidden = !active;
    if (active) {
      this.powerupLbl.textContent = `${label}  ${timeLeft.toFixed(1)}s`;
      this.powerupPill.style.borderColor = accent;
      this.powerupDot.style.background = accent;
      this.powerupFill.style.background = accent;
      const pct = Math.max(0, Math.min(100, (timeLeft / Math.max(0.05, duration)) * 100));
      this.powerupFill.style.width = `${pct}%`;
      this.powerupPill.classList.toggle('is-warn', timeLeft < 1.5);
      if (newlyActivated) this._popEl(this.powerupPill);
    }

    this._setJumpBtnStyle(active && id === 'OBSTACLE_JUMP');
  }

  _setJumpBtnStyle(isJump) {
    if (this._isJumpStyled === isJump) return;
    this._isJumpStyled = isJump;
    this.dashLabelEl.textContent = isJump ? 'JUMP!' : 'DASH';
    this.dashBtn.classList.toggle('paper-btn--mint', isJump);
    if (isJump) this._popEl(this.dashBtn);
  }

  onPlayerHud(data) {
    const hp = Math.max(0, Math.min(data.maxHp, data.hp));
    const pct = hp / Math.max(1, data.maxHp);

    if (hp < this._lastHp - 0.5) {
      this._hpFlashTimer = 0.36;
      this._hpTrailPct = Math.max(this._hpTrailPct, this._hpPct);
    } else if (hp > this._lastHp + 1.0) {
      this._hpTrailPct = pct;
    }

    this._lastHp = hp;
    this._hpPct = pct;

    this.hpValEl.textContent = String(Math.ceil(hp));
    this.carryBanner.hidden = !data.carryingFlag;
    this.waterBanner.hidden = !Boolean(data.inWater);
    this.respawnBanner.hidden = !(data.respawnLeft > 0.01);
    if (!this.respawnBanner.hidden) {
      this.respawnBanner.textContent = `TAGGED OUT! REFOLDING IN ${data.respawnLeft.toFixed(1)}s`;
    }

    // Dash cooldown veil sweeps downward as cooldown fills
    const readyPct = Math.max(0, Math.min(1, data.dashRatio)) * 100;
    this.dashCdEl.style.top = `${readyPct}%`;
    this.dashBtn.style.opacity = data.dashRatio >= 0.99 ? '1' : '0.86';
  }

  update(dt, camera) {
    this._hudAnimTime += dt;

    if (this._feedTimer > 0) {
      this._feedTimer -= dt;
      if (this._feedTimer <= 0) this.feedEl.hidden = true;
    }

    if (this._streakTimer > 0) {
      this._streakTimer -= dt;
      if (this._streakTimer <= 0) this.streakBanner.hidden = true;
    }

    if (this._hitmarkerTimer > 0) {
      this._hitmarkerTimer = Math.max(0, this._hitmarkerTimer - dt);
    }

    // Animate HP damage flash, gold drain trail & low-HP warning pulse
    if (this._hpFlashTimer > 0) {
      this._hpFlashTimer = Math.max(0, this._hpFlashTimer - dt);
    }
    if (this._hpTrailPct > this._hpPct) {
      this._hpTrailPct = Math.max(this._hpPct, this._hpTrailPct - dt * 0.65);
    } else {
      this._hpTrailPct = this._hpPct;
    }

    this.hpFillEl.style.width = `calc(${(this._hpPct * 100).toFixed(2)}% - 4px)`;
    this.hpTrailEl.style.width = `calc(${(this._hpTrailPct * 100).toFixed(2)}% - 4px)`;

    const flashT = Math.min(1, this._hpFlashTimer / 0.36);
    if (flashT > 0.02) {
      this.hpFillEl.style.background = '#FCF9F2';
    } else if (this._hpPct < 0.35 && this._hpPct > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(this._hudAnimTime * 11.0);
      this.hpFillEl.style.background = pulse > 0.5 ? '#FF5A36' : PALETTE.RED_DARK;
    } else {
      this.hpFillEl.style.background = PALETTE.RED_PRIMARY;
    }
    this.damageFlashEl.style.opacity = (flashT * 0.62).toFixed(3);

    if (this.root.hidden) return;

    this.aimWheel.update(dt);

    const onTargetEnemy = this.matchCtrl.manualAimHitEnemy;
    this.aimWheel.setAimFeedback(Boolean(onTargetEnemy && onTargetEnemy.isAlive));

    // Update 2D target reticle, hitmarkers, floating damage tags, minimap, & offscreen flag pointers
    if (camera) {
      this._drawTargetReticle(camera, onTargetEnemy);
      this._updateDamageTags(dt, camera);
      this._updateFlagPointers(camera);
    }
    if (this.minimapVisible) {
      this._drawMinimap();
    }
  }

  _positionDamageTag(tag, camera, w, h) {
    this._projVec.copy(tag.worldPos);
    this._projVec.project(camera);
    if (this._projVec.z > 1) {
      tag.el.hidden = true;
      return;
    }
    tag.el.hidden = false;
    const progress = Math.min(1, tag.age / Math.max(0.05, tag.life));
    const sx = (this._projVec.x * 0.5 + 0.5) * w;
    const sy = (-this._projVec.y * 0.5 + 0.5) * h;
    const easeOut = 1 - Math.pow(1 - progress, 2);
    const lift = easeOut * (tag.isKill ? 38 : 26);
    const pop = tag.age < 0.14 ? 1.28 - 0.28 * (tag.age / 0.14) : 1.0;
    const sc = (tag.isKill ? 1.12 : 1.0) * pop;
    const op = progress > 0.62 ? Math.max(0, 1 - (progress - 0.62) / 0.38) : 1.0;
    tag.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${(sy - lift).toFixed(1)}px, 0) translate(-50%, -100%) scale(${sc.toFixed(3)})`;
    tag.el.style.opacity = op.toFixed(3);
  }

  _updateDamageTags(dt, camera) {
    if (this._damageTags.length === 0) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = this._damageTags.length - 1; i >= 0; i--) {
      const tag = this._damageTags[i];
      tag.age += dt;
      if (tag.age >= tag.life) {
        tag.el.remove();
        this._damageTags.splice(i, 1);
        continue;
      }
      this._positionDamageTag(tag, camera, w, h);
    }
  }

  _drawTargetReticle(camera, enemy) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (this.reticleCanvas.width !== cw || this.reticleCanvas.height !== ch) {
      this.reticleCanvas.width = cw;
      this.reticleCanvas.height = ch;
    }
    const ctx = this.reticleCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (enemy && enemy.isAlive) {
      this._projVec.set(enemy.position.x, enemy.position.y + 0.95, enemy.position.z);
      this._projVec.project(camera);
      if (this._projVec.z <= 1) {
        const sx = (this._projVec.x * 0.5 + 0.5) * w;
        const sy = (-this._projVec.y * 0.5 + 0.5) * h;
        const pulse = 0.5 + 0.5 * Math.sin(this._hudAnimTime * 9.0);
        const r = 24 + pulse * 4.5;
        const arm = 10;

        const corners = [
          [-1, -1, 1, 0, 0, 1],
          [1, -1, -1, 0, 0, 1],
          [-1, 1, 1, 0, 0, -1],
          [1, 1, -1, 0, 0, -1],
        ];

        ctx.lineCap = 'round';
        for (const [cx, cy, dx, dy, ex, ey] of corners) {
          const px = sx + cx * r;
          const py = sy + cy * r;
          ctx.lineWidth = 4.4;
          ctx.strokeStyle = 'rgba(30, 18, 12, 0.36)';
          ctx.beginPath();
          ctx.moveTo(px + dx * arm, py + dy * arm + 2);
          ctx.lineTo(px, py + 2);
          ctx.lineTo(px + ex * arm, py + ey * arm + 2);
          ctx.stroke();

          ctx.lineWidth = 3.4;
          ctx.strokeStyle = 'rgba(232, 74, 67, 0.95)';
          ctx.beginPath();
          ctx.moveTo(px + dx * arm, py + dy * arm);
          ctx.lineTo(px, py);
          ctx.lineTo(px + ex * arm, py + ey * arm);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = 'rgba(255, 250, 236, 0.94)';
        ctx.stroke();
      }
    }

    // Crisp reticle hitmarker tick (gold on hit, coral pop on KO!)
    if (this._hitmarkerTimer > 0) {
      this._projVec.copy(this._hitmarkerWorldPos);
      this._projVec.project(camera);
      if (this._projVec.z <= 1) {
        const hx = (this._projVec.x * 0.5 + 0.5) * w;
        const hy = (-this._projVec.y * 0.5 + 0.5) * h;
        const t = 1 - this._hitmarkerTimer / Math.max(0.01, this._hitmarkerDuration);
        const alpha = Math.max(0, Math.min(1, 1 - Math.pow(t, 1.8)));
        const isKo = this._hitmarkerIsKill;
        const innerR = (isKo ? 9 : 6) + t * (isKo ? 13 : 8);
        const outerR = (isKo ? 21 : 15) + t * (isKo ? 18 : 10);

        ctx.save();
        ctx.lineCap = 'round';
        ctx.globalAlpha = alpha;

        if (isKo) {
          ctx.beginPath();
          ctx.arc(hx, hy, 12 + t * 22, 0, Math.PI * 2);
          ctx.lineWidth = 3.2 * (1 - t * 0.4);
          ctx.strokeStyle = 'rgba(255, 70, 61, 0.92)';
          ctx.stroke();
        }

        for (let k = 0; k < 4; k++) {
          const ang = Math.PI * 0.25 + k * Math.PI * 0.5;
          const c = Math.cos(ang);
          const s = Math.sin(ang);

          ctx.beginPath();
          ctx.moveTo(hx + c * innerR, hy + s * innerR + 1.5);
          ctx.lineTo(hx + c * outerR, hy + s * outerR + 1.5);
          ctx.lineWidth = isKo ? 5.6 : 4.2;
          ctx.strokeStyle = 'rgba(28, 18, 10, 0.55)';
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(hx + c * innerR, hy + s * innerR);
          ctx.lineTo(hx + c * outerR, hy + s * outerR);
          ctx.lineWidth = isKo ? 3.8 : 2.8;
          ctx.strokeStyle = isKo ? '#FF5244' : '#F2B738';
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  _drawMinimap() {
    const canvas = this.minimapCanvas;
    if (!canvas || canvas.hidden) return;
    const w = canvas.clientWidth || (window.innerHeight <= 480 ? 98 : 122);
    const h = canvas.clientHeight || (window.innerHeight <= 480 ? 66 : 82);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const ctx = this.minimapCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const pad = 5;
    const innerW = w - pad * 2;
    const innerH = h - pad * 2;
    const scaleX = innerW / (ARENA_HALF_W * 2);
    const scaleY = innerH / (ARENA_HALF_D * 2);
    const toX = (wx) => pad + ((wx + ARENA_HALF_W) / (ARENA_HALF_W * 2)) * innerW;
    const toY = (wz) => pad + ((wz + ARENA_HALF_D) / (ARENA_HALF_D * 2)) * innerH;

    // 1. Cream cardstock arena card with die-cut white border
    const r = 9;
    ctx.beginPath();
    ctx.roundRect(1.5, 1.5, w - 3, h - 3, r);
    ctx.fillStyle = 'rgba(246, 239, 224, 0.94)';
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = PALETTE.PAPER_WHITE;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(2.5, 2.5, w - 5, h - 5, r - 1);
    ctx.clip();

    // Faint inner cardboard frame + midfield fold crease
    ctx.strokeStyle = 'rgba(197, 154, 107, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad - 1, pad - 1, innerW + 2, innerH + 2);

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(toX(0), pad);
    ctx.lineTo(toX(0), h - pad);
    ctx.strokeStyle = 'rgba(147, 109, 71, 0.32)';
    ctx.stroke();
    ctx.restore();

    // 2. Red / Blue base ovals
    const drawBaseOval = (pos, fillCol, strokeCol) => {
      ctx.beginPath();
      ctx.ellipse(toX(pos[0]), toY(pos[2]), 2.6 * scaleX, 3.2 * scaleY, 0, 0, Math.PI * 2);
      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = strokeCol;
      ctx.stroke();
    };
    drawBaseOval(RED_BASE_POS, 'rgba(232, 74, 67, 0.25)', 'rgba(232, 74, 67, 0.72)');
    drawBaseOval(BLUE_BASE_POS, 'rgba(46, 116, 214, 0.25)', 'rgba(46, 116, 214, 0.72)');

    // 2.5. Paper-craft Water Zones (Origami River) & Wooden Bridges BEFORE cover/fighters/flags
    const arena = this.matchCtrl.arena;
    const waterZones = arena?.getWaterZones?.() || [];
    for (let i = 0; i < waterZones.length; i++) {
      const zone = waterZones[i];
      const samples = zone?.samples;
      if (Array.isArray(samples) && samples.length >= 2) {
        ctx.beginPath();
        for (let k = 0; k < samples.length; k++) {
          const s = samples[k];
          const xL = toX(s.centerX - s.halfWidth);
          const yL = toY(s.z);
          if (k === 0) ctx.moveTo(xL, yL);
          else ctx.lineTo(xL, yL);
        }
        for (let k = samples.length - 1; k >= 0; k--) {
          const s = samples[k];
          ctx.lineTo(toX(s.centerX + s.halfWidth), toY(s.z));
        }
        ctx.closePath();
        ctx.lineWidth = 3.0;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.fillStyle = '#54C3E4';
        ctx.fill();

        // Subtle animated paper-craft stream highlight along river centerline
        ctx.save();
        ctx.beginPath();
        for (let k = 0; k < samples.length; k++) {
          const s = samples[k];
          const cx = toX(s.centerX);
          const cy = toY(s.z);
          if (k === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        }
        ctx.setLineDash([3, 3]);
        ctx.lineDashOffset = -(this._hudAnimTime * 8) % 6;
        ctx.lineWidth = 1.0;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.stroke();
        ctx.restore();
      }
    }

    const bridges = arena?.getBridges?.() || [];
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      if (!br) continue;
      const bw = Math.max(4, br.width * scaleX);
      const bh = Math.max(3, br.depth * scaleY);
      const bx = toX(br.cx) - bw * 0.5;
      const by = toY(br.cz) - bh * 0.5;
      ctx.fillStyle = '#C69560';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#7A5635';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + bw, by);
      ctx.moveTo(bx, by + bh);
      ctx.lineTo(bx + bw, by + bh);
      ctx.stroke();
    }

    // 3. Cover blocks & cylinders
    const physics = this.matchCtrl.physics;
    if (physics) {
      ctx.fillStyle = '#B88B5D';
      ctx.strokeStyle = '#7E5A36';
      ctx.lineWidth = 0.8;
      for (let i = 0; i < physics.boxes.length; i++) {
        const b = physics.boxes[i];
        ctx.save();
        ctx.translate(toX(b.cx), toY(b.cz));
        ctx.rotate(-b.rotY);
        const bw = Math.max(2, b.hx * 2 * scaleX);
        const bh = Math.max(2, b.hz * 2 * scaleY);
        ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
        ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
        ctx.restore();
      }
      for (let i = 0; i < physics.cylinders.length; i++) {
        const c = physics.cylinders[i];
        const isPerimeterTree = Math.abs(c.cz) > 11.0;
        const rad = Math.max(isPerimeterTree ? 1.5 : 2.3, c.radius * scaleX);
        ctx.beginPath();
        ctx.arc(toX(c.cx), toY(c.cz), rad, 0, Math.PI * 2);
        ctx.fillStyle = isPerimeterTree ? '#599465' : '#9E9A90';
        ctx.fill();
        if (!isPerimeterTree) {
          ctx.strokeStyle = '#6B675E';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }

    // 4. Active golden superpower stars
    const pickups = this.matchCtrl.powerupManager?.activePickups || [];
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (p.isCollected) continue;
      const sx = toX(p.position.x);
      const sy = toY(p.position.z);
      const pulse = 1 + 0.16 * Math.sin(this._hudAnimTime * 5.2 + i);
      this._drawStar(ctx, sx, sy, 5, 4.4 * pulse, 2.0 * pulse, '#F2B738', PALETTE.DARK_INK);
    }

    // 5. All 6 fighters (gold ring around YOU)
    const fighters = this.matchCtrl.fighters || [];
    const dotR = w <= 104 ? 2.6 : 3.1;
    for (let i = 0; i < fighters.length; i++) {
      const f = fighters[i];
      if (!f.isAlive || f.isPlayer) continue;
      const fx = toX(f.position.x);
      const fy = toY(f.position.z);
      ctx.beginPath();
      ctx.arc(fx, fy, dotR, 0, Math.PI * 2);
      ctx.fillStyle = f.team === Team.RED ? PALETTE.RED_PRIMARY : PALETTE.BLUE_PRIMARY;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = PALETTE.PAPER_WHITE;
      ctx.stroke();
    }

    const pf = this.matchCtrl.playerFighter;
    if (pf && pf.isAlive) {
      const px = toX(pf.position.x);
      const py = toY(pf.position.z);
      const al = Math.hypot(pf.aimDir.x, pf.aimDir.z) || 1;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + (pf.aimDir.x / al) * (dotR + 4.8), py + (pf.aimDir.z / al) * (dotR + 4.8));
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = PALETTE.GOLD;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, dotR + 2.2, 0, Math.PI * 2);
      ctx.lineWidth = 2.1;
      ctx.strokeStyle = PALETTE.GOLD;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, dotR + 0.3, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.RED_PRIMARY;
      ctx.fill();
      ctx.lineWidth = 1.0;
      ctx.strokeStyle = PALETTE.PAPER_WHITE;
      ctx.stroke();
    }

    // 6. Pulsing Coral / Cobalt flags (home / dropped / carried)
    for (let t = 0; t < 2; t++) {
      const fl = this.matchCtrl.getFlag(t);
      if (!fl) continue;
      const pos = fl.state === FlagState.CARRIED && fl.carrier ? fl.carrier.position : fl.position;
      const fx = toX(pos.x);
      const fy = toY(pos.z) - (fl.state === FlagState.CARRIED ? 2.5 : 0);
      const isRed = t === Team.RED;
      const flagCol = isRed ? '#FF463D' : '#2384FF';
      const pulseFreq = fl.state === FlagState.DROPPED ? 8.5 : 4.2;
      const pulse = 0.5 + 0.5 * Math.sin(this._hudAnimTime * pulseFreq + t * 1.5);

      ctx.beginPath();
      ctx.arc(fx, fy, 4.6 + pulse * 2.8, 0, Math.PI * 2);
      ctx.lineWidth = fl.state === FlagState.DROPPED ? 1.8 : 1.3;
      ctx.strokeStyle = fl.state === FlagState.DROPPED
        ? `rgba(242, 183, 56, ${0.55 + 0.40 * pulse})`
        : (isRed ? `rgba(255, 70, 61, ${0.42 + 0.38 * pulse})` : `rgba(35, 132, 255, ${0.42 + 0.38 * pulse})`);
      ctx.stroke();

      // Tiny crisp pennant flag icon
      ctx.beginPath();
      ctx.moveTo(fx - 2.2, fy + 3.2);
      ctx.lineTo(fx - 2.2, fy - 3.8);
      ctx.lineTo(fx + 3.6, fy - 1.6);
      ctx.lineTo(fx - 2.2, fy + 0.6);
      ctx.closePath();
      ctx.fillStyle = flagCol;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = PALETTE.PAPER_WHITE;
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawStar(ctx, cx, cy, spikes, outerR, innerR, fillCol, strokeCol) {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
    ctx.fillStyle = fillCol;
    ctx.fill();
    ctx.lineWidth = 1.0;
    ctx.strokeStyle = strokeCol;
    ctx.stroke();
  }

  _updateFlagPointers(camera) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const wheelSize = this.moveWheel.getDiameterPx();
    const defaultMaxY = this.matchCtrl.showTouchControls
      ? Math.max(115, h - wheelSize - 92)
      : h - 70;

    for (let i = 0; i < 2; i++) {
      const fl = this.matchCtrl.getFlag(i);
      const ptr = this.flagPointers[i];
      if (!fl) {
        ptr.hidden = true;
        continue;
      }
      this._projVec.set(fl.position.x, fl.position.y + 1.8, fl.position.z);
      this._projVec.project(camera);
      const behind = this._projVec.z > 1;
      let sx = (this._projVec.x * 0.5 + 0.5) * w;
      let sy = (-this._projVec.y * 0.5 + 0.5) * h;

      const onScreen = !behind && sx >= 36 && sx <= w - 36 && sy >= 96 && sy <= h - 36;
      if (onScreen) {
        ptr.hidden = true;
      } else {
        ptr.hidden = false;
        if (behind) {
          sx = w - sx;
          sy = h - sy;
        }
        const pw = ptr.offsetWidth || 96;
        const cx = Math.max(14, Math.min(w - pw - 14, sx - pw * 0.5));
        const nearLeft = cx < 165;
        const minY = nearLeft && this.minimapVisible ? 150 : 96;
        const maxY = nearLeft && this.matchCtrl.showTouchControls
          ? Math.max(minY + 4, h - wheelSize - 42)
          : defaultMaxY;
        const cy = Math.max(minY, Math.min(maxY, sy));
        ptr.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
      }
    }
  }
}
