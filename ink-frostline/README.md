# Ink Frostline

A 3D winter combat-racing game with **Three.js** rendering (textured, lit scenery and brush-stroke trails) and a **Rust/WASM** module (`frostline_sim.wasm`).

## Features
- **4 Vehicles, painted in their trail colour** (spinning & steering wheels, emissive headlights & brake lights, **GLB export**): Hatchback, Pickup, Muscle, Open-Wheel Buggy.
- **5 Distinct Maps** (every map can be downloaded as a GLB from the Map Select screen):
  1. Frost Village (4 cabin types, warm windows, pines, lanterns, ice patches)
  2. Frozen Lake Arena (center snowflake, numbered gates 01–07, low grip)
  3. Mountain Pass (winding loop, tunnel arch, wooden bridge, cliffs)
  4. Night Harbour (timber piers, red lanterns, moored boats, dark water)
  5. **Hot Spring Festival** (radius 200 / 400 m across, built for up to 8 drivers): vermilion shrine on a lantern-lit plaza, pagoda, two-storey bathhouse, red bridge over a koi pond, festival stalls, 8 numbered torii checkpoints on the outer ring, and 4 steaming hot-spring pools. Steam melts trails that cross a pool and hides any car inside for a moment (`Download Map GLB` on the Map Select screen exports the whole scene).
- **Ink-Wash VFX & Audio**: Procedural Web Audio (reactive engine, impacts, boost, frost, win/loss fanfare), pooled ink-splash bursts, rear-wheel snow spray, tire skid marks, expanding shockwave rings, camera micro-shake.
- **Full Ink-Brush UI**: Main menu, Map Select, live 3D Garage with GLB download, Duel / Practice / Classic / Festival (7 AI) modes, HUD with minimap, gate counter & trail-proximity warning, live FPS readout, sound toggle, Low / Med / High quality settings, keyboard & touch controls.

## Run
```bash
npm install
npm run dev
```
Or serve directly from the parent Vite server at `/ink-frostline/`.
