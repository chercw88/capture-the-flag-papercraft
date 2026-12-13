import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './styles/main.css';

import {
  ACCEL_RATE,
  BASE_MOVE_SPEED,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED,
  DECEL_RATE,
  ENEMY_AI_PROFILES,
  FIGHTER_HIT_RADIUS,
  FIRE_COOLDOWN,
  FLAG_CARRY_SPEED_MULT,
  MatchPhase,
  OBSTACLE_JUMP_COOLDOWN,
  OBSTACLE_JUMP_DURATION,
  OBSTACLE_JUMP_SPEED,
  PAINTBALL_GRAVITY,
  PAINTBALL_MAX_LIFE,
  PAINTBALL_SPEED,
  PAINTBALL_UP_VEL,
  PowerupType,
  TURN_RATE,
  Team,
  WATER_DASH_MULT,
  WATER_SPEED_MULT,
  getDifficultyProfile,
} from './game/constants.js';
import { MAP_LIST, getMapDef } from './game/maps.js';
import { AssetStore } from './game/assets.js';
import { audioEngine } from './game/audio.js';
import { CameraRig } from './game/cameraRig.js';
import { MatchController } from './game/matchController.js';
import { GameHUD } from './ui/hud.js';
import { MenuUI } from './ui/menus.js';

const canvas = document.getElementById('game-canvas');
const uiLayer = document.getElementById('ui-layer');
const loadingOverlay = document.getElementById('loading-overlay');
const loadingBar = document.getElementById('loading-bar');
const loadingText = document.getElementById('loading-text');
const loadingError = document.getElementById('loading-error');
const rotatePrompt = document.getElementById('rotate-prompt');
const dismissRotate = document.getElementById('dismiss-rotate');
const fsBtn = document.getElementById('fs-btn');

// Rotate-to-landscape helper for portrait phones
let rotateDismissed = false;
function checkOrientation() {
  const isPortraitPhone =
    window.innerHeight > window.innerWidth && Math.min(window.innerWidth, window.innerHeight) < 760;
  rotatePrompt.hidden = !(isPortraitPhone && !rotateDismissed);
}
dismissRotate.addEventListener('click', () => {
  rotateDismissed = true;
  rotatePrompt.hidden = true;
});
window.addEventListener('resize', checkOrientation);
window.addEventListener('orientationchange', checkOrientation);
checkOrientation();

// Fullscreen button on browsers that support Fullscreen API
if (document.documentElement.requestFullscreen) {
  fsBtn.style.display = 'block';
  fsBtn.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => {
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock('landscape').catch(() => {});
          }
        })
        .catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });
  document.addEventListener('fullscreenchange', () => {
    fsBtn.textContent = document.fullscreenElement ? 'EXIT FS' : 'FULLSCREEN';
  });
}

