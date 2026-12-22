/**
 * Upgrade System for Cosmic Survivors
 * Manages player progression, leveling, and upgrades
 */

import { EVOLUTIONS, EVOLUTION_IDS, MOMENTUM_KILLS_TO_MAX, WEAPON_IDS, describeUpgrade, evolutionOf, isEvolutionId, isWeaponId, maxUpgradeLevel, upgradeValue, type EvolutionId, type UpgradeId } from './upgradeValues';

// ============================================================================
// Types & Interfaces
// ============================================================================

/**
 * Interface for upgrade definition
 */
export interface IUpgrade {
    /** Unique identifier for the upgrade */
    id: UpgradeId;
    /** Display name */
    name: string;
    /** Description shown to player */
    description: string;
    /** Maximum level this upgrade can reach */
    maxLevel: number;
    /** Current level of the upgrade (0 = not acquired) */
    currentLevel: number;
    /** Category for grouping upgrades */
    category: UpgradeCategory;
    /** Rarity affects drop chance */
    rarity: UpgradeRarity;
}

/**
 * Upgrade categories for organization
 */
export enum UpgradeCategory {
    DEFENSE = 'defense',
    OFFENSE = 'offense',
    UTILITY = 'utility',
    SPECIAL = 'special',
    WEAPON = 'weapon'
}

/**
 * Upgrade rarity levels
 */
export enum UpgradeRarity {
    COMMON = 'common',
    UNCOMMON = 'uncommon',
    RARE = 'rare',
    EPIC = 'epic',
    LEGENDARY = 'legendary'
}

/**
 * Rarity weights for random selection (increased chances for rare upgrades)
 */
const RARITY_WEIGHTS: Record<UpgradeRarity, number> = {
    [UpgradeRarity.COMMON]: 40,
    [UpgradeRarity.UNCOMMON]: 30,
    [UpgradeRarity.RARE]: 20,
    [UpgradeRarity.EPIC]: 8,
    [UpgradeRarity.LEGENDARY]: 2
};

/** How much more often a card appears when it brings an evolution closer */
const STARTED_EVOLUTION_WEIGHT = 2.5;

/**
 * Level up event data
 */
export interface ILevelUpEvent {
    newLevel: number;
    previousLevel: number;
    availableUpgrades: IUpgrade[];
}

/**
 * Upgrade selected event data
 */
export interface IUpgradeSelectedEvent {
    upgrade: IUpgrade;
    newLevel: number;
}

/**
 * Event listener callback types
 */
export type LevelUpListener = (event: ILevelUpEvent) => void;
export type UpgradeSelectedListener = (event: IUpgradeSelectedEvent) => void;

// ============================================================================
// Upgrade System Class
// ============================================================================

/**
 * Singleton class managing the upgrade system
 */
export class UpgradeSystem {
    private static instance: UpgradeSystem | null = null;

    // Player progression
    private _level: number = 1;
    private _currentXp: number = 0;
    private _totalXp: number = 0;

    // Tuned with the bot: a choice every 20-30 s at first, about once a minute later
    private readonly baseXpRequired: number = 120;
    private readonly xpGrowth: number = 45;
    private readonly xpExponent: number = 2.5;

    // Upgrades
    private upgrades: Map<string, IUpgrade> = new Map();
    private acquiredUpgradeIds: Set<string> = new Set();

    // Event listeners
    private levelUpListeners: LevelUpListener[] = [];
    private upgradeSelectedListeners: UpgradeSelectedListener[] = [];

    // ========================================================================
    // Singleton Pattern
    // ========================================================================

    private constructor() {
        this.initializeUpgrades();
    }

    /**
     * Get the singleton instance
     */
    public static getInstance(): UpgradeSystem {
        if (!UpgradeSystem.instance) {
            UpgradeSystem.instance = new UpgradeSystem();
        }
        return UpgradeSystem.instance;
    }

    /**
     * Reset the singleton (useful for testing or new game)
     */
    public static resetInstance(): void {
        UpgradeSystem.instance = null;
    }

    // ========================================================================
    // Initialization
    // ========================================================================

