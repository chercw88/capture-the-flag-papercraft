import * as THREE from 'three';
import {
  ARENA_HALF_W,
  ARENA_HALF_D,
  PALETTE,
  getTeamColor,
  getTeamSecondary,
  getTeamPaintColor,
} from './constants.js';

// Pooled glossy wet acrylic paintball floor splatters (MeshPhysicalMaterial clearcoat: 1.0),
// wet paint splash droplets, paper dash scraps, and festive origami confetti bursts!

const MAX_SPLATS = 160;

export class SplatManager {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.group = new THREE.Group();
    this.group.name = 'SplatManager';
    this.scene.add(this.group);

    this._splats = []; // { mesh, mat, targetScale, age }
    this._splatCursor = 0;
    this._yLayer = 0;
    this._particles = [];
    this._rings = [];

    this._splatGeo = new THREE.PlaneGeometry(1, 1);
    this._splatGeo.rotateX(-Math.PI * 0.5);

    this._dropletGeo = new THREE.SphereGeometry(0.085, 8, 6);
    this._confettiGeo = new THREE.BoxGeometry(0.20, 0.025, 0.14);
    this._ringGeo = new THREE.RingGeometry(0.52, 0.84, 28);
    this._ringGeo.rotateX(-Math.PI * 0.5);
    this._muzzleRingGeo = new THREE.RingGeometry(0.16, 0.32, 18);
    this._sparkleGeo = new THREE.OctahedronGeometry(0.11, 0);

    this._splatTextures = [
      assets.getTexture('paint_splat_0.png'),
      assets.getTexture('paint_splat_1.png'),
      assets.getTexture('paint_splat_2.png'),
    ].filter(Boolean);

    this._dropletMats = [
      this._makeDropletMat(0),
      this._makeDropletMat(1),
    ];