async function boot() {
  // 1. Studio-Grade Three.js WebGLRenderer + RoomEnvironment IBL
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();

  // Lush Studio Tabletop Image-Based Lighting (IBL) via PMREM + RoomEnvironment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const cameraRig = new CameraRig(window.innerWidth / Math.max(1, window.innerHeight));

  // 2. Load ALL Blender 4.0 .glb models, PBR textures, and .wav audio
  const assets = new AssetStore();
  loadingText.textContent = 'Loading Blender 4.0 models & PBR textures…';

  await Promise.all([
    assets.loadAll(renderer, (done, total, label) => {
      const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));
      loadingBar.style.width = `${Math.max(8, pct)}%`;
      loadingText.textContent = `Loading diorama… ${pct}% (${label})`;
    }),
    audioEngine.preload(),
  ]);

  loadingBar.style.width = '100%';
  loadingText.textContent = 'Ready!';

  // 3. Initialize Comfort Settings, Match Controller, HUD, and Paper-Craft Menus
  const SETTINGS_STORAGE_KEY = 'ctf_papercraft_settings_v8';
  const DEFAULT_SETTINGS = {
    wheelSize: 'large',
    aimSensitivity: 1.0,
    minimap: true,
    haptics: true,
    graphics: 'high',
  };

  function sanitizeSettings(raw, base = DEFAULT_SETTINGS) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const wsRaw = typeof src.wheelSize === 'string' ? src.wheelSize.toLowerCase() : base.wheelSize;
    const wheelSize = wsRaw === 'compact' || wsRaw === 'large' || wsRaw === 'xl' ? wsRaw : base.wheelSize;

    const sensNum = Number(src.aimSensitivity);
    const aimSensitivity =
      Number.isFinite(sensNum) && sensNum > 0
        ? Math.max(0.5, Math.min(2.0, Number(sensNum.toFixed(2))))
        : base.aimSensitivity;

    const minimap = typeof src.minimap === 'boolean' ? src.minimap : base.minimap;
    const haptics = typeof src.haptics === 'boolean' ? src.haptics : base.haptics;

    const gfxRaw = typeof src.graphics === 'string' ? src.graphics.toLowerCase() : base.graphics;
    const graphics = gfxRaw === 'eco' || gfxRaw === 'high' ? gfxRaw : base.graphics;

    return { wheelSize, aimSensitivity, minimap, haptics, graphics };
  }

  function loadSettings() {
    try {
      const saved = window.localStorage?.getItem(SETTINGS_STORAGE_KEY);
      if (!saved) return { ...DEFAULT_SETTINGS };
      return sanitizeSettings(JSON.parse(saved), DEFAULT_SETTINGS);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(settings) {
    try {
      window.localStorage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  let currentSettings = loadSettings();
  let hud = null;
  let menus = null;

  const matchCtrl = new MatchController(scene, assets, cameraRig, {
    onPhaseChanged: (phase) => {
      if (hud) hud.onPhaseChanged(phase);
      if (menus) menus.onPhaseChanged(phase);
    },
    onMapChanged: (mapId, mapDef) => {
      if (hud) hud.onMapChanged?.(mapId, mapDef);
      if (menus) menus.onMapChanged?.(mapId, mapDef);
    },
    onDifficultyChanged: (diff, profile) => {
      if (hud) hud.onDifficultyChanged?.(diff, profile);
      if (menus) menus.onDifficultyChanged?.(diff, profile);
    },
    onScoreChanged: (r, b) => hud && hud.onScoreChanged(r, b),
    onTimerChanged: (t, ot) => hud && hud.onTimerChanged(t, ot),
    onFlagStatusChanged: (team, st, carrier) => hud && hud.onFlagStatusChanged(team, st, carrier),
    onFeedEvent: (txt, col) => hud && hud.onFeedEvent(txt, col),
    onPlayerHud: (data) => hud && hud.onPlayerHud(data),
    onPlayerStats: (k, c) => hud && hud.onPlayerStats(k, c),
    onRosterKills: (red, blue, anim) => hud && hud.onRosterKills(red, blue, anim),
    onPlayerPowerup: (id, lbl, left, dur, acc) => hud && hud.onPlayerPowerup(id, lbl, left, dur, acc),
    onHitFeedback: (victim, dmg, isKill) => hud && hud.onHitFeedback(victim, dmg, isKill),
    onStreakBanner: (label, count) => hud && hud.onStreakBanner(label, count),
  });

  function applySettings(partial, persist = true) {
    currentSettings = sanitizeSettings(partial, currentSettings);
    const tier = currentSettings.graphics;
    renderer.setPixelRatio(tier === 'eco' ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, Math.max(1, window.innerHeight), false);
    matchCtrl.arena.setQuality?.(tier);
    matchCtrl.setHapticsEnabled(currentSettings.haptics);
    audioEngine.setHapticsEnabled?.(currentSettings.haptics);
    if (hud) hud.applySettings(currentSettings);
    if (menus) menus.syncSettings(currentSettings);
    if (persist) saveSettings(currentSettings);
    return { ...currentSettings };
  }

  const settingsApi = {
    getSettings: () => ({ ...currentSettings }),
    applySettings: (partial) => applySettings(partial, true),
  };

  hud = new GameHUD(uiLayer, matchCtrl);
  menus = new MenuUI(uiLayer, matchCtrl, settingsApi);
  applySettings(currentSettings, false);
  hud.onRosterKills(matchCtrl.redRosterStats, matchCtrl.blueRosterStats, false);
  hud.onPhaseChanged(matchCtrl.phase);
  menus.onPhaseChanged(matchCtrl.phase);

  // Resize handler
  function onResize() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    renderer.setPixelRatio(currentSettings.graphics === 'eco' ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    cameraRig.resize(w / h);
    hud.moveWheel.refreshLayout();
    hud.aimWheel.refreshLayout();
  }
  window.addEventListener('resize', onResize);

  // 4. Expose clean read-only state & QA test helpers on window.__CTF_DEBUG
  const powerupNameToType = {
    IMMUNITY: PowerupType.IMMUNITY,
    TWIN_SHOT: PowerupType.TWIN_SHOT,
    OBSTACLE_JUMP: PowerupType.OBSTACLE_JUMP,
    TURBO: PowerupType.TURBO,
  };

  let loopPaused = false;
  const toBox = (r) => ({
    width: r.width,
    height: r.height,
    left: r.left,
    top: r.top,
    right: r.right,
    bottom: r.bottom,
  });

  window.__CTF_DEBUG = {
    ready: true,
    version: 'v10-threejs-blender',
    constants: {
      BASE_MOVE_SPEED,
      FLAG_CARRY_SPEED_MULT,
      DASH_SPEED,
      DASH_DURATION,
      DASH_COOLDOWN,
      FIRE_COOLDOWN,
      ACCEL_RATE,
      TURN_RATE,
      DECEL_RATE,
      WATER_SPEED_MULT,
      WATER_DASH_MULT,
      PAINTBALL_SPEED,
      PAINTBALL_UP_VEL,
      PAINTBALL_GRAVITY,
      PAINTBALL_MAX_LIFE,
      OBSTACLE_JUMP_SPEED,
      OBSTACLE_JUMP_DURATION,
      OBSTACLE_JUMP_COOLDOWN,
      FIGHTER_HIT_RADIUS,
      ENEMY_AI_PROFILES,
    },
    getLoadedModels: () => assets.getLoadedModelNames(),
    getLoadedTextures: () => Array.from(assets.textures.keys()).sort(),
    getState: () => {
      const pf = matchCtrl.playerFighter;
      const diffProf = getDifficultyProfile(matchCtrl.difficulty);
      return {
        phase: matchCtrl.phase,
        phaseName: ['TITLE', 'PLAYING', 'PAUSED', 'VICTORY'][matchCtrl.phase] || 'UNKNOWN',
        mapId: matchCtrl.mapId,
        difficulty: matchCtrl.difficulty,
        difficultyName: diffProf.id,
        autoAimEnabled: matchCtrl.autoAimEnabled,
        autoFireEnabled: matchCtrl.autoFireEnabled,
        scores: [...matchCtrl.scores],
        timeLeft: matchCtrl.timeLeft,
        isOvertime: matchCtrl.isOvertime,
        playerTags: matchCtrl.playerTags,
        playerCaptures: matchCtrl.playerCaptures,
        redRoster: matchCtrl.redRosterStats.map((e) => ({ ...e })),
        blueRoster: matchCtrl.blueRosterStats.map((e) => ({ ...e })),
        player: pf
          ? {
              x: pf.position.x,
              y: pf.position.y,
              z: pf.position.z,
              hp: pf.hp,
              isAlive: pf.isAlive,
              inWater: Boolean(pf.inWater),
              effectiveSpeed: pf.currentMaxSpeed,
              activePowerup: pf.activePowerup,
              powerupTimer: pf.powerupTimer,
              isJumping: pf.isJumping(),
              jumpHeight: pf.getJumpHeight(),
              aimDir: { x: pf.aimDir.x, z: pf.aimDir.z },
              carryingFlag: pf.carriedFlag !== null,
              onTargetEnemy: matchCtrl.manualAimHitEnemy ? matchCtrl.manualAimHitEnemy.shortName : null,
            }
          : null,
        fighters: matchCtrl.fighters.map((f) => ({
          short: f.shortName,
          team: f.team,
          isPlayer: f.isPlayer,
          x: f.position.x,
          y: f.position.y,
          z: f.position.z,
          hp: f.hp,
          isAlive: f.isAlive,
          inWater: Boolean(f.inWater),
          effectiveSpeed: f.currentMaxSpeed,
          aiSpeedMult: f.aiSpeedMult,
          aiFireCdMult: f.aiFireCdMult,
          aiDamageMult: f.aiDamageMult,
          activePowerup: f.activePowerup,
        })),
        activePowerups: matchCtrl.powerupManager.activePickups.map((p) => ({
          type: p.powerupType,
          id: p.info.id,
          x: p.position.x,
          z: p.position.z,
        })),
        activeProjectiles: matchCtrl.projectiles.projectiles.length,
        splatCount: matchCtrl.splatManager._splats.length,
        showTouchControls: matchCtrl.showTouchControls,
      };
    },
    getWheelMetrics: () => ({
      moveWheel: toBox(hud.moveWheel.visualEl.getBoundingClientRect()),
      aimWheel: toBox(hud.aimWheel.visualEl.getBoundingClientRect()),
      dashBtn: toBox(hud.dashBtn.getBoundingClientRect()),
      hpCard: toBox(hud.hpCard.getBoundingClientRect()),
      waterBanner: toBox(hud.waterBanner.getBoundingClientRect()),
      killboard: toBox(hud.killboardStrip.getBoundingClientRect()),
      statsCard: toBox(hud.statsCard.getBoundingClientRect()),
      minimap: toBox(hud.minimapCanvas.getBoundingClientRect()),
    }),
    getMinimapRect: () => toBox(hud.minimapCanvas.getBoundingClientRect()),
    getSettings: () => ({ ...currentSettings }),
    applySettings: (partial) => applySettings(partial, true),
    setMap: (mapId) => {
      const def = matchCtrl.setMap(mapId);
      return def ? { id: def.id, name: def.name, fullName: def.fullName, hasWater: Boolean(def.hasWater) } : null;
    },
    getMap: () => {
      const def = matchCtrl.arena?.getMapDef?.() || getMapDef(matchCtrl.mapId);
      return def ? { id: def.id, name: def.name, fullName: def.fullName, hasWater: Boolean(def.hasWater) } : { id: matchCtrl.mapId };
    },
    getMaps: () =>
      MAP_LIST.map((m) => ({
        id: m.id,
        name: m.name,
        fullName: m.fullName,
        subtitle: m.subtitle,
        badge: m.badge,
        hasWater: Boolean(m.hasWater),
      })),
    setDifficulty: (diff) => {
      const prof = matchCtrl.setDifficulty(diff);
      return { ...prof };
    },
    getDifficultyProfile: (diff = matchCtrl.difficulty) => ({ ...getDifficultyProfile(diff) }),
    getWaterFactor: (x, z) => matchCtrl.arena?.getWaterFactor?.(x, z) ?? 0,
    setPlayerMove: (vx, vy, active = true) => {
      matchCtrl.setTouchMove(vx, vy, Boolean(active));
    },
    startMatch: () => {
      matchCtrl.startNewMatch();
      return true;
    },
    returnToTitle: () => {
      matchCtrl.returnToTitle();
      return true;
    },
    setOverviewMode: (enabled) => {
      cameraRig.setOverviewMode(Boolean(enabled));
      renderer.render(scene, cameraRig.camera);
    },
    setTouchControls: (visible) => {
      matchCtrl.showTouchControls = Boolean(visible);
      hud.touchLayer.hidden = !matchCtrl.showTouchControls;
      hud.touchToggleBtn.textContent = matchCtrl.showTouchControls ? 'TOUCH' : 'KEYS';
    },
    spawnPowerup: (typeOrName = 0, x = null, z = null) => {
      const ptype = typeof typeOrName === 'string'
        ? (powerupNameToType[typeOrName.toUpperCase()] ?? 0)
        : (typeOrName | 0);
      if (x === null || z === null) {
        const pf = matchCtrl.playerFighter;
        x = pf ? pf.position.x + 2.2 : 0;
        z = pf ? pf.position.z : 0;
      }
      const p = matchCtrl.powerupManager.spawnPowerupAt({ x, z }, ptype, -1);
      return p ? { id: p.info.id, x: p.position.x, z: p.position.z } : null;
    },
    applyPlayerPowerup: (typeOrName) => {
      const ptype = typeof typeOrName === 'string'
        ? (powerupNameToType[typeOrName.toUpperCase()] ?? 0)
        : (typeOrName | 0);
      if (matchCtrl.playerFighter) {
        matchCtrl.playerFighter.applyPowerup(ptype);
      }
    },
    setPlayerPos: (x, z) => {
      if (matchCtrl.playerFighter) {
        matchCtrl.playerFighter.position.set(x, 0, z);
        matchCtrl.playerFighter.group.position.set(x, 0, z);
        cameraRig.snapToPlayer();
      }
    },
    setEnemyPos: (idx, x, z) => {
      const blues = matchCtrl.getTeamFighters(Team.BLUE);
      const f = blues[idx | 0];
      if (f) {
        f.position.set(x, 0, z);
        f.group.position.set(x, 0, z);
        f.spawnShieldTimer = 0;
      }
    },
    setPlayerAim: (dx, dz, fire = false) => {
      const pf = matchCtrl.playerFighter;
      if (!pf) return;
      const l = Math.hypot(dx, dz) || 1;
      pf.aimDir.set(dx / l, 0, dz / l);
      matchCtrl.setTouchAim(dx / l, dz / l, fire);
    },
    triggerDash: () => matchCtrl.triggerPlayerDash(),
    setLoopPaused: (paused) => {
      loopPaused = Boolean(paused);
      if (!loopPaused) prevMs = performance.now();
    },
    renderNow: () => {
      renderer.render(scene, cameraRig.camera);
    },
    step: (dt = 0.016, render = true) => {
      matchCtrl.update(dt);
      hud.update(dt, cameraRig.camera);
      if (render) {
        renderer.render(scene, cameraRig.camera);
      }
    },
  };

  // Fade out loading screen smoothly
  loadingOverlay.style.opacity = '0';
  setTimeout(() => {
    loadingOverlay.hidden = true;
  }, 360);

  // 5. Main 60/120fps Game Loop (clamped dt <= 0.05s for rock-solid physics)
  let prevMs = performance.now();
  function frame(nowMs) {
    requestAnimationFrame(frame);
    if (loopPaused) {
      prevMs = nowMs;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) * 0.001));
    prevMs = nowMs;

    matchCtrl.update(dt);
    hud.update(dt, cameraRig.camera);
    renderer.render(scene, cameraRig.camera);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error('[CTF Three.js Boot Error]', err);
  loadingError.textContent = err && err.message ? err.message : String(err);
  loadingError.hidden = false;
  loadingText.textContent = 'Could not launch 3D diorama';
});
