# Cosmic Survivors

A neon space survival game for the browser, built with Phaser 4. Fly, aim, choose upgrades and see how long you last. Free and single player, on a computer or a phone.

Play it at https://cosmic-survivors.vercel.app

![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue.svg)
![Phaser 4](https://img.shields.io/badge/Phaser-4.3-purple.svg)

---

## Features

- **6 weapons** - a laser you aim yourself, plus Lightning Chain, Orbital Blades, Missile Swarm, Freeze Ray and Black Hole that fire on their own
- **5 weapon evolutions** - a weapon at level 3 together with the matching upgrade turns into its final form (the cards show which upgrade it needs)
- **21 upgrades** - pick one of three cards on every level
- **10 enemy types** - Swarm, Exploder, Charger, Drone, Shooter, Teleporter, Healer, Shielder, Splitter, Tank
- **2 bosses** - Mothership and Destroyer, one every 7 waves, with announced attacks and an enraged phase
- **4 abilities** - dash, ultimate, bomb and shield
- **6 power-ups** - each works for 10 seconds
- **Combos and kill streaks** - XP multiplier and rewards for chained kills
- **5 hazards from wave 10** - meteors, electric zones, poison clouds, ice and lava
- **3 difficulty levels** - Easy, Normal and Nightmare, which opens after 15 minutes on Normal
- **Practice mode and a bot** - see the URL parameters below
- **Phone controls** - joystick, ability buttons and automatic aiming

The repository also holds older code that the game does not use yet, among others multiplayer (Nakama), talents, achievements, elite enemies and treasure chests.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Engine | [Phaser 4](https://phaser.io/) |
| ECS | [bitECS](https://github.com/NateTheGreatt/bitECS) |
| Language | TypeScript (strict mode) |
| Build | Vite 8 |
| Deploy | Vercel |

## Quick Start

Requires Node.js 22.13+, 24 or 26+.

```bash
# Install dependencies
npm install

# Start dev server (port 3000)
npm run dev

# Type check
npm run typecheck

# Production build (game + website)
npm run build:deploy
```

## URL Parameters

The game supports URL parameters for quick configuration:

```
# Standard mode (default)
http://localhost:3000/

# Practice mode - invincible, no enemies, auto-level every 5s
http://localhost:3000/?mode=practice

# Difficulty selection
http://localhost:3000/?difficulty=easy
http://localhost:3000/?difficulty=normal
http://localhost:3000/?difficulty=nightmare

# Bot - the computer plays, optionally 1-10x faster
http://localhost:3000/?bot=1
http://localhost:3000/?bot=1&speed=4
```

## Project Structure

```
src/
├── core/           # GameLoop, EventBus, InputManager, AssetLoader
├── ecs/            # bitECS World, components, systems, queries
├── rendering/      # Phaser renderer, sprites, camera, animations
├── effects/        # Particles, screen effects, damage numbers, trails
├── physics/        # Collision, movement, spatial hash
├── ai/             # Enemy behaviors, pathfinding, spawning
├── weapons/        # Weapon definitions and evolution
├── combat/         # Damage, projectiles, weapon system
├── networking/     # Nakama client, state sync, prediction
├── procedural/     # Waves, loot, difficulty, upgrades, XP
├── ui/             # HUD, upgrade screen, pause, game over
├── audio/          # SFX, music, spatial audio
├── meta/           # Talents, achievements, save system
├── systems/        # Combo, kill streaks, hazards, power-ups, etc.
├── scenes/         # GameScene (main gameplay)
└── shared/         # Interfaces, types, constants, utils
website/            # Website; ships, icons and numbers are filled in from the game code by scripts/build-website.mjs
```

## Controls

| Key | Action |
|-----|--------|
| WASD / Arrow Keys | Move |
| Mouse | Aim |
| Space | Dash |
| Q | Ultimate |
| E | Bomb |
| R | Shield |
| 1 / 2 / 3 | Select upgrade |
| ESC | Pause |

## License

[MIT](LICENSE)

## Built With AI

This project was built using a multi-agent AI architecture with 11 specialized agents, each responsible for a different game subsystem.
