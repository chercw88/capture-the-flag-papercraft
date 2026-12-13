import * as THREE from 'three';
import {
  PALETTE,
  POWERUP_INITIAL_DELAY,
  POWERUP_SPAWN_INTERVAL,
  POWERUP_MAX_ACTIVE,
  POWERUP_PICKUP_RADIUS,
  POWERUP_SPAWN_SPOTS,
  PowerupType,
  getPowerupInfo,
  MatchPhase,
} from './constants.js';
import { audioEngine } from './audio.js';

function makeBadgeTexture(text, accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 80);

  // Rounded dark-ink pill badge with crisp white outline
  const rx = 14;
  const ry = 14;
  const w = 228;
  const h = 52;
  const r = 24;
  ctx.beginPath();
  ctx.moveTo(rx + r, ry);
  ctx.lineTo(rx + w - r, ry);
  ctx.quadraticCurveTo(rx + w, ry, rx + w, ry + r);
  ctx.lineTo(rx + w, ry + h - r);
  ctx.quadraticCurveTo(rx + w, ry + h, rx + w - r, ry + h);
  ctx.lineTo(rx + r, ry + h);
  ctx.quadraticCurveTo(rx, ry + h, rx, ry + h - r);
  ctx.lineTo(rx, ry + r);
  ctx.quadraticCurveTo(rx, ry, rx + r, ry);
  ctx.closePath();

  ctx.fillStyle = 'rgba(46, 44, 51, 0.88)';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = accentHex;
  ctx.stroke();

  ctx.font = '800 28px "Fredoka", "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FCF9F2';
  ctx.fillText(text, 128, 41);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PowerupPickup {
  constructor(parentGroup, assets, powerupType, worldPos, slotIdx = -1) {
    this.parentGroup = parentGroup;
    this.assets = assets;
    this.powerupType = Math.max(0, Math.min(3, powerupType | 0));
    this.spawnSlotIdx = slotIdx;
    this.isCollected = false;
    this._animT = Math.random() * Math.PI * 2;
    this._popAge = 0;

    const info = getPowerupInfo(this.powerupType);
    this.info = info;
    const accent = new THREE.Color(info.color);

    this.group = new THREE.Group();
    this.group.name = `Powerup_${info.id}`;
    this.group.position.set(worldPos.x, 0, worldPos.z);
    this.group.scale.set(0.12, 0.05, 0.12);
    parentGroup.add(this.group);

    // 1. Contact shadow
    const shadowTex = assets.getTexture('contact_shadow.png');
    const shGeo = new THREE.PlaneGeometry(1.9, 1.9);
    shGeo.rotateX(-Math.PI * 0.5);
    const shMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(shGeo, shMat);
    shadow.position.y = 0.016;
    shadow.renderOrder = 1;
    this.group.add(shadow);

    // 2. Glowing colored floor beacon ring + translucent pad
    const ringGeo = new THREE.TorusGeometry(0.81, 0.09, 10, 32);
    ringGeo.rotateX(Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({ color: accent });
    this._floorRing = new THREE.Mesh(ringGeo, ringMat);
    this._floorRing.position.y = 0.042;
    this._floorRing.scale.set(1, 0.18, 1);
    this.group.add(this._floorRing);

    const padGeo = new THREE.CylinderGeometry(0.70, 0.70, 0.02, 20);
    const padMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.y = 0.024;
    this.group.add(pad);

    // 3. Bobbing & spinning origami star container (Blender GLB or faceted fallback)
    this._spinRoot = new THREE.Group();
    this._spinRoot.position.y = 0.95;
    this.group.add(this._spinRoot);

    const glb = assets.cloneModel('prop_powerup_star.glb');
    if (glb) {
      this._tintGlb(glb, accent);
      this._spinRoot.add(glb);
    } else {
      this._buildProceduralStar(this._spinRoot, accent);
    }

    // 4. Floating billboard sprite badge
    const badgeTex = makeBadgeTexture(info.badge, info.color);
    const spMat = new THREE.SpriteMaterial({
      map: badgeTex,
      transparent: true,
      depthTest: false,
    });
    this._badgeSprite = new THREE.Sprite(spMat);
    this._badgeSprite.position.set(0, 2.08, 0);
    this._badgeSprite.scale.set(1.85, 0.58, 1);
    this._badgeSprite.renderOrder = 10;
    this.group.add(this._badgeSprite);

    this._disposables = [shGeo, shMat, ringGeo, ringMat, padGeo, padMat, badgeTex, spMat];
  }

  _tintGlb(root, accent) {
    const whiteTint = new THREE.Color(PALETTE.PAPER_WHITE);
    const whiteEmissive = accent.clone().lerp(whiteTint, 0.72);
    const mainMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.45,
      roughness: 0.30,
      metalness: 0.28,
      envMapIntensity: 1.25,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: whiteTint,
      emissive: whiteEmissive,
      emissiveIntensity: 0.32,
      roughness: 0.62,
      metalness: 0.05,
    });
    this._disposables = this._disposables || [];
    this._disposables.push(mainMat, trimMat);

    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const nm = obj.material && obj.material.name ? obj.material.name.split('.')[0] : '';
      obj.material = nm === 'mat_paper_white' ? trimMat : mainMat;
    });
  }

  _buildProceduralStar(parent, accent) {
    const mainMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.45,
      roughness: 0.32,
      metalness: 0.22,
      flatShading: true,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: PALETTE.PAPER_WHITE,
      emissive: accent.clone().lerp(new THREE.Color(PALETTE.PAPER_WHITE), 0.65),
      emissiveIntensity: 0.35,
      roughness: 0.65,
      flatShading: true,
    });
    const g1 = new THREE.OctahedronGeometry(0.54, 0);
    const m1 = new THREE.Mesh(g1, mainMat);
    m1.castShadow = true;
    parent.add(m1);

    const g2 = new THREE.OctahedronGeometry(0.46, 0);
    const m2 = new THREE.Mesh(g2, trimMat);
    m2.rotation.y = Math.PI * 0.25;
    m2.scale.set(1, 0.72, 1);
    m2.castShadow = true;
    parent.add(m2);
    this._disposables.push(g1, g2, mainMat, trimMat);
  }

  get position() {
    return this.group.position;
  }

  update(dt) {
    if (this.isCollected) return;
    this._animT += dt;

    if (this._popAge < 0.34) {
      this._popAge = Math.min(0.34, this._popAge + dt);
      const t = this._popAge / 0.34;
      const back = 1 + 1.7 * Math.pow(t - 1, 3) + 0.7 * Math.pow(t - 1, 2);
      this.group.scale.setScalar(Math.max(0.08, back));
    }

    this._spinRoot.position.y = 0.96 + Math.sin(this._animT * 3.2) * 0.20;
    this._spinRoot.rotation.y += dt * 2.15;
    this._spinRoot.rotation.z = Math.sin(this._animT * 2.3) * 0.14;

    const pulse = 1.0 + Math.sin(this._animT * 4.2) * 0.08;
    this._floorRing.scale.set(pulse, 0.18, pulse);

    this._badgeSprite.position.y = 2.08 + Math.sin(this._animT * 3.2 + 0.5) * 0.12;
  }

  dispose() {
    this.parentGroup.remove(this.group);
    for (const d of this._disposables) {
      if (d && typeof d.dispose === 'function') d.dispose();
    }
  }
}

