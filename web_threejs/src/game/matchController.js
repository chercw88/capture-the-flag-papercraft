import * as THREE from 'three';
import {
  BLUE_ROSTER,
  BLUE_SPAWNS,
  Difficulty,
  FIGHTER_HIT_RADIUS,
  FLAG_CAPTURE_RADIUS,
  FLAG_PICKUP_RADIUS,
  FlagState,
  MANUAL_AIM_RAY_MAX_DIST,
  MATCH_DURATION,
  MatchPhase,
  PALETTE,
  RED_ROSTER,
  RED_SPAWNS,
  Team,
  WIN_SCORE,
  getDifficultyProfile,
  getTeamColor,
  getTeamName,
} from './constants.js';
import { DEFAULT_MAP_ID, MAP_LIST, getMapDef } from './maps.js';
import { PhysicsWorld } from './physics.js';
import { ArenaScene } from './arena.js';
import { SplatManager } from './splats.js';
import { ProjectileManager } from './paintball.js';
import { PowerupManager } from './powerups.js';
import { FlagEntity } from './flag.js';
import { Fighter } from './fighter.js';
import { FighterAI } from './fighterAI.js';
import { audioEngine } from './audio.js';

// Master 3v3 Capture the Flag Controller.
// Pure manual aim (auto-aim & auto-fire 100% OFF!), 4 handcrafted maps, 6 fighters,
// 2 flags, 4 superpowers, live 6-player killboard stats, keyboard/mouse + huge mobile twin-stick inputs!

const TAP_FIRE_BUFFER = 0.28;

export class MatchController {
  constructor(scene, assets, cameraRig, listeners) {
    this.scene = scene;
    this.assets = assets;
    this.cameraRig = cameraRig;
    this.listeners = listeners || {};

    this.phase = MatchPhase.TITLE;
    this.difficulty = Difficulty.STANDARD;
    this.mapId = DEFAULT_MAP_ID;
    this.showTouchControls = true;

    // Auto-aim & auto-fire are strictly OFF!
    this.autoAimEnabled = false;
    this.autoFireEnabled = false;

    this.scores = [0, 0];
    this.timeLeft = MATCH_DURATION;
    this.isOvertime = false;
    this.winnerTeam = -1;

    this.playerTags = 0;
    this.playerCaptures = 0;
    this.playerReturns = 0;
    this.redTotalTags = 0;
    this.blueTotalTags = 0;
    this.redRosterStats = [];
    this.blueRosterStats = [];
    this.hapticsEnabled = true;
    this.playerStreakCount = 0;
    this.playerStreakTimer = 0;

    // Input state
    this.keys = new Set();
    this.mouseDown = false;
    this.mouseClient = { x: 0, y: 0 };
    this.usingTouchMode = false;
    this.touchMoveVec = { x: 0, y: 0 };
    this.touchMoveActive = false;
    this.touchAimVec = { x: 0, y: 0 };
    this.touchAimActive = false;
    this.touchFiring = false;
    this._tapFireTimer = 0;

    this.manualAimHitEnemy = null;

    this.physics = new PhysicsWorld();
    this.arena = new ArenaScene(scene, assets, this.physics);
    this.arenaGrid = this.arena.build(this.mapId);

    this.splatManager = new SplatManager(scene, assets);
    this.projectiles = new ProjectileManager(scene, this.physics, this.splatManager);
    this.powerupManager = new PowerupManager(scene, assets, this.splatManager, {
      onFeed: (text, color) => this._emitFeed(text, color),
    });
    this.powerupManager.setSpawnSpots?.(this.arena.getPowerupSpots?.());

    this.flags = [];
    this.fighters = [];
    this.playerFighter = null;

    this._lockRing3D = null;
    this._raycaster = new THREE.Raycaster();
    this._aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.85);
    this._rayHitPt = new THREE.Vector3();

