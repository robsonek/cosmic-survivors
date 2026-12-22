/**
 * GameScene - Main gameplay scene with upgrade, weapon, and wave systems.
 * Bullet Heaven / Vampire Survivors style.
 */

import * as Phaser from 'phaser';
import { getUpgradeSystem, IUpgrade } from '../systems/UpgradeSystem';
import { weaponManager, IWeaponInstance } from '../systems/WeaponManager';
import { BOSS_TYPES, ENEMY_TYPES, waveManager, type IWaveConfig } from '../systems/WaveManager';
import { UpgradeSelectionUI } from '../ui/UpgradeSelectionUI';
import { MiniMap, type MiniMapEntity } from '../ui/hud/MiniMap';
import { WaveAnnouncer } from '../ui/WaveAnnouncer';
import {
  timeProgressionSystem,
  ITimeProgressionMultipliers,
  ITimeThreshold
} from '../systems/TimeProgressionSystem';
import {
  getComboSystem,
  ComboSystem,
  IComboEvent,
  IComboMilestone
} from '../systems/ComboSystem';
import {
  killStreakSystem,
  IKillStreakEvent,
  KillStreakRewardType,
} from '../systems/KillStreakSystem';
import { DamageNumberSystem } from '../systems/DamageNumberSystem';
import { powerUpSystem } from '../systems/PowerUpSystem';
import { GameScreenEffects } from '../effects/GameScreenEffects';
import { TrailEffects } from '../effects/TrailEffects';
import {
  HazardSystem,
  HazardType,
  getHazardSystem,
  resetHazardSystem,
} from '../systems/HazardSystem';
import { difficultySystem, DifficultyMode } from '../systems/DifficultySystem';
import { getBotOptions, getGameMode } from '../shared/utils/urlParams';
import { NeonBackground } from '../visuals/NeonBackground';
import { createEffectTextures } from '../visuals/NeonEffects';
import { Toasts } from '../visuals/Toasts';
import { SHIP_SIZE, SHIP_SPECS, SHIP_SPRITE_SCALE, createShipTextures } from '../visuals/NeonShips';
import { decideBotMove, type BotDecision, type BotView } from '../systems/BotPlayer';
import { isMobile, MobileInputAdapter } from '../mobile';
import { evolutionOf, isEvolutionId, isWeaponId } from '../systems/upgradeValues';
import { AutoWeapons, type WeaponContext } from '../systems/AutoWeapons';
import { PANEL_COLOR, drawNeonBar, drawNeonCircle } from '../visuals/NeonUi';
import { createUpgradeIcons, upgradeIconKey } from '../visuals/UpgradeIcons';
import { WeaponVisuals } from '../visuals/WeaponVisuals';
import { BossFight, closestOnLaser } from '../systems/BossFight';
import { BossVisuals, STRIKE_COLOR, type DrawnBoss } from '../visuals/BossVisuals';
import { BASE_PLAYER_STATS, computePlayerStats } from '../systems/PlayerStats';
import {
  EXPLOSION_RADIUS,
  HEAL_PER_SECOND,
  HEAL_RADIUS,
  SHIELD_DAMAGE_FACTOR,
  SHIELD_HALF_ARC,
  hitsShield,
  stepEnemy,
  type EnemyBehaviorId,
} from '../systems/EnemyBehavior';

/** Above this count new XP is merged into existing orbs. */
const MAX_XP_ORBS = 150;
/** Boss sprites are scaled 3-4x by definition, which would cover most of the arena. */
const BOSS_DISPLAY_SCALE = 0.6;
/** Phones show a much lower arena, where a full size boss would fill half of it. */
const MOBILE_BOSS_SCALE = 0.7;
/** Fan angle between extra projectiles of weapons without their own spread. */
const EXTRA_PROJECTILE_SPREAD = 6;
const PLAYER_SCALE = 0.8;
const MISSILE_SPEED = 480;
const LASER_COLOR = 0x00d9ff;
/** From the center of the ship to its nose. */
const MUZZLE_DISTANCE = 34;
/** Radians per second. */
const HOMING_TURN_RATE = 6;
/** Smaller ships would be hard to see as outlines. */
const MIN_SHIP_SCALE = 0.7;
const SHIELD_DURATION = 3;
/** Seconds between two touches of the same enemy. */
const CONTACT_HIT_INTERVAL = 0.5;
const RECOIL_SECONDS = 0.15;
const RECOIL_SPEED = 350;
/** Long enough to see which upgrade the bot takes. */
const BOT_PICK_DELAY_MS = 900;
/** Ignore clicks right after death so the summary is not skipped by accident. */
const RESTART_DELAY_MS = 600;

interface Enemy extends Phaser.GameObjects.Sprite {
  /** Unique per spawned enemy, unlike enemyId which is the type. */
  uid: number;
  enemyId: string;
  speed: number;
  hp: number;
  maxHp: number;
  damage: number;
  xpValue: number;
  behavior: EnemyBehaviorId;
  behaviorTimer: number;
  facing: number;
  hitRadius: number;
  slowTimer: number;
  slowFactor: number;
  bladeTimer: number;
  /** Seconds until this enemy can hurt the player by touch again. */
  contactTimer: number;
  isDead: boolean;
  shieldArc?: Phaser.GameObjects.Graphics;
  dashTarget?: { x: number; y: number };
  isBoss: boolean;
  /** Attacks of a boss, missing on ordinary enemies. */
  fight?: BossFight;
}

interface Projectile extends Phaser.GameObjects.Sprite {
  vx: number;
  vy: number;
  lifetime: number;
  damage: number;
  piercing: number;
  homing: boolean;
  isEnemy: boolean;
  isCritical: boolean;
  /** Own explosion on impact, on top of the Explosive Rounds upgrade; 0 for none. */
  blastRadius: number;
  /** Enemies already hit, so a piercing shot damages each of them once. */
  hitEnemies: Set<number>;
}

interface XPOrb extends Phaser.GameObjects.Sprite {
  value: number;
}

