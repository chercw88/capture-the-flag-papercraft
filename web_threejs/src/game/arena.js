import * as THREE from 'three';
import {
  PALETTE,
  Team,
  RED_BASE_POS,
  BLUE_BASE_POS,
  getTeamColor,
} from './constants.js';
import { ArenaGrid } from './arenaGrid.js';
import {
  DEFAULT_MAP_ID,
  getMapDef,
  sampleRiverCenterX,
} from './maps.js';

// Builds the sunlit tabletop Paper-Craft Diorama Arena across 4 live-switchable maps:
// - Studio Courtyard (classic sunlit arena + spinning origami pinwheel)
// - Origami River (animated turquoise cut-paper river slowing movement + twin craft bridges)
// - Cardboard Fortress (twin inner crate bastions + angled kraft siege ramparts)
// - Pinewood Grove (winding cream footpaths + origami pine glades + mossy boulder ambushes)
// Static studio environment (lighting rig, walnut desk, cutting mat, tray, fences, studio props)
// is built once while per-map geometry lives in this._mapGroup for clean live switching.

const FLOOR_WORLD_W = 43.2;
const FLOOR_WORLD_D = 29.2;

export class ArenaScene {
  constructor(scene, assets, physics) {
    this.scene = scene;
    this.assets = assets;
    this.physics = physics;
    this.group = new THREE.Group();
    this.group.name = 'ArenaDiorama';
    this.scene.add(this.group);

    this._mapGroup = new THREE.Group();
    this._mapGroup.name = 'ArenaMapContent';
    this.group.add(this._mapGroup);

    this.arenaGrid = new ArenaGrid();
    this.redBasePos = new THREE.Vector3(...RED_BASE_POS);
    this.blueBasePos = new THREE.Vector3(...BLUE_BASE_POS);

    this._staticBuilt = false;
    this._mapId = DEFAULT_MAP_ID;
    this._mapDef = getMapDef(DEFAULT_MAP_ID);
    this._mapDisposables = [];
    this._floorTexCache = new Map();
    this._waterZonesCache = [];
    this._bridgesCache = [];

    this._pinwheelNode = null;
    this._swayTrees = [];
    this._swayBanners = [];
    this._captureRings = [];
    this._baseLights = [];
    this._lanternGlowMats = [];
    this._lanternHalos = [];
    this._lanternHaloTex = null;

    this._waterTex = null;
    this._waterShimmerTex = null;
    this._waterBoats = [];
    this._lilyPads = [];
    this._waterFoamMats = [];

    this._dustGroup = null;
    this._dustSprites = [];
    this._dustBasePositions = null;
    this._dustMeta = [];
    this._time = 0;
    this._quality = 'high';

    this._sunLight = null;
    this._hemiLight = null;
    this._fillLight = null;
    this._rimLight = null;

    this._shadowGeo = new THREE.PlaneGeometry(1, 1);
    this._shadowGeo.rotateX(-Math.PI * 0.5);
    this._shadowMat = null;
  }

  build(mapId = DEFAULT_MAP_ID) {
    const mapDef = getMapDef(mapId);
    this._mapId = mapDef.id;
    this._mapDef = mapDef;

    this.physics.clear();
    this.arenaGrid.clear();

    if (!this._staticBuilt) {
      this._setupStudioLighting();
      this._buildCraftTableStatic();
      this._buildDioramaTrayAndFences();
      this._buildTabletopStudioProps();
      this._buildSunlitDustMotes();
      this._staticBuilt = true;
    }

    this._clearMapGroup();
    this._applyLightingMood(mapDef);
    this._buildMapFloor(mapDef);
    this._buildTeamBases();
    this._buildTacticalCover(mapDef);
    this._buildScenicFoliage(mapDef);

    if (mapDef.hasWater && mapDef.water) {
      this._buildOrigamiRiver(mapDef);
      this._waterZonesCache = [this._buildWaterZoneSamples(mapDef.water)];
      this._bridgesCache = (mapDef.bridges || []).map((b) => ({
        cx: b.cx,
        cz: b.cz,
        width: b.width,
        depth: b.depth,
      }));
    } else {
      this._waterZonesCache = [];
      this._bridgesCache = [];
    }

    // Weight walkable river cells on the A* navigation grid so AI bots favor bridges
    this.arenaGrid.registerWaterFromArena(this);

    // Sync active quality tier (Eco vs High) to newly created base point lights
    this.setQuality(this._quality);

    return this.arenaGrid;
  }

  getMapId() {
    return this._mapId;
  }

  getMapDef() {
    return this._mapDef;
  }

  getWaterFactor(x, z) {
    const def = this._mapDef;
    if (!def || !def.hasWater || !def.water) return 0.0;

    // Check dry bridge decks first (exact rectangle exclusion)
    const bridges = def.bridges;
    if (bridges && bridges.length > 0) {
      for (let i = 0; i < bridges.length; i++) {
        const b = bridges[i];
        if (
          Math.abs(x - b.cx) <= b.width * 0.5 &&
          Math.abs(z - b.cz) <= b.depth * 0.5
        ) {
          return 0.0;
        }
      }
    }

    const w = def.water;
    if (z < w.zMin || z > w.zMax) return 0.0;
    const cx = sampleRiverCenterX(z, w);
    return Math.abs(x - cx) <= w.halfWidth ? 1.0 : 0.0;
  }

  getWaterZones() {
    return this._waterZonesCache;
  }

  getBridges() {
    return this._bridgesCache;
  }

  getPowerupSpots() {
    return this._mapDef && Array.isArray(this._mapDef.powerupSpots)
      ? this._mapDef.powerupSpots
      : [];
  }

