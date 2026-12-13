// Core constants, Paper-Craft Color Palette, 20% slower calibrated gameplay speeds,
// arena coordinates, squad rosters, and superpower configs.

export const Team = Object.freeze({
  RED: 0,
  BLUE: 1,
});

export const Role = Object.freeze({
  STRIKER: 0,
  SUPPORT: 1,
  DEFENDER: 2,
});

export const Difficulty = Object.freeze({
  CHILL: 0,
  STANDARD: 1,
  PRO: 2,
});

export const MatchPhase = Object.freeze({
  TITLE: 0,
  PLAYING: 1,
  PAUSED: 2,
  VICTORY: 3,
});

export const FlagState = Object.freeze({
  AT_BASE: 0,
  CARRIED: 1,
  DROPPED: 2,
});

export const PowerupType = Object.freeze({
  IMMUNITY: 0,
  TWIN_SHOT: 1,
  OBSTACLE_JUMP: 2,
  TURBO: 3,
});

// Arena dimensions & match rules
export const ARENA_HALF_W = 20.4;
export const ARENA_HALF_D = 13.4;
export const WIN_SCORE = 3;
export const MATCH_DURATION = 180.0;

// Calibrated v9 pace: 20% slower movement & paintball speed while preserving arc, range & jump distance
export const BASE_MOVE_SPEED = 4.57;
export const FLAG_CARRY_SPEED_MULT = 0.87;
export const DASH_SPEED = 10.77;
export const DASH_DURATION = 0.36;
export const DASH_COOLDOWN = 3.25;
export const FIRE_COOLDOWN = 0.40;
export const MAX_HP = 100.0;
export const RESPAWN_TIME = 3.5;
export const SPAWN_SHIELD_TIME = 1.2;

export const ACCEL_RATE = 9.52;
export const TURN_RATE = 12.0;
export const DECEL_RATE = 8.16;

export const WATER_SPEED_MULT = 0.55;
export const WATER_DASH_MULT = 0.65;

export const PAINTBALL_SPEED = 14.4;
export const PAINTBALL_UP_VEL = 0.35;
export const PAINTBALL_GRAVITY = 0.95;
export const PAINTBALL_MAX_LIFE = 2.11;
export const PAINTBALL_BALL_RADIUS = 0.16;
export const FIGHTER_HIT_RADIUS = 0.78;
export const FLOOR_IMPACT_Y = 0.14;
export const PAINTBALL_DAMAGE = 20.0;

export const OBSTACLE_JUMP_DURATION = 0.81;
export const OBSTACLE_JUMP_PEAK_Y = 2.65;
export const OBSTACLE_JUMP_SPEED = 7.30;
export const OBSTACLE_JUMP_COOLDOWN = 1.25;
export const TWIN_SHOT_OFFSET = 0.26;
export const TWIN_SHOT_DAMAGE = 18.0;
export const TURBO_SPEED_MULT = 1.30;
export const TURBO_FIRE_RATE_MULT = 1.25;
export const MANUAL_AIM_RAY_MAX_DIST = 18.0;

