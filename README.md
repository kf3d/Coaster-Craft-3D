# CoasterCraft 3D

**Custom 3D-printable coaster designer** that exports watertight, slicer-ready **multi-color `.3mf`** assemblies and **binary `.stl`** files directly in millimeters.

## Features

- **6 Coaster Shapes**: Circle, Rounded Square, Hexagon, Octagon, Squircle, and Scalloped — with customizable diameter, thickness, 45° chamfered edges, raised outer rim, and underside cork pad recess.
- **360° Text Ring & Chemical Formulas**: Single-ring curved text that automatically resizes to fit within a 360° turn, customizable **Offset from Border (`mm`)**, leading/trailing space support, custom `.ttf`/`.otf`/`.woff` font uploads, and **Chemical Formula Mode** (`H₂O`, `C₈H₁₀N₄O₂`, `SO₄²⁻`, `→`, `⇌`, `↔`, `·`, `Δ`).
- **0.1 mm Precision SVG Artwork**: Drag and drop any `.svg` (filled shapes or stroked line art) or choose from built-in icons and molecular structures, with exact `Width × Height (mm)`, aspect ratio lock, and `0.1 mm` position nudge controls.
- **3 Print-Ready 3D Styles**: **Raised** (embossed), **Flush 3MF** (flat multi-color AMS/MMU inlay), and **Engraved** (boolean-carved recess) powered by `manifold-3d` WASM.
- **Offline Desktop & Mobile PWA**: Runs 100% locally with zero backend — available as standalone macOS, Windows, and Linux apps or as an installable offline web app on iPhone & Android.

## Use on iPhone & Android (Offline Web App / PWA)

Open **[https://kf3d.github.io/Coaster-Craft-3D/](https://kf3d.github.io/Coaster-Craft-3D/)** on your phone:

- **iPhone / iPad (Safari)**: Tap **Share** → **Add to Home Screen** for a full-screen offline app. Exporting `.3mf` or `.stl` opens the native iOS Share Sheet (AirDrop, Save to Files, or send directly to your slicer app).
- **Android (Chrome)**: Tap **Install App** (or menu **⋮ → Add to Home screen**) for a full-screen offline app with native Share Sheet export.

## Download Standalone Desktop App

Download the latest macOS (`.dmg` / `.zip`) and Windows (`x64` `.zip`) builds from the **[Releases](https://github.com/kf3d/Coaster-Craft-3D/releases)** page.

See [`README.html`](README.html) for the complete offline UI & 3D printing user guide, and [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt) for bundled open-source licenses.

## Development

```bash
npm install
npm run dev        # Start Vite dev server (http://127.0.0.1:5173)
npm run verify     # Verify 3D manifold geometry, STL & 3MF exporters
npm run build      # Build production web bundle
```

### Packaging Standalone Apps

```bash
npm run build:mac            # macOS arm64 & x64 (.dmg & .zip)
npm run build:win:portable   # Windows x64 portable (.zip)
npm run build:win:installer  # Windows x64 NSIS & portable (.exe)
npm run build:linux          # Linux x64 (.AppImage & .deb)
```

### Packaging Native Mobile Apps (Capacitor)

```bash
npm run cap:sync             # Build dist/ and sync Android & iOS native projects
npm run cap:android          # Sync and open android/ in Android Studio (.apk / .aab)
npm run cap:ios              # Sync and open ios/App/App.xcodeproj in Xcode (.ipa / TestFlight / App Store)
npm run build:android:apk    # Build a sideloadable Android .apk via Gradle (requires JDK 21 + Android SDK)
```

Sideloadable Android `.apk` packages are also built automatically in GitHub Actions (`.github/workflows/android.yml` and `.github/workflows/release.yml`).

## Support

If you find CoasterCraft 3D useful: [Buy me a coffee](https://buymeacoffee.com/kevin_b)