  _buildWaterZoneSamples(waterCfg) {
    const samples = [];
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const z = waterCfg.zMin + t * (waterCfg.zMax - waterCfg.zMin);
      samples.push({
        z,
        centerX: sampleRiverCenterX(z, waterCfg),
        halfWidth: waterCfg.halfWidth,
      });
    }
    return {
      type: waterCfg.type || 'river',
      samples,
    };
  }

  _trackDisposable(obj) {
    if (obj) this._mapDisposables.push(obj);
    return obj;
  }

  _clearMapGroup() {
    while (this._mapGroup.children.length > 0) {
      this._mapGroup.remove(this._mapGroup.children[0]);
    }
    for (let i = 0; i < this._mapDisposables.length; i++) {
      const d = this._mapDisposables[i];
      if (d && typeof d.dispose === 'function') {
        d.dispose();
      }
    }
    this._mapDisposables.length = 0;

    this._pinwheelNode = null;
    this._swayTrees.length = 0;
    this._captureRings.length = 0;
    this._baseLights.length = 0;
    this._lanternGlowMats.length = 0;
    this._lanternHalos.length = 0;
    this._waterBoats.length = 0;
    this._lilyPads.length = 0;
    this._waterFoamMats.length = 0;
  }

  _setupStudioLighting() {
    this.scene.background = new THREE.Color('#D9C3A3');
    this.scene.fog = new THREE.Fog('#DECAA9', 78, 165);

    const hemi = new THREE.HemisphereLight('#CCE3FA', '#9A6F47', 0.42);
    hemi.position.set(0, 30, 0);
    this.scene.add(hemi);
    this._hemiLight = hemi;

    const sun = new THREE.DirectionalLight('#FFE6BC', 2.45);
    sun.name = 'KeySunLight';
    sun.position.set(17.5, 29.0, 14.5);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 6;
    sun.shadow.camera.far = 82;
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 21;
    sun.shadow.camera.bottom = -21;
    sun.shadow.bias = -0.00032;
    sun.shadow.normalBias = 0.022;
    sun.shadow.radius = 1.65;
    this.scene.add(sun);
    this._sunLight = sun;

    const fill = new THREE.DirectionalLight('#9AC8FF', 0.42);
    fill.name = 'CoolFillLight';
    fill.position.set(-20.0, 16.0, -14.0);
    this.scene.add(fill);
    this._fillLight = fill;

    const rim = new THREE.DirectionalLight('#FFD699', 0.44);
    rim.name = 'WarmRimLight';
    rim.position.set(0.0, 13.0, -28.0);
    this.scene.add(rim);
    this._rimLight = rim;
  }

  _applyLightingMood(mapDef) {
    const mood = mapDef && mapDef.lighting;
    if (!mood) return;

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.set(mood.background);
    } else {
      this.scene.background = new THREE.Color(mood.background);
    }
    if (this.scene.fog) {
      this.scene.fog.color.set(mood.fog);
    }
    if (this._hemiLight) {
      this._hemiLight.color.set(mood.hemiSky);
      this._hemiLight.groundColor.set(mood.hemiGround);
      this._hemiLight.intensity = mood.hemiIntensity;
    }
    if (this._sunLight) {
      this._sunLight.color.set(mood.sunColor);
      this._sunLight.intensity = mood.sunIntensity;
    }
    if (this._fillLight) {
      this._fillLight.color.set(mood.fillColor);
      this._fillLight.intensity = mood.fillIntensity;
    }
    if (this._rimLight) {
      this._rimLight.color.set(mood.rimColor);
      this._rimLight.intensity = mood.rimIntensity;
    }
  }

  _buildCraftTableStatic() {
    // 1. Surrounding Warm Walnut Plank Studio Craft Desk
    const tableAlbedo = this.assets.getTexture('craft_table_albedo.png');
    const tableNormal = this.assets.getTexture('craft_table_normal.png');
    const tableMap = tableAlbedo ? tableAlbedo.clone() : null;
    const tableNorm = tableNormal ? tableNormal.clone() : null;
    if (tableMap) {
      tableMap.repeat.set(8, 6);
      tableMap.needsUpdate = true;
    }
    if (tableNorm) {
      tableNorm.repeat.set(8, 6);
      tableNorm.needsUpdate = true;
    }

    const deskGeo = new THREE.PlaneGeometry(128, 96);
    deskGeo.rotateX(-Math.PI * 0.5);
    const deskMat = new THREE.MeshStandardMaterial({
      map: tableMap,
      normalMap: tableNorm,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.52,
    });
    const desk = new THREE.Mesh(deskGeo, deskMat);
    desk.name = 'CraftDesk';
    desk.position.set(0, -0.72, 0);
    desk.receiveShadow = true;
    this.group.add(desk);

    // 2. Self-Healing Green Studio Craft Cutting Mat framing the diorama tray
    const cutMatTex = this.assets.getTexture('craft_cutting_mat_albedo.png');
    if (cutMatTex) {
      const matGeo = new THREE.BoxGeometry(50.6, 0.05, 34.8);
      const matMat = new THREE.MeshStandardMaterial({
        map: cutMatTex,
        roughness: 0.85,
        metalness: 0.0,
        envMapIntensity: 0.36,
      });
      const cutMat = new THREE.Mesh(matGeo, matMat);
      cutMat.name = 'CraftCuttingMat';
      cutMat.position.set(0, -0.695, 0);
      cutMat.receiveShadow = true;
      cutMat.castShadow = false;
      this.group.add(cutMat);
    }
  }

  _getFloorTexture(mapDef) {
    const style = mapDef.floorStyle || 'courtyard';
    if (style === 'courtyard') {
      const baseTex = this.assets.getTexture('arena_ground_albedo.png');
      if (baseTex) return baseTex;
    }
    if (this._floorTexCache.has(style)) {
      return this._floorTexCache.get(style);
    }

    const W = 1024;
    const H = 692;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const toU = (wx) => ((wx + FLOOR_WORLD_W * 0.5) / FLOOR_WORLD_W) * W;
    const toV = (wz) => ((wz + FLOOR_WORLD_D * 0.5) / FLOOR_WORLD_D) * H;
    const sx = W / FLOOR_WORLD_W;
    const sy = H / FLOOR_WORLD_D;

    const drawPaperGrain = (alpha = 0.045) => {
      ctx.save();
      for (let i = 0; i < 4200; i++) {
        const x = ((i * 7919) % W);
        const y = ((i * 6271) % H);
        const light = i % 2 === 0;
        ctx.fillStyle = light
          ? `rgba(255, 252, 240, ${alpha})`
          : `rgba(85, 68, 48, ${alpha * 0.85})`;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.restore();
    };

    const drawBasePads = (ringAlpha = 0.34, borderHex = '#FCF9F2') => {
      const drawPad = (wx, wz, primaryHex, softHex) => {
        const cx = toU(wx);
        const cy = toV(wz);
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(cx, cy, 3.2 * sx, 3.8 * sy, 0, 0, Math.PI * 2);
        ctx.fillStyle = softHex;
        ctx.fill();
        ctx.lineWidth = 5;
        ctx.strokeStyle = borderHex;
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(cx, cy, 2.55 * sx, 2.95 * sy, 0, 0, Math.PI * 2);
        ctx.strokeStyle = primaryHex;
        ctx.globalAlpha = ringAlpha + 0.35;
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 7]);
        ctx.stroke();
        ctx.restore();
      };
      drawPad(RED_BASE_POS[0], RED_BASE_POS[2], PALETTE.RED_PRIMARY, 'rgba(232, 74, 67, 0.16)');
      drawPad(BLUE_BASE_POS[0], BLUE_BASE_POS[2], PALETTE.BLUE_PRIMARY, 'rgba(46, 116, 214, 0.16)');
    };

    if (style === 'river') {
      // Crisp sunlit spring-meadow layered paper base
      ctx.fillStyle = '#D9E8BC';
      ctx.fillRect(0, 0, W, H);

      // Inner die-cut cream-sage craft sheet
      ctx.fillStyle = '#E8F0D2';
      ctx.beginPath();
      ctx.roundRect(18, 18, W - 36, H - 36, 22);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255, 253, 246, 0.85)';
      ctx.stroke();

      // Subtle meadow contour paper patches on left and right banks
      const meadowPatches = [
        [-12.5, -7.2, 6.2, 4.4, '#DCEBC0'],
        [-11.8, 7.6, 5.8, 4.1, '#DCEBC0'],
        [12.5, -7.2, 6.2, 4.4, '#DCEBC0'],
        [11.8, 7.6, 5.8, 4.1, '#DCEBC0'],
        [-8.2, 0.0, 3.8, 5.6, '#E2EFC8'],
        [8.2, 0.0, 3.8, 5.6, '#E2EFC8'],
      ];
      for (const [mx, mz, rx, rz, col] of meadowPatches) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(toU(mx), toV(mz), rx * sx, rz * sy, 0, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(252, 249, 240, 0.55)';
        ctx.stroke();
        ctx.restore();
      }

      // Dashed paper trails leading from bases to North Bridge, South Bridge & Central Ford
      const drawTrail = (pts) => {
        ctx.save();
        ctx.beginPath();
        pts.forEach(([x, z], idx) => {
          if (idx === 0) ctx.moveTo(toU(x), toV(z));
          else ctx.lineTo(toU(x), toV(z));
        });
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 24;
        ctx.strokeStyle = 'rgba(246, 239, 224, 0.65)';
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 10]);
        ctx.strokeStyle = 'rgba(182, 152, 110, 0.55)';
        ctx.stroke();
        ctx.restore();
      };
      drawTrail([[-15.5, 0], [-10.0, -5.2], [-5.2, -8.4], [5.2, -8.4], [10.0, -5.2], [15.5, 0]]);
      drawTrail([[-15.5, 0], [-10.0, 5.2], [-5.2, 8.4], [5.2, 8.4], [10.0, 5.2], [15.5, 0]]);
      drawTrail([[-13.2, 0], [-4.5, 0]]);
      drawTrail([[4.5, 0], [13.2, 0]]);

      // Recessed sandy-cream & turquoise riverbed wash matching exact sine river curve
      const wCfg = mapDef.water;
      if (wCfg) {
        const steps = 64;
        const traceRiverBand = (extraW) => {
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const z = -14.6 + (i / steps) * 29.2;
            const cx = sampleRiverCenterX(z, wCfg);
            const u = toU(cx - (wCfg.halfWidth + extraW));
            const v = toV(z);
            if (i === 0) ctx.moveTo(u, v);
            else ctx.lineTo(u, v);
          }
          for (let i = steps; i >= 0; i--) {
            const z = -14.6 + (i / steps) * 29.2;
            const cx = sampleRiverCenterX(z, wCfg);
            ctx.lineTo(toU(cx + (wCfg.halfWidth + extraW)), toV(z));
          }
          ctx.closePath();
        };

        traceRiverBand(0.75);
        ctx.fillStyle = '#F6EFE0';
        ctx.fill();

        traceRiverBand(0.32);
        ctx.fillStyle = '#D9C8A6';
        ctx.fill();

        traceRiverBand(0.0);
        const grad = ctx.createLinearGradient(toU(-4), 0, toU(4), 0);
        grad.addColorStop(0.0, '#4AC3E2');
        grad.addColorStop(0.5, '#2587B5');
        grad.addColorStop(1.0, '#4AC3E2');
        ctx.fillStyle = grad;
        ctx.fill();
      }

      drawBasePads(0.38);
      drawPaperGrain(0.04);
    } else if (style === 'fortress') {
      // Warm golden-parchment & terracotta kraft siege arena floor
      ctx.fillStyle = '#D5B285';
      ctx.fillRect(0, 0, W, H);

      // Subtle corrugated kraft background stripes
      ctx.fillStyle = 'rgba(147, 105, 62, 0.08)';
      for (let y = 0; y < H; y += 10) {
        ctx.fillRect(0, y, W, 3);
      }

      // Main warm parchment inner deck
      ctx.fillStyle = '#E8D5B5';
      ctx.beginPath();
      ctx.roundRect(22, 22, W - 44, H - 44, 14);
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#C48A5A';
      ctx.stroke();

      // Terracotta siege flank borders (North & South outer corridors)
      ctx.fillStyle = 'rgba(196, 118, 82, 0.16)';
      ctx.fillRect(28, 28, W - 56, 3.6 * sy);
      ctx.fillRect(28, H - 28 - 3.6 * sy, W - 56, 3.6 * sy);

      // Central octagonal citadel courtyard paper inlay
      ctx.save();
      const octPts = [
        [-6.4, -3.2], [-3.2, -6.4], [3.2, -6.4], [6.4, -3.2],
        [6.4, 3.2], [3.2, 6.4], [-3.2, 6.4], [-6.4, 3.2],
      ];
      ctx.beginPath();
      octPts.forEach(([x, z], idx) => {
        if (idx === 0) ctx.moveTo(toU(x), toV(z));
        else ctx.lineTo(toU(x), toV(z));
      });
      ctx.closePath();
      ctx.fillStyle = '#DFC49C';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#FCF5E5';
      ctx.stroke();

      // Inner terracotta compass diamond in central courtyard
      ctx.beginPath();
      ctx.moveTo(toU(0), toV(-2.6));
      ctx.lineTo(toU(3.2), toV(0));
      ctx.lineTo(toU(0), toV(2.6));
      ctx.lineTo(toU(-3.2), toV(0));
      ctx.closePath();
      ctx.fillStyle = 'rgba(199, 118, 78, 0.28)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#C47752';
      ctx.stroke();
      ctx.restore();

      // Dashed siege assault lanes connecting bases through gatehouses & outer flanks
      ctx.save();
      ctx.strokeStyle = 'rgba(147, 94, 56, 0.42)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([14, 10]);

      // Central siege road
      ctx.beginPath();
      ctx.moveTo(toU(-15.5), toV(0));
      ctx.lineTo(toU(15.5), toV(0));
      ctx.stroke();

      // North & South flanking siege lanes
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(toU(-14.2), toV(s * 2.5));
        ctx.lineTo(toU(-9.2), toV(s * 7.8));
        ctx.lineTo(toU(9.2), toV(s * 7.8));
        ctx.lineTo(toU(14.2), toV(s * 2.5));
        ctx.stroke();
      }
      ctx.restore();

      // Corner masking tape craft strips
      const drawTape = (wx, wz, rot) => {
        ctx.save();
        ctx.translate(toU(wx), toV(wz));
        ctx.rotate(rot);
        ctx.fillStyle = 'rgba(237, 225, 188, 0.85)';
        ctx.fillRect(-38, -11, 76, 22);
        ctx.strokeStyle = 'rgba(180, 160, 120, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-38, -11, 76, 22);
        ctx.restore();
      };
      drawTape(-18.6, -12.0, -0.65);
      drawTape(18.6, -12.0, 0.65);
      drawTape(-18.6, 12.0, 0.65);
      drawTape(18.6, 12.0, -0.65);

      drawBasePads(0.45, '#FFF5E0');
      drawPaperGrain(0.055);
    } else if (style === 'grove') {
      // Lush sage-meadow paper-craft forest glade
      ctx.fillStyle = '#A7C893';
      ctx.fillRect(0, 0, W, H);

      // Layered cut-paper meadow clearing sheet
      ctx.fillStyle = '#BDD7A5';
      ctx.beginPath();
      ctx.roundRect(18, 18, W - 36, H - 36, 26);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(246, 250, 232, 0.72)';
      ctx.stroke();

      // Sunlit dappled glade ovals (layered origami paper elevation contours)
      const glades = [
        [0, 0, 5.2, 4.4, '#CDE2B3'],
        [-11.0, -4.5, 5.4, 4.2, '#C8DFB0'],
        [11.0, 4.5, 5.4, 4.2, '#C8DFB0'],
        [-10.2, 6.2, 4.8, 3.8, '#C8DFB0'],
        [10.2, -6.2, 4.8, 3.8, '#C8DFB0'],
        [0, -9.2, 6.4, 3.2, '#B1CF99'],
        [0, 9.2, 6.4, 3.2, '#B1CF99'],
      ];
      for (const [gx, gz, rx, rz, col] of glades) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(toU(gx), toV(gz), rx * sx, rz * sy, 0, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(248, 252, 236, 0.45)';
        ctx.stroke();
        ctx.restore();
      }

      // Winding cream cardstock forest footpaths meandering around central sanctuary
      const drawFootpath = (pts, widthPx = 42) => {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const trace = () => {
          ctx.beginPath();
          ctx.moveTo(toU(pts[0][0]), toV(pts[0][1]));
          for (let i = 1; i < pts.length - 1; i++) {
            const xc = (toU(pts[i][0]) + toU(pts[i + 1][0])) * 0.5;
            const yc = (toV(pts[i][1]) + toV(pts[i + 1][1])) * 0.5;
            ctx.quadraticCurveTo(toU(pts[i][0]), toV(pts[i][1]), xc, yc);
          }
          const last = pts[pts.length - 1];
          ctx.lineTo(toU(last[0]), toV(last[1]));
        };
        // Soft drop shadow
        ctx.save();
        ctx.translate(0, 3);
        trace();
        ctx.lineWidth = widthPx + 6;
        ctx.strokeStyle = 'rgba(65, 92, 54, 0.22)';
        ctx.stroke();
        ctx.restore();

        // Crisp white die-cut paper edge
        trace();
        ctx.lineWidth = widthPx + 5;
        ctx.strokeStyle = '#FCF9F0';
        ctx.stroke();

        // Warm cream footpath surface
        trace();
        ctx.lineWidth = widthPx;
        ctx.strokeStyle = '#F2E7CF';
        ctx.stroke();

        // Subtle center stitched trail dash
        trace();
        ctx.lineWidth = 2.2;
        ctx.setLineDash([10, 12]);
        ctx.strokeStyle = 'rgba(176, 150, 110, 0.45)';
        ctx.stroke();
        ctx.restore();
      };

      // North winding footpath around central sanctuary
      drawFootpath([
        [-15.5, 0.0], [-13.0, -2.8], [-9.2, -1.2], [-4.8, -0.6],
        [0.0, -4.6], [4.8, -4.6], [9.4, -1.4], [13.2, -2.4], [15.5, 0.0],
      ], 38);

      // South winding footpath around central sanctuary
      drawFootpath([
        [-15.5, 0.0], [-13.2, 2.4], [-9.4, 1.4], [-4.8, 4.6],
        [0.0, 4.6], [4.8, 0.6], [9.2, 1.2], [13.0, 2.8], [15.5, 0.0],
      ], 38);

      // Outer north & south glade loop trails
      drawFootpath([[-13.5, -3.5], [-9.6, -10.2], [0.0, -11.4], [9.6, -9.8], [13.5, -3.5]], 26);
      drawFootpath([[-13.5, 3.5], [-9.6, 9.8], [0.0, 11.4], [9.6, 10.2], [13.5, 3.5]], 26);

      // Central sanctuary moss ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(toU(0), toV(0), 2.5 * sx, 0, Math.PI * 2);
      ctx.fillStyle = '#9DC284';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#F7F3E6';
      ctx.stroke();
      ctx.restore();

      // Tiny paper wildflower accents scattered in the meadow
      const flowerColors = ['#F8C642', '#FFFDF6', '#F49DA6'];
      for (let i = 0; i < 65; i++) {
        const fx = -18.5 + ((i * 11.37) % 37.0);
        const fz = -11.5 + ((i * 7.91) % 23.0);
        if (Math.abs(fx) > 13.0 && Math.abs(fz) < 4.5) continue;
        ctx.fillStyle = flowerColors[i % flowerColors.length];
        ctx.beginPath();
        ctx.arc(toU(fx), toV(fz), 2.6 + (i % 3) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }

      drawBasePads(0.40);
      drawPaperGrain(0.045);
    } else {
      // Fallback cream cardstock courtyard texture
      ctx.fillStyle = '#F3EAD7';
      ctx.fillRect(0, 0, W, H);
      drawBasePads(0.35);
      drawPaperGrain(0.05);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.assets.maxAnisotropy || 4;
    tex.needsUpdate = true;
    this._floorTexCache.set(style, tex);
    return tex;
  }

  _buildMapFloor(mapDef) {
    const floorTex = this._getFloorTexture(mapDef);
    const paperNormalSrc = this.assets.getTexture('paper_grain_normal.png');
    const paperRoughSrc = this.assets.getTexture('paper_roughness.png');
    const groundNormal = paperNormalSrc ? this._trackDisposable(paperNormalSrc.clone()) : null;
    const groundRough = paperRoughSrc ? this._trackDisposable(paperRoughSrc.clone()) : null;
    if (groundNormal) {
      groundNormal.repeat.set(20, 14);
      groundNormal.needsUpdate = true;
    }
    if (groundRough) {
      groundRough.repeat.set(16, 11);
      groundRough.needsUpdate = true;
    }

    const floorGeo = this._trackDisposable(new THREE.PlaneGeometry(FLOOR_WORLD_W, FLOOR_WORLD_D));
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      map: floorTex,
      normalMap: groundNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: groundRough,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.38,
    }));
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.name = 'ArenaFloor';
    floor.position.set(0, 0, 0);
    floor.receiveShadow = true;
    this._mapGroup.add(floor);
  }

  _buildDioramaTrayAndFences() {
    const tray = this.assets.cloneModel('diorama_tray.glb');
    if (tray) {
      tray.name = 'DioramaTray';
      this.assets.applyPaperMaterials(tray, Team.RED, false);
      this.group.add(tray);
    }

    if (this.assets.hasModel('prop_fence_section.glb')) {
      for (let i = -5; i < 5; i++) {
        const fx = (i + 0.5) * 4.1;
        for (const sz of [-14.2, 14.2]) {
          const f = this.assets.cloneModel('prop_fence_section.glb');
          f.position.set(fx, 0, sz);
          f.rotation.y = sz < 0 ? 0 : Math.PI;
          this.assets.applyPaperMaterials(f, Team.RED, false);
          this.group.add(f);
        }
      }
      for (let j = -3; j <= 3; j++) {
        const fz = j * 4.05;
        for (const sx of [-21.2, 21.2]) {
          const f = this.assets.cloneModel('prop_fence_section.glb');
          f.position.set(sx, 0, fz);
          f.rotation.y = sx < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          this.assets.applyPaperMaterials(f, Team.RED, false);
          this.group.add(f);
        }
      }
    }
  }

  _buildTabletopStudioProps() {
    const propsRoot = new THREE.Group();
    propsRoot.name = 'TabletopStudioProps';
    this.group.add(propsRoot);

    const pencil = this.assets.cloneModel('prop_craft_pencil.glb');
    if (pencil) {
      pencil.name = 'StudioCraftPencil';
      pencil.position.set(13.8, -0.67, -18.5);
      pencil.rotation.y = -0.18;
      pencil.scale.setScalar(1.15);
      this.assets.applyStudioPropMaterials(pencil);
      propsRoot.add(pencil);
      this._addContactShadow(13.8, -18.5, 17.5, 2.8, -0.18, -0.655, this.group);
    }

    if (this.assets.hasModel('prop_tape_roll.glb')) {
      const tapeNW = this.assets.cloneModel('prop_tape_roll.glb');
      tapeNW.name = 'StudioTapeRollNW';
      tapeNW.position.set(-18.6, -0.67, -18.8);
      tapeNW.rotation.y = 0.58;
      tapeNW.scale.setScalar(1.12);
      this.assets.applyStudioPropMaterials(tapeNW);
      propsRoot.add(tapeNW);
      this._addContactShadow(-18.6, -18.8, 7.4, 7.4, 0, -0.655, this.group);

      const tapeEast = this.assets.cloneModel('prop_tape_roll.glb');
      tapeEast.name = 'StudioTapeRollEast';
      tapeEast.position.set(26.4, -0.71, 6.0);
      tapeEast.rotation.y = 2.45;
      tapeEast.scale.setScalar(0.92);
      this.assets.applyStudioPropMaterials(tapeEast);
      propsRoot.add(tapeEast);
      this._addContactShadow(26.4, 6.0, 6.0, 6.0, 0, -0.695, this.group);
    }

    if (this.assets.hasModel('prop_craft_ruler.glb')) {
      const ruler = this.assets.cloneModel('prop_craft_ruler.glb');
      ruler.name = 'StudioCraftRuler';
      ruler.position.set(-27.2, -0.67, -1.5);
      ruler.rotation.y = Math.PI * 0.5 - 0.08;
      ruler.scale.setScalar(0.95);
      this.assets.applyStudioPropMaterials(ruler);
      propsRoot.add(ruler);
      this._addContactShadow(-27.2, -1.5, 17.5, 3.0, Math.PI * 0.5 - 0.08, -0.655, this.group);
    }

    if (this.assets.hasModel('prop_bunting_banner.glb')) {
      const spots = [
        [-11.8, 0.34, -15.18, 0.0],
        [0.0, 0.34, -15.18, 0.0],
        [11.8, 0.34, -15.18, 0.0],
        [-22.15, 0.34, 0.0, Math.PI * 0.5],
        [22.15, 0.34, 0.0, -Math.PI * 0.5],
      ];
      spots.forEach(([x, y, z, ry], idx) => {
        const b = this.assets.cloneModel('prop_bunting_banner.glb');
        b.name = `BuntingBanner_${idx}`;
        b.position.set(x, y, z);
        b.rotation.y = ry;
        this.assets.applyStudioPropMaterials(b);
        propsRoot.add(b);
        const garland = b.getObjectByName('BuntingGarland') || null;
        this._swayBanners.push({
          node: b,
          garland,
          phase: idx * 1.15,
          isNorth: z < -10,
        });
      });
    }

    if (this.assets.hasModel('prop_paint_pot.glb')) {
      const potSpecs = [
        { name: 'StudioPaintPotCoral', team: Team.RED, x: 16.8, z: 18.9, rotY: Math.PI - 0.52 },
        { name: 'StudioPaintPotCobalt', team: Team.BLUE, x: 21.8, z: 18.9, rotY: Math.PI - 0.12 },
      ];
      for (const spec of potSpecs) {
        const pot = this.assets.cloneModel('prop_paint_pot.glb');
        if (!pot) continue;
        pot.name = spec.name;
        pot.position.set(spec.x, -0.72, spec.z);
        pot.rotation.y = spec.rotY;
        pot.scale.setScalar(1.06);
        this.assets.applyPaperMaterials(pot, spec.team, false);
        propsRoot.add(pot);
        this._addContactShadow(spec.x, spec.z, 3.8, 3.8, spec.rotY, -0.705, this.group);
      }
    }
  }

  _makeRadialHaloTexture(stops) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    for (const [offset, color] of stops) {
      g.addColorStop(offset, color);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildTeamBases() {
    const configs = [
      { team: Team.RED, pos: this.redBasePos, rotY: -Math.PI * 0.5 },
      { team: Team.BLUE, pos: this.blueBasePos, rotY: Math.PI * 0.5 },
    ];

    const ringGeo = this._trackDisposable(new THREE.TorusGeometry(2.32, 0.10, 10, 36));
    ringGeo.rotateX(Math.PI * 0.5);

    if (!this._lanternHaloTex) {
      this._lanternHaloTex = this._makeRadialHaloTexture([
        [0.0, 'rgba(255, 245, 200, 0.95)'],
        [0.32, 'rgba(255, 204, 96, 0.58)'],
        [0.70, 'rgba(255, 165, 48, 0.18)'],
        [1.0, 'rgba(255, 150, 32, 0.0)'],
      ]);
    }
    const lanternLocalOffsets = [
      [-1.42, 1.24, -0.96],
      [1.42, 1.24, -0.96],
      [-1.62, 1.24, 0.14],
      [1.62, 1.24, 0.14],
    ];

    for (const cfg of configs) {
      const base = this.assets.cloneModel('flag_base.glb');
      if (base) {
        base.name = cfg.team === Team.RED ? 'CoralBase' : 'CobaltBase';
        base.position.copy(cfg.pos);
        base.rotation.y = cfg.rotY;
        this.assets.applyPaperMaterials(base, cfg.team, false);

        const lanternCoreMat = this._trackDisposable(new THREE.MeshStandardMaterial({
          color: new THREE.Color('#FFD26B'),
          emissive: new THREE.Color('#FF9F2E'),
          emissiveIntensity: 1.75,
          roughness: 0.40,
          metalness: 0.0,
          envMapIntensity: 0.42,
        }));
        base.traverse((obj) => {
          if (!obj.isMesh) return;
          if (Array.isArray(obj.material)) {
            obj.material = obj.material.map((m) =>
              m && m.name === 'mat_flower_accent' ? lanternCoreMat : m
            );
          } else if (obj.material && obj.material.name === 'mat_flower_accent') {
            obj.material = lanternCoreMat;
          }
        });
        this._lanternGlowMats.push({
          mat: lanternCoreMat,
          baseIntensity: 1.75,
          phase: cfg.team * 2.1,
        });

        const haloMat = this._trackDisposable(new THREE.SpriteMaterial({
          map: this._lanternHaloTex,
          color: new THREE.Color('#FFC464'),
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }));
        this._lanternHalos.push({
          mat: haloMat,
          baseOpacity: 0.62,
          phase: cfg.team * 2.1 + 0.7,
        });
        for (const [lx, ly, lz] of lanternLocalOffsets) {
          const halo = new THREE.Sprite(haloMat);
          halo.position.set(lx, ly, lz);
          halo.scale.set(1.08, 1.08, 1);
          halo.renderOrder = 3;
          base.add(halo);
        }

        this._mapGroup.add(base);
      }

      const baseLight = new THREE.PointLight('#FFB347', 2.8, 11.0, 1.7);
      baseLight.name = cfg.team === Team.RED ? 'CoralLanternLight' : 'CobaltLanternLight';
      baseLight.position.set(cfg.pos.x, 2.25, cfg.pos.z);
      baseLight.castShadow = false;
      this._mapGroup.add(baseLight);
      this._baseLights.push({
        light: baseLight,
        baseIntensity: 2.8,
        phase: cfg.team * 1.9,
      });

      this._addContactShadow(cfg.pos.x, cfg.pos.z, 4.6, 4.6, 0, 0.012, this._mapGroup);

      const col = new THREE.Color(getTeamColor(cfg.team));
      const rMat = this._trackDisposable(new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.65,
        roughness: 0.6,
      }));
      const ring = new THREE.Mesh(ringGeo, rMat);
      ring.position.set(cfg.pos.x, 0.04, cfg.pos.z);
      ring.scale.set(1, 0.18, 1);
      ring.castShadow = false;
      this._mapGroup.add(ring);
      this._captureRings.push(ring);

      // Solid collision on rear battlement behind pedestal
      const rearDir = cfg.team === Team.RED ? -1 : 1;
      const rearX = cfg.pos.x + rearDir * 1.25;
      const rearZ = cfg.pos.z;
      this.physics.addBoxCollider(rearX, rearZ, 0.95, 2.2, 3.1, 0);
      this.arenaGrid.registerBoxObstacle(rearX, rearZ, 0.55, 1.65, 0, 0.55);
    }
  }

  _buildTacticalCover(mapDef) {
    // 1. Optional Centerpiece Origami Compass Monument + Spinning Pinwheel
    if (mapDef.hasCenterMonument) {
      const mon = this.assets.cloneModel('center_monument.glb');
      if (mon) {
        mon.name = 'CenterMonument';
        this.assets.applyPaperMaterials(mon, Team.RED, false);
        this._mapGroup.add(mon);
        this._pinwheelNode = mon.getObjectByName('PinwheelSpinner') || null;
      }
      this._addContactShadow(0, 0, 4.4, 4.4, 0, 0.012, this._mapGroup);
      this.physics.addCylinderCollider(0, 0, 1.62, 2.0);
      this.arenaGrid.registerCircleObstacle(0, 0, 1.62, 0.65);
    }

    // 2. Corrugated Cardboard Barricade Walls
    const walls = mapDef.walls || [];
    for (let i = 0; i < walls.length; i++) {
      const [x, z, ry] = walls[i];
      const w = this.assets.cloneModel('cover_cardboard_wall.glb');
      if (w) {
        w.position.set(x, 0, z);
        w.rotation.y = ry;
        this.assets.applyPaperMaterials(w, Team.RED, false);
        this._mapGroup.add(w);
      }
      this._addContactShadow(x, z, 3.6, 1.35, ry, 0.012, this._mapGroup);
      this.physics.addBoxCollider(x, z, 3.6, 1.6, 0.72, ry);
      this.arenaGrid.registerBoxObstacle(x, z, 1.80, 0.42, ry, 0.68);
    }

    // 3. Stacked Folded Paper Crates
    const crates = mapDef.crates || [];
    for (let i = 0; i < crates.length; i++) {
      const [x, z, ry] = crates[i];
      const c = this.assets.cloneModel('cover_paper_crates.glb');
      if (c) {
        c.position.set(x, 0, z);
        c.rotation.y = ry;
        this.assets.applyPaperMaterials(c, Team.RED, false);
        this._mapGroup.add(c);
      }
      this._addContactShadow(x, z, 2.9, 2.9, ry, 0.012, this._mapGroup);
      this.physics.addBoxCollider(x, z, 2.4, 1.8, 1.7, ry);
      this.arenaGrid.registerBoxObstacle(x, z, 1.22, 0.88, ry, 0.65);
    }

    // 4. Faceted Origami Rock Clusters
    const rocks = mapDef.rocks || [];
    for (let i = 0; i < rocks.length; i++) {
      const [x, z, ry] = rocks[i];
      const r = this.assets.cloneModel('cover_origami_rock.glb');
      if (r) {
        r.position.set(x, 0, z);
        r.rotation.y = ry;
        this.assets.applyPaperMaterials(r, Team.RED, false);
        this._mapGroup.add(r);
      }
      this._addContactShadow(x, z, 3.1, 3.1, 0, 0.012, this._mapGroup);
      this.physics.addCylinderCollider(x, z, 1.38, 1.7);
      this.arenaGrid.registerCircleObstacle(x, z, 1.38, 0.65);
    }
  }

  _buildScenicFoliage(mapDef) {
    const trees = mapDef.trees || [];
    trees.forEach(([x, z, sc], idx) => {
      const t = this.assets.cloneModel('prop_origami_tree.glb');
      if (t) {
        t.position.set(x, 0, z);
        t.rotation.y = idx * 1.1;
        t.scale.setScalar(sc);
        this.assets.applyPaperMaterials(t, Team.RED, false);
        this._mapGroup.add(t);
        this._swayTrees.push({ node: t, phase: idx * 0.9 });
      }
      this._addContactShadow(x, z, 2.2 * sc, 2.2 * sc, 0, 0.012, this._mapGroup);
      this.physics.addCylinderCollider(x, z, 0.65 * sc, 2.5);
      this.arenaGrid.registerCircleObstacle(x, z, 0.72 * sc, 0.55);
    });

    const bushes = mapDef.bushes || [];
    bushes.forEach(([x, z], idx) => {
      const b = this.assets.cloneModel('prop_paper_bush.glb');
      if (b) {
        b.position.set(x, 0, z);
        b.rotation.y = idx * 1.7;
        const sc = 0.90 + ((idx * 37) % 25) * 0.01;
        b.scale.setScalar(sc);
        this.assets.applyPaperMaterials(b, Team.RED, false);
        this._mapGroup.add(b);
        this._swayTrees.push({ node: b, phase: idx * 1.3 + 2.0 });
      }
      this._addContactShadow(x, z, 1.6, 1.6, 0, 0.012, this._mapGroup);
    });
  }

  // ==================== ORIGAMI RIVER WATER FEATURE & BRIDGES ====================

  _ensureWaterTextures() {
    if (this._waterTex && this._waterShimmerTex) return;

    // 1. Vibrant Turquoise-Cerulean Origami Water Texture (seamless vertically)
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0.0, '#7CE3F6');
    grad.addColorStop(0.14, '#43BCDF');
    grad.addColorStop(0.50, '#288BB8');
    grad.addColorStop(0.86, '#43BCDF');
    grad.addColorStop(1.0, '#7CE3F6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    // Subtle faceted origami chevron wave bands
    for (let row = 0; row < 16; row++) {
      const y = row * 32;
      ctx.fillStyle = row % 2 === 0
        ? 'rgba(130, 232, 252, 0.16)'
        : 'rgba(20, 96, 142, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, y + 16);
      ctx.lineTo(64, y);
      ctx.lineTo(128, y + 18);
      ctx.lineTo(192, y);
      ctx.lineTo(256, y + 16);
      ctx.lineTo(256, y + 32);
      ctx.lineTo(192, y + 16);
      ctx.lineTo(128, y + 34);
      ctx.lineTo(64, y + 16);
      ctx.lineTo(0, y + 32);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp flowing white-aqua ripple streaks (wrapped cleanly across y=0/512)
    ctx.lineCap = 'round';
    for (let i = 0; i < 28; i++) {
      const x = 22 + ((i * 53) % 212);
      const y = ((i * 89) % 512);
      const len = 28 + (i % 4) * 14;
      ctx.strokeStyle = i % 3 === 0
        ? 'rgba(255, 255, 255, 0.56)'
        : 'rgba(182, 244, 255, 0.42)';
      ctx.lineWidth = i % 3 === 0 ? 3.2 : 2.2;
      for (const yOff of [0, -512, 512]) {
        ctx.beginPath();
        ctx.moveTo(x, y + yOff);
        ctx.quadraticCurveTo(x + (i % 2 === 0 ? 7 : -7), y + yOff + len * 0.5, x, y + yOff + len);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.assets.maxAnisotropy || 4;
    tex.needsUpdate = true;
    this._waterTex = tex;

    // 2. Secondary Translucent Foam & Shimmer Overlay Texture
    const sc = document.createElement('canvas');
    sc.width = 256;
    sc.height = 512;
    const sctx = sc.getContext('2d');
    sctx.clearRect(0, 0, 256, 512);

    // Delicate white shoreline foam scalloped edges
    sctx.fillStyle = 'rgba(242, 252, 255, 0.62)';
    for (let y = 0; y < 512; y += 32) {
      sctx.beginPath();
      sctx.ellipse(10, y + 16, 11, 14, 0, 0, Math.PI * 2);
      sctx.fill();
      sctx.beginPath();
      sctx.ellipse(246, y + 16, 11, 14, 0, 0, Math.PI * 2);
      sctx.fill();
    }

    // Crisp sun-sparkle V-ripples across center stream
    sctx.strokeStyle = 'rgba(255, 255, 255, 0.50)';
    sctx.lineWidth = 2.6;
    sctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const rx = 44 + ((i * 71) % 168);
      const ry = (i * 32 + 12) % 512;
      sctx.beginPath();
      sctx.moveTo(rx - 14, ry);
      sctx.lineTo(rx, ry + 11);
      sctx.lineTo(rx + 14, ry);
      sctx.stroke();
    }

    const shim = new THREE.CanvasTexture(sc);
    shim.colorSpace = THREE.SRGBColorSpace;
    shim.wrapS = THREE.ClampToEdgeWrapping;
    shim.wrapT = THREE.RepeatWrapping;
    shim.anisotropy = this.assets.maxAnisotropy || 4;
    shim.needsUpdate = true;
    this._waterShimmerTex = shim;
  }

  _createRiverRibbonGeo(waterCfg, extraHalfWidth = 0, segments = 56, vRepeat = 3.8) {
    const zStart = waterCfg.zMin - 0.36;
    const zEnd = waterCfg.zMax + 0.36;
    const positions = new Float32Array((segments + 1) * 2 * 3);
    const uvs = new Float32Array((segments + 1) * 2 * 2);
    const indices = [];

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const z = zStart + t * (zEnd - zStart);
      const cx = sampleRiverCenterX(z, waterCfg);
      const hw = waterCfg.halfWidth + extraHalfWidth;

      const vIdx = i * 2;
      positions[vIdx * 3] = cx - hw;
      positions[vIdx * 3 + 1] = 0;
      positions[vIdx * 3 + 2] = z;

      positions[(vIdx + 1) * 3] = cx + hw;
      positions[(vIdx + 1) * 3 + 1] = 0;
      positions[(vIdx + 1) * 3 + 2] = z;

      uvs[vIdx * 2] = 0;
      uvs[vIdx * 2 + 1] = t * vRepeat;
      uvs[(vIdx + 1) * 2] = 1;
      uvs[(vIdx + 1) * 2 + 1] = t * vRepeat;

      if (i < segments) {
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        // Counter-clockwise winding facing +Y
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return this._trackDisposable(geo);
  }

  _createBankStripGeo(waterCfg, sideSign, innerOffset, outerOffset, segments = 56) {
    const zStart = waterCfg.zMin - 0.36;
    const zEnd = waterCfg.zMax + 0.36;
    const positions = new Float32Array((segments + 1) * 2 * 3);
    const indices = [];

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const z = zStart + t * (zEnd - zStart);
      const cx = sampleRiverCenterX(z, waterCfg);
      // Gentle origami scalloped bank contour
      const scallop = Math.sin(z * 1.45 + (sideSign > 0 ? 0.9 : 0)) * 0.08;
      const xA = cx + sideSign * (waterCfg.halfWidth + innerOffset);
      const xB = cx + sideSign * (waterCfg.halfWidth + outerOffset + scallop);
      const xLeft = Math.min(xA, xB);
      const xRight = Math.max(xA, xB);

      const vIdx = i * 2;
      positions[vIdx * 3] = xLeft;
      positions[vIdx * 3 + 1] = 0;
      positions[vIdx * 3 + 2] = z;
      positions[(vIdx + 1) * 3] = xRight;
      positions[(vIdx + 1) * 3 + 1] = 0;
      positions[(vIdx + 1) * 3 + 2] = z;

      if (i < segments) {
        const a = vIdx;
        const b = vIdx + 1;
        const c = vIdx + 2;
        const d = vIdx + 3;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return this._trackDisposable(geo);
  }

  _buildOrigamiRiver(mapDef) {
    const waterCfg = mapDef.water;
    const riverGroup = new THREE.Group();
    riverGroup.name = 'OrigamiRiverFeature';
    this._mapGroup.add(riverGroup);

    this._ensureWaterTextures();

    // 1. Layered Cut-Paper Shoreline Banks (outer white-cream cardstock lip + sandy inner step)
    const outerBankMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FAF5E8'),
      roughness: 0.88,
      metalness: 0.0,
    }));
    const sandBankMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color('#DECBA7'),
      roughness: 0.90,
      metalness: 0.0,
    }));
    for (const side of [-1, 1]) {
      const outerGeo = this._createBankStripGeo(waterCfg, side, 0.08, 0.56);
      const outerMesh = new THREE.Mesh(outerGeo, outerBankMat);
      outerMesh.position.y = 0.017;
      outerMesh.receiveShadow = true;
      riverGroup.add(outerMesh);

      const sandGeo = this._createBankStripGeo(waterCfg, side, -0.06, 0.24);
      const sandMesh = new THREE.Mesh(sandGeo, sandBankMat);
      sandMesh.position.y = 0.024;
      sandMesh.receiveShadow = true;
      riverGroup.add(sandMesh);
    }

    // 2. Deep Cerulean Paper Riverbed Base (gives rich depth under translucent top ribbon)
    const deepGeo = this._createRiverRibbonGeo(waterCfg, -0.02, 56, 1.0);
    const deepMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color('#227CA6'),
      roughness: 0.45,
      metalness: 0.04,
    }));
    const deepMesh = new THREE.Mesh(deepGeo, deepMat);
    deepMesh.position.y = 0.028;
    deepMesh.receiveShadow = true;
    riverGroup.add(deepMesh);

    // 3. Glossy Animated Turquoise-Cerulean Water Surface Ribbon
    const surfGeo = this._createRiverRibbonGeo(waterCfg, 0.0, 56, 3.6);
    const surfMat = this._trackDisposable(new THREE.MeshPhysicalMaterial({
      map: this._waterTex,
      color: new THREE.Color('#E8FAFF'),
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.90,
      envMapIntensity: 1.38,
    }));
    const surfMesh = new THREE.Mesh(surfGeo, surfMat);
    surfMesh.name = 'OrigamiRiverWater';
    surfMesh.position.y = 0.040;
    surfMesh.receiveShadow = true;
    surfMesh.renderOrder = 1;
    riverGroup.add(surfMesh);

    // 4. Secondary Animated Sun-Shimmer & Shoreline Foam Layer
    const shimmerGeo = this._createRiverRibbonGeo(waterCfg, -0.04, 56, 4.4);
    const shimmerMat = this._trackDisposable(new THREE.MeshBasicMaterial({
      map: this._waterShimmerTex,
      color: new THREE.Color('#FFFFFF'),
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    }));
    const shimmerMesh = new THREE.Mesh(shimmerGeo, shimmerMat);
    shimmerMesh.position.y = 0.045;
    shimmerMesh.renderOrder = 2;
    riverGroup.add(shimmerMesh);
    this._waterFoamMats.push(shimmerMat);

    // 5. Floating Origami Lily Pads + Tiny Pink / Gold Blossoms along river margins
    const lilySpots = [
      { z: -12.4, side: -1.95, scale: 0.92, blossom: '#F99BB4' },
      { z: -10.8, side: 1.88, scale: 0.80, blossom: '#F8C642' },
      { z: -5.4, side: -2.05, scale: 0.95, blossom: '#F99BB4' },
      { z: -3.2, side: 2.12, scale: 0.78, blossom: null },
      { z: 3.2, side: -2.12, scale: 0.82, blossom: '#F8C642' },
      { z: 5.4, side: 2.05, scale: 0.94, blossom: '#F99BB4' },
      { z: 10.8, side: -1.88, scale: 0.80, blossom: null },
      { z: 12.4, side: 1.95, scale: 0.92, blossom: '#F8C642' },
    ];
    this._buildOrigamiLilyPads(riverGroup, waterCfg, lilySpots);

    // 6. Two Cute Folded White-Paper Boats gently bobbing out of main lanes
    const boatSpecs = [
      { z: -11.4, xOffset: 0.55, yaw: 0.28, accent: PALETTE.RED_PRIMARY, phase: 0.4 },
      { z: 11.4, xOffset: -0.55, yaw: Math.PI - 0.32, accent: PALETTE.BLUE_PRIMARY, phase: 2.3 },
    ];
    for (const bs of boatSpecs) {
      const boat = this._createOrigamiBoat(bs.accent);
      const bx = sampleRiverCenterX(bs.z, waterCfg) + bs.xOffset;
      boat.position.set(bx, 0.056, bs.z);
      boat.rotation.y = bs.yaw;
      riverGroup.add(boat);
      this._waterBoats.push({
        node: boat,
        baseX: bx,
        baseY: 0.056,
        baseZ: bs.z,
        baseYaw: bs.yaw,
        phase: bs.phase,
      });
    }

    // 7. Twin Raised Corrugated-Cardboard & Wooden Dowel Craft Bridges (zero collider!)
    const bridges = mapDef.bridges || [];
    for (let i = 0; i < bridges.length; i++) {
      this._buildCraftBridge(riverGroup, bridges[i], i);
    }
  }

  _buildOrigamiLilyPads(parent, waterCfg, spots) {
    // Faceted notched origami lily pad geometry
    const padGeo = this._trackDisposable(
      new THREE.CylinderGeometry(0.56, 0.58, 0.035, 10, 1, false, 0.32, Math.PI * 2 - 0.64)
    );
    const padMatDark = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color('#4B9A58'),
      roughness: 0.82,
      flatShading: true,
    }));
    const padMatLight = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color('#6BB86B'),
      roughness: 0.80,
      flatShading: true,
    }));
    const petalGeo = this._trackDisposable(new THREE.ConeGeometry(0.11, 0.20, 4));
    const centerGeo = this._trackDisposable(new THREE.OctahedronGeometry(0.08, 0));
    const centerMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFE066'),
      roughness: 0.55,
      flatShading: true,
    }));

    spots.forEach((sp, idx) => {
      const g = new THREE.Group();
      const pad = new THREE.Mesh(padGeo, idx % 2 === 0 ? padMatLight : padMatDark);
      pad.receiveShadow = true;
      pad.castShadow = false;
      g.add(pad);

      if (sp.blossom) {
        const bMat = this._trackDisposable(new THREE.MeshStandardMaterial({
          color: new THREE.Color(sp.blossom),
          roughness: 0.72,
          flatShading: true,
        }));
        for (let p = 0; p < 5; p++) {
          const ang = (p / 5) * Math.PI * 2;
          const pet = new THREE.Mesh(petalGeo, bMat);
          pet.position.set(Math.cos(ang) * 0.11, 0.08, Math.sin(ang) * 0.11);
          pet.rotation.z = -Math.cos(ang) * 0.45;
          pet.rotation.x = Math.sin(ang) * 0.45;
          g.add(pet);
        }
        const core = new THREE.Mesh(centerGeo, centerMat);
        core.position.y = 0.10;
        g.add(core);
      }

      const lx = sampleRiverCenterX(sp.z, waterCfg) + sp.side;
      g.position.set(lx, 0.052, sp.z);
      g.rotation.y = idx * 1.35;
      g.scale.setScalar(sp.scale);
      parent.add(g);

      this._lilyPads.push({
        node: g,
        baseY: 0.052,
        baseYaw: g.rotation.y,
        phase: idx * 0.95,
      });
    });
  }

  _createOrigamiBoat(accentHex) {
    const boat = new THREE.Group();
    boat.name = 'OrigamiPaperBoat';

    const paperMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color(PALETTE.PAPER_WHITE),
      roughness: 0.80,
      metalness: 0.0,
      flatShading: true,
    }));
    const foldCreamMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color('#EFE7D5'),
      roughness: 0.86,
      metalness: 0.0,
      flatShading: true,
    }));
    const accentMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentHex),
      roughness: 0.76,
      flatShading: true,
    }));

    // Faceted origami hull (tapered inverted frustum stretched along Z)
    const hullGeo = this._trackDisposable(new THREE.CylinderGeometry(0.42, 0.28, 0.24, 4));
    hullGeo.rotateY(Math.PI * 0.25);
    hullGeo.scale(0.85, 1.0, 1.85);
    const hull = new THREE.Mesh(hullGeo, paperMat);
    hull.position.y = 0.12;
    hull.castShadow = true;
    hull.receiveShadow = true;
    boat.add(hull);

    // Folded inner deck lip
    const lipGeo = this._trackDisposable(new THREE.BoxGeometry(0.46, 0.06, 0.92));
    const lip = new THREE.Mesh(lipGeo, foldCreamMat);
    lip.position.y = 0.21;
    boat.add(lip);

    // Classic triangular folded center paper sail
    const sailGeo = this._trackDisposable(new THREE.ConeGeometry(0.36, 0.66, 3));
    sailGeo.scale(0.55, 1.0, 1.15);
    const sail = new THREE.Mesh(sailGeo, paperMat);
    sail.position.y = 0.50;
    sail.castShadow = true;
    boat.add(sail);

    // Cute tiny team-colored paper stripe accent near the bow
    const bandGeo = this._trackDisposable(new THREE.BoxGeometry(0.16, 0.14, 0.22));
    const band = new THREE.Mesh(bandGeo, accentMat);
    band.position.set(0, 0.30, 0.26);
    band.rotation.x = 0.28;
    boat.add(band);

    boat.scale.setScalar(1.08);
    return boat;
  }

  _buildCraftBridge(parent, bridge, idx) {
    const { cx, cz, width, depth } = bridge;
    const g = new THREE.Group();
    g.name = `CraftBridge_${idx === 0 ? 'North' : 'South'}`;
    g.position.set(cx, 0, cz);
    parent.add(g);

    const cardAlbedo = this.assets.getTexture('cardboard_albedo.png');
    const cardNormal = this.assets.getTexture('cardboard_normal.png');

    // 1. Soft cast shadow directly on the water surface beneath the bridge
    const shGeo = this._trackDisposable(new THREE.PlaneGeometry(width + 0.35, depth + 0.55));
    shGeo.rotateX(-Math.PI * 0.5);
    const shMat = this._trackDisposable(new THREE.MeshBasicMaterial({
      color: new THREE.Color('#143B52'),
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }));
    const shadow = new THREE.Mesh(shGeo, shMat);
    shadow.position.set(0.18, 0.047, 0.16);
    shadow.renderOrder = 2;
    g.add(shadow);

    // 2. Corrugated Cardboard Under-Deck Beam
    const deckBaseGeo = this._trackDisposable(new THREE.BoxGeometry(width - 0.50, 0.08, depth - 0.12));
    const deckBaseMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color('#A67F55'),
      map: cardAlbedo || null,
      normalMap: cardNormal || null,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.92,
    }));
    const deckBase = new THREE.Mesh(deckBaseGeo, deckBaseMat);
    deckBase.position.y = 0.06;
    deckBase.castShadow = true;
    deckBase.receiveShadow = true;
    g.add(deckBase);

    // 3. Individual Craft-Wood & Corrugated Planks across the dry bridge deck (y = 0.09..0.115)
    const plankCount = 13;
    const spanW = width - 0.68;
    const plankW = spanW / plankCount - 0.06;
    const plankGeo = this._trackDisposable(new THREE.BoxGeometry(plankW, 0.036, depth - 0.06));
    const plankColors = ['#D9B382', '#CFA571', '#DFBE8E'];
    const plankMats = plankColors.map((hex) =>
      this._trackDisposable(new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        map: cardAlbedo || null,
        normalMap: cardNormal || null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.86,
      }))
    );

    for (let p = 0; p < plankCount; p++) {
      const px = -spanW * 0.5 + (p + 0.5) * (spanW / plankCount);
      const plank = new THREE.Mesh(plankGeo, plankMats[p % plankMats.length]);
      plank.position.set(px, 0.105, 0);
      plank.castShadow = true;
      plank.receiveShadow = true;
      g.add(plank);
    }

    // 4. Gently Sloped West & East Entry Ramps + Masking-Tape Anchor Strips
    const rampGeo = this._trackDisposable(new THREE.BoxGeometry(0.68, 0.055, depth - 0.14));
    const tapeGeo = this._trackDisposable(new THREE.BoxGeometry(0.56, 0.012, 0.72));
    const tapeMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color(PALETTE.TAPE),
      roughness: 0.72,
    }));

    for (const endSign of [-1, 1]) {
      const ramp = new THREE.Mesh(rampGeo, plankMats[1]);
      ramp.position.set(endSign * (width * 0.5 - 0.22), 0.052, 0);
      ramp.rotation.z = -endSign * 0.14;
      ramp.receiveShadow = true;
      g.add(ramp);

      // Pair of masking-tape deck strips anchoring each bridge end to the bank
      for (const zSign of [-1, 1]) {
        const tape = new THREE.Mesh(tapeGeo, tapeMat);
        tape.position.set(endSign * (width * 0.5 - 0.06), 0.028, zSign * (depth * 0.30));
        tape.rotation.y = endSign * zSign * 0.22;
        tape.receiveShadow = true;
        g.add(tape);
      }
    }

    // Center cream masking-tape runner strips along the planks (crisp dry-bridge visual cue)
    const runnerGeo = this._trackDisposable(new THREE.BoxGeometry(spanW - 0.4, 0.008, 0.22));
    for (const zSign of [-1, 1]) {
      const runner = new THREE.Mesh(runnerGeo, tapeMat);
      runner.position.set(0, 0.126, zSign * 0.58);
      runner.receiveShadow = true;
      g.add(runner);
    }

    // 5. Side Wooden Dowel Posts & Handrails (purely visual along outer edges, zero collider!)
    const woodMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color(PALETTE.WOOD),
      roughness: 0.76,
    }));
    const bradMat = this._trackDisposable(new THREE.MeshStandardMaterial({
      color: new THREE.Color(PALETTE.GOLD),
      roughness: 0.34,
      metalness: 0.55,
    }));

    const postGeo = this._trackDisposable(new THREE.CylinderGeometry(0.085, 0.095, 0.52, 8));
    const capGeo = this._trackDisposable(new THREE.CylinderGeometry(0.105, 0.105, 0.04, 8));
    const railGeo = this._trackDisposable(new THREE.CylinderGeometry(0.046, 0.046, width - 0.64, 8));
    railGeo.rotateZ(Math.PI * 0.5);

    const postXs = [-3.7, -1.85, 0, 1.85, 3.7];
    for (const zSign of [-1, 1]) {
      const railZ = zSign * (depth * 0.5 - 0.08);
      for (const px of postXs) {
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(px, 0.32, railZ);
        post.castShadow = true;
        g.add(post);

        const cap = new THREE.Mesh(capGeo, bradMat);
        cap.position.set(px, 0.585, railZ);
        g.add(cap);
      }
      const rail = new THREE.Mesh(railGeo, woodMat);
      rail.position.set(0, 0.45, railZ);
      rail.castShadow = true;
      g.add(rail);
    }
  }

  _buildSunlitDustMotes() {
    const count = 42;
    this._dustBasePositions = new Float32Array(count * 3);
    this._dustMeta = [];
    this._dustSprites = [];

    const spriteTex = this._makeRadialHaloTexture([
      [0.0, 'rgba(255, 252, 232, 0.92)'],
      [0.35, 'rgba(255, 242, 196, 0.58)'],
      [0.68, 'rgba(255, 232, 170, 0.28)'],
      [0.88, 'rgba(255, 224, 152, 0.08)'],
      [1.0, 'rgba(255, 220, 145, 0.0)'],
    ]);

    const palette = ['#FFF7D6', '#FFE5A3', '#FCF9F0'];
    const materials = palette.map(
      (hex) =>
        new THREE.SpriteMaterial({
          map: spriteTex,
          color: new THREE.Color(hex),
          transparent: true,
          opacity: 0.58,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
    );

    const group = new THREE.Group();
    group.name = 'SunlitDustMotes';
    this.group.add(group);
    this._dustGroup = group;

    for (let i = 0; i < count; i++) {
      const u = (i * 0.6180339887) % 1;
      const v = (i * 0.3819660113 + 0.17) % 1;
      const h = (i * 0.7548776662 + 0.29) % 1;
      const bx = -20 + u * 40;
      const by = 1.4 + h * 5.8;
      const bz = -13.5 + v * 27;

      this._dustBasePositions[i * 3] = bx;
      this._dustBasePositions[i * 3 + 1] = by;
      this._dustBasePositions[i * 3 + 2] = bz;

      const baseScale = 0.36 + ((i * 0.41) % 1) * 0.42;
      const sprite = new THREE.Sprite(materials[i % materials.length]);
      sprite.position.set(bx, by, bz);
      sprite.scale.set(baseScale, baseScale, 1);
      sprite.renderOrder = 3;
      group.add(sprite);
      this._dustSprites.push(sprite);

      this._dustMeta.push({
        phase: i * 1.37,
        speed: 0.45 + ((i * 0.29) % 1) * 0.5,
        radius: 0.45 + ((i * 0.53) % 1) * 0.7,
        baseScale,
      });
    }
  }

  setQuality(tier) {
    const isEco = tier === 'eco';
    this._quality = isEco ? 'eco' : 'high';

    if (this._dustGroup) {
      this._dustGroup.visible = !isEco;
    }

    for (let i = 0; i < this._baseLights.length; i++) {
      this._baseLights[i].light.visible = !isEco;
    }

    if (this._sunLight && this._sunLight.shadow) {
      const targetSize = isEco ? 1024 : 2048;
      this._sunLight.shadow.radius = isEco ? 1.2 : 1.65;
      if (this._sunLight.shadow.mapSize.width !== targetSize) {
        this._sunLight.shadow.mapSize.width = targetSize;
        this._sunLight.shadow.mapSize.height = targetSize;
        if (this._sunLight.shadow.map) {
          this._sunLight.shadow.map.dispose();
          this._sunLight.shadow.map = null;
        }
      }
    }
  }

  _addContactShadow(x, z, sizeX, sizeZ = sizeX, rotY = 0, yHeight = 0.012, targetParent = this._mapGroup) {
    if (!this._shadowMat) {
      const tex = this.assets.getTexture('contact_shadow.png');
      this._shadowMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
    }
    const mesh = new THREE.Mesh(this._shadowGeo, this._shadowMat);
    mesh.position.set(x, yHeight, z);
    mesh.rotation.y = rotY;
    mesh.scale.set(sizeX, 1, sizeZ);
    mesh.renderOrder = 1;
    (targetParent || this._mapGroup).add(mesh);
    return mesh;
  }

  update(dt) {
    this._time += dt;

    if (this._pinwheelNode) {
      this._pinwheelNode.rotation.y += dt * 1.35;
    }

    // Animated flowing turquoise water ribbon, foam pulse, bobbing boats & lily pads
    if (this._mapDef && this._mapDef.hasWater) {
      if (this._waterTex) {
        this._waterTex.offset.y = (this._waterTex.offset.y - dt * 0.16) % 1;
      }
      if (this._waterShimmerTex) {
        this._waterShimmerTex.offset.y = (this._waterShimmerTex.offset.y - dt * 0.24) % 1;
      }
      for (let i = 0; i < this._waterFoamMats.length; i++) {
        this._waterFoamMats[i].opacity = 0.50 + Math.sin(this._time * 2.2 + i) * 0.09;
      }
      for (let i = 0; i < this._waterBoats.length; i++) {
        const b = this._waterBoats[i];
        b.node.position.y = b.baseY + Math.sin(this._time * 2.4 + b.phase) * 0.032;
        b.node.position.z = b.baseZ + Math.cos(this._time * 0.9 + b.phase) * 0.12;
        b.node.rotation.z = Math.sin(this._time * 2.0 + b.phase * 1.3) * 0.08;
        b.node.rotation.x = Math.cos(this._time * 1.7 + b.phase) * 0.05;
        b.node.rotation.y = b.baseYaw + Math.sin(this._time * 0.8 + b.phase) * 0.10;
      }
      for (let i = 0; i < this._lilyPads.length; i++) {
        const lp = this._lilyPads[i];
        lp.node.position.y = lp.baseY + Math.sin(this._time * 1.9 + lp.phase) * 0.014;
        lp.node.rotation.y = lp.baseYaw + Math.sin(this._time * 0.65 + lp.phase) * 0.09;
      }
    }

    for (let i = 0; i < this._swayTrees.length; i++) {
      const item = this._swayTrees[i];
      item.node.rotation.z = Math.sin(this._time * 1.45 + item.phase) * 0.025;
      item.node.rotation.x = Math.cos(this._time * 1.10 + item.phase * 1.3) * 0.018;
    }

    for (let i = 0; i < this._swayBanners.length; i++) {
      const item = this._swayBanners[i];
      const amp = item.isNorth ? 0.095 : 0.045;
      const sway =
        Math.sin(this._time * 2.15 + item.phase) * amp +
        Math.sin(this._time * 4.05 + item.phase * 1.6) * (amp * 0.28);
      if (item.garland) {
        item.garland.rotation.x = sway;
        item.garland.rotation.z = Math.cos(this._time * 1.45 + item.phase) * 0.018;
      } else {
        item.node.rotation.x = sway * 0.35;
      }
    }

    for (let i = 0; i < this._lanternGlowMats.length; i++) {
      const g = this._lanternGlowMats[i];
      const f = 1.0 + Math.sin(this._time * 6.4 + g.phase) * 0.09 + Math.sin(this._time * 11.7 + g.phase * 1.7) * 0.05;
      g.mat.emissiveIntensity = g.baseIntensity * f;
    }
    for (let i = 0; i < this._lanternHalos.length; i++) {
      const h = this._lanternHalos[i];
      const f = 1.0 + Math.sin(this._time * 6.4 + h.phase) * 0.12 + Math.cos(this._time * 10.3 + h.phase) * 0.06;
      h.mat.opacity = Math.max(0.35, Math.min(0.85, h.baseOpacity * f));
    }
    for (let i = 0; i < this._baseLights.length; i++) {
      const b = this._baseLights[i];
      if (!b.light.visible) continue;
      const f = 1.0 + Math.sin(this._time * 6.4 + b.phase) * 0.08 + Math.sin(this._time * 11.7 + b.phase * 1.7) * 0.04;
      b.light.intensity = b.baseIntensity * f;
    }

    for (let i = 0; i < this._captureRings.length; i++) {
      const s = 1.0 + Math.sin(this._time * 2.6 + i * Math.PI) * 0.035;
      this._captureRings[i].scale.set(s, 0.18, s);
    }

    if (this._dustGroup && this._dustGroup.visible) {
      const base = this._dustBasePositions;
      for (let i = 0; i < this._dustSprites.length; i++) {
        const sp = this._dustSprites[i];
        const m = this._dustMeta[i];
        sp.position.set(
          base[i * 3] + Math.sin(this._time * m.speed * 0.65 + m.phase) * m.radius,
          base[i * 3 + 1] + Math.sin(this._time * m.speed + m.phase * 1.7) * 0.52,
          base[i * 3 + 2] + Math.cos(this._time * m.speed * 0.55 + m.phase * 1.2) * m.radius
        );
        const pulse = 1.0 + Math.sin(this._time * 1.8 + m.phase) * 0.14;
        const sc = m.baseScale * pulse;
        sp.scale.set(sc, sc, 1);
      }
    }
  }
}