// Calibrated CPU Difficulty Profiles (distinct speed, fire cadence, damage, accuracy & reaction delay)
export const ENEMY_AI_PROFILES = Object.freeze([
  Object.freeze({
    id: 'CHILL',
    label: 'CHILL',
    shortLabel: 'CHILL',
    desc: 'Relaxed bots • Slow pace • 65% enemy dmg',
    moveSpeedMult: 0.72,
    fireCooldownMult: 2.15,
    damageMult: 0.65,
    engageRange: 10.5,
    aimSpreadRad: 0.32,
    leadMult: 0.05,
    reactionDelay: 0.62,
    burstOnMin: 0.55,
    burstOnMax: 0.90,
    burstOffMin: 0.85,
    burstOffMax: 1.35,
    strafeWeight: 0.15,
    dashRate: 0.15,
    powerupSeekRange: 2.2,
    repathInterval: 0.75,
  }),
  Object.freeze({
    id: 'STANDARD',
    label: 'STANDARD',
    shortLabel: 'STD',
    desc: 'Balanced 3v3 • Fair bots • 80% enemy dmg',
    moveSpeedMult: 0.86,
    fireCooldownMult: 1.50,
    damageMult: 0.80,
    engageRange: 12.8,
    aimSpreadRad: 0.18,
    leadMult: 0.30,
    reactionDelay: 0.36,
    burstOnMin: 0.80,
    burstOnMax: 1.25,
    burstOffMin: 0.55,
    burstOffMax: 0.90,
    strafeWeight: 0.40,
    dashRate: 0.40,
    powerupSeekRange: 4.0,
    repathInterval: 0.50,
  }),
  Object.freeze({
    id: 'PRO',
    label: 'PRO',
    shortLabel: 'PRO',
    desc: 'Sharp tactical bots • Full 100% dmg',
    moveSpeedMult: 0.98,
    fireCooldownMult: 1.10,
    damageMult: 1.00,
    engageRange: 15.2,
    aimSpreadRad: 0.06,
    leadMult: 0.72,
    reactionDelay: 0.14,
    burstOnMin: 1.15,
    burstOnMax: 1.65,
    burstOffMin: 0.25,
    burstOffMax: 0.45,
    strafeWeight: 0.65,
    dashRate: 0.78,
    powerupSeekRange: 6.5,
    repathInterval: 0.34,
  }),
]);

export const ALLY_AI_PROFILE = Object.freeze({
  moveSpeedMult: 0.90,
  fireCooldownMult: 1.35,
  damageMult: 0.85,
  engageRange: 13.5,
  aimSpreadRad: 0.14,
  leadMult: 0.42,
  reactionDelay: 0.28,
  burstOnMin: 0.90,
  burstOnMax: 1.35,
  burstOffMin: 0.45,
  burstOffMax: 0.75,
  strafeWeight: 0.45,
  dashRate: 0.48,
  powerupSeekRange: 4.5,
  repathInterval: 0.44,
});

export function getDifficultyProfile(diff) {
  if (typeof diff === 'string') {
    const key = diff.trim().toUpperCase();
    const byId = ENEMY_AI_PROFILES.find((p) => p.id === key || p.shortLabel === key);
    if (byId) return byId;
  }
  const num = Number(diff);
  if (Number.isFinite(num)) {
    const idx = Math.max(0, Math.min(ENEMY_AI_PROFILES.length - 1, Math.trunc(num)));
    return ENEMY_AI_PROFILES[idx];
  }
  return ENEMY_AI_PROFILES[Difficulty.STANDARD];
}

export const FLAG_PICKUP_RADIUS = 1.65;
export const FLAG_AUTO_RETURN_TIME = 10.0;
export const FLAG_CAPTURE_RADIUS = 2.35;

export const POWERUP_PICKUP_RADIUS = 1.65;
export const POWERUP_INITIAL_DELAY = 2.5;
export const POWERUP_SPAWN_INTERVAL = 8.5;
export const POWERUP_MAX_ACTIVE = 3;

export const POWERUP_INFO = [
  {
    type: PowerupType.IMMUNITY,
    id: 'IMMUNITY',
    hudLabel: 'IMMUNITY',
    badge: 'IMMUNITY',
    duration: 5.0,
    color: '#F5C23B',
  },
  {
    type: PowerupType.TWIN_SHOT,
    id: 'TWIN_SHOT',
    hudLabel: '2x PAINTBALL',
    badge: '2x FIRE',
    duration: 8.0,
    color: '#FF5C4D',
  },
  {
    type: PowerupType.OBSTACLE_JUMP,
    id: 'OBSTACLE_JUMP',
    hudLabel: 'OBSTACLE JUMP',
    badge: 'JUMP',
    duration: 9.0,
    color: '#3CD4A0',
  },
  {
    type: PowerupType.TURBO,
    id: 'TURBO',
    hudLabel: 'TURBO',
    badge: 'TURBO',
    duration: 6.5,
    color: '#36B5FF',
  },
];