export class GameScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private xpOrbs: XPOrb[] = [];

  // Game mode from URL parameters
  private gameMode: string = 'standard';

  // Base stats plus acquired upgrades; the time progression system adds power on top
  private stats = { ...BASE_PLAYER_STATS, hp: BASE_PLAYER_STATS.maxHp };

  // Game state
  private score = 0;
  private kills = 0;
  private gameTime = 0;
  private isSelectingUpgrade = false;
  private isUserPaused = false;
  private bot = getBotOptions();
  /** Decision for the current step, null when a human plays. */
  private botMove: BotDecision | null = null;
  private isPortraitBlocked = false;
  private pendingLevelUps = 0;
  private pauseOverlay: Phaser.GameObjects.Container | null = null;
  private nextEnemyUid = 0;
  private blockTimer = 0;
  private reviveInvulnerability = 0;
  private momentumBonus = 0;
  private isGameOver = false;
  private weaponCooldowns: Map<string, number> = new Map();
  private autoWeapons = new AutoWeapons<Enemy>();
  private weaponVisuals!: WeaponVisuals;
  private bossVisuals!: BossVisuals;
  private practiceModeTimer = 0;

  // Abilities system
  private abilities = {
    dash: { cooldown: 0, maxCooldown: 3, active: false, duration: 0 },
    ultimate: { cooldown: 0, maxCooldown: 30 },
    bomb: { cooldown: 0, maxCooldown: 20 },
    shield: { cooldown: 0, maxCooldown: 15, active: false, duration: 0, hp: 0, maxHp: 50 }
  };
  private isInvincible = false;
  private dashTarget = { x: 0, y: 0 };
  private dashStartPos = { x: 0, y: 0 };

  // Ability UI elements
  private abilityIcons: Phaser.GameObjects.Graphics[] = [];
  private abilityTexts: Phaser.GameObjects.Text[] = [];
  private shieldGraphics!: Phaser.GameObjects.Graphics;

  // Ability input keys
  private abilityKeys!: {
    dash: Phaser.Input.Keyboard.Key;
    ultimate: Phaser.Input.Keyboard.Key;
    bomb: Phaser.Input.Keyboard.Key;
    shield: Phaser.Input.Keyboard.Key;
  };

  // Systems
  private upgradeSystem = getUpgradeSystem();
  private comboSystem = getComboSystem();
  private upgradeUI!: UpgradeSelectionUI;
  private damageNumbers!: DamageNumberSystem;
  private hazardSystem!: HazardSystem;

  // Ice patch slow effect tracking
  private iceSlowTimer = 0;
  private iceSlowFactor = 1;

  // Combo UI elements
  private comboContainer!: Phaser.GameObjects.Container;
  private comboText!: Phaser.GameObjects.Text;
  private comboMultiplierText!: Phaser.GameObjects.Text;
  private comboTimerBar!: Phaser.GameObjects.Graphics;
  private comboTierText!: Phaser.GameObjects.Text;

  // Kill Streak UI elements
  private killStreakText!: Phaser.GameObjects.Text;
  private killStreakEffectText!: Phaser.GameObjects.Text;

  // Time Progression System
  private timeProgression: ITimeProgressionMultipliers = {
    damageMultiplier: 1,
    additionalProjectiles: 0,
    fireRateMultiplier: 1,
    currentThreshold: null,
    currentThresholdIndex: -1,
    gameTimeSeconds: 0,
    gameTimeMinutes: 0,
  };
  private progressionText!: Phaser.GameObjects.Text;

  // UI elements
  private scoreText!: Phaser.GameObjects.Text;
  private waveText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  private timeText!: Phaser.GameObjects.Text;
  private hpBar!: Phaser.GameObjects.Graphics;
  private xpBar!: Phaser.GameObjects.Graphics;
  /** Icons of the picked weapons with their levels. */
  private weaponList!: Phaser.GameObjects.Container;
  private shownWeapons = '';
  private thruster!: Phaser.GameObjects.Particles.ParticleEmitter;
  private toasts!: Toasts;
  private lastPlayerPos = { x: 0, y: 0 };
  private deathEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private background!: NeonBackground;
  private difficultyText!: Phaser.GameObjects.Text;
  private gameModeText!: Phaser.GameObjects.Text;

  // Crosshair
  private crosshair!: Phaser.GameObjects.Graphics;

  // MiniMap
  private miniMap!: MiniMap;

  // Wave Announcer
  private waveAnnouncer!: WaveAnnouncer;
  private _lastWaveNumber: number = 0;

  // Screen Effects
  private screenEffects!: GameScreenEffects;

  // Trail Effects (for advanced visual trails)
  private _trailEffects!: TrailEffects;

  // Input
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: { W: Phaser.Input.Keyboard.Key; A: Phaser.Input.Keyboard.Key; S: Phaser.Input.Keyboard.Key; D: Phaser.Input.Keyboard.Key };

  // Mobile support
  private isMobileDevice = false;
  private mobileInput: MobileInputAdapter | null = null;

  constructor() {
    super({ key: 'GameScene' });
  }

  private get powerUpHudMargin(): number {
    return this.isMobileDevice ? 142 : 116;
  }

  private get comboScale(): number {
    return this.isMobileDevice ? 0.5 : 0.65;
  }

  private get isPaused(): boolean {
    return this.isGameOver || this.isSelectingUpgrade || this.isUserPaused || this.isPortraitBlocked;
  }

  private readonly handleLevelUp = (): void => {
    // Several levels can arrive at once; each one gets its own selection screen
    this.pendingLevelUps++;
  };

  private readonly handleComboEventBound = (event: IComboEvent): void => this.handleComboEvent(event);

  preload(): void {
    this.load.audio('sfx_laser', 'assets/audio/sfx_laser1.ogg');
    this.load.audio('sfx_hit', 'assets/audio/sfx_zap.ogg');
    this.load.audio('sfx_powerup', 'assets/audio/sfx_shieldUp.ogg');
    this.load.audio('sfx_death', 'assets/audio/sfx_lose.ogg');
    this.load.audio('sfx_levelup', 'assets/audio/sfx_twoTone.ogg');
  }

  create(): void {
    // Detect mobile early so all UI can adapt
    this.isMobileDevice = isMobile();

    // Get game mode from URL parameters
    this.gameMode = getGameMode();
    console.log(`Game mode: ${this.gameMode}`);

    // The bot can play faster than real time; timers and tweens have to keep up
    this.time.timeScale = this.bot.speed;
    this.tweens.timeScale = this.bot.speed;
    this.botMove = null;

    // Reset systems
    this.upgradeSystem.reset();
    waveManager.reset();
    waveManager.startGame();
    weaponManager.reset();
    weaponManager.addWeapon('basic_laser');  // Only one weapon at start
    timeProgressionSystem.reset();
    killStreakSystem.reset();
    powerUpSystem.reset();
    difficultySystem.reset();
    this.comboSystem.fullReset();

    // Check for difficulty URL parameter and set after reset
    const urlParams = new URLSearchParams(window.location.search);
    const difficultyParam = urlParams.get('difficulty');
    if (difficultyParam) {
      const difficultyMap: Record<string, DifficultyMode> = {
        'easy': DifficultyMode.Easy,
        'normal': DifficultyMode.Normal,
        'nightmare': DifficultyMode.Nightmare
      };
      const mode = difficultyMap[difficultyParam.toLowerCase()];
      if (mode && difficultySystem.setMode(mode)) {
        console.log(`Difficulty set to: ${mode}`);
      }
    }

    // Set up combo system event handler
    this.comboSystem.addEventListener(this.handleComboEventBound);

    // Set up kill streak callbacks
    killStreakSystem.setOnMilestoneReached((event: IKillStreakEvent) => {
      this.onKillStreakMilestone(event);
    });
    killStreakSystem.setOnStreakReset((finalStreak: number) => {
      this.onKillStreakReset(finalStreak);
    });

    // Set up time progression callback for power spikes
    timeProgressionSystem.setOnThresholdReached((threshold: ITimeThreshold, index: number) => {
      if (index > 0) {  // Skip "Start" threshold
        this.showPowerSpike(threshold);
      }
    });

    // Reset state
    this.enemies = [];
    this.projectiles = [];
    this.xpOrbs = [];
    this.weaponCooldowns.clear();
    this.autoWeapons = new AutoWeapons<Enemy>();
    this.weaponVisuals = new WeaponVisuals(this);
    this.bossVisuals = new BossVisuals(this, this.isMobileDevice);
    this.score = 0;
    this.kills = 0;
    this.gameTime = 0;
    this.isSelectingUpgrade = false;
    this.isUserPaused = false;
    this.isPortraitBlocked = false;
    this.pendingLevelUps = 0;
    this.pauseOverlay = null;
    this.isGameOver = false;
    this.practiceModeTimer = 0;
    this.resetStats();
    this.resetAbilities();

    this.background = new NeonBackground(this, this.cameras.main.width, this.cameras.main.height);
    createEffectTextures(this);
    createUpgradeIcons(this);
    this.toasts = new Toasts(this);
    powerUpSystem.setNotifier((title, text, color) => this.toasts.show(title, text, color));
    createShipTextures(this, [
      { key: 'player', scale: PLAYER_SCALE, facesDown: false },
      ...Object.values(ENEMY_TYPES).map((type) => ({ key: type.texture, scale: Math.max(MIN_SHIP_SCALE, type.scale), facesDown: true })),
      ...Object.values(BOSS_TYPES).map((type) => (
        { key: type.texture, scale: type.scale * BOSS_DISPLAY_SCALE, facesDown: true }
      )),
    ]);

    // Shared by all deaths, so killing a crowd does not create an emitter per enemy
    // Sparks where a shot lands
    this.sparkEmitter = this.add.particles(0, 0, 'star', {
      speed: { min: 80, max: 240 },
      scale: { start: 0.28, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: { min: 120, max: 260 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    }).setDepth(8);
    this.deathEmitter = this.add.particles(0, 0, 'fire', {
      speed: { min: 110, max: 260 },
      scale: { start: 0.32, end: 0 },
      alpha: { start: 0.7, end: 0 },
      lifespan: { min: 200, max: 500 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });

    // Player
    this.player = this.add.sprite(
      this.cameras.main.centerX,
      this.cameras.main.centerY,
      'player'
    ).setScale(SHIP_SPRITE_SCALE).setDepth(10);
    this.createThruster();

    // Initialize power-up system with scene and player
    powerUpSystem.init(this);
    powerUpSystem.setPlayer(this.player);
    // One row at the top edge, ending left of the clock, so it does not cover the arena
    powerUpSystem.createHUD(this.cameras.main.width - this.powerUpHudMargin, 10);

    // Shield graphics (rendered around player)
    this.shieldGraphics = this.add.graphics().setDepth(11);

    // UI
    this.createUI();
    this.createAbilityUI();
    this.createComboUI();

    // Upgrade UI
    this.upgradeUI = new UpgradeSelectionUI(this, {
      screenWidth: this.cameras.main.width,
      screenHeight: this.cameras.main.height,
    });

    // Create crosshair (follows mouse cursor)
    this.crosshair = this.add.graphics();
    this.crosshair.setDepth(200);
    this.drawCrosshair();

    // Create MiniMap (bottom-left corner)
    const minimapPadding = 20;
    const minimapSize = 150;
    this.miniMap = new MiniMap(this, {
      x: minimapPadding,
      y: this.cameras.main.height - minimapSize - minimapPadding,
      size: minimapSize,
      range: 600, // View range in world units
    });
    // The joystick needs that corner, and the whole arena is on the screen anyway
    if (this.isMobileDevice) this.miniMap.visible = false;

    // Create enhanced damage number system
    this.damageNumbers = new DamageNumberSystem(this);

    // Create screen effects system
    this.screenEffects = new GameScreenEffects(this);

    // Create hazard system and configure callbacks
    resetHazardSystem();
    this.hazardSystem = getHazardSystem(this);
    this.hazardSystem.reset();
    this.setupHazardSystem();

    // Create Wave Announcer for dramatic wave announcements
    this.waveAnnouncer = new WaveAnnouncer(this, {
      screenWidth: this.cameras.main.width,
      screenHeight: this.cameras.main.height,
    });
    this._lastWaveNumber = 0;

    // Set up wave manager callbacks
    waveManager.onWaveStartCallback((wave: IWaveConfig) => {
      if (wave.bossWave && wave.bossType) {
        this.waveAnnouncer.announceBossWave(wave.waveNumber, wave.bossType);
      } else {
        this.waveAnnouncer.announceWaveStart(wave.waveNumber);
      }
      this._lastWaveNumber = wave.waveNumber;
    });

    waveManager.onWaveEndCallback((waveNumber: number) => {
      // Calculate bonus XP based on wave number
      const bonusXP = waveNumber * 50;
      this.waveAnnouncer.announceWaveComplete(waveNumber, bonusXP);
      // Add bonus XP to player
      this.upgradeSystem.addXp(bonusXP);
    });

    // Level up callback
    this.upgradeSystem.onLevelUp(this.handleLevelUp);

    // Input
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = {
      W: this.input.keyboard!.addKey('W'),
      A: this.input.keyboard!.addKey('A'),
      S: this.input.keyboard!.addKey('S'),
      D: this.input.keyboard!.addKey('D'),
    };

    // Ability keys
    this.abilityKeys = {
      dash: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      ultimate: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.Q),
      bomb: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      shield: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.R),
    };

    // Hide default cursor
    this.input.setDefaultCursor('none');

    // Mobile input setup
    if (this.isMobileDevice) {
      this.mobileInput = new MobileInputAdapter(this, {
        onDash: () => this.useDash(),
        onUltimate: () => this.useUltimate(),
        onBomb: () => this.useBomb(),
        onShield: () => this.useShield(),
        onPause: () => this.togglePause(),
        onPortraitChange: (isPortrait) => {
          this.isPortraitBlocked = isPortrait;
        },
      });

      // Hide crosshair on mobile
      this.crosshair.setVisible(false);

      // Hide keyboard ability labels on mobile (they show SPACE, Q, E, R)
      for (const text of this.abilityTexts) {
        text.setVisible(false);
      }
      for (const icon of this.abilityIcons) {
        icon.setVisible(false);
      }

      // Show system cursor on mobile (no crosshair replacement needed)
      this.input.setDefaultCursor('default');
    }

    this.input.keyboard!.on('keydown-ESC', this.togglePause, this);
    this.input.keyboard!.on('keydown-P', this.togglePause, this);

    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
  }

  /** Release everything that outlives the scene, so a restart starts clean. */
  private shutdown(): void {
    this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.upgradeSystem.offLevelUp(this.handleLevelUp);
    this.comboSystem.removeEventListener(this.handleComboEventBound);
    this.upgradeUI.destroy();
    this.mobileInput?.destroy();
    this.mobileInput = null;
  }

  /** Reposition the interface; on mobile the canvas follows the window size. */
  private layout(gameSize: Phaser.Structs.Size): void {
    const w = gameSize.width;
    const h = gameSize.height;
    const mob = this.isMobileDevice;

    this.background.resize(w, h);

    this.levelText.setPosition(mob ? 136 : 10, h - 35);
    this.timeText.setX(mob ? w - 130 : w - 100);
    const rightX = mob ? w - 80 : w - 20;
    this.progressionText.setX(rightX);
    this.killStreakText.setX(rightX);
    this.killStreakEffectText.setX(rightX);
    this.difficultyText.setX(w / 2);
    this.gameModeText.setX(w / 2);
    this.comboContainer.setX(w / 2);

    const minimapSize = 150;
    const minimapPadding = 20;
    this.miniMap.setPosition(minimapPadding, h - minimapSize - minimapPadding);
    powerUpSystem.setHUDPosition(w - this.powerUpHudMargin, 10);
    this.waveAnnouncer.resize(w, h);
    this.upgradeUI.resize(w, h);
    this.mobileInput?.layout(w, h);

    this.player.x = Phaser.Math.Clamp(this.player.x, 40, w - 40);
    this.player.y = Phaser.Math.Clamp(this.player.y, 40, h - 40);
    if (this.pauseOverlay) {
      this.hidePauseOverlay();
      this.showPauseOverlay();
    }
  }

  private togglePause(event?: KeyboardEvent): void {
    if (event?.repeat) return;
    if (this.isGameOver || this.isSelectingUpgrade) return;

    this.isUserPaused = !this.isUserPaused;
    this.time.paused = this.isUserPaused;
    if (this.isUserPaused) {
      this.tweens.pauseAll();
      this.showPauseOverlay();
    } else {
      this.tweens.resumeAll();
      this.hidePauseOverlay();
      this.clearAbilityKeys();
    }
  }

  /** Forget presses made while paused, otherwise they fire on resume. */
  private clearAbilityKeys(): void {
    for (const key of Object.values(this.abilityKeys)) key.reset();
  }

  private showPauseOverlay(): void {
    const { width, height } = this.scale;
    const style = { fontFamily: 'monospace', color: '#00ffff', stroke: '#000000', strokeThickness: 4 };
    this.pauseOverlay = this.add.container(0, 0, [
      this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.6),
      this.add.text(width / 2, height / 2 - 20, 'PAUSED', { ...style, fontSize: '48px' }).setOrigin(0.5),
      this.add.text(
        width / 2, height / 2 + 30,
        this.isMobileDevice ? 'Tap the pause button to resume' : 'Press ESC or P to resume',
        { ...style, fontSize: '16px' }
      ).setOrigin(0.5),
    ]).setDepth(250);
  }

  private hidePauseOverlay(): void {
    this.pauseOverlay?.destroy();
    this.pauseOverlay = null;
  }

  private resetAbilities(): void {
    this.abilities = {
      dash: { cooldown: 0, maxCooldown: 3, active: false, duration: 0 },
      ultimate: { cooldown: 0, maxCooldown: 30 },
      bomb: { cooldown: 0, maxCooldown: 20 },
      shield: { cooldown: 0, maxCooldown: 15, active: false, duration: 0, hp: 0, maxHp: 50 }
    };
    this.isInvincible = false;
    this.iceSlowFactor = 1;
    this.iceSlowTimer = 0;
    this.blockTimer = 0;
    this.reviveInvulnerability = 0;
    this.momentumBonus = 0;
  }

  private createAbilityUI(): void {
    const screenWidth = this.cameras.main.width;
    const screenHeight = this.cameras.main.height;
    const iconSpacing = 70;
    const startX = screenWidth / 2 - (iconSpacing * 1.5);
    const y = screenHeight - 60;

    const abilityData = [
      { key: 'SPACE', name: 'DASH', color: 0x39ff88 },
      { key: 'Q', name: 'ULTIMATE', color: 0xff8a2b },
      { key: 'E', name: 'BOMB', color: 0xff2bd6 },
      { key: 'R', name: 'SHIELD', color: 0x2bb8ff },
    ];

    this.abilityIcons = [];
    this.abilityTexts = [];

    for (let i = 0; i < abilityData.length; i++) {
      const x = startX + i * iconSpacing;
      const data = abilityData[i];

      // Drawn every frame in updateAbilityUI
      this.abilityIcons.push(this.add.graphics().setScrollFactor(0).setDepth(100));

      // Key label
      const keyText = this.add.text(x, y, data.key, {
        fontFamily: 'monospace',
        fontSize: data.key.length > 1 ? '12px' : '18px',
        color: '#ffffff',
      }).setOrigin(0.5).setScrollFactor(0).setDepth(101);
      this.abilityTexts.push(keyText);

      // Name label below
      const nameLabel = this.add.text(x, y + 35, data.name, {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: `#${data.color.toString(16).padStart(6, '0')}`,
      }).setOrigin(0.5).setScrollFactor(0).setDepth(101);
      this.abilityTexts.push(nameLabel);
    }
  }

  private updateAbilityUI(): void {
    if (this.isMobileDevice) return;
    const screenWidth = this.cameras.main.width;
    const screenHeight = this.cameras.main.height;
    const iconSize = 50;
    const iconSpacing = 70;
    const startX = screenWidth / 2 - (iconSpacing * 1.5);
    const y = screenHeight - 60;

    const abilities = [
      { ability: this.abilities.dash, color: 0x39ff88 },
      { ability: this.abilities.ultimate, color: 0xff8a2b },
      { ability: this.abilities.bomb, color: 0xff2bd6 },
      { ability: this.abilities.shield, color: 0x2bb8ff },
    ];

    for (let i = 0; i < abilities.length; i++) {
      const x = startX + i * iconSpacing;
      const data = abilities[i];
      const icon = this.abilityIcons[i];
      const cooldownRatio = data.ability.cooldown / data.ability.maxCooldown;

      icon.clear();

      // Background
      icon.fillStyle(PANEL_COLOR, 0.8);
      icon.fillCircle(x, y, iconSize / 2);

      // Cooldown overlay (pie chart style)
      if (cooldownRatio > 0) {
        icon.fillStyle(0x000000, 0.7);
        icon.slice(x, y, iconSize / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * cooldownRatio, true);
        icon.fillPath();
      }

      // Border - bright when ready, dim when on cooldown
      drawNeonCircle(icon, x, y, iconSize / 2, data.color, cooldownRatio <= 0 ? 1 : 0.35);

      // Shield HP indicator
      if (i === 3 && this.abilities.shield.active) {
        const shieldRatio = this.abilities.shield.hp / this.abilities.shield.maxHp;
        icon.lineStyle(4, 0x00ffff, 1);
        icon.beginPath();
        icon.arc(x, y, iconSize / 2 - 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * shieldRatio);
        icon.strokePath();
      }
    }
  }

  private drawCrosshair(): void {
    this.crosshair.clear();

    // Outer circle
    this.crosshair.lineStyle(2, 0x00ffff, 0.8);
    this.crosshair.strokeCircle(0, 0, 12);

    // Inner dot
    this.crosshair.fillStyle(0x00ffff, 1);
    this.crosshair.fillCircle(0, 0, 3);

    // Cross lines
    this.crosshair.lineStyle(2, 0x00ffff, 0.6);
    // Horizontal
    this.crosshair.lineBetween(-20, 0, -14, 0);
    this.crosshair.lineBetween(14, 0, 20, 0);
    // Vertical
    this.crosshair.lineBetween(0, -20, 0, -14);
    this.crosshair.lineBetween(0, 14, 0, 20);
  }

  private updateCrosshair(): void {
    if (this.isMobileDevice) return;
    const pointer = this.input.activePointer;
    const aim = this.bot.enabled ? this.botMove?.target ?? this.player : pointer;
    const isFiring = this.bot.enabled ? !!this.botMove?.target : pointer.isDown;
    this.crosshair.setPosition(aim.x, aim.y);

    // Change color when firing (LPM held)
    this.crosshair.clear();
    if (isFiring) {
      // Red/orange when firing
      this.crosshair.lineStyle(2, 0xff6600, 1);
      this.crosshair.strokeCircle(0, 0, 10);
      this.crosshair.fillStyle(0xff6600, 1);
      this.crosshair.fillCircle(0, 0, 4);
      this.crosshair.lineStyle(2, 0xff6600, 0.8);
    } else {
      // Cyan when idle
      this.crosshair.lineStyle(2, 0x00ffff, 0.8);
      this.crosshair.strokeCircle(0, 0, 12);
      this.crosshair.fillStyle(0x00ffff, 1);
      this.crosshair.fillCircle(0, 0, 3);
      this.crosshair.lineStyle(2, 0x00ffff, 0.6);
    }
    // Cross lines
    this.crosshair.lineBetween(-20, 0, -14, 0);
    this.crosshair.lineBetween(14, 0, 20, 0);
    this.crosshair.lineBetween(0, -20, 0, -14);
    this.crosshair.lineBetween(0, 14, 0, 20);
  }

  private updatePlayerRotation(): void {
    let targetAngle: number;

    if (this.botMove) {
      targetAngle = this.getBotAimAngle();
    } else if (this.isMobileDevice && this.mobileInput) {
      // Mobile: rotate towards auto-aim target
      targetAngle = this.mobileInput.aimAngle;
    } else {
      // Desktop: rotate towards mouse cursor
      const pointer = this.input.activePointer;
      targetAngle = Phaser.Math.Angle.Between(
        this.player.x, this.player.y,
        pointer.worldX, pointer.worldY
      );
    }

    // Add PI/2 offset because sprite faces "up" by default
    const targetRotation = targetAngle + Math.PI / 2;

    // Smooth rotation interpolation for nicer feel
    const currentRotation = this.player.rotation;
    const diff = Phaser.Math.Angle.Wrap(targetRotation - currentRotation);
    this.player.rotation = currentRotation + diff * 0.2; // 0.2 = smoothing factor
  }

  private resetStats(): void {
    this.stats = { ...BASE_PLAYER_STATS, hp: BASE_PLAYER_STATS.maxHp };
  }

  private createThruster(): void {
    this.lastPlayerPos = { x: this.player.x, y: this.player.y };
    this.thruster = this.add.particles(0, 0, 'fire', {
      lifespan: 280,
      frequency: 12,
      quantity: 2,
      speed: { min: 60, max: 130 },
      angle: { onEmit: () => this.player.angle + 90 + Phaser.Math.Between(-10, 10) },
      scale: { start: 0.4, end: 0.05 },
      alpha: { start: 0.7, end: 0 },
      tint: [0x00f0ff, 0x4d7dff, 0xff2bd6],
      blendMode: Phaser.BlendModes.ADD,
    }).setDepth(9);
  }

  /** Keep the flame behind the ship; it burns only while the player moves. */
  private updateThruster(): void {
    const { x, y, rotation } = this.player;
    const moved = Phaser.Math.Distance.Between(x, y, this.lastPlayerPos.x, this.lastPlayerPos.y) > 0.5;
    this.lastPlayerPos = { x, y };
    this.thruster.emitting = moved;
    const tail = SHIP_SIZE * PLAYER_SCALE * 0.35;
    this.thruster.particleX = x - Math.sin(rotation) * tail;
    this.thruster.particleY = y + Math.cos(rotation) * tail;
  }

  private createUI(): void {
    const w = this.cameras.main.width;
    const h = this.cameras.main.height;
    const mob = this.isMobileDevice;

    // On mobile, use smaller fonts and adjust positions for pause button
    const scoreSize = mob ? '13px' : '18px';
    const waveSize = mob ? '12px' : '16px';
    const timeSize = mob ? '16px' : '20px';
    const diffSize = mob ? '12px' : '16px';
    const streakSize = mob ? '13px' : '16px';
    const modeSize = mob ? '14px' : '18px';

    this.scoreText = this.add.text(10, 10, 'SCORE: 0 | KILLS: 0', {
      fontFamily: 'monospace',
      fontSize: scoreSize,
      color: '#00ffff',
      stroke: '#003333',
      strokeThickness: 2,
    }).setScrollFactor(0).setDepth(100);

    this.waveText = this.add.text(10, mob ? 30 : 45, 'WAVE 1', {
      fontFamily: 'monospace',
      fontSize: waveSize,
      color: '#ff00ff',
      stroke: '#330033',
      strokeThickness: 2,
    }).setScrollFactor(0).setDepth(100);

    this.levelText = this.add.text(mob ? 136 : 10, h - 35, 'LV 1', {
      fontFamily: 'monospace',
      fontSize: mob ? '12px' : '14px',
      color: '#ffff00',
    }).setScrollFactor(0).setDepth(100);

    // On mobile, move timer left to make room for pause button
    this.timeText = this.add.text(mob ? w - 130 : w - 100, mob ? 10 : 20, '00:00', {
      fontFamily: 'monospace',
      fontSize: timeSize,
      color: '#ffffff',
    }).setScrollFactor(0).setDepth(100);

    // Progression threshold text (shows current power level)
    this.progressionText = this.add.text(mob ? w - 80 : w - 20, mob ? 30 : 50, '', {
      fontFamily: 'monospace',
      fontSize: mob ? '11px' : '14px',
      color: '#88ff88',
      align: 'right',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(100);

    this.hpBar = this.add.graphics().setScrollFactor(0).setDepth(100);
    this.xpBar = this.add.graphics().setScrollFactor(0).setDepth(100);
    this.weaponList = this.add.container(12, mob ? 76 : 106).setScrollFactor(0).setDepth(100);
    this.shownWeapons = '';

    // Kill Streak UI (right side, below time) — on mobile, shift left for pause button
    const streakX = mob ? w - 80 : w - 20;
    this.killStreakText = this.add.text(streakX, mob ? 50 : 80, '', {
      fontFamily: 'monospace',
      fontSize: streakSize,
      color: '#ffaa00',
      align: 'right',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(100);

    this.killStreakEffectText = this.add.text(streakX, mob ? 67 : 100, '', {
      fontFamily: 'monospace',
      fontSize: mob ? '10px' : '12px',
      color: '#ffffff',
      align: 'right',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(100);

    // Difficulty indicator (top center)
    const diffIndicator = difficultySystem.getDifficultyIndicator();
    this.difficultyText = this.add.text(w / 2, mob ? 10 : 20, diffIndicator.text, {
      fontFamily: 'monospace',
      fontSize: diffSize,
      color: `#${diffIndicator.color.toString(16).padStart(6, '0')}`,
      stroke: '#000000',
      strokeThickness: 2,
    }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(100);

    // Game mode indicator (top center, below difficulty)
    this.gameModeText = this.add.text(w / 2, mob ? 26 : 45, '', {
      fontFamily: 'monospace',
      fontSize: modeSize,
      color: '#00ffff',
      stroke: '#000000',
      strokeThickness: 3,
    }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(100);

    // Set game mode text based on mode
    if (this.gameMode === 'practice') {
      this.gameModeText.setText('PRACTICE MODE');
    } else if (this.gameMode === 'multiplayer') {
      this.gameModeText.setText('MULTIPLAYER - Coming Soon');
    }
    if (this.bot.enabled) {
      this.gameModeText.setText(this.bot.speed > 1 ? `BOT x${this.bot.speed}` : 'BOT');
    }
  }

  private showUpgradeSelection(): void {
    const upgrades = this.upgradeSystem.getRandomUpgrades(3);
    if (upgrades.length === 0) {
      // Everything is maxed out - nothing to choose from
      this.pendingLevelUps = 0;
      return;
    }

    this.pendingLevelUps--;
    this.isSelectingUpgrade = true;
    this.sound.play('sfx_levelup', { volume: 0.5 });

    const uiUpgrades = upgrades.map((u: IUpgrade) => ({
      id: u.id,
      name: u.name,
      description: this.upgradeSystem.getUpgradeDescriptionWithLevel(u.id),
      icon: upgradeIconKey(u.id),
      level: u.currentLevel,
      maxLevel: u.maxLevel,
      rarity: u.rarity || 'common',
      badge: isEvolutionId(u.id) ? 'evolution' : undefined,
      hint: this.upgradeSystem.getEvolutionHint(u.id),
    }));

    let botPick: Phaser.Time.TimerEvent | null = null;
    this.upgradeUI.showUpgrades(uiUpgrades, (selected) => {
      this.upgradeSystem.selectUpgrade(selected.id);
      this.applyUpgrades();
      if (isEvolutionId(selected.id)) this.celebrateEvolution(selected.name);
      this.isSelectingUpgrade = false;
      botPick?.remove();
      this.clearAbilityKeys();
      if (this.pendingLevelUps > 0) this.showUpgradeSelection();
    }, upgrades.every((u) => isWeaponId(u.id)) ? 'CHOOSE WEAPON' : undefined);

    if (this.bot.enabled) {
      botPick = this.time.delayedCall(BOT_PICK_DELAY_MS, () => {
        const evolution = upgrades.findIndex((u) => isEvolutionId(u.id));
        this.upgradeUI.selectCard(evolution >= 0 ? evolution : Phaser.Math.Between(0, upgrades.length - 1));
      });
    }
  }

  private celebrateEvolution(name: string): void {
    const gold = 0xffe14d;
    this.toasts.show('WEAPON EVOLVED', name, gold);
    this.showBlast(this.player.x, this.player.y, 220, gold);
  }

  private applyUpgrades(): void {
    const previousMaxHp = this.stats.maxHp;
    const stats = computePlayerStats(this.upgradeSystem.getAcquiredUpgrades());

    // Extra max HP is granted as healing too; losing max HP only clamps
    const gained = Math.max(0, stats.maxHp - previousMaxHp);
    this.stats = { ...stats, hp: Math.min(this.stats.hp + gained, stats.maxHp) };
  }

  /** All bonuses that apply to any damage dealt by the player. */
  private getDamageMultiplier(): number {
    return this.stats.damageMultiplier *
      this.upgradeSystem.getBerserkerMultiplier(this.stats.hp, this.stats.maxHp) *
      this.timeProgression.damageMultiplier *
      powerUpSystem.getMultipliers().damageMultiplier *
      killStreakSystem.getDamageMultiplier();
  }

  update(_time: number, delta: number): void {
    // Several normal steps instead of one long one, so fast shots cannot skip enemies
    for (let i = 0; i < this.bot.speed && !this.isPaused; i++) {
      this.step(delta);
    }
  }

  private updateBot(): void {
    if (!this.bot.enabled) return;

    this.botMove = decideBotMove({
      player: this.player,
      hpRatio: this.stats.hp / this.stats.maxHp,
      enemies: this.enemies,
      enemyProjectiles: this.projectiles.filter((proj) => proj.isEnemy),
      ...this.getBossDangers(),
      pickups: this.xpOrbs,
      bounds: { width: this.cameras.main.width, height: this.cameras.main.height },
    });
    if (this.botMove.shield) this.useShield();
    if (this.botMove.ultimate) this.useUltimate();
    if (this.botMove.bomb) this.useBomb();
    if (this.botMove.dash) this.useDash();
  }

  /** What the bot has to know about boss attacks: marked spots and the closest point of each laser. */
  private getBossDangers(): Pick<BotView, 'strikes' | 'lasers'> {
    const fights = this.enemies.filter((enemy) => enemy.fight);
    return {
      strikes: fights.flatMap((boss) => boss.fight!.strikes),
      lasers: fights
        .filter((boss) => boss.fight!.isLaserVisible)
        .map((boss) => closestOnLaser(boss, boss.fight!.laserAngle, this.player)),
    };
  }

  private getBotAimAngle(): number {
    const target = this.botMove?.target;
    return target
      ? Phaser.Math.Angle.Between(this.player.x, this.player.y, target.x, target.y)
      : this.player.rotation - Math.PI / 2;
  }

  private step(delta: number): void {

    const dt = delta / 1000;
    this.gameTime += dt;

    // Update time progression system
    this.timeProgression = timeProgressionSystem.calculate(this.gameTime);

    // Update difficulty system (for endless scaling)
    difficultySystem.update(dt);

    // Update kill streak system
    killStreakSystem.update(dt);

    // Update combo system
    this.comboSystem.update(dt);

    // Update power-up system
    powerUpSystem.update(dt, this.player.x, this.player.y);

    // Update hazard system (spawns hazards after wave 10)
    this.hazardSystem.setCurrentWave(waveManager.getCurrentWaveNumber());
    this.hazardSystem.update(dt);

    // Update ice slow effect
    this.updateIceSlowEffect(dt);

    if (this.blockTimer > 0) this.blockTimer -= dt;
    if (this.reviveInvulnerability > 0) this.reviveInvulnerability -= dt;
    this.momentumBonus = Math.max(0, this.momentumBonus - 0.02 * dt);


    // Update mobile input (auto-aim, cooldown displays)
    if (this.isMobileDevice && this.mobileInput) {
      this.mobileInput.update(dt, this.player.x, this.player.y, this.enemies);
      this.mobileInput.updateCooldowns({
        dash: this.abilities.dash.cooldown / this.abilities.dash.maxCooldown,
        ultimate: this.abilities.ultimate.cooldown / this.abilities.ultimate.maxCooldown,
        bomb: this.abilities.bomb.cooldown / this.abilities.bomb.maxCooldown,
        shield: this.abilities.shield.cooldown / this.abilities.shield.maxCooldown,
      });
    }

    this.updateBot();
    this.handleInput(dt);
    this.handleAbilityInput();
    this.updateAbilities(dt);

    // Skip wave spawning in practice mode
    if (this.gameMode !== 'practice') {
      this.updateWaves(dt);
    } else {
      // In practice mode, auto-level every 5 seconds
      this.practiceModeTimer += dt;
      if (this.practiceModeTimer >= 5) {
        this.practiceModeTimer = 0;
        this.upgradeSystem.addXp(this.upgradeSystem.xpToNextLevel - this.upgradeSystem.currentXp);
      }
    }

    this.updateWeapons(dt);
    this.updateAutoWeapons(dt);
    this.updateEnemies(dt);
    this.updateBosses(dt);
    this.updateProjectiles(dt);
    this.updateXPOrbs(dt);
    this.checkCollisions();

    // Update crosshair and player rotation towards cursor
    this.updateCrosshair();
    this.updatePlayerRotation();
    this.updateThruster();
    this.background.update(dt, this.player.x, this.player.y);

    // Regen
    if (this.stats.regenRate > 0) {
      this.stats.hp = Math.min(this.stats.maxHp, this.stats.hp + this.stats.regenRate * dt);
    }

    this.updateUI();
    this.updateAbilityUI();
    this.updateComboUI();
    this.updateShieldGraphics();
    this.updateMiniMap(dt);

    // Update wave announcer and check for milestones
    this.waveAnnouncer.update(dt);
    this.waveAnnouncer.checkMilestones(this.gameTime);

    // Update damage number animations
    this.damageNumbers.update(dt);

    // Update screen effects
    this.screenEffects.update(dt);

    // Update low health vignette
    const hpPercent = this.stats.hp / this.stats.maxHp;
    this.screenEffects.setLowHealth(!this.isGameOver && hpPercent < 0.25, hpPercent);

    // Opened last, so the frame that granted the level is fully processed
    if (this.pendingLevelUps > 0 && !this.isPaused) {
      this.showUpgradeSelection();
    }
  }

  private handleAbilityInput(): void {
    if (this.isGameOver) return;

    // The bot decides about abilities in updateBot
    if (this.bot.enabled) return;

    // On mobile, abilities are triggered via touch button callbacks
    if (this.isMobileDevice) return;

    // DASH - SPACE
    if (Phaser.Input.Keyboard.JustDown(this.abilityKeys.dash)) {
      this.useDash();
    }

    // ULTIMATE - Q
    if (Phaser.Input.Keyboard.JustDown(this.abilityKeys.ultimate)) {
      this.useUltimate();
    }

    // BOMB - E
    if (Phaser.Input.Keyboard.JustDown(this.abilityKeys.bomb)) {
      this.useBomb();
    }

    // SHIELD - R
    if (Phaser.Input.Keyboard.JustDown(this.abilityKeys.shield)) {
      this.useShield();
    }
  }

  private useDash(): void {
    if (this.isPaused) return;
    if (this.abilities.dash.cooldown > 0 || this.abilities.dash.active) return;

    // Calculate dash target: joystick direction on mobile, mouse cursor on desktop
    let angle: number;
    if (this.botMove) {
      angle = Math.atan2(this.botMove.moveY, this.botMove.moveX);
    } else if (this.isMobileDevice && this.mobileInput) {
      if (this.mobileInput.joystickActive) {
        angle = this.mobileInput.joystickDirection;
      } else {
        angle = this.mobileInput.aimAngle;
      }
    } else {
      const pointer = this.input.activePointer;
      angle = Phaser.Math.Angle.Between(
        this.player.x, this.player.y,
        pointer.worldX, pointer.worldY
      );
    }

    const dashDistance = 175; // 150-200 pixels
    this.dashStartPos = { x: this.player.x, y: this.player.y };
    this.dashTarget = {
      x: this.player.x + Math.cos(angle) * dashDistance,
      y: this.player.y + Math.sin(angle) * dashDistance
    };

    // Clamp to screen bounds
    const margin = 40;
    this.dashTarget.x = Phaser.Math.Clamp(this.dashTarget.x, margin, this.cameras.main.width - margin);
    this.dashTarget.y = Phaser.Math.Clamp(this.dashTarget.y, margin, this.cameras.main.height - margin);

    this.abilities.dash.active = true;
    this.abilities.dash.duration = 0.15; // Dash duration in seconds
    this.isInvincible = true;

    // Play dash sound
    this.sound.play('sfx_powerup', { volume: 0.3 });

    // Create dash trail effect
    this.createDashTrail();
  }

  private createDashTrail(): void {
    // Create afterimage trail
    const numTrails = 5;
    for (let i = 0; i < numTrails; i++) {
      const t = i / numTrails;
      const trailX = Phaser.Math.Linear(this.dashStartPos.x, this.dashTarget.x, t);
      const trailY = Phaser.Math.Linear(this.dashStartPos.y, this.dashTarget.y, t);

      const trail = this.add.sprite(trailX, trailY, 'player');
      trail.setScale(SHIP_SPRITE_SCALE);
      trail.setAlpha(0.5 - t * 0.4);
      trail.setTint(0x00ffff);
      trail.setDepth(9);

      this.tweens.add({
        targets: trail,
        alpha: 0,
        scale: SHIP_SPRITE_SCALE / 2,
        duration: 200,
        delay: i * 30,
        onComplete: () => trail.destroy()
      });
    }

    // Particle effect
    const particles = this.add.particles(this.player.x, this.player.y, 'star', {
      speed: { min: 100, max: 200 },
      scale: { start: 0.3, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 300,
      quantity: 10,
      blendMode: Phaser.BlendModes.ADD,
      tint: 0x00ffff
    });
    this.time.delayedCall(100, () => particles.destroy());
  }

  private useUltimate(): void {
    if (this.isPaused) return;
    if (this.abilities.ultimate.cooldown > 0) return;

    this.abilities.ultimate.cooldown = this.abilities.ultimate.maxCooldown;

    // Play sound
    this.sound.play('sfx_hit', { volume: 0.5 });

    // Create shockwave effect
    this.createUltimateEffect();

    // Damage all enemies within radius
    const ultimateRadius = 300 * this.stats.areaMultiplier;
    const ultimateDamage = 100 * this.getDamageMultiplier();

    for (const enemy of [...this.enemies]) {
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y);
      if (dist <= ultimateRadius + enemy.hitRadius) {
        this.damageEnemy(enemy, ultimateDamage, 0xff8800);
      }
    }

    // Camera shake
    this.cameras.main.shake(200, 0.02);
  }

  private createUltimateEffect(): void {
    const graphics = this.add.graphics();
    graphics.setDepth(50);

    let radius = 0;
    const maxRadius = 300 * this.stats.areaMultiplier;
    const duration = 300;
    const startTime = this.time.now;

    const updateShockwave = () => {
      const elapsed = this.time.now - startTime;
      const progress = elapsed / duration;

      if (progress >= 1) {
        graphics.destroy();
        return;
      }

      radius = maxRadius * progress;
      const alpha = 1 - progress;

      graphics.clear();

      // Outer ring
      graphics.lineStyle(8, 0xff6600, alpha);
      graphics.strokeCircle(this.player.x, this.player.y, radius);

      // Inner ring
      graphics.lineStyle(4, 0xffff00, alpha * 0.8);
      graphics.strokeCircle(this.player.x, this.player.y, radius * 0.7);

      // Core glow
      graphics.fillStyle(0xff6600, alpha * 0.3);
      graphics.fillCircle(this.player.x, this.player.y, radius * 0.5);

      this.time.delayedCall(16, updateShockwave);
    };

    updateShockwave();

    // Particles
    const particles = this.add.particles(this.player.x, this.player.y, 'fire', {
      speed: { min: 200, max: 400 },
      scale: { start: 0.6, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 500,
      quantity: 30,
      blendMode: Phaser.BlendModes.ADD,
      tint: [0xff6600, 0xffff00, 0xff0000]
    });
    this.time.delayedCall(100, () => particles.destroy());
  }

  private useBomb(): void {
    if (this.isPaused) return;
    if (this.abilities.bomb.cooldown > 0) return;

    this.abilities.bomb.cooldown = this.abilities.bomb.maxCooldown;

    // Play sound
    this.sound.play('sfx_powerup', { volume: 0.4 });

    // Create screen flash effect
    this.createBombEffect();

    // Destroy all enemy projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      if (proj.isEnemy) {
        // Create small explosion at projectile position
        const particles = this.add.particles(proj.x, proj.y, 'star', {
          speed: { min: 50, max: 100 },
          scale: { start: 0.3, end: 0 },
          alpha: { start: 1, end: 0 },
          lifespan: 200,
          quantity: 3,
          blendMode: Phaser.BlendModes.ADD,
          tint: 0xff00ff
        });
        this.time.delayedCall(200, () => particles.destroy());

        proj.destroy();
        this.projectiles.splice(i, 1);
      }
    }

    // Small damage to all enemies
    const bombDamage = 20 * this.getDamageMultiplier();

    for (const enemy of [...this.enemies]) {
      this.damageEnemy(enemy, bombDamage, 0xff00ff);
    }
  }

  private createBombEffect(): void {
    // Screen flash
    const flash = this.add.rectangle(
      this.cameras.main.centerX,
      this.cameras.main.centerY,
      this.cameras.main.width,
      this.cameras.main.height,
      0xff00ff,
      0.5
    ).setDepth(200);

    this.tweens.add({
      targets: flash,
      alpha: 0,
      duration: 300,
      onComplete: () => flash.destroy()
    });

    // Expanding wave
    const wave = this.add.graphics();
    wave.setDepth(49);

    let radius = 0;
    const maxRadius = Math.max(this.cameras.main.width, this.cameras.main.height);
    const duration = 500;
    const startTime = this.time.now;

    const updateWave = () => {
      const elapsed = this.time.now - startTime;
      const progress = elapsed / duration;

      if (progress >= 1) {
        wave.destroy();
        return;
      }

      radius = maxRadius * progress;
      const alpha = (1 - progress) * 0.6;

      wave.clear();
      wave.lineStyle(6, 0xff00ff, alpha);
      wave.strokeCircle(this.player.x, this.player.y, radius);
      wave.lineStyle(3, 0xffffff, alpha * 0.5);
      wave.strokeCircle(this.player.x, this.player.y, radius * 0.9);

      this.time.delayedCall(16, updateWave);
    };

    updateWave();
  }

  private useShield(): void {
    if (this.isPaused) return;
    if (this.abilities.shield.cooldown > 0 || this.abilities.shield.active) return;

    this.abilities.shield.active = true;
    this.abilities.shield.hp = this.abilities.shield.maxHp;

    // Play sound
    this.sound.play('sfx_powerup', { volume: 0.4 });

    // Counted down in updateAbilities, so it stops while the game is paused
    this.abilities.shield.duration = SHIELD_DURATION;
  }

  private deactivateShield(): void {
    this.abilities.shield.active = false;
    this.abilities.shield.hp = 0;
    this.abilities.shield.cooldown = this.abilities.shield.maxCooldown;

    // Shield break effect
    const particles = this.add.particles(this.player.x, this.player.y, 'star', {
      speed: { min: 100, max: 200 },
      scale: { start: 0.4, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 400,
      quantity: 15,
      blendMode: Phaser.BlendModes.ADD,
      tint: 0x00aaff
    });
    this.time.delayedCall(400, () => particles.destroy());
  }

  private updateShieldGraphics(): void {
    this.shieldGraphics.clear();

    if (!this.abilities.shield.active) return;

    const shieldRadius = 45;
    const pulseScale = 1 + Math.sin(this.time.now * 0.01) * 0.05;
    const shieldAlpha = 0.3 + (this.abilities.shield.hp / this.abilities.shield.maxHp) * 0.3;

    // Shield bubble
    this.shieldGraphics.fillStyle(0x00aaff, shieldAlpha * 0.3);
    this.shieldGraphics.fillCircle(this.player.x, this.player.y, shieldRadius * pulseScale);

    this.shieldGraphics.lineStyle(3, 0x00aaff, shieldAlpha);
    this.shieldGraphics.strokeCircle(this.player.x, this.player.y, shieldRadius * pulseScale);

    // Inner glow
    this.shieldGraphics.lineStyle(2, 0x00ffff, shieldAlpha * 0.5);
    this.shieldGraphics.strokeCircle(this.player.x, this.player.y, shieldRadius * pulseScale * 0.8);
  }

  private updateAbilities(dt: number): void {
    // Update cooldowns
    if (this.abilities.dash.cooldown > 0) {
      this.abilities.dash.cooldown -= dt;
      if (this.abilities.dash.cooldown < 0) this.abilities.dash.cooldown = 0;
    }
    if (this.abilities.ultimate.cooldown > 0) {
      this.abilities.ultimate.cooldown -= dt;
      if (this.abilities.ultimate.cooldown < 0) this.abilities.ultimate.cooldown = 0;
    }
    if (this.abilities.bomb.cooldown > 0) {
      this.abilities.bomb.cooldown -= dt;
      if (this.abilities.bomb.cooldown < 0) this.abilities.bomb.cooldown = 0;
    }
    if (this.abilities.shield.cooldown > 0) {
      this.abilities.shield.cooldown -= dt;
      if (this.abilities.shield.cooldown < 0) this.abilities.shield.cooldown = 0;
    }

    if (this.abilities.shield.active) {
      this.abilities.shield.duration -= dt;
      if (this.abilities.shield.duration <= 0) this.deactivateShield();
    }

    // Update dash movement
    if (this.abilities.dash.active) {
      this.abilities.dash.duration -= dt;

      // Move player towards dash target
      const dashSpeed = 1500; // Very fast dash
      const angle = Phaser.Math.Angle.Between(
        this.player.x, this.player.y,
        this.dashTarget.x, this.dashTarget.y
      );
      const dist = Phaser.Math.Distance.Between(
        this.player.x, this.player.y,
        this.dashTarget.x, this.dashTarget.y
      );

      if (dist > 5 && this.abilities.dash.duration > 0) {
        const moveAmount = Math.min(dashSpeed * dt, dist);
        this.player.x += Math.cos(angle) * moveAmount;
        this.player.y += Math.sin(angle) * moveAmount;
      }

      // End dash
      if (this.abilities.dash.duration <= 0 || dist <= 5) {
        this.abilities.dash.active = false;
        this.abilities.dash.cooldown = this.abilities.dash.maxCooldown;
        this.isInvincible = false;
      }
    }
  }

  private handleInput(dt: number): void {
    // Skip normal movement during dash
    if (this.abilities.dash.active) return;

    let vx = 0, vy = 0;

    if (this.botMove) {
      vx = this.botMove.moveX;
      vy = this.botMove.moveY;
    } else if (this.isMobileDevice && this.mobileInput) {
      // Mobile: read from virtual joystick
      vx = this.mobileInput.moveX;
      vy = this.mobileInput.moveY;
    } else {
      // Desktop: keyboard input
      if (this.wasd.A.isDown || this.cursors.left.isDown) vx -= 1;
      if (this.wasd.D.isDown || this.cursors.right.isDown) vx += 1;
      if (this.wasd.W.isDown || this.cursors.up.isDown) vy -= 1;
      if (this.wasd.S.isDown || this.cursors.down.isDown) vy += 1;

      if (vx !== 0 && vy !== 0) {
        const len = Math.sqrt(vx * vx + vy * vy);
        vx /= len;
        vy /= len;
      }
    }

    // Apply power-up speed boost multiplier
    const powerUps = powerUpSystem.getMultipliers();
    const effectiveSpeed = this.stats.speed *
      this.iceSlowFactor *
      (1 + this.momentumBonus) *
      powerUps.speedMultiplier;
    this.player.x += vx * effectiveSpeed * dt;
    this.player.y += vy * effectiveSpeed * dt;

    const margin = 40;
    this.player.x = Phaser.Math.Clamp(this.player.x, margin, this.cameras.main.width - margin);
    this.player.y = Phaser.Math.Clamp(this.player.y, margin, this.cameras.main.height - margin);
  }

  private updateWaves(dt: number): void {
    const spawns = waveManager.update(dt);

    for (const spawn of spawns) {
      for (let i = 0; i < spawn.count; i++) {
        this.spawnEnemy(spawn.enemyType);
      }
    }
  }

  private updateWeapons(dt: number): void {
    // Determine if we should fire and the aim angle
    let shouldFire: boolean;
    let angle: number;

    if (this.botMove) {
      shouldFire = this.botMove.target !== null;
      angle = this.getBotAimAngle();
    } else if (this.isMobileDevice && this.mobileInput) {
      // Mobile: auto-fire when target exists or player is moving
      shouldFire = this.mobileInput.shouldFire;
      angle = this.mobileInput.aimAngle;
    } else {
      // Desktop: fire when left mouse button is held down
      shouldFire = this.input.activePointer.isDown;
      const pointer = this.input.activePointer;
      angle = Phaser.Math.Angle.Between(
        this.player.x, this.player.y,
        pointer.worldX, pointer.worldY
      );
    }

    if (!shouldFire) {
      // Still update cooldowns when not firing
      const weapons = weaponManager.getActiveWeapons();
      for (const weapon of weapons) {
        const cooldownKey = weapon.definition.id;
        let cooldown = this.weaponCooldowns.get(cooldownKey) || 0;
        cooldown -= dt;
        if (cooldown < 0) cooldown = 0;
        this.weaponCooldowns.set(cooldownKey, cooldown);
      }
      return;
    }

    const weapons = weaponManager.getActiveWeapons();

    for (const weapon of weapons) {
      const cooldownKey = weapon.definition.id;
      let cooldown = this.weaponCooldowns.get(cooldownKey) || 0;
      cooldown -= dt;

      if (cooldown <= 0) {
        // Get power-up multipliers for fire rate
        const powerUps = powerUpSystem.getMultipliers();
        // Apply stats, time progression, and power-up fire rate multipliers
        const effectiveFireRate = weapon.computedFireRate *
          this.stats.fireRateMultiplier *
          this.timeProgression.fireRateMultiplier *
          powerUps.fireRateMultiplier;
        cooldown = 1 / effectiveFireRate;
        // Fire in the direction of the mouse cursor
        this.fireWeapon(weapon, angle);
      }

      this.weaponCooldowns.set(cooldownKey, cooldown);
    }
  }

  private fireWeapon(weapon: IWeaponInstance, angle: number): void {
    const def = weapon.definition;

    // Get power-up multipliers
    const powerUps = powerUpSystem.getMultipliers();

    // Apply stats, time progression, and power-up projectile count bonuses
    const count = weapon.computedProjectileCount +
      this.stats.additionalProjectiles +
      this.timeProgression.additionalProjectiles +
      powerUps.additionalProjectiles;
    const spreadRad = Phaser.Math.DegToRad(
      Math.max(weapon.computedSpread, Math.min(60, EXTRA_PROJECTILE_SPREAD * (count - 1)))
    );
    const damage = weapon.computedDamage * this.getDamageMultiplier();
    const startAngle = angle - spreadRad / 2;
    const step = count > 1 ? spreadRad / (count - 1) : 0;

    for (let i = 0; i < count; i++) {
      const projAngle = count === 1 ? angle : startAngle + step * i;
      // 50% faster projectiles
      this.firePlayerProjectile(def.projectileTexture, projAngle, weapon.computedProjectileSpeed * 1.5, damage, def.homing);
    }

    this.showMuzzleFlash(angle);
    this.sound.play('sfx_laser', { volume: 0.2 });
  }

  private showMuzzleFlash(angle: number): void {
    const flash = this.add.image(
      this.player.x + Math.cos(angle) * MUZZLE_DISTANCE,
      this.player.y + Math.sin(angle) * MUZZLE_DISTANCE,
      'fire'
    ).setTint(LASER_COLOR).setBlendMode(Phaser.BlendModes.ADD).setDepth(11).setScale(0.75);
    this.tweens.add({ targets: flash, scale: 0.2, alpha: 0, duration: 80, onComplete: () => flash.destroy() });
  }

  private firePlayerProjectile(texture: string, angle: number, speed: number, damage: number, homing: boolean, blastRadius = 0): void {
    const proj = this.add.sprite(this.player.x, this.player.y, texture) as Projectile;
    proj.rotation = angle + Math.PI / 2;
    proj.vx = Math.cos(angle) * speed;
    proj.vy = Math.sin(angle) * speed;
    proj.lifetime = 3;
    proj.damage = damage;
    proj.piercing = this.stats.piercingBonus;
    proj.homing = homing;
    proj.isEnemy = false;
    proj.blastRadius = blastRadius;
    proj.hitEnemies = new Set();
    proj.isCritical = Math.random() < this.stats.critChance;
    proj.setScale(0.5);
    proj.setBlendMode(Phaser.BlendModes.ADD);

    if (proj.isCritical) {
      proj.damage *= 2;
      proj.setTexture('projectile_crit');
    }

    this.projectiles.push(proj);
  }

  /** Weapons that aim on their own. Damage, crit and fire rate upgrades apply to them too. */
  private updateAutoWeapons(dt: number): void {
    const context: WeaponContext<Enemy> = {
      player: this.player,
      enemies: this.enemies,
      levelOf: (id) => this.upgradeSystem.getUpgradeLevel(id),
      isEvolved: (id) => this.upgradeSystem.hasUpgrade(evolutionOf(id)),
      fireRate: (this.stats.fireRateMultiplier / BASE_PLAYER_STATS.fireRateMultiplier) * powerUpSystem.getMultipliers().fireRateMultiplier,
      areaMultiplier: this.stats.areaMultiplier,
      damage: (enemy, amount, color, isTick) => {
        const isCritical = Math.random() < this.stats.critChance;
        const damage = amount * this.getDamageMultiplier() * (isCritical ? 2 : 1);
        const taken = this.damageEnemy(enemy, damage, isTick ? null : color);
        if (!isTick && taken >= 1) this.damageNumbers.showDamage(enemy.x, enemy.y, taken, isCritical, enemy.uid);
      },
      fireMissiles: (count, damage, blast) => {
        const total = count + this.stats.additionalProjectiles + powerUpSystem.getMultipliers().additionalProjectiles;
        const start = Math.random() * Math.PI * 2;
        for (let i = 0; i < total; i++) {
          this.firePlayerProjectile('projectile_missile', start + (i / total) * Math.PI * 2, MISSILE_SPEED, damage * this.getDamageMultiplier(), true, blast);
        }
      },
    };
    this.autoWeapons.update(dt, context);
    this.weaponVisuals.update(dt, this.autoWeapons, this.player);
  }

  /** What a homing shot flies to: the closest enemy it has not hit yet. */
  private getHomingTarget(proj: Projectile): Enemy | null {
    let closest: Enemy | null = null;
    let closestDistance = Infinity;
    for (const enemy of this.enemies) {
      if (proj.hitEnemies.has(enemy.uid)) continue;
      const dist = Phaser.Math.Distance.Between(proj.x, proj.y, enemy.x, enemy.y);
      if (dist < closestDistance) {
        closest = enemy;
        closestDistance = dist;
      }
    }
    return closest;
  }

  private spawnEnemy(enemyType: string, position?: { x: number; y: number }): void {
    const side = Phaser.Math.Between(0, 3);
    let x: number, y: number;

    switch (side) {
      case 0: x = Phaser.Math.Between(50, this.cameras.main.width - 50); y = -50; break;
      case 1: x = this.cameras.main.width + 50; y = Phaser.Math.Between(50, this.cameras.main.height - 50); break;
      case 2: x = Phaser.Math.Between(50, this.cameras.main.width - 50); y = this.cameras.main.height + 50; break;
      default: x = -50; y = Phaser.Math.Between(50, this.cameras.main.height - 50);
    }
    if (position) ({ x, y } = position);

    const isBoss = enemyType.startsWith('boss_') || enemyType === 'mothership' || enemyType === 'destroyer';
    const data = isBoss ? waveManager.getScaledBoss(enemyType) : waveManager.getScaledEnemy(enemyType);
    if (!data) return;

    const enemy = this.add.sprite(x, y, data.texture) as Enemy;
    enemy.uid = this.nextEnemyUid++;
    // The texture is already drawn at the size of this enemy type
    enemy.setScale(SHIP_SPRITE_SCALE);
    enemy.enemyId = data.id;
    enemy.speed = data.speed * difficultySystem.getEnemySpeedMultiplier();
    enemy.hp = Math.ceil(data.hp * difficultySystem.getEnemyHpMultiplier());
    enemy.maxHp = Math.ceil(data.hp * difficultySystem.getEnemyHpMultiplier());
    enemy.damage = Math.ceil(data.damage * difficultySystem.getEnemyDamageMultiplier());
    enemy.xpValue = Math.ceil(data.xpValue * difficultySystem.getXpMultiplier());
    enemy.behavior = data.behavior;
    enemy.behaviorTimer = 0;
    enemy.facing = Phaser.Math.Angle.Between(x, y, this.player.x, this.player.y);
    enemy.hitRadius = Math.max(40, SHIP_SIZE * data.scale * (isBoss ? BOSS_DISPLAY_SCALE : 1) * 0.45);
    enemy.slowTimer = 0;
    enemy.slowFactor = 1;
    enemy.bladeTimer = 0;
    enemy.contactTimer = 0;
    enemy.isBoss = isBoss;
    if (isBoss) {
      enemy.fight = new BossFight(data.id);
      if (this.isMobileDevice) {
        enemy.setScale(SHIP_SPRITE_SCALE * MOBILE_BOSS_SCALE);
        enemy.hitRadius *= MOBILE_BOSS_SCALE;
      }
    }
    enemy.isDead = false;

    if (enemy.behavior === 'shield') {
      enemy.shieldArc = this.add.graphics();
    }

    this.enemies.push(enemy);
  }

  private updateEnemies(dt: number): void {
    const bounds = { width: this.cameras.main.width, height: this.cameras.main.height };

    for (const enemy of [...this.enemies]) {
      if (enemy.isDead) continue;

      if (enemy.contactTimer > 0) {
        enemy.contactTimer -= dt;
        // Bounce off smoothly right after the hit; bosses hold their ground
        if (!enemy.isBoss && enemy.contactTimer > CONTACT_HIT_INTERVAL - RECOIL_SECONDS) {
          const away = Phaser.Math.Angle.Between(this.player.x, this.player.y, enemy.x, enemy.y);
          enemy.x += Math.cos(away) * RECOIL_SPEED * dt;
          enemy.y += Math.sin(away) * RECOIL_SPEED * dt;
        }
      }
      const frozen = enemy.slowTimer > 0;
      if (frozen) enemy.slowTimer -= dt;
      const slowed = this.stats.enemySlowRadius > 0 &&
        Phaser.Math.Distance.Between(enemy.x, enemy.y, this.player.x, this.player.y) < this.stats.enemySlowRadius;
      const speedFactor = (slowed ? this.stats.enemySlowFactor : 1) * (frozen ? enemy.slowFactor : 1);
      if (enemy.fight?.stage === 'enter') {
        enemy.fight.flyIn(enemy, bounds, speedFactor * dt);
        enemy.rotation = enemy.facing - Math.PI / 2;
        continue;
      }
      const action = stepEnemy(enemy, this.player, dt, bounds, speedFactor * (enemy.fight?.speedFactor ?? 1));
      enemy.rotation = enemy.facing - Math.PI / 2;

      if (enemy.behavior === 'support') this.healNearbyEnemies(enemy, dt);
      if (enemy.shieldArc) this.drawEnemyShield(enemy);

      switch (action) {
        case 'shoot':
          this.fireEnemyProjectile(enemy, Phaser.Math.Angle.Between(enemy.x, enemy.y, this.player.x, this.player.y), 200, enemy.damage);
          break;
        case 'teleported':
          enemy.setAlpha(0);
          this.tweens.add({ targets: enemy, alpha: 1, duration: 200 });
          break;
        case 'detonate':
          // Blew itself up: no kill credit, only the explosion
          this.removeEnemy(enemy);
          this.explodeEnemy(enemy.x, enemy.y, enemy.damage);
          break;
      }
    }
  }

  private updateBosses(dt: number): void {
    const bounds = { width: this.cameras.main.width, height: this.cameras.main.height };

    for (const boss of [...this.enemies]) {
      const fight = boss.fight;
      if (!fight || boss.isDead) continue;
      if (fight.stage !== 'enter') {
        // Circling a player at the edge would take the boss off the screen
        boss.x = Phaser.Math.Clamp(boss.x, boss.hitRadius, bounds.width - boss.hitRadius);
        boss.y = Phaser.Math.Clamp(boss.y, boss.hitRadius, bounds.height - boss.hitRadius);
      }
      fight.update(dt, {
        boss,
        hpRatio: boss.hp / boss.maxHp,
        player: this.player,
        bounds,
        enemyCount: this.enemies.length,
        fire: (angle, speed, damage) => this.fireEnemyProjectile(boss, angle, speed, damage),
        summon: (type, position) => {
          this.spawnEnemy(type, position);
          this.showBlast(position.x, position.y, 40, SHIP_SPECS[boss.texture.key]?.color ?? 0xffffff);
        },
        hitPlayer: (damage) => {
          if (!this.isInvincible) this.damagePlayer(damage);
        },
        strikeLanded: (strike) => {
          this.createDeathEffect(strike.x, strike.y, STRIKE_COLOR, strike.radius / 45);
          this.cameras.main.shake(120, 0.006);
        },
        enraged: () => {
          this.toasts.show('ENRAGED', this.getBossName(boss), STRIKE_COLOR);
          this.showBlast(boss.x, boss.y, boss.hitRadius * 3, STRIKE_COLOR);
        },
      });
    }

    const drawn = this.enemies.filter((enemy) => enemy.fight).map((boss): DrawnBoss => ({
      x: boss.x,
      y: boss.y,
      hp: boss.hp,
      maxHp: boss.maxHp,
      hitRadius: boss.hitRadius,
      name: this.getBossName(boss),
      color: SHIP_SPECS[boss.texture.key]?.color ?? 0xffffff,
      fight: boss.fight!,
    }));
    this.bossVisuals.update(dt, drawn);
    // The health bar of the boss takes this place
    this.difficultyText.setVisible(drawn.length === 0);
  }

  private getBossName(boss: Enemy): string {
    return (BOSS_TYPES[boss.enemyId]?.name ?? boss.enemyId).toUpperCase();
  }

  private healNearbyEnemies(healer: Enemy, dt: number): void {
    for (const ally of this.enemies) {
      if (ally === healer || ally.isDead) continue;
      if (Phaser.Math.Distance.Between(healer.x, healer.y, ally.x, ally.y) <= HEAL_RADIUS) {
        ally.hp = Math.min(ally.maxHp, ally.hp + HEAL_PER_SECOND * dt);
      }
    }
  }

  private drawEnemyShield(enemy: Enemy): void {
    enemy.shieldArc!
      .clear()
      .lineStyle(4, 0x66ccff, 0.9)
      .beginPath()
      .arc(enemy.x, enemy.y, enemy.hitRadius + 12, enemy.facing - SHIELD_HALF_ARC, enemy.facing + SHIELD_HALF_ARC)
      .strokePath();
  }

  /** Exploder blast: hurts the player when close enough. */
  private explodeEnemy(x: number, y: number, contactDamage: number): void {
    this.showBlast(x, y, EXPLOSION_RADIUS, 0xff6600);
    if (!this.isInvincible &&
        Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) <= EXPLOSION_RADIUS) {
      this.damagePlayer(contactDamage);
    }
  }

  private showBlast(x: number, y: number, radius: number, color: number): void {
    const blast = this.add.circle(x, y, radius, color, 0.12).setStrokeStyle(3, color, 0.9).setBlendMode(Phaser.BlendModes.ADD).setDepth(8).setScale(0.3);
    this.tweens.add({
      targets: blast,
      scale: 1,
      alpha: 0,
      duration: 250,
      onComplete: () => blast.destroy(),
    });
  }

  /** Half damage to everything around the enemy that was hit. */
  private explodeProjectile(proj: Projectile, hit: Enemy, radius: number): void {
    const { x, y } = hit;
    this.showBlast(x, y, radius, 0xffaa00);
    for (const enemy of [...this.enemies]) {
      if (enemy === hit) continue;
      if (Phaser.Math.Distance.Between(x, y, enemy.x, enemy.y) <= radius + enemy.hitRadius * 0.5) {
        this.damageEnemy(enemy, proj.damage * 0.5, 0xffaa00);
      }
    }
  }

  private fireEnemyProjectile(enemy: Enemy, angle: number, speed: number, damage: number): void {
    const proj = this.add.sprite(enemy.x, enemy.y, 'projectile_enemy') as Projectile;
    proj.rotation = angle + Math.PI / 2;
    proj.vx = Math.cos(angle) * speed;
    proj.vy = Math.sin(angle) * speed;
    // Long enough to cross the arena; shots are removed once they leave it
    proj.lifetime = 10;
    proj.damage = damage;
    proj.piercing = 0;
    proj.homing = false;
    proj.isEnemy = true;
    proj.isCritical = false;
    proj.blastRadius = 0;
    proj.hitEnemies = new Set();
    proj.setScale(0.6);
    proj.setBlendMode(Phaser.BlendModes.ADD);
    this.projectiles.push(proj);
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];

      if (proj.homing && !proj.isEnemy) {
        const target = this.getHomingTarget(proj);
        if (target) {
          const targetAngle = Phaser.Math.Angle.Between(proj.x, proj.y, target.x, target.y);
          const currentAngle = Math.atan2(proj.vy, proj.vx);
          const newAngle = Phaser.Math.Angle.RotateTo(currentAngle, targetAngle, HOMING_TURN_RATE * dt);
          const speed = Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy);
          proj.vx = Math.cos(newAngle) * speed;
          proj.vy = Math.sin(newAngle) * speed;
          proj.rotation = newAngle + Math.PI / 2;
        }
      }

      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      proj.lifetime -= dt;

      if (proj.lifetime <= 0 ||
          proj.x < -100 || proj.x > this.cameras.main.width + 100 ||
          proj.y < -100 || proj.y > this.cameras.main.height + 100) {
        proj.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateXPOrbs(dt: number): void {
    // Get power-up magnet multiplier
    const powerUps = powerUpSystem.getMultipliers();
    const effectiveMagnetRadius = this.stats.magnetRadius * powerUps.magnetMultiplier;

    for (let i = this.xpOrbs.length - 1; i >= 0; i--) {
      const orb = this.xpOrbs[i];
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, orb.x, orb.y);

      if (dist < effectiveMagnetRadius) {
        const angle = Phaser.Math.Angle.Between(orb.x, orb.y, this.player.x, this.player.y);
        const speed = 400 * (1 - dist / effectiveMagnetRadius);
        orb.x += Math.cos(angle) * speed * dt;
        orb.y += Math.sin(angle) * speed * dt;
      }

      orb.setScale(0.6 + Math.sin(this.time.now * 0.005 + orb.x) * 0.06);

      if (dist < 30) {
        const xpGain = orb.value * (Math.random() < this.stats.luckyXpChance ? 2 : 1);
        this.upgradeSystem.addXp(xpGain);
        this.score += orb.value;
        this.sound.play('sfx_powerup', { volume: 0.15 });
        this.damageNumbers.showXP(orb.x, orb.y, xpGain);
        orb.destroy();
        this.xpOrbs.splice(i, 1);
      }
    }
  }

  private checkCollisions(): void {
    this.checkProjectileHits();
    this.projectiles = this.projectiles.filter((proj) => proj.active);

    if (this.isInvincible) return;

    // Enemy projectiles vs player
    for (const proj of this.projectiles) {
      if (!proj.isEnemy) continue;
      if (this.isGameOver) return;
      if (Phaser.Math.Distance.Between(proj.x, proj.y, this.player.x, this.player.y) < 30) {
        this.damagePlayer(proj.damage);
        proj.destroy();
      }
    }
    this.projectiles = this.projectiles.filter((proj) => proj.active);

    if (!this.isGameOver) this.checkContactDamage();
  }

  private checkProjectileHits(): void {
    for (const proj of [...this.projectiles]) {
      if (proj.isEnemy) continue;

      for (const enemy of [...this.enemies]) {
        // Killing one enemy can chain into killing others from this snapshot
        if (enemy.isDead || proj.hitEnemies.has(enemy.uid)) continue;
        if (Phaser.Math.Distance.Between(proj.x, proj.y, enemy.x, enemy.y) >= enemy.hitRadius) continue;

        proj.hitEnemies.add(enemy.uid);
        const blocked = enemy.behavior === 'shield' && hitsShield(enemy.facing, proj.vx, proj.vy);
        const damage = proj.damage * (blocked ? SHIELD_DAMAGE_FACTOR : 1);
        this.sound.play('sfx_hit', { volume: 0.15 });
        this.sparkEmitter.particleTint = proj.isCritical ? 0xffb300 : proj.homing ? 0xff5bd0 : LASER_COLOR;
        this.sparkEmitter.explode(proj.isCritical ? 9 : 5, proj.x, proj.y);

        const hpBefore = enemy.hp;
        const taken = this.damageEnemy(enemy, damage, 0xffffff);
        if (hpBefore - taken <= -enemy.maxHp * 0.5) {
          this.damageNumbers.showOverkill(enemy.x, enemy.y, taken, enemy.uid);
        } else if (taken >= 1) {
          this.damageNumbers.showDamage(enemy.x, enemy.y, taken, proj.isCritical, enemy.uid);
        }
        const blast = Math.max(this.stats.explosionRadius, proj.blastRadius * this.stats.areaMultiplier);
        if (blast > 0) this.explodeProjectile(proj, enemy, blast);

        if (proj.piercing > 0) {
          proj.piercing--;
        } else {
          proj.destroy();
          break;
        }
      }
    }
  }

  /**
   * Touching an enemy hurts. Every enemy has its own pause between hits, so a
   * crowd hurts more than a single one, but nobody can hit on every frame.
   * The enemy recoils (see updateEnemies); the ship is never moved.
   */
  private checkContactDamage(): void {
    for (const enemy of [...this.enemies]) {
      if (this.isGameOver) return;
      if (enemy.isDead || enemy.contactTimer > 0) continue;
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x, enemy.y);
      if (dist >= enemy.hitRadius - 5) continue;

      enemy.contactTimer = CONTACT_HIT_INTERVAL;
      const damage = enemy.damage * 0.5;
      this.damagePlayer(damage);
      if (this.stats.thorns > 0) this.damageEnemy(enemy, damage * this.stats.thorns, 0x66ff66);
    }
  }

  /**
   * The single place where the player's side takes HP from an enemy. Constant damage does not flash.
   * Returns the damage really dealt, which is limited for bosses.
   */
  private damageEnemy(enemy: Enemy, amount: number, flashColor: number | null): number {
    if (enemy.isDead) return 0;
    if (enemy.fight) amount = enemy.fight.limitDamage(amount, enemy.maxHp);

    if (this.stats.lifeSteal > 0 && !this.isGameOver) {
      const dealt = Math.min(amount, enemy.hp);
      this.stats.hp = Math.min(this.stats.maxHp, this.stats.hp + dealt * this.stats.lifeSteal);
    }

    enemy.hp -= amount;
    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
      return amount;
    }

    if (flashColor === null) return amount;
    enemy.setTint(flashColor).setTintMode(Phaser.TintModes.FILL);
    this.time.delayedCall(60, () => {
      if (enemy.active) enemy.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    });
    return amount;
  }

  private removeEnemy(enemy: Enemy): void {
    enemy.isDead = true;
    const index = this.enemies.indexOf(enemy);
    if (index !== -1) this.enemies.splice(index, 1);
    enemy.shieldArc?.destroy();
    enemy.destroy();
  }

  private killEnemy(enemy: Enemy): void {
    if (enemy.isDead) return;
    const { x, y } = enemy;
    const textureKey = enemy.texture.key;
    this.removeEnemy(enemy);
    this.spawnXPOrb(x, y, enemy.xpValue);
    const color = SHIP_SPECS[textureKey]?.color ?? 0xffffff;
    this.createDeathEffect(x, y, color, Math.max(1, enemy.hitRadius / 40));
    this.kills++;
    this.momentumBonus = Math.min(
      this.upgradeSystem.getMomentumMaxBonus(),
      this.momentumBonus + this.upgradeSystem.getMomentumBonusPerKill()
    );

    if (enemy.enemyId === 'splitter') {
      const count = Phaser.Math.Between(2, 3);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        this.spawnEnemy('splitter_mini', { x: x + Math.cos(angle) * 30, y: y + Math.sin(angle) * 30 });
      }
    } else if (enemy.behavior === 'explode') {
      this.explodeEnemy(x, y, enemy.damage);
    }

    // Track kill for kill streak system
    killStreakSystem.addKill();

    // Track kill for combo system (provides XP bonus)
    const xpBonus = this.comboSystem.registerKill(enemy.xpValue);
    if (xpBonus > 0) {
      this.upgradeSystem.addXp(xpBonus);
      this.score += xpBonus;
    }

    if (enemy.isBoss) {
      this.onBossKilled(enemy, x, y);
    } else {
      // Try to spawn a power-up (5% chance)
      powerUpSystem.trySpawnPowerUp(x, y);
    }
  }

  /** The reward: a sure power-up and an arena free of enemy shots. */
  private onBossKilled(boss: Enemy, x: number, y: number): void {
    powerUpSystem.spawnRandomPowerUp(x, y);
    for (const proj of this.projectiles) {
      if (!proj.isEnemy) continue;
      this.sparkEmitter.particleTint = STRIKE_COLOR;
      this.sparkEmitter.explode(3, proj.x, proj.y);
      proj.destroy();
    }
    this.showBlast(x, y, 320, SHIP_SPECS[BOSS_TYPES[boss.enemyId]?.texture]?.color ?? 0xffffff);
    this.cameras.main.shake(350, 0.012);
    this.toasts.show(`${this.getBossName(boss)} DESTROYED`, 'Power-up dropped', 0xffe14d);
  }

  private damagePlayer(damage: number): void {
    if (this.isGameOver || this.reviveInvulnerability > 0) return;
    if (this.gameMode === 'practice') return;

    // Check if power-up invincibility is active
    if (powerUpSystem.isInvincible()) {
      // Show golden glow effect from power-up
      this.player.setTint(0xffdd00);
      this.time.delayedCall(100, () => this.player.clearTint());
      return;
    }

    // Check if kill streak invincibility is active
    if (killStreakSystem.isStreakInvincible()) {
      // Show golden invincibility effect
      this.player.setTint(0xffff00);
      this.time.delayedCall(100, () => this.player.clearTint());
      return;
    }

    // Shield absorbs damage first
    if (this.abilities.shield.active && this.abilities.shield.hp > 0) {
      const absorbed = Math.min(damage, this.abilities.shield.hp);
      this.abilities.shield.hp -= absorbed;
      damage -= absorbed;

      // Show shield absorption
      if (absorbed > 0) {
        this.damageNumbers.showShield(this.player.x, this.player.y, absorbed);
      }

      // Shield break check
      if (this.abilities.shield.hp <= 0) {
        this.deactivateShield();
      }

      // If all damage absorbed, return
      if (damage <= 0) {
        this.player.setTint(0x00aaff);
        this.time.delayedCall(100, () => this.player.clearTint());
        return;
      }
    }

    // Energy Shield upgrade: periodically blocks a whole hit
    if (this.stats.blockCooldown > 0 && this.blockTimer <= 0) {
      this.blockTimer = this.stats.blockCooldown;
      this.damageNumbers.showShield(this.player.x, this.player.y, damage);
      return;
    }

    // Notify kill streak system that player took damage (resets streak)
    killStreakSystem.onPlayerDamaged();

    this.stats.hp -= damage;
    this.player.setTint(0xff0000);
    this.time.delayedCall(100, () => this.player.clearTint());

    // Show player damage number
    this.damageNumbers.showPlayerDamage(this.player.x, this.player.y, damage);
    this.cameras.main.shake(100, 0.01);

    if (this.stats.hp <= 0 && !this.tryGuardianAngelRevive()) {
      this.stats.hp = 0;
      this.gameOver();
    }
  }

  private tryGuardianAngelRevive(): boolean {
    if (!this.upgradeSystem.canGuardianAngelRevive()) return false;

    this.upgradeSystem.useGuardianAngel();
    this.stats.hp = this.stats.maxHp * this.upgradeSystem.getGuardianAngelRevivePercent();
    this.reviveInvulnerability = this.upgradeSystem.getGuardianAngelInvulnerabilityDuration();
    this.cameras.main.flash(300, 255, 255, 200);
    this.showBlast(this.player.x, this.player.y, 150, 0xffffcc);
    return true;
  }

  private spawnXPOrb(x: number, y: number, value: number): void {
    if (this.xpOrbs.length >= MAX_XP_ORBS) {
      // Keep the XP, drop the sprite: move the oldest orb here and add to it
      const oldest = this.xpOrbs.shift()!;
      oldest.value += value;
      oldest.setPosition(x, y).setTexture('xp_orb_large');
      this.xpOrbs.push(oldest);
      return;
    }

    const orb = this.add.sprite(x, y, value > 30 ? 'xp_orb_large' : 'xp_orb') as XPOrb;
    orb.value = value;
    orb.setBlendMode(Phaser.BlendModes.ADD);

    this.xpOrbs.push(orb);
  }

  private createDeathEffect(x: number, y: number, color = 0x00f0ff, size = 1): void {
    this.deathEmitter.particleTint = color;
    this.deathEmitter.explode(Math.min(40, Math.round(12 * size)), x, y);
    this.showBlast(x, y, 45 * size, color);
  }

  /**
   * Shows power spike effect when reaching a new time progression threshold
   */
  private showPowerSpike(threshold: ITimeThreshold): void {
    // Play level up sound
    this.sound.play('sfx_levelup', { volume: 0.6 });

    // Camera flash effect
    this.cameras.main.flash(300, 255, 255, 255, false);

    // Build bonus description
    const bonuses: string[] = [];
    if (threshold.damageBonus > 0) {
      bonuses.push(`DMG +${Math.round(threshold.damageBonus * 100)}%`);
    }
    if (threshold.projectileBonus > 0) {
      bonuses.push(`+${threshold.projectileBonus} Projectiles`);
    }
    if (threshold.fireRateBonus > 0) {
      bonuses.push(`Fire Rate +${Math.round(threshold.fireRateBonus * 100)}%`);
    }

    this.toasts.show(`POWER SPIKE: ${threshold.name.toUpperCase()}`, bonuses.join(' | '), threshold.color);

    // Particle burst around player
    const particles = this.add.particles(this.player.x, this.player.y, 'star', {
      speed: { min: 150, max: 300 },
      scale: { start: 0.5, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 600,
      quantity: 30,
      blendMode: Phaser.BlendModes.ADD,
      tint: threshold.color,
    });
    this.time.delayedCall(200, () => particles.destroy());

    // Small camera shake
    this.cameras.main.shake(200, 0.01);
  }

  private onKillStreakMilestone(event: IKillStreakEvent): void {
    const m = event.milestone;
    this.sound.play(m.soundKey, { volume: 0.7 });
    this.cameras.main.flash(300, (m.color >> 16) & 0xff, (m.color >> 8) & 0xff, m.color & 0xff, false);
    this.toasts.show(`${m.name} - ${event.currentStreak} KILLS`, m.description, m.color);
    if (m.rewardType === KillStreakRewardType.XP_BONUS) this.upgradeSystem.addXp(m.rewardValue);
    else if (m.rewardType === KillStreakRewardType.HEAL_PERCENT) { this.stats.hp = Math.min(this.stats.maxHp, this.stats.hp + this.stats.maxHp * m.rewardValue); const hp = this.add.particles(this.player.x, this.player.y, 'star', { speed: { min: 50, max: 100 }, scale: { start: 0.4, end: 0 }, lifespan: 500, quantity: 15, blendMode: Phaser.BlendModes.ADD, tint: 0x00ff00 }); this.time.delayedCall(500, () => hp.destroy()); }
    else if (m.rewardType === KillStreakRewardType.SCREEN_EXPLOSION) { for (const e of [...this.enemies]) this.damageEnemy(e, m.rewardValue, 0xff0000); this.cameras.main.shake(500, 0.03); const ex = this.add.particles(this.player.x, this.player.y, 'fire', { speed: { min: 300, max: 600 }, scale: { start: 0.8, end: 0 }, lifespan: 800, quantity: 50, blendMode: Phaser.BlendModes.ADD, tint: [0xff0000, 0xff6600, 0xffff00] }); this.time.delayedCall(200, () => ex.destroy()); }
    const mp = this.add.particles(this.player.x, this.player.y, 'star', { speed: { min: 150, max: 300 }, scale: { start: 0.5, end: 0 }, lifespan: 600, quantity: 30, blendMode: Phaser.BlendModes.ADD, tint: m.color });
    this.time.delayedCall(200, () => mp.destroy());
    this.cameras.main.shake(300, 0.015);
  }

  private onKillStreakReset(finalStreak: number): void {
    if (finalStreak >= 5) {
      this.toasts.show('STREAK ENDED', `${finalStreak} KILLS`, 0xff4444, true);
    }
  }

  private updateUI(): void {
    this.scoreText.setText(`SCORE: ${this.score} | KILLS: ${this.kills}`);

    const wave = waveManager.getCurrentWave();
    this.waveText.setText(`WAVE ${wave.waveNumber}${wave.bossWave ? ' - BOSS!' : ''}`);

    const level = this.upgradeSystem.level;
    this.levelText.setText(`LV ${level}`);

    const minutes = Math.floor(this.gameTime / 60);
    const seconds = Math.floor(this.gameTime % 60);
    this.timeText.setText(`${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`);

    // Update progression UI
    if (this.timeProgression.currentThreshold && this.timeProgression.currentThresholdIndex > 0) {
      const threshold = this.timeProgression.currentThreshold;
      this.progressionText.setText(threshold.name);
      this.progressionText.setColor(`#${threshold.color.toString(16).padStart(6, '0')}`);
    } else {
      this.progressionText.setText('');
    }

    // HP Bar
    this.hpBar.clear();
    const hpBarY = this.isMobileDevice ? 48 : 70;
    const hpBarW = this.isMobileDevice ? 160 : 200;
    const hpBarH = this.isMobileDevice ? 10 : 12;
    const hpRatio = this.stats.hp / this.stats.maxHp;
    const hpColor = hpRatio > 0.5 ? 0x00ff88 : (hpRatio > 0.25 ? 0xffe14d : 0xff2b5e);
    drawNeonBar(this.hpBar, 12, hpBarY, hpBarW, hpBarH, hpRatio, hpColor);

    // XP Bar
    this.xpBar.clear();
    const xpBarWidth = this.cameras.main.width - 80;
    drawNeonBar(this.xpBar, 60, this.cameras.main.height - 18, xpBarWidth, 8, this.upgradeSystem.levelProgress, 0xffe14d);

    this.updateWeaponList();

    // Update difficulty indicator (shows endless scaling)
    const diffIndicator = difficultySystem.getDifficultyIndicator();
    this.difficultyText.setText(diffIndicator.text);
    this.difficultyText.setColor(`#${diffIndicator.color.toString(16).padStart(6, '0')}`);

    // Update kill streak UI
    const streak = killStreakSystem.getCurrentStreak();
    if (streak > 0) {
      this.killStreakText.setText(`STREAK: ${streak}`);
      const c = streak >= 200 ? '#ff0000' : streak >= 100 ? '#ffff00' : streak >= 50 ? '#ff00ff' : streak >= 25 ? '#ffaa00' : streak >= 10 ? '#00ff00' : '#aaaaaa';
      this.killStreakText.setColor(c);
    } else {
      this.killStreakText.setText('');
    }
    const eff: string[] = [];
    if (killStreakSystem.getDamageBoostTimeRemaining() > 0) eff.push(`DMG+50% ${Math.ceil(killStreakSystem.getDamageBoostTimeRemaining())}s`);
    if (killStreakSystem.getInvincibilityTimeRemaining() > 0) eff.push(`INVINCIBLE ${Math.ceil(killStreakSystem.getInvincibilityTimeRemaining())}s`);
    this.killStreakEffectText.setText(eff.join(' | '));
  }

  /** Rebuilt only when a weapon is added or upgraded. */
  private updateWeaponList(): void {
    // An evolved weapon takes the place of the original one
    const weapons = this.upgradeSystem.getAcquiredUpgrades().filter(({ id }) => (
      isEvolutionId(id) || (isWeaponId(id) && !this.upgradeSystem.hasUpgrade(evolutionOf(id)))
    ));
    const state = weapons.map((weapon) => weapon.id + weapon.currentLevel).join();
    if (state === this.shownWeapons) return;
    this.shownWeapons = state;
    this.weaponList.removeAll(true);
    weapons.forEach((weapon, i) => {
      const x = 12 + i * 46;
      this.weaponList.add([
        this.add.image(x, 0, upgradeIconKey(weapon.id)).setDisplaySize(32, 32),
        this.add.text(x + 15, 0, isEvolutionId(weapon.id) ? '★' : `${weapon.currentLevel}`, { fontFamily: 'monospace', fontSize: '13px', color: '#ffffff' }).setOrigin(0, 0.5),
      ]);
    });
  }

  /**
   * Update the minimap with current game state.
   */
  private updateMiniMap(dt: number): void {
    // Update minimap animation (boss pulsing)
    this.miniMap.update(dt);

    // Build entity list for minimap
    const entities: MiniMapEntity[] = [];

    // Add enemies
    for (const enemy of this.enemies) {
      entities.push({
        x: enemy.x,
        y: enemy.y,
        type: enemy.isBoss ? 'boss' : 'enemy',
      });
    }

    // Add XP orbs
    for (const orb of this.xpOrbs) {
      entities.push({
        x: orb.x,
        y: orb.y,
        type: 'xpOrb',
      });
    }

    // Update minimap with current data
    this.miniMap.updateData({
      playerX: this.player.x,
      playerY: this.player.y,
      mapWidth: this.cameras.main.width,
      mapHeight: this.cameras.main.height,
      entities,
    });
  }

  /**
   * Set up hazard system callbacks.
   */
  private setupHazardSystem(): void {
    // Player position getter
    this.hazardSystem.setPlayerPositionGetter(() => {
      if (!this.player || !this.player.active) return null;
      return { x: this.player.x, y: this.player.y };
    });

    // Enemy position getter
    this.hazardSystem.setEnemyPositionGetter(() => {
      return this.enemies
        .filter((e) => e.active)
        .map((enemy) => ({
          id: enemy.uid,
          x: enemy.x,
          y: enemy.y,
        }));
    });

    // Player damage callback
    this.hazardSystem.setOnPlayerDamage(
      (damage: number, hazardType: HazardType) => {
        if (this.isInvincible) return;
        this.damagePlayer(damage);
        this.showHazardDamageEffect(hazardType);
      }
    );

    // Enemy damage callback
    this.hazardSystem.setOnEnemyDamage(
      (uid: number, damage: number, _hazardType: HazardType) => {
        const enemy = this.enemies.find((e) => e.uid === uid);
        if (enemy) this.damageEnemy(enemy, damage, 0xff8800);
      }
    );

    // Player slow callback (for ice patches)
    this.hazardSystem.setOnPlayerSlow((slowFactor: number, duration: number) => {
      this.applyIceSlow(slowFactor, duration);
    });
  }

  /**
   * Show visual effect when player takes hazard damage.
   */
  private showHazardDamageEffect(hazardType: HazardType): void {
    switch (hazardType) {
      case HazardType.MeteorShower:
        // Orange flash for meteor impact
        this.cameras.main.flash(100, 255, 150, 50);
        this.cameras.main.shake(150, 0.01);
        break;
      case HazardType.ElectricZone:
        // Blue-white flash for electric shock
        this.cameras.main.flash(80, 100, 200, 255);
        break;
      case HazardType.PoisonCloud:
        // Green tint for poison
        this.cameras.main.flash(150, 50, 200, 50);
        break;
      case HazardType.IcePatch:
        // Light blue flash for ice
        this.cameras.main.flash(100, 150, 220, 255);
        break;
      case HazardType.LavaCrack:
        // Red-orange flash for lava
        this.cameras.main.flash(120, 255, 80, 30);
        this.cameras.main.shake(100, 0.005);
        break;
    }
  }

  /**
   * Apply ice slow effect to player.
   */
  private applyIceSlow(slowFactor: number, duration: number): void {
    this.iceSlowFactor = slowFactor;
    this.iceSlowTimer = duration;

    // Visual feedback - slight blue tint on player
    this.player.setTint(0x88ccff);
  }

  /**
   * Update ice slow effect timer.
   */
  private updateIceSlowEffect(dt: number): void {
    if (this.iceSlowFactor === 1) return;

    this.iceSlowTimer -= dt;

    if (this.iceSlowTimer <= 0) {
      // Restore normal speed
      this.iceSlowFactor = 1;
      this.iceSlowTimer = 0;

      // Remove blue tint
      this.player.clearTint();
    }
  }

  /**
   * Create combo UI elements
   */
  private createComboUI(): void {
    const screenWidth = this.cameras.main.width;

    // Container for combo UI (top-center of screen)
    this.comboContainer = this.add.container(screenWidth / 2, this.isMobileDevice ? 78 : 108);
    this.comboContainer.setDepth(100);
    this.comboContainer.setAlpha(0); // Hidden by default

    // Combo count text (large, centered)
    this.comboText = this.add.text(0, 0, '0', {
      fontFamily: 'monospace',
      fontSize: '64px',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 6,
    }).setOrigin(0.5);

    // Multiplier text (below count)
    this.comboMultiplierText = this.add.text(0, 45, 'x1', {
      fontFamily: 'monospace',
      fontSize: '24px',
      color: '#ffff00',
      stroke: '#000000',
      strokeThickness: 3,
    }).setOrigin(0.5);

    // Tier text (above count)
    this.comboTierText = this.add.text(0, -45, '', {
      fontFamily: 'monospace',
      fontSize: '20px',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 2,
    }).setOrigin(0.5);

    // Timer bar (below multiplier)
    this.comboTimerBar = this.add.graphics();

    // Add all to container
    this.comboContainer.add([
      this.comboTierText,
      this.comboText,
      this.comboMultiplierText,
      this.comboTimerBar,
    ]);
  }

  /**
   * Update combo UI each frame
   */
  private updateComboUI(): void {
    const state = this.comboSystem.getState();

    if (!state.isActive || state.count < 2) {
      // Fade out if not active or count too low
      if (this.comboContainer.alpha > 0) {
        this.comboContainer.alpha = Math.max(0, this.comboContainer.alpha - 0.1);
      }
      return;
    }

    // Fade in
    if (this.comboContainer.alpha < 1) {
      this.comboContainer.alpha = Math.min(1, this.comboContainer.alpha + 0.2);
    }

    // Update text
    this.comboText.setText(state.count.toString());
    this.comboMultiplierText.setText(`x${state.multiplier}`);
    this.comboTierText.setText(state.tierName);

    // Update colors based on tier
    const tierColor = this.comboSystem.tierColor;
    const colorHex = `#${tierColor.toString(16).padStart(6, '0')}`;
    this.comboText.setColor(colorHex);
    this.comboTierText.setColor(colorHex);

    // Update timer bar
    this.comboTimerBar.clear();
    const barWidth = 100;
    const barHeight = 6;
    const timeRatio = state.timeRemaining / ComboSystem.getComboTimeWindow();

    // Background
    this.comboTimerBar.fillStyle(0x333333, 0.8);
    this.comboTimerBar.fillRect(-barWidth / 2, 70, barWidth, barHeight);

    // Fill (color based on urgency)
    const barColor = timeRatio > 0.5 ? 0x00ff00 : (timeRatio > 0.25 ? 0xffff00 : 0xff0000);
    this.comboTimerBar.fillStyle(barColor, 1);
    this.comboTimerBar.fillRect(-barWidth / 2, 70, barWidth * timeRatio, barHeight);

    // Pulse effect on high combos
    if (state.count >= 10) {
      const pulse = 1 + Math.sin(this.time.now * 0.01) * 0.05;
      this.comboContainer.setScale(this.comboScale * pulse);
    } else {
      this.comboContainer.setScale(this.comboScale);
    }
  }

  /**
   * Handle combo events from the ComboSystem
   */
  private handleComboEvent(event: IComboEvent): void {
    switch (event.type) {
      case 'milestone':
        if (event.milestone) {
          this.onComboMilestone(event.milestone, event.count);
        }
        break;
      case 'expire':
        this.onComboExpire(event.count, event.xpBonus);
        break;
      case 'reset':
        // Silent reset (e.g., on player death)
        break;
    }
  }

  /**
   * Handle combo milestone reached
   */
  private onComboMilestone(milestone: IComboMilestone, count: number): void {
    // Play milestone sound
    this.sound.play('sfx_levelup', { volume: 0.6 });

    // Screen flash for high milestones
    if (milestone.screenFlash) {
      const r = (milestone.flashColor >> 16) & 0xff;
      const g = (milestone.flashColor >> 8) & 0xff;
      const b = milestone.flashColor & 0xff;
      this.cameras.main.flash(200, r, g, b, false);
    }

    // Show announcement
    this.toasts.show(milestone.announcement, `${count}x COMBO!`, milestone.flashColor);

    // Particle burst
    const particles = this.add.particles(this.player.x, this.player.y, 'star', {
      speed: { min: 150, max: 300 },
      scale: { start: 0.5, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 500,
      quantity: 20,
      blendMode: Phaser.BlendModes.ADD,
      tint: milestone.flashColor,
    });
    this.time.delayedCall(200, () => particles.destroy());

    // Camera shake for big milestones
    if (count >= 25) {
      this.cameras.main.shake(150, 0.01);
    }
  }

  /**
   * Handle combo expiration
   */
  private onComboExpire(finalCount: number, totalXPBonus: number): void {
    // Only show result for meaningful combos
    if (finalCount >= 5) {
      this.toasts.show(`COMBO ENDED: ${finalCount} KILLS`, `+${totalXPBonus} BONUS XP`, 0xaaaaaa, true);
    }
  }

  private gameOver(): void {
    if (this.isGameOver) return;

    // Clear all screen effects FIRST (vignette, chromatic, etc.)
    this.screenEffects.clearAll();

    this.isGameOver = true;
    this.pendingLevelUps = 0;
    this.sound.play('sfx_death', { volume: 0.5 });
    this.createDeathEffect(this.player.x, this.player.y);
    this.player.setVisible(false);
    this.mobileInput?.hideControls();

    // Submit score to difficulty system for high score tracking; the bot does not compete
    if (!this.bot.enabled) difficultySystem.submitScore({
      score: this.score,
      timeSurvived: this.gameTime,
      waveReached: waveManager.getCurrentWave().waveNumber,
      kills: this.kills,
      level: this.upgradeSystem.level,
    });

    this.add.rectangle(
      this.cameras.main.centerX,
      this.cameras.main.centerY,
      this.cameras.main.width,
      this.cameras.main.height,
      0x000000,
      0.8
    ).setDepth(150);

    this.add.text(
      this.cameras.main.centerX,
      this.cameras.main.centerY - 60,
      'GAME OVER',
      {
        fontFamily: 'monospace',
        fontSize: '64px',
        color: '#ff0000',
        stroke: '#330000',
        strokeThickness: 6,
      }
    ).setOrigin(0.5).setDepth(200);

    const minutes = Math.floor(this.gameTime / 60);
    const seconds = Math.floor(this.gameTime % 60);
    this.add.text(
      this.cameras.main.centerX,
      this.cameras.main.centerY + 10,
      `Time: ${minutes}:${seconds.toString().padStart(2, '0')} | Score: ${this.score} | Kills: ${this.kills}\nWave: ${waveManager.getCurrentWave().waveNumber} | Level: ${this.upgradeSystem.level}`,
      {
        fontFamily: 'monospace',
        fontSize: '20px',
        color: '#ffffff',
        align: 'center',
      }
    ).setOrigin(0.5).setDepth(200);

    const restartText = this.add.text(
      this.cameras.main.centerX,
      this.cameras.main.centerY + 100,
      this.isMobileDevice ? 'Tap to restart' : 'Click to restart',
      {
        fontFamily: 'monospace',
        fontSize: '18px',
        color: '#00ffff',
      }
    ).setOrigin(0.5).setDepth(200);

    this.tweens.add({
      targets: restartText,
      alpha: 0.3,
      duration: 500,
      yoyo: true,
      repeat: -1,
    });

    // Use mouse click to restart instead of SPACE (since SPACE is now dash)
    this.time.delayedCall(RESTART_DELAY_MS, () => {
      this.input.once('pointerdown', () => this.scene.restart());
    });
  }
}
