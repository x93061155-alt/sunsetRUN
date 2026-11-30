import { SoundEngine } from './audio';
import {
  Afterimage,
  CHARACTERS,
  CharacterConfig,
  CharacterId,
  Collectible,
  DIFFICULTIES,
  DifficultyConfig,
  DifficultyId,
  DroneWarning,
  FloatingText,
  GamePhase,
  HudSnapshot,
  LaunchVent,
  Obstacle,
  Particle,
  Platform,
  ScarfNode,
  ShootingStar,
} from './types';

const LEGACY_BEST_DISTANCE_KEY = 'suncrest_run_best_distance';
const BEST_BY_DIFFICULTY_KEYS: Record<DifficultyId, string> = {
  easy: 'suncrest_run_best_easy',
  medium: 'suncrest_run_best_medium',
  hard: 'suncrest_run_best_hard',
};
const SELECTED_CHARACTER_KEY = 'suncrest_run_character';
const SELECTED_DIFFICULTY_KEY = 'suncrest_run_difficulty';
const VIRTUAL_HEIGHT = 720;
const BASE_GROUND_Y = 530;
const LAUNCH_VENT_VELOCITY = -1420;
const FAST_FALL_GRAVITY = 3800;
const GLIDE_MAX_FALL_SPEED = 200;
const COYOTE_TIME = 0.100;
const JUMP_BUFFER_TIME = 0.120;
const PARTICLE_POOL_SIZE = 240;

interface SkyTheme {
  label: string;
  skyTop: [number, number, number];
  skyMid: [number, number, number];
  skyHorizon: [number, number, number];
  farMountain: [number, number, number];
  midCity: [number, number, number];
  sunColor: [number, number, number];
  sunYRatio: number;
  sunAlpha: number;
  moonAlpha: number;
  starAlpha: number;
  windowGlowAlpha: number;
}

const DUSK_THEME: SkyTheme = {
  label: 'Dusk Phase',
  skyTop: [46, 78, 126],
  skyMid: [189, 126, 108],
  skyHorizon: [247, 185, 112],
  farMountain: [82, 82, 112],
  midCity: [54, 58, 86],
  sunColor: [255, 224, 152],
  sunYRatio: 0.48,
  sunAlpha: 1,
  moonAlpha: 0,
  starAlpha: 0.05,
  windowGlowAlpha: 0.25,
};

const LATE_DUSK_THEME: SkyTheme = {
  label: 'Dusk Phase',
  skyTop: [34, 42, 86],
  skyMid: [152, 74, 92],
  skyHorizon: [237, 124, 78],
  farMountain: [56, 48, 79],
  midCity: [36, 36, 62],
  sunColor: [255, 158, 96],
  sunYRatio: 0.66,
  sunAlpha: 0.85,
  moonAlpha: 0.1,
  starAlpha: 0.28,
  windowGlowAlpha: 0.65,
};

const TWILIGHT_THEME: SkyTheme = {
  label: 'Twilight Phase',
  skyTop: [15, 24, 56],
  skyMid: [35, 55, 104],
  skyHorizon: [92, 102, 152],
  farMountain: [26, 36, 66],
  midCity: [19, 27, 50],
  sunColor: [255, 130, 82],
  sunYRatio: 0.86,
  sunAlpha: 0.15,
  moonAlpha: 0.72,
  starAlpha: 0.78,
  windowGlowAlpha: 0.92,
};

