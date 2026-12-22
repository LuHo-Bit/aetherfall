# 📖 MASTER GAME DESIGN DOCUMENT
## PROJECT: AETHERFALL (Working Title)
**Version:** 0.9 (Foundation Complete)  
**Engine:** Godot 4 (GDScript)  
**Development Method:** 5-Team AI Agent Pipeline  
**Document Status:** Modular / Expandable  

---

## 📋 HOW TO USE THIS GDD

This document is designed to be fed into LLMs (Cursor, Copilot, API agents) as context. It is **modular by design**.‪

### Module Status Legend
| Symbol | Meaning |
|--------|---------|
| 🔒 **LOCKED** | Design finalized. Ready for implementation. |
| 🔓 **OPEN** | Concept approved, needs detail work. |
| 🆕 **EXPANSION** | Placeholder for future content. |

### Feeding Instructions for Your Agent Teams
1. Give each Taskmaster the **full GDD** for global context.︄
2. Assign them their specific **Team Module** (Section 2.3).
3. Point them at the relevant **LOCKED** sections to generate code.⁮
4. Use Section 11 (Expansion Slots) to add new content without breaking existing systems.⁬

---

# 1. 🔒 CORE VISION & PILLARS

## 1.︄1 Elevator Pitch
A 2D action-adventure sandbox that combines:
- **Terraria's** creative freedom,︃ mining, building, and accessory-driven progression
- **Calamity's** epic multi-phase boss fights,⁤ bullet-hell intensity, and tragic cosmic lore
- **Path of Exile's** deep build-crafting and currency-based item manipulation
- **Metin2's** iconic +0 to +9 upgrade system with visual "Awakened" payoff

## 1.︂2 Design Pillars
| Pillar | Implementation |
|--------|----------------|
| **Sandbox Freedom** | Dig anywhere, build anywhere, terraform the world |
| **Fair Difficulty** | Every deadly attack is telegraphed. Death is a lesson, not a gotcha |
| **Build Depth** | Weapon Mastery Trees + Affix Rolling + Accessory Combining |
| **Visual Progression** | +9 weapons glow, trails, particles. Power is *visible* |
| **Living World** | Biomes mutate when bosses die. The world remembers your actions |
| **Respect Player Time** | QoL unlocks through progression (inventory, storage, auto-sort) |

## 1.3 Tone & Aesthetic
- **Genre:** 2D Sandbox / Metroidvania / Bullet-Hell RPG
- **Theme:** Cosmic horror, ancient technology, tragic high-fantasy
- **Visual Target:** "Next-Gen 2D" — high-resolution sprites, normal maps, dynamic lighting, modern shaders
- **Audio:** Dynamic multi-layered OST.︈ Boss tracks shift phases (vocals/percussion enter at HP thresholds)

---

# 2. 🔒 TECHNICAL ARCHITECTURE

## 2.︈1 Engine Choice: Godot 4
**Rationale:** Fast iteration loop (GDScript is interpreted,︆ no compile wait),︊ lightweight editor, purpose-built 2D engine,⁭ excellent shader support.‌

| Action | Godot 4 |
|--------|---------|
| Open project | 3-5 seconds |
| Edit script → test | Instant |
| Run current scene | F6 (instant) |
| Hot reload | Reliable |

## 2.‌2 Core Systems Architecture
```
Autoloads (Singletons):
├── GameManager      → Global state, world flags
├── EventBus         → Cross-team communication (Signals)
├── SaveManager      → JSON serialization
├── AudioManager     → Dynamic music crossfading
└── DataManager      → Resource/JSON loading

Scene Structure:
├── World/
│   ├── ChunkManager       → Loads/unloads 64x64 tile chunks
│   ├── TileMapLayer       → Terrain, collision, lighting
│   └── BiomeStateMachine  → Dynamic biome transitions
├── Entities/
│   ├── Player             → CharacterBody2D + FSM
│   ├── Enemies            → AI state machines
│   └── Bosses             → Multi-phase FSM + attack patterns
├── UI/
│   ├── InventoryUI        → Grid + Pin/Lock
│   ├── BuffTrayUI         → Smart grouping/dropdowns
│   ├── MasteryTreeUI      → 6 weapon trees
│   └── VoidVaultUI        → Tabbed stash
└── Systems/
    ├── CraftingSystem     → Metin2 + PoE pipeline
    ├── MasterySystem      → XP + Transference
    ├── ToolController     → Mining/building
    └── BuffManager        → Unlimited buffs
```

## 2.⁯3 The 5 AI Agent Teams

### 🛡️ Team 1: Core Engine & World Generation
**Taskmaster Role:** Ensure chunk loading is seamless,︃ no memory leaks,⁯ collision is accurate.︍

**Owns:**
- Chunk-based procedural generation (`FastNoiseLite`)
- TileMapLayer physics & collision
- Liquid flow (cellular automata)
- Falling sand/gravel physics
- Biome State Machine implementation
- Block hardness / tool power gating

**Contract:** Provides `IWorld` interface (tile queries, chunk access).

---

### ⚔️ Team 2: Combat, Entities & AI
**Taskmaster Role:** Ensure hitboxes are accurate,‍ movement feels responsive,⁠ boss FSMs transition cleanly.‬

**Owns:**
- Player Controller (`CharacterBody2D` + FSM)
- Movement accessories logic (dash, grapple, flight)
- Enemy AI & pathfinding
- Boss multi-phase state machines
- Object-pooled projectile system (bullet hell)
- Hitstop, i-frames, knockback, hit flash
- "Panic Swap" (instant weapon/tool swap)

