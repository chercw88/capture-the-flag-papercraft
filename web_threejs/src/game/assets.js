import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  PALETTE,
  Team,
  getTeamColor,
  getTeamSecondary,
  getTeamDark,
  getTeamPaintColor,
} from './constants.js';

const CORE_MODELS = [
  'fighter_papercraft.glb',
  'diorama_tray.glb',
  'flag_base.glb',
  'flag_entity.glb',
  'cover_cardboard_wall.glb',
  'cover_paper_crates.glb',
  'cover_origami_rock.glb',
  'center_monument.glb',
  'prop_origami_tree.glb',
  'prop_paper_bush.glb',
  'prop_fence_section.glb',
  'prop_craft_pencil.glb',
  'prop_tape_roll.glb',
  'prop_bunting_banner.glb',
  'prop_powerup_star.glb',
];

const OPTIONAL_MODELS = ['prop_craft_ruler.glb', 'prop_paint_pot.glb'];

const CORE_TEXTURES = [
  { name: 'arena_ground_albedo.png', srgb: true, repeat: false },
  { name: 'craft_table_albedo.png', srgb: true, repeat: true },
  { name: 'craft_table_normal.png', srgb: false, repeat: true },
  { name: 'craft_cutting_mat_albedo.png', srgb: true, repeat: false },
  { name: 'paper_grain_albedo.png', srgb: true, repeat: true },
  { name: 'paper_grain_normal.png', srgb: false, repeat: true },
  { name: 'cardboard_albedo.png', srgb: true, repeat: true },
  { name: 'cardboard_normal.png', srgb: false, repeat: true },
  { name: 'contact_shadow.png', srgb: true, repeat: false },
  { name: 'paint_splat_0.png', srgb: true, repeat: false },
  { name: 'paint_splat_1.png', srgb: true, repeat: false },
  { name: 'paint_splat_2.png', srgb: true, repeat: false },
];

const OPTIONAL_TEXTURES = [
  { name: 'paper_roughness.png', srgb: false, repeat: true },
];

export class AssetStore {
  constructor() {
    this.models = new Map();
    this.textures = new Map();
    this.manifest = { models: [], textures: [] };
    this._sharedMatCache = new Map();
    this._studioMatCache = new Map();
    this.maxAnisotropy = 4;
  }

  async loadAll(renderer, onProgress) {
    this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const gltfLoader = new GLTFLoader();
    const texLoader = new THREE.TextureLoader();

    // Load build-time manifest to avoid 404s on optional upgraded assets
    try {
      const res = await fetch('./assets/manifest.json');
      if (res.ok) {
        this.manifest = await res.json();
      }
    } catch {
      this.manifest = { models: [], textures: [] };
    }

    const availableModels = new Set(this.manifest.models || []);
    const availableTextures = new Set(this.manifest.textures || []);

    const modelList = [
      ...CORE_MODELS,
      ...OPTIONAL_MODELS.filter((m) => availableModels.size === 0 || availableModels.has(m)),
    ];
    const texList = [
      ...CORE_TEXTURES,
      ...OPTIONAL_TEXTURES.filter((t) => availableTextures.has(t.name)),
    ];

    const total = modelList.length + texList.length;
    let done = 0;
    const report = (label) => {
      done++;
      if (onProgress) onProgress(done, total, label);
    };

    const texPromises = texList.map(
      (cfg) =>
        new Promise((resolve) => {
          texLoader.load(
            `./assets/textures/${cfg.name}`,
            (tex) => {
              tex.colorSpace = cfg.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
              tex.anisotropy = this.maxAnisotropy;
              if (cfg.repeat) {
                tex.wrapS = THREE.RepeatWrapping;
                tex.wrapT = THREE.RepeatWrapping;
              } else {
                tex.wrapS = THREE.ClampToEdgeWrapping;
                tex.wrapT = THREE.ClampToEdgeWrapping;
              }
              tex.needsUpdate = true;
              this.textures.set(cfg.name, tex);
              report(`Texture: ${cfg.name}`);
              resolve();
            },
            undefined,
            () => {
              report(`Skipped: ${cfg.name}`);
              resolve();
            }
          );
        })
    );

    const modelPromises = modelList.map(
      (fname) =>
        new Promise((resolve) => {
          gltfLoader.load(
            `./assets/models/${fname}`,
            (gltf) => {
              this.models.set(fname, gltf.scene);
              report(`Model: ${fname}`);
              resolve();
            },
            undefined,
            () => {
              report(`Skipped: ${fname}`);
              resolve();
            }
          );
        })
    );

    await Promise.all([...texPromises, ...modelPromises]);
  }

  getTexture(name) {
    return this.textures.get(name) || null;
  }

  hasModel(name) {
    return this.models.has(name);
  }

  cloneModel(name) {
    const src = this.models.get(name);
    if (!src) return null;
    return cloneSkeleton(src);
  }

  getLoadedModelNames() {
    return Array.from(this.models.keys()).sort();
  }

