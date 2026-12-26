# Aetherfall — Warden of the Verdant Expanse

**Play in your browser:** [https://luho-bit.github.io/aetherfall/](https://luho-bit.github.io/aetherfall/)

A playable vertical-slice prototype of **Aetherfall**, built with **Three.js**, **TypeScript** and **Vite**. The full design in [`GDD.md`](GDD.md) targets Godot 4; this repository turns its vertical-slice and first-boss roadmap into a self-contained browser game with procedural pixel art, effects and audio — no external asset packs.

<p align="center">
  <img src="docs/title.png" width="262" alt="Aetherfall title screen">
  <img src="docs/sanctuary.png" width="262" alt="The sanctuary with Kaelen, the campfire and the HUD">
  <img src="docs/warden.png" width="262" alt="The Overgrown Warden boss fight">
</p>

## What is in the prototype

- **Sanctuary hub** — Kaelen the Ashen Smith (refinement), Elara the Void-Weaver (attunement), the **Crafting Table** (press `E` to forge any weapon or pickaxe tier and spend skill points), the **Cooking Pot** and **Alchemy Table** (press `E` to cook meals and brew elixirs), a campfire (Warmth regeneration; rest for a full heal, the Well Fed buff and a save). The Warden no longer has a fixed arena or altar: forge Warden's Awakening, put it on the hotbar, select it and press LMB anywhere in the world to summon it.
- **Verdant Expanse sandbox** — a compact, deterministic, editable tile world. Mine copper, iron and astral ore, fell whole trees (each one a smooth 3D tree of its own size and shape), mine giant mushrooms in the Fungal Mire, dig out Gear Nodes and Astral Ore, gather Glowherb and Ember Cap, collect Fallen Stars, and fight Mosslings, Thornspitters, Wisps, Bramblebacks, zombies, skeletons and (after the Bloom) Bloomlings.
- **Seeded worlds** — every new journey grows its map from a seed. Type any number or word in the **World seed** box on the title screen, or leave it empty (or press **Random**) for a random seed. The same seed rebuilds the same surface hills, Zenith islands, caves, ores, trees, stars, biome landmarks, sky vaults and biome sides; every seed, including the default `20261222`, uses the seeded generator, so two seeds never share the same layout. The seed also picks which outer biome sits in each of the four slots around the Verdant Expanse. Each save stores its seed, and the title screen and pause menu show it.
- **Five biomes and two oceans, five strata** — the world is 10240 x 204 tiles. The **Verdant Expanse** (2240 columns) sits in the middle of the world, and the player always spawns at its sanctuary in the centre. The four outer biomes fill four slots around it: near left, far left, near right and far right. The seed picks which biome takes each slot, so the **Scorched Sands** (Sand, Sandstone, Obsidian pillars, Fire Ore, the Sunken Court), **Frostbound Peaks** (Snow, slick Ice, Froststone, Frost Ore, frozen gear clusters), **Fungal Mire** (Mycelium, Mirestone, surface ponds, giant mushrooms you can mine for Wood, Planks and Ember Caps, Jungle Ore) and **Astral Scar** (Voidstone, Corruption Shards, floating rocks, Astral Ore) can sit on either side of home and swap places from map to map. Each outer biome is 1700 columns wide. Each biome carries its landmarks, Sky Gate and the Sunken Court (arena and Sun Throne) with it. An **Endless Ocean** (600 columns of water over a sand sea bed) caps each end of the world and never moves. Every land biome spans the **Zenith** (a gate island and several free floating sky islands with Star Metal, plus two treasure vaults in the desert and snow skies; the islands float at rows 4-11, about 50 rows of open air above the ground at row 62), the Surface, the Underground, the **Caverns** (rows 110-155: noise-carved halls, underground lakes, Abyssal Ore, eleven hidden treasure vaults) and the **Core** (rows 156-203: magma chambers, Ignis Ore, fourteen Demon Brick halls with treasure). Creatures wear each biome's colours, hit harder and can drop that biome's material. Ice is slippery; water floats you back to the surface (hold jump to swim up, hold `S` to dive, press jump at the surface to leap out); magma is thick (you sink and move slowly; hold jump to claw up and press jump again for a heavy leap); and the Zenith has low gravity.
- **Sky Gates and weather** — each biome has one Sky Gate on the surface (press `E`) and a matching Descent Rune on its island. The four outer biomes raise surface hazards on a timer: Glass Storm and Toxic Spores (no damage under a solid roof), the Blizzard (sideways wind), and the Astral Gravity Well. Magma in the Core is thick (you move and sink slowly in it; hold jump to claw up and press jump again to leap a little over one tile), burns for 10 damage (5 with the Cinder Band) and cannot be mined.
- **Caves under the valley** — a glowing cave mouth in the western wilds opens into carved caverns: the West Hollow, the Astral Grotto and the Deepstone Vault, linked by tunnels and natural caves. Zig-zag ledges inside the mouth let you climb back out with jumps (or build steps), exiting onto the east lip. They hold cave patches of Glowherb and Ember Cap, extra guaranteed Astral Ore, three treasure chests and the **Deepstone Golem** cave mini-boss. The Deepstone Vault chest holds the **Warden's Seal** and stays shut while the Golem lives. Press `E` at a treasure chest to open it as a 24-slot chest: gold, stones and orbs go to your wallet on the first open, and the items stay inside for you to take out. When a treasure chest is empty, break it with your pickaxe to keep it as a Storage Chest you can place anywhere. Treasure chests, gear nodes and the living Golem show on the minimap and World Map once their area is revealed.
- **Pickaxe tiers** — five tiered pickaxes follow GDD §6.5: **Copper** (Tier 1, Power 2, starter), **Iron** (Tier 2, Power 3), **Astral** (Tier 3, Power 4), **Star Metal** (Tier 4, Power 5) and **Ignis** (Tier 5, Power 6). **Copper Ore** is new and sits near the surface of the Verdant Expanse, with a guaranteed cluster in the hills east of camp. Forge each tier at the Crafting Table: Copper (8 Copper Ore, 4 Wood, 25 gold), Iron (10 Iron Ore, 4 Copper Ore, 50 gold), Astral (10 Astral Ore, 6 Iron Ore, 90 gold), Star Metal (8 Star Metal, 6 Abyssal Ore, 4 Astral Ore, 160 gold) and Ignis (10 Ignis Ore, 6 Star Metal, 4 Abyssal Ore, 260 gold). Each tier digs faster (0.90 s → 0.50 s per soft block, longer for hard blocks) and breaks harder blocks: Copper breaks surface ores, Iron breaks Deepstone, Obsidian and Corestone, Astral breaks Star Metal and Abyssal Ore, Star Metal breaks Ignis Ore, and Ignis breaks Demon Brick. Every pickaxe you forge stays in your inventory in one slot, swaps with `Q`, and keeps its own `+0`→`+9` refinement. Pickaxe refinement adds +6% mining speed per level and never adds break power; at +9 a pickaxe awakens (2×2 digs and double ore). Blocks no longer break in one click: hold LMB on a block and the cracks fill until it breaks, Minecraft/Terraria style.
- **Building and crafting** — place dirt, planks, campfires, rope and storage chests with right-click. The Crafting Table in the sanctuary (press `E` at it) crafts planks, campfires, rope, the Warden's Awakening, storage chests, pack upgrades and eight forge relics. Wooden platforms are one-way; jump up through them or hold `S + Space` to drop.
- **Ropes and vines** — cavern vines hang from cave ceilings and drop Vines when you cut them; a cut also brings down the rest of the strand. One Vine makes one Rope at the Crafting Table. A rope hangs from any block face or from another rope (it cannot float alone), and you ride it Terraria-style: hold `W` or `↑` to climb, `S` to slide down, and press `Space` to hop off. Rope breaks back into a Rope item. Click a rope you already placed again to add the next piece at the bottom of that rope, as long as the space below is free. Cut vine strands grow back on their cave ceilings, one tile at a time every few seconds, so rope farming works long term.
- **Farming** — turn one Glowherb into 2 **Glowherb Seeds**, or one Ember Cap into 2 **Ember Cap Spores**, with the quick-craft buttons in the Crafting Table's Field Supplies. Put the seeds on the hotbar, select them and right-click **Grass, Dirt or Mycelium** (or the empty block above it) to plant. Crops grow from a sprout to full size: Glowherb ripens in 60 seconds and Ember Cap in 75. Walk over a grown crop to harvest 2 of the plant, and the spot clears for replanting. If the soil is mined or a block is placed in the crop's cell, the crop is lost. Planted crops are saved with the world.
- **Forge Relics** — nine relic accessories in Forge → Crafting turn the new ores and the Glassified desert's resources into gear. A forged relic goes into an accessory slot on the right of the inventory (three slots). Click a relic in the pack, then click a slot to wear it, or Shift-click a relic to wear it fast. Only worn relics give their bonus; take one off to swap in another. With The Shattering, Void-Iron and Star-Metal forge the **Shatterheart** relic (8 Void-Iron, 6 Star-Metal, 500 gold: +30% sword damage, +10% crit, +15% mining speed). **Cinder Band** (6 Fire Ore, 4 Iron Ore, 120 gold: Glass Storms and magma deal half damage, +8% sword damage), **Rimeglass Charm** (6 Frost Ore, 4 Ancient Gears, 120 gold: no ice slip, Blizzards shove 70% less), **Sporeward Crown** (6 Jungle Ore, 4 Glowherb, 120 gold: Toxic Spores do no harm, +10 max HP, +1 HP/s regeneration), **Voidpulse Lens** (6 Corruption Shards, 4 Aether Dust, 120 gold: Gravity Wells pull 70% less, +8% crit), **Star-Forged Signet** (5 Star Metal, 1 Fallen Star, 180 gold: +12% sword damage, +10% crit), **Abyssal Lodestone** (6 Abyssal Ore, 4 Astral Ore, 180 gold: +25% mining speed, +1 ore from every ore or shard block), **Emberheart** (6 Ignis Ore, 3 Star Metal, 3 Abyssal Ore, 250 gold: +25% sword damage, +30 max HP, +10% move speed) and **Prismatic Crown** (12 Living Glass, 6 Prismatic Shards, 300 gold: +20% sword damage, +12% crit, +25 max HP, and living glass shards deal half damage to you). Relic bonuses show in the sword and pickaxe stats.
- **Terraria-style inventory, hotbar and storage** — press `I` or `Tab` to open the inventory: 10 real hotbar slots above a pack of 20 slots, upgraded to 30 with the Leather Satchel and 50 with the Aether-Weave Backpack (10 columns, like Terraria). Materials, meals, chests and every pickaxe live in real slots; a stack holds up to 99 items and tools use one slot each. **Left-click** picks up a stack, then click a slot to place, swap or merge it; **right-click** takes half a stack or places one item; **Shift-click** moves a whole stack between an open chest and your inventory. **Sort Pack** merges and sorts the pack while leaving the hotbar untouched. Closing the inventory or chest returns any carried stack safely. Pickups fill partial stacks first, then the pack from the bottom-right, then empty hotbar slots. All 10 HUD hotbar positions are always visible; keys `1`–`9`, `0` and the mouse wheel select them. Place a Storage Chest to keep 24 slots at your base; press `E` to open it (Deposit All, Take All and Sort Chest included). Breaking a chest returns it and its contents. **Treasure chests** found across the map (caves, sky islands, cavern vaults and Core halls) open the same 24-slot chest: gold, stones and orbs go to your wallet on the first open, and their item stacks stay inside for you to take out with a click or Shift-click. When a treasure chest is empty, break it with your pickaxe to collect it as a Storage Chest item. Gold, Refinement Stones and orbs live in your wallet and never take slots. When the inventory is full, pickups stay in the world. The Aether-Weave Backpack needs 6 Astral Ore, 8 Aether Dust and 250 gold, so you can finish it before the Warden.
- **Minimap and World Map** — a player-centred minimap sits at the bottom-right (also on small screens) with three zoom levels and edge pips for nearby objectives; click it, press `N` or use the map button to open the World Map. Drag to pan, use the wheel or +/− to zoom, Center on Me or Fit World, and hover for a biome, stratum, column and row readout. The map uses fog of war: unexplored ground stays black on both the minimap and the World Map until you travel within about twelve tiles of it. Markers and map labels appear only on explored ground, and hovering black ground only says "Unexplored". Explored ground and markers appear as you discover them. Terrain, biome and strata labels and live markers cover the Sanctuary, Sky Gates, the summoned Warden, the Desert King, the Sun Throne, gear nodes, treasure chests (unopened or opened), placed chests, tombstones and your position.
- **Provisions (cooking and alchemy)** — Glowherb and Ember Cap regrow in the wilds and on cave floors, and creatures drop Aether Dust. Cook **Swiftness Soup** (+15% speed, 60 s) and **Hearty Stew** (+30 max HP and +1.5 HP/s, 120 s); brew **Aegis Flask** (absorbs the next hit, recharges every 30 s, lasts 120 s) and **Tesla Elixir** (melee hits chain lightning to 3 nearby foes, 60 s). The two sanctuary stations and the Forge's Provisions tab share the same recipes.
- **More creatures** — Thornspitters spit thorns from range, Wisps float out of reach and fire bolts, and Bramblebacks wind up and charge. Each drops gold, mastery XP, a chance at Aether Dust, and its own orb rates. **Zombies** shamble after you and hop over one-tile steps; **skeletons** keep their distance and lob bones in an arc. Both stalk the caves (Underground, Caverns and Core) at any hour, and at night they climb out onto the surface. Sunlight burns surface undead over a few seconds until they die; cave undead do not burn. The **Deepstone Golem** is a cave mini-boss that stays in its vault, with a quake slam and a three-shard crystal volley, its own HUD health bar, and a one-time reward of gold, Refinement Stones, Aether Dust, mastery XP and guaranteed orbs; it stays defeated once felled.
- **Day and night cycle** — 15 minutes of day and 10 minutes of night (25 minutes in total). The HUD shows the time and DAY or NIGHT beside the region name. At night the open sky and its light dim, the creature cap rises by 120 and respawns come twice as fast; in caves and the Core the darkness does not change. No creature spawns within 72 tiles of the sanctuary camp, so home stays safe at all hours.
- **Combat and mobility** — greatsword attacks with crits, Aether Dash with invulnerability frames, hitstop, screen shake, telegraphed boss attacks, and the double jump from Overgrown Thrusters after the boss.
- **Refinement (`+0` → `+9`)** — follows the GDD §4.1 curve: `+1`–`+5` are safe; `+6`–`+9` succeed at 60 / 45 / 30 / 20% and drop back to `+5` on failure. At `+9` the weapon and any pickaxe awaken with a glow and aura; an awakened pickaxe mines a 2×2 area and doubles ore drops. Pickaxes gain +6% mining speed per level only, never break power. Tool upgrades improve mining, not damage.
- **Attunement** — Orb of Transmutation rerolls all affixes, Orb of Augmentation adds an affix to an empty slot, Orb of Scouring removes all affixes, and the Exalted Prism sets a `+25% Damage` God Stat prefix. After The Shattering the **Corrupted Orb** wakes: it drops from creatures, sells at Elara for 350 gold, grants a guaranteed cosmic God Stat (Void-Born, Starfall, Eclipse, of the Cosmos, of the Abyss, of the Comet, of the Ruin), and has a 20% chance to destroy the weapon.
- **Weapon classes and the Crafting Table** — all 13 GDD weapon types are in the game, grouped into six classes: **Melee** (Sword, Spear, Axe), **Ranged** (Bow, Gun), **Magic** (Staff, Tome), **Summoner** (Whip, Minion Pod), **Rogue** (Dagger, Throwing) and **Tinkerer** (Wrench, Turret). The Crafting Table in the sanctuary forges any of them from materials and gold, and also forges the five pickaxe tiers. Every weapon is a real tool item with its own hand model and icon: you keep every weapon you forge, each one keeps its own `+0`→`+9` refinement and affixes, and selecting its hotbar slot equips it. Melee weapons swing in an arc, shot weapons fire toward the mouse (Magic shots spend mana, shown as a blue bar), the Minion Pod summons a minion that fights beside you for 14s, and the Turret places a sentry that shoots nearby foes for 20s.
- **Weapon skill trees** — each weapon class has its own mastery level (kills with that class equipped grant its XP; +2% class damage per level) and a passive tree of eight nodes with one keystone: **Blood Oath** (Melee: hits heal 2% max HP, take 20% more damage), **Split Shot** (Ranged: +2 projectiles, each deals 30% less), **Mana Siphon** (Magic: low-mana spells cost HP), **Sacrificial Pact** (Summoner: minion explodes for 200% damage on expiry or recast), **Shadow Dance** (Rogue: dash makes the next attack within 3s a guaranteed critical, max HP halved) and **Overclock** (Tinkerer: turrets fire twice as fast, last 40% less, then explode). Each mastery level above 1 grants 1 skill point, spent in the Crafting Table tab.
- **Soul Transference (The Nameless Medium)** — a floating hooded figure waits in the sanctuary between the Cooking Pot and Kaelen's anvil. Press `E` at it to open the Souls tab. Pick a source class and a target class, then give up 1 level, 5 levels or all spare levels from the source. The Nameless Medium keeps 25% of the XP as a toll; the target class gains 75% of it. The source class loses the given levels, its current bar XP stays, and any skill ranks that no longer fit are unlearned with their points refunded. A class never gives away its last level. The cost is 1 Prism of Souls, 4 Aether Dust and 50 gold per 1,000 XP moved (rounded up). Prisms of Souls drop rarely from creatures and are guaranteed from the Deepstone Golem, the Overgrown Warden, the Desert King and the World Engine.
- **Chat and Cheat Menu (Sturfmode)** — press `Enter` while playing to open the chat box. Chat is local to your browser; messages appear only for you. Type `Sturfmode` and press Enter to unlock the Cheat Menu (it then opens, and a gear button in the top-right HUD reopens it; the unlock is remembered in `localStorage`). The menu has six toggles — God Mode (no damage), Flight (Space/W rises, S sinks), Noclip (pass through walls and ground; Space/W rises, S sinks), No Crafting Cost (forging, refining, cooking and home crafts are free), One-Hit Kill (×50 weapon damage) and Refine Never Fails — a Flight Speed setting (6, 11, 20, 35 or 60 tiles/s, for Flight and Noclip), plus Mob Spawn (9 creatures, optional biome look), Item Spawn (any material, tool or relic, ×1 to ×99), Teleport (Sanctuary, Scorched Sands, Frostbound Peaks, Fungal Mire, Astral Scar, the Zenith sky islands, the Caverns and the Core) and quick actions: Heal to Full, +1,000 Gold, +100 Refinement Stones, +10 of Every Orb, +10 Prisms of Souls, Give All Relics, Give All Weapons & Pickaxes, Max All Mastery (Lv 20), Kill All Creatures and Reveal Whole Map. Toggles reset on reload; normal gameplay is unchanged while they are off.
- **The Overgrown Warden** — a three-phase boss fight: Spore Volley and Root Slam → Radial Burst, Root Drones and Horizontal Dash → Sweeping Laser and Desperation Orbs. The Warden appears where you use Warden's Awakening, follows you across any terrain and can be summoned anywhere. Forging the Awakening needs 10 Ancient Gears, 50 Wood, 1 Fallen Star and the Warden's Seal from the Deepstone Vault chest, which opens only when the Deepstone Golem falls; gear nodes and Fallen Stars also stay at least 300 columns from the sanctuary, so the player explores and fells the Golem first. Every heavy attack is telegraphed, the music shifts with each phase, and Phase III adds chromatic distortion. Rewards include the Warden's Core, Overgrown Thrusters, Refinement Stones, gold, orbs and mastery XP.
- **The Bloom** — defeating the Warden changes the forest and adds new Bloomling enemies, which drop Refinement Stones and make the optional `+9` refinement chase practical.
- **The Desert King** — a second three-phase boss in the Sunken Court of Scorched Sands (a flat arena with one-way platforms and the Sun Throne). Wake him at the throne (press `E`) once the Bloom has begun and all four outer-biome relics are forged. Attacks: glass-shard fan volleys, triple quake columns, sweeping charges, falling glass rain and (Phase III) radial sunburst rings. The arena seals, and striking the sun disc on his chest deals 2× damage. Rewards: 1,000 gold, 4 Refinement Stones, three orbs and +800 mastery XP.
- **The Glassification** — defeating the Desert King turns Scorched Sands to living glass: Sand becomes Living Glass, Prismatic Shard spires and sandstone veins rise through the dunes, the sky shifts to a pale glass palette, and desert-variant creatures become glass-touched, reflecting a glass shard at you when hit by the sword. Living Glass and Prismatic Shards are new resources (Prismatic Shards also benefit from ore bonuses) that forge the **Prismatic Crown** relic at the Forge, and the World Thread tracker ends at VI / VI with the Glassification.
- **The World Engine** — a summonable three-phase boss for the endgame, called anywhere with the **Engine Sigil** (forged at the Crafting Table from 6 Ignis Ore, 4 Abyssal Ore, 2 Prismatic Shards and 2,000 gold after the Desert King falls). It hovers low and follows you: missile fans and ground shock columns, then sweeping charges and radial rings, then a tracking beam. The glowing core takes double damage. Rewards: 1,500 gold, 5 Refinement Stones, three orbs and +1,200 mastery XP.
- **The Shattering** — the World Engine was the seal. When it falls, the open sky turns to a violent cosmic nebula and stays that way for that save (a new journey starts under the normal sky). The hardmode ores wake: **Void-Iron** grows in the Caverns (Star Metal pickaxe) and **Star-Metal** grows in the Core (Ignis pickaxe). Both spawn from the world seed, so an existing save gets the same veins on load, and they forge the **Shatterheart** relic at the Forge (8 Void-Iron, 6 Star-Metal, 500 gold).
- **Death and tombstones** — you drop half your gold and every carried currency orb at a tombstone where you fell, then respawn at camp. Touching the tombstone recovers the loot. Dying again before recovery replaces the old pile, so its loot is lost forever. The pile persists across reloads and Return to Title.
- **Save and Continue** — progress is stored in `localStorage` under `aetherfall-save-v2` and auto-saves at key moments (resting, opening treasure, boss intro, death, recovery). Saves keep the world seed, explored map area and format version 13 (one refinement record per weapon type and one per pickaxe tier, the equipped weapon id, per-class mastery and skill ranks). Older saves that stored a single weapon keep it as their one owned weapon. Version 13 doubled every horizontal layer (world 5120 -> 10240 columns): version 12 and older saves keep their character, gear, inventory, masteries and world flags, and restart in the new sanctuary with their old world data cleared. Version 12 shuffles the four outer biomes between the left and right sides for each new map: version 11 saves keep the fixed sides, so their world data still matches. Version 11 changed the world layout (home moved to the middle, oceans added, taller strata): version 10 and older saves keep their character, gear, inventory, masteries and world flags, and restart in the new sanctuary with the fixed sides. Their tile edits, chests, exploration, collected stars and tombstone point at old coordinates and are cleared. Version 6 and older saves are migrated on load: the old single pickaxe becomes the Astral Pickaxe with its refinement, and old `pickaxe` inventory or chest stacks become Astral Pickaxe items. Version 5 saves are migrated on load (their single melee mastery becomes the Melee tree). Version 3/4 saves from the 512 x 128 world are migrated on load: their tile edits, chests, tombstone and explored map stretch into the new 5120-wide world, and an unspent Warden's Awakening becomes an inventory item. A save without an exploration record reveals the starting camp and the player's current position on load. Version 2 saves from the 112 x 48 world are migrated on load (tile edits, chests and the player move to the taller world), and version 2/3 hotbar shortcuts, pack layouts and item totals are rebuilt into real inventory slots without losing items. Loaded saves are sanitized field by field, so corrupt or partial data falls back to safe defaults.
- **Presentation** — an orthographic 2.5D pixel-art diorama with bloom post-processing, local fonts, a responsive HUD, and fully procedural WebAudio sound effects and music.

### Not in this prototype

`GDD.md` describes the full game. This slice covers all five surface biomes, the five vertical strata, the Overgrown Warden with the Bloom, and the Desert King with the Glassification; and The Shattering with its hardmode ores; the remaining GDD bosses, nightmare rematches, the spreading infections, additional accessories, the Void Vault and portable strongbox, fishing, and multiplayer are not implemented. The seven outer ores (Fire, Frost, Jungle, Corruption Shard, Star Metal, Abyssal, Ignis), Living Glass and Prismatic Shards from the Glassified desert, and Void-Iron and Star-Metal from The Shattering forge the nine relics in Forge → Crafting. Saves are local to one browser; there is no cloud sync.

## Controls

| Action | Input |
| --- | --- |
| Move | `A` / `D` or `←` / `→` |
| Jump (hold for a higher jump; double jump after Thrusters) | `Space`, `W` or `↑` |
| Drop through a platform | `S` + `Space` |
| Aether Dash (0.24 s invulnerability) | `Shift` |
| Attack / use the held item | Left mouse button |
| Place block, platform, campfire, rope or chest | Right mouse button |
| Climb a rope / slide down / hop off | `W` or `↑` / `S` / `Space` while on the rope |
| Swap sword / pickaxe (remembers your last pickaxe) | `Q` |
| Select hotbar slot | `1`–`9`, `0` or mouse wheel |
| Open inventory | `I` or `Tab` |
| Pick up / place / swap a stack | Left-click a slot (the stack follows the cursor) |
| Take half a stack / place one item | Right-click a slot |
| Quick-move a stack to or from an open chest | Shift-click the stack |
| Use meal or elixir | Left mouse button with its hotbar item selected |
| Open World Map | `N`, the map button, or click the minimap |
| World Map pan / zoom / recentre | Drag / wheel or +− / Center on Me, Fit World |
| Interact, open chests / treasure / stations, rest, use a Sky Gate or Descent Rune, or offer the Awakening | `E` |
| Sanctuary Forge (refine at Kaelen, attune at Elara, craft at the table, provisions at the pot) | `E` at the NPC or station |
| Pause / mute | `Esc` / `M` |

The in-game Field Manual (`?` button, or `Esc` → How to Play) repeats these controls, the core loop and the boss cheat sheet.

## Run locally

Requirements: [Bun](https://bun.sh/) 1.4.2 (the version pinned in CI; the repo ships `bun.lock`). Node.js 20 or newer with npm can also run the same scripts — only the Bun lockfile is committed.

```bash
bun install
bun run dev      # http://127.0.0.1:5173/
```

Build and preview the production bundle:

```bash
bun run build    # tsc --noEmit && vite build -> dist/
bun run preview  # http://127.0.0.1:4173/
```

<details>
<summary>Using npm instead of Bun</summary>

```bash
npm install
npm run dev
npm run build
npm run preview
```

</details>

The dev and preview servers bind to `127.0.0.1` only. Game saves live in your browser's `localStorage`; clearing site data resets progress.

## Tech stack

| Layer | Choice |
| --- | --- |
| Rendering | [Three.js](https://threejs.org/) 0.171 (orthographic camera, `EffectComposer`, `UnrealBloomPass`) |
| Language | TypeScript 5.9 in strict mode |
| Build tool | Vite 6 (`base: './'` so the build runs from any subpath) |
| UI | Plain DOM overlays and CSS generated by `src/ui/` |
| Audio | Procedural WebAudio (`src/core/audio.ts`) — no audio files |
| Fonts | Cinzel and Outfit, bundled in `public/fonts/` |

## Deploy to GitHub Pages

The repository includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):

1. On every push to `main` (or a manual **Run workflow** from the Actions tab), GitHub checks out the repo, installs with `bun install --frozen-lockfile`, and runs `bun run build`.
2. The workflow uploads `dist/` with `actions/upload-pages-artifact` and deploys it with `actions/deploy-pages`.
3. Because `vite.config.ts` uses `base: './'`, the bundle works from the project subpath with no extra settings.

One-time repository setup: go to **Settings → Pages** and set **Source** to **GitHub Actions** (already configured for this repository). The workflow needs the `pages: write` and `id-token: write` permissions declared at the top of the file. After a successful run, the game is live at the **Play in your browser** link at the top of this README.

Any static host works too: run `bun run build` and upload the contents of `dist/`.

## Project structure

```text
.
├── .github/workflows/deploy.yml   # Build and deploy to GitHub Pages
├── docs/                          # Screenshots used in this README
├── GDD.md                         # Master game design document
├── index.html                     # Page shell and UI overlays
├── public/fonts/                  # Bundled Cinzel and Outfit fonts
├── src/
│   ├── main.ts                    # Entry point (boots the game)
│   ├── game.ts                    # Game loop, state orchestration, save/death/boss glue
│   ├── style.css                  # HUD, overlays and responsive layout
│   ├── core/                      # Shared types/constants, input, procedural audio
│   ├── entities/                  # Player, enemies, boss, projectiles, boss textures
│   ├── fx/                        # Particles, rings, floating numbers
│   ├── systems/                   # Items, storage, provisions, mastery, save helpers
│   ├── ui/                        # HUD, overlays, workshop, storage, icons
│   └── world/                     # Tile world, seeded mapgen, physics, props, backgrounds, textures, noise
├── bun.lock
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Design document

[`GDD.md`](GDD.md) is the master design document (v0.9). The prototype implements the roadmap's Phase 1 vertical slice and Phase 2 bosses: player controller, mining and building, item refinement and attunement, save/load, the three-phase Overgrown Warden and its Bloom world change, and the three-phase Desert King in Scorched Sands and its Glassification world change.