export class PowerupManager {
  constructor(scene, assets, splatManager, callbacks) {
    this.scene = scene;
    this.assets = assets;
    this.splatManager = splatManager;
    this.callbacks = callbacks || {};

    this.group = new THREE.Group();
    this.group.name = 'PowerupManager';
    this.scene.add(this.group);

    this.activePickups = [];
    this._spawnSpots = POWERUP_SPAWN_SPOTS;
    this._spawnTimer = POWERUP_INITIAL_DELAY;
    this._typeBag = [];
    this._refillBag();
  }

  setSpawnSpots(spots) {
    if (Array.isArray(spots) && spots.length > 0) {
      this._spawnSpots = spots;
    } else {
      this._spawnSpots = POWERUP_SPAWN_SPOTS;
    }
  }

  resetForMatch() {
    this.clearAll();
    this._spawnTimer = POWERUP_INITIAL_DELAY;
    this._refillBag();
  }

  clearAll() {
    for (const p of this.activePickups) {
      p.dispose();
    }
    this.activePickups.length = 0;
  }

  _refillBag() {
    this._typeBag = [
      PowerupType.IMMUNITY,
      PowerupType.TWIN_SHOT,
      PowerupType.OBSTACLE_JUMP,
      PowerupType.TURBO,
    ];
    for (let i = this._typeBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = this._typeBag[i];
      this._typeBag[i] = this._typeBag[j];
      this._typeBag[j] = tmp;
    }
  }