  /**
   * Creates or fetches a studio-grade PBR paper-craft material for a Blender material slot.
   * When unique=true (used on Fighters), returns a fresh material instance with dynamic
   * hit-flash & enemy wet-paint stain shader uniforms attached via userData.paperFx!
   */
  makePaperMaterial(slotName, team = Team.RED, unique = false) {
    const cleanSlot = (slotName || 'mat_paper_cream').split('.')[0];
    const cacheKey = `${cleanSlot}_${team}`;
    if (!unique && this._sharedMatCache.has(cacheKey)) {
      return this._sharedMatCache.get(cacheKey);
    }

    const paperAlbedo = this.getTexture('paper_grain_albedo.png');
    const paperNormal = this.getTexture('paper_grain_normal.png');
    const paperRough = this.getTexture('paper_roughness.png');
    const cardAlbedo = this.getTexture('cardboard_albedo.png');
    const cardNormal = this.getTexture('cardboard_normal.png');

    let colorHex = PALETTE.PAPER_CREAM;
    let roughness = 0.88;
    let metalness = 0.0;
    let normalScale = 0.42;
    let useCardboard = false;
    let usePaperTex = true;
    let isPhysical = false;
    let clearcoat = 0.0;
    let clearcoatRoughness = 0.1;
    let envMapIntensity = 0.38;

    switch (cleanSlot) {
      case 'mat_team_primary':
        colorHex = getTeamColor(team);
        roughness = 0.84;
        normalScale = 0.44;
        envMapIntensity = 0.40;
        break;
      case 'mat_team_secondary':
        colorHex = getTeamSecondary(team);
        roughness = 0.86;
        break;
      case 'mat_team_dark':
        colorHex = getTeamDark(team);
        roughness = 0.88;
        break;
      case 'mat_paper_cream':
        colorHex = PALETTE.PAPER_CREAM;
        roughness = 0.88;
        break;
      case 'mat_paper_white':
        colorHex = PALETTE.PAPER_WHITE;
        roughness = 0.85;
        normalScale = 0.28;
        break;
      case 'mat_cardboard':
        colorHex = '#DFC7A9';
        useCardboard = true;
        roughness = 0.94;
        normalScale = 0.78;
        envMapIntensity = 0.35;
        break;
      case 'mat_cardboard_dark':
        colorHex = '#A88968';
        useCardboard = true;
        roughness = 0.95;
        normalScale = 0.80;
        envMapIntensity = 0.32;
        break;
      case 'mat_tape':
        colorHex = PALETTE.TAPE;
        roughness = 0.72;
        normalScale = 0.24;
        break;
      case 'mat_gold':
        colorHex = PALETTE.GOLD;
        roughness = 0.34;
        metalness = 0.56;
        normalScale = 0.16;
        envMapIntensity = 1.25;
        break;
      case 'mat_dark_ink':
        colorHex = PALETTE.DARK_INK;
        roughness = 0.68;
        normalScale = 0.22;
        break;
      case 'mat_visor_glass':
        colorHex = PALETTE.VISOR;
        isPhysical = true;
        roughness = 0.10;
        metalness = 0.18;
        clearcoat = 1.0;
        clearcoatRoughness = 0.06;
        usePaperTex = false;
        normalScale = 0.0;
        envMapIntensity = 1.65;
        break;
      case 'mat_wood_dowel':
        colorHex = PALETTE.WOOD;
        roughness = 0.78;
        normalScale = 0.36;
        break;
      case 'mat_foliage_dark':
        colorHex = PALETTE.FOLIAGE_DARK;
        roughness = 0.88;
        break;
      case 'mat_foliage_mid':
        colorHex = PALETTE.FOLIAGE_MID;
        roughness = 0.86;
        break;
      case 'mat_foliage_light':
        colorHex = PALETTE.FOLIAGE_LIGHT;
        roughness = 0.84;
        break;
      case 'mat_rock_light':
        colorHex = PALETTE.ROCK_LIGHT;
        roughness = 0.90;
        break;
      case 'mat_rock_dark':
        colorHex = PALETTE.ROCK_DARK;
        roughness = 0.92;
        break;
      case 'mat_paint_glossy':
        colorHex = getTeamPaintColor(team);
        isPhysical = true;
        roughness = 0.10;
        metalness = 0.04;
        clearcoat = 1.0;
        clearcoatRoughness = 0.04;
        usePaperTex = false;
        normalScale = 0.0;
        envMapIntensity = 1.48;
        break;
      case 'mat_flower_accent':
        colorHex = PALETTE.FLOWER;
        roughness = 0.82;
        break;
      default:
        colorHex = PALETTE.PAPER_CREAM;
        break;
    }

    const params = {
      color: new THREE.Color(colorHex),
      roughness,
      metalness,
      envMapIntensity,
    };

    if (useCardboard) {
      if (cardAlbedo) params.map = cardAlbedo;
      if (cardNormal) {
        params.normalMap = cardNormal;
        params.normalScale = new THREE.Vector2(normalScale, normalScale);
      }
      if (paperRough) params.roughnessMap = paperRough;
    } else if (usePaperTex) {
      if (paperAlbedo) params.map = paperAlbedo;
      if (paperNormal && normalScale > 0) {
        params.normalMap = paperNormal;
        params.normalScale = new THREE.Vector2(normalScale, normalScale);
      }
      if (paperRough && metalness < 0.2) {
        params.roughnessMap = paperRough;
      }
    }

    let mat;
    if (isPhysical) {
      mat = new THREE.MeshPhysicalMaterial({
        ...params,
        clearcoat,
        clearcoatRoughness,
        reflectivity: 0.92,
      });
    } else {
      mat = new THREE.MeshStandardMaterial(params);
    }

    mat.name = cleanSlot;

    if (unique) {
      const stainCol = new THREE.Color(getTeamPaintColor(1 - team));
      const baseCol = new THREE.Color(colorHex);
      mat.userData.paperFx = {
        baseColor: baseCol,
        stainColor: stainCol,
        baseRoughness: roughness,
        hitFlash: 0,
        paintStain: 0,
      };
    } else {
      this._sharedMatCache.set(cacheKey, mat);
    }
    return mat;
  }

