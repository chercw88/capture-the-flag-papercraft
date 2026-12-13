import { ARENA_HALF_W, ARENA_HALF_D } from './constants.js';

// Deterministic 2.5D Tabletop Physics World matching Godot's StaticBody3D cover colliders
// (layer 2) and Fighter capsules (layer 4): smooth wall sliding, OBB & cylinder raycasts,
// and overlap queries for Obstacle Jump landing nudge!

export class PhysicsWorld {
  constructor() {
    this.boxes = []; // { cx, cz, hx, hz, cos, sin, height, rotY }
    this.cylinders = []; // { cx, cz, radius, height }
  }

  clear() {
    this.boxes.length = 0;
    this.cylinders.length = 0;
  }

  addBoxCollider(cx, cz, sizeX, height, sizeZ, rotY = 0) {
    this.boxes.push({
      cx,
      cz,
      hx: sizeX * 0.5,
      hz: sizeZ * 0.5,
      rotY,
      // Local transform rotates world delta by -rotY
      cos: Math.cos(-rotY),
      sin: Math.sin(-rotY),
      // Inverse transform rotates local vector back to world by +rotY
      icos: Math.cos(rotY),
      isin: Math.sin(rotY),
      height,
    });
  }

  addCylinderCollider(cx, cz, radius, height) {
    this.cylinders.push({ cx, cz, radius, height });
  }

