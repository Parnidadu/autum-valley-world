# Autumn Valley — Interactive 3D Scenic World

An interactive, procedurally generated 3D autumn mountain valley built with **Three.js** and **Vite**. Explore a golden-hour river valley crossed by a lantern-lit wooden footbridge, customize weather and lighting in real time, listen to a synthesized Web Audio nature soundscape, or peel back reality into a glowing Matrix wireframe simulation construct.

All terrain, botanical foliage, PBR textures, audio, and digital-rain glyphs are generated procedurally in code—no external asset downloads required.

## Features

- **Procedural Autumn Landscape & River** — Sculpted mountain terrain, winding river channel with animated normal-mapped water glints, mossy boulders, meadow grass, reeds, and a multi-species forest (crimson maples, golden birches, oaks, and pines).
- **Handcrafted Timber Footbridge** — Arched wooden bridge with stone masonry approaches and warm flickering oil lanterns that brighten at dusk.
- **Simulation Theory / Matrix Breach Mode** — Press **`M`** or click **Break Reality** (or drag the **Reality Veil** slider) to sweep an expanding glitch wave across the valley, transforming the scenic world into an emerald wireframe & Katakana/hex digital-rain construct with phosphor bloom.
- **3 Camera Modes**
  - **Orbit** — Drag to orbit, scroll to zoom, or smoothly fly between 5 curated scenic viewpoints (*Valley Overlook*, *Wooden Bridge*, *Riverside Stones*, *Birch Grove*, *High Ridge*).
  - **Walk** — First-person exploration across terrain and over the bridge with pointer-lock mouse look and subtle head-bobbing.
  - **Cinematic** — Automated spline glide curving through the valley.
- **Dynamic Atmosphere & Post-Processing** — Time-of-day presets (*Misty Dawn*, *Golden Hour*, *Crimson Sunset*, *Twilight*), plus live sliders for **Sun Elevation**, **Autumn Breeze**, **Valley Mist**, and **Falling Leaves**, rendered with ACES Filmic tone mapping and high-threshold `UnrealBloomPass`.
- **Procedural Web Audio Ambience** — Synthesized babbling river (volume reacts to camera proximity), dynamic autumn wind, distant birds, and Matrix breach glitch/construct soundscapes.
- **Photo Snapshot** — Capture and download a PNG screenshot directly from the HUD.

## Controls & Shortcuts

| Input | Action |
| --- | --- |
| **Mouse Drag / Scroll** | Orbit & zoom camera (Orbit mode) |
| **Click Canvas + Mouse** | Pointer-lock mouse look (Walk mode) |
| **`W` `A` `S` `D` / Arrow Keys** | Move (Walk mode) |
| **`Shift`** | Run (Walk mode) |
| **`Esc`** | Release pointer lock (Walk mode) |
| **`M`** | Toggle Matrix *Break Reality* / *Restore Reality* transition |
| **`H`** | Hide / show HUD |

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or later recommended) and `npm`

### Installation & Running Locally

1. Clone the repository and enter the project folder:

   ```bash
   git clone <repository-url>
   cd autumn-valley-world
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open [http://127.0.0.1:5173](http://127.0.0.1:5173) in a modern WebGL-capable browser.

### Production Build

```bash
npm run build
npm run preview
```

`npm run build` outputs the production bundle to `dist/`, and `npm run preview` serves it locally for verification.

## Project Structure

```text
autumn-valley-world/
├── index.html              # App shell, loading overlay, and HUD controls
├── vite.config.js          # Vite dev server and build configuration
├── package.json            # Dependencies (three, vite) and npm scripts
└── src/
    ├── main.js             # Renderer, post-processing, camera modes, HUD wiring, animation loop
    ├── style.css           # Glassmorphic HUD and Matrix-mode styling
    └── world/
        ├── noise.js        # Deterministic RNG, terrain/river height & walkability math
        ├── textures.js     # Procedural PBR canvas textures (bark, foliage, wood, stone, water, mist)
        ├── terrain.js      # Valley terrain mesh and animated river shader
        ├── bridge.js       # Arched wooden footbridge and flickering oil lanterns
        ├── foliage.js      # Instanced autumn trees, grass, reeds, and boulders
        ├── atmosphere.js   # Physical sky, time-of-day presets, falling leaves, mist, and birds
        ├── audio.js        # Procedural Web Audio nature & Matrix soundscape synthesizer
        └── matrix.js       # Katakana/hex glyph atlas, 3D digital rain, wireframe shader & post pass
```

## Tech Stack

- [Three.js](https://threejs.org/) (`three` ^0.174.0) — WebGL rendering, `OrbitControls`, `EffectComposer`, `UnrealBloomPass`, custom GLSL shaders
- [Vite](https://vitejs.dev/) (`vite` ^6.2.0) — Fast dev server and bundler
- Web Audio API — Zero-dependency procedural sound synthesis
