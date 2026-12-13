import { POWERUP_SPAWN_SPOTS } from './constants.js';

// Handcrafted Paper-Craft Map Definitions for Capture the Flag v9:
// 1. courtyard — Studio Courtyard (Classic sunlit arena with center pinwheel)
// 2. river     — Origami River (Turquoise paper-craft stream slowing movement + twin bridges)
// 3. fortress  — Cardboard Fortress (Twin inner crate bastions + angled kraft ramparts)
// 4. grove     — Pinewood Grove (Lush sage-meadow origami forest glade + mossy boulders)
//
// All 4 maps preserve RED_BASE_POS = [-15.5, 0, 0], BLUE_BASE_POS = [15.5, 0, 0],
// and clear spawn corridors around x = ±13.5..±15.0, z = -4..+4.

export const DEFAULT_MAP_ID = 'courtyard';

export const RIVER_WATER_CONFIG = Object.freeze({
  type: 'river',
  amp: 1.35,
  freq: 0.22,
  halfWidth: 3.2,
  zMin: -13.8,
  zMax: 13.8,
});

export function sampleRiverCenterX(z, waterCfg = RIVER_WATER_CONFIG) {
  return Math.sin(z * waterCfg.freq) * waterCfg.amp;
}

const NORTH_BRIDGE_Z = -8.4;
const SOUTH_BRIDGE_Z = 8.4;