**Contract:** Consumes `ItemStats` from Team 3.‌ Applies damage via `IDamageable`.︋

---

### 📊 Team 3: Data, Economy & Progression
**Taskmaster Role:** Ensure data schemas are clean,⁯ math doesn't produce infinite loops,‭ save system works.‌

**Owns:**
- Item data schemas (Base Stats, Upgrade Level, Affixes)
- Metin2 +0→+9 upgrade probability curves
- PoE-style currency orb logic
- Weapon Mastery XP curves & trees
- Soul Transference tax/cost logic
- Accessory crafting trees
- Tool progression data
- Inventory/storage logic + Pin/Lock system
- NPC shop inventories (world-state driven)

**Contract:** Outputs `ItemStats` object for Team 2.﻿ Provides data to Team 4 for UI display.︃

---

### ✨ Team 4: Visuals, UI & Shaders
**Taskmaster Role:** Ensure shaders compile,‍ UI is responsive,⁣ 60+ FPS with heavy particle loads.‎

**Owns:**
- +9 Awakened weapon shaders (emissive, trails)
- Dynamic 2D lighting & shadows
- Particle systems (mining, combat, boss phases)
- All UI (Inventory, Buff Trays, Mastery Trees, Void Vault, Shops)
- Boss telegraph visuals (red lines, laser sights)
- Screen shake, chromatic aberration, distortion
- Parallax backgrounds

**Contract:** Listens to events from Team 2 (`OnEnemyHit`) and Team 3 (`OnItemUpgraded`).⁬

---

### 🔧 Team 5: Integration, QA & Audio
**Taskmaster Role:** Ultimate gatekeeper. Run integration tests across all teams.⁤

**Owns:**
- Save/Load system (player, inventory, world state, NPC state)
- Global Event Bus
- Dynamic audio (phase-based music crossfading)
- Unit tests & integration tests
- Performance profiling
- Build pipeline

**Contract:** Validates cross-system interactions (e.g., +9 weapon + player + generated cave + VFX + save/load).

---

# 3. 🔒 CORE GAMEPLAY & PLAYER CONTROLLER

## 3.⁠1 Movement Philosophy
Movement is the most important mechanic.︉ If movement feels clunky,⁮ bullet-hell dodging feels unfair.︊

### Base Movement
- **Snappy acceleration** — no floaty physics (except Zenith biome)
- **Coyote Time:** 0.︍1s grace period after walking off a ledge
- **Jump Buffering:** Jump input registers if pressed slightly before landing

### Player State Machine
```
States: Idle → Run → Jump → Airborne → Dash → Swim → Dead
```

## 3.⁪2 Mobility via Accessories (NOT Armor Sets)
Mobility is entirely accessory-driven,‬ exactly like Terraria.︇

| Tier | Accessory | Effect |
|------|-----------|--------|
| 1 | Sprinting/Hermes Boots | Run speed boost + Dash (0.15s i-frames) |
| 2 | Grappling Hook | Physics-based swinging (joint/spring) |
| 3 | Double Jump Balloon / Air-Dash Charm | Extra jumps + air dashes |
| 4 | Wings / Jetpack (Post-Shattering) | Sustained flight (drains Stamina/Aether) |

**Accessory Slots:** Start with 3,︄ expand to 6 via "Emblems" or "Charms."

**Combining:** Two accessories combine at Elara (Void-Weaver) into hybrids:
- Rocket Boots + Double Jump Balloon = **Hover-Drive**

## 3.3 Mining & Building
- **Grid System:** 2D tile grid.‍ Tools have specific hitboxes (e.g., 2x2)
- **Tool Power vs Block Hardness:** `if ToolPower >= BlockHardness: break_block()`
- **Tool Speed:** Animation speed determines breaks-per-second
- **Snap-to-Grid:** Blocks, walls, furniture
- **Physics:** Sand/gravel fall if unsupported.⁪ Liquids flow via cellular automata
- **Feedback:** Particle burst + sound + magnetic item pickup on block break

## 3.4 Combat "Juice"
| Effect | Implementation |
|--------|----------------|
| **Hitstop** | 0.05–0.1s freeze on heavy melee hits |
| **Screen Shake** | Scales with damage dealt/taken |
| **Small Player Hurtbox** | Smaller than sprite → skillful near-miss dodges |
| **Enemy Hit Flash** | White flash + knockback on hit |
| **Dash i-frames** | 0.15s invincibility. Projectiles shatter with "ding" SFX |
| **Boss Hitboxes** | Multiple zones (head = 2x damage, arms = block projectiles) |

## 3.︄5 The Core Loop
```
Explore & Mine → Return & Upgrade → Prepare (Buffs/Arena) 
    → Boss Fight → Rewards & World Mutation → Repeat
```

---

# 4. 🔒 ITEMIZATION & CRAFTING PIPELINE

## 4.⁡1 The Three-Phase Item Lifecycle

### Phase 1: Forging (Terraria-style)
**Input:** Raw materials (Ore, Wood, Monster Drops, Souls)  
**Output:** Base Item at **+0**

- Fixed, unchangeable **Base Properties** determined by material tier
- Example: "Astral Greatsword" → Base Damage: 50, Attack Speed: 1.2s
- Standard sprite, no glow

### Phase 2: Refinement (Metin2-style)
**Input:** Refinement Stones + Gold  
**Output:** +1 to +9

