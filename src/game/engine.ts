import { SoundEngine } from './audio';
import {
  Afterimage,
  CHARACTERS,
  CharacterConfig,
  CharacterId,
  Collectible,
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

const BEST_DISTANCE_KEY = 'suncrest_run_best_distance';
const SELECTED_CHARACTER_KEY = 'suncrest_run_character';
const VIRTUAL_HEIGHT = 720;
const BASE_GROUND_Y = 530;
const GRAVITY = 2650;
const JUMP_VELOCITY = -885;
const DOUBLE_JUMP_VELOCITY = -790;
const LAUNCH_VENT_VELOCITY = -1150;
const FAST_FALL_GRAVITY = 2050;
const GLIDE_MAX_FALL_SPEED = 175;
const COYOTE_TIME = 0.115;
const JUMP_BUFFER_TIME = 0.125;
const PARTICLE_POOL_SIZE = 220;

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

  // Simulation time & juice
  private worldTime: number = 0;
  private hitstopTimer: number = 0;
  private shakeTimer: number = 0;
  private shakeIntensity: number = 0;
  private flashAlpha: number = 0;
  private cameraY: number = 0;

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
  private flipAngle: number = 0;
  private flipping: boolean = false;

  private scarf: ScarfNode[] = [];
  private afterimages: Afterimage[] = [];

  // Input flags
  private jumpHeld: boolean = false;
  private slideHeld: boolean = false;

  // World progression
  private speed: number = 445;
  private distancePx: number = 0;
  private bestDistance: number = 0;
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
      const saved = localStorage.getItem(BEST_DISTANCE_KEY);
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed > 0) {
          this.bestDistance = parsed;
        }
      }
      const savedChar = localStorage.getItem(SELECTED_CHARACTER_KEY) as CharacterId | null;
      if (savedChar && CHARACTERS[savedChar]) {
        this.characterId = savedChar;
      }
    } catch {
      this.bestDistance = 0;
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

  public getCharacterId(): CharacterId {
    return this.characterId;
  }

  private initScenery(): void {
    this.clouds = [];
    for (let i = 0; i < 9; i++) {
      this.clouds.push({
        x: Math.random() * 1600,
        y: 55 + Math.random() * 210,
        w: 110 + Math.random() * 140,
        h: 22 + Math.random() * 18,
        speed: 14 + Math.random() * 22,
        alpha: 0.14 + Math.random() * 0.16,
      });
    }

    this.stars = [];
    for (let i = 0; i < 90; i++) {
      this.stars.push({
        xRatio: Math.random(),
        yRatio: Math.random() * 0.64,
        size: 1 + Math.random() * 1.9,
        twinkleOffset: Math.random() * Math.PI * 2,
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
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.max(1, Math.floor(width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(height * this.dpr));

    const aspect = width / Math.max(1, height);
    this.viewHeight = VIRTUAL_HEIGHT;
    this.viewWidth = Math.max(760, VIRTUAL_HEIGHT * aspect);
    this.playerX = Math.min(240, Math.max(140, this.viewWidth * 0.18));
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
    }
    if (active && !wasHeld && this.grounded && !this.sliding && !this.dashing) {
      this.startSlide();
    }
  }

  public pressDash(): void {
    if (this.phase !== 'PLAYING') return;
    this.sound.unlock();
    if (this.dashing || this.dashCooldown > 0) return;

    const char = this.getChar();
    this.dashing = true;
    this.dashTimer = char.dashDuration;
    this.dashCooldown = char.dashCooldown;
    this.sliding = false;
    this.gliding = false;
    this.playerVy = Math.min(this.playerVy, 0) * 0.2;
    this.scaleX = 1.32;
    this.scaleY = 0.72;
    this.sound.playDash();
    this.addShake(4.5, 0.12);

    for (let i = 0; i < 16; i++) {
      this.spawnParticle({
        x: this.playerX - 8,
        y: this.playerY - 30 + (Math.random() - 0.5) * 34,
        vx: -280 - Math.random() * 240,
        vy: (Math.random() - 0.5) * 90,
        size: 2.5 + Math.random() * 3.5,
        life: 0.25 + Math.random() * 0.2,
        color: i % 2 === 0 ? char.trailColor : '#F8FAFC',
        gravity: 0,
        kind: 'spark',
      });
    }
  }

  private startSlide(): void {
    this.sliding = true;
    this.slideTimer = 0.68;
    this.scaleX = 1.24;
    this.scaleY = 0.74;
    this.sound.playSlide();
  }

  private tryExecuteJump(): void {
    if (this.dashing) return;

    const char = this.getChar();
    const canGroundJump = this.grounded || this.coyoteTimer > 0;
    if (canGroundJump) {
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.sliding = false;
      this.jumpsUsed = 1;
      this.playerVy = JUMP_VELOCITY;
      this.scaleX = 0.82;
      this.scaleY = 1.24;
      this.flipping = false;
      this.flipAngle = 0;
      this.sound.playJump(false);
      this.emitBurst(this.playerX, this.playerY, 9, '#CBD5E1', 160, 'dust');
      return;
    }

    if (this.jumpsUsed < char.maxJumps) {
      this.jumpBufferTimer = 0;
      this.sliding = false;
      this.jumpsUsed += 1;
      this.playerVy = DOUBLE_JUMP_VELOCITY;
      this.scaleX = 0.86;
      this.scaleY = 1.18;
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
    this.phase = nextPhase;
    this.worldTime = 0;
    this.hitstopTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.flashAlpha = 0;

    this.speed = nextPhase === 'TITLE_MENU' ? 390 : 445;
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
    this.dashing = false;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.invulnTimer = 0;
    this.hasShield = false;
    this.magnetTimer = 0;
    this.gliding = false;
    this.scaleX = 1;
    this.scaleY = 1;
    this.flipping = false;
    this.flipAngle = 0;
    this.cameraY = 0;

    this.clearInputs();

    this.scarf = [];
    for (let i = 0; i < 10; i++) {
      this.scarf.push({ x: this.playerX - i * 8, y: this.playerY - 48 });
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
    const horizonX = this.viewWidth + 760;
    let safety = 0;
    while (this.generatedUntilX < horizonX && safety < 14) {
      safety++;
      this.spawnNextChunk();
    }
  }

  private spawnNextChunk(): void {
    const distMeters = this.distancePx / 32;
    const isAttract = this.phase === 'TITLE_MENU';

    const inTwilight = distMeters >= 250 && distMeters < 600;
    const inOverdrive = distMeters >= 600;
    const difficulty = clamp01(distMeters / 950);

    // Gap scaling across Dusk -> Twilight -> Starlight Overdrive
    const allowGap = isAttract ? Math.random() < 0.45 : distMeters > 55 && Math.random() < (inOverdrive ? 0.68 : 0.56);
    const minGap = inOverdrive ? 155 : inTwilight ? 130 : 105;
    const maxSafeGap = inOverdrive
      ? 295
      : inTwilight
      ? 250
      : 195;
    const gap = allowGap ? minGap + Math.random() * (maxSafeGap - minGap) : 0;

    let nextY = this.lastPlatformY;
    if (gap > 0) {
      const deltaY = (Math.random() - 0.48) * 112;
      nextY = Math.max(415, Math.min(575, this.lastPlatformY + deltaY));
    }

    const isBridge = gap === 0 && Math.random() < 0.2;
    const width = isBridge
      ? 280 + Math.random() * 130
      : Math.max(360, 500 + Math.random() * 420 - difficulty * 115);

    const hasCrumble =
      !isAttract &&
      !isBridge &&
      gap > 0 &&
      distMeters > 110 &&
      width > 400 &&
      Math.random() < (inOverdrive ? 0.52 : 0.34);
    const crumbleWidth = hasCrumble ? 88 : 0;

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

    if (!isAttract && safeEnd - safeStart > 130) {
      // Rapid back-to-back overdrive combo: Laser Gantry slide directly before edge gap
      if (inOverdrive && Math.random() < 0.38 && safeEnd - safeStart > 260) {
        const gantryX = safeEnd - 150;
        this.obstacles.push({
          id: this.nextEntityId++,
          kind: 'laser_gantry',
          x: gantryX,
          y: nextY - 118,
          width: 118,
          height: 78,
          vx: 0,
          baseY: nextY - 118,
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
            x: gantryX + 18 + s * 40,
            y: nextY - 20,
            radius: 10,
            collected: false,
            bobOffset: s * 0.4,
          });
        }
      } else {
        let cursorX = safeStart;
        let spawnedAny = false;

        while (cursorX < safeEnd - 75) {
          const roll = Math.random();
          const spacing = (inOverdrive ? 205 : inTwilight ? 235 : 265) + Math.random() * 145;

          if (roll < 0.17 && distMeters > 80) {
            // Launch Steam Vent propelling player to high-altitude shard arc!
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
            // Crate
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
          } else if (roll < 0.62 && distMeters > 45) {
            // Laser Gantry (pulsing red laser in Twilight/Overdrive, or solid overhead gantry in Dusk)
            const isLaser = distMeters > 140 || Math.random() < 0.45;
            this.obstacles.push({
              id: this.nextEntityId++,
              kind: isLaser ? 'laser_gantry' : 'beam_high',
              x: cursorX,
              y: nextY - 118,
              width: 114,
              height: 78,
              vx: 0,
              baseY: nextY - 118,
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
          } else if (roll < 0.78 && distMeters > 90) {
            // Low orange hazard barrier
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
          } else if (distMeters > 120) {
            // Vertically patrolling Security Drone with red searchlight
            const droneBaseY = nextY - 70;
            this.obstacles.push({
              id: this.nextEntityId++,
              kind: 'drone',
              x: cursorX + 260,
              y: droneBaseY,
              width: 46,
              height: 28,
              vx: -(125 + difficulty * 115),
              baseY: droneBaseY,
              smashed: false,
              passed: false,
              nearMissed: false,
              phase: Math.random() * Math.PI * 2,
              laserActive: false,
            });
            this.droneWarnings.push({
              y: droneBaseY + 14,
              timer: 0.75,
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
        } else if (Math.random() < 0.16 && (!this.hasShield || this.magnetTimer <= 0)) {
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
    // 0-250m Dusk: 445 -> 495
    // 250-600m Twilight (+25% step & ramp): 555 -> 670
    // 600m+ Starlight Overdrive (+50% step & ramp): 685 -> 920
    if (distMeters < 250) {
      return 445 + (distMeters / 250) * 50;
    }
    if (distMeters < 600) {
      const t = (distMeters - 250) / 350;
      return 555 + t * 115;
    }
    const overT = clamp01((distMeters - 600) / 900);
    return 695 + overT * 225;
  }

  private update(dt: number): void {
    this.worldTime += dt;

    if (this.phase === 'PAUSED' || this.phase === 'GAME_OVER') {
      this.updateParticles(dt);
      this.updateFloatingTexts(dt);
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 3.5);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 4);
      return;
    }

    const char = this.getChar();

    if (this.phase === 'TITLE_MENU') {
      this.runTitleAutopilot();
    }

    const distMeters = this.distancePx / 32;
    if (this.phase === 'PLAYING') {
      const targetSpeed = this.getTargetSpeedForDistance(distMeters);
      this.speed = lerp(this.speed, targetSpeed, dt * 1.6);
    }

    const activeSpeed = this.dashing ? this.speed + 540 : this.speed;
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

    // Slide handling
    if (this.sliding) {
      this.slideTimer -= dt;
      const underBeam = this.isPlayerUnderBeam();
      if (!this.grounded) {
        this.sliding = false;
      } else if (this.slideTimer <= 0 && !this.slideHeld && !underBeam) {
        this.sliding = false;
      } else if (this.slideHeld && this.slideTimer < 0.1) {
        this.slideTimer = 0.1;
      }
      if (this.sliding && Math.random() < 0.65) {
        this.spawnParticle({
          x: this.playerX - 10,
          y: this.playerY - 2,
          vx: -140 - Math.random() * 90,
          vy: -30 - Math.random() * 60,
          size: 2.2 + Math.random() * 2,
          life: 0.22,
          color: '#F59E0B',
          gravity: 500,
          kind: 'spark',
        });
      }
    }

    // Vertical physics + Vespera Low-Gravity Glide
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
          this.playerVy += GRAVITY * 0.22 * dt;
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
          this.playerVy += (GRAVITY + extraGravity) * dt;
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
        const impact = Math.min(1, this.playerVy / 950);
        this.scaleX = 1 + 0.28 * impact;
        this.scaleY = 1 - 0.24 * impact;
        this.flipping = false;
        this.flipAngle = 0;
        this.gliding = false;
        this.sound.playLand(impact);
        this.emitBurst(this.playerX, targetY, 8, '#E2E8F0', 140, 'dust');
        if (this.slideHeld && !this.dashing) {
          this.startSlide();
        }
      }
      this.playerY = targetY;
      this.playerVy = 0;
      this.grounded = true;
      this.jumpsUsed = 0;
    } else {
      this.grounded = false;
    }

    // Jump buffer execution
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

    // Squash & stretch recovery
    this.scaleX = lerp(this.scaleX, 1, Math.min(1, dt * 14));
    this.scaleY = lerp(this.scaleY, 1, Math.min(1, dt * 14));
    this.runCycle += (activeSpeed / 420) * dt * 11.5;

    if (this.flipping) {
      this.flipAngle += dt * 15.5;
      if (this.flipAngle >= Math.PI * 2) {
        this.flipping = false;
        this.flipAngle = 0;
      }
    }

    // Camera subtle vertical tracking
    const targetCamY = Math.min(40, (this.playerY - BASE_GROUND_Y) * 0.25);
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
    if (this.grounded && currentPlat) {
      const distToEdge = currentPlat.x + currentPlat.width - this.playerX;
      if (distToEdge < 75 && distToEdge > 5) {
        this.grounded = false;
        this.playerVy = JUMP_VELOCITY * 0.96;
        this.scaleX = 0.84;
        this.scaleY = 1.2;
      }
    }
  }

  private isPlayerUnderBeam(): boolean {
    const px1 = this.playerX - 13;
    const px2 = this.playerX + 13;
    for (const o of this.obstacles) {
      if (o.kind === 'beam_high' || o.kind === 'laser_gantry') {
        if (px2 > o.x && px1 < o.x + o.width && this.playerY > o.y + o.height) {
          return true;
        }
      }
    }
    return false;
  }

  private updateScarf(dt: number, activeSpeed: number): void {
    if (this.scarf.length === 0) return;
    const neckX = this.playerX - (this.sliding ? 10 : 2);
    const neckY = this.playerY - (this.sliding ? 22 : 50);
    this.scarf[0].x = neckX;
    this.scarf[0].y = neckY;

    const segLen = this.characterId === 'solaris' ? 8.5 : 7.5;
    for (let i = 1; i < this.scarf.length; i++) {
      const prev = this.scarf[i - 1];
      const curr = this.scarf[i];
      curr.x -= activeSpeed * dt * 0.48;
      curr.y += Math.sin(this.worldTime * 14 + i * 0.9) * 32 * dt + 26 * dt;

      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      if (dist > segLen) {
        curr.x = prev.x + (dx / dist) * segLen;
        curr.y = prev.y + (dy / dist) * segLen;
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
          this.emitBurst(c.x, c.y, 10, '#FBBF24', 180, 'shard');
          if (this.combo >= 2) {
            this.addFloatingText(c.x, c.y - 12, `+${pts} x${this.combo}`, '#FDE047');
          }
        } else if (c.kind === 'shield') {
          this.hasShield = true;
          this.bonusScore += 100;
          this.sound.playPowerup('shield');
          this.emitBurst(c.x, c.y, 16, '#38BDF8', 220, 'spark');
          this.addFloatingText(c.x, c.y - 16, 'SHIELD READY', '#38BDF8');
        } else if (c.kind === 'magnet') {
          this.magnetTimer = 8.0;
          this.bonusScore += 100;
          this.sound.playPowerup('magnet');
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

        if (this.dashing && smashable) {
          o.smashed = true;
          const pts = isDrone ? 150 : 75;
          this.bonusScore += pts;
          this.hitstopTimer = isDrone ? 0.065 : 0.042;
          this.addShake(isDrone ? 9 : 6, isDrone ? 0.22 : 0.16);
          this.sound.playSmash();
          this.emitBurst(
            (ox1 + ox2) * 0.5,
            (oy1 + oy2) * 0.5,
            isDrone ? 24 : 16,
            isDrone ? '#EF4444' : '#F59E0B',
            isDrone ? 300 : 250,
            'debris'
          );
          this.addFloatingText(o.x, oy1 - 12, `SMASH +${pts}`, '#FBBF24');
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
          this.sound.playShieldBreak();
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
    this.clearInputs();
    this.sound.playGameOver();

    this.emitBurst(this.playerX, this.playerY - 32, 24, '#EF4444', 300, 'spark');

    const dist = Math.floor(this.distancePx / 32);
    if (dist > this.bestDistance) {
      this.bestDistance = dist;
      this.isNewBest = true;
      try {
        localStorage.setItem(BEST_DISTANCE_KEY, String(this.bestDistance));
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
    const distMeters = this.phase === 'TITLE_MENU' ? 90 : this.distancePx / 32;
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
    this.onHudUpdate({
      distance: dist,
      bestDistance: Math.max(this.bestDistance, dist),
      score: dist * 2 + this.bonusScore,
      shards: this.shardsCollected,
      shardStreak: this.shardStreak,
      combo: this.combo,
      hasShield: this.hasShield,
      magnetRatio: Math.max(0, this.magnetTimer / 8.0),
      dashRatio: this.dashCooldown <= 0 ? 1 : Math.max(0, 1 - this.dashCooldown / char.dashCooldown),
      biomeLabel: theme.label,
      characterId: this.characterId,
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
    const distMeters = this.phase === 'TITLE_MENU' ? 90 : this.distancePx / 32;

    // 1. Sky Gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, this.viewHeight);
    skyGrad.addColorStop(0, lerpColor(theme.a.skyTop, theme.b.skyTop, theme.t));
    skyGrad.addColorStop(0.55, lerpColor(theme.a.skyMid, theme.b.skyMid, theme.t));
    skyGrad.addColorStop(1, lerpColor(theme.a.skyHorizon, theme.b.skyHorizon, theme.t));
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);

    // 2. Stars
    const starAlpha = lerp(theme.a.starAlpha, theme.b.starAlpha, theme.t);
    if (starAlpha > 0.02) {
      for (const s of this.stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(this.worldTime * 2.2 + s.twinkleOffset);
        ctx.fillStyle = `rgba(248, 250, 252, ${starAlpha * twinkle})`;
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
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
    }

    // 3. Setting Sun (Dusk -> Twilight) & Glowing Crescent Moon (Twilight -> Starlight Overdrive)
    const sunAlpha = lerp(theme.a.sunAlpha, theme.b.sunAlpha, theme.t);
    if (sunAlpha > 0.02) {
      const sunX = this.viewWidth * 0.72;
      const sunY = this.viewHeight * lerp(theme.a.sunYRatio, theme.b.sunYRatio, theme.t);
      const sunColor = lerpColor(theme.a.sunColor, theme.b.sunColor, theme.t);
      ctx.save();
      ctx.globalAlpha = sunAlpha;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, 175);
      sunGlow.addColorStop(0, sunColor);
      sunGlow.addColorStop(0.35, 'rgba(255, 210, 140, 0.22)');
      sunGlow.addColorStop(1, 'rgba(255, 210, 140, 0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 175, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = sunColor;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const moonAlpha = lerp(theme.a.moonAlpha, theme.b.moonAlpha, theme.t);
    if (moonAlpha > 0.03) {
      const moonX = this.viewWidth * 0.78;
      const moonY = this.viewHeight * 0.21;
      ctx.save();
      ctx.globalAlpha = moonAlpha;
      const moonGlow = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 110);
      moonGlow.addColorStop(0, 'rgba(224, 242, 254, 0.32)');
      moonGlow.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = moonGlow;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 110, 0, Math.PI * 2);
      ctx.fill();

      // Crescent moon cutout via two arcs
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lerpColor(theme.a.skyTop, theme.b.skyTop, theme.t);
      ctx.beginPath();
      ctx.arc(moonX + 12, moonY - 7, 27, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Clouds
    for (const c of this.clouds) {
      ctx.fillStyle = `rgba(255, 246, 234, ${c.alpha * (1 - moonAlpha * 0.45)})`;
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, c.w, c.h, c.h * 0.5);
      ctx.fill();
    }

    // 5. Distant Alpine Ridges (Parallax 0.08x)
    const farScroll = (this.phase === 'TITLE_MENU' ? this.worldTime * 390 : this.distancePx) * 0.08;
    ctx.fillStyle = lerpColor(theme.a.farMountain, theme.b.farMountain, theme.t);
    this.drawMountainLayer(ctx, farScroll, 415 - this.cameraY * 0.15, 110, 260);

    // 6. Mid-ground City Skyline (Parallax 0.22x)
    const midScroll = (this.phase === 'TITLE_MENU' ? this.worldTime * 390 : this.distancePx) * 0.22;
    const midColor = lerpColor(theme.a.midCity, theme.b.midCity, theme.t);
    const windowGlow = lerp(theme.a.windowGlowAlpha, theme.b.windowGlowAlpha, theme.t);
    this.drawCitySkyline(ctx, midScroll, midColor, windowGlow);

    // Camera shake + subtle vertical follow for foreground
    ctx.save();
    ctx.translate(shakeX, shakeY - this.cameraY);

    // 7. Foreground Platforms / Rooftops
    for (const p of this.platforms) {
      this.drawPlatform(ctx, p, windowGlow);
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

    // 11. Afterimages
    for (const a of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = a.alpha * 0.55;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.roundRect(a.x - a.width * 0.5, a.y - a.height, a.width, a.height, 8);
      ctx.fill();
      ctx.restore();
    }

    // 12. Runner + Scarf/Trail
    this.drawScarf(ctx);
    this.drawRunner(ctx);

    // 13. Particles & Floating Text
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.kind === 'shard' || p.kind === 'spark' || p.kind === 'debris') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 10);
        ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
        ctx.restore();
      } else {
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

    ctx.restore(); // end camera transform

    // 14. Starlight Overdrive subtle edge speed-lines
    if (distMeters >= 600 && this.phase === 'PLAYING') {
      this.drawSpeedLines(ctx);
    }

    // 15. Drone edge warnings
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

    // 16. Hit Flash
    if (this.flashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${this.flashAlpha})`;
      ctx.fillRect(0, 0, this.viewWidth, this.viewHeight);
    }

    ctx.restore();
  }

  private drawSpeedLines(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const y = ((i * 63 + this.worldTime * 110) % (this.viewHeight - 40)) + 20;
      const edgeBand = y < 130 || y > this.viewHeight - 130;
      if (!edgeBand && i % 3 !== 0) continue;
      const x = this.viewWidth - ((this.worldTime * 1300 + i * 190) % (this.viewWidth * 0.45));
      const len = 45 + (i % 4) * 24;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawMountainLayer(
    ctx: CanvasRenderingContext2D,
    scroll: number,
    baseY: number,
    amp: number,
    step: number
  ): void {
    const offset = scroll % step;
    ctx.beginPath();
    ctx.moveTo(-step, this.viewHeight);
    for (let x = -step - offset; x <= this.viewWidth + step * 2; x += step) {
      const index = Math.floor((x + scroll) / step);
      const h1 = Math.abs(Math.sin(index * 1.73 + 0.5)) * amp;
      const h2 = Math.abs(Math.cos(index * 2.41)) * (amp * 0.55);
      ctx.lineTo(x, baseY - h1);
      ctx.lineTo(x + step * 0.5, baseY - h2);
    }
    ctx.lineTo(this.viewWidth + step * 2, this.viewHeight);
    ctx.closePath();
    ctx.fill();
  }

  private drawCitySkyline(
    ctx: CanvasRenderingContext2D,
    scroll: number,
    buildingColor: string,
    windowGlow: number
  ): void {
    const blockW = 92;
    const offset = scroll % blockW;
    for (let x = -blockW - offset; x <= this.viewWidth + blockW; x += blockW) {
      const idx = Math.floor((x + scroll) / blockW);
      const pseudo = Math.abs(Math.sin(idx * 12.9898) * 43758.5453) % 1;
      const bWidth = 58 + pseudo * 30;
      const bHeight = 140 + ((pseudo * 7.3) % 1) * 185;
      const by = this.viewHeight - bHeight - this.cameraY * 0.35;

      ctx.fillStyle = buildingColor;
      ctx.fillRect(x, by, bWidth, bHeight + 160);

      if (windowGlow > 0.08) {
        ctx.fillStyle = `rgba(251, 191, 36, ${windowGlow * 0.45})`;
        for (let wy = by + 18; wy < this.viewHeight - 40; wy += 24) {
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
    windowGlow: number
  ): void {
    if (p.kind === 'bridge') {
      ctx.fillStyle = '#334155';
      ctx.fillRect(p.x, p.y, p.width, 16);
      ctx.fillStyle = '#F59E0B';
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
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(p.x, p.y + 38, p.width, 6);
      return;
    }

    const solidW = p.width - p.crumbleWidth;
    const wallColors = ['#1E293B', '#273244', '#1F2A3C'];
    const trimColors = ['#E2E8F0', '#CBD5E1', '#F59E0B'];

    // Solid building section
    ctx.fillStyle = wallColors[p.tintIndex % wallColors.length];
    ctx.fillRect(p.x, p.y, solidW, p.height);

    ctx.fillStyle = '#334155';
    ctx.fillRect(p.x - 4, p.y, solidW + 4, 16);
    ctx.fillStyle = trimColors[p.tintIndex % trimColors.length];
    ctx.fillRect(p.x - 4, p.y, solidW + 4, 4);

    // Crumbling trailing edge with caution stripes
    if (p.crumbleWidth > 0) {
      const cx = p.x + solidW;
      const cy = p.y + p.crumbleOffsetY;
      ctx.save();
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx, cy, p.crumbleWidth, 24);
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(cx, cy + 24, p.crumbleWidth, 18);

      // Caution stripe band on top edge
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(cx, cy, p.crumbleWidth, 7);
      ctx.fillStyle = '#0F172A';
      for (let sx = 0; sx < p.crumbleWidth - 8; sx += 16) {
        ctx.fillRect(cx + sx, cy, 8, 7);
      }
      ctx.restore();
    }

    if (p.hasRailing) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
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

    if (p.hasAntenna) {
      const ax = p.x + 42;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax, p.y);
      ctx.lineTo(ax, p.y - 46);
      ctx.moveTo(ax - 9, p.y - 34);
      ctx.lineTo(ax + 9, p.y - 34);
      ctx.stroke();
    }

    const cols = Math.floor((solidW - 40) / 48);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < 4; r++) {
        const wx = p.x + 24 + c * 48;
        const wy = p.y + 38 + r * 52;
        const lit = (p.windowSeed + c * 3 + r * 7) % 4 !== 0;
        if (lit && windowGlow > 0.1) {
          ctx.fillStyle = `rgba(253, 224, 71, ${0.18 + windowGlow * 0.45})`;
        } else {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
        }
        ctx.fillRect(wx, wy, 24, 30);
      }
    }
  }

  private drawLaunchVent(ctx: CanvasRenderingContext2D, v: LaunchVent): void {
    // Pressurized upward launch steam pad
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(v.x, v.y - 12, v.width, 12, 3);
    ctx.fill();

    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(v.x + 4, v.y - 14, v.width - 8, 4);

    // Upward steam plume
    const plumeH = v.triggeredTimer > 0 ? 78 : 34 + Math.sin(this.worldTime * 8) * 6;
    const grad = ctx.createLinearGradient(0, v.y - 12, 0, v.y - 12 - plumeH);
    grad.addColorStop(0, 'rgba(186, 230, 253, 0.72)');
    grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(v.x + 8, v.y - 12 - plumeH, v.width - 16, plumeH, 8);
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
      ctx.beginPath();
      ctx.roundRect(o.x, o.y, o.width, o.height, 4);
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
      ctx.beginPath();
      ctx.roundRect(o.x, o.y, o.width, o.height, 4);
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
      ctx.beginPath();
      ctx.roundRect(o.x, o.y, o.width, o.height, 6);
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
      ctx.beginPath();
      ctx.roundRect(dx, dy + 4, o.width, o.height - 6, 8);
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
      // Faceted diamond solar shard
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 12);
      ctx.lineTo(-9, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(5, 0);
      ctx.lineTo(0, 7);
      ctx.lineTo(-5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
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
      const baseWidth = this.characterId === 'solaris' ? 11.5 : 8.5;
      ctx.lineWidth = Math.max(2.5, baseWidth - i * 0.8);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      if (this.characterId === 'vespera') {
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
        ctx.lineWidth = Math.max(1, 3.2 - i * 0.3);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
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

    // Solaris subtle magnetic aura ring
    if (this.characterId === 'solaris') {
      const auraPulse = 0.14 + 0.08 * Math.sin(this.worldTime * 5);
      ctx.strokeStyle = `rgba(251, 191, 36, ${auraPulse + 0.15})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, this.sliding ? -16 : -32, 46, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Vespera glide wings indicator
    if (this.gliding) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.beginPath();
      ctx.moveTo(-4, -44);
      ctx.lineTo(-34, -56);
      ctx.lineTo(-18, -32);
      ctx.closePath();
      ctx.fill();
    }

    // Shield bubble
    if (this.hasShield) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, this.sliding ? -16 : -32, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Dash readiness bar under feet while recharging
    if (this.phase === 'PLAYING' && this.dashCooldown > 0) {
      const ready = 1 - this.dashCooldown / char.dashCooldown;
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
      ctx.fillStyle = char.suitColor;
      ctx.beginPath();
      ctx.roundRect(-18, -22, 34, 15, 6);
      ctx.fill();

      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(6, -12);
      ctx.lineTo(22, -5);
      ctx.stroke();

      ctx.fillStyle = this.characterId === 'solaris' ? '#FEF3C7' : '#F8FAFC';
      ctx.beginPath();
      ctx.arc(-10, -26, 8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const stride = this.grounded ? Math.sin(this.runCycle) : 0.75;
      const bounce = this.grounded ? Math.abs(Math.cos(this.runCycle)) * 4 : 0;
      const lean = this.dashing ? 0.38 : this.gliding ? 0.08 : 0.18;

      ctx.translate(0, -bounce);
      ctx.rotate(lean);

      // Back leg
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2, -24);
      ctx.lineTo(-stride * 15, -11);
      ctx.lineTo(-stride * 18 - 4, -2);
      ctx.stroke();

      // Back arm
      ctx.strokeStyle = char.suitColor;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(-1, -44);
      ctx.lineTo(stride * 14, -30);
      ctx.stroke();

      // Torso
      ctx.fillStyle = this.dashing ? char.trailColor : char.suitColor;
      ctx.beginPath();
      ctx.roundRect(-8, -49, 16, 27, 6);
      ctx.fill();

      // Solaris chestplate gold trim
      if (this.characterId === 'solaris') {
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(-5, -45, 11, 7);
      }

      // Front leg
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(1, -24);
      ctx.lineTo(stride * 16, -11);
      ctx.lineTo(stride * 14 - 3, -2);
      ctx.stroke();

      // Head + headband / visor
      ctx.fillStyle = this.characterId === 'vespera' ? '#EDE9FE' : '#F8FAFC';
      ctx.beginPath();
      ctx.arc(2, -58, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = char.scarfColor;
      ctx.fillRect(-6, -61, 16, 3.5);

      // Front arm
      ctx.strokeStyle = char.accentColor;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(2, -44);
      ctx.lineTo(-stride * 13 + 8, -31);
      ctx.stroke();
    }

    ctx.restore();
  }
}
