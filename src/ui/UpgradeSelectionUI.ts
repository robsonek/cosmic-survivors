/**
 * UpgradeSelectionUI for Cosmic Survivors.
 * Neon/sci-fi styled upgrade selection interface with advanced animations.
 *
 * Features:
 * - Displays 3 upgrade cards with neon glow effects
 * - Pauses game during selection
 * - Smooth enter/exit card animations
 * - Keyboard (1,2,3) and mouse input support
 * - Hover effects with scale and glow
 * - Pulse animation on selection
 */

import * as Phaser from 'phaser';
import type { IUIComponent } from '@shared/interfaces/IUI';
import { UIFonts, UIDepth } from './UIConstants';
import { isMobile } from '../mobile/MobileDetector';
import { PANEL_COLOR, drawNeonHexagon, neonPanelPoints } from '../visuals/NeonUi';

// ============================================
// IUpgrade Interface
// ============================================

const TITLE_Y = 70;

/**
 * Upgrade interface - import from UpgradeSystem when available.
 * Defined locally for standalone usage.
 */
export interface IUpgrade {
  id: string;
  name: string;
  description: string;
  /** Texture key */
  icon: string;
  level: number;
  maxLevel: number;
  rarity?: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
  /** Shown in place of the rarity */
  badge?: string;
  /** Extra line at the bottom of the card */
  hint?: string;
}

// ============================================
// Neon Color Palette
// ============================================

const TEXT_COLOR = '#ffffff';
const MUTED_TEXT_COLOR = '#aab4d8';
const TITLE_COLOR = '#00f0ff';
const CARD_CUT = 26;
const HINT_COLOR = '#ffe14d';
const ICON_Y = -96;

const RarityColors: Record<string, number> = {
  common: 0x8fa8ff,
  uncommon: 0x39ff88,
  rare: 0x00d9ff,
  epic: 0xff2bd6,
  legendary: 0xff8a2b,
};

const toCss = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

// ============================================
// Configuration
// ============================================

export interface UpgradeSelectionUIConfig {
  screenWidth: number;
  screenHeight: number;
  cardWidth?: number;
  cardHeight?: number;
  cardGap?: number;
  animationDuration?: number;
}

interface UpgradeCard {
  container: Phaser.GameObjects.Container;
  background: Phaser.GameObjects.Graphics;
  glowGraphics: Phaser.GameObjects.Graphics;
  upgrade: IUpgrade;
  index: number;
  originalY: number;
  isHovered: boolean;
  pulseTween?: Phaser.Tweens.Tween;
}

// ============================================
// UpgradeSelectionUI Class
// ============================================

export class UpgradeSelectionUI implements IUIComponent {
  readonly id: string;

  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;
  /** Holds the cards; scaled down when they do not fit the screen. */
  private cardLayer: Phaser.GameObjects.Container;
  private overlay: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private subtitle: Phaser.GameObjects.Text;
  private cards: UpgradeCard[] = [];

  private config: Required<UpgradeSelectionUIConfig>;
  private _visible: boolean = false;
  private _interactive: boolean = true;

  private hoveredIndex: number = -1;
  private onSelectCallback?: (upgrade: IUpgrade) => void;
  private keyboardHandler?: (event: KeyboardEvent) => void;
  private glowAnimationTimer?: Phaser.Time.TimerEvent;

