import * as THREE from 'three';
import {
  PALETTE,
  Team,
  RED_BASE_POS,
  BLUE_BASE_POS,
  getTeamColor,
} from './constants.js';
import { ArenaGrid } from './arenaGrid.js';

// Builds the sunlit tabletop Paper-Craft Diorama Arena using Blender 4.0 GLB models,
// studio 3-point lighting, walnut desk, green craft cutting mat, 2048x2048 cardstock floor,
// tactical cover, origami trees/bushes, studio props, contact shadows, and floating sunlit dust motes!

export class ArenaScene {
  constructor(scene, assets, physics) {
    this.scene = scene;
    this.assets = assets;
    this.physics = physics;
    this.group = new THREE.Group();
    this.group.name = 'ArenaDiorama';
    this.scene.add(this.group);

    this.arenaGrid = new ArenaGrid();
    this.redBasePos = new THREE.Vector3(...RED_BASE_POS);
    this.blueBasePos = new THREE.Vector3(...BLUE_BASE_POS);

    this._pinwheelNode = null;
    this._swayTrees = [];
    this._swayBanners = [];
    this._captureRings = [];
    this._baseLights = [];
    this._lanternGlowMats = [];
    this._lanternHalos = [];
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

  build() {
    this.physics.clear();
    this.arenaGrid.clear();

    this._setupStudioLighting();
    this._buildCraftTableAndFloor();
    this._buildDioramaTrayAndFences();
    this._buildTabletopStudioProps();
    this._buildTeamBases();
    this._buildTacticalCover();
    this._buildScenicFoliage();
    this._buildSunlitDustMotes();

    return this.arenaGrid;
  }

  _setupStudioLighting() {
    // Warm sunlit tabletop studio background & subtle distance atmosphere
    this.scene.background = new THREE.Color('#D9C3A3');
    this.scene.fog = new THREE.Fog('#DECAA9', 78, 165);

    // 1. Trimmed Cool Sky + Warm Walnut Bounce Hemisphere Light so fold planes & cast shadows pop
    const hemi = new THREE.HemisphereLight('#CCE3FA', '#9A6F47', 0.42);
    hemi.position.set(0, 30, 0);
    this.scene.add(hemi);
    this._hemiLight = hemi;

    // 2. Deepened Warm Golden Sunlit Studio Key Directional Light (2048x2048 PCFSoftShadowMap!)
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

    // 3. Trimmed Cool Studio Sky Fill (keeps fold shadows crisp with subtle cool blue tint)
    const fill = new THREE.DirectionalLight('#9AC8FF', 0.42);
    fill.name = 'CoolFillLight';
    fill.position.set(-20.0, 16.0, -14.0);
    this.scene.add(fill);
    this._fillLight = fill;

    // 4. Warm Back Rim Light (catches crisp white cardstock fold edges)
    const rim = new THREE.DirectionalLight('#FFD699', 0.44);
    rim.name = 'WarmRimLight';
    rim.position.set(0.0, 13.0, -28.0);
    this.scene.add(rim);
    this._rimLight = rim;
  }

  _buildCraftTableAndFloor() {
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

    // 3. Playable 43.2m x 29.2m Layered Cardstock Diorama Floor (2048x2048)
    const groundAlbedo = this.assets.getTexture('arena_ground_albedo.png');
    const paperNormalSrc = this.assets.getTexture('paper_grain_normal.png');
    const paperRoughSrc = this.assets.getTexture('paper_roughness.png');
    const groundNormal = paperNormalSrc ? paperNormalSrc.clone() : null;
    const groundRough = paperRoughSrc ? paperRoughSrc.clone() : null;
    if (groundNormal) {
      groundNormal.repeat.set(20, 14);
      groundNormal.needsUpdate = true;
    }
    if (groundRough) {
      groundRough.repeat.set(16, 11);
      groundRough.needsUpdate = true;
    }

    const floorGeo = new THREE.PlaneGeometry(43.2, 29.2);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = new THREE.MeshStandardMaterial({
      map: groundAlbedo,
      normalMap: groundNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: groundRough,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.38,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.name = 'ArenaFloor';
    floor.position.set(0, 0, 0);
    floor.receiveShadow = true;
    this.group.add(floor);
  }

  _buildDioramaTrayAndFences() {
    // Corrugated Cardboard Diorama Tray
    const tray = this.assets.cloneModel('diorama_tray.glb');
    if (tray) {
      tray.name = 'DioramaTray';
      this.assets.applyPaperMaterials(tray, Team.RED, false);
      this.group.add(tray);
    }

    // Perimeter Paper-Craft Fence Sections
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

    // 1. Giant Hexagonal Yellow Craft Pencil along North-East desk
    const pencil = this.assets.cloneModel('prop_craft_pencil.glb');
    if (pencil) {
      pencil.name = 'StudioCraftPencil';
      pencil.position.set(13.8, -0.67, -18.5);
      pencil.rotation.y = -0.18;
      pencil.scale.setScalar(1.15);
      this.assets.applyStudioPropMaterials(pencil);
      propsRoot.add(pencil);
      this._addContactShadow(13.8, -18.5, 17.5, 2.8, -0.18, -0.655);
    }

    // 2. Giant Masking Tape Rolls (North-West & East desk)
    if (this.assets.hasModel('prop_tape_roll.glb')) {
      const tapeNW = this.assets.cloneModel('prop_tape_roll.glb');
      tapeNW.name = 'StudioTapeRollNW';
      tapeNW.position.set(-18.6, -0.67, -18.8);
      tapeNW.rotation.y = 0.58;
      tapeNW.scale.setScalar(1.12);
      this.assets.applyStudioPropMaterials(tapeNW);
      propsRoot.add(tapeNW);
      this._addContactShadow(-18.6, -18.8, 7.4, 7.4, 0, -0.655);

      const tapeEast = this.assets.cloneModel('prop_tape_roll.glb');
      tapeEast.name = 'StudioTapeRollEast';
      tapeEast.position.set(26.4, -0.71, 6.0);
      tapeEast.rotation.y = 2.45;
      tapeEast.scale.setScalar(0.92);
      this.assets.applyStudioPropMaterials(tapeEast);
      propsRoot.add(tapeEast);
      this._addContactShadow(26.4, 6.0, 6.0, 6.0, 0, -0.695);
    }

    // 3. Giant Wooden/Brass Craft Ruler (18m x 2.65m flanking the West studio desk!)
    if (this.assets.hasModel('prop_craft_ruler.glb')) {
      const ruler = this.assets.cloneModel('prop_craft_ruler.glb');
      ruler.name = 'StudioCraftRuler';
      ruler.position.set(-27.2, -0.67, -1.5);
      ruler.rotation.y = Math.PI * 0.5 - 0.08;
      ruler.scale.setScalar(0.95);
      this.assets.applyStudioPropMaterials(ruler);
      propsRoot.add(ruler);
      this._addContactShadow(-27.2, -1.5, 17.5, 3.0, Math.PI * 0.5 - 0.08, -0.655);
    }

    // 4. Festive Paper Bunting Banners along North tray edge & Team Base ends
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

    // 5. Flanking Coral & Cobalt Acrylic Paint Pots + Resting Wooden Brushes on South-East Craft Desk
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
        this._addContactShadow(spec.x, spec.z, 3.8, 3.8, spec.rotY, -0.705);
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

    const ringGeo = new THREE.TorusGeometry(2.32, 0.10, 10, 36);
    ringGeo.rotateX(Math.PI * 0.5);

    const lanternHaloTex = this._makeRadialHaloTexture([
      [0.0, 'rgba(255, 245, 200, 0.95)'],
      [0.32, 'rgba(255, 204, 96, 0.58)'],
      [0.70, 'rgba(255, 165, 48, 0.18)'],
      [1.0, 'rgba(255, 150, 32, 0.0)'],
    ]);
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

        // Upgrade Blender corner lantern paper cores (mat_flower_accent) to warm glowing emissives
        const lanternCoreMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color('#FFD26B'),
          emissive: new THREE.Color('#FF9F2E'),
          emissiveIntensity: 1.75,
          roughness: 0.40,
          metalness: 0.0,
          envMapIntensity: 0.42,
        });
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

        // Soft glowing additive emissive halo sprites around all 4 corner paper lanterns
        const haloMat = new THREE.SpriteMaterial({
          map: lanternHaloTex,
          color: new THREE.Color('#FFC464'),
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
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

        this.group.add(base);
      }

      // Lightweight warm PointLight illuminating each fort's origami turrets & flag pedestal
      const baseLight = new THREE.PointLight('#FFB347', 2.8, 11.0, 1.7);
      baseLight.name = cfg.team === Team.RED ? 'CoralLanternLight' : 'CobaltLanternLight';
      baseLight.position.set(cfg.pos.x, 2.25, cfg.pos.z);
      baseLight.castShadow = false;
      this.group.add(baseLight);
      this._baseLights.push({
        light: baseLight,
        baseIntensity: 2.8,
        phase: cfg.team * 1.9,
      });

      this._addContactShadow(cfg.pos.x, cfg.pos.z, 4.6, 4.6);

      // Luminous pulsing capture zone ring
      const col = new THREE.Color(getTeamColor(cfg.team));
      const rMat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.65,
        roughness: 0.6,
      });
      const ring = new THREE.Mesh(ringGeo, rMat);
      ring.position.set(cfg.pos.x, 0.04, cfg.pos.z);
      ring.scale.set(1, 0.18, 1);
      ring.castShadow = false;
      this.group.add(ring);
      this._captureRings.push(ring);

      // Solid collision on rear battlement behind pedestal
      const rearDir = cfg.team === Team.RED ? -1 : 1;
      const rearX = cfg.pos.x + rearDir * 1.25;
      const rearZ = cfg.pos.z;
      this.physics.addBoxCollider(rearX, rearZ, 0.95, 2.2, 3.1, 0);
      this.arenaGrid.registerBoxObstacle(rearX, rearZ, 0.55, 1.65, 0, 0.55);
    }
  }

  _buildTacticalCover() {
    // 1. Centerpiece Origami Compass Monument + Spinning Pinwheel at (0, 0, 0)
    const mon = this.assets.cloneModel('center_monument.glb');
    if (mon) {
      mon.name = 'CenterMonument';
      this.assets.applyPaperMaterials(mon, Team.RED, false);
      this.group.add(mon);
      this._pinwheelNode = mon.getObjectByName('PinwheelSpinner') || null;
    }
    this._addContactShadow(0, 0, 4.4, 4.4);
    this.physics.addCylinderCollider(0, 0, 1.62, 2.0);
    this.arenaGrid.registerCircleObstacle(0, 0, 1.62, 0.65);

    // 2. Symmetric Corrugated Cardboard Barricade Walls
    const wallPlacements = [
      [0.0, -7.8, 0.0],
      [0.0, 7.8, Math.PI],
      [-7.6, -4.0, 0.32],
      [-7.6, 4.0, -0.32],
      [7.6, -4.0, -0.32],
      [7.6, 4.0, 0.32],
      [-11.4, 0.0, Math.PI * 0.5],
      [11.4, 0.0, Math.PI * 0.5],
    ];
    for (const [x, z, ry] of wallPlacements) {
      const w = this.assets.cloneModel('cover_cardboard_wall.glb');
      if (w) {
        w.position.set(x, 0, z);
        w.rotation.y = ry;
        this.assets.applyPaperMaterials(w, Team.RED, false);
        this.group.add(w);
      }
      this._addContactShadow(x, z, 3.6, 1.35, ry);
      this.physics.addBoxCollider(x, z, 3.6, 1.6, 0.72, ry);
      this.arenaGrid.registerBoxObstacle(x, z, 1.80, 0.42, ry, 0.68);
    }

    // 3. Stacked Folded Paper Crates
    const cratePlacements = [
      [-6.2, -10.3, 0.25],
      [6.2, -10.3, -0.25],
      [-6.2, 10.3, -0.25],
      [6.2, 10.3, 0.25],
    ];
    for (const [x, z, ry] of cratePlacements) {
      const c = this.assets.cloneModel('cover_paper_crates.glb');
      if (c) {
        c.position.set(x, 0, z);
        c.rotation.y = ry;
        this.assets.applyPaperMaterials(c, Team.RED, false);
        this.group.add(c);
      }
      this._addContactShadow(x, z, 2.9, 2.9);
      this.physics.addBoxCollider(x, z, 2.4, 1.8, 1.7, ry);
      this.arenaGrid.registerBoxObstacle(x, z, 1.22, 0.88, ry, 0.65);
    }

    // 4. Faceted Origami Rock Clusters
    const rockPlacements = [
      [-13.4, -7.2, 0.4],
      [-13.4, 7.2, -0.4],
      [13.4, -7.2, 2.7],
      [13.4, 7.2, -2.7],
    ];
    for (const [x, z, ry] of rockPlacements) {
      const r = this.assets.cloneModel('cover_origami_rock.glb');
      if (r) {
        r.position.set(x, 0, z);
        r.rotation.y = ry;
        this.assets.applyPaperMaterials(r, Team.RED, false);
        this.group.add(r);
      }
      this._addContactShadow(x, z, 3.1, 3.1);
      this.physics.addCylinderCollider(x, z, 1.38, 1.7);
      this.arenaGrid.registerCircleObstacle(x, z, 1.38, 0.65);
    }
  }

  _buildScenicFoliage() {
    const treeSpots = [
      [-19.2, -11.6, 1.15],
      [-16.8, -12.3, 0.92],
      [-19.2, 11.6, 1.10],
      [-16.8, 12.3, 0.88],
      [19.2, -11.6, 1.15],
      [16.8, -12.3, 0.92],
      [19.2, 11.6, 1.10],
      [16.8, 12.3, 0.88],
      [-2.6, -12.4, 1.05],
      [2.6, -12.4, 0.95],
      [-2.6, 12.4, 1.05],
      [2.6, 12.4, 0.95],
      [-10.5, -12.3, 0.85],
      [10.5, -12.3, 0.85],
      [-10.5, 12.3, 0.85],
      [10.5, 12.3, 0.85],
    ];
    treeSpots.forEach(([x, z, sc], idx) => {
      const t = this.assets.cloneModel('prop_origami_tree.glb');
      if (t) {
        t.position.set(x, 0, z);
        t.rotation.y = idx * 1.1;
        t.scale.setScalar(sc);
        this.assets.applyPaperMaterials(t, Team.RED, false);
        this.group.add(t);
        this._swayTrees.push({ node: t, phase: idx * 0.9 });
      }
      this._addContactShadow(x, z, 2.2 * sc, 2.2 * sc);
      this.physics.addCylinderCollider(x, z, 0.65 * sc, 2.5);
      this.arenaGrid.registerCircleObstacle(x, z, 0.72 * sc, 0.55);
    });

    const bushSpots = [
      [-18.6, -8.5], [-18.6, 8.5],
      [18.6, -8.5], [18.6, 8.5],
      [-12.2, -11.8], [12.2, -11.8],
      [-12.2, 11.8], [12.2, 11.8],
      [0.0, -12.5], [0.0, 12.5],
    ];
    bushSpots.forEach(([x, z], idx) => {
      const b = this.assets.cloneModel('prop_paper_bush.glb');
      if (b) {
        b.position.set(x, 0, z);
        b.rotation.y = idx * 1.7;
        const sc = 0.90 + ((idx * 37) % 25) * 0.01;
        b.scale.setScalar(sc);
        this.assets.applyPaperMaterials(b, Team.RED, false);
        this.group.add(b);
        this._swayTrees.push({ node: b, phase: idx * 1.3 + 2.0 });
      }
      this._addContactShadow(x, z, 1.6, 1.6);
    });
  }

  _buildSunlitDustMotes() {
    const count = 42;
    this._dustBasePositions = new Float32Array(count * 3);
    this._dustMeta = [];
    this._dustSprites = [];

    // Soft circular sunlit bokeh sprite texture (smooth radial bokeh disc + halo)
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

  _addContactShadow(x, z, sizeX, sizeZ = sizeX, rotY = 0, yHeight = 0.012) {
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
    this.group.add(mesh);
    return mesh;
  }

  update(dt) {
    this._time += dt;

    if (this._pinwheelNode) {
      this._pinwheelNode.rotation.y += dt * 1.35;
    }

    for (let i = 0; i < this._swayTrees.length; i++) {
      const item = this._swayTrees[i];
      item.node.rotation.z = Math.sin(this._time * 1.45 + item.phase) * 0.025;
      item.node.rotation.x = Math.cos(this._time * 1.10 + item.phase * 1.3) * 0.018;
    }

    // Gentle wind-sway on North bunting banners (and subtle breeze on side banners)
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

    // Gentle warm lantern flicker on Coral & Cobalt forts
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