  /**
   * Resolves a horizontal circle (fighter) against all cover colliders + arena bounds.
   * Returns { x, z, hitCover, coverNormalX, coverNormalZ }.
   */
  resolveCircleMovement(x, z, radius, includeCover = true) {
    let px = x;
    let pz = z;
    let hitCover = false;
    let coverNormalX = 0;
    let coverNormalZ = 0;

    if (includeCover) {
      // Two passes handle corner wedges cleanly with zero jitter
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < this.boxes.length; i++) {
          const b = this.boxes[i];
          const dx = px - b.cx;
          const dz = pz - b.cz;
          // World -> OBB local (right-handed Y rotation: x' = x*cos(a) - z*sin(a), z' = x*sin(a) + z*cos(a) for rotation by -rotY in Godot? Let's match exact Three.js Y-rotation!)
          // In Three.js Y-rotation by +ry:
          //   world.x = lx * cos(ry) + lz * sin(ry)
          //   world.z = -lx * sin(ry) + lz * cos(ry)
          // Inverse (-ry):
          //   lx = dx * cos(ry) - dz * sin(ry)
          //   lz = dx * sin(ry) + dz * cos(ry)
          const cosR = b.icos;
          const sinR = b.isin;
          const lx = dx * cosR - dz * sinR;
          const lz = dx * sinR + dz * cosR;

          const clampedX = Math.max(-b.hx, Math.min(b.hx, lx));
          const clampedZ = Math.max(-b.hz, Math.min(b.hz, lz));
          const diffX = lx - clampedX;
          const diffZ = lz - clampedZ;
          const distSq = diffX * diffX + diffZ * diffZ;

          if (distSq < radius * radius) {
            let nlx = 0;
            let nlz = 0;
            let push = 0;
            if (distSq > 1e-8) {
              const dist = Math.sqrt(distSq);
              nlx = diffX / dist;
              nlz = diffZ / dist;
              push = radius - dist;
            } else {
              // Inside box: push along shallowest axis
              const penX = b.hx - Math.abs(lx);
              const penZ = b.hz - Math.abs(lz);
              if (penX < penZ) {
                nlx = lx >= 0 ? 1 : -1;
                push = penX + radius;
              } else {
                nlz = lz >= 0 ? 1 : -1;
                push = penZ + radius;
              }
            }
            // Local normal -> world normal (+ry)
            const wnx = nlx * cosR + nlz * sinR;
            const wnz = -nlx * sinR + nlz * cosR;
            px += wnx * push;
            pz += wnz * push;
            hitCover = true;
            coverNormalX = wnx;
            coverNormalZ = wnz;
          }
        }

        for (let i = 0; i < this.cylinders.length; i++) {
          const c = this.cylinders[i];
          const dx = px - c.cx;
          const dz = pz - c.cz;
          const minR = c.radius + radius;
          const distSq = dx * dx + dz * dz;
          if (distSq < minR * minR) {
            const dist = Math.sqrt(distSq);
            const nx = dist > 1e-5 ? dx / dist : 1;
            const nz = dist > 1e-5 ? dz / dist : 0;
            const push = minR - dist;
            px += nx * push;
            pz += nz * push;
            hitCover = true;
            coverNormalX = nx;
            coverNormalZ = nz;
          }
        }
      }
    }

    // Smooth arena perimeter bounds
    const maxW = ARENA_HALF_W;
    const maxD = ARENA_HALF_D;
    if (px < -maxW) px = -maxW;
    else if (px > maxW) px = maxW;
    if (pz < -maxD) pz = -maxD;
    else if (pz > maxD) pz = maxD;

    return { x: px, z: pz, hitCover, coverNormalX, coverNormalZ };
  }

  /**
   * Checks if a horizontal circle overlaps any solid cover collider (used for Obstacle Jump landing).
   */
  isOverlappingCover(x, z, radius = 0.52) {
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      const dx = x - b.cx;
      const dz = z - b.cz;
      const lx = dx * b.icos - dz * b.isin;
      const lz = dx * b.isin + dz * b.icos;
      const cx = Math.max(-b.hx, Math.min(b.hx, lx));
      const cz = Math.max(-b.hz, Math.min(b.hz, lz));
      const ddx = lx - cx;
      const ddz = lz - cz;
      if (ddx * ddx + ddz * ddz < radius * radius) return true;
    }
    for (let i = 0; i < this.cylinders.length; i++) {
      const c = this.cylinders[i];
      const dx = x - c.cx;
      const dz = z - c.cz;
      const minR = c.radius + radius;
      if (dx * dx + dz * dz < minR * minR) return true;
    }
    return false;
  }

  /**
   * Raycast a 3D segment (p0 -> p1) against solid cover colliders + arena perimeter walls.
   * Returns null or { t, x, y, z }.
   */
  raycastCover(x0, y0, z0, x1, y1, z1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    let bestT = 1.0001;
    let hit = false;

    // Arena perimeter bounds (walls at ±20.5, ±13.5)
    const wallW = 20.5;
    const wallD = 13.5;
    if (Math.abs(dx) > 1e-6) {
      for (const wx of [-wallW, wallW]) {
        const t = (wx - x0) / dx;
        if (t >= 0 && t < bestT) {
          const hz = z0 + dz * t;
          const hy = y0 + dy * t;
          if (Math.abs(hz) <= wallD + 0.5 && hy >= 0 && hy <= 3.2) {
            bestT = t;
            hit = true;
          }
        }
      }
    }
    if (Math.abs(dz) > 1e-6) {
      for (const wz of [-wallD, wallD]) {
        const t = (wz - z0) / dz;
        if (t >= 0 && t < bestT) {
          const hx = x0 + dx * t;
          const hy = y0 + dy * t;
          if (Math.abs(hx) <= wallW + 0.5 && hy >= 0 && hy <= 3.2) {
            bestT = t;
            hit = true;
          }
        }
      }
    }

    // OBB cover colliders
    for (let i = 0; i < this.boxes.length; i++) {
      const b = this.boxes[i];
      const relX0 = x0 - b.cx;
      const relZ0 = z0 - b.cz;
      const ox = relX0 * b.icos - relZ0 * b.isin;
      const oz = relX0 * b.isin + relZ0 * b.icos;
      const rdx = dx * b.icos - dz * b.isin;
      const rdz = dx * b.isin + dz * b.icos;

      let tMin = 0.0;
      let tMax = bestT;

      // X slab
      if (Math.abs(rdx) < 1e-7) {
        if (ox < -b.hx || ox > b.hx) continue;
      } else {
        let t1 = (-b.hx - ox) / rdx;
        let t2 = (b.hx - ox) / rdx;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      // Z slab
      if (Math.abs(rdz) < 1e-7) {
        if (oz < -b.hz || oz > b.hz) continue;
      } else {
        let t1 = (-b.hz - oz) / rdz;
        let t2 = (b.hz - oz) / rdz;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      // Y slab [0, b.height]
      if (Math.abs(dy) < 1e-7) {
        if (y0 < 0 || y0 > b.height) continue;
      } else {
        let t1 = (0 - y0) / dy;
        let t2 = (b.height - y0) / dy;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) continue;
      }

      if (tMin >= 0 && tMin < bestT) {
        bestT = tMin;
        hit = true;
      }
    }

    // Cylinder cover colliders
    for (let i = 0; i < this.cylinders.length; i++) {
      const c = this.cylinders[i];
      const ox = x0 - c.cx;
      const oz = z0 - c.cz;
      const a = dx * dx + dz * dz;
      const bVal = 2 * (ox * dx + oz * dz);
      const cVal = ox * ox + oz * oz - c.radius * c.radius;

      // Inside cylinder at start
      if (cVal <= 0 && y0 >= 0 && y0 <= c.height) {
        bestT = 0;
        hit = true;
        break;
      }

      if (a < 1e-8) continue;
      const disc = bVal * bVal - 4 * a * cVal;
      if (disc < 0) continue;
      const sqrtD = Math.sqrt(disc);
      const t = (-bVal - sqrtD) / (2 * a);
      if (t >= 0 && t < bestT) {
        const hy = y0 + dy * t;
        if (hy >= 0 && hy <= c.height) {
          bestT = t;
          hit = true;
        }
      }
    }

    if (!hit) return null;
    return {
      t: bestT,
      x: x0 + dx * bestT,
      y: y0 + dy * bestT,
      z: z0 + dz * bestT,
    };
  }
}
