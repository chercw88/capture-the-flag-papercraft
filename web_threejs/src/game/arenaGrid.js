// Fast, deterministic 2D A* navigation & cover awareness grid for 3v3 AI.
// Exact 40x26 grid parity with Godot ArenaGrid.gd.

const CELL_SIZE = 1.0;
const HALF_W = 20.0;
const HALF_D = 13.0;
const COLS = 40;
const ROWS = 26;

const DIRS = [
  [1, 0, 1.0],
  [-1, 0, 1.0],
  [0, 1, 1.0],
  [0, -1, 1.0],
  [1, 1, 1.4142],
  [-1, 1, 1.4142],
  [1, -1, 1.4142],
  [-1, -1, 1.4142],
];

export class ArenaGrid {
  constructor() {
    this._blocked = new Uint8Array(COLS * ROWS);
    this._waterCost = new Float32Array(COLS * ROWS);
    this._waterCost.fill(1.0);
    this._gScore = new Float32Array(COLS * ROWS);
    this._fScore = new Float32Array(COLS * ROWS);
    this._cameFrom = new Int32Array(COLS * ROWS);
    this._closed = new Uint8Array(COLS * ROWS);
    this._inOpen = new Uint8Array(COLS * ROWS);
  }

  clear() {
    this._blocked.fill(0);
    this._waterCost.fill(1.0);
  }

  worldToGx(x) {
    return Math.max(0, Math.min(COLS - 1, Math.floor((x + HALF_W) / CELL_SIZE)));
  }

  worldToGz(z) {
    return Math.max(0, Math.min(ROWS - 1, Math.floor((z + HALF_D) / CELL_SIZE)));
  }

  gridToWorld(gx, gz) {
    return {
      x: -HALF_W + (gx + 0.5) * CELL_SIZE,
      y: 0,
      z: -HALF_D + (gz + 0.5) * CELL_SIZE,
    };
  }

  isWalkable(gx, gz) {
    if (gx < 0 || gx >= COLS || gz < 0 || gz >= ROWS) return false;
    return this._blocked[gz * COLS + gx] === 0;
  }