    /**
     * Initialize all predefined upgrades
     */
    private initializeUpgrades(): void {
        const definitions: Pick<IUpgrade, 'id' | 'name' | 'category' | 'rarity'>[] = [
            { id: 'hp_boost', name: 'Vital Force', category: UpgradeCategory.DEFENSE, rarity: UpgradeRarity.COMMON },
            { id: 'hp_regen', name: 'Regeneration', category: UpgradeCategory.DEFENSE, rarity: UpgradeRarity.UNCOMMON },
            { id: 'shield', name: 'Energy Shield', category: UpgradeCategory.DEFENSE, rarity: UpgradeRarity.RARE },
            { id: 'damage_boost', name: 'Power Strike', category: UpgradeCategory.OFFENSE, rarity: UpgradeRarity.COMMON },
            { id: 'fire_rate', name: 'Rapid Fire', category: UpgradeCategory.OFFENSE, rarity: UpgradeRarity.COMMON },
            { id: 'extra_projectile', name: 'Multishot', category: UpgradeCategory.OFFENSE, rarity: UpgradeRarity.RARE },
            { id: 'piercing', name: 'Piercing Rounds', category: UpgradeCategory.OFFENSE, rarity: UpgradeRarity.EPIC },
            { id: 'critical_hit', name: 'Critical Strike', category: UpgradeCategory.OFFENSE, rarity: UpgradeRarity.UNCOMMON },
            { id: 'move_speed', name: 'Swift Feet', category: UpgradeCategory.UTILITY, rarity: UpgradeRarity.COMMON },
            { id: 'xp_magnet', name: 'XP Magnet', category: UpgradeCategory.UTILITY, rarity: UpgradeRarity.COMMON },
            { id: 'vampirism', name: 'Vampirism', category: UpgradeCategory.SPECIAL, rarity: UpgradeRarity.EPIC },
            { id: 'explosion', name: 'Explosive Rounds', category: UpgradeCategory.SPECIAL, rarity: UpgradeRarity.LEGENDARY },
            { id: 'time_slow', name: 'Time Dilation', category: UpgradeCategory.SPECIAL, rarity: UpgradeRarity.LEGENDARY },
            { id: 'double_xp', name: 'Wisdom', category: UpgradeCategory.UTILITY, rarity: UpgradeRarity.UNCOMMON },
            { id: 'thorns', name: 'Thorns', category: UpgradeCategory.DEFENSE, rarity: UpgradeRarity.UNCOMMON },
            { id: 'lucky', name: 'Lucky', category: UpgradeCategory.UTILITY, rarity: UpgradeRarity.UNCOMMON },
            { id: 'berserker', name: 'Berserker', category: UpgradeCategory.OFFENSE, rarity: UpgradeRarity.RARE },
            { id: 'guardian_angel', name: 'Guardian Angel', category: UpgradeCategory.DEFENSE, rarity: UpgradeRarity.EPIC },
            { id: 'momentum', name: 'Momentum', category: UpgradeCategory.UTILITY, rarity: UpgradeRarity.UNCOMMON },
            { id: 'glass_cannon', name: 'Glass Cannon', category: UpgradeCategory.SPECIAL, rarity: UpgradeRarity.EPIC },
            { id: 'area_master', name: 'Area Master', category: UpgradeCategory.OFFENSE, rarity: UpgradeRarity.UNCOMMON },
            { id: 'lightning_chain', name: 'Lightning Chain', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.RARE },
            { id: 'orbital_blades', name: 'Orbital Blades', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.RARE },
            { id: 'missile_swarm', name: 'Missile Swarm', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.RARE },
            { id: 'freeze_ray', name: 'Freeze Ray', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.RARE },
            { id: 'black_hole', name: 'Black Hole', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.RARE },
            { id: 'thunderstorm', name: 'Thunderstorm', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.LEGENDARY },
            { id: 'blade_storm', name: 'Blade Storm', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.LEGENDARY },
            { id: 'warhead_swarm', name: 'Warhead Swarm', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.LEGENDARY },
            { id: 'frost_cross', name: 'Frost Cross', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.LEGENDARY },
            { id: 'supernova', name: 'Supernova', category: UpgradeCategory.WEAPON, rarity: UpgradeRarity.LEGENDARY },
        ];

        // Register all upgrades
        for (const definition of definitions) {
            this.upgrades.set(definition.id, {
                ...definition,
                description: describeUpgrade(definition.id, 0),
                maxLevel: maxUpgradeLevel(definition.id),
                currentLevel: 0
            });
        }
    }

    // ========================================================================
    // Level & XP Management
    // ========================================================================

    /**
     * Get current player level
     */
    public get level(): number {
        return this._level;
    }

    /**
     * Get current XP towards next level
     */
    public get currentXp(): number {
        return this._currentXp;
    }

    /**
     * Get total XP earned
     */
    public get totalXp(): number {
        return this._totalXp;
    }

    /**
     * Calculate XP required for a specific level
     */
    public getXpRequiredForLevel(level: number): number {
        if (level <= 1) return 0;

        return Math.floor(this.baseXpRequired + this.xpGrowth * Math.pow(level - 2, this.xpExponent));
    }