  constructor(scene: Phaser.Scene, config: UpgradeSelectionUIConfig) {
    this.id = `upgrade_selection_ui_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    this.scene = scene;

    this.config = {
      cardWidth: 260,
      cardHeight: 400,
      cardGap: 30,
      animationDuration: 300,
      ...config,
    };

    // Create main container
    this.container = scene.add.container(0, 0);
    this.container.setDepth(UIDepth.MODALS);
    this.container.setVisible(false);
    this.container.setScrollFactor(0);

    // Create overlay background
    this.overlay = this.createOverlay();
    this.container.add(this.overlay);

    // Create title
    this.title = this.createTitle();
    this.container.add(this.title);

    // Create subtitle
    this.subtitle = this.createSubtitle();
    this.container.add(this.subtitle);

    this.cardLayer = scene.add.container(0, 0);
    this.container.add(this.cardLayer);
    this.layoutCards();

    // Setup keyboard controls
    this.setupKeyboardControls();
  }

  /** Adapt to a new screen size, also while the selection is open. */
  resize(screenWidth: number, screenHeight: number): void {
    this.config.screenWidth = screenWidth;
    this.config.screenHeight = screenHeight;
    this.drawOverlay(this.overlay);
    this.title.setX(screenWidth / 2);
    this.subtitle.setX(screenWidth / 2);
    this.layoutCards();
  }

  /** Select a card from code, as if the player clicked it. */
  selectCard(index: number): void {
    if (this._visible && this._interactive) this.onCardSelect(index);
  }

  private layoutCards(): void {
    const { screenWidth, screenHeight, cardWidth, cardHeight, cardGap } = this.config;
    const compact = screenHeight < 560;
    const top = compact ? 65 : 135;
    this.title.setY(compact ? 25 : TITLE_Y).setScale(compact ? 0.6 : 1);
    this.subtitle.setY(compact ? 50 : 115);

    const maxCardsWidth = 3 * cardWidth + 2 * cardGap;
    const scale = Math.min(1, (screenWidth - 20) / maxCardsWidth, (screenHeight - top - 10) / cardHeight);
    const centerY = Math.max(screenHeight / 2 + 20, top + (cardHeight * scale) / 2);
    this.cardLayer.setPosition(screenWidth / 2, centerY).setScale(scale);
  }

  // ============================================
  // Public Interface
  // ============================================

  get visible(): boolean {
    return this._visible;
  }

  set visible(value: boolean) {
    this._visible = value;
    this.container.setVisible(value);
  }

  get interactive(): boolean {
    return this._interactive;
  }

  set interactive(value: boolean) {
    this._interactive = value;
  }

  /**
   * Show the UI (IUIComponent interface - simple visibility toggle).
   * For showing with upgrades, use showUpgrades() method.
   */
  show(): void {
    this.visible = true;
  }

  /**
   * Show upgrade selection with provided upgrades.
   * Pauses the game and displays cards with animations.
   *
   * @param upgrades Array of upgrades to display (max 3)
   * @param onSelect Callback function when upgrade is selected
   */
  showUpgrades(upgrades: IUpgrade[], onSelect: (upgrade: IUpgrade) => void, title = 'CHOOSE UPGRADE'): void {
    if (upgrades.length === 0) {
      console.warn('UpgradeSelectionUI: No upgrades provided');
      return;
    }

    this.onSelectCallback = onSelect;
    this.title.setText(title);
    this.clearCards();

    // Pause game physics
    this.pauseGame();

    // Create upgrade cards
    this.createCards(upgrades.slice(0, 3)); // Max 3 cards

    this.scene.game.canvas.style.cursor = 'default';

    // Show container and play animations
    this.visible = true;
    this._interactive = true;
    this.playEnterAnimation();

    // Start glow animation
    this.startGlowAnimation();
  }

  /**
   * Hide the upgrade selection UI.
   */
  hide(): void {
    if (!this._visible) return;

    this._interactive = false;
    this.stopGlowAnimation();

    this.playExitAnimation(() => {
      this.visible = false;
      this.clearCards();
      this.resumeGame();
    });
  }

  /**
   * Update method for animations.
   */
  update(_dt: number): void {
    // Animated with tweens and timers only
  }

  /**
   * Destroy the UI and clean up resources.
   */
  destroy(): void {
    this.stopGlowAnimation();

    if (this.keyboardHandler) {
      window.removeEventListener('keydown', this.keyboardHandler);
      this.keyboardHandler = undefined;
    }

    this.clearCards();
    this.container.destroy();
  }

  /**
   * Get the main container.
   */
  getContainer(): Phaser.GameObjects.Container {
    return this.container;
  }

  // ============================================
  // Private: UI Creation
  // ============================================

  private createOverlay(): Phaser.GameObjects.Graphics {
    const graphics = this.scene.add.graphics();
    this.drawOverlay(graphics);
    return graphics;
  }

  private drawOverlay(graphics: Phaser.GameObjects.Graphics): void {
    const { screenWidth, screenHeight } = this.config;
    graphics.clear();

    graphics.fillStyle(0x02030a, 0.9);
    graphics.fillRect(0, 0, screenWidth, screenHeight);
  }

  private createTitle(): Phaser.GameObjects.Text {
    const { screenWidth } = this.config;

    const title = this.scene.add.text(
      screenWidth / 2,
      TITLE_Y,
      'CHOOSE UPGRADE',
      {
        fontFamily: UIFonts.MONO,
        fontSize: '42px',
        color: TITLE_COLOR,
        fontStyle: 'bold',
        // Room for the glow, which would otherwise be cut to a rectangle
        padding: { x: 40, y: 40 },
        shadow: { offsetX: 0, offsetY: 0, color: TITLE_COLOR, blur: 18, fill: true },
      }
    );
    title.setOrigin(0.5);

    return title;
  }

  private createSubtitle(): Phaser.GameObjects.Text {
    const { screenWidth } = this.config;

    const subtitle = this.scene.add.text(
      screenWidth / 2,
      115,
      isMobile() ? 'Tap a card' : 'Click a card or press 1, 2 or 3',
      {
        fontFamily: UIFonts.MONO,
        fontSize: '16px',
        color: MUTED_TEXT_COLOR,
      }
    );
    subtitle.setOrigin(0.5);

    return subtitle;
  }

  // ============================================
  // Private: Card Creation
  // ============================================

  private createCards(upgrades: IUpgrade[]): void {
    const { cardWidth, cardGap } = this.config;
    const totalWidth = upgrades.length * cardWidth + (upgrades.length - 1) * cardGap;
    const startX = -totalWidth / 2;

    upgrades.forEach((upgrade, index) => {
      const x = startX + index * (cardWidth + cardGap) + cardWidth / 2;
      const card = this.createCard(upgrade, index, x, 0);
      this.cards.push(card);
    });
  }

  private createCard(upgrade: IUpgrade, index: number, x: number, y: number): UpgradeCard {
    const { cardWidth, cardHeight } = this.config;
    const rarityColor = RarityColors[upgrade.rarity || 'common'];

    const cardContainer = this.scene.add.container(x, y);
    this.cardLayer.add(cardContainer);

    // Glow layer (behind card)
    const glowGraphics = this.scene.add.graphics();
    this.drawCardGlow(glowGraphics, cardWidth, cardHeight, rarityColor);
    cardContainer.add(glowGraphics);

    // Main background
    const background = this.scene.add.graphics();
    this.drawCardBackground(background, cardWidth, cardHeight, rarityColor, false);
    cardContainer.add(background);

    // Card content
    this.addCardContent(cardContainer, upgrade, index, cardWidth, cardHeight, rarityColor);

    // Setup interaction
    this.setupCardInteraction(cardContainer, index, cardWidth, cardHeight);

    return {
      container: cardContainer,
      background,
      glowGraphics,
      upgrade,
      index,
      originalY: y,
      isHovered: false,
    };
  }

  private drawCardGlow(graphics: Phaser.GameObjects.Graphics, width: number, height: number, color: number): void {
    const outline = neonPanelPoints(-width / 2, -height / 2, width, height, CARD_CUT);
    for (const [lineWidth, alpha] of [[26, 0.05], [17, 0.09], [10, 0.18], [5, 0.35]]) {
      graphics.lineStyle(lineWidth, color, alpha).strokePoints(outline, true, true);
    }
  }

  private drawCardBackground(
    graphics: Phaser.GameObjects.Graphics,
    width: number,
    height: number,
    color: number,
    highlighted: boolean
  ): void {
    const [x, y] = [-width / 2, -height / 2];
    const outline = neonPanelPoints(x, y, width, height, CARD_CUT);
    graphics.clear();
    graphics.fillStyle(PANEL_COLOR, 0.96).fillPoints(outline, true);
    graphics.fillStyle(color, highlighted ? 0.14 : 0.06).fillPoints(outline, true);
    graphics.lineStyle(highlighted ? 3 : 2, color, 1).strokePoints(outline, true, true);

    // Short bright strokes along the cut corners
    graphics.lineStyle(2, 0xffffff, highlighted ? 0.9 : 0.5);
    graphics.lineBetween(x + CARD_CUT, y, x, y + CARD_CUT);
    graphics.lineBetween(x + width, y + height - CARD_CUT, x + width - CARD_CUT, y + height);
  }

  private addCardContent(
    container: Phaser.GameObjects.Container,
    upgrade: IUpgrade,
    index: number,
    width: number,
    height: number,
    color: number
  ): void {
    const addText = (x: number, y: number, text: string, size: number, css: string, bold = false): Phaser.GameObjects.Text => {
      const label = this.scene.add.text(x, y, text, {
        fontFamily: UIFonts.MONO,
        fontSize: `${size}px`,
        fontStyle: bold ? 'bold' : 'normal',
        color: css,
        align: 'center',
        wordWrap: { width: width - 36 },
        lineSpacing: 5,
      });
      container.add(label);
      return label;
    };

    addText(width / 2 - 16, -height / 2 + 14, (upgrade.badge ?? upgrade.rarity ?? 'common').toUpperCase(), 12, toCss(color), true).setOrigin(1, 0);

    const iconFrame = this.scene.add.graphics();
    drawNeonHexagon(iconFrame, 0, ICON_Y, 56, color);
    container.add(iconFrame);
    container.add(this.scene.add.image(0, ICON_Y, upgrade.icon).setDisplaySize(84, 84));

    addText(0, -4, upgrade.name, 20, TEXT_COLOR, true).setOrigin(0.5);
    container.add(this.createLevelIndicator(upgrade.level, upgrade.maxLevel, color).setPosition(0, 26));
    addText(0, 48, upgrade.description, 15, MUTED_TEXT_COLOR).setOrigin(0.5, 0);
    if (upgrade.hint) addText(0, height / 2 - 48, upgrade.hint, 13, HINT_COLOR).setOrigin(0.5, 1);
    if (!isMobile()) addText(0, height / 2 - 26, `${index + 1}`, 20, toCss(color), true).setOrigin(0.5);
  }

  /** One segment per level: owned ones are filled, the one on offer is outlined brightly. */
  private createLevelIndicator(level: number, maxLevel: number, color: number): Phaser.GameObjects.Graphics {
    const [width, height, gap] = [30, 7, 7];
    const start = -(maxLevel * width + (maxLevel - 1) * gap) / 2;
    const graphics = this.scene.add.graphics();
    for (let i = 0; i < maxLevel; i++) {
      const outline = neonPanelPoints(start + i * (width + gap), -height / 2, width, height, 3);
      if (i < level) {
        graphics.lineStyle(6, color, 0.25).strokePoints(outline, true, true);
        graphics.fillStyle(color, 1).fillPoints(outline, true);
      }
      graphics.lineStyle(1.5, i === level ? 0xffffff : color, i <= level ? 1 : 0.4).strokePoints(outline, true, true);
    }
    return graphics;
  }

  // ============================================
  // Private: Interaction
  // ============================================

  private setupCardInteraction(
    container: Phaser.GameObjects.Container,
    index: number,
    width: number,
    height: number
  ): void {
    const hitArea = new Phaser.Geom.Rectangle(-width / 2, -height / 2, width, height);
    container.setInteractive(hitArea, Phaser.Geom.Rectangle.Contains);

    container.on('pointerover', () => {
      if (this._interactive) {
        this.onCardHover(index);
      }
    });

    container.on('pointerout', () => {
      if (this._interactive) {
        this.onCardOut(index);
      }
    });

    container.on('pointerdown', () => {
      if (this._interactive) {
        this.onCardSelect(index);
      }
    });
  }

  private setupKeyboardControls(): void {
    this.keyboardHandler = (event: KeyboardEvent) => {
      if (!this._visible || !this._interactive) return;

      const key = event.key;
      if (key === '1' || key === '2' || key === '3') {
        const index = parseInt(key) - 1;
        if (index < this.cards.length) {
          this.onCardSelect(index);
        }
      }
    };

    window.addEventListener('keydown', this.keyboardHandler);
  }

  private onCardHover(index: number): void {
    const card = this.cards[index];
    if (!card || card.isHovered) return;

    card.isHovered = true;
    this.hoveredIndex = index;

    const rarityColor = RarityColors[card.upgrade.rarity || 'common'];

    // Redraw with highlight
    this.drawCardBackground(card.background, this.config.cardWidth, this.config.cardHeight, rarityColor, true);
    card.glowGraphics.setAlpha(1);

    // Scale up animation
    this.scene.tweens.add({
      targets: card.container,
      scale: 1.08,
      y: card.originalY - 10,
      duration: 150,
      ease: 'Back.easeOut',
    });

    this.scene.game.canvas.style.cursor = 'pointer';
  }

  private onCardOut(index: number): void {
    const card = this.cards[index];
    if (!card || !card.isHovered) return;

    card.isHovered = false;
    if (this.hoveredIndex === index) {
      this.hoveredIndex = -1;
    }

    const rarityColor = RarityColors[card.upgrade.rarity || 'common'];

    // Redraw without highlight
    this.drawCardBackground(card.background, this.config.cardWidth, this.config.cardHeight, rarityColor, false);

    // Scale down animation
    this.scene.tweens.add({
      targets: card.container,
      scale: 1,
      y: card.originalY,
      duration: 150,
      ease: 'Quad.easeOut',
    });

    this.scene.game.canvas.style.cursor = 'default';
  }

  private onCardSelect(index: number): void {
    const card = this.cards[index];
    if (!card) return;

    this._interactive = false;
    this.stopGlowAnimation();

    const rarityColor = RarityColors[card.upgrade.rarity || 'common'];

    // Pulse animation on selected card
    card.pulseTween = this.scene.tweens.add({
      targets: card.container,
      scale: { from: 1.08, to: 1.15 },
      duration: 100,
      yoyo: true,
      repeat: 2,
      ease: 'Sine.easeInOut',
    });

    // Flash effect
    const flash = this.scene.add.graphics();
    flash.fillStyle(rarityColor, 0.6);
    const { cardWidth, cardHeight } = this.config;
    flash.fillPoints(neonPanelPoints(-cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight, CARD_CUT), true);
    card.container.add(flash);

    this.scene.tweens.add({
      targets: flash,
      alpha: 0,
      duration: 300,
      onComplete: () => {
        flash.destroy();

        // Call callback and hide
        if (this.onSelectCallback) {
          const callback = this.onSelectCallback;
          this.onSelectCallback = undefined;

          this.playExitAnimation(() => {
            this.visible = false;
            this.clearCards();
            this.resumeGame();
            callback(card.upgrade);
          });
        }
      },
    });

    // Dim other cards
    this.cards.forEach((otherCard, i) => {
      if (i !== index) {
        this.scene.tweens.add({
          targets: otherCard.container,
          alpha: 0.3,
          scale: 0.95,
          duration: 200,
        });
      }
    });
  }

  // ============================================
  // Private: Animations
  // ============================================

  private playEnterAnimation(): void {
    const { animationDuration } = this.config;

    // Overlay fade in
    this.overlay.setAlpha(0);
    this.scene.tweens.add({
      targets: this.overlay,
      alpha: 1,
      duration: animationDuration,
    });

    // Title animation
    this.title.setAlpha(0);
    const titleY = this.config.screenHeight < 560 ? 25 : TITLE_Y;
    this.title.setY(titleY - 30);
    this.scene.tweens.add({
      targets: this.title,
      alpha: 1,
      y: titleY,
      duration: animationDuration,
      ease: 'Back.easeOut',
    });

    // Subtitle fade in
    this.subtitle.setAlpha(0);
    this.scene.tweens.add({
      targets: this.subtitle,
      alpha: 1,
      duration: animationDuration,
      delay: 100,
    });

    // Cards animation (staggered from bottom)
    this.cards.forEach((card, index) => {
      const delay = 150 + index * 100;

      card.container.setAlpha(0);
      card.container.setY(card.originalY + 80);
      card.container.setScale(0.8);

      this.scene.tweens.add({
        targets: card.container,
        alpha: 1,
        y: card.originalY,
        scale: 1,
        duration: animationDuration + 100,
        delay,
        ease: 'Back.easeOut',
      });
    });
  }

  private playExitAnimation(onComplete: () => void): void {
    const { animationDuration } = this.config;

    // Cards exit animation
    this.cards.forEach((card, index) => {
      this.scene.tweens.add({
        targets: card.container,
        alpha: 0,
        y: card.container.y - 50,
        scale: 0.9,
        duration: animationDuration - 50,
        delay: index * 50,
      });
    });

    // Title and subtitle fade out
    this.scene.tweens.add({
      targets: [this.title, this.subtitle],
      alpha: 0,
      duration: animationDuration - 100,
      delay: 100,
    });

    // Overlay fade out
    this.scene.tweens.add({
      targets: this.overlay,
      alpha: 0,
      duration: animationDuration,
      delay: 150,
      onComplete: () => {
        onComplete();
      },
    });
  }

  private startGlowAnimation(): void {
    let glowPhase = 0;

    this.glowAnimationTimer = this.scene.time.addEvent({
      delay: 50,
      callback: () => {
        glowPhase += 0.1;
        const alpha = 0.7 + Math.sin(glowPhase) * 0.25;
        for (const card of this.cards) {
          if (!card.isHovered) card.glowGraphics.setAlpha(alpha);
        }
      },
      loop: true,
    });
  }

  private stopGlowAnimation(): void {
    if (this.glowAnimationTimer) {
      this.glowAnimationTimer.destroy();
      this.glowAnimationTimer = undefined;
    }
  }

  // ============================================
  // Private: Game State
  // ============================================

  private pauseGame(): void {
    // Pause physics and game logic
    if (this.scene.physics && this.scene.physics.world) {
      this.scene.physics.world.pause();
    }

    // Emit event for external pause handling
    this.scene.events.emit('upgradeSelectionOpened');
  }

  private resumeGame(): void {
    // Resume physics and game logic
    if (this.scene.physics && this.scene.physics.world) {
      this.scene.physics.world.resume();
    }

    // Emit event for external resume handling
    this.scene.events.emit('upgradeSelectionClosed');
  }

  // ============================================
  // Private: Cleanup
  // ============================================

  private clearCards(): void {
    this.cards.forEach(card => {
      if (card.pulseTween) {
        card.pulseTween.stop();
      }
      card.container.destroy();
    });
    this.cards = [];
    this.hoveredIndex = -1;
    // Give the cursor back to the scene, which hides it during play
    this.scene.game.canvas.style.cursor = this.scene.input.manager.defaultCursor;
  }
}

export default UpgradeSelectionUI;