| Level | Success Rate | Stat Bonus | Failure Result |
|-------|--------------|------------|----------------|
| +1 to +5 | 100% | +5% per level | N/A |
| +6 | 60% | +10% | Downgrade to +5 |
| +7 | 45% | +10% | Downgrade to +5 |
| +8 | 30% | +10% | Downgrade to +5 |
| +9 | 20% | +25% (Awakened) | Downgrade to +5 |

**At +9 (Awakened State):**
- Sprite switches to Awakened variant
- Emissive shader (glows in dark)
- Constant particle aura
- Specialized Trail Renderer on swing
- Massive stat boost

### Phase 3: Attunement (PoE-style)
**Input:** Currency Orbs  
**Output:** Rerolled/added/removed **Affixes** (Extra Stats)

**Item Structure:**
- **Base Stats:** Fixed (damage, speed) — cannot be changed
- **Affix Slots:** Dynamic (Prefix = offensive, Suffix = utility)
- **Constraint:** Affix tier cannot exceed Item Level

**Currency Orbs:**
| Orb | Effect |
|-----|--------|
| Orb of Transmutation | Reroll all affixes randomly |
| Orb of Augmentation | Add affix if slot empty |
| Orb of Scouring | Remove all affixes |
| Exalted Prism | Add specific high-tier "God Stat" |
| Corrupted Orb (Hardmode) | Guaranteed God Stat, 20% chance to destroy item |

## 4.︇2 Stat Calculation
```gdscript
FinalDamage = BaseDamage 
    * (1 + UpgradeMultiplier[UpgradeLevel]) 
    * (1 + AffixBonus) 
    * (1 + MasteryTreeBonus)
```

## 4.⁫3 Data Schema
```json
{
  "ItemData": {
    "ItemID": "Astral_Greatsword",
    "Name": "Astral Greatsword",
    "Type": "Weapon",
    "SubType": "Sword",
    "BaseDamage": 50,
    "BaseSpeed": 1.2,
    "MaxUpgradeLevel": 9
  },
  "ItemInstance": {
    "InstanceID": "Sword_9942",
    "BaseItemID": "Astral_Greatsword",
    "UpgradeLevel": 9,
    "IsAwakened": true,
    "Affixes": {
      "Prefix": "of_the_Void",
      "Suffix": "Explosive"
    },
    "IsFavorite": true
  }
}
```

---

# 5. 🔒 WEAPON MASTERY & PROGRESSION

## 5.︇1 Core Concept
**Decoupled from the +0→+9 upgrade system.﻿** Two parallel progression tracks:
1. **Item Loop:** Grind materials → make a *specific weapon* stronger
2. **Mastery Loop:** Grind XP → make your *understanding of a weapon class* stronger

## 5.‌2 The 6 Weapon Classes
| Class | Fantasy | Playstyle |
|-------|---------|-----------|
| **Melee** | Sword/Spear/Axe | High risk/reward, parry, stance switching |
| **Ranged** | Bow/Gun | Bullet-hell dodging, ammo types |
| **Magic** | Staff/Tome | Mana management, elemental reactions |
| **Summoner** | Whip/Minion Pod | Minion AI, sacrifice minions for burst |
| **Rogue** | Dagger/Throwing | Stealth, Stealth Strike multipliers |
| **Tinkerer** | Wrench/Turret | Traps, turrets, mechs, resource management |

## 5.‭3 Active Mastery XP
- **Kill with Sword → +Sword Mastery XP**
- **Kill with Bow → +Ranged Mastery XP**
- Only the currently equipped weapon class receives XP
- Bosses grant massive "Epiphany" XP bursts
- Exponential XP curve: Levels 1-10 fast,︊ 40-50 require serious farming

## 5.​4 The 6 Passive Trees
- Each class has its own dense passive web
- Start at center (basic stats), expand outward
- Outer rings = build-defining nodes
- Edge = **Keystone Passives** (build-altering tradeoffs)
- **NOT gated by weapon upgrade level**

## 5.⁡5 Soul Transference (XP Conversion)
Convert Mastery XP from one weapon tree to another at The Nameless Medium.⁡

**Rules:**
- **XP Tax:** 20-30% loss during transfer
- **Currency Cost:** Requires "Orb of Re-alignment" / "Prism of Souls"
- **Material Cost:** Gold + Astral Dust
- **Cap:** Cannot transfer more XP than source tree possesses

**Purpose:** Massive economic sink.⁬ Lets players try new builds without losing their grind.﻿

## 5.﻿6 Data Schema
```json
{
  "WeaponClass": "Melee",
  "CurrentMasteryXP": 45000,
  "MasteryLevel": 32,
  "XP_Curve_Formula": "BaseXP * (1.15 ^ CurrentLevel)",
  "AllocatedNodes": ["node_001", "node_042", "node_107"],
  "TransferenceRules": {
    "TaxPercentage": 0.25,
    "RequiredCurrency": "Orb_of_Realignment",
    "CurrencyCostPer1000XP": 2,
    "RequiredMaterial": "Astral_Dust",
    "MaterialCostPer1000XP": 5
  }
}
```

---

# 6. 🔒 TOOLS & GATHERING

## 6.︈1 Core Philosophy
**Tools master the world.⁬ Weapons master the fight.︋**

Tools can hit enemies but deal **negligible damage**.‪ Getting caught mining in a dangerous biome should induce panic.⁫

## 6.2 The "Panic Swap"
Instant hotkey (`Q` or `Shift+1`) to swap from Tool → Weapon.‎ Must be frame-perfect responsive.‍

## 6.‍3 Tools Use the Same Itemization Pipeline
**+0 to +9 applies to tools**,︌ but stats gained are **utility only**:
- Mining Power (what blocks it can break)
- Mining Speed (animation speed)
- **NOT combat damage**