    /**
     * Get XP required for next level
     */
    public get xpToNextLevel(): number {
        return this.getXpRequiredForLevel(this._level + 1);
    }

    /**
     * Get progress towards next level (0-1)
     */
    public get levelProgress(): number {
        const required = this.xpToNextLevel;
        return required > 0 ? this._currentXp / required : 0;
    }

    /**
     * Add XP and handle level ups
     * @returns true if leveled up
     */
    public addXp(amount: number): boolean {
        if (amount <= 0) return false;

        amount = Math.floor(amount * (1 + upgradeValue('double_xp', this.getUpgradeLevel('double_xp'))));

        this._currentXp += amount;
        this._totalXp += amount;

        let didLevelUp = false;

        // Check for level ups (could be multiple)
        while (this._currentXp >= this.xpToNextLevel) {
            this._currentXp -= this.xpToNextLevel;
            this._level++;
            didLevelUp = true;

            // Emit level up event
            this.emitLevelUp();
        }

        return didLevelUp;
    }

    /**
     * Emit level up event to all listeners
     */
    private emitLevelUp(): void {
        // 4 upgrades to choose from (was 3)
        const availableUpgrades = this.getRandomUpgrades(4);
        const event: ILevelUpEvent = {
            newLevel: this._level,
            previousLevel: this._level - 1,
            availableUpgrades
        };

        for (const listener of this.levelUpListeners) {
            listener(event);
        }
    }

    // ========================================================================
    // Upgrade Management
    // ========================================================================

    /**
     * Get an upgrade by ID
     */
    public getUpgrade(id: string): IUpgrade | undefined {
        return this.upgrades.get(id);
    }

    /**
     * Get all upgrades
     */
    public getAllUpgrades(): IUpgrade[] {
        return Array.from(this.upgrades.values());
    }

    /**
     * Get all acquired upgrades (level > 0)
     */
    public getAcquiredUpgrades(): IUpgrade[] {
        return this.getAllUpgrades().filter(u => u.currentLevel > 0);
    }

    /**
     * Get upgrades that can still be leveled up
     */
    public getAvailableUpgrades(): IUpgrade[] {
        return this.getAllUpgrades().filter(u => u.currentLevel < u.maxLevel && (!isEvolutionId(u.id) || this.canEvolve(u.id)));
    }

    /**
     * True when the weapon is at its highest level and the matching upgrade is owned
     */
    public canEvolve(id: EvolutionId): boolean {
        const { weapon, needs } = EVOLUTIONS[id];
        return !this.hasUpgrade(id) && this.hasUpgrade(needs) && this.getUpgradeLevel(weapon) >= maxUpgradeLevel(weapon);
    }

    /**
     * Text on a card that tells which upgrades belong together, if any
     */
    public getEvolutionHint(id: UpgradeId): string {
        if (isEvolutionId(id)) return '';
        if (isWeaponId(id)) {
            const { needs } = EVOLUTIONS[evolutionOf(id)];
            return `Level ${maxUpgradeLevel(id)} evolves with\n${this.getUpgrade(needs)!.name}`;
        }
        const weapon = this.partnerWeapon(id);
        return weapon && !this.hasUpgrade(id) ? `Evolves ${this.getUpgrade(weapon)!.name}` : '';
    }

    /** The owned, not yet evolved weapon that needs this upgrade. */
    private partnerWeapon(id: UpgradeId): UpgradeId | null {
        const evolution = EVOLUTION_IDS.find(e => EVOLUTIONS[e].needs === id);
        if (!evolution || this.hasUpgrade(evolution)) return null;
        const { weapon } = EVOLUTIONS[evolution];
        return this.hasUpgrade(weapon) ? weapon : null;
    }

    /** Cards that lead to an evolution the player has started come up more often. */
    private cardWeight(upgrade: IUpgrade): number {
        const isStarted = isWeaponId(upgrade.id)
            ? upgrade.currentLevel > 0
            : upgrade.currentLevel === 0 && this.partnerWeapon(upgrade.id) !== null;
        return RARITY_WEIGHTS[upgrade.rarity] * (isStarted ? STARTED_EVOLUTION_WEIGHT : 1);
    }