    this._setupEntities();
    this._bindDesktopInputs();
    this._emitPhase();
  }

  _setupEntities() {
    // 1. Spawn Flags
    const redFlag = new FlagEntity(this.scene, this.assets, Team.RED, [this.arena.redBasePos.x, 0, this.arena.redBasePos.z], {
      onStatusChanged: (team, st, carrier) => this._emitFlagStatus(team, st, carrier),
      onFeed: (text, col) => this._emitFeed(text, col),
    });
    const blueFlag = new FlagEntity(this.scene, this.assets, Team.BLUE, [this.arena.blueBasePos.x, 0, this.arena.blueBasePos.z], {
      onStatusChanged: (team, st, carrier) => this._emitFlagStatus(team, st, carrier),
      onFeed: (text, col) => this._emitFeed(text, col),
    });
    this.flags = [redFlag, blueFlag];

    // 2. Spawn 3v3 Fighters
    this.redRosterStats = [];
    this.blueRosterStats = [];

    for (let i = 0; i < 3; i++) {
      const rSpec = RED_ROSTER[i];
      const rf = new Fighter({
        scene: this.scene,
        assets: this.assets,
        physics: this.physics,
        arena: this.arena,
        splatManager: this.splatManager,
        projectiles: this.projectiles,
        cameraRig: this.cameraRig,
        team: Team.RED,
        role: rSpec.role,
        isPlayer: rSpec.isPlayer,
        displayName: rSpec.name,
        shortName: rSpec.short,
        spawnPos: RED_SPAWNS[i],
        callbacks: {
          onTaggedOut: (victim, attacker) => this._onFighterTaggedOut(victim, attacker),
          onHitDealt: (victim, damage, attacker, isKill) => this._onFighterHitDealt(victim, damage, attacker, isKill),
          onPowerupPickedUp: (fighter, ptype) => this._onPowerupPickedUp(fighter, ptype),
          onPlayerHud: (data) => this._emitPlayerHud(data),
          onPowerupChanged: (id, label, left, dur, accent) => this._emitPlayerPowerup(id, label, left, dur, accent),
        },
      });
      rf.aiBrain = new FighterAI(rf, this);
      rf.aiBrain.syncProfile();
      this.fighters.push(rf);
      this.redRosterStats.push({
        name: rSpec.name,
        short: rSpec.short,
        kills: 0,
        isPlayer: rSpec.isPlayer,
      });
      if (rf.isPlayer) this.playerFighter = rf;

      const bSpec = BLUE_ROSTER[i];
      const bf = new Fighter({
        scene: this.scene,
        assets: this.assets,
        physics: this.physics,
        arena: this.arena,
        splatManager: this.splatManager,
        projectiles: this.projectiles,
        cameraRig: this.cameraRig,
        team: Team.BLUE,
        role: bSpec.role,
        isPlayer: false,
        displayName: bSpec.name,
        shortName: bSpec.short,
        spawnPos: BLUE_SPAWNS[i],
        callbacks: {
          onTaggedOut: (victim, attacker) => this._onFighterTaggedOut(victim, attacker),
          onHitDealt: (victim, damage, attacker, isKill) => this._onFighterHitDealt(victim, damage, attacker, isKill),
        },
      });
      bf.aiBrain = new FighterAI(bf, this);
      bf.aiBrain.syncProfile();
      this.fighters.push(bf);
      this.blueRosterStats.push({
        name: bSpec.name,
        short: bSpec.short,
        kills: 0,
        isPlayer: false,
      });
    }

    this.cameraRig.targetFighter = this.playerFighter;

    // 3. Pulsing 3D Coral-Gold visual halo beneath an enemy when exact manual aim ray intersects them
    const tor = new THREE.TorusGeometry(0.95, 0.09, 10, 28);
    tor.rotateX(Math.PI * 0.5);
    const lmat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FF7828'),
      transparent: true,
      opacity: 0.92,
    });
    this._lockRing3D = new THREE.Mesh(tor, lmat);
    this._lockRing3D.scale.set(1, 0.18, 1);
    this._lockRing3D.visible = false;
    this.scene.add(this._lockRing3D);

    this._emitRosterKills(false);
  }

  _bindDesktopInputs() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (code === 'Escape') {
        if (document.querySelector('dialog[open]')) return;
        if (this.phase === MatchPhase.PLAYING) this.setPaused(true);
        else if (this.phase === MatchPhase.PAUSED) this.setPaused(false);
        return;
      }
      if (code === 'Space' && this.phase === MatchPhase.PLAYING) {
        e.preventDefault();
        this.triggerPlayerDash();
      }
      this.keys.add(code);
      this.usingTouchMode = false;
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });

    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') {
          this.usingTouchMode = true;
          return;
        }
        if (e.button === 0) {
          this.usingTouchMode = false;
          this.mouseDown = true;
          this.mouseClient.x = e.clientX;
          this.mouseClient.y = e.clientY;
        }
      });

      window.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        this.mouseClient.x = e.clientX;
        this.mouseClient.y = e.clientY;
      }, { passive: true });

      window.addEventListener('pointerup', (e) => {
        if (e.pointerType !== 'touch' && e.button === 0) {
          this.mouseDown = false;
        }
      });
    }
  }

  getFlag(team) {
    return this.flags[team];
  }

  getBasePos(team) {
    return team === Team.RED ? this.arena.redBasePos : this.arena.blueBasePos;
  }

  getTeamFighters(team) {
    return this.fighters.filter((f) => f.team === team);
  }

  setMap(mapId) {
    const def = getMapDef(mapId);
    this.mapId = def?.id || DEFAULT_MAP_ID;
    this.arenaGrid = this.arena.build(this.mapId);
    this.powerupManager.setSpawnSpots?.(this.arena.getPowerupSpots?.());
    this.projectiles.clearAll();
    this.splatManager.clearAllSplats();
    this.powerupManager.clearAll();
    this._resetInputState();
    for (const fl of this.flags) fl.resetToBase(false);
    for (const f of this.fighters) {
      f.respawnInstant();
      f.aiBrain?.reset?.();
    }
    this.listeners.onMapChanged?.(this.mapId, def);
    return def;
  }

  getNextMapId() {
    const idx = MAP_LIST.findIndex((m) => m.id === this.mapId);
    const next = MAP_LIST[(idx + 1) % MAP_LIST.length];
    return next ? next.id : DEFAULT_MAP_ID;
  }

  setDifficulty(diff) {
    const prof = getDifficultyProfile(diff);
    this.difficulty =
      prof.id === 'CHILL' ? Difficulty.CHILL :
      prof.id === 'PRO' ? Difficulty.PRO :
      Difficulty.STANDARD;
    for (let i = 0; i < this.fighters.length; i++) {
      this.fighters[i].aiBrain?.syncProfile?.();
    }
    this.listeners.onDifficultyChanged?.(this.difficulty, prof);
    return prof;
  }

  setHapticsEnabled(enabled) {
    this.hapticsEnabled = Boolean(enabled);
    audioEngine.setHapticsEnabled?.(this.hapticsEnabled);
  }

  startNewMatch() {
    this.projectiles.clearAll();
    this._resetInputState();
    this.splatManager.clearAllSplats();
    this.powerupManager.setSpawnSpots?.(this.arena.getPowerupSpots?.());
    this.powerupManager.resetForMatch();

    this.scores = [0, 0];
    this.timeLeft = MATCH_DURATION;
    this.isOvertime = false;
    this.winnerTeam = -1;
    this.playerTags = 0;
    this.playerCaptures = 0;
    this.playerReturns = 0;
    this.redTotalTags = 0;
    this.blueTotalTags = 0;
    this.playerStreakCount = 0;
    this.playerStreakTimer = 0;
    this.redRosterStats.forEach((e) => { e.kills = 0; });
    this.blueRosterStats.forEach((e) => { e.kills = 0; });

    for (const fl of this.flags) fl.resetToBase(false);
    for (const f of this.fighters) {
      f.respawnInstant();
      f.aiBrain?.reset?.();
    }

    this.cameraRig.snapToPlayer();
    this.phase = MatchPhase.PLAYING;

    this._emitScore();
    this._emitTimer();
    this._emitPlayerStats();
    this._emitRosterKills(false);
    this._emitPlayerPowerup('', '', 0, 1, '#FFFFFF');
    this._emitStreakBanner('', 0);
    this._emitPhase();
    this._emitFeed(`CAPTURE THE COBALT FLAG! FIRST TO ${WIN_SCORE} WINS!`, PALETTE.GOLD);
    audioEngine.startBgm();
  }

  setPaused(paused) {
    if (this.phase !== MatchPhase.PLAYING && this.phase !== MatchPhase.PAUSED) return;
    this.phase = paused ? MatchPhase.PAUSED : MatchPhase.PLAYING;
    if (paused) this._resetInputState();
    this._emitPhase();
  }

  returnToTitle() {
    this.projectiles.clearAll();
    this._resetInputState();
    this.powerupManager.clearAll();
    this.playerStreakCount = 0;
    this.playerStreakTimer = 0;
    this._emitStreakBanner('', 0);
    this.phase = MatchPhase.TITLE;
    this._emitPhase();
    audioEngine.stopBgm();
  }

  _resetInputState() {
    this.touchMoveVec.x = 0;
    this.touchMoveVec.y = 0;
    this.touchMoveActive = false;
    this.touchAimVec.x = 0;
    this.touchAimVec.y = 0;
    this.touchAimActive = false;
    this.touchFiring = false;
    this.mouseDown = false;
    this._tapFireTimer = 0;
    this.manualAimHitEnemy = null;
    if (this._lockRing3D) this._lockRing3D.visible = false;
  }

  triggerPlayerDash() {
    if (this.playerFighter && this.phase === MatchPhase.PLAYING) {
      this.playerFighter.wantsDash = true;
    }
  }

  notifyTouchAimTap() {
    this.usingTouchMode = true;
    this._tapFireTimer = TAP_FIRE_BUFFER;
    if (this.phase === MatchPhase.PLAYING) {
      this._processPlayerInput();
    }
  }

  setTouchMove(x, y, active) {
    this.touchMoveVec.x = x;
    this.touchMoveVec.y = y;
    this.touchMoveActive = active;
    if (active) this.usingTouchMode = true;
  }

  setTouchAim(x, y, active) {
    this.touchAimVec.x = x;
    this.touchAimVec.y = y;
    this.touchAimActive = active;
    this.touchFiring = active;
    if (active) this.usingTouchMode = true;
  }

  update(dt) {
    this.arena.update(dt);
    this.splatManager.update(dt);

    if (this.phase === MatchPhase.PAUSED || this.phase === MatchPhase.VICTORY) {
      this.cameraRig.update(dt, this.phase);
      return;
    }

    if (this._tapFireTimer > 0) {
      this._tapFireTimer = Math.max(0, this._tapFireTimer - dt);
    }

    if (this.phase === MatchPhase.PLAYING) {
      if (this.playerStreakTimer > 0) {
        this.playerStreakTimer = Math.max(0, this.playerStreakTimer - dt);
        if (this.playerStreakTimer <= 0) {
          this.playerStreakCount = 0;
        }
      }
      this._processPlayerInput();
      this._tickMatchTimer(dt);
    } else {
      this.manualAimHitEnemy = null;
    }

    for (let i = 0; i < this.fighters.length; i++) {
      this.fighters[i].update(dt, this.phase, this.fighters, this.cameraRig.camera);
    }

    this.projectiles.update(dt, this.fighters);
    this.powerupManager.update(dt, this.phase, this.fighters);

    for (let i = 0; i < this.flags.length; i++) {
      this.flags[i].update(dt);
    }

    if (this.phase === MatchPhase.PLAYING) {
      this._updateManualAimRaycast();
    }
    this._update3DLockRing();
    this._evaluateCtfRules();

    this.cameraRig.update(dt, this.phase);
  }

  _processPlayerInput() {
    const pf = this.playerFighter;
    if (!pf || !pf.isAlive) return;

    // 1. Movement: merge Keyboard WASD/Arrows + Mobile Left Wheel
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
    const kLen = Math.hypot(kx, ky);
    if (kLen > 1) {
      kx /= kLen;
      ky /= kLen;
    }

    const tLen = Math.hypot(this.touchMoveVec.x, this.touchMoveVec.y);
    const mvX = tLen > 0.06 ? this.touchMoveVec.x : kx;
    const mvY = tLen > 0.06 ? this.touchMoveVec.y : ky;
    pf.moveInput.x = mvX;
    pf.moveInput.y = mvY;

    // 2. Pure manual aiming & firing (auto-aim & auto-fire 100% OFF!)
    const aimLen = Math.hypot(this.touchAimVec.x, this.touchAimVec.y);
    const hasManualDrag = aimLen > 0.08;
    const aimEngaged = this.touchAimActive || this.touchFiring || this._tapFireTimer > 0 || hasManualDrag;
    const mvLen = Math.hypot(mvX, mvY);

    if (aimEngaged) {
      if (hasManualDrag) {
        pf.aimDir.set(this.touchAimVec.x / aimLen, 0, this.touchAimVec.y / aimLen);
      } else if (mvLen > 0.12) {
        pf.aimDir.set(mvX / mvLen, 0, mvY / mvLen);
      }
      pf.wantsFire = this.touchFiring || this.touchAimActive || this._tapFireTimer > 0;
    } else if (this.usingTouchMode || this.touchMoveActive) {
      pf.wantsFire = false;
      if (mvLen > 0.12) {
        pf.aimDir.set(mvX / mvLen, 0, mvY / mvLen);
      }
    } else {
      // Desktop mouse aim projected cleanly onto Y = 0.85 plane
      pf.wantsFire = this.mouseDown;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      const ndc = new THREE.Vector2(
        (this.mouseClient.x / w) * 2 - 1,
        -(this.mouseClient.y / h) * 2 + 1
      );
      this._raycaster.setFromCamera(ndc, this.cameraRig.camera);
      if (this._raycaster.ray.intersectPlane(this._aimPlane, this._rayHitPt)) {
        const ax = this._rayHitPt.x - pf.position.x;
        const az = this._rayHitPt.z - pf.position.z;
        const al = Math.hypot(ax, az);
        if (al > 0.25) {
          pf.aimDir.set(ax / al, 0, az / al);
        }
      } else if (mvLen > 0.12) {
        pf.aimDir.set(mvX / mvLen, 0, mvY / mvLen);
      }
    }
  }

  _updateManualAimRaycast() {
    this.manualAimHitEnemy = null;
    const pf = this.playerFighter;
    if (!pf || !pf.isAlive) return;

    let dx = pf.aimDir.x;
    let dz = pf.aimDir.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) {
      dx = -Math.sin(pf.visualYaw);
      dz = -Math.cos(pf.visualYaw);
    } else {
      dx /= len;
      dz /= len;
    }

    const px = pf.position.x;
    const pz = pf.position.z;
    let endDist = MANUAL_AIM_RAY_MAX_DIST;
    let hitEnemy = null;

    // 1. Cover wall stop distance
    const wallHit = this.physics.raycastCover(
      px + dx * 0.25, 0.84, pz + dz * 0.25,
      px + dx * MANUAL_AIM_RAY_MAX_DIST, 0.84, pz + dz * MANUAL_AIM_RAY_MAX_DIST
    );
    if (wallHit) {
      endDist = Math.max(0.9, Math.min(MANUAL_AIM_RAY_MAX_DIST, Math.hypot(wallHit.x - px, wallHit.z - pz)));
    }

    // 2. Swept enemy check matching Paintball's 0.78m hit envelope with cover LOS
    let bestEnemyDist = endDist;
    for (let i = 0; i < this.fighters.length; i++) {
      const foe = this.fighters[i];
      if (!foe.isAlive || foe.team === pf.team) continue;
      if (foe.getJumpHeight() > 1.35) continue;

      const toX = foe.position.x - px;
      const toZ = foe.position.z - pz;
      const proj = toX * dx + toZ * dz;
      if (proj <= 0.35 || proj >= bestEnemyDist) continue;
      const perp = Math.abs(toX * dz - toZ * dx);
      if (perp <= FIGHTER_HIT_RADIUS * 0.94) {
        const blocked = this.physics.raycastCover(px, 0.84, pz, foe.position.x, 0.84, foe.position.z) !== null;
        if (!blocked) {
          bestEnemyDist = proj;
          hitEnemy = foe;
        }
      }
    }

    if (hitEnemy) endDist = bestEnemyDist;
    this.manualAimHitEnemy = hitEnemy;
    pf.setManualAimRay({ x: dx, z: dz }, endDist, hitEnemy !== null);
  }

  _update3DLockRing() {
    if (!this._lockRing3D) return;
    const foe = this.manualAimHitEnemy;
    if (this.phase === MatchPhase.PLAYING && foe && foe.isAlive) {
      this._lockRing3D.visible = true;
      this._lockRing3D.position.set(foe.position.x, 0.06, foe.position.z);
      const pulse = 1.06 + Math.sin(performance.now() * 0.015) * 0.10;
      this._lockRing3D.scale.set(pulse, 0.18, pulse);
    } else {
      this._lockRing3D.visible = false;
    }
  }

  _tickMatchTimer(dt) {
    if (this.isOvertime) {
      this._emitTimer();
      return;
    }
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this._emitTimer();
    if (this.timeLeft <= 0) {
      if (this.scores[0] === this.scores[1]) {
        this.isOvertime = true;
        this._emitFeed('OVERTIME! NEXT CAPTURE WINS!', PALETTE.GOLD);
        audioEngine.playSfx('flag_pickup', -4.0, 0.0);
      } else {
        this._finishMatch(this.scores[0] > this.scores[1] ? Team.RED : Team.BLUE);
      }
    }
  }

  _evaluateCtfRules() {
    for (let i = 0; i < this.fighters.length; i++) {
      const f = this.fighters[i];
      if (!f.isAlive) continue;
      const ownFlag = this.flags[f.team];
      const enemyFlag = this.flags[1 - f.team];

      // 1. Pick up enemy flag
      if (!f.carriedFlag && enemyFlag.state !== FlagState.CARRIED) {
        const d = Math.hypot(f.position.x - enemyFlag.position.x, f.position.z - enemyFlag.position.z);
        if (d <= FLAG_PICKUP_RADIUS) {
          enemyFlag.pickupBy(f);
          if (f.isPlayer && this.phase === MatchPhase.PLAYING && this.hapticsEnabled) {
            audioEngine.haptic?.([20, 30, 20]);
          }
        }
      }

      // 2. Touch-return dropped own flag
      if (ownFlag.state === FlagState.DROPPED) {
        const d = Math.hypot(f.position.x - ownFlag.position.x, f.position.z - ownFlag.position.z);
        if (d <= FLAG_PICKUP_RADIUS) {
          ownFlag.resetToBase(true);
          if (f.isPlayer && this.phase === MatchPhase.PLAYING) {
            this.playerReturns++;
          }
          this._emitFeed(`${f.displayName} RETURNED THE ${getTeamName(f.team)} FLAG!`, getTeamColor(f.team));
        }
      }

      // 3. Score capture at home base (requires own flag safely AT_BASE)
      if (f.carriedFlag === enemyFlag && ownFlag.state === FlagState.AT_BASE) {
        const home = this.getBasePos(f.team);
        const d = Math.hypot(f.position.x - home.x, f.position.z - home.z);
        if (d <= FLAG_CAPTURE_RADIUS) {
          this._scoreCapture(f, enemyFlag);
        }
      }
    }
  }

  _scoreCapture(scorer, capturedFlag) {
    capturedFlag.resetToBase(false);
    const home = this.getBasePos(scorer.team);

    this.splatManager.spawnConfettiBurst(home, scorer.team, 58, true);
    this.splatManager.spawnConfettiBurst(scorer.position, scorer.team, 28, true);
    audioEngine.playSfx('capture', -3.0, 0.02);
    this.cameraRig.addTrauma(0.45);

    if (this.phase !== MatchPhase.PLAYING) return;

    this.scores[scorer.team]++;
    if (scorer.isPlayer) {
      this.playerCaptures++;
      if (this.hapticsEnabled) {
        audioEngine.haptic?.([35, 25, 35, 25, 60]);
      }
      this._emitPlayerStats();
    }
    this._emitScore();
    this._emitFeed(`${scorer.displayName} CAPTURED THE FLAG! (+1)`, PALETTE.GOLD);

    if (this.isOvertime || this.scores[scorer.team] >= WIN_SCORE) {
      this._finishMatch(scorer.team);
    }
  }

  _onPowerupPickedUp(fighter, _ptype) {
    if (this.phase === MatchPhase.PLAYING && fighter && fighter.isPlayer && this.hapticsEnabled) {
      audioEngine.haptic?.([15, 20, 30]);
    }
  }

  _onFighterHitDealt(victim, damage, attacker, isKill) {
    if (this.phase !== MatchPhase.PLAYING) return;

    if (victim && victim.isPlayer && this.hapticsEnabled) {
      audioEngine.haptic?.(18);
    }

    if (attacker && attacker.isPlayer) {
      const killed = Boolean(isKill);
      if (this.cameraRig) {
        this.cameraRig.addTrauma(killed ? 0.24 : 0.08);
      }
      audioEngine.playHitTick?.(killed);
      if (this.hapticsEnabled) {
        audioEngine.haptic?.(killed ? [25, 20, 45] : 14);
      }
      this._emitHitFeedback(victim, damage, killed);
    }
  }

  _onFighterTaggedOut(victim, attacker) {
    if (this.phase !== MatchPhase.PLAYING) return;

    if (attacker && attacker.displayName) {
      const roster = attacker.team === Team.RED ? this.redRosterStats : this.blueRosterStats;
      for (const entry of roster) {
        if ((attacker.isPlayer && entry.isPlayer) || entry.name === attacker.displayName || entry.short === attacker.shortName) {
          entry.kills++;
          break;
        }
      }
      if (attacker.team === Team.RED) this.redTotalTags++;
      else this.blueTotalTags++;

      if (attacker.isPlayer) {
        this.playerTags++;
        if (this.playerStreakTimer > 0) {
          this.playerStreakCount++;
        } else {
          this.playerStreakCount = 1;
        }
        this.playerStreakTimer = 6.0;
        if (this.playerStreakCount >= 2) {
          const streakLabel =
            this.playerStreakCount === 2 ? 'DOUBLE TAG!' :
            this.playerStreakCount === 3 ? 'TRIPLE TAG!' :
            'UNSTOPPABLE!';
          this._emitStreakBanner(streakLabel, this.playerStreakCount);
        }
        this._emitPlayerStats();
      }
      this._emitRosterKills(true);
      this._emitFeed(`${attacker.displayName} TAGGED ${victim.displayName}!`, getTeamColor(attacker.team));
    } else {
      if (victim.team === Team.RED) this.blueTotalTags++;
      else this.redTotalTags++;
    }
  }

  _finishMatch(winningTeam) {
    this.winnerTeam = winningTeam;
    this.phase = MatchPhase.VICTORY;
    this._emitPhase();
    audioEngine.playSfx('capture', -2.0, 0.0);
    this.splatManager.spawnConfettiBurst(new THREE.Vector3(0, 0, 0), winningTeam, 75, true);
  }

  // Event emitters to UI
  _emitPhase() {
    if (this.listeners.onPhaseChanged) this.listeners.onPhaseChanged(this.phase);
  }
  _emitScore() {
    if (this.listeners.onScoreChanged) this.listeners.onScoreChanged(this.scores[0], this.scores[1]);
  }
  _emitTimer() {
    if (this.listeners.onTimerChanged) this.listeners.onTimerChanged(this.timeLeft, this.isOvertime);
  }
  _emitFlagStatus(team, st, carrier) {
    if (this.listeners.onFlagStatusChanged) this.listeners.onFlagStatusChanged(team, st, carrier);
  }
  _emitFeed(text, color) {
    if (this.listeners.onFeedEvent) this.listeners.onFeedEvent(text, color);
  }
  _emitPlayerHud(data) {
    if (this.listeners.onPlayerHud) this.listeners.onPlayerHud(data);
  }
  _emitPlayerStats() {
    if (this.listeners.onPlayerStats) this.listeners.onPlayerStats(this.playerTags, this.playerCaptures);
  }
  _emitRosterKills(animate) {
    if (this.listeners.onRosterKills) this.listeners.onRosterKills(this.redRosterStats, this.blueRosterStats, animate);
  }
  _emitPlayerPowerup(id, label, timeLeft, duration, accent) {
    if (this.listeners.onPlayerPowerup) this.listeners.onPlayerPowerup(id, label, timeLeft, duration, accent);
  }
  _emitHitFeedback(victim, damage, isKill) {
    if (this.listeners.onHitFeedback) this.listeners.onHitFeedback(victim, damage, isKill);
  }
  _emitStreakBanner(label, count) {
    if (this.listeners.onStreakBanner) this.listeners.onStreakBanner(label, count);
  }
}
