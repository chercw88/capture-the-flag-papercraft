import * as THREE from 'three';
import {
  PAINTBALL_SPEED,
  PAINTBALL_UP_VEL,
  PAINTBALL_GRAVITY,
  PAINTBALL_MAX_LIFE,
  PAINTBALL_BALL_RADIUS,
  FIGHTER_HIT_RADIUS,
  FLOOR_IMPACT_Y,
  PAINTBALL_DAMAGE,
  getTeamPaintColor,
} from './constants.js';
import { audioEngine } from './audio.js';

// Arcing glossy wet paintball projectiles with swept segment hit detection
// against solid cover walls and alive enemy fighters (0.78m hit radius).

export class ProjectileManager {
  constructor(scene, physics, splatManager) {
    this.scene = scene;
    this.physics = physics;
    this.splatManager = splatManager;

    this.group = new THREE.Group();
    this.group.name = 'Projectiles';
    this.scene.add(this.group);

    this.projectiles = [];

    this._ballGeo = new THREE.SphereGeometry(PAINTBALL_BALL_RADIUS, 12, 8);
    this._trailGeo = new THREE.CylinderGeometry(0.11, 0.02, 0.72, 6);
    this._trailGeo.rotateX(Math.PI * 0.5);

    this._ballMats = [this._makeBallMat(0), this._makeBallMat(1)];
    this._trailMats = [this._makeTrailMat(0), this._makeTrailMat(1)];
  }