export const MAP_LIST = [
  {
    id: 'courtyard',
    name: 'COURTYARD',
    fullName: 'Studio Courtyard',
    subtitle: 'Classic sunlit tabletop arena with center pinwheel',
    badge: 'CLASSIC',
    hasWater: false,
    floorStyle: 'courtyard',
    hasCenterMonument: true,
    water: null,
    bridges: [],
    lighting: {
      background: '#D9C3A3',
      fog: '#DECAA9',
      hemiSky: '#CCE3FA',
      hemiGround: '#9A6F47',
      hemiIntensity: 0.42,
      sunColor: '#FFE6BC',
      sunIntensity: 2.45,
      fillColor: '#9AC8FF',
      fillIntensity: 0.42,
      rimColor: '#FFD699',
      rimIntensity: 0.44,
    },
    walls: [
      [0.0, -7.8, 0.0],
      [0.0, 7.8, Math.PI],
      [-7.6, -4.0, 0.32],
      [-7.6, 4.0, -0.32],
      [7.6, -4.0, -0.32],
      [7.6, 4.0, 0.32],
      [-11.4, 0.0, Math.PI * 0.5],
      [11.4, 0.0, Math.PI * 0.5],
    ],
    crates: [
      [-6.2, -10.3, 0.25],
      [6.2, -10.3, -0.25],
      [-6.2, 10.3, -0.25],
      [6.2, 10.3, 0.25],
    ],
    rocks: [
      [-13.4, -7.2, 0.4],
      [-13.4, 7.2, -0.4],
      [13.4, -7.2, 2.7],
      [13.4, 7.2, -2.7],
    ],
    trees: [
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
    ],
    bushes: [
      [-18.6, -8.5], [-18.6, 8.5],
      [18.6, -8.5], [18.6, 8.5],
      [-12.2, -11.8], [12.2, -11.8],
      [-12.2, 11.8], [12.2, 11.8],
      [0.0, -12.5], [0.0, 12.5],
    ],
    powerupSpots: POWERUP_SPAWN_SPOTS.map((p) => [...p]),
  },

  {
    id: 'river',
    name: 'RIVER',
    fullName: 'Origami River',
    subtitle: 'Wade slowly through the turquoise river or cross twin bridges',
    badge: 'WATER',
    hasWater: true,
    floorStyle: 'river',
    hasCenterMonument: false,
    water: { ...RIVER_WATER_CONFIG },
    bridges: [
      {
        cx: sampleRiverCenterX(NORTH_BRIDGE_Z, RIVER_WATER_CONFIG),
        cz: NORTH_BRIDGE_Z,
        width: 8.6,
        depth: 3.0,
      },
      {
        cx: sampleRiverCenterX(SOUTH_BRIDGE_Z, RIVER_WATER_CONFIG),
        cz: SOUTH_BRIDGE_Z,
        width: 8.6,
        depth: 3.0,
      },
    ],
    lighting: {
      background: '#C8DDD8',
      fog: '#D2E4E0',
      hemiSky: '#C4F0FF',
      hemiGround: '#8B7958',
      hemiIntensity: 0.48,
      sunColor: '#FFF3D4',
      sunIntensity: 2.42,
      fillColor: '#7ED4FF',
      fillIntensity: 0.50,
      rimColor: '#FFE1AD',
      rimIntensity: 0.42,
    },
    walls: [
      [-8.4, -3.5, 0.38],
      [-8.4, 3.5, -0.38],
      [8.4, -3.5, -0.38],
      [8.4, 3.5, 0.38],
      [-11.5, 0.0, Math.PI * 0.5],
      [11.5, 0.0, Math.PI * 0.5],
    ],
    crates: [
      [-8.6, -10.9, 0.22],
      [8.6, -10.9, -0.22],
      [-8.6, 10.9, -0.22],
      [8.6, 10.9, 0.22],
    ],
    rocks: [
      [-13.8, -7.8, 0.5],
      [-13.8, 7.8, -0.5],
      [13.8, -7.8, 2.6],
      [13.8, 7.8, -2.6],
    ],
    trees: [
      [-19.2, -11.6, 1.15],
      [-16.8, -12.3, 0.92],
      [-19.2, 11.6, 1.10],
      [-16.8, 12.3, 0.88],
      [19.2, -11.6, 1.15],
      [16.8, -12.3, 0.92],
      [19.2, 11.6, 1.10],
      [16.8, 12.3, 0.88],
      [-6.8, -12.4, 1.02],
      [6.8, -12.4, 0.96],
      [-6.8, 12.4, 0.96],
      [6.8, 12.4, 1.02],
      [-11.6, -12.3, 0.86],
      [11.6, -12.3, 0.86],
      [-11.6, 12.3, 0.86],
      [11.6, 12.3, 0.86],
    ],
    bushes: [
      [-18.6, -8.5], [-18.6, 8.5],
      [18.6, -8.5], [18.6, 8.5],
      [-13.2, -11.8], [13.2, -11.8],
      [-13.2, 11.8], [13.2, 11.8],
      [-5.6, -4.6], [5.6, 4.6],
      [-5.6, 4.6], [5.6, -4.6],
    ],
    // Kept clear of (0,0), (0,-8.4), (0,8.4), and (-10,0) as well as all obstacles & spawns
    powerupSpots: [
      [-0.8, 0.0, -4.0],
      [0.8, 0.0, 4.0],
      [-6.6, 0.0, -8.4],
      [6.6, 0.0, 8.4],
      [-6.6, 0.0, 8.4],
      [6.6, 0.0, -8.4],
      [-5.6, 0.0, 0.0],
      [5.6, 0.0, 0.0],
      [-10.4, 0.0, -6.2],
      [10.4, 0.0, 6.2],
    ],
  },

  {
    id: 'fortress',
    name: 'FORTRESS',
    fullName: 'Cardboard Fortress',
    subtitle: 'Layered kraft ramparts and tight citadel flanking lanes',
    badge: 'SIEGE',
    hasWater: false,
    floorStyle: 'fortress',
    hasCenterMonument: false,
    water: null,
    bridges: [],
    lighting: {
      background: '#D8B794',
      fog: '#DFC19F',
      hemiSky: '#F2D2B4',
      hemiGround: '#8C5A34',
      hemiIntensity: 0.40,
      sunColor: '#FFD79B',
      sunIntensity: 2.54,
      fillColor: '#A8BCE0',
      fillIntensity: 0.36,
      rimColor: '#FFBD73',
      rimIntensity: 0.52,
    },
    walls: [
      // Outer North & South siege parapets
      [0.0, -10.8, 0.0],
      [0.0, 10.8, Math.PI],
      // Angled mid-wing cardboard ramparts framing the central courtyard
      [-5.4, -7.2, -0.26],
      [5.4, -7.2, 0.26],
      [-5.4, 7.2, 0.26],
      [5.4, 7.2, -0.26],
      // Diagonal choke walls guarding each base approach (wide central gatehouse)
      [-10.4, -4.7, 0.54],
      [-10.4, 4.7, -0.54],
      [10.4, -4.7, -0.54],
      [10.4, 4.7, 0.54],
    ],
    crates: [
      // Twin inner stacked-crate citadel bastions flanking open center courtyard
      [0.0, -4.4, 0.0],
      [0.0, 4.4, Math.PI],
      // Outer flank supply stacks
      [-11.8, -9.8, 0.20],
      [11.8, -9.8, -0.20],
      [-11.8, 9.8, -0.20],
      [11.8, 9.8, 0.20],
    ],
    rocks: [
      [-16.4, -7.8, 0.4],
      [-16.4, 7.8, -0.4],
      [16.4, -7.8, 2.7],
      [16.4, 7.8, -2.7],
    ],
    trees: [
      [-19.2, -11.6, 1.06],
      [-19.2, 11.6, 1.06],
      [19.2, -11.6, 1.06],
      [19.2, 11.6, 1.06],
      [-7.6, -12.3, 0.88],
      [7.6, -12.3, 0.88],
      [-7.6, 12.3, 0.88],
      [7.6, 12.3, 0.88],
    ],
    bushes: [
      [-18.6, -9.2], [-18.6, 9.2],
      [18.6, -9.2], [18.6, 9.2],
      [-15.4, -11.8], [15.4, -11.8],
      [-15.4, 11.8], [15.4, 11.8],
    ],
    powerupSpots: [
      [0.0, 0.0, 0.0],
      [0.0, 0.0, -7.8],
      [0.0, 0.0, 7.8],
      [-5.2, 0.0, 0.0],
      [5.2, 0.0, 0.0],
      [-5.2, 0.0, -10.8],
      [5.2, 0.0, 10.8],
      [-5.2, 0.0, 10.8],
      [5.2, 0.0, -10.8],
      [-10.2, 0.0, 0.0],
      [10.2, 0.0, 0.0],
    ],
  },

  {
    id: 'grove',
    name: 'GROVE',
    fullName: 'Pinewood Grove',
    subtitle: 'Winding origami pine glades and mossy boulder ambushes',
    badge: 'FOREST',
    hasWater: false,
    floorStyle: 'grove',
    hasCenterMonument: false,
    water: null,
    bridges: [],
    lighting: {
      background: '#C4D5BC',
      fog: '#CDDDC6',
      hemiSky: '#CBEAC8',
      hemiGround: '#6F6B46',
      hemiIntensity: 0.46,
      sunColor: '#F8F0C6',
      sunIntensity: 2.38,
      fillColor: '#8ED4A8',
      fillIntensity: 0.46,
      rimColor: '#E5E8A8',
      rimIntensity: 0.44,
    },
    walls: [
      // Diagonal blind walls creating rich ambush sightlines across glades
      [-6.8, -3.6, 0.62],
      [6.8, 3.6, 0.62],
      [-2.8, -6.8, -0.34],
      [2.8, 6.8, -0.34],
      [-11.2, 0.6, 1.38],
      [11.2, -0.6, 1.38],
    ],
    crates: [
      [4.8, -9.8, 0.36],
      [-4.8, 9.8, 0.36],
    ],
    rocks: [
      // Central rock-and-pine sanctuary boulder
      [0.0, 0.0, 0.40],
      // Staggered mossy glade boulders
      [-6.4, 3.8, 0.90],
      [6.4, -3.8, -2.20],
      [-12.2, -8.6, 0.30],
      [12.2, 8.6, 2.80],
      [-12.2, 8.6, -0.50],
      [12.2, -8.6, -2.60],
    ],
    trees: [
      // Central sanctuary framing pines
      [-2.1, -1.9, 1.04],
      [2.1, 1.9, 1.04],
      // Staggered interior origami pine groves
      [-6.8, -8.4, 1.12],
      [6.8, 8.4, 1.12],
      [-6.8, 8.4, 1.02],
      [6.8, -8.4, 1.02],
      [-9.8, -5.8, 1.00],
      [9.8, 5.8, 1.00],
      [-10.6, 5.6, 0.95],
      [10.6, -5.6, 0.95],
      [0.0, -9.6, 1.14],
      [0.0, 9.6, 1.14],
      // Lush perimeter forest framing
      [-19.0, -11.5, 1.22],
      [-16.4, -12.1, 1.02],
      [-13.6, -12.2, 0.92],
      [-19.0, 11.5, 1.18],
      [-16.4, 12.1, 0.98],
      [-13.6, 12.2, 0.90],
      [19.0, -11.5, 1.22],
      [16.4, -12.1, 1.02],
      [13.6, -12.2, 0.92],
      [19.0, 11.5, 1.18],
      [16.4, 12.1, 0.98],
      [13.6, 12.2, 0.90],
      [-4.2, -12.3, 1.10],
      [4.2, -12.3, 1.04],
      [-4.2, 12.3, 1.04],
      [4.2, 12.3, 1.10],
      [-19.2, -6.4, 0.95],
      [-19.2, 6.4, 0.95],
      [19.2, -6.4, 0.95],
      [19.2, 6.4, 0.95],
    ],
    bushes: [
      [-1.6, 1.4], [1.6, -1.4],
      [-7.9, -7.2], [7.9, 7.2],
      [-7.8, 7.2], [7.8, -7.2],
      [-18.2, -8.8], [-18.2, 8.8],
      [18.2, -8.8], [18.2, 8.8],
      [-10.4, -11.5], [10.4, -11.5],
      [-10.4, 11.5], [10.4, 11.5],
      [-1.6, -11.8], [1.6, 11.8],
      [-14.6, -6.8], [14.6, 6.8],
    ],
    powerupSpots: [
      [0.0, 0.0, -4.8],
      [0.0, 0.0, 4.8],
      [-4.6, 0.0, 0.0],
      [4.6, 0.0, 0.0],
      [-3.4, 0.0, -10.2],
      [3.4, 0.0, 10.2],
      [-8.4, 0.0, -0.4],
      [8.4, 0.0, 0.4],
      [-9.2, 0.0, 9.6],
      [9.2, 0.0, -9.6],
    ],
  },
];

export function getMapDef(mapId) {
  if (typeof mapId === 'string') {
    const found = MAP_LIST.find((m) => m.id === mapId);
    if (found) return found;
  }
  return MAP_LIST[0];
}
