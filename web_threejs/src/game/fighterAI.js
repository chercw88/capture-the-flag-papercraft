import {
  ALLY_AI_PROFILE,
  FlagState,
  PAINTBALL_SPEED,
  Role,
  Team,
  getDifficultyProfile,
} from './constants.js';

// Smart Tactical 3v3 CTF AI Brain with clearly differentiated CHILL / STANDARD / PRO
// enemy profiles and steady helpful allied bots (A* water-aware navigation, LOS reaction delay,
// superpower opportunism, flag carry/escort/intercept, predictive combat).

export class FighterAI {
  constructor(fighter, matchCtrl) {
    this.fighter = fighter;
    this.matchCtrl = matchCtrl;

    this._path = [];
    this._pathIdx = 0;
    this._repathTimer = 0.05 + Math.random() * 0.25;
    this._strafeDir = Math.random() < 0.5 ? 1 : -1;
    this._strafeTimer = 0.9 + Math.random() * 1.0;
    this._preferredFlankZ = fighter.role === Role.STRIKER ? -9.6 : 9.6;
    this._fireBurstTimer = 0.85 + Math.random() * 0.45;
    this._isBurstFiring = true;
    this._aimJitterTimer = 0;
    this._aimJitterOffset = 0;
    this._losLockTimer = 0;
    this._lastTarget = null;
    this._smoothMoveX = 0;
    this._smoothMoveZ = 0;
  }

  syncProfile() {
    const f = this.fighter;
    const mc = this.matchCtrl;
    if (!f || !mc) return ALLY_AI_PROFILE;
    const prof = f.team === Team.RED ? ALLY_AI_PROFILE : getDifficultyProfile(mc.difficulty);
    if (!f.isPlayer) {
      f.aiSpeedMult = prof.moveSpeedMult;
      f.aiFireCdMult = prof.fireCooldownMult;
      f.aiDamageMult = prof.damageMult;
    }
    return prof;
  }

  reset() {
    const prof = this.syncProfile();
    this._path = [];
    this._pathIdx = 0;
    this._repathTimer = 0;
    this._losLockTimer = 0;
    this._lastTarget = null;
    this._isBurstFiring = true;
    this._fireBurstTimer = prof.burstOnMin + Math.random() * Math.max(0.05, prof.burstOnMax - prof.burstOnMin);
    this._aimJitterTimer = 0;
    this._aimJitterOffset = 0;
    this._smoothMoveX = 0;
    this._smoothMoveZ = 0;
  }

  tick(dt) {
    const f = this.fighter;
    const mc = this.matchCtrl;
    if (!f || !mc) return;

    const prof = this.syncProfile();

    this._repathTimer -= dt;
    this._strafeTimer -= dt;
    this._fireBurstTimer -= dt;
    this._aimJitterTimer -= dt;

    if (this._strafeTimer <= 0) {
      this._strafeTimer = 0.9 + Math.random() * 1.0;
      this._strafeDir = -this._strafeDir;
    }

    if (this._fireBurstTimer <= 0) {
      this._isBurstFiring = !this._isBurstFiring;
      if (this._isBurstFiring) {
        this._fireBurstTimer =
          prof.burstOnMin + Math.random() * Math.max(0.05, prof.burstOnMax - prof.burstOnMin);
      } else {
        this._fireBurstTimer =
          prof.burstOffMin + Math.random() * Math.max(0.05, prof.burstOffMax - prof.burstOffMin);
      }
    }

    const ownFlag = mc.getFlag(f.team);
    const enemyFlag = mc.getFlag(1 - f.team);
    const homeBase = mc.getBasePos(f.team);
    const enemyBase = mc.getBasePos(1 - f.team);

    const goalPos = this._chooseObjective(ownFlag, enemyFlag, homeBase, enemyBase, prof);

    if (this._repathTimer <= 0) {
      this._repathTimer = prof.repathInterval * (0.85 + Math.random() * 0.30);
      if (mc.arenaGrid) {
        this._path = mc.arenaGrid.findPath(f.position, goalPos);
        this._pathIdx = 0;
      }
    }

    let moveX = 0;
    let moveZ = 0;
    if (this._path.length > 0) {
      while (
        this._pathIdx < this._path.length - 1 &&
        Math.hypot(f.position.x - this._path[this._pathIdx].x, f.position.z - this._path[this._pathIdx].z) < 1.35
      ) {
        this._pathIdx++;
      }
      const wp = this._path[this._pathIdx];
      const dx = wp.x - f.position.x;
      const dz = wp.z - f.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        moveX = dx / d;
        moveZ = dz / d;
      }
    }