    /**
     * Get random upgrades for selection
     * Weighted by rarity; a possible evolution is always offered. Until the player has a second weapon only weapons are offered
     */
    public getRandomUpgrades(count: number): IUpgrade[] {
        const hasWeapon = WEAPON_IDS.some(id => this.hasUpgrade(id));
        const available = this.getAvailableUpgrades().filter(u => hasWeapon || isWeaponId(u.id));

        if (available.length === 0) {
            return [];
        }

        if (available.length <= count) {
            return [...available];
        }

        // With more evolutions than cards, leave out random ones, so that each can come up
        const evolutions = available.filter(u => isEvolutionId(u.id));
        while (evolutions.length > count) evolutions.splice(Math.floor(Math.random() * evolutions.length), 1);
        const weightedUpgrades = available.filter(u => !isEvolutionId(u.id)).map(upgrade => ({
            upgrade,
            weight: this.cardWeight(upgrade)
        }));

        const totalWeight = weightedUpgrades.reduce((sum, wu) => sum + wu.weight, 0);

        // Select upgrades using weighted random
        const selected: IUpgrade[] = [...evolutions];
        const usedIndices = new Set<number>();

        while (selected.length < count && usedIndices.size < weightedUpgrades.length) {
            let random = Math.random() * totalWeight;

            for (let i = 0; i < weightedUpgrades.length; i++) {
                if (usedIndices.has(i)) continue;

                random -= weightedUpgrades[i].weight;

                if (random <= 0) {
                    selected.push(weightedUpgrades[i].upgrade);
                    usedIndices.add(i);
                    break;
                }
            }

            // Fallback: pick first available if random selection fails
            if (selected.length < evolutions.length + usedIndices.size) {
                for (let i = 0; i < weightedUpgrades.length; i++) {
                    if (!usedIndices.has(i)) {
                        selected.push(weightedUpgrades[i].upgrade);
                        usedIndices.add(i);
                        break;
                    }
                }
            }
        }

        return selected;
    }

    /**
     * Apply an upgrade (increase its level)
     * @returns true if successful
     */
    public selectUpgrade(upgradeId: string): boolean {
        const upgrade = this.upgrades.get(upgradeId);

        if (!upgrade) {
            console.warn(`Upgrade not found: ${upgradeId}`);
            return false;
        }

        if (upgrade.currentLevel >= upgrade.maxLevel) {
            console.warn(`Upgrade already at max level: ${upgradeId}`);
            return false;
        }

        upgrade.currentLevel++;
        this.acquiredUpgradeIds.add(upgradeId);

        // Emit upgrade selected event
        const event: IUpgradeSelectedEvent = {
            upgrade,
            newLevel: upgrade.currentLevel
        };

        for (const listener of this.upgradeSelectedListeners) {
            listener(event);
        }

        return true;
    }

    /**
     * Check if an upgrade has been acquired
     */
    public hasUpgrade(upgradeId: string): boolean {
        const upgrade = this.upgrades.get(upgradeId);
        return upgrade ? upgrade.currentLevel > 0 : false;
    }

    /**
     * Get upgrade level (0 if not acquired)
     */
    public getUpgradeLevel(upgradeId: string): number {
        const upgrade = this.upgrades.get(upgradeId);
        return upgrade ? upgrade.currentLevel : 0;
    }

    // ========================================================================
    // Event Listeners
    // ========================================================================

    /**
     * Register a level up listener
     */
    public onLevelUp(listener: LevelUpListener): void {
        this.levelUpListeners.push(listener);
    }

    /**
     * Remove a level up listener
     */
    public offLevelUp(listener: LevelUpListener): void {
        const index = this.levelUpListeners.indexOf(listener);
        if (index !== -1) {
            this.levelUpListeners.splice(index, 1);
        }
    }

    /**
     * Register an upgrade selected listener
     */
    public onUpgradeSelected(listener: UpgradeSelectedListener): void {
        this.upgradeSelectedListeners.push(listener);
    }

    /**
     * Remove an upgrade selected listener
     */
    public offUpgradeSelected(listener: UpgradeSelectedListener): void {
        const index = this.upgradeSelectedListeners.indexOf(listener);
        if (index !== -1) {
            this.upgradeSelectedListeners.splice(index, 1);
        }
    }

    // ========================================================================
    // Persistence & Reset
    // ========================================================================

    /**
     * Reset all progress (for new game)
     */
    public reset(): void {
        this._level = 1;
        this._currentXp = 0;
        this._totalXp = 0;
        this.acquiredUpgradeIds.clear();

        // Reset all upgrade levels
        for (const upgrade of this.upgrades.values()) {
            upgrade.currentLevel = 0;
        }

        // Reset Guardian Angel used state
        this.guardianAngelUsed = false;
    }