**+9 Awakened Tool VFX:**
- Leaves elemental trails when swung
- Mines larger areas (2x2 instead of 1x1)
- Instantly melts ice/snow (fire tools)
- Still deals ~3 damage to enemies

## 6.︌4 Tool Affixes (Gathering Only)
| Affix | Effect |
|-------|--------|
| of the Prospector | +15% chance to mine double ore |
| Earth-Shatter | 20% chance to break 3 adjacent blocks |
| Vein-Seeker | Rare ores pulse through walls within 20 blocks |
| of the Lumberjack | 10% chance to fell entire tree instantly |
| of the Unburdened | No movement penalty while swinging |

## 6.︄5 Tool Tier Progression
| Tier | Materials | Capabilities |
|------|-----------|--------------|
| 1 | Wood, Copper, Iron | Dirt, basic stone, surface ores |
| 2 | Gold, Mycelium, Frost-Iron | Hard stone, gems, underground hazards |
| 3 | Hellstone / Ignis Ore | Core blocks, World Engine arena |
| 4 | Void-Iron, Star-Metal | Hardmode ores, corrupted blocks |
| 5 | Cosmic/Astral | Instant mining, terraforming |

**Endgame Tools:**
- **Astral Drill:** Laser drill, mines in straight line,︅ uses stamina
- **World-Shaper's Hammer:** Terraform terrain, flatten mountains, paint biomes
- **Omni-Tool:** Swaps between Pick/Axe/Hammer modes automatically

## 6.⁪6 Data Schema
```json
{
  "ItemID": "Hellstone_Pickaxe",
  "Type": "Tool",
  "SubType": "Pickaxe",
  "BaseToolPower": 50,
  "BaseMiningSpeed": 0.4,
  "UpgradeLevel": 9,
  "AwakenedVFX": "FireTrail_Sparks",
  "Affixes": ["Earth-Shatter", "of_the_Prospector"],
  "CombatRules": {
    "CanHitEnemies": true,
    "DamageMultiplier": 0.05,
    "Knockback": 0.0,
    "HitstopFrames": 0.0
  }
}
```

---

# 7. 🔒 WORLD GENERATION & DYNAMIC STATES

## 7.︋1 The Grid System: Horizontal × Vertical

### Horizontal Columns (Surface Biomes)
| Biome | Visual Hook | Hazard | Key Resources |
|-------|-------------|--------|---------------|
| **Verdant Expanse** (Forest) | Glowing blue Astral veins in trees | None (safe start) | Wood, Iron, Herbs |
| **Scorched Sands** (Desert) | Crushed glass & obsidian | Glass Storms (projectile damage) | Glass, Fire Ore |
| **Frostbound Peaks** (Snow) | Frozen ancient machinery | Slippery ice, Blizzards | Ice, Frost Ore, Ancient Gears |
| **Fungal Mire** (Jungle) | Building-sized mushrooms | Toxic Spores (poison) | Spores, Jungle Ore |
| **Astral Scar** (Corruption) | Glitching reality, floating rocks | Gravity Wells | Astral Ore, Corruption Shards |

### Vertical Rows (Depth Strata)
| Stratum | Description |
|---------|-------------|
| **Zenith** (Sky) | Floating islands, low gravity, cosmic anomalies |
| **Surface** | Standard biome surface |
| **Underground** | Biome-flavored caves (Sandstone tunnels, Frozen caves, Root systems) |
| **Caverns** | Massive open spaces, biome blends, underground oceans |
| **Core** | Magma, ancient machinery, demonic architecture |

**Result:** Location = Column × Row.⁬ "Scorched Sands + Caverns" = The Glass Caverns.︍

## 7.︍2 Dynamic Biome State Machine
Biomes mutate when specific bosses die.⁬

| Trigger | Event | Effect |
|---------|-------|--------|
| Defeat Overgrown Warden | **The Bloom** | Forest overgrows. New plant enemies. Living Wood spawns |
| Defeat Desert King | **The Glassification** | Sand → Glass. Enemies reflect projectiles. Prismatic Shards spawn |
| Defeat Frost Titan | **The Thaw** | Ice melts → Sunken Sea. Swimming mechanics. Abyssal Ore spawns |
| Defeat Astral Warden | **The Infection** | Astral Scar spreads to other biomes. Cosmic horrors appear |

## 7.⁬3 THE SHATTERING (Hardmode)

### Era 1: The Slumber (Pre-Shattering)
- Classic survival sandbox
- Basic enemies, stable biomes
- Weapons cap at +5 (soft cap via material availability)
- Mastery trees limited to inner nodes (soft cap via XP availability)
- **Goal:** Reach the Core,​ defeat **The World Engine**

### The Trigger Boss: The World Engine
- Massive mechanical horror buried in Core magma
- Screen-filling horizontal chase bullet-hell
- **Lore:** It was the Warden keeping cosmic horrors sealed

### The Transition Event
- Sky cracks like glass
- Permanent parallax shift to violent cosmic nebula
- Massive bass drop + distorted main theme
- System message: *"The seal is broken. The Cosmos bleeds into Aetherfall."*

### Era 2: The Resonance (Post-Shattering)
| Change | Effect |
|--------|--------|
| **Dual Infections** | Astral Bleed (Evil) + Prismatic Bloom (Hallow) erupt and spread |
| **Nightmare Variants** | All pre-Shattering bosses return with 3 new phases |
| **New Ores** | Void-Iron, Star-Metal inject into existing caves |
| **Harder Spawns** | Surface unsafe at all times. Eclipses spawn mid-bosses |
| **Cosmic Affixes** | New overpowered orbs drop. Risk corrupting items |
| **Keystone Tier** | Outer Mastery tree edges unlock |

