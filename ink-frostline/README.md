# FROSTLINE

A 3D winter combat-racing game built with **Vite + TypeScript + Three.js + Rust/WASM** and a **0 MB procedural Web Audio engine**.

## Features
- **8 Distinct Vehicles** with unique stats & customizable body/trail colors: Raven GT, Ironclad, Polar X, Volt V12, Blizzard RS, Frostbite, Ghostline, and Icebreaker.
- **6 Maps**:
  1. Frost Village
  2. Frozen Lake Arena
  3. Mountain Pass
  4. Night Harbour
  5. Hot Spring Festival
  6. **IIIT Una Campus** (lazy-loaded 1.2 km campus with snow-dusted grassy flower meadow near Director's Residence, fog-masked chunk streaming, and Rust/WASM procedural textures)
- **Day / Sunset / Night / Sunrise Themes** (`T` shortcut or Settings / Play wizard) across all maps.
- **Procedural Rendering**: fBM noise, normal/roughness/AO maps, soft directional shadows, subsurface scattering, Fresnel rim lighting, volumetric ground mist, half-res emissive bloom, and ACES Filmic tone mapping.
- **0 MB Procedural Web Audio**: Real-time synthesized engine per car (5-speed gearbox, turbo spool, decel burble), dynamic surface sounds, impacts, and UI cues — zero `.wav` downloads.
- **Rust/WASM Core (`public/frostline_core.wasm`)**: Driver kinematics, trail collisions, cricket-bowl height sampling, and 24 procedural texture/normal/roughness/AO generators (`~4.3×` faster than JS `fbm`).
- **Hard Multi-Target AI**: ~24 Hz multi-ray lookahead driving with campus building avoidance, dynamic all-vs-all rival targeting, fair spaced spawns, and no self-elimination.

## Folder Structure
```text
ink-frostline/
├─ public/               # Static assets (bg-cyberpunk.jpg, frostline_core.wasm, car/map thumbs)
├─ rust-core/            # Zero-dependency Rust/WASM source (textures.rs, sim.rs)
└─ src/
   ├─ main.ts            # Entry point (WASM init + game boot)
   ├─ game.ts            # Menu/wizard flow, loading screen, intro cams, countdown & loop
   ├─ world.ts           # Sky shader, day/night themes, fog, shadows, bloom, snowfall
   ├─ audio.ts           # 0 MB procedural Web Audio engine
   ├─ ai.ts              # Tactical multi-target AI controller
   ├─ assets.ts          # 8 procedural 3D vehicles, pickups & props
   ├─ maps.ts            # Maps 0–4 + lazy loader for campus (map 5)
   ├─ materials.ts       # Shared PBR materials, car paint & snow rim/SSS hook
   ├─ vfx.ts             # Particle bursts, wheel spray, skid marks & shake
   ├─ wasm.ts            # Rust/WASM bridge with DataTexture uploads
   ├─ garage.ts          # Isolated 3D showroom facade (controllable turntable)
   ├─ garage/            # Showroom architecture, lighting, camera & UI
   └─ campus/            # Lazy-loaded IIIT Una campus (garden, ground, grounds, index, nature...)
```

## Development
```bash
# Run dev server
npm install
npm run dev

# Rebuild production bundle
npm run build

# Rebuild Rust/WASM core (optional, requires rustup wasm32-unknown-unknown target)
cd rust-core
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/frostline_core.wasm ../public/frostline_core.wasm
```