    this._waterDropletMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#80E5FA'),
      emissive: new THREE.Color('#2FA4CC'),
      emissiveIntensity: 0.22,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.88,
      envMapIntensity: 1.5,
    });
  }

  _makeDropletMat(team) {
    const col = new THREE.Color(getTeamPaintColor(team));
    return new THREE.MeshPhysicalMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.24,
      roughness: 0.10,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.48,
    });
  }

  clearAllSplats() {
    for (const s of this._splats) {
      this.group.remove(s.mesh);
      s.mat.dispose();
    }
    this._splats.length = 0;
    this._splatCursor = 0;
    this._yLayer = 0;
  }

  spawnFloorSplat(worldPos, team, radius = 1.05) {
    if (this._splatTextures.length === 0) return;

    this._yLayer = (this._yLayer + 0.00045) % 0.032;
    const px = Math.max(-ARENA_HALF_W + 0.6, Math.min(ARENA_HALF_W - 0.6, worldPos.x));
    const pz = Math.max(-ARENA_HALF_D + 0.6, Math.min(ARENA_HALF_D - 0.6, worldPos.z));
    const py = 0.022 + this._yLayer;

    let entry;
    if (this._splats.length < MAX_SPLATS) {
      const mat = new THREE.MeshPhysicalMaterial({
        map: this._splatTextures[0],
        transparent: true,
        opacity: 0.94,
        roughness: 0.10,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        reflectivity: 0.96,
        envMapIntensity: 1.48,
        depthWrite: false,
        alphaTest: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const mesh = new THREE.Mesh(this._splatGeo, mat);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      entry = { mesh, mat, targetScale: 1, popAge: 0 };
      this._splats.push(entry);
    } else {
      entry = this._splats[this._splatCursor];
      this._splatCursor = (this._splatCursor + 1) % MAX_SPLATS;
    }

    const tex = this._splatTextures[Math.floor(Math.random() * this._splatTextures.length)];
    const col = new THREE.Color(getTeamPaintColor(team));
    // Subtle painterly value shift per splatter
    const hsl = {};
    col.getHSL(hsl);
    col.setHSL(hsl.h + (Math.random() - 0.5) * 0.025, Math.min(1, hsl.s * 1.04), Math.max(0.32, Math.min(0.68, hsl.l + (Math.random() - 0.5) * 0.08)));

    entry.mat.map = tex;
    entry.mat.color.copy(col);
    entry.mat.opacity = 0.88 + Math.random() * 0.10;
    entry.mat.needsUpdate = true;

    const finalScale = radius * (0.85 + Math.random() * 0.42);
    entry.targetScale = finalScale;
    entry.popAge = 0;
    entry.mesh.position.set(px, py, pz);
    entry.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    entry.mesh.scale.set(finalScale * 0.25, 1, finalScale * 0.25);
  }

  spawnPaintSplash(worldPos, team, count = 8) {
    const mat = this._dropletMats[team === 0 ? 0 : 1];
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this._dropletGeo, mat);
      mesh.position.set(
        worldPos.x + (Math.random() - 0.5) * 0.3,
        worldPos.y + 0.06 + Math.random() * 0.2,
        worldPos.z + (Math.random() - 0.5) * 0.3
      );
      this.group.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 4.0;
      this._particles.push({
        mesh,
        ownMat: false,
        vx: Math.cos(ang) * spd,
        vy: 2.6 + Math.random() * 2.9,
        vz: Math.sin(ang) * spd,
        sx: (Math.random() - 0.5) * 14,
        sy: (Math.random() - 0.5) * 14,
        sz: (Math.random() - 0.5) * 14,
        grav: 16.0,
        drag: 0.4,
        age: 0,
        life: 0.32 + Math.random() * 0.24,
        scale: 0.7 + Math.random() * 0.75,
      });
    }
  }

  spawnConfettiBurst(worldPos, team, count = 24, celebratory = false) {
    const palette = [
      getTeamColor(team),
      getTeamSecondary(team),
      PALETTE.GOLD,
      PALETTE.PAPER_WHITE,
      PALETTE.FOLIAGE_LIGHT,
    ];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: palette[i % palette.length],
        roughness: 0.82,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this._confettiGeo, mat);
      mesh.position.set(
        worldPos.x + (Math.random() - 0.5) * 0.6,
        worldPos.y + 0.4 + Math.random() * 0.8,
        worldPos.z + (Math.random() - 0.5) * 0.6
      );
      this.group.add(mesh);

      const ang = Math.random() * Math.PI * 2;
      const spd = celebratory ? 3.2 + Math.random() * 5.6 : 2.0 + Math.random() * 3.4;
      const up = celebratory ? 7.0 + Math.random() * 5.5 : 4.2 + Math.random() * 3.6;
      this._particles.push({
        mesh,
        ownMat: true,
        vx: Math.cos(ang) * spd,
        vy: up,
        vz: Math.sin(ang) * spd,
        sx: (Math.random() - 0.5) * 24,
        sy: (Math.random() - 0.5) * 20,
        sz: (Math.random() - 0.5) * 24,
        grav: 7.8,
        drag: 2.4,
        age: 0,
        life: celebratory ? 1.1 + Math.random() * 0.8 : 0.65 + Math.random() * 0.5,
        scale: celebratory ? 0.9 + Math.random() * 0.75 : 0.75 + Math.random() * 0.5,
      });
    }
  }

  spawnDashScrap(worldPos, team) {
    const col = Math.random() < 0.5 ? PALETTE.PAPER_WHITE : getTeamSecondary(team);
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this._confettiGeo, mat);
    mesh.position.set(
      worldPos.x + (Math.random() - 0.5) * 0.5,
      worldPos.y + 0.25 + Math.random() * 0.45,
      worldPos.z + (Math.random() - 0.5) * 0.5
    );
    this.group.add(mesh);
    this._particles.push({
      mesh,
      ownMat: true,
      vx: (Math.random() - 0.5) * 2.8,
      vy: 1.2 + Math.random() * 1.6,
      vz: (Math.random() - 0.5) * 2.8,
      sx: (Math.random() - 0.5) * 18,
      sy: (Math.random() - 0.5) * 18,
      sz: (Math.random() - 0.5) * 18,
      grav: 4.0,
      drag: 3.0,
      age: 0,
      life: 0.42,
      scale: 1.1,
    });
  }

  spawnMuzzlePop(pos, dir, team = 0) {
    if (!pos) return;
    const px = pos.x ?? 0;
    const py = pos.y ?? 0.85;
    const pz = pos.z ?? 0;
    let dx = dir ? (dir.x ?? 1) : 1;
    let dz = dir ? (dir.z ?? 0) : 0;
    const len = Math.hypot(dx, dz);
    if (len > 1e-4) {
      dx /= len;
      dz /= len;
    } else {
      dx = 1;
      dz = 0;
    }

    const paintCol = new THREE.Color(getTeamPaintColor(team));
    const ringMat = new THREE.MeshBasicMaterial({
      color: paintCol,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(this._muzzleRingGeo, ringMat);
    ringMesh.position.set(px + dx * 0.08, py, pz + dz * 0.08);
    ringMesh.rotation.y = Math.atan2(dx, dz);
    ringMesh.scale.setScalar(0.5);
    ringMesh.renderOrder = 4;
    this.group.add(ringMesh);
    this._rings.push({
      mesh: ringMesh,
      mat: ringMat,
      age: 0,
      life: 0.16,
      startScale: 0.48,
      endScale: 1.75,
      startOpacity: 0.92,
    });

    const baseAng = Math.atan2(dz, dx);
    const dropMat = this._dropletMats[team === 0 ? 0 : 1];
    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(this._dropletGeo, dropMat);
      mesh.position.set(px, py, pz);
      this.group.add(mesh);
      const ang = baseAng + (i - 1) * 0.34 + (Math.random() - 0.5) * 0.18;
      const spd = 4.2 + Math.random() * 2.8;
      this._particles.push({
        mesh,
        ownMat: false,
        vx: Math.cos(ang) * spd,
        vy: 0.9 + Math.random() * 1.4,
        vz: Math.sin(ang) * spd,
        sx: (Math.random() - 0.5) * 12,
        sy: (Math.random() - 0.5) * 12,
        sz: (Math.random() - 0.5) * 12,
        grav: 13.5,
        drag: 1.2,
        age: 0,
        life: 0.18 + Math.random() * 0.08,
        scale: 0.46 + Math.random() * 0.24,
      });
    }
  }

  spawnWallSplatBurst(pos, team = 0, dir = null) {
    if (!pos) return;
    const px = pos.x ?? 0;
    const py = Math.max(0.18, pos.y ?? 0.75);
    const pz = pos.z ?? 0;

    // Back-splash direction away from incoming projectile velocity if supplied
    let backAng = Math.random() * Math.PI * 2;
    let hasDir = false;
    if (dir) {
      const vx = dir.x ?? 0;
      const vz = dir.z ?? 0;
      if (Math.hypot(vx, vz) > 1e-4) {
        backAng = Math.atan2(-vz, -vx);
        hasDir = true;
      }
    }

    const paintCol = new THREE.Color(getTeamPaintColor(team));
    const ringMat = new THREE.MeshBasicMaterial({
      color: paintCol,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(this._muzzleRingGeo, ringMat);
    ringMesh.position.set(px, py, pz);
    ringMesh.rotation.y = hasDir ? Math.atan2(-dir.x, -dir.z) : 0;
    ringMesh.scale.setScalar(0.5);
    ringMesh.renderOrder = 4;
    this.group.add(ringMesh);
    this._rings.push({
      mesh: ringMesh,
      mat: ringMat,
      age: 0,
      life: 0.22,
      startScale: 0.45,
      endScale: 2.25,
      startOpacity: 0.85,
    });

    const dropMat = this._dropletMats[team === 0 ? 0 : 1];
    const count = 8;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this._dropletGeo, dropMat);
      mesh.position.set(
        px + (Math.random() - 0.5) * 0.16,
        py + (Math.random() - 0.5) * 0.16,
        pz + (Math.random() - 0.5) * 0.16
      );
      this.group.add(mesh);

      const spread = hasDir ? (Math.random() - 0.5) * 2.1 : Math.random() * Math.PI * 2;
      const ang = hasDir ? backAng + spread : spread;
      const spd = 2.4 + Math.random() * 3.8;
      this._particles.push({
        mesh,
        ownMat: false,
        vx: Math.cos(ang) * spd,
        vy: 2.2 + Math.random() * 3.2,
        vz: Math.sin(ang) * spd,
        sx: (Math.random() - 0.5) * 16,
        sy: (Math.random() - 0.5) * 16,
        sz: (Math.random() - 0.5) * 16,
        grav: 15.5,
        drag: 0.8,
        age: 0,
        life: 0.26 + Math.random() * 0.22,
        scale: 0.65 + Math.random() * 0.55,
      });
    }
  }

  spawnPowerupShockwave(pos, colorHex = PALETTE.GOLD) {
    if (!pos) return;
    const px = pos.x ?? 0;
    const pz = pos.z ?? 0;
    const accent = new THREE.Color(colorHex || PALETTE.GOLD);

    // Outer colored cardstock shockwave ring
    const outerMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerMesh = new THREE.Mesh(this._ringGeo, outerMat);
    outerMesh.position.set(px, 0.08, pz);
    outerMesh.scale.setScalar(0.55);
    outerMesh.renderOrder = 4;
    this.group.add(outerMesh);
    this._rings.push({
      mesh: outerMesh,
      mat: outerMat,
      age: 0,
      life: 0.44,
      startScale: 0.55,
      endScale: 3.45,
      startOpacity: 0.94,
    });

    // Crisp inner cream-white paper rim shockwave
    const innerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.PAPER_WHITE),
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerMesh = new THREE.Mesh(this._ringGeo, innerMat);
    innerMesh.position.set(px, 0.10, pz);
    innerMesh.scale.setScalar(0.35);
    innerMesh.renderOrder = 4;
    this.group.add(innerMesh);
    this._rings.push({
      mesh: innerMesh,
      mat: innerMat,
      age: 0,
      life: 0.32,
      startScale: 0.35,
      endScale: 2.35,
      startOpacity: 0.88,
    });

    // Origami diamond sparkle burst
    const sparkleColors = [accent, new THREE.Color(PALETTE.GOLD), new THREE.Color(PALETTE.PAPER_WHITE)];
    for (let i = 0; i < 10; i++) {
      const col = sparkleColors[i % sparkleColors.length];
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.72,
        roughness: 0.35,
        flatShading: true,
      });
      const mesh = new THREE.Mesh(this._sparkleGeo, mat);
      const ang = (i / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      mesh.position.set(px + Math.cos(ang) * 0.35, 0.55 + Math.random() * 0.45, pz + Math.sin(ang) * 0.35);
      this.group.add(mesh);

      const spd = 2.6 + Math.random() * 2.8;
      this._particles.push({
        mesh,
        ownMat: true,
        vx: Math.cos(ang) * spd,
        vy: 3.8 + Math.random() * 2.8,
        vz: Math.sin(ang) * spd,
        sx: (Math.random() - 0.5) * 18,
        sy: (Math.random() - 0.5) * 18,
        sz: (Math.random() - 0.5) * 18,
        grav: 9.2,
        drag: 1.8,
        age: 0,
        life: 0.46 + Math.random() * 0.22,
        scale: 0.85 + Math.random() * 0.45,
      });
    }
  }

  spawnWaterRipple(worldPos) {
    if (!worldPos) return;
    const px = worldPos.x ?? 0;
    const pz = worldPos.z ?? 0;

    // Outer crisp foam-white aqua ripple ring on the river surface
    const outerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E8FBFF'),
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const outerMesh = new THREE.Mesh(this._ringGeo, outerMat);
    outerMesh.position.set(px, 0.055, pz);
    outerMesh.scale.setScalar(0.32);
    outerMesh.renderOrder = 3;
    this.group.add(outerMesh);
    this._rings.push({
      mesh: outerMesh,
      mat: outerMat,
      age: 0,
      life: 0.48,
      startScale: 0.32,
      endScale: 1.62,
      startOpacity: 0.86,
    });

    // Subtle secondary turquoise inner ripple ring
    const innerMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#6ADAF5'),
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerMesh = new THREE.Mesh(this._ringGeo, innerMat);
    innerMesh.position.set(px, 0.058, pz);
    innerMesh.scale.setScalar(0.18);
    innerMesh.renderOrder = 3;
    this.group.add(innerMesh);
    this._rings.push({
      mesh: innerMesh,
      mat: innerMat,
      age: 0,
      life: 0.34,
      startScale: 0.18,
      endScale: 1.04,
      startOpacity: 0.72,
    });

    // 2 tiny glossy aqua splash droplets
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(this._dropletGeo, this._waterDropletMat);
      const ang = Math.random() * Math.PI * 2;
      mesh.position.set(
        px + Math.cos(ang) * 0.22,
        0.09 + Math.random() * 0.06,
        pz + Math.sin(ang) * 0.22
      );
      this.group.add(mesh);
      const spd = 1.2 + Math.random() * 1.4;
      this._particles.push({
        mesh,
        ownMat: false,
        vx: Math.cos(ang) * spd,
        vy: 1.85 + Math.random() * 1.1,
        vz: Math.sin(ang) * spd,
        sx: (Math.random() - 0.5) * 10,
        sy: (Math.random() - 0.5) * 10,
        sz: (Math.random() - 0.5) * 10,
        grav: 13.5,
        drag: 0.6,
        age: 0,
        life: 0.26 + Math.random() * 0.10,
        scale: 0.44 + Math.random() * 0.18,
      });
    }
  }

  update(dt) {
    // Pop-in animation on newly spawned splatters
    for (let i = 0; i < this._splats.length; i++) {
      const s = this._splats[i];
      if (s.popAge < 0.16) {
        s.popAge = Math.min(0.16, s.popAge + dt);
        const t = s.popAge / 0.16;
        // Back ease-out overshoot
        const back = 1 + 1.45 * Math.pow(t - 1, 3) + 0.45 * Math.pow(t - 1, 2);
        const sc = s.targetScale * Math.max(0.2, 0.25 + 0.75 * back);
        s.mesh.scale.set(sc, 1, sc);
      }
    }

    // Update expanding shockwave & muzzle pop rings
    for (let i = this._rings.length - 1; i >= 0; i--) {
      const r = this._rings[i];
      r.age += dt;
      if (r.age >= r.life) {
        this.group.remove(r.mesh);
        r.mat.dispose();
        this._rings.splice(i, 1);
        continue;
      }
      const t = Math.max(0, Math.min(1, r.age / r.life));
      const easeOut = 1 - Math.pow(1 - t, 2);
      const sc = r.startScale + (r.endScale - r.startScale) * easeOut;
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = r.startOpacity * (1 - t);
    }

    // Update splash droplets & confetti
    for (let i = this._particles.length - 1; i >= 0; i--) {
      const p = this._particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.group.remove(p.mesh);
        if (p.ownMat) p.mesh.material.dispose();
        this._particles.splice(i, 1);
        continue;
      }
      p.vy -= p.grav * dt;
      if (p.drag > 0) {
        const d = Math.max(0, 1 - p.drag * dt);
        p.vx *= d;
        p.vy *= d;
        p.vz *= d;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.04) {
        p.mesh.position.y = 0.04;
        p.vy = 0;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.mesh.rotation.x += p.sx * dt;
      p.mesh.rotation.y += p.sy * dt;
      p.mesh.rotation.z += p.sz * dt;
      const ratio = p.age / p.life;
      const sc = p.scale * (1 - Math.max(0, (ratio - 0.65) / 0.35));
      p.mesh.scale.setScalar(Math.max(0.01, sc));
    }
  }
}