## 7.⁠4 World State Schema
```json
{
  "WorldState": {
    "isShattered": false,
    "BossesDefeated": ["Overgrown_Warden"],
    "BiomeStates": {
      "Verdant_Expanse": "State_1_Bloom",
      "Scorched_Sands": "State_0_Slumber",
      "Frostbound_Peaks": "State_0_Slumber"
    }
  },
  "ShatteringTrigger": {
    "BossID": "World_Engine",
    "Actions": [
      "SetState('isShattered', true)",
      "InjectHardmodeOres(['VoidIron', 'StarMetal'])",
      "GenerateInfectionBiomes('AstralBleed', 'PrismaticBloom')",
      "EnableNightmareSpawns(true)",
      "UnlockKeystoneTier(3)",
      "CrossfadeToTrack('cosmic_horror_ambient')"
    ]
  }
}
```

---

# 8. 🔒 NPCs, TOWN & LORE

## 8.⁯1 The Sanctuary System
- **Room Tiers:** Comfort Score based on materials,‪ lighting, furniture
- **Workstations:** NPCs need specific stations to unlock full services
  - Smith needs Astral Anvil + Furnace → unlocks +9 upgrades
  - Weaver needs Loom → unlocks advanced orb trading
- **Defense:** During invasions, enemies pathfind toward Sanctuary.︋ Build traps/walls

## 8.︉2 Core NPC Roster

### Kaelen, the Ashen Smith
- **Lore:** Former Core engineer,⁪ lost arm to Refinement Stone explosion
- **Service:** +0→+9 Upgrading
- **Quote:** *"You want +9? Bring me Core-Ash and pray to whatever gods are left."*

### Elara, the Void-Weaver
- **Lore:** Scholar who stared into the Astral Scar.⁢ Black eyes, weaves cosmic threads
- **Service:** Currency Orbs, Affix rerolling, Accessory combining
- **Progression:** Unlocks higher-tier orbs as bosses die

### The Nameless Medium
- **Lore:** Floating cloaked figure,⁢ echoes thoughts, bound to leylines
- **Service:** Soul Transference (Mastery XP conversion)
- **Visuals:** Screen distortion during use,⁯ tarot-card UI

### Silas, the Archivist
- **Lore:** Old cartographer mapping a changing world
- **Service:** Biome Maps, Boss Relics (summons), Lore Fragments, Bestiary

### Post-Shattering Arrivals (🆕 EXPANSION)
3 new NPCs arrive via drop pods/portals:
- The Tinkerer (Mech construction)
- The Astral Tailor (Wings/cosmic armor)
- The Survivor (Endgame quests)

## 8.︉3 The Lore of Aetherfall
**Premise:** Aetherfall is a **Planetary Crucible** — an ancient forge built by a dead civilization to create weapons capable of killing Cosmic Gods.︆

- **The Zenith:** Shattered remnants of the civilization's fleet
- **The Core:** The World Engine was the **Warden**,‪ keeping horrors sealed
- **The Shattering:** Killing the Engine breaks the seal.⁪ You think you're winning.⁡ You're not.

## 8.︎4 Dynamic NPC Reactions
When `isShattered = true`:
- Kaelen's anvil cracks.‎ Requires Void-Iron. Dialogue becomes desperate
- Elara's corruption advances.⁠ Sells Corrupted Orbs (high risk/reward)
- New NPCs arrive with endgame services

## 8.⁬5 NPC Data Schema
```json
{
  "NPC_ID": "Kaelen_Smith",
  "RequiredFurniture": ["Table", "Torch", "Astral_Anvil"],
  "ShopInventory": {
    "Pre_Shattering": [
      {"ItemID": "Iron_Ore", "Cost": 50},
      {"ItemID": "Refinement_Stone_T1", "Cost": 500}
    ],
    "Post_Shattering": [
      {"ItemID": "Void_Iron", "Cost": 2000},
      {"ItemID": "Refinement_Stone_T3", "Cost": 5000},
      {"ItemID": "Orb_of_Protection", "Cost": 10000}
    ]
  },
  "DialogueTriggers": {
    "OnFirstMeet": "You look like you swing a mean pickaxe.",
    "OnWorldEngineDeath": "The anvil is shaking... the seal is broken."
  }
}
```

---

# 9. 🔒 SUSTAINMENT, INVENTORY & QoL

## 9.⁬1 Buff System (Unlimited)
- **No cap on active buffs**
- All buffs display as icons
- **Smart Grouping:** When icons exceed screen space,︆ auto-collapse into category dropdowns
  - Combat Buffs ▼
  - Movement Buffs ▼
  - Regen Buffs ▼
- Hover dropdown → expands tray with individual timers

### Alchemy & Cooking
| Type | Duration | Source |
|------|----------|--------|
| **Food** | Long-term baseline buffs | Cooking Pot + crops/drops |
| **Potions** | Short-term combat buffs | Alchemy Table + biome flora |
| **Flasks** | Weapon-applied effects | Alchemy Table + rare essences |

**Example Buffs:**
- Aegis Flask: Absorbs 1 hit every 30s
- Tesla Elixir: Melee chains lightning to 3 enemies
- Swiftness Soup: +15% movement speed

## 9.⁯2 Inventory Progression
| Component | Base | Upgraded |
|-----------|------|----------|
| **Hotbar** | 10 slots | Fixed at 10 |
| **Main Inventory** | 20 slots (4×5) | Up to 60 via Spatial Artifacts |