export function getPowerupInfo(ptype) {
  const idx = Math.max(0, Math.min(POWERUP_INFO.length - 1, ptype | 0));
  return POWERUP_INFO[idx];
}

// 10 balanced, obstacle-free superpower spawn spots
export const POWERUP_SPAWN_SPOTS = [
  [0.0, 0.0, -10.5],
  [0.0, 0.0, 10.5],
  [0.0, 0.0, -4.4],
  [0.0, 0.0, 4.4],
  [-5.2, 0.0, 0.0],
  [5.2, 0.0, 0.0],
  [-9.6, 0.0, -7.8],
  [9.6, 0.0, 7.8],
  [-9.6, 0.0, 7.8],
  [9.6, 0.0, -7.8],
];

// Deliberate Paper-Craft Color Palette
export const PALETTE = Object.freeze({
  RED_PRIMARY: '#E84A43',
  RED_SECONDARY: '#F79D7E',
  RED_DARK: '#9E2A2B',
  RED_PAINT: '#FF463D',

  BLUE_PRIMARY: '#2E74D6',
  BLUE_SECONDARY: '#6EC1E4',
  BLUE_DARK: '#1D4480',
  BLUE_PAINT: '#2384FF',

  PAPER_CREAM: '#F6EFE0',
  PAPER_WHITE: '#FCF9F2',
  CARDBOARD: '#C59A6B',
  CARDBOARD_DARK: '#936D47',
  TAPE: '#EDE1BC',
  GOLD: '#F2B738',
  DARK_INK: '#2E2C33',
  VISOR: '#172033',
  WOOD: '#D4AF7A',
  FOLIAGE_DARK: '#3B734E',
  FOLIAGE_MID: '#599465',
  FOLIAGE_LIGHT: '#84BA7D',
  ROCK_LIGHT: '#B8B3A6',
  ROCK_DARK: '#8C8982',
  FLOWER: '#F8C642',
});

export function getTeamName(team) {
  return team === Team.RED ? 'CORAL' : 'COBALT';
}

export function getTeamColor(team) {
  return team === Team.RED ? PALETTE.RED_PRIMARY : PALETTE.BLUE_PRIMARY;
}

export function getTeamSecondary(team) {
  return team === Team.RED ? PALETTE.RED_SECONDARY : PALETTE.BLUE_SECONDARY;
}

export function getTeamDark(team) {
  return team === Team.RED ? PALETTE.RED_DARK : PALETTE.BLUE_DARK;
}

export function getTeamPaintColor(team) {
  return team === Team.RED ? PALETTE.RED_PAINT : PALETTE.BLUE_PAINT;
}

export const RED_BASE_POS = [-15.5, 0.0, 0.0];
export const BLUE_BASE_POS = [15.5, 0.0, 0.0];

export const RED_SPAWNS = [
  [-13.8, 0.0, -3.4],
  [-13.8, 0.0, 3.4],
  [-14.6, 0.0, 0.0],
];

export const BLUE_SPAWNS = [
  [13.8, 0.0, -3.4],
  [13.8, 0.0, 3.4],
  [14.6, 0.0, 0.0],
];

export const RED_ROSTER = [
  { role: Role.STRIKER, isPlayer: true, name: 'YOU (Coral)', short: 'YOU' },
  { role: Role.SUPPORT, isPlayer: false, name: 'Pip (Coral)', short: 'Pip' },
  { role: Role.DEFENDER, isPlayer: false, name: 'Bram (Coral)', short: 'Bram' },
];

export const BLUE_ROSTER = [
  { role: Role.STRIKER, isPlayer: false, name: 'Zed (Cobalt)', short: 'Zed' },
  { role: Role.SUPPORT, isPlayer: false, name: 'Nori (Cobalt)', short: 'Nori' },
  { role: Role.DEFENDER, isPlayer: false, name: 'Tuck (Cobalt)', short: 'Tuck' },
];