  registerBoxObstacle(cx, cz, hx, hz, rotY = 0, padding = 0.72) {
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const ex = hx + padding;
    const ez = hz + padding;
    const bound = Math.max(ex, ez) * 1.45;
    const minGx = this.worldToGx(cx - bound);
    const maxGx = this.worldToGx(cx + bound);
    const minGz = this.worldToGz(cz - bound);
    const maxGz = this.worldToGz(cz + bound);

    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wp = this.gridToWorld(gx, gz);
        const dx = wp.x - cx;
        const dz = wp.z - cz;
        const lx = dx * cosR - dz * sinR;
        const lz = dx * sinR + dz * cosR;
        if (Math.abs(lx) <= ex && Math.abs(lz) <= ez) {
          this._blocked[gz * COLS + gx] = 1;
        }
      }
    }
  }

  registerCircleObstacle(cx, cz, radius, padding = 0.72) {
    const r = radius + padding;
    const rSq = r * r;
    const minGx = this.worldToGx(cx - r);
    const maxGx = this.worldToGx(cx + r);
    const minGz = this.worldToGz(cz - r);
    const maxGz = this.worldToGz(cz + r);

    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wp = this.gridToWorld(gx, gz);
        const dx = wp.x - cx;
        const dz = wp.z - cz;
        if (dx * dx + dz * dz <= rSq) {
          this._blocked[gz * COLS + gx] = 1;
        }
      }
    }
  }

  setWaterQuery(waterFn, waterPenalty = 2.15) {
    this._waterCost.fill(1.0);
    if (typeof waterFn !== 'function') return;
    for (let gz = 0; gz < ROWS; gz++) {
      for (let gx = 0; gx < COLS; gx++) {
        const idx = gz * COLS + gx;
        if (this._blocked[idx] !== 0) continue;
        const wp = this.gridToWorld(gx, gz);
        if (waterFn(wp.x, wp.z) > 0.1) {
          this._waterCost[idx] = waterPenalty;
        }
      }
    }
  }

  registerWaterFromArena(arena, waterPenalty = 2.15) {
    if (!arena || typeof arena.getWaterFactor !== 'function') {
      this._waterCost.fill(1.0);
      return;
    }
    this.setWaterQuery((x, z) => arena.getWaterFactor(x, z), waterPenalty);
  }

  _nearestWalkable(gx, gz) {
    if (this.isWalkable(gx, gz)) return [gx, gz];
    for (let radius = 1; radius <= 6; radius++) {
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) === radius || Math.abs(dz) === radius) {
            const nx = gx + dx;
            const nz = gz + dz;
            if (this.isWalkable(nx, nz)) return [nx, nz];
          }
        }
      }
    }
    return [
      Math.max(0, Math.min(COLS - 1, gx)),
      Math.max(0, Math.min(ROWS - 1, gz)),
    ];
  }

  findPath(fromPos, toPos) {
    const [sx, sz] = this._nearestWalkable(this.worldToGx(fromPos.x), this.worldToGz(fromPos.z));
    const [gx, gz] = this._nearestWalkable(this.worldToGx(toPos.x), this.worldToGz(toPos.z));
    if (sx === gx && sz === gz) {
      return [{ x: toPos.x, y: 0, z: toPos.z }];
    }

    const gScore = this._gScore;
    const fScore = this._fScore;
    const cameFrom = this._cameFrom;
    const closed = this._closed;
    const inOpen = this._inOpen;
    const waterCost = this._waterCost;
    gScore.fill(1e9);
    fScore.fill(1e9);
    cameFrom.fill(-1);
    closed.fill(0);
    inOpen.fill(0);

    const sIdx = sz * COLS + sx;
    const gIdx = gz * COLS + gx;
    gScore[sIdx] = 0;
    fScore[sIdx] = Math.hypot(gx - sx, gz - sz);

    const open = [sIdx];
    inOpen[sIdx] = 1;

    let found = false;
    let iters = 0;
    while (open.length > 0 && iters < 1200) {
      iters++;
      let bestI = 0;
      let bestF = fScore[open[0]];
      for (let i = 1; i < open.length; i++) {
        const f = fScore[open[i]];
        if (f < bestF) {
          bestF = f;
          bestI = i;
        }
      }
      const cur = open[bestI];
      open[bestI] = open[open.length - 1];
      open.pop();
      inOpen[cur] = 0;

      if (cur === gIdx) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;

      const cx = cur % COLS;
      const cz = (cur / COLS) | 0;

      for (let d = 0; d < DIRS.length; d++) {
        const [dx, dz, stepCost] = DIRS[d];
        const nx = cx + dx;
        const nz = cz + dz;
        if (!this.isWalkable(nx, nz)) continue;
        if (dx !== 0 && dz !== 0) {
          if (!this.isWalkable(cx + dx, cz) || !this.isWalkable(cx, cz + dz)) continue;
        }
        const nIdx = nz * COLS + nx;
        if (closed[nIdx]) continue;
        const tentG = gScore[cur] + stepCost * waterCost[nIdx];
        if (tentG < gScore[nIdx]) {
          cameFrom[nIdx] = cur;
          gScore[nIdx] = tentG;
          fScore[nIdx] = tentG + Math.hypot(gx - nx, gz - nz);
          if (!inOpen[nIdx]) {
            open.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    if (!found) {
      return [{ x: toPos.x, y: 0, z: toPos.z }];
    }

    const rev = [];
    let curIdx = gIdx;
    while (curIdx !== -1 && curIdx !== sIdx) {
      rev.push(this.gridToWorld(curIdx % COLS, (curIdx / COLS) | 0));
      curIdx = cameFrom[curIdx];
    }
    rev.reverse();
    if (rev.length > 0) {
      rev[rev.length - 1] = { x: toPos.x, y: 0, z: toPos.z };
    }

    const out = [];
    for (let i = 0; i < rev.length; i++) {
      if (i === 0 || i === rev.length - 1 || i % 2 === 0) {
        out.push(rev[i]);
      }
    }
    return out;
  }
}
