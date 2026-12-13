import * as THREE from 'three';
import {
  ARENA_HALF_W,
  ARENA_HALF_D,
  BASE_MOVE_SPEED,
  FLAG_CARRY_SPEED_MULT,
  DASH_SPEED,
  DASH_DURATION,
  DASH_COOLDOWN,
  FIRE_COOLDOWN,
  MAX_HP,
  RESPAWN_TIME,
  SPAWN_SHIELD_TIME,
  ACCEL_RATE,
  TURN_RATE,
  DECEL_RATE,
  OBSTACLE_JUMP_DURATION,
  OBSTACLE_JUMP_PEAK_Y,
  OBSTACLE_JUMP_SPEED,
  OBSTACLE_JUMP_COOLDOWN,
  TWIN_SHOT_OFFSET,
  TWIN_SHOT_DAMAGE,
  TURBO_SPEED_MULT,
  TURBO_FIRE_RATE_MULT,
  WATER_SPEED_MULT,
  WATER_DASH_MULT,
  PAINTBALL_DAMAGE,
  PALETTE,
  Team,
  Role,
  MatchPhase,
  PowerupType,
  getTeamColor,
  getTeamSecondary,
  getPowerupInfo,
} from './constants.js';
import { audioEngine } from './audio.js';

const AIM_SEG_COUNT = 16;
const FIGHTER_RADIUS = 0.50;

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class Fighter {
  constructor(opts) {
    this.scene = opts.scene;
    this.assets = opts.assets;
    this.physics = opts.physics;
    this.arena = opts.arena || null;
    this.splatManager = opts.splatManager;
    this.projectiles = opts.projectiles;
    this.cameraRig = opts.cameraRig;
    this.callbacks = opts.callbacks || {};

    this.team = opts.team;
    this.role = opts.role;
    this.isPlayer = Boolean(opts.isPlayer);
    this.displayName = opts.displayName;
    this.shortName = opts.shortName;
    this.spawnPos = new THREE.Vector3(opts.spawnPos[0], 0, opts.spawnPos[2]);

    // AI difficulty profile multipliers (applied only when !this.isPlayer)
    this.aiSpeedMult = 1.0;
    this.aiFireCdMult = 1.0;
    this.aiDamageMult = 1.0;

    // Water wading physics state
    this.inWater = false;
    this.currentMaxSpeed = BASE_MOVE_SPEED;
    this._waterRippleAccum = 0;
    this._wadePhase = 0;

    this.position = this.spawnPos.clone();
    this.velocity = new THREE.Vector3();
    this.hp = MAX_HP;
    this.isAlive = true;
    this.respawnTimer = 0;
    this.spawnShieldTimer = 0;
    this.carriedFlag = null;
    this.visualYaw = this.team === Team.RED ? -Math.PI * 0.5 : Math.PI * 0.5;

    // Active superpower state
    this.activePowerup = -1;
    this.powerupTimer = 0;
    this.powerupDuration = 1.0;

    // External inputs (populated by Player controller or FighterAI)
    this.moveInput = { x: 0, y: 0 };
    this.aimDir = new THREE.Vector3(this.team === Team.RED ? 1 : -1, 0, 0);
    this.wantsFire = false;
    this.wantsDash = false;

    // Runtime timers & motion state
    this._fireCd = 0;
    this._dashCd = 0;
    this._dashTime = 0;
    this._dashDir = new THREE.Vector3(1, 0, 0);
    this._jumpTime = 0;
    this._jumpHeight = 0;
    this._jumpDir = new THREE.Vector3(1, 0, 0);
    this._jumpAutoCd = 0;
    this._turboTrailAccum = 0;
    this._dashScrapAccum = 0;
    this._hitFlash = 0;
    this._hpBarFlash = 0;
    this._shieldPulse = 0;
    this._recoil = 0;
    this._walkPhase = 0;
    this._moveBlend = 0;
    this._dashBlend = 0;
    this._moveVel = new THREE.Vector3();
    this._knockbackVel = new THREE.Vector3();
    this._popAnimT = 1.0;

    // Manual aim visual ray feedback (purely visual — zero aim snapping!)
    this._manualAimDir = this.aimDir.clone();
    this._manualAimDist = 12.0;
    this._manualAimOnEnemy = false;
    this._aimAnimT = 0;

    // Articulated Blender rig nodes
    this.group = new THREE.Group();
    this.group.name = `${this.shortName}_Fighter`;
    this.group.position.copy(this.spawnPos);
    this.scene.add(this.group);

    this._modelRoot = null;
    this._bodyPivot = null;
    this._headPivot = null;
    this._gunPivot = null;
    this._leftArmPivot = null;
    this._leftFoot = null;
    this._rightFoot = null;
    this._muzzlePoint = null;
    this._flagMount = null;
    this._paperMats = [];

    this._shadowMesh = null;
    this._baseRing = null;
    this._baseRingMat = null;
    this._shieldSphere = null;
    this._immunitySphere = null;
    this._immunityMat = null;
    this._immunityHalo = null;
    this._wingsRoot = null;
    this._leftWing = null;
    this._rightWing = null;
    this._twinMuzzleGlow = null;

    // Manual aim laser + crosshair (player only)
    this._aimGuideRoot = null;
    this._aimLine = null;
    this._aimCoreMat = null;
    this._aimSegments = [];
    this._aimSegMat = null;
    this._aimCrosshairRoot = null;
    this._aimCrosshairMat = null;

    // Overhead floating HP bar
    this._hpBarGroup = null;
    this._hpFillMesh = null;
    this._hpFillMat = null;

    this.aiBrain = null;

    this._buildVisualRig();
    this.respawnInstant();
  }

  _buildVisualRig() {
    const model = this.assets.cloneModel('fighter_papercraft.glb');
    if (model) {
      this._modelRoot = model;
      this.group.add(model);
      this._paperMats = this.assets.applyPaperMaterials(model, this.team, true);

      this._bodyPivot = model.getObjectByName('BodyPivot') || null;
      this._headPivot = model.getObjectByName('HeadPivot') || null;
      this._gunPivot = model.getObjectByName('GunPivot') || null;
      this._leftArmPivot = model.getObjectByName('LeftArmPivot') || null;
      this._leftFoot = model.getObjectByName('LeftFoot') || null;
      this._rightFoot = model.getObjectByName('RightFoot') || null;
      this._muzzlePoint = model.getObjectByName('MuzzlePoint') || null;
      this._flagMount = model.getObjectByName('FlagMount') || null;

      // Toggle role-specific origami headgear crest!
      const cStriker = model.getObjectByName('Crest_Striker');
      const cScout = model.getObjectByName('Crest_Scout');
      const cDef = model.getObjectByName('Crest_Defender');
      if (cStriker) cStriker.visible = this.role === Role.STRIKER;
      if (cScout) cScout.visible = this.role === Role.SUPPORT;
      if (cDef) cDef.visible = this.role === Role.DEFENDER;
    }

    // Contact shadow disc
    const shGeo = new THREE.PlaneGeometry(1.55, 1.55);
    shGeo.rotateX(-Math.PI * 0.5);
    const shMat = new THREE.MeshBasicMaterial({
      map: this.assets.getTexture('contact_shadow.png'),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this._shadowMesh = new THREE.Mesh(shGeo, shMat);
    this._shadowMesh.position.y = 0.018;
    this._shadowMesh.renderOrder = 1;
    this.group.add(this._shadowMesh);

    // Team / golden player ground indicator ring
    const ringR = this.isPlayer ? 0.69 : 0.585;
    const ringTube = this.isPlayer ? 0.07 : 0.045;
    const ringGeo = new THREE.TorusGeometry(ringR, ringTube, 8, 28);
    ringGeo.rotateX(Math.PI * 0.5);
    const baseCol = new THREE.Color(this.isPlayer ? PALETTE.GOLD : getTeamColor(this.team));
    this._baseRingMat = new THREE.MeshBasicMaterial({ color: baseCol });
    this._baseRing = new THREE.Mesh(ringGeo, this._baseRingMat);
    this._baseRing.position.y = 0.032;
    this._baseRing.scale.set(1, 0.16, 1);
    this.group.add(this._baseRing);

    // High-contrast segmented 3D manual aim laser + glowing ground crosshair ring (player only!)
    if (this.isPlayer) {
      this._buildManualAimGuide();
    }

    // Spawn protection shield bubble
    const spGeo = new THREE.SphereGeometry(0.96, 16, 10);
    const spCol = new THREE.Color(getTeamSecondary(this.team));
    const spMat = new THREE.MeshBasicMaterial({
      color: spCol,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this._shieldSphere = new THREE.Mesh(spGeo, spMat);
    this._shieldSphere.position.y = 0.86;
    this._shieldSphere.visible = false;
    this.group.add(this._shieldSphere);

    // Golden Origami Immunity Shield + spinning halo
    const immGeo = new THREE.IcosahedronGeometry(1.08, 1);
    this._immunityMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFD93D'),
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      wireframe: false,
    });
    this._immunitySphere = new THREE.Mesh(immGeo, this._immunityMat);
    this._immunitySphere.position.y = 0.90;
    this._immunitySphere.visible = false;
    this.group.add(this._immunitySphere);

    const haloGeo = new THREE.TorusGeometry(1.12, 0.06, 8, 24);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFEB73'),
      transparent: true,
      opacity: 0.90,
    });
    this._immunityHalo = new THREE.Mesh(haloGeo, haloMat);
    this._immunityHalo.rotation.set(0.42, 0, 0.24);
    this._immunitySphere.add(this._immunityHalo);

    // Fluttering origami wings on trooper's back (OBSTACLE_JUMP)
    const wingParent = this._bodyPivot || this._modelRoot || this.group;
    this._wingsRoot = new THREE.Group();
    this._wingsRoot.name = 'OrigamiWings';
    this._wingsRoot.position.set(0, 0.26, 0.32);
    this._wingsRoot.visible = false;
    wingParent.add(this._wingsRoot);

    const goldWingMat = new THREE.MeshStandardMaterial({
      color: '#F5C23B',
      emissive: '#F5C23B',
      emissiveIntensity: 0.25,
      roughness: 0.45,
    });
    const whiteWingMat = new THREE.MeshStandardMaterial({
      color: PALETTE.PAPER_WHITE,
      roughness: 0.72,
    });
    this._leftWing = this._makeOrigamiWing(-1, goldWingMat, whiteWingMat);
    this._rightWing = this._makeOrigamiWing(1, goldWingMat, whiteWingMat);
    this._wingsRoot.add(this._leftWing, this._rightWing);

    // Twin-shot coral-gold muzzle aura
    if (this._gunPivot) {
      const tGeo = new THREE.TorusGeometry(0.18, 0.04, 8, 16);
      const tMat = new THREE.MeshBasicMaterial({ color: '#FF6A4D' });
      this._twinMuzzleGlow = new THREE.Mesh(tGeo, tMat);
      this._twinMuzzleGlow.position.set(0, 0.04, -0.52);
      this._twinMuzzleGlow.visible = false;
      this._gunPivot.add(this._twinMuzzleGlow);
    }

    // Floating overhead paper HP bar
    this._hpBarGroup = new THREE.Group();
    this._hpBarGroup.position.set(0, 2.15, 0);
    this.group.add(this._hpBarGroup);

    const bgGeo = new THREE.PlaneGeometry(1.16, 0.22);
    const bgMat = new THREE.MeshBasicMaterial({
      color: PALETTE.DARK_INK,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    const bgMesh = new THREE.Mesh(bgGeo, bgMat);
    bgMesh.renderOrder = 11;
    this._hpBarGroup.add(bgMesh);

    const fillGeo = new THREE.PlaneGeometry(1.04, 0.12);
    this._hpFillMat = new THREE.MeshBasicMaterial({
      color: getTeamColor(this.team),
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this._hpFillMesh = new THREE.Mesh(fillGeo, this._hpFillMat);
    this._hpFillMesh.position.z = 0.005;
    this._hpFillMesh.renderOrder = 12;
    this._hpBarGroup.add(this._hpFillMesh);
    this._hpBarGroup.visible = false;
  }

  _makeOrigamiWing(side, goldMat, whiteMat) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.14, 0, 0);

    const outer = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.30, 0.04), goldMat);
    outer.position.set(side * 0.28, 0.08, 0.06);
    outer.rotation.set(0.21, -side * 0.31, side * 0.28);
    outer.castShadow = true;
    pivot.add(outer);

    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.20, 0.042), whiteMat);
    inner.position.set(side * 0.20, -0.08, 0.09);
    inner.rotation.set(0.28, -side * 0.24, side * 0.07);
    pivot.add(inner);

    return pivot;
  }

  _buildManualAimGuide() {
    this._aimGuideRoot = new THREE.Group();
    this._aimGuideRoot.name = 'ManualAimGuide';
    this.group.add(this._aimGuideRoot);

    // Subtle continuous core beam
    const coreGeo = new THREE.BoxGeometry(0.08, 0.022, 1.0);
    this._aimCoreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.96, 0.52, 0.12),
      transparent: true,
      opacity: 0.60,
      depthWrite: false,
    });
    this._aimLine = new THREE.Mesh(coreGeo, this._aimCoreMat);
    this._aimLine.renderOrder = 4;
    this._aimGuideRoot.add(this._aimLine);

    // Animated segmented laser dashes
    const segGeo = new THREE.BoxGeometry(0.18, 0.028, 0.54);
    this._aimSegMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.98, 0.56, 0.14),
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
    for (let i = 0; i < AIM_SEG_COUNT; i++) {
      const seg = new THREE.Mesh(segGeo, this._aimSegMat);
      seg.visible = false;
      seg.renderOrder = 5;
      this._aimGuideRoot.add(seg);
      this._aimSegments.push(seg);
    }

    // Glowing ground crosshair ring at exact wall / enemy stop point
    this._aimCrosshairRoot = new THREE.Group();
    this._aimGuideRoot.add(this._aimCrosshairRoot);

    this._aimCrosshairMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.98, 0.54, 0.12),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });

    // Dark-ink contrast halo under crosshair so it pops on warm sand!
    const oTor = new THREE.TorusGeometry(0.50, 0.11, 8, 28);
    oTor.rotateX(Math.PI * 0.5);
    const oMat = new THREE.MeshBasicMaterial({
      color: PALETTE.DARK_INK,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const outline = new THREE.Mesh(oTor, oMat);
    outline.position.y = -0.015;
    outline.scale.set(1, 0.16, 1);
    outline.renderOrder = 4;
    this._aimCrosshairRoot.add(outline);

    const cTor = new THREE.TorusGeometry(0.49, 0.07, 8, 28);
    cTor.rotateX(Math.PI * 0.5);
    const ring = new THREE.Mesh(cTor, this._aimCrosshairMat);
    ring.scale.set(1, 0.18, 1);
    ring.renderOrder = 5;
    this._aimCrosshairRoot.add(ring);

    const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 12), this._aimCrosshairMat);
    dot.renderOrder = 5;
    this._aimCrosshairRoot.add(dot);

    const tickGeo = new THREE.BoxGeometry(0.11, 0.025, 0.30);
    for (let k = 0; k < 4; k++) {
      const tick = new THREE.Mesh(tickGeo, this._aimCrosshairMat);
      const ang = k * Math.PI * 0.5;
      tick.position.set(Math.sin(ang) * 0.64, 0, Math.cos(ang) * 0.64);
      tick.rotation.y = ang;
      tick.renderOrder = 5;
      this._aimCrosshairRoot.add(tick);
    }
  }

  getFlagMountWorldPos() {
    if (this._flagMount) {
      const v = new THREE.Vector3();
      this._flagMount.getWorldPosition(v);
      return v;
    }
    return new THREE.Vector3(this.position.x, this.position.y + 1.0, this.position.z);
  }

  hasPowerup(ptype) {
    return this.activePowerup === ptype && this.powerupTimer > 0;
  }

  isJumping() {
    return this._jumpTime > 0;
  }

  getJumpHeight() {
    return this._jumpHeight;
  }

  applyPowerup(ptype) {
    const clamped = Math.max(0, Math.min(3, ptype | 0));
    const info = getPowerupInfo(clamped);
    this.activePowerup = clamped;
    this.powerupDuration = info.duration;
    this.powerupTimer = info.duration;
    this._turboTrailAccum = 0;

    if (clamped === PowerupType.OBSTACLE_JUMP) {
      this._dashCd = 0;
      this._jumpAutoCd = 0;
    }

    this._refreshBaseRingStyle();
    this.callbacks.onPowerupPickedUp?.(this, clamped);
    if (this.isPlayer) {
      this._emitPowerupHud();
      this._emitPlayerHud();
    }
  }

  clearPowerup() {
    const hadAny = this.activePowerup !== -1;
    this.activePowerup = -1;
    this.powerupTimer = 0;
    this.powerupDuration = 1.0;
    this._turboTrailAccum = 0;
    this._refreshBaseRingStyle();
    if (this.isPlayer && hadAny && this.callbacks.onPowerupChanged) {
      this.callbacks.onPowerupChanged('', '', 0, 1, '#FFFFFF');
    }
  }

  _refreshBaseRingStyle() {
    if (!this._baseRingMat) return;
    if (this.activePowerup !== -1 && this.powerupTimer > 0) {
      const info = getPowerupInfo(this.activePowerup);
      this._baseRingMat.color.set(info.color);
    } else {
      this._baseRingMat.color.set(this.isPlayer ? PALETTE.GOLD : getTeamColor(this.team));
    }
  }

  _emitPowerupHud() {
    if (!this.isPlayer || !this.callbacks.onPowerupChanged) return;
    if (this.activePowerup !== -1 && this.powerupTimer > 0) {
      const info = getPowerupInfo(this.activePowerup);
      this.callbacks.onPowerupChanged(info.id, info.hudLabel, this.powerupTimer, this.powerupDuration, info.color);
    } else {
      this.callbacks.onPowerupChanged('', '', 0, 1, '#FFFFFF');
    }
  }

  _emitPlayerHud() {
    if (!this.isPlayer || !this.callbacks.onPlayerHud) return;
    const cdMax = this.hasPowerup(PowerupType.OBSTACLE_JUMP) ? OBSTACLE_JUMP_COOLDOWN : DASH_COOLDOWN;
    const dashReady = Math.max(0, Math.min(1, 1 - this._dashCd / Math.max(0.1, cdMax)));
    this.callbacks.onPlayerHud({
      hp: this.hp,
      maxHp: MAX_HP,
      dashRatio: dashReady,
      carryingFlag: this.carriedFlag !== null,
      respawnLeft: this.isAlive ? 0 : this.respawnTimer,
      inWater: this.inWater,
    });
  }

  setManualAimRay(dir, hitDist, onEnemy) {
    const len = Math.hypot(dir.x, dir.z);
    if (len > 1e-4) {
      this._manualAimDir.set(dir.x / len, 0, dir.z / len);
    }
    this._manualAimDist = Math.max(0.9, Math.min(18.0, hitDist));
    this._manualAimOnEnemy = Boolean(onEnemy);
  }

  respawnInstant() {
    this.isAlive = true;
    this.hp = MAX_HP;
    this.respawnTimer = 0;
    this.spawnShieldTimer = SPAWN_SHIELD_TIME;
    this._fireCd = 0;
    this._dashCd = 0;
    this._dashTime = 0;
    this._jumpTime = 0;
    this._jumpHeight = 0;
    this._jumpAutoCd = 0;
    this._hitFlash = 0;
    this._hpBarFlash = 0;
    this._shieldPulse = 0;
    this._moveBlend = 0;
    this._dashBlend = 0;
    this.inWater = false;
    this.currentMaxSpeed = BASE_MOVE_SPEED;
    this._waterRippleAccum = 0;
    this._wadePhase = 0;
    this._moveVel.set(0, 0, 0);
    this._knockbackVel.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    this.clearPowerup();

    this.position.copy(this.spawnPos);
    this.group.position.copy(this.spawnPos);
    this.visualYaw = this.team === Team.RED ? -Math.PI * 0.5 : Math.PI * 0.5;
    this.aimDir.set(this.team === Team.RED ? 1 : -1, 0, 0);
    this._manualAimDir.copy(this.aimDir);
    this._manualAimDist = 12.0;
    this._manualAimOnEnemy = false;
    this.group.visible = true;
    this._popAnimT = 0;

    if (this._modelRoot) {
      this._modelRoot.rotation.y = this.visualYaw;
      this._modelRoot.scale.set(0.15, 0.05, 0.15);
    }
    this._updateMaterialFx();
    this._emitPlayerHud();
  }

  _startObstacleJump(overrideDir = null) {
    this._jumpTime = OBSTACLE_JUMP_DURATION;
    this._jumpHeight = 0;
    this._dashCd = OBSTACLE_JUMP_COOLDOWN;
    this._dashTime = 0;

    let dx = 0;
    let dz = 0;
    if (overrideDir && Math.hypot(overrideDir.x, overrideDir.z) > 0.01) {
      dx = overrideDir.x;
      dz = overrideDir.z;
    } else if (Math.hypot(this.moveInput.x, this.moveInput.y) > 0.12) {
      dx = this.moveInput.x;
      dz = this.moveInput.y;
    } else {
      dx = this.aimDir.x;
      dz = this.aimDir.z;
    }
    const len = Math.hypot(dx, dz);
    if (len < 0.01) {
      this._jumpDir.set(1, 0, 0);
    } else {
      this._jumpDir.set(dx / len, 0, dz / len);
    }

    audioEngine.playSfx('dash', -5.5, 0.16);
    audioEngine.playJumpBoing?.();
    if (this.splatManager) {
      this.splatManager.spawnConfettiBurst(this.position, this.team, 8, false);
    }
  }

  _finishObstacleJump() {
    this._jumpTime = 0;
    this._jumpHeight = 0;
    this.position.y = 0;
    this._nudgeOutOfCover();
    if (this.splatManager) {
      for (let k = 0; k < 4; k++) {
        this.splatManager.spawnDashScrap(this.position, this.team);
      }
    }
  }

  _nudgeOutOfCover() {
    const bx = Math.max(-ARENA_HALF_W + 0.55, Math.min(ARENA_HALF_W - 0.55, this.position.x));
    const bz = Math.max(-ARENA_HALF_D + 0.55, Math.min(ARENA_HALF_D - 0.55, this.position.z));
    if (!this.physics.isOverlappingCover(bx, bz, 0.52)) {
      this.position.set(bx, 0, bz);
      return;
    }

    const fx = this._jumpDir.lengthSq() > 0.01 ? this._jumpDir.x : 1;
    const fz = this._jumpDir.lengthSq() > 0.01 ? this._jumpDir.z : 0;
    const sx = -fz;
    const sz = fx;
    const dirs = [
      [fx, fz],
      [fx + sx * 0.5, fz + sz * 0.5],
      [fx - sx * 0.5, fz - sz * 0.5],
      [sx, sz],
      [-sx, -sz],
      [-fx + sx * 0.5, -fz + sz * 0.5],
      [-fx - sx * 0.5, -fz - sz * 0.5],
      [-fx, -fz],
    ];
    const dists = [0.45, 0.90, 1.35, 1.85, 2.40, 3.00];
    for (const dist of dists) {
      for (const [dx, dz] of dirs) {
        const l = Math.hypot(dx, dz) || 1;
        const cx = Math.max(-ARENA_HALF_W + 0.55, Math.min(ARENA_HALF_W - 0.55, bx + (dx / l) * dist));
        const cz = Math.max(-ARENA_HALF_D + 0.55, Math.min(ARENA_HALF_D - 0.55, bz + (dz / l) * dist));
        if (!this.physics.isOverlappingCover(cx, cz, 0.52)) {
          this.position.set(cx, 0, cz);
          return;
        }
      }
    }
    this.position.set(bx, 0, bz);
  }

  update(dt, phase, allFighters, camera) {
    if (phase === MatchPhase.PAUSED || phase === MatchPhase.VICTORY) return;

    if (!this.isAlive) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.respawnInstant();
      } else {
        this._emitPlayerHud();
      }
      return;
    }

    this._fireCd = Math.max(0, this._fireCd - dt);
    this._dashCd = Math.max(0, this._dashCd - dt);
    this._jumpAutoCd = Math.max(0, this._jumpAutoCd - dt);
    this.spawnShieldTimer = Math.max(0, this.spawnShieldTimer - dt);
    this._hitFlash = Math.max(0, this._hitFlash - dt * 5.2);
    this._hpBarFlash = Math.max(0, this._hpBarFlash - dt * 6.0);
    this._shieldPulse = Math.max(0, this._shieldPulse - dt * 6.5);
    this._recoil = Math.max(0, this._recoil - dt * 8.5);

    // Tick superpower timer
    if (this.activePowerup !== -1) {
      this.powerupTimer -= dt;
      if (this.powerupTimer <= 0) {
        this.clearPowerup();
      } else if (this.isPlayer) {
        this._emitPowerupHud();
      }
    }

    // Drive AI for NPCs, OR for everyone during Title Screen live attract skirmish!
    const useAi = !this.isPlayer || phase === MatchPhase.TITLE;
    if (useAi && this.aiBrain) {
      this.aiBrain.tick(dt);
    }

    // Handle Dash / Obstacle Jump trigger
    if (this.wantsDash && this._dashCd <= 0 && this._dashTime <= 0 && this._jumpTime <= 0) {
      if (this.hasPowerup(PowerupType.OBSTACLE_JUMP)) {
        this._startObstacleJump();
      } else {
        this._dashTime = DASH_DURATION;
        this._dashCd = DASH_COOLDOWN;
        const mLen = Math.hypot(this.moveInput.x, this.moveInput.y);
        if (mLen > 0.15) {
          this._dashDir.set(this.moveInput.x / mLen, 0, this.moveInput.y / mLen);
        } else {
          const aLen = Math.hypot(this.aimDir.x, this.aimDir.z);
          if (aLen > 0.01) this._dashDir.set(this.aimDir.x / aLen, 0, this.aimDir.z / aLen);
          else this._dashDir.set(1, 0, 0);
        }
        audioEngine.playSfx('dash', -7.0, 0.10);
        if (this.splatManager) {
          for (let k = 0; k < 4; k++) {
            this.splatManager.spawnDashScrap(this.position, this.team);
          }
        }
      }
    }
    this.wantsDash = false;

    // Water detection (jumping over water stays dry at full jump speed!)
    const preWaterF = this.arena?.getWaterFactor?.(this.position.x, this.position.z) || 0;
    this.inWater = preWaterF > 0.1 && !this.isJumping();

    // Effective speed with role, flag carry, TURBO, AI profile, and water multipliers
    let speed = BASE_MOVE_SPEED * (this.carriedFlag ? FLAG_CARRY_SPEED_MULT : 1.0);
    if (this.role === Role.SUPPORT) speed *= 1.06;
    else if (this.role === Role.DEFENDER) speed *= 0.96;
    if (this.hasPowerup(PowerupType.TURBO)) speed *= TURBO_SPEED_MULT;
    if (!this.isPlayer) speed *= this.aiSpeedMult;
    if (this.inWater) speed *= WATER_SPEED_MULT;
    this.currentMaxSpeed = this.isJumping() ? OBSTACLE_JUMP_SPEED : speed;

    if (this._jumpTime > 0) {
      this._jumpTime = Math.max(0, this._jumpTime - dt);
      const p = 1 - Math.max(0, Math.min(1, this._jumpTime / OBSTACLE_JUMP_DURATION));
      this._jumpHeight = 4 * OBSTACLE_JUMP_PEAK_Y * p * (1 - p);

      const sLen = Math.hypot(this.moveInput.x, this.moveInput.y);
      if (sLen > 0.15) {
        const steer = new THREE.Vector3(this.moveInput.x / sLen, 0, this.moveInput.y / sLen);
        this._jumpDir.lerp(steer, 1 - Math.exp(-2.4 * dt)).normalize();
      }
      this._moveVel.copy(this._jumpDir).multiplyScalar(OBSTACLE_JUMP_SPEED);
      this._knockbackVel.multiplyScalar(Math.exp(-12.0 * dt));
      this.velocity.copy(this._moveVel);

      const nextX = this.position.x + this.velocity.x * dt;
      const nextZ = this.position.z + this.velocity.z * dt;
      this.position.x = Math.max(-ARENA_HALF_W + 0.45, Math.min(ARENA_HALF_W - 0.45, nextX));
      this.position.z = Math.max(-ARENA_HALF_D + 0.45, Math.min(ARENA_HALF_D - 0.45, nextZ));
      this.position.y = this._jumpHeight;

      this._dashScrapAccum += dt;
      if (this._dashScrapAccum >= 0.065 && this.splatManager) {
        this._dashScrapAccum = 0;
        this.splatManager.spawnDashScrap(this.position, this.team);
      }

      if (this._jumpTime <= 0) {
        this._finishObstacleJump();
      }
    } else {
      if (this._dashTime > 0) {
        this._dashTime = Math.max(0, this._dashTime - dt);
        const progress = 1 - Math.max(0, Math.min(1, this._dashTime / DASH_DURATION));
        const baseDashSpd = this.inWater ? DASH_SPEED * WATER_DASH_MULT : DASH_SPEED;
        let dashSpd = baseDashSpd;
        if (progress > 0.65) {
          const t = (progress - 0.65) / 0.35;
          dashSpd = baseDashSpd + (speed * 1.15 - baseDashSpd) * t * t;
        }
        this._moveVel.copy(this._dashDir).multiplyScalar(dashSpd);
        this._dashScrapAccum += dt;
        if (this._dashScrapAccum >= 0.045 && this.splatManager) {
          this._dashScrapAccum = 0;
          this.splatManager.spawnDashScrap(this.position, this.team);
        }
      } else {
        const inLen = Math.hypot(this.moveInput.x, this.moveInput.y);
        let tx = 0;
        let tz = 0;
        if (inLen > 0.001) {
          const clamped = Math.min(inLen, 1.0);
          const curved = this.isPlayer && clamped < 0.96 ? Math.pow(clamped, 1.15) : clamped;
          tx = (this.moveInput.x / inLen) * speed * curved;
          tz = (this.moveInput.y / inLen) * speed * curved;
        }

        let rate = DECEL_RATE;
        const targetSq = tx * tx + tz * tz;
        if (targetSq > 0.01) {
          const curSq = this._moveVel.x * this._moveVel.x + this._moveVel.z * this._moveVel.z;
          if (curSq > 0.25) {
            const dot = (this._moveVel.x * tx + this._moveVel.z * tz) / (Math.sqrt(curSq) * Math.sqrt(targetSq));
            rate = dot < 0.35 ? TURN_RATE : ACCEL_RATE;
          } else {
            rate = ACCEL_RATE;
          }
        }
        const alpha = 1 - Math.exp(-rate * dt);
        this._moveVel.x += (tx - this._moveVel.x) * alpha;
        this._moveVel.z += (tz - this._moveVel.z) * alpha;
      }

      this._knockbackVel.multiplyScalar(Math.exp(-12.0 * dt));
      if (this._knockbackVel.lengthSq() < 0.002) this._knockbackVel.set(0, 0, 0);

      const vx = this._moveVel.x + this._knockbackVel.x;
      const vz = this._moveVel.z + this._knockbackVel.z;
      const prevX = this.position.x;
      const prevZ = this.position.z;

      const resolved = this.physics.resolveCircleMovement(prevX + vx * dt, prevZ + vz * dt, FIGHTER_RADIUS, true);
      let finalX = resolved.x;
      let finalZ = resolved.z;

      // Soft fighter-vs-fighter body separation
      for (let i = 0; i < allFighters.length; i++) {
        const other = allFighters[i];
        if (other === this || !other.isAlive || other.isJumping()) continue;
        const dx = finalX - other.position.x;
        const dz = finalZ - other.position.z;
        const minD = FIGHTER_RADIUS * 1.92;
        const dSq = dx * dx + dz * dz;
        if (dSq > 1e-5 && dSq < minD * minD) {
          const d = Math.sqrt(dSq);
          const push = (minD - d) * 0.45;
          finalX += (dx / d) * push;
          finalZ += (dz / d) * push;
        }
      }

      // Re-clamp against cover & bounds after fighter push
      const finalRes = this.physics.resolveCircleMovement(finalX, finalZ, FIGHTER_RADIUS, true);
      this.position.set(finalRes.x, 0, finalRes.z);

      if (dt > 1e-4) {
        this.velocity.set((this.position.x - prevX) / dt, 0, (this.position.z - prevZ) / dt);
      }

      if (resolved.hitCover) {
        const slidX = this.velocity.x - this._knockbackVel.x;
        const slidZ = this.velocity.z - this._knockbackVel.z;
        this._moveVel.x += (slidX - this._moveVel.x) * 0.45;
        this._moveVel.z += (slidZ - this._moveVel.z) * 0.45;

        // Auto-leap over cover when OBSTACLE_JUMP is active and pushing briskly into interior cover!
        const mLen = Math.hypot(this.moveInput.x, this.moveInput.y);
        if (this.hasPowerup(PowerupType.OBSTACLE_JUMP) && this._jumpAutoCd <= 0 && mLen > 0.65) {
          const insideArena = Math.abs(this.position.x) < ARENA_HALF_W - 0.95 && Math.abs(this.position.z) < ARENA_HALF_D - 0.95;
          if (insideArena) {
            const inX = this.moveInput.x / mLen;
            const inZ = this.moveInput.y / mLen;
            const pushIntoWall = inX * (-resolved.coverNormalX) + inZ * (-resolved.coverNormalZ);
            if (pushIntoWall > 0.42) {
              this._jumpAutoCd = 0.72;
              this._startObstacleJump({ x: inX, z: inZ });
            }
          }
        }
      }
    }

    // Refresh post-step water state & emit wading ripples / audio
    const postWaterF = this.arena?.getWaterFactor?.(this.position.x, this.position.z) || 0;
    this.inWater = postWaterF > 0.1 && !this.isJumping();
    if (!this.isJumping()) {
      let postSpd = BASE_MOVE_SPEED * (this.carriedFlag ? FLAG_CARRY_SPEED_MULT : 1.0);
      if (this.role === Role.SUPPORT) postSpd *= 1.06;
      else if (this.role === Role.DEFENDER) postSpd *= 0.96;
      if (this.hasPowerup(PowerupType.TURBO)) postSpd *= TURBO_SPEED_MULT;
      if (!this.isPlayer) postSpd *= this.aiSpeedMult;
      if (this.inWater) postSpd *= WATER_SPEED_MULT;
      this.currentMaxSpeed = postSpd;
    }

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.inWater && horizSpeed > 0.45) {
      this._wadePhase += dt * 7.4;
      this._waterRippleAccum += dt;
      if (this._waterRippleAccum >= 0.26) {
        this._waterRippleAccum = 0;
        this.splatManager?.spawnWaterRipple?.(this.position);
        if (this.isPlayer) {
          audioEngine.playWaterStep?.();
        }
      }
    } else if (!this.inWater) {
      this._waterRippleAccum = 0.22;
    }

    // Golden confetti trail while TURBO is active
    if (this.hasPowerup(PowerupType.TURBO) && horizSpeed > 1.5) {
      this._turboTrailAccum += dt;
      if (this._turboTrailAccum >= 0.095 && this.splatManager) {
        this._turboTrailAccum = 0;
        this.splatManager.spawnConfettiBurst(this.position, this.team, 2, false);
      }
    }

    // Firing paintballs!
    if (this.wantsFire && this._fireCd <= 0 && this._dashTime <= 0) {
      this._firePaintball();
    }

    // Sync visual transform
    this.group.position.copy(this.position);

    // Keep ground shadow & indicator ring projected onto floor during Obstacle Jump
    const interpY = Math.max(0, this.position.y);
    if (this._shadowMesh) {
      this._shadowMesh.position.y = 0.018 - interpY;
      const shScale = Math.max(0.55, Math.min(1.0, 1.0 - (interpY / OBSTACLE_JUMP_PEAK_Y) * 0.38));
      this._shadowMesh.scale.set(shScale, 1, shScale);
    }
    if (this._baseRing) {
      this._baseRing.position.y = 0.032 - interpY;
    }

    // Snappy facing yaw
    let lx = this.aimDir.x;
    let lz = this.aimDir.z;
    if (lx * lx + lz * lz < 0.01 && Math.hypot(this.velocity.x, this.velocity.z) > 0.4) {
      lx = this.velocity.x;
      lz = this.velocity.z;
    }
    if (lx * lx + lz * lz > 0.01) {
      const targetYaw = Math.atan2(-lx, -lz);
      const yawRate = this.isPlayer ? 34.0 : 22.0;
      this.visualYaw = lerpAngle(this.visualYaw, targetYaw, 1 - Math.exp(-yawRate * dt));
    }
    if (this._modelRoot) {
      this._modelRoot.rotation.y = this.visualYaw;
      if (this._popAnimT < 1.0) {
        this._popAnimT = Math.min(1.0, this._popAnimT + dt / 0.28);
        const t = this._popAnimT;
        const back = 1 + 1.65 * Math.pow(t - 1, 3) + 0.65 * Math.pow(t - 1, 2);
        this._modelRoot.scale.setScalar(Math.max(0.15, back));
      } else {
        this._modelRoot.scale.set(1, 1, 1);
      }
    }

    if (this.isPlayer) {
      this._updateManualAimGuide(dt, phase, interpY);
    }

    this._animatePapercraftRig(dt);
    this._updateMaterialFx();
    this._updateOverheadHpBar(camera);
    this._emitPlayerHud();
  }

  _firePaintball() {
    let cd = FIRE_COOLDOWN;
    if (!this.isPlayer) cd *= this.aiFireCdMult;
    if (this.hasPowerup(PowerupType.TURBO)) cd /= TURBO_FIRE_RATE_MULT;
    this._fireCd = cd;
    this._recoil = 1.0;

    let sx = this.aimDir.x;
    let sz = this.aimDir.z;
    const len = Math.hypot(sx, sz);
    if (len < 0.001) {
      sx = -Math.sin(this.visualYaw);
      sz = -Math.cos(this.visualYaw);
    } else {
      sx /= len;
      sz /= len;
    }
    const shootDir = new THREE.Vector3(sx, 0, sz);

    const chestOrigin = new THREE.Vector3(
      this.position.x + sx * 0.28,
      this.position.y + 0.84,
      this.position.z + sz * 0.28
    );

    const visualMuzzle = chestOrigin.clone().addScaledVector(shootDir, 0.55);
    if (this._muzzlePoint) {
      this._muzzlePoint.getWorldPosition(visualMuzzle);
      visualMuzzle.y = Math.max(this.position.y + 0.65, Math.min(this.position.y + 1.02, visualMuzzle.y));
    }

    const twinDmg = this.isPlayer ? TWIN_SHOT_DAMAGE : Math.round(TWIN_SHOT_DAMAGE * this.aiDamageMult);
    const singleDmg = this.isPlayer ? PAINTBALL_DAMAGE : Math.round(PAINTBALL_DAMAGE * this.aiDamageMult);

    if (this.hasPowerup(PowerupType.TWIN_SHOT)) {
      const rightV = new THREE.Vector3(-sz, 0, sx);
      for (const side of [-1, 1]) {
        const lat = rightV.clone().multiplyScalar(side * TWIN_SHOT_OFFSET);
        this.projectiles.spawn(
          chestOrigin.clone().add(lat),
          shootDir,
          this.team,
          this,
          visualMuzzle.clone().add(lat),
          twinDmg
        );
      }
      this.splatManager?.spawnMuzzlePop?.(visualMuzzle.clone().addScaledVector(rightV, TWIN_SHOT_OFFSET), shootDir, this.team);
      this.splatManager?.spawnMuzzlePop?.(visualMuzzle.clone().addScaledVector(rightV, -TWIN_SHOT_OFFSET), shootDir, this.team);
      if (this.splatManager) {
        this.splatManager.spawnPaintSplash(visualMuzzle.clone().addScaledVector(rightV, TWIN_SHOT_OFFSET), this.team, 2);
        this.splatManager.spawnPaintSplash(visualMuzzle.clone().addScaledVector(rightV, -TWIN_SHOT_OFFSET), this.team, 2);
      }
    } else {
      this.projectiles.spawn(chestOrigin, shootDir, this.team, this, visualMuzzle, singleDmg);
      this.splatManager?.spawnMuzzlePop?.(visualMuzzle, shootDir, this.team);
      if (this.splatManager) {
        this.splatManager.spawnPaintSplash(visualMuzzle, this.team, 2);
      }
    }

    audioEngine.playSfx('shoot', this.isPlayer ? -7.5 : -15.5, 0.12);
  }

  _updateManualAimGuide(dt, phase, interpY) {
    if (!this._aimGuideRoot) return;
    const showGuide = phase === MatchPhase.PLAYING && this.isAlive;
    this._aimGuideRoot.visible = showGuide;
    if (!showGuide) return;

    this._aimAnimT += dt;
    this._aimGuideRoot.position.y = -interpY;

    const dir = this._manualAimDir;
    const rayYaw = Math.atan2(-dir.x, -dir.z);
    const dist = this._manualAimDist;
    const onTarget = this._manualAimOnEnemy;

    if (onTarget) {
      this._aimCoreMat.color.setRGB(1.0, 0.28, 0.14);
      this._aimCoreMat.opacity = 0.82;
      this._aimSegMat.color.setRGB(1.0, 0.22, 0.12);
      this._aimSegMat.opacity = 0.98;
      this._aimCrosshairMat.color.setRGB(1.0, 0.20, 0.10);
    } else {
      this._aimCoreMat.color.setRGB(0.96, 0.52, 0.12);
      this._aimCoreMat.opacity = 0.58;
      this._aimSegMat.color.setRGB(0.98, 0.56, 0.14);
      this._aimSegMat.opacity = 0.94;
      this._aimCrosshairMat.color.setRGB(0.98, 0.54, 0.12);
    }

    const startOffset = 0.82;
    const beamLen = Math.max(0.15, dist - startOffset);
    this._aimLine.scale.set(onTarget ? 1.85 : 1.0, 1, beamLen);
    this._aimLine.rotation.y = rayYaw;
    this._aimLine.position.set(
      dir.x * (startOffset + beamLen * 0.5),
      0.09,
      dir.z * (startOffset + beamLen * 0.5)
    );

    const spacing = 1.05;
    const scroll = (this._aimAnimT * (onTarget ? 5.2 : 3.2)) % spacing;
    const maxSegDist = dist - 0.52;
    for (let i = 0; i < this._aimSegments.length; i++) {
      const seg = this._aimSegments[i];
      const d = startOffset + 0.18 + scroll + i * spacing;
      if (d <= maxSegDist) {
        seg.visible = true;
        seg.position.set(dir.x * d, 0.115, dir.z * d);
        seg.rotation.y = rayYaw;
        seg.scale.set(onTarget ? 1.38 : 1.0, 1, onTarget ? 1.15 : 1.0);
      } else {
        seg.visible = false;
      }
    }

    this._aimCrosshairRoot.position.set(dir.x * dist, 0.10, dir.z * dist);
    const pulse = onTarget
      ? 1.22 + Math.sin(this._aimAnimT * 14.0) * 0.10
      : 0.94 + Math.sin(this._aimAnimT * 4.5) * 0.04;
    this._aimCrosshairRoot.scale.set(pulse, 1, pulse);
    this._aimCrosshairRoot.rotation.y = this._aimAnimT * (onTarget ? 3.2 : 0.8);
  }

  _animatePapercraftRig(dt) {
    const spd = Math.hypot(this.velocity.x, this.velocity.z);
    const spdRatio = Math.max(0, Math.min(1.25, spd / Math.max(BASE_MOVE_SPEED, 0.1)));
    this._moveBlend += (Math.min(spdRatio, 1.0) - this._moveBlend) * (1 - Math.exp(-12.0 * dt));
    const dashTarget = (this._dashTime > 0 || this._jumpTime > 0) ? 1.0 : 0.0;
    this._dashBlend += (dashTarget - this._dashBlend) * (1 - Math.exp(-18.0 * dt));

    let phaseSpeed = (2.1 + (7.4 - 2.1) * this._moveBlend) * (1.0 + 0.70 * this._dashBlend);
    if (this.hasPowerup(PowerupType.TURBO)) phaseSpeed *= 1.22;
    this._walkPhase += dt * phaseSpeed;

    const hopAmp = 0.022 + (0.155 - 0.022) * this._moveBlend;
    const hop = Math.abs(Math.sin(this._walkPhase)) * hopAmp;
    const wadeBob = this.inWater ? -0.07 + Math.sin(this._wadePhase) * 0.038 : 0;

    if (this._bodyPivot) {
      this._bodyPivot.position.y = 0.56 + (this._jumpTime > 0 ? 0.08 : hop) + wadeBob;
      const leanFwd = (-0.09 * this._moveBlend) * (1 - this._dashBlend) + (-0.26) * this._dashBlend;
      const waddle = this._jumpTime > 0 ? 0 : Math.sin(this._walkPhase) * (0.014 + (0.105 - 0.014) * this._moveBlend);
      this._bodyPivot.rotation.set(leanFwd, 0, waddle);
      const stretchAmp = 0.14 + (0.52 - 0.14) * this._moveBlend;
      const stretch = this._jumpTime > 0 ? 1.08 : 1.0 + (hop - hopAmp * 0.45) * stretchAmp;
      const squash = 1.0 / Math.sqrt(Math.max(0.65, stretch));
      this._bodyPivot.scale.set(squash, stretch, squash);
    }

    if (this._headPivot) {
      this._headPivot.rotation.z = -Math.sin(this._walkPhase) * (0.018 + (0.075 - 0.018) * this._moveBlend);
      this._headPivot.rotation.x = Math.sin(this._walkPhase * 2.0) * (0.018 + (0.038 - 0.018) * this._moveBlend);
    }

    if (this._leftFoot && this._rightFoot) {
      const stride = 0.24 * this._moveBlend;
      const lift = 0.15 * this._moveBlend;
      this._leftFoot.position.z = Math.sin(this._walkPhase) * stride;
      this._leftFoot.position.y = Math.max(0, Math.cos(this._walkPhase)) * lift;
      this._rightFoot.position.z = -Math.sin(this._walkPhase) * stride;
      this._rightFoot.position.y = Math.max(0, -Math.cos(this._walkPhase)) * lift;
    }

    if (this._gunPivot) {
      this._gunPivot.position.z = -0.14 + this._recoil * 0.22;
      this._gunPivot.rotation.x = this._recoil * 0.24;
    }

    if (this._leftArmPivot) {
      this._leftArmPivot.rotation.x = Math.sin(this._walkPhase) * (0.04 + (0.44 - 0.04) * this._moveBlend);
    }

    // Immunity vs spawn shield visuals
    const isImmune = this.hasPowerup(PowerupType.IMMUNITY);
    if (this._immunitySphere) {
      this._immunitySphere.visible = isImmune;
      if (isImmune) {
        const isp = 1.0 + Math.sin(this._walkPhase * 2.2) * 0.04 + this._shieldPulse * 0.18;
        this._immunitySphere.scale.setScalar(isp);
        this._immunitySphere.rotation.y += dt * 1.45;
        if (this._immunityHalo) this._immunityHalo.rotation.y -= dt * 3.1;
        this._immunityMat.opacity = Math.max(0.30, Math.min(0.68, 0.32 + this._shieldPulse * 0.34));
      }
    }

    if (this._shieldSphere) {
      this._shieldSphere.visible = !isImmune && this.spawnShieldTimer > 0;
      if (this._shieldSphere.visible) {
        const sp = 1.0 + Math.sin(this._walkPhase * 2.5) * 0.05 + this._shieldPulse * 0.14;
        this._shieldSphere.scale.setScalar(sp);
      }
    }

    // Origami wings when OBSTACLE_JUMP is active
    const showWings = this.hasPowerup(PowerupType.OBSTACLE_JUMP) || this._jumpTime > 0;
    if (this._wingsRoot) {
      this._wingsRoot.visible = showWings;
      if (showWings) {
        const tSec = performance.now() * 0.001;
        const flapFreq = this._jumpTime > 0 ? 24.0 : 7.5;
        const flapAmp = this._jumpTime > 0 ? 0.58 : 0.22;
        const flap = Math.sin(tSec * flapFreq) * flapAmp;
        this._leftWing.rotation.set(0, 0.20 + flap, 0.10 + flap * 0.35);
        this._rightWing.rotation.set(0, -0.20 - flap, -0.10 - flap * 0.35);
      }
    }

    if (this._twinMuzzleGlow) {
      const showTwin = this.hasPowerup(PowerupType.TWIN_SHOT);
      this._twinMuzzleGlow.visible = showTwin;
      if (showTwin) {
        this._twinMuzzleGlow.scale.setScalar(1.0 + Math.sin(this._walkPhase * 3.0) * 0.12);
      }
    }
  }

  _updateMaterialFx() {
    const stain = Math.max(0, Math.min(1, (MAX_HP - this.hp) / MAX_HP)) * 0.55;
    const flash = this._hitFlash;
    for (let i = 0; i < this._paperMats.length; i++) {
      const m = this._paperMats[i];
      const fx = m.userData.paperFx;
      if (!fx) continue;
      // Blend base color toward enemy wet paint stain as HP drops!
      m.color.copy(fx.baseColor).lerp(fx.stainColor, stain * 0.45);
      if (m.emissive) {
        if (flash > 0.01) {
          m.emissive.setRGB(1.0, 0.92, 0.80);
          m.emissiveIntensity = flash * 0.85;
        } else {
          m.emissiveIntensity = 0;
        }
      }
      // Subtle glossy wet paint sheen as stained
      m.roughness = Math.max(0.22, fx.baseRoughness - stain * 0.35);
    }
  }

  _updateOverheadHpBar(camera) {
    if (!this._hpBarGroup) return;
    const show = this.isAlive && (this.hp < MAX_HP - 0.5 || this.carriedFlag !== null);
    this._hpBarGroup.visible = show;
    if (!show) return;

    if (camera) {
      this._hpBarGroup.quaternion.copy(camera.quaternion);
    }
    const r = Math.max(0, Math.min(1, this.hp / MAX_HP));
    this._hpFillMesh.visible = r > 0.005;
    this._hpFillMesh.scale.x = Math.max(0.01, r);
    this._hpFillMesh.position.x = -0.52 * (1 - r);

    const col = new THREE.Color(getTeamColor(this.team));
    if (r <= 0.35) col.lerp(new THREE.Color(PALETTE.GOLD), 0.45);
    if (this._hpBarFlash > 0.01) col.lerp(new THREE.Color('#FFFFFF'), Math.min(0.85, this._hpBarFlash));
    this._hpFillMat.color.copy(col);
  }

  takePaintballHit(dmg, attackerTeam, attacker, knockDir) {
    if (!this.isAlive || attackerTeam === this.team) return false;

    if (this.hasPowerup(PowerupType.IMMUNITY)) {
      this._shieldPulse = 1.0;
      audioEngine.playSfx('ui_click', -9.5, 0.20);
      if (this.splatManager) {
        this.splatManager.spawnConfettiBurst(
          new THREE.Vector3(this.position.x, this.position.y + 0.65, this.position.z),
          this.team,
          7,
          false
        );
      }
      return false;
    }

    if (this.spawnShieldTimer > 0) {
      this._shieldPulse = 1.0;
      audioEngine.playSfx('ui_click', -14.0, 0.15);
      return false;
    }

    this.hp = Math.max(0, this.hp - dmg);
    this._hitFlash = 1.0;
    this._hpBarFlash = 1.0;

    if (knockDir && knockDir.lengthSq() > 0.001) {
      this._knockbackVel.addScaledVector(knockDir, 4.2);
      if (this._knockbackVel.length() > 6.5) {
        this._knockbackVel.setLength(6.5);
      }
    }

    if (this.cameraRig) {
      if (this.isPlayer) this.cameraRig.addTrauma(0.24);
    }

    this._updateMaterialFx();

    if (this.hp <= 0) {
      this._onTaggedOut(attacker);
    } else {
      this._emitPlayerHud();
    }
    this.callbacks.onHitDealt?.(this, dmg, attacker, !this.isAlive);
    return true;
  }

  _onTaggedOut(attacker) {
    this.isAlive = false;
    this.hp = 0;
    this.respawnTimer = RESPAWN_TIME;
    this.group.visible = false;
    this._jumpTime = 0;
    this._jumpHeight = 0;
    this.inWater = false;
    this._waterRippleAccum = 0;
    this.position.y = 0;
    this.clearPowerup();
    this.wantsFire = false;
    this._moveVel.set(0, 0, 0);
    this._knockbackVel.set(0, 0, 0);
    this.velocity.set(0, 0, 0);

    if (this.carriedFlag) {
      this.carriedFlag.dropAt(this.position);
    }

    if (this.splatManager) {
      this.splatManager.spawnConfettiBurst(this.position, this.team, 26, false);
      this.splatManager.spawnFloorSplat(this.position, 1 - this.team, 1.75);
      this.splatManager.spawnPaintSplash(
        new THREE.Vector3(this.position.x, 0.6, this.position.z),
        1 - this.team,
        14
      );
    }

    audioEngine.playSfx('ko', -5.0, 0.08);
    if (this.cameraRig) {
      if (this.isPlayer) this.cameraRig.addTrauma(0.34);
      else if (!(attacker && attacker.isPlayer)) this.cameraRig.addTrauma(0.14);
    }

    if (this.callbacks.onTaggedOut) {
      this.callbacks.onTaggedOut(this, attacker);
    }
    this._emitPlayerHud();
  }
}