  _makeBallMat(team) {
    const col = new THREE.Color(getTeamPaintColor(team));
    return new THREE.MeshPhysicalMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.44,
      roughness: 0.09,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.48,
    });
  }

  _makeTrailMat(team) {
    const col = new THREE.Color(getTeamPaintColor(team));
    return new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
  }

  clearAll() {
    for (const p of this.projectiles) {
      this.group.remove(p.root);
    }
    this.projectiles.length = 0;
  }

  spawn(startPos, dir, team, shooter, visualStartPos = null, damage = PAINTBALL_DAMAGE) {
    let dx = dir.x;
    let dz = dir.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) {
      dx = 1;
      dz = 0;
    } else {
      dx /= len;
      dz /= len;
    }

    const root = new THREE.Group();
    const ball = new THREE.Mesh(this._ballGeo, this._ballMats[team === 0 ? 0 : 1]);
    ball.castShadow = true;
    root.add(ball);

    const trail = new THREE.Mesh(this._trailGeo, this._trailMats[team === 0 ? 0 : 1]);
    trail.position.set(0, 0, 0.36);
    root.add(trail);

    const visOffset = new THREE.Vector3();
    if (visualStartPos && startPos.distanceTo(visualStartPos) < 2.2) {
      visOffset.copy(visualStartPos).sub(startPos);
    }

    root.position.copy(startPos).add(visOffset);
    root.rotation.y = Math.atan2(-dx, -dz);
    this.group.add(root);

    this.projectiles.push({
      root,
      pos: startPos.clone(),
      vel: new THREE.Vector3(dx * PAINTBALL_SPEED, PAINTBALL_UP_VEL, dz * PAINTBALL_SPEED),
      visOffset,
      team,
      shooter,
      damage,
      age: 0,
      maxLife: PAINTBALL_MAX_LIFE,
    });
  }

  update(dt, fighters) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      if (p.age >= p.maxLife) {
        this._impact(p, p.pos, null);
        this.projectiles.splice(i, 1);
        continue;
      }

      p.vel.y -= PAINTBALL_GRAVITY * dt;
      const prevX = p.pos.x;
      const prevY = p.pos.y;
      const prevZ = p.pos.z;
      const nextX = prevX + p.vel.x * dt;
      const nextY = prevY + p.vel.y * dt;
      const nextZ = prevZ + p.vel.z * dt;

      // 1. Check solid cover walls first
      let segEndX = nextX;
      let segEndY = nextY;
      let segEndZ = nextZ;
      let hitWall = false;
      const wallHit = this.physics.raycastCover(prevX, prevY, prevZ, nextX, nextY, nextZ);
      if (wallHit) {
        segEndX = wallHit.x;
        segEndY = wallHit.y;
        segEndZ = wallHit.z;
        hitWall = true;
      }

      // 2. Swept-segment hit detection against alive enemy fighters
      let bestEnemy = null;
      let bestT = 2.0;
      let bestHitPos = null;

      const segDx = segEndX - prevX;
      const segDz = segEndZ - prevZ;
      const segLenSq = segDx * segDx + segDz * segDz;

      for (let fIdx = 0; fIdx < fighters.length; fIdx++) {
        const f = fighters[fIdx];
        if (f === p.shooter || !f.isAlive || f.team === p.team) continue;

        const fp = f.position;
        let t = 0;
        if (segLenSq > 1e-6) {
          t = ((fp.x - prevX) * segDx + (fp.z - prevZ) * segDz) / segLenSq;
          t = Math.max(0, Math.min(1, t));
        }

        const hx = prevX + (segEndX - prevX) * t;
        const hy = prevY + (segEndY - prevY) * t;
        const hz = prevZ + (segEndZ - prevZ) * t;

        if (hy < fp.y - 0.12 || hy > fp.y + 1.65) continue;

        const horizD = Math.hypot(hx - fp.x, hz - fp.z);
        if (horizD <= FIGHTER_HIT_RADIUS && t < bestT) {
          const torsoY = Math.max(fp.y + 0.35, Math.min(fp.y + 1.30, hy));
          let blocked = false;
          if ((hx - fp.x) * (hx - fp.x) + (hz - fp.z) * (hz - fp.z) > 0.0004) {
            blocked = this.physics.raycastCover(hx, hy, hz, fp.x, torsoY, fp.z) !== null;
          }
          if (!blocked) {
            bestT = t;
            bestEnemy = f;
            bestHitPos = new THREE.Vector3(hx, hy, hz);
          }
        }
      }

      if (bestEnemy) {
        const knockDir = new THREE.Vector3(p.vel.x, 0, p.vel.z);
        if (knockDir.lengthSq() > 0.001) knockDir.normalize();
        const dealt = bestEnemy.takePaintballHit(p.damage, p.team, p.shooter, knockDir);
        this._impact(p, bestHitPos, dealt ? bestEnemy : null);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (hitWall) {
        this._impact(p, new THREE.Vector3(segEndX, segEndY, segEndZ), null, true);
        this.projectiles.splice(i, 1);
        continue;
      }

      p.pos.set(nextX, nextY, nextZ);
      if (p.pos.y <= FLOOR_IMPACT_Y) {
        this._impact(p, new THREE.Vector3(p.pos.x, FLOOR_IMPACT_Y, p.pos.z), null, false);
        this.projectiles.splice(i, 1);
        continue;
      }

      // Smoothly converge visual muzzle offset to physics centerline
      const lerpAlpha = 1 - Math.exp(-28.0 * dt);
      p.visOffset.lerp(ZERO_VEC, lerpAlpha);
      p.root.position.copy(p.pos).add(p.visOffset);
      p.root.rotation.y = Math.atan2(-p.vel.x, -p.vel.z);
    }
  }

  _impact(p, pos, hitFighter, isWall = false) {
    this.group.remove(p.root);
    if (this.splatManager) {
      if (isWall) {
        this.splatManager.spawnWallSplatBurst?.(pos, p.team, p.vel);
        this.splatManager.spawnFloorSplat(pos, p.team, 0.72);
      } else {
        const splatRadius = hitFighter ? 1.15 : 0.92;
        this.splatManager.spawnFloorSplat(pos, p.team, splatRadius);
        this.splatManager.spawnPaintSplash(pos, p.team, hitFighter ? 8 : 5);
      }
    }
    audioEngine.playSfx('splat', hitFighter ? -6.0 : -11.0, 0.14);
  }
}

const ZERO_VEC = new THREE.Vector3(0, 0, 0);