const STARLIGHT_THEME: SkyTheme = {
  label: 'Starlight Overdrive',
  skyTop: [7, 11, 28],
  skyMid: [14, 24, 52],
  skyHorizon: [34, 50, 92],
  farMountain: [14, 19, 40],
  midCity: [10, 14, 30],
  sunColor: [241, 245, 255],
  sunYRatio: 0.98,
  sunAlpha: 0,
  moonAlpha: 1,
  starAlpha: 1,
  windowGlowAlpha: 1,
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerpColor(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): string {
  const r = Math.round(lerp(c1[0], c2[0], t));
  const g = Math.round(lerp(c1[1], c2[1], t));
  const b = Math.round(lerp(c1[2], c2[2], t));
  return `rgb(${r}, ${g}, ${b})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  if (w <= 0 || h <= 0) return;
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

interface Cloud {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
  alpha: number;
}

interface Star {
  xRatio: number;
  yRatio: number;
  size: number;
  twinkleOffset: number;
  warm: boolean;
}

interface DustMote {
  xRatio: number;
  yRatio: number;
  size: number;
  speed: number;
  driftPhase: number;
  alpha: number;
}

export class RunnerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private sound: SoundEngine;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onPhaseChange: (phase: GamePhase) => void;

  private rafId: number | null = null;
  private lastTimestamp: number = 0;
  private viewWidth: number = 1280;
  private viewHeight: number = VIRTUAL_HEIGHT;
  private dpr: number = 1;

  private phase: GamePhase = 'TITLE_MENU';
  private characterId: CharacterId = 'strider';
  private difficultyId: DifficultyId = 'medium';

  // Simulation time & juice
  private worldTime: number = 0;
  private hitstopTimer: number = 0;
  private shakeTimer: number = 0;
  private shakeIntensity: number = 0;
  private flashAlpha: number = 0;
  private chromaticTimer: number = 0;
  private cameraY: number = 0;
  private cameraZoom: number = 1;
  private isNarrowPortraitMode: boolean = false;

  // Player state
  private playerX: number = 220;
  private playerY: number = BASE_GROUND_Y;
  private playerVy: number = 0;
  private grounded: boolean = true;
  private coyoteTimer: number = 0;
  private jumpBufferTimer: number = 0;
  private jumpsUsed: number = 0;
  private sliding: boolean = false;
  private slideTimer: number = 0;
  private fastFalling: boolean = false;
  private dashing: boolean = false;
  private dashTimer: number = 0;
  private dashCooldown: number = 0;
  private invulnTimer: number = 0;
  private hasShield: boolean = false;
  private magnetTimer: number = 0;
  private gliding: boolean = false;

  private scaleX: number = 1;
  private scaleY: number = 1;
  private runCycle: number = 0;
  private lastFootstepSide: number = 0;
  private flipAngle: number = 0;
  private flipping: boolean = false;

  private scarf: ScarfNode[] = [];
  private scarfPrev: ScarfNode[] = [];
  private afterimages: Afterimage[] = [];

  // Input flags
  private jumpHeld: boolean = false;
  private slideHeld: boolean = false;

  // World progression
  private speed: number = 650;
  private distancePx: number = 0;
  private bestByDifficulty: Record<DifficultyId, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
  };
  private bonusScore: number = 0;
  private shardsCollected: number = 0;
  private shardStreak: number = 0;
  private combo: number = 1;
  private isNewBest: boolean = false;
  private deathReason: string = '';

  // Entities
  private nextEntityId: number = 1;
  private platforms: Platform[] = [];
  private obstacles: Obstacle[] = [];
  private launchVents: LaunchVent[] = [];
  private collectibles: Collectible[] = [];
  private droneWarnings: DroneWarning[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private shootingStars: ShootingStar[] = [];
  private shootingStarTimer: number = 2.4;
  private generatedUntilX: number = 0;
  private lastPlatformY: number = BASE_GROUND_Y;

  // Scenery
  private clouds: Cloud[] = [];
  private stars: Star[] = [];
  private dustMotes: DustMote[] = [];
  private hudEmitTimer: number = 0;

  constructor(
    canvas: HTMLCanvasElement,
    sound: SoundEngine,
    onHudUpdate: (hud: HudSnapshot) => void,
    onPhaseChange: (phase: GamePhase) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.sound = sound;
    this.onHudUpdate = onHudUpdate;
    this.onPhaseChange = onPhaseChange;

    try {
      const legacySaved = localStorage.getItem(LEGACY_BEST_DISTANCE_KEY);
      const legacyBest = legacySaved ? parseInt(legacySaved, 10) : 0;

      (['easy', 'medium', 'hard'] as DifficultyId[]).forEach((diff) => {
        const raw = localStorage.getItem(BEST_BY_DIFFICULTY_KEYS[diff]);
        const parsed = raw ? parseInt(raw, 10) : 0;
        this.bestByDifficulty[diff] = !Number.isNaN(parsed) && parsed > 0 ? parsed : 0;
      });

      if (this.bestByDifficulty.medium === 0 && !Number.isNaN(legacyBest) && legacyBest > 0) {
        this.bestByDifficulty.medium = legacyBest;
      }

      const savedChar = localStorage.getItem(SELECTED_CHARACTER_KEY) as CharacterId | null;
      if (savedChar && CHARACTERS[savedChar]) {
        this.characterId = savedChar;
      }

      const savedDiff = localStorage.getItem(SELECTED_DIFFICULTY_KEY) as DifficultyId | null;
      if (savedDiff && DIFFICULTIES[savedDiff]) {
        this.difficultyId = savedDiff;
      }
    } catch {
      this.bestByDifficulty = { easy: 0, medium: 0, hard: 0 };
    }

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 1,
        color: '#fff',
        gravity: 0,
        kind: 'dust',
      });
    }

    this.initScenery();
    this.resize();
    this.resetWorld('TITLE_MENU');
  }

  private getChar(): CharacterConfig {
    return CHARACTERS[this.characterId];
  }

  private getDifficulty(): DifficultyConfig {
    return DIFFICULTIES[this.difficultyId];
  }

  public setCharacter(id: CharacterId): void {
    if (!CHARACTERS[id]) return;
    this.characterId = id;
    try {
      localStorage.setItem(SELECTED_CHARACTER_KEY, id);
    } catch {
      // Ignore storage failures
    }
    this.sound.playClick();
    this.emitHudSnapshot();
  }

  public setDifficulty(id: DifficultyId): void {
    if (!DIFFICULTIES[id]) return;
    this.difficultyId = id;
    try {
      localStorage.setItem(SELECTED_DIFFICULTY_KEY, id);
    } catch {
      // Ignore storage failures
    }
    if (this.phase === 'TITLE_MENU') {
      const diff = this.getDifficulty();
      this.speed = Math.max(520, diff.baseSpeed * 0.9);
    }
    this.sound.playClick();
    this.emitHudSnapshot();
  }

  public getDifficultyId(): DifficultyId {
    return this.difficultyId;
  }

  public getCharacterId(): CharacterId {
    return this.characterId;
  }

  private initScenery(): void {
    this.clouds = [];
    for (let i = 0; i < 10; i++) {
      this.clouds.push({
        x: Math.random() * 1600,
        y: 52 + Math.random() * 215,
        w: 120 + Math.random() * 165,
        h: 26 + Math.random() * 22,
        speed: 12 + Math.random() * 20,
        alpha: 0.22 + Math.random() * 0.2,
      });
    }

    this.stars = [];
    for (let i = 0; i < 105; i++) {
      this.stars.push({
        xRatio: Math.random(),
        yRatio: Math.random() * 0.66,
        size: 1 + Math.random() * 2.1,
        twinkleOffset: Math.random() * Math.PI * 2,
        warm: i % 4 === 0,
      });
    }

    this.dustMotes = [];
    for (let i = 0; i < 38; i++) {
      this.dustMotes.push({
        xRatio: Math.random(),
        yRatio: 0.12 + Math.random() * 0.78,
        size: 1.2 + Math.random() * 2.2,
        speed: 0.012 + Math.random() * 0.025,
        driftPhase: Math.random() * Math.PI * 2,
        alpha: 0.25 + Math.random() * 0.45,
      });
    }
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    const width = Math.max(1, parent ? parent.clientWidth : window.innerWidth);
    const height = Math.max(1, parent ? parent.clientHeight : window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.max(1, Math.floor(width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(height * this.dpr));

    const aspect = width / height;
    if (aspect < 1.1) {
      this.isNarrowPortraitMode = true;
      this.viewWidth = 820;
      const scale = this.canvas.width / this.viewWidth;
      this.viewHeight = Math.max(VIRTUAL_HEIGHT, this.canvas.height / Math.max(0.001, scale));
      this.playerX = 110;
    } else {
      this.isNarrowPortraitMode = false;
      this.viewHeight = VIRTUAL_HEIGHT;
      this.viewWidth = Math.max(820, VIRTUAL_HEIGHT * aspect);
      this.playerX = Math.min(260, Math.max(120, this.viewWidth * 0.22));
    }
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public startGame(): void {
    this.sound.unlock();
    this.sound.playClick();
    this.resetWorld('PLAYING');
    this.onPhaseChange('PLAYING');
  }

  public pauseGame(): void {
    if (this.phase !== 'PLAYING') return;
    this.phase = 'PAUSED';
    this.clearInputs();
    this.sound.playClick();
    this.onPhaseChange('PAUSED');
  }

  public resumeGame(): void {
    if (this.phase !== 'PAUSED') return;
    this.sound.unlock();
    this.sound.playClick();
    this.phase = 'PLAYING';
    this.lastTimestamp = performance.now();
    this.onPhaseChange('PLAYING');
  }

  public returnToTitle(): void {
    this.sound.playClick();
    this.resetWorld('TITLE_MENU');
    this.onPhaseChange('TITLE_MENU');
  }

  public clearInputs(): void {
    this.jumpHeld = false;
    this.slideHeld = false;
    this.gliding = false;
  }

  public pressJump(): void {
    if (this.phase !== 'PLAYING') return;
    this.sound.unlock();
    this.jumpHeld = true;
    this.jumpBufferTimer = JUMP_BUFFER_TIME;
    this.tryExecuteJump();
  }

  public releaseJump(): void {
    this.jumpHeld = false;
    this.gliding = false;
    if (this.playerVy < -320 && !this.dashing) {
      this.playerVy *= 0.56;
    }
  }

  public pressSlide(active: boolean): void {
    if (this.phase !== 'PLAYING') {
      this.slideHeld = false;
      return;
    }
    this.sound.unlock();
    const wasHeld = this.slideHeld;
    this.slideHeld = active;

    if (active) {
      this.gliding = false;
      this.jumpBufferTimer = 0;
      if (!this.grounded) {
        if (!wasHeld) {
          // Immediately cancel jump/dash/flip momentum and snap downward into fast-fall
          this.dashing = false;
          this.dashTimer = 0;
          this.flipping = false;
          this.flipAngle = 0;
          this.fastFalling = true;
          this.playerVy = Math.max(this.playerVy, 1450);
          this.scaleX = 1;
          this.scaleY = 1;
        }
      } else if (!this.sliding) {
        // Cancel dash if active and snap straight into low slide hitbox on exact frame
        this.dashing = false;
        this.dashTimer = 0;
        this.startSlide();
      }
    } else if (this.sliding && !this.isPlayerUnderBeam()) {
      // Zero-lag pose snap back to upright running on exact release frame
      this.sliding = false;
      this.slideTimer = 0;
      this.scaleX = 1;
      this.scaleY = 1;
    }
  }

  public pressDash(): void {
    if (this.phase !== 'PLAYING') return;
    this.sound.unlock();
    if (this.dashing || this.dashCooldown > 0) return;

    const char = this.getChar();
    const diff = this.getDifficulty();

    // Dash immediately cancels any slide, jump, flip, glide, or fall state
    this.dashing = true;
    this.dashTimer = char.dashDuration;
    this.dashCooldown = char.dashCooldown * diff.dashCooldownScale;
    this.sliding = false;
    this.slideTimer = 0;
    this.fastFalling = false;
    this.gliding = false;
    this.flipping = false;
    this.flipAngle = 0;
    this.playerVy = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    this.sound.playDash();
    this.addShake(5.5, 0.14);
    this.chromaticTimer = 0.16;

    this.spawnParticle({
      x: this.playerX - 4,
      y: this.playerY - 32,
      vx: -90,
      vy: 0,
      size: 14,
      life: 0.22,
      color: char.trailColor,
      gravity: 0,
      kind: 'ring',
    });

    for (let i = 0; i < 22; i++) {
      this.spawnParticle({
        x: this.playerX - 8,
        y: this.playerY - 30 + (Math.random() - 0.5) * 36,
        vx: -380 - Math.random() * 320,
        vy: (Math.random() - 0.5) * 95,
        size: 2.5 + Math.random() * 3.8,
        life: 0.24 + Math.random() * 0.18,
        color: i % 2 === 0 ? char.trailColor : '#F8FAFC',
        gravity: 0,
        kind: 'spark',
      });
    }
  }

  private startSlide(): void {
    this.sliding = true;
    this.slideTimer = 0.34;
    this.scaleX = 1;
    this.scaleY = 1;
    this.sound.playSlide();
  }

  private tryExecuteJump(): void {
    const char = this.getChar();
    const diff = this.getDifficulty();
    const canGroundJump = this.grounded || this.coyoteTimer > 0;

    if (canGroundJump) {
      // Jump immediately cancels slide, dash, and fast-fall on this exact frame
      this.dashing = false;
      this.dashTimer = 0;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.sliding = false;
      this.slideTimer = 0;
      this.fastFalling = false;
      this.jumpsUsed = 1;
      this.playerVy = diff.jumpVelocity;
      this.scaleX = 1;
      this.scaleY = 1;
      this.flipping = false;
      this.flipAngle = 0;
      this.sound.playJump(false);
      this.emitBurst(this.playerX, this.playerY, 9, '#CBD5E1', 160, 'dust');
      return;
    }

    if (this.jumpsUsed < char.maxJumps) {
      this.dashing = false;
      this.dashTimer = 0;
      this.jumpBufferTimer = 0;
      this.sliding = false;
      this.slideTimer = 0;
      this.fastFalling = false;
      this.jumpsUsed += 1;
      this.playerVy = diff.doubleJumpVelocity;
      this.scaleX = 1;
      this.scaleY = 1;
      this.flipping = true;
      this.flipAngle = 0;
      this.sound.playJump(true);
      this.emitBurst(
        this.playerX,
        this.playerY - 12,
        12,
        this.jumpsUsed === 3 ? '#22D3EE' : char.scarfColor,
        185,
        'spark'
      );
    }
  }

  private resetWorld(nextPhase: GamePhase): void {
    const diff = this.getDifficulty();
    this.phase = nextPhase;
    this.worldTime = 0;
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.flashAlpha = 0;
    this.chromaticTimer = 0;

    this.speed = nextPhase === 'TITLE_MENU' ? Math.max(520, diff.baseSpeed * 0.9) : diff.baseSpeed;
    this.distancePx = 0;
    this.bonusScore = 0;
    this.shardsCollected = 0;
    this.shardStreak = 0;
    this.combo = 1;
    this.isNewBest = false;
    this.deathReason = '';

    this.playerY = BASE_GROUND_Y;
    this.playerVy = 0;
    this.grounded = true;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpsUsed = 0;
    this.sliding = false;
    this.slideTimer = 0;
    this.fastFalling = false;
    this.dashing = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.invulnTimer = 0;
    this.hasShield = false;
    this.magnetTimer = 0;
    this.gliding = false;
    this.scaleX = 1;
    this.scaleY = 1;
    this.lastFootstepSide = 0;
    this.flipping = false;
    this.flipAngle = 0;
    this.cameraY = 0;
    this.cameraZoom = 1;

    this.clearInputs();

    this.scarf = [];
    this.scarfPrev = [];
    for (let i = 0; i < 12; i++) {
      const node = { x: this.playerX - i * 7.5, y: this.playerY - 48 };
      this.scarf.push({ ...node });
      this.scarfPrev.push({ ...node });
    }
    this.afterimages = [];
    this.platforms = [];
    this.obstacles = [];
    this.launchVents = [];
    this.collectibles = [];
    this.droneWarnings = [];
    this.floatingTexts = [];
    this.shootingStars = [];
    for (const p of this.particles) {
      p.active = false;
    }

    const startWidth = 1080;
    this.platforms.push({
      id: this.nextEntityId++,
      x: -120,
      y: BASE_GROUND_Y,
      width: startWidth,
      height: 460,
      kind: 'rooftop',
      tintIndex: 0,
      hasRailing: true,
      hasAntenna: true,
      windowSeed: 17,
      crumbleWidth: 0,
      crumbleTriggered: false,
      crumbleTimer: 0,
      crumbleOffsetY: 0,
      crumbleFallVy: 0,
    });
    this.lastPlatformY = BASE_GROUND_Y;
    this.generatedUntilX = -120 + startWidth;

    if (nextPhase === 'PLAYING') {
      for (let i = 0; i < 5; i++) {
        this.collectibles.push({
          id: this.nextEntityId++,
          kind: 'shard',
          x: 470 + i * 56,
          y: BASE_GROUND_Y - 38,
          radius: 11,
          collected: false,
          bobOffset: i * 0.5,
        });
      }
    }

    this.ensureWorldGenerated();
    this.emitHudSnapshot();
  }

  private ensureWorldGenerated(): void {
    const horizonX = this.viewWidth * 1.2 + 780;
    let safety = 0;
    while (this.generatedUntilX < horizonX && safety < 16) {
      safety++;
      this.spawnNextChunk();
    }
  }

  private spawnNextChunk(): void {
    const distMeters = this.distancePx / 32;
    const isAttract = this.phase === 'TITLE_MENU';
    const diff = this.getDifficulty();
    const isEasy = this.difficultyId === 'easy';
    const isHard = this.difficultyId === 'hard';

    const inTwilight = isHard || (distMeters >= 250 && distMeters < 600);
    const inOverdrive = (isHard && distMeters >= 180) || distMeters >= 600;
    const difficulty = clamp01(distMeters / (isHard ? 680 : 950));

    // Gap scaling tuned per Easy / Medium / Hard preset
    const gapChance = isAttract
      ? 0.45
      : isEasy
      ? 0.44
      : isHard
      ? 0.72
      : inOverdrive
      ? 0.64
      : 0.54;
    const gapStartDist = isEasy ? 75 : isHard ? 25 : 50;
    const allowGap = isAttract ? Math.random() < 0.45 : distMeters > gapStartDist && Math.random() < gapChance;

    const minGap = isEasy
      ? 110
      : isHard
      ? inOverdrive
        ? 235
        : 195
      : inOverdrive
      ? 205
      : inTwilight
      ? 170
      : 140;
    const maxSafeGap = isEasy
      ? 175 + Math.min(55, distMeters * 0.12)
      : isHard
      ? inOverdrive
        ? 410
        : 350
      : inOverdrive
      ? 350
      : inTwilight
      ? 295
      : 235;
    const gap = allowGap ? minGap + Math.random() * (maxSafeGap - minGap) : 0;

    let nextY = this.lastPlatformY;
    if (gap > 0) {
      const deltaY = (Math.random() - 0.48) * (isEasy ? 82 : 110);
      nextY = Math.max(415, Math.min(575, this.lastPlatformY + deltaY));
    }

    const isBridge = gap === 0 && Math.random() < 0.2;
    const width = isBridge
      ? 340 + Math.random() * 160
      : Math.max(isHard ? 420 : 450, (isEasy ? 680 : 620) + Math.random() * 460 - difficulty * 110);

    const hasCrumble =
      !isAttract &&
      !isEasy &&
      !isBridge &&
      gap > 0 &&
      width > 430 &&
      (isHard
        ? distMeters > 30 && Math.random() < 0.56
        : distMeters > 140 && Math.random() < (inOverdrive ? 0.45 : 0.28));
    const crumbleWidth = hasCrumble ? 96 : 0;

    const startX = this.generatedUntilX + gap;
    const platform: Platform = {
      id: this.nextEntityId++,
      x: startX,
      y: nextY,
      width,
      height: 500,
      kind: isBridge ? 'bridge' : 'rooftop',
      tintIndex: Math.floor(Math.random() * 3),
      hasRailing: !isBridge && Math.random() < 0.55,
      hasAntenna: !isBridge && Math.random() < 0.4,
      windowSeed: Math.floor(Math.random() * 999),
      crumbleWidth,
      crumbleTriggered: false,
      crumbleTimer: 0,
      crumbleOffsetY: 0,
      crumbleFallVy: 0,
    };
    this.platforms.push(platform);

    // Gap arc shards
    if (gap > 95) {
      const arcMidX = this.generatedUntilX + gap * 0.5;
      const arcPeakY = Math.min(this.lastPlatformY, nextY) - 108;
      for (let i = -1; i <= 1; i++) {
        this.collectibles.push({
          id: this.nextEntityId++,
          kind: 'shard',
          x: arcMidX + i * 44,
          y: arcPeakY + Math.abs(i) * 20,
          radius: 11,
          collected: false,
          bobOffset: i * 0.6,
        });
      }
    }

    const safeStart = startX + 165;
    const safeEnd = startX + width - (crumbleWidth > 0 ? crumbleWidth + 70 : 120);
    const gantryY = nextY - 118 - diff.gantryClearanceOffset;

    if (!isAttract && safeEnd - safeStart > 130) {
      // Rapid back-to-back combo (Hard mode from start, or Overdrive): Gantry -> Barrier/Gap
      if ((isHard || inOverdrive) && Math.random() < (isHard ? 0.46 : 0.34) && safeEnd - safeStart > 260) {
        const gantryX = safeStart + 20;
        this.obstacles.push({
          id: this.nextEntityId++,
          kind: 'laser_gantry',
          x: gantryX,
          y: gantryY,
          width: 116,
          height: 78,
          vx: 0,
          baseY: gantryY,
          smashed: false,
          passed: false,
          nearMissed: false,
          phase: 0,
          laserActive: true,
        });
        for (let s = 0; s < 3; s++) {
          this.collectibles.push({
            id: this.nextEntityId++,
            kind: 'shard',
            x: gantryX + 18 + s * 38,
            y: nextY - 20,
            radius: 10,
            collected: false,
            bobOffset: s * 0.4,
          });
        }
        if (isHard && safeEnd - (gantryX + 116) > 130) {
          // Follow immediately with a low hazard barrier before the edge jump!
          const barrierX = gantryX + 205;
          if (barrierX < safeEnd - 30) {
            this.obstacles.push({
              id: this.nextEntityId++,
              kind: 'barrier_low',
              x: barrierX,
              y: nextY - 58,
              width: 34,
              height: 58,
              vx: 0,
              baseY: nextY - 58,
              smashed: false,
              passed: false,
              nearMissed: false,
              phase: 0,
              laserActive: false,
            });
          }
        }
      } else {
        let cursorX = safeStart;
        let spawnedAny = false;

        while (cursorX < safeEnd - 85) {
          const roll = Math.random();
          const spacing = isEasy
            ? 395 + Math.random() * 175
            : isHard
            ? 240 + Math.random() * 125
            : (inOverdrive ? 280 : inTwilight ? 315 : 345) + Math.random() * 155;

          if (roll < 0.17 && distMeters > (isHard ? 40 : 80)) {
            this.launchVents.push({
              id: this.nextEntityId++,
              x: cursorX,
              y: nextY,
              width: 56,
              triggeredTimer: 0,
            });
            for (let a = 0; a < 5; a++) {
              const offset = a - 2;
              this.collectibles.push({
                id: this.nextEntityId++,
                kind: 'shard',
                x: cursorX + 115 + a * 48,
                y: nextY - 245 + offset * offset * 18,
                radius: 12,
                collected: false,
                bobOffset: a * 0.5,
              });
            }
            spawnedAny = true;
            cursorX += 320;
            continue;
          } else if (roll < 0.38) {
            this.obstacles.push({
              id: this.nextEntityId++,
              kind: 'crate',
              x: cursorX,
              y: nextY - 46,
              width: 46,
              height: 46,
              vx: 0,
              baseY: nextY - 46,
              smashed: false,
              passed: false,
              nearMissed: false,
              phase: 0,
              laserActive: false,
            });
            this.collectibles.push({
              id: this.nextEntityId++,
              kind: 'shard',
              x: cursorX + 23,
              y: nextY - 122,
              radius: 11,
              collected: false,
              bobOffset: cursorX * 0.01,
            });
            spawnedAny = true;
          } else if (roll < 0.62 && distMeters > (isEasy ? 85 : 40)) {
            const isLaser = isHard || (!isEasy && (distMeters > 140 || Math.random() < 0.45));
            this.obstacles.push({
              id: this.nextEntityId++,
              kind: isLaser ? 'laser_gantry' : 'beam_high',
              x: cursorX,
              y: gantryY,
              width: 114,
              height: 78,
              vx: 0,
              baseY: gantryY,
              smashed: false,
              passed: false,
              nearMissed: false,
              phase: Math.random() * 2,
              laserActive: true,
            });
            for (let s = 0; s < 3; s++) {
              this.collectibles.push({
                id: this.nextEntityId++,
                kind: 'shard',
                x: cursorX + 18 + s * 38,
                y: nextY - 20,
                radius: 10,
                collected: false,
                bobOffset: s * 0.4,
              });
            }
            spawnedAny = true;
          } else if (roll < 0.78 && distMeters > (isHard ? 25 : 85)) {
            this.obstacles.push({
              id: this.nextEntityId++,
              kind: 'barrier_low',
              x: cursorX,
              y: nextY - 58,
              width: 34,
              height: 58,
              vx: 0,
              baseY: nextY - 58,
              smashed: false,
              passed: false,
              nearMissed: false,
              phase: 0,
              laserActive: false,
            });
            this.collectibles.push({
              id: this.nextEntityId++,
              kind: 'shard',
              x: cursorX + 17,
              y: nextY - 135,
              radius: 11,
              collected: false,
              bobOffset: 0,
            });
            spawnedAny = true;
          } else if (distMeters > (isEasy ? 220 : isHard ? 45 : 120)) {
            const droneBaseY = nextY - 70;
            const droneSpeed = isEasy
              ? -(85 + difficulty * 60)
              : isHard
              ? -(175 + difficulty * 145)
              : -(120 + difficulty * 105);
            this.obstacles.push({
              id: this.nextEntityId++,
              kind: 'drone',
              x: cursorX + 260,
              y: droneBaseY,
              width: 46,
              height: 28,
              vx: droneSpeed,
              baseY: droneBaseY,
              smashed: false,
              passed: false,
              nearMissed: false,
              phase: Math.random() * Math.PI * 2,
              laserActive: false,
            });
            this.droneWarnings.push({
              y: droneBaseY + 14,
              timer: isHard ? 0.65 : 0.75,
            });
            spawnedAny = true;
          }

          cursorX += Math.max(195, spacing);
        }

        if (!spawnedAny) {
          for (let i = 0; i < 4; i++) {
            this.collectibles.push({
              id: this.nextEntityId++,
              kind: 'shard',
              x: safeStart + i * 52,
              y: nextY - 36,
              radius: 11,
              collected: false,
              bobOffset: i * 0.4,
            });
          }
        } else if (Math.random() < (isEasy ? 0.22 : 0.16) && (!this.hasShield || this.magnetTimer <= 0)) {
          const kind = !this.hasShield && Math.random() < 0.58 ? 'shield' : 'magnet';
          this.collectibles.push({
            id: this.nextEntityId++,
            kind,
            x: safeStart + (safeEnd - safeStart) * 0.5,
            y: nextY - 115,
            radius: 15,
            collected: false,
            bobOffset: 0,
          });
        }
      }
    }

    this.lastPlatformY = nextY;
    this.generatedUntilX = startX + width;
  }

  private getTargetSpeedForDistance(distMeters: number): number {
    const diff = this.getDifficulty();
    const step50 = Math.floor(distMeters / 50);
    return Math.min(
      diff.maxSpeed,
      diff.baseSpeed + step50 * diff.speedStep50 + (distMeters % 50) * (diff.speedStep50 / 50)
    );
  }

  private update(dt: number): void {
    this.worldTime += dt;

    if (this.phase === 'PAUSED' || this.phase === 'GAME_OVER') {
      this.updateParticles(dt);
      this.updateFloatingTexts(dt);
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 3.5);
      if (this.chromaticTimer > 0) this.chromaticTimer = Math.max(0, this.chromaticTimer - dt);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 4);
      if (this.chromaticTimer > 0) this.chromaticTimer = Math.max(0, this.chromaticTimer - dt);
      return;
    }

    const char = this.getChar();

    if (this.phase === 'TITLE_MENU') {
      this.runTitleAutopilot();
    }

    const distMeters = this.distancePx / 32;
    if (this.phase === 'PLAYING') {
      const targetSpeed = this.getTargetSpeedForDistance(distMeters);
      this.speed = lerp(this.speed, targetSpeed, dt * 2.4);
    }

    // Dynamic look-ahead camera & subtle FOV pull-back at top speeds
    const speedFactor = clamp01((this.speed - 520) / 860);
    const targetPlayerX = this.isNarrowPortraitMode
      ? lerp(114, 96, speedFactor)
      : Math.max(115, this.viewWidth * lerp(0.22, 0.15, speedFactor));
    this.playerX = lerp(this.playerX, targetPlayerX, Math.min(1, dt * 5));

    const targetZoom = lerp(1.0, 0.90, speedFactor) - (this.dashing ? 0.025 : 0);
    this.cameraZoom = lerp(this.cameraZoom, targetZoom, Math.min(1, dt * 8));

    // Explosive 2.2x velocity Dash burst
    const activeSpeed = this.dashing ? this.speed * 2.2 : this.speed;
    const dx = activeSpeed * dt;

    if (this.phase === 'PLAYING') {
      this.distancePx += dx;
    }

    // Timers
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 3.5);
    if (this.chromaticTimer > 0) this.chromaticTimer = Math.max(0, this.chromaticTimer - dt);

    // Floating dust motes drift
    for (const mote of this.dustMotes) {
      mote.xRatio -= (mote.speed + activeSpeed * 0.00014) * dt;
      if (mote.xRatio < -0.03) {
        mote.xRatio += 1.06;
      }
    }

    // Shooting stars in Twilight / Starlight Overdrive
    if (distMeters >= 380 || this.phase === 'TITLE_MENU') {
      if (distMeters >= 450) {
        this.shootingStarTimer -= dt;
        if (this.shootingStarTimer <= 0) {
          this.shootingStarTimer = distMeters >= 600 ? 1.4 + Math.random() * 2.2 : 3.2 + Math.random() * 3;
          this.shootingStars.push({
            x: this.viewWidth * (0.35 + Math.random() * 0.6),
            y: 25 + Math.random() * 140,
            vx: -540 - Math.random() * 260,
            vy: 160 + Math.random() * 120,
            life: 0.55,
            maxLife: 0.55,
            length: 75 + Math.random() * 55,
          });
        }
      }
    }
    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const s = this.shootingStars[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) this.shootingStars.splice(i, 1);
    }

    // Solaris ember trail
    if (this.characterId === 'solaris' && Math.random() < 0.55) {
      this.spawnParticle({
        x: this.playerX - 10,
        y: this.playerY - 22 - Math.random() * 24,
        vx: -140 - Math.random() * 80,
        vy: -20 - Math.random() * 45,
        size: 2.2 + Math.random() * 2.2,
        life: 0.28 + Math.random() * 0.18,
        color: Math.random() < 0.5 ? '#F59E0B' : '#F97316',
        gravity: -40,
        kind: 'ember',
      });
    }

    // Dash timer & afterimages
    if (this.dashing) {
      this.dashTimer -= dt;
      this.afterimages.push({
        x: this.playerX,
        y: this.playerY,
        width: 34,
        height: 64,
        sliding: false,
        alpha: 0.5,
        color: char.trailColor,
      });
      if (this.dashTimer <= 0) {
        this.dashing = false;
      }
    }
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].x -= dx * 0.9;
      this.afterimages[i].alpha -= dt * 2.6;
      if (this.afterimages[i].alpha <= 0) {
        this.afterimages.splice(i, 1);
      }
    }

    // Scroll world left & update crumbling edges
    this.generatedUntilX -= dx;
    for (const p of this.platforms) {
      p.x -= dx;
      if (p.crumbleTriggered) {
        if (p.crumbleTimer > 0) {
          p.crumbleTimer -= dt;
        } else {
          p.crumbleFallVy += 1800 * dt;
          p.crumbleOffsetY += p.crumbleFallVy * dt;
        }
      }
    }
    for (const v of this.launchVents) {
      v.x -= dx;
      if (v.triggeredTimer > 0) v.triggeredTimer = Math.max(0, v.triggeredTimer - dt);
    }
    for (const o of this.obstacles) {
      o.x -= dx;
      if (o.kind === 'drone') {
        o.x += o.vx * dt;
        o.phase += dt * 3.8;
        o.y = o.baseY + Math.sin(o.phase) * 34;
      } else if (o.kind === 'laser_gantry') {
        o.phase = (o.phase + dt) % 2.1;
        o.laserActive = o.phase < 1.55;
      }
    }
    for (const c of this.collectibles) c.x -= dx;

    for (let i = this.droneWarnings.length - 1; i >= 0; i--) {
      this.droneWarnings[i].timer -= dt;
      if (this.droneWarnings[i].timer <= 0) {
        this.droneWarnings.splice(i, 1);
      }
    }

    // Check missed shards (breaks combo streak!)
    if (this.phase === 'PLAYING') {
      for (const c of this.collectibles) {
        if (!c.collected && c.kind === 'shard' && c.x < this.playerX - 72) {
          c.collected = true; // mark processed so it only breaks once
          if (this.shardStreak > 0) {
            this.shardStreak = 0;
            this.combo = 1;
          }
        }
      }
    }

    // Prune off-screen left entities
    this.platforms = this.platforms.filter((p) => p.x + p.width > -300);
    this.launchVents = this.launchVents.filter((v) => v.x + v.width > -200);
    this.obstacles = this.obstacles.filter((o) => o.x + o.width > -220);
    this.collectibles = this.collectibles.filter((c) => !c.collected && c.x > -150);

    this.ensureWorldGenerated();

    // Update clouds
    for (const cloud of this.clouds) {
      cloud.x -= (cloud.speed + activeSpeed * 0.03) * dt;
      if (cloud.x + cloud.w < -40) {
        cloud.x = this.viewWidth + 40 + Math.random() * 140;
        cloud.y = 55 + Math.random() * 210;
      }
    }

    // Slide handling: instant release unless physically held or tucked under overhead gantry
    if (this.sliding) {
      this.slideTimer -= dt;
      const underBeam = this.isPlayerUnderBeam();
      if (!this.grounded) {
        this.sliding = false;
      } else if (!this.slideHeld && !underBeam && this.slideTimer <= 0) {
        this.sliding = false;
      } else if (this.slideHeld && this.slideTimer < 0.05) {
        this.slideTimer = 0.05;
      }
      if (this.sliding && Math.random() < 0.8) {
        this.spawnParticle({
          x: this.playerX - 8 + (Math.random() - 0.5) * 10,
          y: this.playerY - 2,
          vx: -160 - Math.random() * 140,
          vy: -38 - Math.random() * 75,
          size: 2.1 + Math.random() * 2.2,
          life: 0.22 + Math.random() * 0.1,
          color: Math.random() < 0.35 ? '#FEF08A' : '#F97316',
          gravity: 520,
          kind: 'spark',
        });
      }
    }

    // Vertical physics + Vespera Low-Gravity Glide
    const diff = this.getDifficulty();
    const prevY = this.playerY;
    const wasGrounded = this.grounded;

    if (this.grounded) {
      this.coyoteTimer = COYOTE_TIME;
      this.jumpsUsed = 0;
      this.gliding = false;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      if (!this.dashing) {
        const extraGravity = this.slideHeld ? FAST_FALL_GRAVITY : 0;
        const canGlideNow =
          char.canGlide &&
          this.jumpHeld &&
          !this.slideHeld &&
          this.playerVy > 0;
        this.gliding = canGlideNow;

        if (canGlideNow) {
          this.playerVy += diff.gravity * 0.22 * dt;
          if (this.playerVy > GLIDE_MAX_FALL_SPEED) {
            this.playerVy = GLIDE_MAX_FALL_SPEED;
          }
          if (Math.random() < 0.5) {
            this.spawnParticle({
              x: this.playerX - 12,
              y: this.playerY - 36,
              vx: -120 - Math.random() * 60,
              vy: 15 + Math.random() * 35,
              size: 2.4,
              life: 0.26,
              color: '#22D3EE',
              gravity: 0,
              kind: 'spark',
            });
          }
        } else {
          this.playerVy += (diff.gravity + extraGravity) * dt;
        }
      }
      this.playerY += this.playerVy * dt;
    }

    // Platform ground resolution (supporting crumbling trailing edges!)
    const standingHalfW = 12;
    let landedPlatform: Platform | null = null;
    for (const p of this.platforms) {
      const solidEnd = p.x + p.width - p.crumbleWidth;
      const inSolidSpan = this.playerX + standingHalfW > p.x && this.playerX - standingHalfW < solidEnd;
      const inCrumbleSpan =
        p.crumbleWidth > 0 &&
        p.crumbleOffsetY < 26 &&
        this.playerX + standingHalfW >= solidEnd &&
        this.playerX - standingHalfW < p.x + p.width;

      if (inSolidSpan || inCrumbleSpan) {
        const surfaceY = inCrumbleSpan && !inSolidSpan ? p.y + p.crumbleOffsetY : p.y;
        if (this.grounded) {
          if (Math.abs(this.playerY - surfaceY) < 20) {
            landedPlatform = p;
            if (inCrumbleSpan && !p.crumbleTriggered) {
              p.crumbleTriggered = true;
              p.crumbleTimer = 0.13;
              this.sound.playCrumble();
              this.emitBurst(solidEnd + p.crumbleWidth * 0.5, p.y + 6, 8, '#94A3B8', 110, 'debris');
            }
            break;
          }
        } else if (this.playerVy >= 0 && prevY <= surfaceY + 20 && this.playerY >= surfaceY) {
          landedPlatform = p;
          if (inCrumbleSpan && !p.crumbleTriggered) {
            p.crumbleTriggered = true;
            p.crumbleTimer = 0.13;
            this.sound.playCrumble();
            this.emitBurst(solidEnd + p.crumbleWidth * 0.5, p.y + 6, 8, '#94A3B8', 110, 'debris');
          }
          break;
        }
      }
    }

    if (landedPlatform) {
      const solidEnd = landedPlatform.x + landedPlatform.width - landedPlatform.crumbleWidth;
      const onCrumbleOnly =
        landedPlatform.crumbleWidth > 0 && this.playerX - standingHalfW >= solidEnd;
      const targetY = onCrumbleOnly
        ? landedPlatform.y + landedPlatform.crumbleOffsetY
        : landedPlatform.y;

      if (!wasGrounded) {
        const impact = Math.min(1, this.playerVy / 1150);
        this.flipping = false;
        this.flipAngle = 0;
        this.gliding = false;
        this.sound.playLand(impact);
        if (this.fastFalling) {
          this.fastFalling = false;
          this.addShake(4.5, 0.12);
          this.emitBurst(this.playerX, targetY, 15, '#E2E8F0', 220, 'dust');
          if (!this.dashing) {
            this.startSlide();
          }
        } else {
          this.emitBurst(this.playerX, targetY, 9, '#E2E8F0', 150, 'dust');
          if (this.slideHeld && !this.dashing) {
            this.startSlide();
          } else {
            this.scaleX = 1 + 0.16 * impact;
            this.scaleY = 1 - 0.14 * impact;
          }
        }
      }
      this.playerY = targetY;
      this.playerVy = 0;
      this.grounded = true;
      this.jumpsUsed = 0;
      this.fastFalling = false;
    } else {
      this.grounded = false;
    }

    // 120ms Jump buffer execution (runs after landing so buffered jump cancels landing slide cleanly!)
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (this.grounded) {
        this.tryExecuteJump();
      }
    }

    // Interactive Launch Steam Vents
    if (this.phase === 'PLAYING') {
      for (const v of this.launchVents) {
        if (
          v.triggeredTimer <= 0 &&
          this.playerX + 14 > v.x &&
          this.playerX - 14 < v.x + v.width &&
          Math.abs(this.playerY - v.y) < 26
        ) {
          v.triggeredTimer = 0.65;
          this.grounded = false;
          this.sliding = false;
          this.jumpsUsed = 1; // keep mid-air jumps available!
          this.playerVy = LAUNCH_VENT_VELOCITY;
          this.scaleX = 0.78;
          this.scaleY = 1.32;
          this.sound.playLaunchVent();
          this.addShake(4, 0.14);
          this.emitBurst(v.x + v.width * 0.5, v.y - 8, 16, '#E0F2FE', 250, 'spark');
          this.addFloatingText(v.x + v.width * 0.5, v.y - 45, 'STEAM BOOST!', '#38BDF8');
        }
      }
    }

    // Fall into chasm check
    if (this.playerY > VIRTUAL_HEIGHT + 90) {
      if (this.phase === 'TITLE_MENU') {
        this.playerY = BASE_GROUND_Y;
        this.playerVy = 0;
        this.grounded = true;
      } else {
        this.triggerGameOver('Missed the rooftop gap');
        return;
      }
    }

    // Squash & stretch recovery + high-speed leg-cycle animation + footstep dust puffs
    this.scaleX = lerp(this.scaleX, 1, Math.min(1, dt * 16));
    this.scaleY = lerp(this.scaleY, 1, Math.min(1, dt * 16));
    this.runCycle += (activeSpeed / 400) * dt * 13.8;

    if (this.grounded && !this.sliding && !this.dashing) {
      const stepSide = Math.sin(this.runCycle) >= 0 ? 1 : -1;
      if (stepSide !== this.lastFootstepSide) {
        this.lastFootstepSide = stepSide;
        for (let i = 0; i < 3; i++) {
          this.spawnParticle({
            x: this.playerX - 6 + Math.random() * 8,
            y: this.playerY - 2,
            vx: -120 - Math.random() * 95,
            vy: -24 - Math.random() * 38,
            size: 2.4 + Math.random() * 2.6,
            life: 0.22 + Math.random() * 0.14,
            color: 'rgba(226, 232, 240, 0.85)',
            gravity: 220,
            kind: 'dust',
          });
        }
      }
    }

    if (this.flipping) {
      this.flipAngle += dt * 15.5;
      if (this.flipAngle >= Math.PI * 2) {
        this.flipping = false;
        this.flipAngle = 0;
      }
    }

    // Camera subtle vertical tracking + portrait vertical centering
    const portraitShift = Math.max(0, (this.viewHeight - VIRTUAL_HEIGHT) * 0.45);
    const targetCamY = Math.min(40, (this.playerY - BASE_GROUND_Y) * 0.25) - portraitShift;
    this.cameraY = lerp(this.cameraY, targetCamY, Math.min(1, dt * 6));

    // Scarf physics
    this.updateScarf(dt, activeSpeed);

    // Collectibles & Obstacles
    if (this.phase === 'PLAYING') {
      this.updateCollectibles(dt);
      this.checkObstacleCollisions();
    }

    this.updateParticles(dt);
    this.updateFloatingTexts(dt);

    if (this.phase === 'PLAYING') {
      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.06) {
        this.hudEmitTimer = 0;
        this.emitHudSnapshot();
      }
    }
  }

  private runTitleAutopilot(): void {
    let currentPlat: Platform | null = null;
    for (const p of this.platforms) {
      if (this.playerX >= p.x - 10 && this.playerX <= p.x + p.width) {
        currentPlat = p;
        break;
      }
    }
    const diff = this.getDifficulty();
    if (this.grounded && currentPlat) {
      const distToEdge = currentPlat.x + currentPlat.width - this.playerX;
      if (distToEdge < 36 && distToEdge > 2) {
        this.grounded = false;
        this.jumpsUsed = 1;
        this.playerVy = diff.jumpVelocity;
        this.scaleX = 1;
        this.scaleY = 1;
      }
    } else if (!this.grounded && !currentPlat && this.jumpsUsed < 2 && this.playerVy > 140) {
      // Mid-air safety jump over wide attract-mode gaps
      this.jumpsUsed = 2;
      this.playerVy = diff.doubleJumpVelocity;
      this.flipping = true;
      this.flipAngle = 0;
    }
  }

  private isPlayerUnderBeam(): boolean {
    const px1 = this.playerX - 22;
    const px2 = this.playerX + 22;
    for (const o of this.obstacles) {
      if (o.kind === 'beam_high' || o.kind === 'laser_gantry') {
        if (px2 > o.x && px1 < o.x + o.width && this.playerY > o.y + o.height - 6) {
          return true;
        }
      }
    }
    return false;
  }

  private updateScarf(dt: number, activeSpeed: number): void {
    if (this.scarf.length === 0) return;
    const neckX = this.playerX - (this.sliding ? 11 : 3);
    const neckY = this.playerY - (this.sliding ? 22 : 50);
    this.scarf[0].x = neckX;
    this.scarf[0].y = neckY;
    if (this.scarfPrev[0]) {
      this.scarfPrev[0].x = neckX;
      this.scarfPrev[0].y = neckY;
    }

    const segLen = this.characterId === 'solaris' ? 8.2 : 7.4;
    const flutterSpeed = 16 + (activeSpeed / 690) * 11;
    const safeDt = Math.min(dt, 0.033);

    // Verlet integration step
    for (let i = 1; i < this.scarf.length; i++) {
      const curr = this.scarf[i];
      const prevPos = this.scarfPrev[i] || curr;
      const vx = (curr.x - prevPos.x) * 0.82;
      const vy = (curr.y - prevPos.y) * 0.82;

      this.scarfPrev[i] = { x: curr.x, y: curr.y };

      const windRipple =
        Math.sin(this.worldTime * flutterSpeed - i * 0.72) * (150 + i * 26) +
        Math.cos(this.worldTime * flutterSpeed * 1.45 - i * 1.1) * 55;
      curr.x += vx - activeSpeed * safeDt * 0.42;
      curr.y += vy + (windRipple + 36) * safeDt * safeDt * 14;
    }

    // Distance constraint relaxation (3 iterations for supple cloth drape)
    for (let iter = 0; iter < 3; iter++) {
      this.scarf[0].x = neckX;
      this.scarf[0].y = neckY;
      for (let i = 1; i < this.scarf.length; i++) {
        const prev = this.scarf[i - 1];
        const curr = this.scarf[i];
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const diff = (dist - segLen) / dist;
        if (i === 1) {
          curr.x -= dx * diff;
          curr.y -= dy * diff;
        } else {
          prev.x += dx * diff * 0.25;
          prev.y += dy * diff * 0.25;
          curr.x -= dx * diff * 0.75;
          curr.y -= dy * diff * 0.75;
        }
      }
    }
  }

  private updateCollectibles(dt: number): void {
    const char = this.getChar();
    const playerCenterX = this.playerX;
    const playerCenterY = this.playerY - (this.sliding ? 15 : 32);

    const effectiveMagnetRadius =
      this.magnetTimer > 0
        ? Math.max(275, char.magnetRadius + 95)
        : char.magnetRadius;

    for (const c of this.collectibles) {
      if (c.collected) continue;

      if (effectiveMagnetRadius > 0 && c.kind === 'shard') {
        const dx = playerCenterX - c.x;
        const dy = playerCenterY - c.y;
        const dist = Math.hypot(dx, dy);
        if (dist < effectiveMagnetRadius && dist > 1) {
          const pull = (this.magnetTimer > 0 ? 820 : 620) * dt;
          c.x += (dx / dist) * pull;
          c.y += (dy / dist) * pull;
        }
      }

      const dist = Math.hypot(playerCenterX - c.x, playerCenterY - c.y);
      const pickupRadius = (this.sliding ? 26 : 32) + c.radius;
      if (dist <= pickupRadius) {
        c.collected = true;
        if (c.kind === 'shard') {
          this.shardsCollected += 1;
          this.shardStreak += 1;
          if (this.shardStreak >= 12) this.combo = 4;
          else if (this.shardStreak >= 7) this.combo = 3;
          else if (this.shardStreak >= 3) this.combo = 2;
          else this.combo = 1;

          const pts = 25 * this.combo;
          this.bonusScore += pts;
          this.sound.playShard(this.shardStreak);

          // Expanding flash-wave ring + crystalline sparkle burst
          this.spawnParticle({
            x: c.x,
            y: c.y,
            vx: 0,
            vy: 0,
            size: 8,
            life: 0.26,
            color: '#FEF08A',
            gravity: 0,
            kind: 'ring',
          });
          this.emitBurst(c.x, c.y, 12, '#FBBF24', 195, 'shard');
          this.addFloatingText(
            c.x,
            c.y - 14,
            this.combo >= 2 ? `+1 · +${pts} x${this.combo}` : '+1',
            this.combo >= 2 ? '#FDE047' : '#FEF08A'
          );
        } else if (c.kind === 'shield') {
          this.hasShield = true;
          this.bonusScore += 100;
          this.sound.playPowerup('shield');
          this.spawnParticle({
            x: c.x,
            y: c.y,
            vx: 0,
            vy: 0,
            size: 12,
            life: 0.34,
            color: '#38BDF8',
            gravity: 0,
            kind: 'ring',
          });
          this.emitBurst(c.x, c.y, 16, '#38BDF8', 220, 'spark');
          this.addFloatingText(c.x, c.y - 16, 'SHIELD READY', '#38BDF8');
        } else if (c.kind === 'magnet') {
          this.magnetTimer = 8.0;
          this.bonusScore += 100;
          this.sound.playPowerup('magnet');
          this.spawnParticle({
            x: c.x,
            y: c.y,
            vx: 0,
            vy: 0,
            size: 12,
            life: 0.34,
            color: '#F472B6',
            gravity: 0,
            kind: 'ring',
          });
          this.emitBurst(c.x, c.y, 16, '#F472B6', 220, 'spark');
          this.addFloatingText(c.x, c.y - 16, 'MAGNET PULSE', '#F472B6');
        }
      }
    }
  }

  private checkObstacleCollisions(): void {
    const pLeft = this.playerX - (this.sliding ? 18 : 11);
    const pRight = this.playerX + (this.sliding ? 18 : 11);
    const pTop = this.playerY - (this.sliding ? 28 : 60);
    const pBottom = this.playerY - 3;

    for (const o of this.obstacles) {
      if (o.smashed) continue;

      const ox1 = o.x + 4;
      const ox2 = o.x + o.width - 4;
      let oy1 = o.y + 4;
      let oy2 = o.y + o.height - 3;

      if (o.kind === 'laser_gantry' && o.laserActive) {
        // Active laser extends 6px below gantry bar (still leaves 34px clear for sliding!)
        oy2 = o.y + o.height + 4;
      }

      const overlaps = pRight > ox1 && pLeft < ox2 && pBottom > oy1 && pTop < oy2;

      if (overlaps) {
        const isDrone = o.kind === 'drone';
        const smashable =
          o.kind === 'crate' ||
          o.kind === 'barrier_low' ||
          isDrone ||
          (this.characterId === 'solaris' && o.kind === 'beam_high');

        if (this.dashing) {
          if (smashable) {
            o.smashed = true;
            const pts = isDrone ? 150 : 75;
            this.bonusScore += pts;
            this.hitstopTimer = isDrone ? 0.065 : 0.04;
            this.addShake(isDrone ? 9 : 6, isDrone ? 0.22 : 0.16);
            this.chromaticTimer = 0.18;
            this.sound.playSmash();
            this.spawnParticle({
              x: (ox1 + ox2) * 0.5,
              y: (oy1 + oy2) * 0.5,
              vx: 0,
              vy: 0,
              size: 16,
              life: 0.3,
              color: isDrone ? '#EF4444' : '#FBBF24',
              gravity: 0,
              kind: 'ring',
            });
            this.emitBurst(
              (ox1 + ox2) * 0.5,
              (oy1 + oy2) * 0.5,
              isDrone ? 24 : 16,
              isDrone ? '#EF4444' : '#F59E0B',
              isDrone ? 300 : 250,
              'debris'
            );
            this.addFloatingText(o.x, oy1 - 12, `SMASH +${pts}`, '#FBBF24');
          }
          // Full invulnerability frames during explosive Dash burst
          continue;
        }

        if (this.invulnTimer > 0) {
          continue;
        }

        if (this.hasShield) {
          this.hasShield = false;
          this.invulnTimer = 1.25;
          o.smashed = true;
          this.hitstopTimer = 0.06;
          this.addShake(9, 0.22);
          this.flashAlpha = 0.35;
          this.chromaticTimer = 0.22;
          this.sound.playShieldBreak();
          this.spawnParticle({
            x: this.playerX,
            y: this.playerY - 32,
            vx: 0,
            vy: 0,
            size: 20,
            life: 0.32,
            color: '#38BDF8',
            gravity: 0,
            kind: 'ring',
          });
          this.emitBurst(this.playerX, this.playerY - 32, 22, '#38BDF8', 290, 'shard');
          this.addFloatingText(this.playerX, this.playerY - 72, 'SHIELD SAVED!', '#38BDF8');
          continue;
        }

        const reasonMap: Record<Obstacle['kind'], string> = {
          crate: 'Clipped a rooftop crate',
          barrier_low: 'Hit a hazard barrier',
          beam_high: 'Clotheslined by an overhead gantry',
          laser_gantry: 'Sliced by a gantry laser beam',
          drone: 'Intercepted by a security drone',
        };
        this.triggerGameOver(reasonMap[o.kind]);
        return;
      }

      if (!o.passed && ox2 < pLeft) {
        o.passed = true;
        if (!o.nearMissed) {
          const verticalGap = Math.min(Math.abs(pBottom - oy1), Math.abs(oy2 - pTop));
          if (verticalGap < 26) {
            o.nearMissed = true;
            this.bonusScore += 60;
            this.sound.playNearMiss();
            this.addFloatingText(this.playerX + 12, this.playerY - 72, 'CLOSE CALL +60', '#34D399');
          }
        }
      }
    }
  }

  private triggerGameOver(reason: string): void {
    this.phase = 'GAME_OVER';
    this.deathReason = reason;
    this.hitstopTimer = 0.06;
    this.addShake(12, 0.3);
    this.flashAlpha = 0.45;
    this.chromaticTimer = 0.28;
    this.clearInputs();
    this.sound.playGameOver();

    this.emitBurst(this.playerX, this.playerY - 32, 24, '#EF4444', 300, 'spark');

    const dist = Math.floor(this.distancePx / 32);
    if (dist > this.bestByDifficulty[this.difficultyId]) {
      this.bestByDifficulty[this.difficultyId] = dist;
      this.isNewBest = true;
      try {
        localStorage.setItem(BEST_BY_DIFFICULTY_KEYS[this.difficultyId], String(dist));
      } catch {
        // Ignore storage restrictions
      }
    }

    this.emitHudSnapshot();
    this.onPhaseChange('GAME_OVER');
  }

  private addShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  private spawnParticle(cfg: Omit<Particle, 'active' | 'maxLife'>): void {
    for (const p of this.particles) {
      if (!p.active) {
        p.active = true;
        p.x = cfg.x;
        p.y = cfg.y;
        p.vx = cfg.vx;
        p.vy = cfg.vy;
        p.size = cfg.size;
        p.life = cfg.life;
        p.maxLife = cfg.life;
        p.color = cfg.color;
        p.gravity = cfg.gravity;
        p.kind = cfg.kind;
        return;
      }
    }
  }

  private emitBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    speed: number,
    kind: Particle['kind']
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.4 + Math.random() * 0.7);
      this.spawnParticle({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 40,
        size: 2.2 + Math.random() * 3.4,
        life: 0.28 + Math.random() * 0.28,
        color,
        gravity: kind === 'dust' ? 280 : 620,
        kind,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  private addFloatingText(x: number, y: number, text: string, color: string): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -58,
      text,
      color,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  private updateFloatingTexts(dt: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private getThemeBlend(): { a: SkyTheme; b: SkyTheme; t: number; label: string } {
    const baseDist = this.phase === 'TITLE_MENU' ? 90 : this.distancePx / 32;
    const distMeters = this.difficultyId === 'hard' ? baseDist + 340 : baseDist;
    if (distMeters < 250) {
      return {
        a: DUSK_THEME,
        b: LATE_DUSK_THEME,
        t: clamp01(distMeters / 250),
        label: 'Dusk Phase',
      };
    }
    if (distMeters < 600) {
      return {
        a: LATE_DUSK_THEME,
        b: TWILIGHT_THEME,
        t: clamp01((distMeters - 250) / 350),
        label: 'Twilight Phase',
      };
    }
    const overdriveT = clamp01((distMeters - 600) / 220);
    return {
      a: TWILIGHT_THEME,
      b: STARLIGHT_THEME,
      t: overdriveT,
      label: 'Starlight Overdrive',
    };
  }

  private emitHudSnapshot(): void {
    const dist = Math.floor(this.distancePx / 32);
    const theme = this.getThemeBlend();
    const char = this.getChar();
    const diff = this.getDifficulty();
    const activeBest = Math.max(this.bestByDifficulty[this.difficultyId], dist);
    const effectiveCooldown = char.dashCooldown * diff.dashCooldownScale;

    this.onHudUpdate({
      distance: dist,
      bestDistance: activeBest,
      bestByDifficulty: {
        ...this.bestByDifficulty,
        [this.difficultyId]: activeBest,
      },
      score: Math.round((dist * 2 + this.bonusScore) * diff.scoreMultiplier),
      shards: this.shardsCollected,
      shardStreak: this.shardStreak,
      combo: this.combo,
      hasShield: this.hasShield,
      magnetRatio: Math.max(0, this.magnetTimer / 8.0),
      dashRatio: this.dashCooldown <= 0 ? 1 : Math.max(0, 1 - this.dashCooldown / effectiveCooldown),
      biomeLabel: theme.label,
      characterId: this.characterId,
      difficulty: this.difficultyId,
      scoreMultiplier: diff.scoreMultiplier,
      isNewBest: this.isNewBest,
      deathReason: this.deathReason,
    });
  }

  // ==================== RENDERING ====================

  private render(): void {
    const ctx = this.ctx;
    const scale = this.canvas.height / this.viewHeight;

    ctx.save();
    ctx.scale(scale, scale);

    const shakeX =
      this.shakeTimer > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
    const shakeY =
      this.shakeTimer > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;

    const theme = this.getThemeBlend();
    const skyTop = lerpColor(theme.a.skyTop, theme.b.skyTop, theme.t);
    const skyMid = lerpColor(theme.a.skyMid, theme.b.skyMid, theme.t);
    const skyHorizon = lerpColor(theme.a.skyHorizon, theme.b.skyHorizon, theme.t);
    const upperMix: [number, number, number] = [
      lerp((theme.a.skyTop[0] + theme.a.skyMid[0]) * 0.5, (theme.b.skyTop[0] + theme.b.skyMid[0]) * 0.5, theme.t),
      lerp((theme.a.skyTop[1] + theme.a.skyMid[1]) * 0.5, (theme.b.skyTop[1] + theme.b.skyMid[1]) * 0.5, theme.t),
      lerp((theme.a.skyTop[2] + theme.a.skyMid[2]) * 0.5, (theme.b.skyTop[2] + theme.b.skyMid[2]) * 0.5, theme.t),
    ];

    // 1. Multi-stop Rich Sunset-to-Night Sky Gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, this.viewHeight);
    skyGrad.addColorStop(0, skyTop);
    skyGrad.addColorStop(0.34, `rgb(${Math.round(upperMix[0])}, ${Math.round(upperMix[1])}, ${Math.round(upperMix[2])})`);
    skyGrad.addColorStop(0.68, skyMid);
    skyGrad.addColorStop(1, skyHorizon);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);

    // 2. Stars
    const starAlpha = lerp(theme.a.starAlpha, theme.b.starAlpha, theme.t);
    if (starAlpha > 0.02) {
      for (const s of this.stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(this.worldTime * 2.4 + s.twinkleOffset);
        ctx.fillStyle = s.warm
          ? `rgba(254, 240, 199, ${starAlpha * twinkle})`
          : `rgba(224, 242, 254, ${starAlpha * twinkle})`;
        ctx.fillRect(s.xRatio * this.viewWidth, s.yRatio * this.viewHeight, s.size, s.size);
      }
    }

    // 2b. Shooting Stars
    for (const s of this.shootingStars) {
      const alpha = clamp01(s.life / s.maxLife);
      const norm = Math.hypot(s.vx, s.vy) || 1;
      const tailX = s.x - (s.vx / norm) * s.length;
      const tailY = s.y - (s.vy / norm) * s.length;
      const grad = ctx.createLinearGradient(s.x, s.y, tailX, tailY);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
    }

    // 3. Setting Sun with Bloom Halo & Volumetric God Rays + Crescent Moon
    const sunAlpha = lerp(theme.a.sunAlpha, theme.b.sunAlpha, theme.t);
    const sunX = this.viewWidth * 0.72;
    const sunY = this.viewHeight * lerp(theme.a.sunYRatio, theme.b.sunYRatio, theme.t);
    if (sunAlpha > 0.02) {
      const sunColor = lerpColor(theme.a.sunColor, theme.b.sunColor, theme.t);
      ctx.save();
      ctx.globalAlpha = sunAlpha;

      // Outer atmospheric solar bloom
      const outerBloom = ctx.createRadialGradient(sunX, sunY, 20, sunX, sunY, 270);
      outerBloom.addColorStop(0, 'rgba(255, 237, 192, 0.55)');
      outerBloom.addColorStop(0.32, 'rgba(251, 146, 60, 0.24)');
      outerBloom.addColorStop(0.68, 'rgba(244, 114, 182, 0.08)');
      outerBloom.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = outerBloom;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 270, 0, Math.PI * 2);
      ctx.fill();

      // Sun disc + bright core
      ctx.fillStyle = sunColor;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 45, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 251, 235, 0.72)';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 31, 0, Math.PI * 2);
      ctx.fill();

      // Diagonal God Rays slicing across sky & peaks
      const rayAngles = [-0.62, -0.38, -0.16, 0.14, 0.38];
      for (let i = 0; i < rayAngles.length; i++) {
        const ang = rayAngles[i] + Math.sin(this.worldTime * 0.45 + i) * 0.02;
        const rayLen = this.viewHeight * 0.92;
        const spread = 0.075 + (i % 2) * 0.03;
        const ex1 = sunX + Math.sin(ang - spread) * rayLen;
        const ey1 = sunY + Math.cos(ang - spread) * rayLen;
        const ex2 = sunX + Math.sin(ang + spread) * rayLen;
        const ey2 = sunY + Math.cos(ang + spread) * rayLen;

        const rayGrad = ctx.createLinearGradient(sunX, sunY, (ex1 + ex2) * 0.5, (ey1 + ey2) * 0.5);
        const rayShimmer = 0.065 + 0.025 * Math.sin(this.worldTime * 0.9 + i * 1.7);
        rayGrad.addColorStop(0, `rgba(254, 243, 199, ${rayShimmer * 1.5})`);
        rayGrad.addColorStop(0.55, `rgba(253, 186, 116, ${rayShimmer * 0.7})`);
        rayGrad.addColorStop(1, 'rgba(253, 186, 116, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(sunX, sunY);
        ctx.lineTo(ex1, ey1);
        ctx.lineTo(ex2, ey2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    const moonAlpha = lerp(theme.a.moonAlpha, theme.b.moonAlpha, theme.t);
    if (moonAlpha > 0.03) {
      const moonX = this.viewWidth * 0.78;
      const moonY = this.viewHeight * 0.21;
      ctx.save();
      ctx.globalAlpha = moonAlpha;
      const moonGlow = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 130);
      moonGlow.addColorStop(0, 'rgba(224, 242, 254, 0.36)');
      moonGlow.addColorStop(0.5, 'rgba(186, 230, 253, 0.12)');
      moonGlow.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = moonGlow;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 130, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = skyTop;
      ctx.beginPath();
      ctx.arc(moonX + 12, moonY - 7, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Multi-layered Fluffy Clouds with Golden/Pink Sunset Rim-Lighting
    this.drawClouds(ctx, sunAlpha, moonAlpha);

    // Apply subtle speed-reactive FOV / zoom pull-back anchored near ground horizon
    const zoom = this.cameraZoom;
    const pivotY = this.viewHeight * 0.72;
    ctx.save();
    ctx.translate(0, pivotY);
    ctx.scale(zoom, zoom);
    ctx.translate(0, -pivotY);

    // 5. Distant Alpine Ridges (Parallax 0.08x) + Atmospheric Mountain Mist
    const farScroll = (this.phase === 'TITLE_MENU' ? this.worldTime * 560 : this.distancePx) * 0.08;
    const portraitShift = Math.max(0, (this.viewHeight - VIRTUAL_HEIGHT) * 0.45);
    const mountainY = 415 + portraitShift - (this.cameraY + portraitShift) * 0.15;
    ctx.fillStyle = lerpColor(theme.a.farMountain, theme.b.farMountain, theme.t);
    this.drawMountainLayer(ctx, farScroll, mountainY, 118, 260, sunAlpha);

    // Atmospheric distance mist separating mountains and skyline
    const hazeColor = lerpColor(theme.a.skyHorizon, theme.b.skyHorizon, theme.t);
    const farFogGrad = ctx.createLinearGradient(0, mountainY - 110, 0, this.viewHeight / zoom);
    farFogGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    farFogGrad.addColorStop(0.5, sunAlpha > 0.2 ? `rgba(247, 178, 122, ${0.14 + sunAlpha * 0.12})` : 'rgba(56, 78, 128, 0.18)');
    farFogGrad.addColorStop(1, hazeColor);
    ctx.save();
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = farFogGrad;
    ctx.fillRect(-40, mountainY - 110, this.viewWidth / zoom + 80, this.viewHeight / zoom - mountainY + 260);
    ctx.restore();

    // 6. Mid-ground City Skyline (Parallax 0.22x) + Mid-ground Foreground Fog
    const midScroll = (this.phase === 'TITLE_MENU' ? this.worldTime * 560 : this.distancePx) * 0.22;
    const midColor = lerpColor(theme.a.midCity, theme.b.midCity, theme.t);
    const windowGlow = lerp(theme.a.windowGlowAlpha, theme.b.windowGlowAlpha, theme.t);
    this.drawCitySkyline(ctx, midScroll, midColor, windowGlow, sunAlpha);

    const midFogGrad = ctx.createLinearGradient(0, this.viewHeight * 0.48, 0, this.viewHeight / zoom);
    midFogGrad.addColorStop(0, 'rgba(15, 23, 42, 0)');
    midFogGrad.addColorStop(1, sunAlpha > 0.25 ? 'rgba(234, 138, 92, 0.16)' : 'rgba(15, 23, 42, 0.22)');
    ctx.fillStyle = midFogGrad;
    ctx.fillRect(-40, this.viewHeight * 0.48, this.viewWidth / zoom + 80, this.viewHeight / zoom);

    // Camera shake + subtle vertical follow for foreground
    ctx.save();
    ctx.translate(shakeX, shakeY - this.cameraY);

    // 7. Foreground Platforms / Rooftops
    for (const p of this.platforms) {
      this.drawPlatform(ctx, p, windowGlow, sunAlpha);
    }

    // 8. Launch Steam Vents
    for (const v of this.launchVents) {
      this.drawLaunchVent(ctx, v);
    }

    // 9. Collectibles
    for (const c of this.collectibles) {
      if (!c.collected) {
        this.drawCollectible(ctx, c);
      }
    }

    // 10. Obstacles
    for (const o of this.obstacles) {
      if (!o.smashed) {
        this.drawObstacle(ctx, o);
      }
    }

    // 11. Articulated Runner Dash Afterimage Silhouettes
    for (const a of this.afterimages) {
      this.drawAfterimageSilhouette(ctx, a);
    }

    // 12. Runner + Verlet Scarf/Trail
    this.drawScarf(ctx);
    this.drawRunner(ctx);

    // 13. Particles (including flash-wave rings & crystalline sparkles) & Floating Text
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      if (p.kind === 'ring') {
        const progress = 1 - alpha;
        const radius = p.size + progress * 36;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, 3.6 * alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 12);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -p.size * 0.85);
        ctx.lineTo(p.size * 0.65, 0);
        ctx.lineTo(0, p.size * 0.85);
        ctx.lineTo(-p.size * 0.65, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'spark' || p.kind === 'debris') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 10);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
        ctx.restore();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = alpha;
      ctx.font = '700 17px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0F172A';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // end camera shake transform
    ctx.restore(); // end FOV zoom transform

    // 14. Floating Atmospheric Dust Motes
    this.drawDustMotes(ctx, sunAlpha);

    // 15. Dynamic Wind Streaks & Horizontal Motion-Blur Lines
    if (this.phase === 'PLAYING' && (this.speed >= 720 || this.dashing)) {
      this.drawSpeedLines(ctx);
    }

    // 16. Drone edge warnings
    for (const w of this.droneWarnings) {
      const wy = w.y - this.cameraY;
      const blink = 0.55 + 0.45 * Math.sin(this.worldTime * 22);
      ctx.fillStyle = `rgba(239, 68, 68, ${blink})`;
      ctx.beginPath();
      ctx.moveTo(this.viewWidth - 16, wy);
      ctx.lineTo(this.viewWidth - 34, wy - 10);
      ctx.lineTo(this.viewWidth - 34, wy + 10);
      ctx.closePath();
      ctx.fill();
    }

    // 17. Post-Processing: Vignette, Chromatic Aberration Flash & Hit Flash
    this.drawPostProcessing(ctx);

    if (this.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${this.flashAlpha})`;
      ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);
    }

    ctx.restore();
  }

  private drawClouds(ctx: CanvasRenderingContext2D, sunAlpha: number, moonAlpha: number): void {
    for (const c of this.clouds) {
      const baseAlpha = c.alpha * (1 - moonAlpha * 0.4);
      if (baseAlpha <= 0.01) continue;

      ctx.save();
      // Warm golden-pink sunset underside rim-light
      if (sunAlpha > 0.05) {
        ctx.fillStyle = `rgba(253, 186, 140, ${baseAlpha * sunAlpha * 0.95})`;
        this.traceCloudSilhouette(ctx, c.x, c.y + 3.5, c.w, c.h);
        ctx.fill();
      }

      // Soft top-lit cloud body
      const cloudGrad = ctx.createLinearGradient(0, c.y - c.h * 0.6, 0, c.y + c.h);
      if (sunAlpha > 0.25) {
        cloudGrad.addColorStop(0, `rgba(255, 248, 240, ${baseAlpha})`);
        cloudGrad.addColorStop(0.65, `rgba(253, 210, 196, ${baseAlpha * 0.9})`);
        cloudGrad.addColorStop(1, `rgba(219, 146, 168, ${baseAlpha * 0.72})`);
      } else {
        cloudGrad.addColorStop(0, `rgba(199, 210, 254, ${baseAlpha * 0.75})`);
        cloudGrad.addColorStop(1, `rgba(71, 85, 105, ${baseAlpha * 0.45})`);
      }
      ctx.fillStyle = cloudGrad;
      this.traceCloudSilhouette(ctx, c.x, c.y, c.w, c.h);
      ctx.fill();
      ctx.restore();
    }
  }

  private traceCloudSilhouette(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    ctx.beginPath();
    ctx.arc(x + w * 0.22, y + h * 0.45, h * 0.52, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(x + w * 0.42, y + h * 0.16, h * 0.72, Math.PI * 0.95, Math.PI * 1.95);
    ctx.arc(x + w * 0.66, y + h * 0.24, h * 0.62, Math.PI * 1.15, Math.PI * 0.05);
    ctx.arc(x + w * 0.82, y + h * 0.48, h * 0.46, Math.PI * 1.4, Math.PI * 0.5);
    ctx.closePath();
  }

  private drawDustMotes(ctx: CanvasRenderingContext2D, sunAlpha: number): void {
    ctx.save();
    for (const m of this.dustMotes) {
      const mx = m.xRatio * this.viewWidth;
      const my =
        m.yRatio * this.viewHeight +
        Math.sin(this.worldTime * 1.8 + m.driftPhase) * 14;
      const pulse = 0.55 + 0.45 * Math.sin(this.worldTime * 2.6 + m.driftPhase);
      ctx.fillStyle =
        sunAlpha > 0.25
          ? `rgba(254, 240, 138, ${m.alpha * pulse})`
          : `rgba(186, 230, 253, ${m.alpha * pulse * 0.85})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPostProcessing(ctx: CanvasRenderingContext2D): void {
    // Gentle radial vignette framing the viewport
    const cx = this.viewWidth * 0.5;
    const cy = this.viewHeight * 0.5;
    const outerR = Math.hypot(cx, cy) * 1.04;
    const vig = ctx.createRadialGradient(cx, cy, this.viewHeight * 0.36, cx, cy, outerR);
    vig.addColorStop(0, 'rgba(6, 10, 24, 0)');
    vig.addColorStop(0.75, 'rgba(6, 10, 24, 0.12)');
    vig.addColorStop(1, 'rgba(4, 7, 18, 0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);

    // Subtle chromatic aberration flash on high-speed dashes & heavy impacts
    if (this.chromaticTimer > 0) {
      const ca = clamp01(this.chromaticTimer / 0.18);
      const edgeW = 14 + ca * 18;
      ctx.fillStyle = `rgba(34, 211, 238, ${0.18 * ca})`;
      ctx.fillRect(0, 0, edgeW, this.viewHeight);
      ctx.fillStyle = `rgba(244, 63, 94, ${0.18 * ca})`;
      ctx.fillRect(this.viewWidth - edgeW, 0, edgeW, this.viewHeight);

      // Subtle kinetic RGB horizontal split glints
      ctx.fillStyle = `rgba(56, 189, 248, ${0.1 * ca})`;
      ctx.fillRect(0, this.viewHeight * 0.28, this.viewWidth, 2);
      ctx.fillStyle = `rgba(251, 113, 133, ${0.1 * ca})`;
      ctx.fillRect(0, this.viewHeight * 0.72, this.viewWidth, 2);
    }
  }

  private drawSpeedLines(ctx: CanvasRenderingContext2D): void {
    const speedFactor = clamp01((this.speed - 690) / 680);
    const intensity = this.dashing ? 1 : 0.25 + speedFactor * 0.75;

    ctx.save();
    // Top & bottom edge horizontal motion-blur lines
    const edgeCount = this.dashing ? 18 : Math.floor(8 + speedFactor * 10);
    for (let i = 0; i < edgeCount; i++) {
      const isTop = i % 2 === 0;
      const bandOffset = ((i * 29 + this.worldTime * 45) % 105) + 12;
      const y = isTop ? bandOffset : this.viewHeight - bandOffset;
      const travel = (this.worldTime * (1650 + speedFactor * 950) + i * 210) % (this.viewWidth + 240);
      const x = this.viewWidth - travel;
      const len = 70 + (i % 4) * 38 + (this.dashing ? 55 : 0);

      ctx.strokeStyle = this.dashing
        ? `rgba(125, 211, 252, ${0.42 * intensity})`
        : `rgba(226, 232, 240, ${0.26 * intensity})`;
      ctx.lineWidth = this.dashing ? 2.5 : 1.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
    }

    // Mid-air wind streaks sweeping past the runner
    const windCount = this.dashing ? 8 : Math.floor(2 + speedFactor * 5);
    ctx.strokeStyle = `rgba(248, 250, 252, ${0.18 * intensity})`;
    ctx.lineWidth = 1.5;
    for (let w = 0; w < windCount; w++) {
      const y = 160 + ((w * 89 + this.worldTime * 30) % (this.viewHeight - 320));
      const travel = (this.worldTime * 2100 + w * 310) % (this.viewWidth + 180);
      const x = this.viewWidth - travel;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 95, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawMountainLayer(
    ctx: CanvasRenderingContext2D,
    scroll: number,
    baseY: number,
    amp: number,
    step: number,
    sunAlpha: number
  ): void {
    const drawW = this.viewWidth / this.cameraZoom + step * 2;
    const drawH = this.viewHeight / this.cameraZoom + 240;
    const offset = ((scroll % step) + step) % step;

    ctx.beginPath();
    ctx.moveTo(-step, drawH);
    for (let x = -step - offset; x <= drawW; x += step) {
      const index = Math.floor((x + scroll) / step);
      const h1 = Math.abs(Math.sin(index * 1.73 + 0.5)) * amp;
      const h2 = Math.abs(Math.cos(index * 2.41)) * (amp * 0.55);
      ctx.lineTo(x, baseY - h1);
      ctx.lineTo(x + step * 0.5, baseY - h2);
    }
    ctx.lineTo(drawW, drawH);
    ctx.closePath();
    ctx.fill();

    // Subtle ridge rim highlight when sun is setting
    if (sunAlpha > 0.08) {
      ctx.save();
      ctx.strokeStyle = `rgba(253, 186, 116, ${sunAlpha * 0.25})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = -step - offset; x <= drawW; x += step) {
        const index = Math.floor((x + scroll) / step);
        const h1 = Math.abs(Math.sin(index * 1.73 + 0.5)) * amp;
        const h2 = Math.abs(Math.cos(index * 2.41)) * (amp * 0.55);
        if (x === -step - offset) {
          ctx.moveTo(x, baseY - h1);
        } else {
          ctx.lineTo(x, baseY - h1);
        }
        ctx.lineTo(x + step * 0.5, baseY - h2);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawCitySkyline(
    ctx: CanvasRenderingContext2D,
    scroll: number,
    buildingColor: string,
    windowGlow: number,
    sunAlpha: number
  ): void {
    const blockW = 92;
    const drawW = this.viewWidth / this.cameraZoom + blockW;
    const drawH = this.viewHeight / this.cameraZoom + 200;
    const offset = ((scroll % blockW) + blockW) % blockW;
    for (let x = -blockW - offset; x <= drawW; x += blockW) {
      const idx = Math.floor((x + scroll) / blockW);
      const pseudo = Math.abs(Math.sin(idx * 12.9898) * 43758.5453) % 1;
      const bWidth = 58 + pseudo * 30;
      const bHeight = 140 + ((pseudo * 7.3) % 1) * 185;
      const by = this.viewHeight - bHeight - this.cameraY * 0.35;

      ctx.fillStyle = buildingColor;
      ctx.fillRect(x, by, bWidth, drawH - by);

      // Stepped crown or spire on select skyline towers
      if (idx % 3 === 0) {
        ctx.fillRect(x + bWidth * 0.22, by - 14, bWidth * 0.56, 14);
      }
      if (idx % 5 === 0) {
        ctx.fillRect(x + bWidth * 0.47, by - 36, 3, 24);
      }

      // Sunset rim highlight on right-facing edge
      if (sunAlpha > 0.1) {
        ctx.fillStyle = `rgba(251, 146, 60, ${sunAlpha * 0.22})`;
        ctx.fillRect(x + bWidth - 2.5, by, 2.5, drawH - by);
      }

      if (windowGlow > 0.08) {
        ctx.fillStyle = `rgba(251, 191, 36, ${windowGlow * 0.48})`;
        for (let wy = by + 18; wy < drawH - 40; wy += 24) {
          for (let wx = x + 10; wx < x + bWidth - 14; wx += 16) {
            if ((idx + Math.floor(wy) + Math.floor(wx)) % 5 !== 0) {
              ctx.fillRect(wx, wy, 7, 10);
            }
          }
        }
      }
    }
  }

  private drawPlatform(
    ctx: CanvasRenderingContext2D,
    p: Platform,
    windowGlow: number,
    sunAlpha: number
  ): void {
    if (p.kind === 'bridge') {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(p.x, p.y, p.width, 16);
      ctx.fillStyle = '#334155';
      ctx.fillRect(p.x, p.y + 3, p.width, 10);
      // Warm rim-lit top steel deck
      ctx.fillStyle = sunAlpha > 0.18 ? '#F59E0B' : '#38BDF8';
      ctx.fillRect(p.x, p.y, p.width, 4);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let tx = p.x; tx < p.x + p.width - 28; tx += 36) {
        ctx.moveTo(tx, p.y + 16);
        ctx.lineTo(tx + 18, p.y + 38);
        ctx.lineTo(tx + 36, p.y + 16);
      }
      ctx.stroke();
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(p.x, p.y + 38, p.width, 6);
      return;
    }

    const solidW = p.width - p.crumbleWidth;
    const wallTops = ['#243146', '#2B374B', '#212D42'];
    const wallBottoms = ['#0F172A', '#131C2E', '#0D1526'];
    const drawHeight = Math.max(p.height, this.viewHeight - p.y + 140);

    // Textured building facade gradient
    const facadeGrad = ctx.createLinearGradient(0, p.y, 0, p.y + drawHeight);
    facadeGrad.addColorStop(0, wallTops[p.tintIndex % wallTops.length]);
    facadeGrad.addColorStop(0.55, wallBottoms[p.tintIndex % wallBottoms.length]);
    facadeGrad.addColorStop(1, '#090E1A');
    ctx.fillStyle = facadeGrad;
    ctx.fillRect(p.x, p.y, solidW, drawHeight);

    // Subtle vertical concrete pilasters
    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    for (let px = p.x + 68; px < p.x + solidW - 24; px += 96) {
      ctx.fillRect(px, p.y + 20, 8, drawHeight - 20);
    }

    // Concrete roof ledge trim + recessed cornice shadow
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(p.x - 4, p.y + 16, solidW + 4, 5);
    ctx.fillStyle = '#334155';
    ctx.fillRect(p.x - 4, p.y, solidW + 4, 16);
    ctx.fillStyle = '#64748B';
    ctx.fillRect(p.x - 4, p.y, solidW + 4, 5);

    // Golden-orange sunset rim-light on top edge & right-facing wall
    const rimAlpha = 0.4 + sunAlpha * 0.6;
    const topRimColor =
      sunAlpha > 0.2
        ? `rgba(251, 146, 60, ${rimAlpha})`
        : `rgba(125, 211, 252, 0.55)`;
    ctx.fillStyle = topRimColor;
    ctx.fillRect(p.x - 4, p.y, solidW + 4, 3.2);

    const rightRimGrad = ctx.createLinearGradient(0, p.y, 0, p.y + 240);
    rightRimGrad.addColorStop(
      0,
      sunAlpha > 0.2 ? `rgba(253, 186, 116, ${0.72 * sunAlpha})` : 'rgba(125, 211, 252, 0.28)'
    );
    rightRimGrad.addColorStop(1, 'rgba(253, 186, 116, 0)');
    ctx.fillStyle = rightRimGrad;
    ctx.fillRect(p.x + solidW - 4, p.y, 4, 240);

    // Crumbling trailing edge with caution stripes
    if (p.crumbleWidth > 0 && p.crumbleOffsetY < this.viewHeight) {
      const cx = p.x + solidW;
      const cy = p.y + p.crumbleOffsetY;
      ctx.save();
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx, cy, p.crumbleWidth, 24);
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(cx, cy + 24, p.crumbleWidth, 18);

      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(cx, cy, p.crumbleWidth, 7);
      ctx.fillStyle = '#0F172A';
      for (let sx = 0; sx < p.crumbleWidth - 8; sx += 16) {
        ctx.fillRect(cx + sx, cy, 8, 7);
      }
      ctx.restore();
    }

    // Rooftop Railing
    if (p.hasRailing) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x + 12, p.y - 16);
      ctx.lineTo(p.x + solidW - 12, p.y - 16);
      for (let rx = p.x + 12; rx <= p.x + solidW - 12; rx += 42) {
        ctx.moveTo(rx, p.y);
        ctx.lineTo(rx, p.y - 16);
      }
      ctx.stroke();
    }

    // Rooftop Props (deterministic via windowSeed): AC unit, satellite dish, water tower
    if (solidW > 260) {
      const acX = p.x + solidW - 72;
      ctx.fillStyle = '#475569';
      drawRoundedRect(ctx, acX, p.y - 18, 34, 18, 2);
      ctx.fill();
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(acX + 11, p.y - 9, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(acX + 20, p.y - 14, 10, 2);
      ctx.fillRect(acX + 20, p.y - 10, 10, 2);
      ctx.fillRect(acX + 20, p.y - 6, 10, 2);
    }

    if (p.windowSeed % 3 === 0 && solidW > 340) {
      const dx = p.x + solidW * 0.55;
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(dx, p.y);
      ctx.lineTo(dx, p.y - 14);
      ctx.stroke();
      ctx.fillStyle = '#CBD5E1';
      ctx.beginPath();
      ctx.arc(dx + 2, p.y - 17, 10, Math.PI * 0.75, Math.PI * 1.85);
      ctx.fill();
    } else if (p.windowSeed % 4 === 1 && solidW > 460) {
      // Water tower on stilts
      const tx = p.x + solidW * 0.62;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(tx + 4, p.y);
      ctx.lineTo(tx + 8, p.y - 22);
      ctx.moveTo(tx + 28, p.y);
      ctx.lineTo(tx + 24, p.y - 22);
      ctx.stroke();
      ctx.fillStyle = '#64748B';
      drawRoundedRect(ctx, tx + 4, p.y - 46, 24, 24, 3);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(tx + 2, p.y - 46);
      ctx.lineTo(tx + 16, p.y - 56);
      ctx.lineTo(tx + 30, p.y - 46);
      ctx.closePath();
      ctx.fill();
    }

    // Tall antenna with blinking amber/red safety beacon
    if (p.hasAntenna) {
      const ax = p.x + 42;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax, p.y);
      ctx.lineTo(ax, p.y - 52);
      ctx.moveTo(ax - 9, p.y - 36);
      ctx.lineTo(ax + 9, p.y - 36);
      ctx.moveTo(ax - 6, p.y - 22);
      ctx.lineTo(ax + 6, p.y - 22);
      ctx.stroke();

      const beaconPulse = 0.35 + 0.65 * Math.max(0, Math.sin(this.worldTime * 4.5 + p.id));
      const beaconColor = p.id % 2 === 0 ? '239, 68, 68' : '245, 158, 11';
      ctx.fillStyle = `rgba(${beaconColor}, ${beaconPulse * 0.45})`;
      ctx.beginPath();
      ctx.arc(ax, p.y - 54, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(${beaconColor}, ${0.5 + beaconPulse * 0.5})`;
      ctx.beginPath();
      ctx.arc(ax, p.y - 54, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Detailed interior rooms: blinds, warm lamps, and subtle flickering neon signs
    const cols = Math.floor((solidW - 40) / 48);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < 4; r++) {
        const wx = p.x + 24 + c * 48;
        const wy = p.y + 38 + r * 52;
        const roomHash = p.windowSeed + c * 3 + r * 7;
        const lit = roomHash % 4 !== 0;

        // Window frame recess
        ctx.fillStyle = '#090F1E';
        ctx.fillRect(wx - 1.5, wy - 1.5, 27, 33);

        if (lit && windowGlow > 0.08) {
          const isWarmLamp = roomHash % 5 === 1;
          const isBlinds = roomHash % 3 === 0;
          ctx.fillStyle = isWarmLamp
            ? `rgba(251, 191, 36, ${0.24 + windowGlow * 0.52})`
            : `rgba(253, 224, 71, ${0.18 + windowGlow * 0.45})`;
          ctx.fillRect(wx, wy, 24, 30);

          if (isWarmLamp) {
            ctx.fillStyle = `rgba(255, 251, 235, ${0.35 + windowGlow * 0.5})`;
            ctx.beginPath();
            ctx.arc(wx + 12, wy + 16, 6.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
            ctx.fillRect(wx + 11, wy + 20, 2, 10);
          } else if (isBlinds) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
            ctx.fillRect(wx, wy + 4, 24, 2);
            ctx.fillRect(wx, wy + 9, 24, 2);
            ctx.fillRect(wx, wy + 14, 24, 2);
          }
        } else {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
          ctx.fillRect(wx, wy, 24, 30);
        }
      }
    }

    // Occasional subtle flickering neon facade sign on upper building face
    if (p.windowSeed % 5 === 2 && solidW > 300 && windowGlow > 0.25) {
      const flicker =
        Math.sin(this.worldTime * 19 + p.id) > -0.75 ? 1 : 0.35;
      const nx = p.x + 28;
      const ny = p.y + 22;
      const neonColor = p.id % 2 === 0 ? '34, 211, 238' : '244, 114, 182';
      ctx.fillStyle = `rgba(${neonColor}, ${0.22 * windowGlow * flicker})`;
      drawRoundedRect(ctx, nx - 3, ny - 2, 42, 10, 4);
      ctx.fill();
      ctx.fillStyle = `rgba(${neonColor}, ${0.85 * windowGlow * flicker})`;
      drawRoundedRect(ctx, nx, ny, 36, 5, 2);
      ctx.fill();
    }
  }

  private drawLaunchVent(ctx: CanvasRenderingContext2D, v: LaunchVent): void {
    // Pressurized upward launch steam pad
    ctx.fillStyle = '#0F172A';
    drawRoundedRect(ctx, v.x, v.y - 12, v.width, 12, 3);
    ctx.fill();

    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(v.x + 4, v.y - 14, v.width - 8, 4);

    // Upward steam plume
    const plumeH = v.triggeredTimer > 0 ? 78 : 34 + Math.sin(this.worldTime * 8) * 6;
    const grad = ctx.createLinearGradient(0, v.y - 12, 0, v.y - 12 - plumeH);
    grad.addColorStop(0, 'rgba(186, 230, 253, 0.72)');
    grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = grad;
    drawRoundedRect(ctx, v.x + 8, v.y - 12 - plumeH, v.width - 16, plumeH, 8);
    ctx.fill();

    // Upward chevron hint
    const cx = v.x + v.width * 0.5;
    const cy = v.y - 26 - ((this.worldTime * 34) % 16);
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 5);
    ctx.lineTo(cx, cy - 4);
    ctx.lineTo(cx + 8, cy + 5);
    ctx.stroke();
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle): void {
    if (o.kind === 'crate') {
      ctx.fillStyle = '#B45309';
      drawRoundedRect(ctx, o.x, o.y, o.width, o.height, 4);
      ctx.fill();
      ctx.strokeStyle = '#FCD34D';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(o.x + 4, o.y + 4, o.width - 8, o.height - 8);
      ctx.beginPath();
      ctx.moveTo(o.x + 5, o.y + 5);
      ctx.lineTo(o.x + o.width - 5, o.y + o.height - 5);
      ctx.stroke();
    } else if (o.kind === 'barrier_low') {
      ctx.fillStyle = '#EA580C';
      drawRoundedRect(ctx, o.x, o.y, o.width, o.height, 4);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(o.x + 3, o.y + 10, o.width - 6, 8);
      ctx.fillRect(o.x + 3, o.y + 28, o.width - 6, 8);
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(o.x - 3, o.y + o.height - 6, o.width + 6, 6);
    } else if (o.kind === 'beam_high' || o.kind === 'laser_gantry') {
      // Overhead steel gantry supports
      ctx.fillStyle = '#334155';
      ctx.fillRect(o.x + 10, o.y - 260, 6, 260);
      ctx.fillRect(o.x + o.width - 16, o.y - 260, 6, 260);

      ctx.fillStyle = '#1E293B';
      drawRoundedRect(ctx, o.x, o.y, o.width, o.height, 6);
      ctx.fill();

      if (o.kind === 'laser_gantry') {
        // Emitter nodes at bottom corners
        ctx.fillStyle = '#991B1B';
        ctx.fillRect(o.x + 4, o.y + o.height - 8, 12, 8);
        ctx.fillRect(o.x + o.width - 16, o.y + o.height - 8, 12, 8);

        if (o.laserActive) {
          const pulse = 0.72 + 0.28 * Math.sin(this.worldTime * 30);
          ctx.fillStyle = `rgba(239, 68, 68, ${pulse * 0.4})`;
          ctx.fillRect(o.x + 12, o.y + o.height - 4, o.width - 24, 12);
          ctx.fillStyle = '#EF4444';
          ctx.fillRect(o.x + 12, o.y + o.height - 1, o.width - 24, 5);
          ctx.fillStyle = '#FCA5A5';
          ctx.fillRect(o.x + 12, o.y + o.height, o.width - 24, 2);
        } else {
          // Charging telegraph
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
          ctx.setLineDash([5, 5]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(o.x + 14, o.y + o.height + 1);
          ctx.lineTo(o.x + o.width - 14, o.y + o.height + 1);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else {
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(o.x + 4, o.y + o.height - 12, o.width - 8, 8);
      }

      // Downward slide chevron indicator
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 2.5;
      const cx = o.x + o.width * 0.5;
      const cy = o.y + o.height * 0.44;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy - 5);
      ctx.lineTo(cx, cy + 5);
      ctx.lineTo(cx + 10, cy - 5);
      ctx.stroke();
    } else if (o.kind === 'drone') {
      const dx = o.x;
      const dy = o.y;

      // Glowing red searchlight cone sweeping forward/down
      const coneGrad = ctx.createLinearGradient(dx + 6, dy + 16, dx - 95, dy + 95);
      coneGrad.addColorStop(0, 'rgba(239, 68, 68, 0.34)');
      coneGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(dx + 8, dy + 16);
      ctx.lineTo(dx - 95, dy + 82);
      ctx.lineTo(dx - 55, dy + 108);
      ctx.closePath();
      ctx.fill();

      // Drone chassis
      ctx.fillStyle = '#0F172A';
      drawRoundedRect(ctx, dx, dy + 4, o.width, o.height - 6, 8);
      ctx.fill();
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Rotor blades
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(dx - 5, dy, o.width + 10, 4);

      // Glowing red eye
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(dx + 10, dy + 15, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FCA5A5';
      ctx.beginPath();
      ctx.arc(dx + 9, dy + 14, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawCollectible(ctx: CanvasRenderingContext2D, c: Collectible): void {
    const bob = Math.sin(this.worldTime * 5 + c.bobOffset) * 5;
    const cx = c.x;
    const cy = c.y + bob;

    if (c.kind === 'shard') {
      ctx.save();
      ctx.translate(cx, cy);

      // Soft radial golden halo
      const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
      halo.addColorStop(0, 'rgba(254, 240, 138, 0.45)');
      halo.addColorStop(0.6, 'rgba(245, 158, 11, 0.16)');
      halo.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();

      // Orbiting light motes
      for (let m = 0; m < 2; m++) {
        const orbitAngle = this.worldTime * 4.2 + c.bobOffset + m * Math.PI;
        const ox = Math.cos(orbitAngle) * 14;
        const oy = Math.sin(orbitAngle) * 7;
        ctx.fillStyle = 'rgba(254, 249, 195, 0.85)';
        ctx.beginPath();
        ctx.arc(ox, oy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rotating multi-faceted crystal geometry
      const spinScale = 0.65 + 0.35 * Math.abs(Math.cos(this.worldTime * 3.4 + c.bobOffset));
      ctx.scale(spinScale, 1);

      // Left sunlit facet
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(-10, 0);
      ctx.lineTo(0, 13);
      ctx.closePath();
      ctx.fill();

      // Right amber facet
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(10, 0);
      ctx.lineTo(0, 13);
      ctx.closePath();
      ctx.fill();

      // Lower shadow bevel
      ctx.fillStyle = 'rgba(180, 83, 9, 0.42)';
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.lineTo(0, 13);
      ctx.closePath();
      ctx.fill();

      // Inner glowing crystal core
      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(4.5, 0);
      ctx.lineTo(0, 6.5);
      ctx.lineTo(-4.5, 0);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      // Crisp 4-point inner sparkle glint
      const glint = 0.45 + 0.55 * Math.max(0, Math.sin(this.worldTime * 6.5 + c.bobOffset));
      if (glint > 0.5) {
        ctx.save();
        ctx.translate(cx - 2, cy - 4);
        ctx.strokeStyle = `rgba(255, 255, 255, ${glint})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-3.5, 0);
        ctx.lineTo(3.5, 0);
        ctx.moveTo(0, -3.5);
        ctx.lineTo(0, 3.5);
        ctx.stroke();
        ctx.restore();
      }
    } else if (c.kind === 'shield') {
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (c.kind === 'magnet') {
      ctx.strokeStyle = '#F472B6';
      ctx.lineWidth = 3;
      ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FCE7F3';
      ctx.fillRect(cx - 5, cy - 5, 10, 10);
    }
  }

  private drawAfterimageSilhouette(ctx: CanvasRenderingContext2D, a: Afterimage): void {
    ctx.save();
    ctx.globalAlpha = a.alpha * 0.46;
    ctx.translate(a.x, a.y);
    ctx.rotate(0.35);
    ctx.fillStyle = a.color;

    // Head
    ctx.beginPath();
    ctx.arc(2, -57, 8, 0, Math.PI * 2);
    ctx.fill();

    // Torso
    drawRoundedRect(ctx, -8, -48, 16, 26, 6);
    ctx.fill();

    // Trailing stride limbs
    ctx.strokeStyle = a.color;
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(-14, -10);
    ctx.lineTo(-20, -2);
    ctx.moveTo(2, -24);
    ctx.lineTo(13, -12);
    ctx.lineTo(16, -3);
    ctx.stroke();
    ctx.restore();
  }

  private drawScarf(ctx: CanvasRenderingContext2D): void {
    if (this.scarf.length < 2) return;
    const char = this.getChar();
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < this.scarf.length - 1; i++) {
      const a = this.scarf[i];
      const b = this.scarf[i + 1];
      ctx.strokeStyle = char.scarfColor;
      const baseWidth = this.characterId === 'solaris' ? 12 : 9;
      ctx.lineWidth = Math.max(2.2, baseWidth - i * 0.68);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Silk highlight ridge
      ctx.strokeStyle =
        this.characterId === 'vespera'
          ? 'rgba(224, 242, 254, 0.72)'
          : 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = Math.max(1, 3 - i * 0.22);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 1);
      ctx.lineTo(b.x, b.y - 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawRunner(ctx: CanvasRenderingContext2D): void {
    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 18) % 2 === 0) {
      return;
    }

    const char = this.getChar();

    ctx.save();
    ctx.translate(this.playerX, this.playerY);
    ctx.scale(this.scaleX, this.scaleY);

    // Soft colored light aura around the runner
    const auraCenterY = this.sliding ? -16 : -34;
    const auraRgb =
      this.characterId === 'solaris'
        ? '251, 191, 36'
        : this.characterId === 'vespera'
        ? '34, 211, 238'
        : '56, 189, 248';
    const auraGrad = ctx.createRadialGradient(0, auraCenterY, 6, 0, auraCenterY, 54);
    auraGrad.addColorStop(0, `rgba(${auraRgb}, ${this.dashing ? 0.36 : 0.22})`);
    auraGrad.addColorStop(1, `rgba(${auraRgb}, 0)`);
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, auraCenterY, 54, 0, Math.PI * 2);
    ctx.fill();

    // Solaris subtle magnetic aura ring
    if (this.characterId === 'solaris') {
      const auraPulse = 0.14 + 0.08 * Math.sin(this.worldTime * 5);
      ctx.strokeStyle = `rgba(251, 191, 36, ${auraPulse + 0.15})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, auraCenterY, 46, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Vespera glide wings indicator
    if (this.gliding) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.38)';
      ctx.beginPath();
      ctx.moveTo(-4, -44);
      ctx.lineTo(-36, -58);
      ctx.lineTo(-18, -31);
      ctx.closePath();
      ctx.fill();
    }

    // Shield bubble
    if (this.hasShield) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, auraCenterY, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Dash readiness bar under feet while recharging
    if (this.phase === 'PLAYING' && this.dashCooldown > 0) {
      const effectiveCooldown = char.dashCooldown * this.getDifficulty().dashCooldownScale;
      const ready = 1 - this.dashCooldown / effectiveCooldown;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.fillRect(-14, 4, 28, 3);
      ctx.fillStyle = char.trailColor;
      ctx.fillRect(-14, 4, 28 * ready, 3);
    }

    if (this.flipping) {
      ctx.translate(0, -32);
      ctx.rotate(this.flipAngle);
      ctx.translate(0, 32);
    }

    if (this.sliding) {
      // Sleek low slide pose
      ctx.fillStyle = char.suitColor;
      drawRoundedRect(ctx, -18, -22, 34, 15, 6);
      ctx.fill();

      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(6, -12);
      ctx.lineTo(24, -4);
      ctx.stroke();

      // Sneaker highlight
      ctx.fillStyle = char.accentColor;
      ctx.beginPath();
      ctx.arc(24, -4, 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Head + glowing visor
      ctx.fillStyle = this.characterId === 'solaris' ? '#FEF3C7' : '#F8FAFC';
      ctx.beginPath();
      ctx.arc(-10, -26, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = this.characterId === 'vespera' ? '#22D3EE' : '#FDE047';
      ctx.fillRect(-6, -28, 5.5, 3);
    } else {
      const cycle = this.grounded ? this.runCycle : 0.85;
      const stride = this.grounded ? Math.sin(cycle) : 0.78;
      const kneeLift = this.grounded ? Math.max(0, Math.cos(cycle)) : 0.5;
      const bounce = this.grounded ? Math.abs(Math.cos(cycle)) * 3.8 : 0;
      const lean = this.dashing ? 0.38 : this.gliding ? 0.08 : 0.2;

      ctx.translate(0, -bounce);
      ctx.rotate(lean);

      // Articulated Back Leg (hip -> knee -> ankle + shoe)
      const backHipX = -2;
      const backHipY = -24;
      const backKneeX = -stride * 12 + 2;
      const backKneeY = -12 - (1 - kneeLift) * 3;
      const backFootX = -stride * 17 - 4;
      const backFootY = -2 - Math.max(0, -stride) * 4;

      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(backHipX, backHipY);
      ctx.lineTo(backKneeX, backKneeY);
      ctx.lineTo(backFootX, backFootY);
      ctx.stroke();

      // Back Arm (shoulder -> elbow -> hand)
      ctx.strokeStyle = char.suitColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-1, -44);
      ctx.lineTo(stride * 9 - 2, -35);
      ctx.lineTo(stride * 15 + 3, -30);
      ctx.stroke();

      // Torso with subtle sheen
      ctx.fillStyle = this.dashing ? char.trailColor : char.suitColor;
      drawRoundedRect(ctx, -8, -49, 16, 27, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      drawRoundedRect(ctx, -6, -47, 7, 22, 3);
      ctx.fill();

      // Solaris chestplate gold trim / accent sash
      if (this.characterId === 'solaris') {
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(-5, -45, 11, 7);
      } else {
        ctx.fillStyle = char.accentColor;
        ctx.fillRect(-7, -30, 14, 3);
      }

      // Articulated Front Leg (hip -> knee -> ankle + shoe)
      const frontHipX = 1;
      const frontHipY = -24;
      const frontKneeX = stride * 13 + 3;
      const frontKneeY = -12 - kneeLift * 4;
      const frontFootX = stride * 15 - 2;
      const frontFootY = -2 - Math.max(0, stride) * 4;

      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(frontHipX, frontHipY);
      ctx.lineTo(frontKneeX, frontKneeY);
      ctx.lineTo(frontFootX, frontFootY);
      ctx.stroke();

      // Front sneaker highlight
      ctx.fillStyle = char.accentColor;
      drawRoundedRect(ctx, frontFootX - 3, frontFootY - 2, 8, 4, 2);
      ctx.fill();

      // Head + headband + glowing visor/eyes
      ctx.fillStyle = this.characterId === 'vespera' ? '#EDE9FE' : '#F8FAFC';
      ctx.beginPath();
      ctx.arc(2, -58, 8.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = char.scarfColor;
      ctx.fillRect(-6, -62, 16, 3.5);

      const visorColor =
        this.characterId === 'vespera'
          ? '#22D3EE'
          : this.characterId === 'solaris'
          ? '#FDE047'
          : '#38BDF8';
      ctx.fillStyle = visorColor;
      drawRoundedRect(ctx, 4, -59, 6.5, 3.2, 1.5);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(6.5, -58.5, 2.5, 1.5);

      // Articulated Front Arm (shoulder -> elbow -> forearm)
      ctx.strokeStyle = char.accentColor;
      ctx.lineWidth = 5.2;
      ctx.beginPath();
      ctx.moveTo(2, -44);
      ctx.lineTo(-stride * 9 + 4, -34);
      ctx.lineTo(-stride * 13 + 11, -31);
      ctx.stroke();
    }

    ctx.restore();
  }
}