    /**
     * Export state for saving
     */
    public exportState(): object {
        const upgradeStates: Record<string, number> = {};

        for (const [id, upgrade] of this.upgrades) {
            if (upgrade.currentLevel > 0) {
                upgradeStates[id] = upgrade.currentLevel;
            }
        }

        return {
            level: this._level,
            currentXp: this._currentXp,
            totalXp: this._totalXp,
            upgrades: upgradeStates
        };
    }

    /**
     * Import state from save
     */
    public importState(state: {
        level?: number;
        currentXp?: number;
        totalXp?: number;
        upgrades?: Record<string, number>;
    }): void {
        this.reset();

        if (state.level !== undefined) this._level = state.level;
        if (state.currentXp !== undefined) this._currentXp = state.currentXp;
        if (state.totalXp !== undefined) this._totalXp = state.totalXp;

        if (state.upgrades) {
            for (const [id, level] of Object.entries(state.upgrades)) {
                const upgrade = this.upgrades.get(id);
                if (upgrade) {
                    upgrade.currentLevel = Math.min(level, upgrade.maxLevel);
                    if (upgrade.currentLevel > 0) {
                        this.acquiredUpgradeIds.add(id);
                    }
                }
            }
        }
    }

    // ========================================================================
    // Utility Methods
    // ========================================================================

    /**
     * Get upgrades by category
     */
    public getUpgradesByCategory(category: UpgradeCategory): IUpgrade[] {
        return this.getAllUpgrades().filter(u => u.category === category);
    }

    /**
     * Get upgrades by rarity
     */
    public getUpgradesByRarity(rarity: UpgradeRarity): IUpgrade[] {
        return this.getAllUpgrades().filter(u => u.rarity === rarity);
    }

    // ========================================================================
    // New Passive Upgrade Helper Methods
    // ========================================================================

    /**
     * Get berserker damage multiplier based on missing HP
     * @param currentHp Current HP
     * @param maxHp Maximum HP
     * @returns Damage multiplier (1.0 = no bonus)
     */
    public getBerserkerMultiplier(currentHp: number, maxHp: number): number {
        const missingHp = 1 - currentHp / maxHp;
        return 1 + missingHp * upgradeValue('berserker', this.getUpgradeLevel('berserker'));
    }

    /**
     * Check if Guardian Angel can revive
     * @returns true if revive is available
     */
    public canGuardianAngelRevive(): boolean {
        const guardianUpgrade = this.getUpgrade('guardian_angel');
        if (!guardianUpgrade || guardianUpgrade.currentLevel === 0) {
            return false;
        }
        // Check if already used (stored in upgrade state tracking)
        return !this.guardianAngelUsed;
    }

    /**
     * Get Guardian Angel revive HP percent
     * @returns The percentage of max HP to revive with (0-1)
     */
    public getGuardianAngelRevivePercent(): number {
        return upgradeValue('guardian_angel', this.getUpgradeLevel('guardian_angel'));
    }

    /**
     * Get Guardian Angel invulnerability duration after revive
     * @returns Duration in seconds
     */
    public getGuardianAngelInvulnerabilityDuration(): number {
        const guardianUpgrade = this.getUpgrade('guardian_angel');
        if (!guardianUpgrade || guardianUpgrade.currentLevel === 0) {
            return 0;
        }
        // 1 second base + 0.5s per level
        return 1.0 + (0.5 * guardianUpgrade.currentLevel);
    }

    /**
     * Use Guardian Angel revive
     */
    public useGuardianAngel(): void {
        this.guardianAngelUsed = true;
    }

    /** Track if Guardian Angel has been used */
    private guardianAngelUsed = false;

    /**
     * Get momentum speed bonus per kill
     * @returns Speed bonus multiplier per kill
     */
    public getMomentumBonusPerKill(): number {
        return this.getMomentumMaxBonus() / MOMENTUM_KILLS_TO_MAX;
    }

    /**
     * Get maximum momentum speed bonus
     * @returns Maximum speed bonus (0-1)
     */
    public getMomentumMaxBonus(): number {
        return upgradeValue('momentum', this.getUpgradeLevel('momentum'));
    }

    /**
     * Get upgrade description with current level stats
     * @param upgradeId The upgrade ID
     * @returns Description with level-specific values
     */
    public getUpgradeDescriptionWithLevel(upgradeId: string): string {
        const upgrade = this.getUpgrade(upgradeId);
        return upgrade ? describeUpgrade(upgrade.id, upgrade.currentLevel) : '';
    }
}

// ============================================================================
// Default Export & Convenience
// ============================================================================

/**
 * Get the singleton upgrade system instance
 */
export const getUpgradeSystem = (): UpgradeSystem => UpgradeSystem.getInstance();

export default UpgradeSystem;
