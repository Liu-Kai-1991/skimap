# Winter Studies — 3D World Ski Atlas & Revelstoke 1:1

Interactive Swiss-editorial **World Ski Atlas** home page launching into a **1:1 real-to-scale Three.js architectural miniature** of **Revelstoke Mountain Resort** (British Columbia, Canada).

## Features
- **Interactive World Ski Atlas Home Page**: Real Natural Earth I country geometry (`176` countries), pan/zoom, region presets (*North America*, *European Alps*, *Japan*, *Southern Alps*), and 12 curated alpine resorts with direct click-to-enter 3D transition.
- **1:1 Real-Scale Revelstoke Mountain Resort**:
  - Unblurred `513 × 417` **NRCan CDEM** elevation grid (`437 m` → `2,448 m`) with custom per-pixel snow-over-bedrock PBR shader and carved skiable high-alpine chutes.
  - **117 real OpenStreetMap ski runs & chutes**, all **7 real lifts** (*Revelation Gondola Lower & Upper*, *The Stoke*, *The Ripper*, *Stellar*, *Little Bit*, *Cupcake*), real OSM building footprints (*Sutton Place Hotel*, *Revelation Lodge*, *Mackenzie Outpost*), and snow-flocked spruce forest.
  - **64 strictly-downhill autonomous skiers & snowboarders**, **7 curated camera chapters**, lighting presets (*Daylight*, *Alpenglow*, *Blue Hour*), interactive **Ski Explore** mode (`WASD` carve, `Space` jump, `E` ride lift, `R` chute drop-in), and `.GLB` export.

## Local Development
```bash
npm install
npm run dev
```

## Deploy to GitHub Pages
1. Create a new empty repository on GitHub (e.g., `winter-studies-ski-3d`).
2. Push this repository to `main`:
   ```bash
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
3. In your GitHub repository go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**. Every push to `main` automatically builds and publishes via `.github/workflows/deploy.yml`.