**Spatial Artifacts (Accessory-slot items):**
| Item | Slots Added | Source |
|------|-------------|--------|
| Leather Satchel | +10 | Crafted (leather + thread) |
| Aether-Weave Backpack | +20 | Crafted (Warden's Core + Underground mats) |
| Spatial Pouch | +20 + ore auto-stack | Rare mid-game boss drop |

**Unequip Rule:** Extra slots lock (items remain, no new items can be placed) until re-equipped or emptied.︃

## 9.︃3 Storage Progression
| Stage | Storage Type | Function |
|-------|--------------|----------|
| **Early** | Physical Chests (Wood/Iron/Gold) | Manual organization, must return to base |
| **Mid** | Portable Strongbox | 40-slot shared pool, travels with player |
| **Late** | **Void Vault** (Post-Shattering craft) | PoE-style tabbed UI, auto-sort, auto-deposit |

**Void Vault Tabs:**
- Ores & Blocks
- Crafting Currency (Orbs, Runes, Refinement Stones)
- Potions & Food
- Armory (display racks for +9 weapons)

## 9.⁭4 The Pin & Lock System
**Action:** `Shift + Left Click` or `F` on any item

**Effects:**
1. **Auto-Sort Immunity:** Skipped by "Deposit All"
2. **Sell/Drop Protection:** NPCs won't buy.︈ Drop requires confirmation
3. **Hotbar Bypass:** `Shift + [1-10]` instantly swaps to any Favorited item in main inventory
4. **Death Protection:** Favorited items protected in Tombstone memory

## 9.5 Death & Recovery
- **Drop:** All carried Currency Orbs + portion of Gold at death location
- **Tombstone:** Spawns at death site
- **Recovery:** Respawn at Sanctuary with equipped gear safe.⁠ Run back to retrieve
- **Stakes:** Die again before recovery → first loot pile lost forever

## 9.︅6 Arena Building
| Object | Effect |
|--------|--------|
| **Platforms** | Drop-through (Down + Jump). Essential for vertical dodging |
| **Campfires** | Passive HP regen in radius |
| **Heart Lanterns** | Stronger HP regen (crafted from boss hearts) |
| **Star Statues** | Generate Mana Stars for magic users |
| **Wiring & Traps** | Pressure plates → dart traps, explosives, timers |

## 9.︂7 Data Schemas
```json
{
  "BuffInstance": {
    "BuffID": "Tesla_Elixir",
    "Duration": 180,
    "Category": "Combat",
    "Stacks": 1,
    "VisualAura": "Electric_Sparks_Player"
  },
  "InventoryState": {
    "BaseSlots": 20,
    "ArtifactSlots": 30,
    "UnlockedSlots": 50,
    "Items": [],
    "FavoriteSlots": [0, 5, 12]
  }
}
```

---

# 10. 🔒 BOSS DESIGN & FIRST ENCOUNTER

## 10.⁤1 Boss Design Philosophy
- **Multi-Phase:** 2-4 phases with distinct patterns and music shifts
- **Fair Telegraphing:** Every deadly attack has obvious visual cues (1-1.5s warning)
- **Arena Dependency:** Players must build platforms,​ place buff objects,​ wire traps
- **Titan Bosses:** Some bosses are so large they act as the environment
- **Nightmare Variants:** Post-Shattering rematches with new phases

## 10.⁭2 FIRST BOSS: The Overgrown Warden
**Role:** Skill check. Teaches arena building,⁬ accessory mobility, buff preparation, and telegraph reading.​

### Concept
Ancient Zenith machinery crashed into the Verdant Expanse.︇ Nature reclaimed it.⁢ A rusted spherical core covered in vines,‌ roots, and glowing blue moss.︍ Detached mechanical arms orbit its body.︇

### Summoning
**Item:** Warden's Awakening  
**Recipe:** 10 Ancient Gears + 50 Wood + 1 Fallen Star  
**Source:** Gears in surface caves,︃ Fallen Stars drop at night

### Arena Requirement
2-3 rows of wooden platforms.︈ Fighting on flat ground = cornered and killed.‎

### Phase 1: The Awakening (100% → 65% HP)
| Attack | Pattern | Telegraph | Dodge |
|--------|---------|-----------|-------|
| **Spore Volley** | 3 slow green orbs, straight line | Core pulses | Sidestep/jump |
| **Root Slam** | Arm extends down, slams ground | Red line on ground (1.0s) | Move away |

**Movement:** Hovers slowly above player,⁯ fixed distance.

### Phase 2: The Overgrowth (65% → 30% HP)
**On Enter:** Vines snap VFX.‌ Music adds heavy drums.⁭ Speed +20%.

| Attack | Pattern | Dodge |
|--------|---------|-------|
| **Radial Burst** | 8-way spread of slow blue projectiles | Stand between bullets OR grapple above |
| **Summon Drones** | 2 Root Drones chase player | Kill adds first (target priority) |
| **Horizontal Dash** | Boss dashes across screen | Jump/dash through |

### Phase 3: The Resonance Leak (30% → 0% HP)
**On Enter:** Core cracks, purple cosmic energy leaks.⁣ Chromatic aberration shader.⁫ Music intensifies. Speed +50%.

| Attack | Pattern | Telegraph | Dodge |
|--------|---------|-----------|-------|
| **Sweeping Laser** | Massive beam sweeps arena | Red laser sight tracks player (1.5s), then locks | Dash THROUGH beam (i-frames) OR grapple over |
| **Desperation Orbs** | Cluster of bouncing orbs, explode after 3s | Orbs glow brighter before detonation | Keep moving, don't camp |

### Rewards
| Drop | Purpose |
|------|---------|
| **Warden's Core** | Tier 2 weapons + Aether-Weave Backpack crafting |
| **Overgrown Thrusters** | Accessory: weak double-jump |
| **Basic Refinement Stones ×3** | Introduces Metin2 +0→+3 upgrades |
| **+500 Mastery XP** | To weapon class used for killing blow |

### World State Changes
- **The Bloom:** Forest becomes Overgrown.︂ New plant enemies.‌ Living Wood spawns
- **NPC Unlocks:** Kaelen (Smith) + Elara (Void-Weaver) move in

## 10.⁭3 Boss Data Schema
```json
{
  "BossID": "Overgrown_Warden",
  "MaxHP": 2500,
  "Phases": [
    {
      "PhaseID": 1,
      "HP_Threshold": 0.65,
      "SpeedMultiplier": 1.0,
      "Attacks": ["Spore_Volley", "Root_Slam"],
      "MusicTrack": "warden_phase1.ogg"
    },
    {
      "PhaseID": 2,
      "HP_Threshold": 0.30,
      "SpeedMultiplier": 1.2,
      "Attacks": ["Radial_Burst", "Summon_Drones", "Horizontal_Dash"],
      "OnEnterEvent": "Snap_Vines_VFX"
    },
    {
      "PhaseID": 3,
      "HP_Threshold": 0.0,
      "SpeedMultiplier": 1.5,
      "Attacks": ["Sweeping_Laser", "Desperation_Orbs"],
      "OnEnterEvent": "Chromatic_Aberration_Shader",
      "MusicTrack": "warden_phase3_intense.ogg"
    }
  ],
  "TelegraphRules": {
    "Root_Slam_WarningTime": 1.0,
    "Laser_LockTime": 1.5,
    "WarningColor": "#FF0000"
  }
}
```

---

# 11. 🆕 EXPANSION SLOTS (Future Work)

These modules are intentionally left open.︉ They can be designed later without breaking existing systems.⁬

## 11.⁬1 🔓 Boss Roster (High Priority)
**Status:** Philosophy locked, only first boss designed.︎

**Needs:**
- [ ] Pre-Shattering bosses (Desert King, Frost Titan, Jungle Queen, Astral Warden)
- [ ] The World Engine (transition boss) — detailed mechanics
- [ ] Post-Shattering Cosmic Horrors (4-phase monsters)
- [ ] Nightmare Variants (post-Shattering rematches)
- [ ] Optional/Superbosses (Calamity-style hidden encounters)

**Integration Points:** Each boss needs:
- Summon recipe
- Phase thresholds & attack patterns
- Telegraph timings
- Loot table (Refinement Stones, Mastery XP, Accessories)
- World State mutation trigger

---

## 11.︈2 🔓 Weapon Mastery Keystones (High Priority)
**Status:** System locked, node content empty.︌

**Needs:**
- [ ] Full node lists for all 6 weapon trees
- [ ] Keystone Passives (build-altering tradeoffs)
- [ ] Bridge Nodes (cross-class synergies, optional)
- [ ] XP curve balancing spreadsheet

**Example Keystone Concepts:**
| Class | Keystone | Effect |
|-------|----------|--------|
| Melee | Blood Oath | Melee hits heal 2% HP, but you take 20% more damage |
| Ranged | Split Shot | +2 projectiles, but -30% damage per projectile |
| Magic | Mana Siphon | Spells cost HP instead of Mana when Mana is empty |
| Summoner | Sacrificial Pact | Sacrifice all minions for 200% damage burst |
| Rogue | Shadow Dance | Stealth on every dash, but -50% max HP |
| Tinkerer | Overclock | Turrets fire 2x faster, but overheat and explode |

---

## 11.3 🔓 Events & Invasions
**Status:** Concept approved, no content.

**Needs:**
- [ ] Blood Moon equivalent (nocturnal invasion)
- [ ] Eclipse equivalent (daytime horror)
- [ ] Glass Storm (Desert weather event)
- [ ] Astral Incursion (cosmic invasion)
- [ ] Sanctuary defense mechanics
- [ ] Event-exclusive loot

---

## 11.⁠4 🔓 Detailed Biome Content
**Status:** Structure locked, content sparse.

**Needs:**
- [ ] Enemy roster per biome × stratum
- [ ] Chest loot tables per biome
- [ ] Biome-specific crafting materials
- [ ] Mini-bosses (roaming threats)
- [ ] Environmental storytelling set pieces
- [ ] Music tracks per biome × state

---

## 11.5 🔓 Armor & Defense System
**Status:** Not designed.

**Needs:**
- [ ] Armor set bonuses
- [ ] Defense calculation formula
- [ ] Armor tiers aligned with tool/weapon tiers
- [ ] Vanity/cosmetic slots
- [ ] Armor affixes (if applicable)

**Design Constraint:** Mobility stays accessory-driven.︍ Armor provides defense/stats, NOT movement.

---

## 11.6 🔓 Multiplayer / Co-op
**Status:** Not designed. Decision pending.

**Needs:**
- [ ] Single-player only vs.⁮ co-op decision
- [ ] Loot rules (shared vs.﻿ instanced)
- [ ] Boss HP scaling
- [ ] World state synchronization
- [ ] Network architecture (if co-op)

**Recommendation:** Build single-player first.⁬ Add co-op as expansion if architecture supports it.︍

---

## 11.︍7 🔓 Endgame Loop
**Status:** Not designed.

**Needs:**
- [ ] Post-final-boss activities
- [ ] Infinite scaling difficulty (PoE Atlas-like system)
- [ ] Uber boss encounters
- [ ] Prestige/New Game+ mechanics
- [ ] Seasonal/league mechanics (optional)

---

## 11.⁠8 🔓 Additional Systems
- [ ] Fishing
- [ ] Farming/Agriculture
- [ ] Pets & Mounts
- [ ] Mount-specific combat (mechs for Tinkerer)
- [ ] Quest/Bounty system
- [ ] Achievements & Bestiary rewards
- [ ] Mod support / data-driven content API

---

# 12. 📐 IMPLEMENTATION ROADMAP

## Phase 1: Vertical Slice (Prototype)
**Goal:** Playable core loop in Godot 4.⁮

| Team | Deliverable |
|------|-------------|
| Team 1 | Chunk-based world, 1 biome, mining/building |
| Team 2 | Player controller, dash, 1 weapon, 1 enemy |
| Team 3 | Item schema, +0→+3 upgrades, basic inventory |
| Team 4 | Basic lighting, mining particles, inventory UI |
| Team 5 | Save/load, event bus, integration test |

**Success Criteria:** Player can mine,︌ craft a weapon,⁠ upgrade to +3,⁠ kill an enemy,︃ save/load.

---

## Phase 2: First Boss Fight
**Goal:** The Overgrown Warden encounter.︆

| Team | Deliverable |
|------|-------------|
| Team 1 | Arena-friendly terrain, platform physics |
| Team 2 | Boss FSM, 3 phases, projectile patterns, telegraphs |
| Team 3 | Loot table, Mastery XP award, refinement stones |
| Team 4 | Boss VFX, phase transition shaders, telegraph visuals |
| Team 5 | Boss music crossfading, death/tombstone system |

**Success Criteria:** Complete boss fight with all 3 phases,︉ rewards, and world mutation.‍

---

## Phase 3: Progression Depth
**Goal:** Full itemization + mastery systems.⁣

- [ ] +0→+9 full upgrade pipeline with +9 VFX
- [ ] PoE-style affix rolling with currency orbs
- [ ] 6 weapon mastery trees (start with 2 trees)
- [ ] Soul Transference at Nameless Medium
- [ ] Accessory combining at Elara
- [ ] Inventory upgrades (Spatial Artifacts)
- [ ] Void Vault (late-game storage)

---

## Phase 4: World Expansion
**Goal:** Full dynamic world.︅

- [ ] All 5 horizontal biomes
- [ ] All 5 vertical strata
- [ ] Biome State Machine (boss-triggered mutations)
- [ ] The World Engine boss + Shattering event
- [ ] Hardmode ore injection
- [ ] Dual infection spread

---

## Phase 5: Content & Polish
**Goal:** Full game.

- [ ] Complete boss roster
- [ ] All Mastery Keystones
- [ ] Events & invasions
- [ ] Full NPC roster + dialogue
- [ ] Armor system
- [ ] Endgame loop
- [ ] Audio polish, performance optimization

---

# 13. 📎 APPENDIX: AGENT PROMPTING TEMPLATES

## 13.︈1 Taskmaster System Prompt Template
```
You are the Taskmaster for Team [N]: [Team Name] in Project AETHERFALL.

CONTEXT:
- Engine: Godot 4 (GDScript)
- Full GDD: [paste relevant sections]
- Your Team's Scope: [paste Section 2.3 for your team]

RULES:
1. Only implement systems within your team's scope
2. Communicate with other teams via EventBus signals and interfaces
3. Use data-driven design (JSON/Resources) — no hardcoded balance values
4. Write unit tests for all public methods
5. Validate that your code integrates with existing contracts

DELIVERABLES:
- GDScript code with comments
- JSON schema for any new data
- Test cases
- Integration notes for other teams
```

## 13.︉2 Cross-Team Contract Example
```gdscript
# Team 3 outputs this interface. Team 2 consumes it.
class_name ItemStats
extends Resource

@export var final_damage: float
@export var attack_speed: float
@export var crit_chance: float
@export var is_awakened: bool
@export var vfx_id: String

# Team 2 reads this without knowing HOW crafting works
func get_final_damage() -> float:
    return final_damage
```

## 13.‭3 First Sprint Prompt (Team 1 + Team 3)
```
Using the GDD for Project AETHERFALL, generate:

1. Team 1: ChunkManager.gd
   - 64x64 tile chunks
   - FastNoiseLite terrain generation
   - Load/unload based on player position
   - Block hardness data from JSON

2. Team 3: ItemData.gd + ItemInstance.gd
   - Base stats (ScriptableObject equivalent = Godot Resource)
   - UpgradeLevel (0-9), IsAwakened, Affixes
   - IsFavorite flag
   - Stat calculation formula from Section 4.2

Output clean GDScript with comments explaining integration points.
```

---

# ✅ DOCUMENT CONTROL

**Last Updated:** Current session  
**Next Review:** After first boss implementation  
**Expansion Protocol:** Add new modules to Section 11,⁣ then promote to LOCKED status when finalized.⁠

**To add a new system:**
1. Draft it as 🔓 OPEN in Section 11
2. Design it collaboratively
3. Mark it 🔒 LOCKED with full specs + data schemas
4. Assign it to the relevant Agent Team
5. Update the Implementation Roadmap (Section 12)

---

*This GDD is a living document.⁪ Every system is modular.︍ Every expansion slot is ready.⁭ The foundation is complete — now build the world.︅*