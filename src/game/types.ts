export type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type CharacterId = 'strider' | 'solaris' | 'vespera';

export interface CharacterConfig {
  id: CharacterId;
  name: string;
  subtitle: string;
  abilitySummary: string;
  unlockMeters: number;
  suitColor: string;
  accentColor: string;
  scarfColor: string;
  trailColor: string;
  maxJumps: number;
  dashDuration: number;
  dashCooldown: number;
  magnetRadius: number;
  canGlide: boolean;
}

export const CHARACTERS: Record<CharacterId, CharacterConfig> = {
  strider: {
    id: 'strider',
    name: 'Strider',
    subtitle: 'Balanced Parkour',
    abilitySummary: 'Double Jump · Standard Air Dash',
    unlockMeters: 0,
    suitColor: '#1E40AF',
    accentColor: '#3B82F6',
    scarfColor: '#EF4444',
    trailColor: '#38BDF8',
    maxJumps: 2,
    dashDuration: 0.2,
    dashCooldown: 1.35,
    magnetRadius: 0,
    canGlide: false,
  },
  solaris: {
    id: 'solaris',
    name: 'Solaris',
    subtitle: 'Solar Vanguard',
    abilitySummary: 'Magnetic Shard Aura · Extended Dash',
    unlockMeters: 150,
    suitColor: '#B45309',
    accentColor: '#F59E0B',
    scarfColor: '#FBBF24',
    trailColor: '#FB923C',
    maxJumps: 2,
    dashDuration: 0.28,
    dashCooldown: 1.05,
    magnetRadius: 195,
    canGlide: false,
  },
  vespera: {
    id: 'vespera',
    name: 'Vespera',
    subtitle: 'Starlight Shade',
    abilitySummary: 'Triple Jump · Low-G Mid-Air Glide',
    unlockMeters: 300,
    suitColor: '#5B21B6',
    accentColor: '#8B5CF6',
    scarfColor: '#22D3EE',
    trailColor: '#06B6D4',
    maxJumps: 3,
    dashDuration: 0.2,
    dashCooldown: 1.3,
    magnetRadius: 0,
    canGlide: true,
  },
};

export type PlatformKind = 'rooftop' | 'bridge';

export interface Platform {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: PlatformKind;
  tintIndex: number;
  hasRailing: boolean;
  hasAntenna: boolean;
  windowSeed: number;
  // Crumbling trailing edge
  crumbleWidth: number; // 0 if solid, >0 for trailing caution ledge
  crumbleTriggered: boolean;
  crumbleTimer: number;
  crumbleOffsetY: number;
  crumbleFallVy: number;
}

export type ObstacleKind =
  | 'crate'
  | 'barrier_low'
  | 'beam_high'
  | 'laser_gantry'
  | 'drone';

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  baseY: number;
  smashed: boolean;
  passed: boolean;
  nearMissed: boolean;
  phase: number;
  laserActive: boolean;
}

export interface LaunchVent {
  id: number;
  x: number;
  y: number;
  width: number;
  triggeredTimer: number;
}

export type CollectibleKind = 'shard' | 'shield' | 'magnet';

export interface Collectible {
  id: number;
  kind: CollectibleKind;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
  bobOffset: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  kind: 'dust' | 'spark' | 'shard' | 'debris' | 'ember' | 'ring';
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface Afterimage {
  x: number;
  y: number;
  width: number;
  height: number;
  sliding: boolean;
  alpha: number;
  color: string;
}

export interface ScarfNode {
  x: number;
  y: number;
}

export interface DroneWarning {
  y: number;
  timer: number;
}

export interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  length: number;
}

export type DifficultyId = 'easy' | 'medium' | 'hard';

export interface DifficultyConfig {
  id: DifficultyId;
  name: string;
  subtitle: string;
  scoreMultiplier: number;
  baseSpeed: number;
  speedStep50: number;
  maxSpeed: number;
  dashCooldownScale: number;
  gravity: number;
  jumpVelocity: number;
  doubleJumpVelocity: number;
  gantryClearanceOffset: number;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  easy: {
    id: 'easy',
    name: 'Easy',
    subtitle: 'Chill Sunset',
    scoreMultiplier: 1,
    baseSpeed: 500,
    speedStep50: 16,
    maxSpeed: 790,
    dashCooldownScale: 0.72,
    gravity: 3900,
    jumpVelocity: -1150,
    doubleJumpVelocity: -1030,
    gantryClearanceOffset: 14,
  },
  medium: {
    id: 'medium',
    name: 'Medium',
    subtitle: 'Classic Suncrest',
    scoreMultiplier: 1,
    baseSpeed: 650,
    speedStep50: 26,
    maxSpeed: 1180,
    dashCooldownScale: 1,
    gravity: 4200,
    jumpVelocity: -1120,
    doubleJumpVelocity: -980,
    gantryClearanceOffset: 0,
  },
  hard: {
    id: 'hard',
    name: 'Hard',
    subtitle: 'Starlight Overdrive · 1.5x',
    scoreMultiplier: 1.5,
    baseSpeed: 780,
    speedStep50: 38,
    maxSpeed: 1480,
    dashCooldownScale: 0.92,
    gravity: 4350,
    jumpVelocity: -1140,
    doubleJumpVelocity: -1000,
    gantryClearanceOffset: -2,
  },
};

export interface HudSnapshot {
  distance: number;
  bestDistance: number;
  bestByDifficulty: Record<DifficultyId, number>;
  score: number;
  shards: number;
  shardStreak: number;
  combo: number;
  hasShield: boolean;
  magnetRatio: number;
  dashRatio: number;
  biomeLabel: string;
  characterId: CharacterId;
  difficulty: DifficultyId;
  scoreMultiplier: number;
  isNewBest: boolean;
  deathReason: string;
}