  _nextRandomType() {
    if (this._typeBag.length === 0) this._refillBag();
    return this._typeBag.pop();
  }

  spawnPowerupAt(worldPos, ptype, slotIdx = -1) {
    const pos = worldPos instanceof THREE.Vector3
      ? worldPos
      : new THREE.Vector3(worldPos.x ?? worldPos[0] ?? 0, 0, worldPos.z ?? worldPos[2] ?? 0);
    const pickup = new PowerupPickup(this.group, this.assets, ptype, pos, slotIdx);
    this.activePickups.push(pickup);
    return pickup;
  }

  spawnRandomPowerup() {
    if (this.activePickups.length >= POWERUP_MAX_ACTIVE) return null;
    const spots = this._spawnSpots && this._spawnSpots.length > 0
      ? this._spawnSpots
      : POWERUP_SPAWN_SPOTS;

    const occupied = new Set();
    for (const p of this.activePickups) {
      if (p.spawnSlotIdx >= 0) occupied.add(p.spawnSlotIdx);
    }

    const candidates = [];
    for (let idx = 0; idx < spots.length; idx++) {
      if (occupied.has(idx)) continue;
      const spot = spots[idx];
      let tooClose = false;
      for (const p of this.activePickups) {
        const d = Math.hypot(p.position.x - spot[0], p.position.z - spot[2]);
        if (d < 3.5) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) candidates.push(idx);
    }

    if (candidates.length === 0) return null;
    const chosenIdx = candidates[Math.floor(Math.random() * candidates.length)];
    const spot = spots[chosenIdx];
    const ptype = this._nextRandomType();
    return this.spawnPowerupAt({ x: spot[0], z: spot[2] }, ptype, chosenIdx);
  }

  getNearestPickup(fromPos, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const p of this.activePickups) {
      if (p.isCollected) continue;
      const d = Math.hypot(p.position.x - fromPos.x, p.position.z - fromPos.z);
      if (d <= bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  update(dt, phase, fighters) {
    for (const p of this.activePickups) {
      p.update(dt);
    }

    if (phase !== MatchPhase.PLAYING) return;

    if (this.activePickups.length < POWERUP_MAX_ACTIVE) {
      this._spawnTimer -= dt;
      if (this._spawnTimer <= 0) {
        this.spawnRandomPowerup();
        this._spawnTimer = POWERUP_SPAWN_INTERVAL;
      }
    }

    // Check collection by any alive fighter
    for (let i = this.activePickups.length - 1; i >= 0; i--) {
      const pickup = this.activePickups[i];
      if (pickup.isCollected) {
        this.activePickups.splice(i, 1);
        continue;
      }
      let collector = null;
      let bestDist = POWERUP_PICKUP_RADIUS;
      for (const f of fighters) {
        if (!f.isAlive) continue;
        const d = Math.hypot(f.position.x - pickup.position.x, f.position.z - pickup.position.z);
        if (d <= bestDist) {
          bestDist = d;
          collector = f;
        }
      }
      if (collector) {
        this._collect(pickup, collector);
        this.activePickups.splice(i, 1);
      }
    }
  }

  _collect(pickup, collector) {
    pickup.isCollected = true;
    const pos = pickup.position.clone();
    const info = pickup.info;

    collector.applyPowerup(pickup.powerupType);
    audioEngine.playSfx('flag_pickup', collector.isPlayer ? -7.0 : -13.0, 0.12);
    audioEngine.playPowerupChime?.(pickup.powerupType);
    if (collector.isPlayer) {
      audioEngine.haptic?.([15, 20, 30]);
    }
    if (this.splatManager) {
      this.splatManager.spawnPowerupShockwave?.(pos, info.color);
      this.splatManager.spawnConfettiBurst(pos, collector.team, 20, false);
    }
    if (this.callbacks.onFeed) {
      this.callbacks.onFeed(`${collector.displayName} ACTIVATED ${info.hudLabel}!`, info.color);
    }
    pickup.dispose();
  }
}