    // Teammate separation
    const allies = mc.getTeamFighters(f.team);
    for (let i = 0; i < allies.length; i++) {
      const ally = allies[i];
      if (ally === f || !ally.isAlive) continue;
      const dx = f.position.x - ally.position.x;
      const dz = f.position.z - ally.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.01 && d < 2.2) {
        const w = ((2.2 - d) / 2.2) * 0.85;
        moveX += (dx / d) * w;
        moveZ += (dz / d) * w;
      }
    }

    // Combat target selection, LOS reaction delay & predictive aiming
    const target = this._pickCombatTarget(ownFlag, enemyFlag, prof);
    let engaged = false;
    if (target) {
      if (target !== this._lastTarget) {
        this._lastTarget = target;
        this._losLockTimer = 0;
      }
      const tx = target.position.x - f.position.x;
      const tz = target.position.z - f.position.z;
      const dist = Math.hypot(tx, tz);
      const hasLos = this._hasLineOfSight(f.position, target.position);

      if (dist <= prof.engageRange && hasLos) {
        engaged = true;
        this._losLockTimer += dt;

        if (this._aimJitterTimer <= 0) {
          this._aimJitterTimer = 0.24 + Math.random() * 0.14;
          this._aimJitterOffset = (Math.random() * 2 - 1) * prof.aimSpreadRad;
        }

        const travelT = dist / PAINTBALL_SPEED;
        const predX = target.position.x + target.velocity.x * travelT * prof.leadMult;
        const predZ = target.position.z + target.velocity.z * travelT * prof.leadMult;
        const ax = predX - f.position.x;
        const az = predZ - f.position.z;
        if (ax * ax + az * az > 0.01) {
          const baseAng = Math.atan2(az, ax) + this._aimJitterOffset;
          f.aimDir.set(Math.cos(baseAng), 0, Math.sin(baseAng));
        }

        f.wantsFire = this._losLockTimer >= prof.reactionDelay && dist <= prof.engageRange && this._isBurstFiring;

        // Tactical combat strafing scaled by profile strafeWeight
        if (!f.carriedFlag && dist < 9.5 && dist > 0.01 && prof.strafeWeight > 0.01) {
          const px = (-tz / dist) * this._strafeDir;
          const pz = (tx / dist) * this._strafeDir;
          const sw = prof.strafeWeight;
          const bx = moveX * (1.0 - sw * 0.45) + px * sw;
          const bz = moveZ * (1.0 - sw * 0.45) + pz * sw;
          const bl = Math.hypot(bx, bz);
          if (bl > 0.01) {
            moveX = bx / bl;
            moveZ = bz / bl;
          }
        }

        // Dash cadence scaled by profile dashRate
        if ((f.carriedFlag && dist < 6.5) || (f.hp <= 40.0 && dist < 8.0)) {
          if (Math.random() < dt * 0.94 * prof.dashRate) {
            f.wantsDash = true;
          }
        }
      } else {
        this._losLockTimer = 0;
        f.wantsFire = false;
      }
    } else {
      this._losLockTimer = 0;
      this._lastTarget = null;
      f.wantsFire = false;
    }

    const ml = Math.hypot(moveX, moveZ);
    if (ml > 0.01) {
      moveX /= ml;
      moveZ /= ml;
    }
    const smAlpha = 1 - Math.exp(-10.0 * dt);
    this._smoothMoveX += (moveX - this._smoothMoveX) * smAlpha;
    this._smoothMoveZ += (moveZ - this._smoothMoveZ) * smAlpha;

    const sml = Math.hypot(this._smoothMoveX, this._smoothMoveZ);
    if (!engaged && sml > 0.22) {
      f.aimDir.set(this._smoothMoveX / sml, 0, this._smoothMoveZ / sml);
    }

    if (sml > 1.0) {
      f.moveInput.x = this._smoothMoveX / sml;
      f.moveInput.y = this._smoothMoveZ / sml;
    } else {
      f.moveInput.x = this._smoothMoveX;
      f.moveInput.y = this._smoothMoveZ;
    }
  }

  _isAssignedPlayerEscort(enemyFlag) {
    const f = this.fighter;
    const mc = this.matchCtrl;
    if (!enemyFlag || enemyFlag.state !== FlagState.CARRIED) return false;
    const carrier = enemyFlag.carrier;
    if (!carrier || !carrier.isPlayer || !carrier.isAlive || carrier === f || carrier.team !== f.team) {
      return false;
    }

    const allies = mc.getTeamFighters(f.team);
    let bestAlly = null;
    let bestRank = Infinity;
    for (let i = 0; i < allies.length; i++) {
      const ally = allies[i];
      if (!ally.isAlive || ally.isPlayer || ally === carrier) continue;
      const dist = Math.hypot(ally.position.x - carrier.position.x, ally.position.z - carrier.position.z);
      const roleBias = ally.role === Role.SUPPORT ? -5.0 : 0.0;
      const rank = dist + roleBias;
      if (rank < bestRank) {
        bestRank = rank;
        bestAlly = ally;
      }
    }
    return bestAlly === f;
  }

  _chooseObjective(ownFlag, enemyFlag, homeBase, enemyBase, prof) {
    const f = this.fighter;
    const mc = this.matchCtrl;

    // Priority 1: Carrying enemy flag
    if (f.carriedFlag) {
      if (ownFlag.state === FlagState.AT_BASE) return homeBase;
      if (ownFlag.state === FlagState.DROPPED) return ownFlag.position;
      const side = f.team === Team.RED ? -1 : 1;
      return { x: homeBase.x - side * 2.5, y: 0, z: homeBase.z + this._strafeDir * 4.2 };
    }

    // Priority 2: Recover dropped own flag
    if (ownFlag.state === FlagState.DROPPED) {
      const dOwn = Math.hypot(f.position.x - ownFlag.position.x, f.position.z - ownFlag.position.z);
      if (f.role !== Role.STRIKER || dOwn < 12.0) {
        return ownFlag.position;
      }
    }

    // Priority 2.5: Opportunistic nearby superpower within profile powerupSeekRange
    if (f.activePowerup === -1 && mc.powerupManager && prof.powerupSeekRange > 0) {
      const nearPu = mc.powerupManager.getNearestPickup(f.position, prof.powerupSeekRange);
      if (nearPu) return nearPu.position;
    }

    // Priority 3a: Dedicated 1-bot Escort / Pursuer Intercept when the human player carries the enemy flag!
    if (this._isAssignedPlayerEscort(enemyFlag)) {
      const carrier = enemyFlag.carrier;
      const foes = mc.getTeamFighters(1 - f.team);
      let nearestPursuer = null;
      let bestPursuerD = 9.5;
      for (let i = 0; i < foes.length; i++) {
        const foe = foes[i];
        if (!foe.isAlive) continue;
        const dCarrier = Math.hypot(foe.position.x - carrier.position.x, foe.position.z - carrier.position.z);
        if (dCarrier < bestPursuerD) {
          bestPursuerD = dCarrier;
          nearestPursuer = foe;
        }
      }
      if (nearestPursuer && bestPursuerD > 0.25) {
        const ix = nearestPursuer.position.x - carrier.position.x;
        const iz = nearestPursuer.position.z - carrier.position.z;
        const il = Math.hypot(ix, iz) || 1;
        const screenDist = Math.min(3.4, bestPursuerD * 0.55);
        return {
          x: carrier.position.x + (ix / il) * screenDist,
          y: 0,
          z: carrier.position.z + (iz / il) * screenDist,
        };
      }
      const dirToEnemy = f.team === Team.RED ? 1 : -1;
      return {
        x: carrier.position.x - dirToEnemy * 1.8,
        y: 0,
        z: carrier.position.z + this._strafeDir * 2.5,
      };
    }

    // Priority 3b: Intercept enemy carrying our flag
    if (ownFlag.state === FlagState.CARRIED && ownFlag.carrier && ownFlag.carrier.isAlive) {
      if (f.role === Role.DEFENDER || f.role === Role.SUPPORT) {
        return ownFlag.carrier.position;
      }
    }

    // Priority 4: Escort friendly AI carrier
    if (enemyFlag.state === FlagState.CARRIED && enemyFlag.carrier && enemyFlag.carrier !== f && f.role === Role.SUPPORT) {
      return {
        x: enemyFlag.carrier.position.x,
        y: 0,
        z: enemyFlag.carrier.position.z + this._strafeDir * 2.6,
      };
    }

    // Priority 5: Role positioning
    const dirToEnemy = f.team === Team.RED ? 1 : -1;
    const nowSec = performance.now() * 0.001;
    if (f.role === Role.STRIKER) {
      if (enemyFlag.state !== FlagState.CARRIED) {
        const distX = Math.abs(f.position.x - enemyFlag.position.x);
        if (distX > 13.0 && Math.abs(f.position.z) < 6.5) {
          return { x: f.position.x + dirToEnemy * 6.0, y: 0, z: this._preferredFlankZ };
        }
        return enemyFlag.position;
      }
      return { x: dirToEnemy * 4.0, y: 0, z: this._preferredFlankZ * 0.6 };
    }

    if (f.role === Role.SUPPORT) {
      if (enemyFlag.state === FlagState.DROPPED) return enemyFlag.position;
      const t = nowSec * 0.7;
      if (Math.sin(t) > 0.35 && enemyFlag.state === FlagState.AT_BASE) return enemyFlag.position;
      return { x: dirToEnemy * 2.5, y: 0, z: Math.sin(t * 1.4) * 7.8 };
    }

    if (f.role === Role.DEFENDER) {
      let nearestIntruder = null;
      let bestD = 12.0;
      const foes = mc.getTeamFighters(1 - f.team);
      for (let i = 0; i < foes.length; i++) {
        const foe = foes[i];
        if (!foe.isAlive) continue;
        const df = Math.hypot(foe.position.x - homeBase.x, foe.position.z - homeBase.z);
        if (df < bestD) {
          bestD = df;
          nearestIntruder = foe;
        }
      }
      if (nearestIntruder) return nearestIntruder.position;
      const patrolZ = Math.sin(nowSec * 1.1) * 5.2;
      return { x: homeBase.x + dirToEnemy * 4.4, y: 0, z: homeBase.z + patrolZ };
    }

    return enemyBase;
  }

  _pickCombatTarget(ownFlag, enemyFlag, prof) {
    const f = this.fighter;
    const foes = this.matchCtrl.getTeamFighters(1 - f.team);
    const escortingPlayer = this._isAssignedPlayerEscort(enemyFlag);
    const playerCarrier = escortingPlayer ? enemyFlag.carrier : null;
    const maxSearchDist = Math.max(15.5, (prof?.engageRange || 12.8) + 2.0);
    let best = null;
    let bestScore = -1e9;

    for (let i = 0; i < foes.length; i++) {
      const foe = foes[i];
      if (!foe.isAlive || foe.spawnShieldTimer > 0) continue;
      const d = Math.hypot(f.position.x - foe.position.x, f.position.z - foe.position.z);
      if (d > maxSearchDist) continue;
      let score = 20.0 - d;
      if (ownFlag.carrier === foe) score += 14.0;
      if (playerCarrier) {
        const dCarrier = Math.hypot(foe.position.x - playerCarrier.position.x, foe.position.z - playerCarrier.position.z);
        if (dCarrier < 9.5) score += 16.0 - dCarrier * 0.5;
      }
      score += (100.0 - foe.hp) * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = foe;
      }
    }
    return best;
  }

  _hasLineOfSight(fromPos, toPos) {
    const dx = toPos.x - fromPos.x;
    const dz = toPos.z - fromPos.z;
    if (dx * dx + dz * dz < 0.001) return true;
    return this.matchCtrl.physics.raycastCover(fromPos.x, 0.84, fromPos.z, toPos.x, 0.84, toPos.z) === null;
  }
}