  /**
   * Studio prop material palette (Giant Craft Pencil, Masking Tape, Bunting Banners, Craft Ruler).
   */
  makeStudioPropMaterial(slotName) {
    const cleanSlot = (slotName || 'mat_paper_cream').split('.')[0];
    if (this._studioMatCache.has(cleanSlot)) {
      return this._studioMatCache.get(cleanSlot);
    }

    const specs = {
      mat_pencil_yellow: { col: '#EAB526', rough: 0.44, metal: 0.02, nrm: 0.20, env: 0.85 },
      mat_pencil_pink: { col: '#E38890', rough: 0.90, metal: 0.0, nrm: 0.44, env: 0.38 },
      mat_pencil_ferrule: { col: '#D8AE48', rough: 0.30, metal: 0.68, nrm: 0.14, env: 1.35 },
      mat_pencil_wood: { col: '#D9B182', rough: 0.84, metal: 0.0, nrm: 0.46, env: 0.44 },
      mat_bunting_coral: { col: PALETTE.RED_PRIMARY, rough: 0.86, metal: 0.0, nrm: 0.44, env: 0.38 },
      mat_bunting_cobalt: { col: PALETTE.BLUE_PRIMARY, rough: 0.86, metal: 0.0, nrm: 0.44, env: 0.38 },
      mat_bunting_string: { col: '#9E8464', rough: 0.92, metal: 0.0, nrm: 0.38, env: 0.36 },
      mat_ruler_wood: { col: '#CFA068', rough: 0.62, metal: 0.0, nrm: 0.36, env: 0.48 },
      mat_ruler_brass: { col: '#DFB64C', rough: 0.28, metal: 0.72, nrm: 0.12, env: 1.40 },
      mat_ruler_ink: { col: '#2C282C', rough: 0.70, metal: 0.0, nrm: 0.15, env: 0.38 },
    };

    const spec = specs[cleanSlot];
    if (spec) {
      const paperAlbedo = this.getTexture('paper_grain_albedo.png');
      const paperNormal = this.getTexture('paper_grain_normal.png');
      const paperRough = this.getTexture('paper_roughness.png');
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(spec.col),
        roughness: spec.rough,
        metalness: spec.metal,
        envMapIntensity: spec.env,
        map: spec.metal < 0.3 ? paperAlbedo : null,
        normalMap: paperNormal,
        normalScale: new THREE.Vector2(spec.nrm, spec.nrm),
        roughnessMap: spec.metal < 0.3 ? paperRough : null,
      });
      this._studioMatCache.set(cleanSlot, mat);
      return mat;
    }

    const fallback = this.makePaperMaterial(cleanSlot, Team.RED, false);
    this._studioMatCache.set(cleanSlot, fallback);
    return fallback;
  }

  /**
   * Walks an imported Blender GLB hierarchy, enables crisp shadows, and upgrades every
   * mesh surface to our studio PBR paper/cardboard/clearcoat materials.
   */
  applyPaperMaterials(root, team = Team.RED, unique = false) {
    const matsOut = [];
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => {
          const nm = (m && m.name) ? m.name.split('.')[0] : 'mat_paper_cream';
          const pmat = this.makePaperMaterial(nm, team, unique);
          matsOut.push(pmat);
          return pmat;
        });
      } else {
        const nm = (obj.material && obj.material.name) ? obj.material.name.split('.')[0] : 'mat_paper_cream';
        const pmat = this.makePaperMaterial(nm, team, unique);
        obj.material = pmat;
        matsOut.push(pmat);
      }
    });
    return matsOut;
  }

  applyStudioPropMaterials(root) {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => {
          const nm = (m && m.name) ? m.name.split('.')[0] : 'mat_paper_cream';
          return this.makeStudioPropMaterial(nm);
        });
      } else {
        const nm = (obj.material && obj.material.name) ? obj.material.name.split('.')[0] : 'mat_paper_cream';
        obj.material = this.makeStudioPropMaterial(nm);
      }
    });
  }
}
