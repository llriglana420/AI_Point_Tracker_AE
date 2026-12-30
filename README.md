<!--
  OPENTRACK SHOWCASE — MEDIA MAP (see release/readme-videos/ for the 6 MP4 files)
  Video URLs from GitHub user-attachments are placed on their own lines in place of tokens:
    TOKEN VIDEO_MULTI_OBJECTS      <- 01-multi_object_result.mp4
    TOKEN VIDEO_OCCLUSION_LEAVES   <- 05-perekritie_result.mp4
    TOKEN VIDEO_OCCLUSION_OUTCOMP  <- 06-objectOutcomp+perekritie_result.mp4
    TOKEN VIDEO_CUT_PANEL          <- 02-panel_cut_example.mp4
    TOKEN VIDEO_CUT_RESULT         <- 03-cut_result.mp4
    TOKEN VIDEO_P1P2               <- 04-panel_2point_example.mp4
-->

<p align="center">
  <img src="docs/assets/banner.png?v=2" alt="OpenTrack — AI point tracking inside After Effects" width="100%">
</p>

<p align="center">
  <a href="https://github.com/llriglana420/Open_tracker_AE/releases/latest"><img src="https://img.shields.io/github/v/release/llriglana420/Open_tracker_AE?color=1D62DB&label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-34C759" alt="MIT License"></a>
  <a href="THIRD_PARTY_NOTICES.md"><img src="https://img.shields.io/badge/model_license-Apache--2.0-2EA043" alt="Model Apache-2.0"></a>
  <img src="https://img.shields.io/badge/platform-Windows-0078D6" alt="Windows">
  <img src="https://img.shields.io/badge/After%20Effects-CEP%20Panel-9999FF" alt="After Effects CEP Panel">
  <a href="https://t.me/amisarik"><img src="https://img.shields.io/badge/Telegram-amisarik-2AABEE?logo=telegram&logoColor=white" alt="Telegram"></a>
</p>

<p align="center">
  <b><a href="README.md">English</a> | <a href="README.ru.md">Русский</a></b> &nbsp;·&nbsp; <a href="CHANGELOG.md">Changelog</a> &nbsp;·&nbsp; <a href="https://github.com/llriglana420/Open_tracker_AE/issues">Report a bug</a> &nbsp;·&nbsp; <a href="https://t.me/amisarik">Telegram</a>
</p>

<p align="center">
  <b>Point tracking inside Adobe After Effects that doesn't give up when a track breaks.</b><br>
  Pick points on a live preview, spot failing frames instantly, repair and re-track only the broken segment, and write Position, Rotation &amp; Scale to clean Nulls.
</p>

<p align="center">
  <b>OpenTrack in 15 seconds: multi-object tracking, occlusion repair, and scene cuts.</b>
</p>

https://github.com/user-attachments/assets/95ef822a-0ca3-47cd-ab54-727953d47101

---

## Why OpenTrack?

Open weights like TAPNext++ are powerful, but running a model and getting a *usable* After Effects track are two very different jobs. Tracks break on occlusions, fast motion, and hard cuts. **OpenTrack is built around the full production loop: place → track → diagnose → repair → Null.**

| | Typical script / manual workflow | **OpenTrack** |
|---|:---:|:---:|
| Runs natively inside After Effects | Sometimes / via external scripts | **Yes — dockable CEP panel** |
| Point placement on zoomable preview (100–800%), middle-mouse pan, right-click delete | Manual keyframe entry or external app | **Built-in interactive preview** |
| Automatic occlusion & jump flags with one-click frame navigation | Hunt through keyframes by eye | **Occl / Jump / Edit badges & chips** |
| Repair a broken segment from a manual fix without redoing good frames | Re-run the whole clip and hope | **Forward / backward partial re-track with merge** |
| Anchor chains on different frames (frame 1 + frame 83 continuing each other) | Stitch offsets by hand | **Temporal chains built in** |
| Survives montage scene cuts | Breaks at the cut | **OpenCV cut detector + auto patch / manual anchor pause** |
| Rotation & Scale from two markers (P1 + P2), plus hidden-frame interpolation | Position only unless rigged manually | **Position / Rotation / Scale + Opacity keys** |
| Codecs AE can open (ProRes, HEVC 10-bit, EXR) and exact project color | Manual transcode & color mismatch | **AE Render Queue frame source (OCIO/ACES) + FFmpeg** |
| Updates, rollback, release notes inside the panel | Re-download and copy folders | **Main / Beta channels, one-click update & auto-restart** |
| Commercial use in client work | Check every model's research license | **MIT code + Apache-2.0 model weights** |

---

## Feature tour

### 1. Point to Null — in seconds

Place points directly on the footage (or click **Refresh footage** after trimming or swapping the layer — the panel picks up the trimmed `inPoint/outPoint` range, not the whole source clip). Choose **Backward**, **Both ways**, or **Forward** — you can park the playhead mid-timeline and track outward in both directions. The panel shows an honest **model initialization** stage, progress bar, and ETA, then draws colored trajectories over the footage. **Create Null** writes Position keyframes to clean Null objects respecting the layer's transforms, parenting, and composition coordinates in **one Undo step** with linear interpolation. Use **Null offset X / Y** if you want the Null slightly offset from your point.

### 2. Repair a failing track — and survive occlusions ⭐ *(the signature feature)*

Problem spots are visible immediately: **Occl** (occlusion / off-screen), **Jump** (position spike), **Edit** (manual correction). Click a badge on a point row or a colored chip under the preview to **step the preview through only those problem frames** — no scrubbing blindly on the timeline.

How segment repair works:
1. Click **Edit** next to the specific point (each point in a group has its own button, so you always know which one you're editing). A gold partial re-track bar appears at the top, and the card's button turns into a green **Done**.
2. Park on the frame and click the object on the preview — your manual correction is marked in gold and preserved during recomputes.
3. Click **← Backward** or **Forward →** in the re-track bar: **only that segment** is recomputed and merged back into the good track — other objects and manual edits stay untouched. **Undo** rolls back the last re-track in one click.

And when an object is temporarily occluded or briefly leaves the frame, the **When hidden** setting controls what happens on those frames: skip keys, hold the last visible position, or smoothly **interpolate across the gap**.

**Occlusion by falling leaves — trajectories stay locked:**

https://github.com/user-attachments/assets/90b23668-948f-48c1-bac1-938f048dd1b0

**Foreground person occlusion + object leaving the composition bounds (When hidden → Interpolate):**

https://github.com/user-attachments/assets/6f38f57f-a7b2-433a-a81f-86c308142ec4

### 3. Track straight across montage cuts

Montage cuts usually kill point trackers. OpenTrack scans the trimmed range with a lightweight **OpenCV cut detector** (no extra neural network) and displays clickable cut-frame chips. Open the **Scene cuts** panel on a card and choose how to cross each cut:
- **Pause at cut (manual anchor)** — tracking pauses before the new shot, you click the same object once, and tracking continues.
- **Auto patch search** — finds the object patch on the new background with rotation- and scale-aware matching and hands low-confidence matches (adjustable **Min. patch score**) to you.

In **Temporal chain** mode all segments assemble into **one continuous track and one Null**. Detector sensitivity is adjustable (Normal / High / Strict).

**Workflow inside the panel (cut detection and mode setup):**

https://github.com/user-attachments/assets/1ee35a23-e57c-4eb8-a0da-f775f8bbf1f2

**Result on the composition — one unified track across the cut:**

https://github.com/user-attachments/assets/2b5a8980-aa1d-4b70-94f3-1bae10ad6a1a

### 4. Position, Rotation & Scale — with two points (P1 + P2)

Place two markers on one rigid object and select **Two points (P1 + P2)**: **Position** comes from P1 (swap roles with P1/P2 buttons and the **Null follows** dropdown), while **Rotation & Scale** come from the P1→P2 vector relative to the reference frame with smooth angle unwrapping past 180°. Channel checkboxes control exactly what gets written to the Null, plus **When hidden** behavior and **Opacity (100/0)** keys for expressions.

The dedicated **Smooth track** panel polishes Position / Rotation / Scale curves live on the preview — without moving manual edits or chain anchors, and with Undo.

https://github.com/user-attachments/assets/d2055aeb-c392-4054-bf50-be6c2023d34a

<p align="center"><i>Two points on the arms → Position + Rotation + Scale → the text <code>test</code> rotates, scales, and follows the arm motion (from ~0:20 onward).</i></p>

### 5. Multiple objects, clean colors, honest progress

Track several objects at once: points sharing a query frame run together in **one model batch**, different query frames run sequentially without overwriting unrelated results. Color-code points with the color picker and the trajectory on the preview updates instantly. Link related objects with **In group** and **Merge**.

In **Engine settings** you pick model resolution (**512 — accurate / 256 — fast**), device (**Auto / CUDA / CPU**), and **Smooth track start** is enabled by default — soft alignment of the first ~14 frames while the model builds motion memory, without shifting your anchor.

**Multiple objects at once — colored trajectories and clean keyframes per object:**

https://github.com/user-attachments/assets/40d597aa-41f1-4ee5-a16b-b29476ab1476

## Panel tour

<p align="center">
  <img src="docs/assets/ui-overview-en.png" alt="OpenTrack 1.0.14 panel interface with numbered zones 1–4" width="100%">
</p>

The panel keeps everything close at hand: **on the left** always live the footage preview and problem diagnostics, **on the right** — objects and tracking actions. Below is a walkthrough by the numbers on the screenshot (click the image to view it at full resolution).

### ① Live preview, navigation & footage diagnostics
- **Layer card at the top** shows source name, composition, resolution, fps, and the exact frame range that will be tracked. If you trim or replace a layer on the AE timeline, click the green **Refresh footage** button.
- **Navigating the frame:** mouse wheel — zoom to the cursor (100–800%, click the `100%` badge to reset), **middle mouse button** (hold and drag) — pan left/right/up/down when zoomed in, **left click** — place a point, **right click on a point** — delete it. Below the preview: transport `▶`, frame-step `−1 / +1`, and frame slider with timecode.
- **Colored trajectories** draw directly over the footage (toggle with the Trajectories checkbox). Gold segments mark manual corrections.
- **Problem summary & chips «Occ / Jump / Man»:** total problem count on the left, colored count chips on the right. Clicking a chip steps the preview only through frames of that problem type. **← Earlier / Later →** jumps to neighboring problem spots.

### ② Objects and points (cards at the top right)
- Block toolbar has **Add point** (normal mode: clicking the video creates a new object) and **Adjust track** (general manual edit mode). Group linked objects with **In group** and **Merge**.
- **Object card:** enable checkbox, circular color swatch, editable name, `×` to delete. Below it the **mode dropdown**:
  - **Time chain** — anchors on different frames (e.g., frame 1 and frame 83) guide one object sequentially. The card's **+ Point** button adds an anchor specifically to this object (click the top **Add point** to return to creating new objects).
  - **Two points (P1 + P2)** — enables Position / Rotation / Scale and P1/P2 point roles.
  - **Markers 3+ (experimental)** — group of 3+ markers.
- **When hidden & Opacity keys:** behavior on frames where the object is not visible and optional 100/0 opacity keys for expressions.
- **Each point row:** track-enable checkbox, individual color picker, frame and coordinates `F 98 · 700, 468`, colored diagnostic badges, and track length. Three buttons on the right: **Frame** (jump to this point's query frame), **Edit** (enter manual correction for exactly this point), and `×` (delete point).
- **Bottom row of the card:** `+ Point` (add anchor to this group), `Track object` (re-track only this card), `Edit` / green **Done** (enter/exit edit mode). During repair a gold **Retrack** bar appears above the cards:

<p align="center">
  <img src="docs/assets/ui-repair-en.png" alt="Manual track edit and partial re-track mode in OpenTrack" width="480">
</p>

### ③ Tracking, direction & Null output
- Direction switch **← Backward / ↔ Both ways / Forward →** sets which direction to track from the current anchor frame.
- The big blue **Track both ways** button runs TAPNext++ (showing live stages, percentage, and ETA, and turning into a Cancel button).
- **Null offset X / Y** shifts the created Null relative to the tracked point (handy for placing an anchor at an object's edge or center of mass).
- **Create Null** writes keyframes in a single Undo group. Below are collapsible **Smooth track** and **Scene cuts** panels:

<p align="center">
  <img src="docs/assets/ui-scene-en.png" alt="Scene cut settings and cut-frame chips in OpenTrack" width="640">
</p>

### ④ Updates and engine settings
- In **Updates** you get **Check for updates**, **Main / Beta** channel switch, a **What's new** window with release history, and a collapsible **Roll back version** panel. Updates and rollbacks restart the panel automatically — After Effects itself stays open.
- **Engine settings** holds all model parameters in one place (the old duplicate resolution block above direction buttons was removed):

<p align="center">
  <img src="docs/assets/ui-settings-en.png" alt="OpenTrack engine settings: resolution, device, frame source, and smooth start" width="640">
</p>

- **Model resolution:** `512 — accurate` (small objects, precision) or `256 — fast` (large clean objects, lighter on VRAM). Saves immediately on selection.
- **Device:** `Auto` (CUDA on NVIDIA, CPU otherwise), `CUDA`, `CPU`.
- **Frame source:** `FFmpeg — fast` or `After Effects — exact color` (renders PNG via Render Queue — project OCIO/ACES color, EXR, and codecs only AE can open).
- **Smooth track start** (enabled by default) and **Custom paths** (Python, model checkpoint, FFmpeg — leave blank for auto-detection).

Wide panels (~900 px+) use two columns; narrow docks stack into a clean single vertical column with scrolling. Language switches with **RU | EN** in the header, and the **by anikmua** credit under the logo links to the author's Telegram channel.

---

## Quick start (30 seconds)

1. Open a composition, select one video layer, and click **Refresh footage** (if there is only one eligible layer, the panel finds it automatically).
2. Move the playhead to a good reference frame and **click the object** on the preview to place a point.
3. Pick a direction (**Backward / Both ways / Forward**) and click the blue track button.
4. Check trajectories on the preview, then click **Create Nulls** — a Null per tracked object appears above the source layer with linear Position keyframes in one Undo group.

---

## Installation (Windows)

### Recommended — `OpenTrack-Setup.exe` wizard

1. Open the [latest release](https://github.com/llriglana420/Open_tracker_AE/releases/latest) and download **`OpenTrack-Setup-v1.0.17.exe`** (or [direct download v1.0.17](https://github.com/llriglana420/Open_tracker_AE/releases/download/v1.0.17/OpenTrack-Setup-v1.0.17.exe)).
2. **Close After Effects** and run the downloaded installer (**no administrator rights required**).
3. Pick the engine mode: **Auto** (CUDA 12.8 if an NVIDIA GPU is present, CPU otherwise), **CUDA 12.8**, or **CPU only**. Keep "Install Python engine now" checked — the wizard downloads and verifies the runtime with a live progress bar and log window. Initial package download is ~**3 GB** for CUDA or ~**300 MB** for CPU (internet required).
4. Restart After Effects and open **Window → Extensions → OpenTrack**.

> [!IMPORTANT]
> **About the blue Windows SmartScreen prompt:** the installer is not code-signed with a paid certificate, so Windows may display "Windows protected your PC". Click **More info → Run anyway**.
> **Allow scripts to write files:** in After Effects open **Edit → Preferences → Scripting &amp; Expressions** and enable **Allow Scripts to Write Files and Access Network** — the panel writes temporary JSON/PNG files for Python.

- **Uninstall:** standard Windows **Settings → Apps** entry (or `unins000.exe` in the panel folder).
- **Auto-updates still work:** installing via `.exe` keeps our in-panel GitHub updater working — click **Check for updates** inside the panel for 1-click updates (you don't have to re-download the `.exe`).
- **Silent / scripted install flags:** `/VERYSILENT /NORESTART`, `/ENGINE=yes|no`, `/GPU=auto|cuda|cpu`, `/RUNTIMEDIR=path` (installs the heavy Python runtime to a custom drive).

<details>
<summary><b>Alternative — ZIP archive install &amp; runtime details (click to expand)</b></summary>

1. Download and extract **`OpenTrack-Setup-v1.0.17.zip`** from the release.
2. **Close After Effects** and run **`install.bat`** (or **`install-cuda.bat`** for a forced NVIDIA CUDA install). Force CPU with `install.bat --cpu`.
3. Start After Effects and open **Window → Extensions → OpenTrack**.

- **Python:** Git is not required. Uses an existing 64-bit Python 3.10–3.12 or downloads a SHA-256-verified private CPython 3.12 into `%LOCALAPPDATA%\OpenTrack\python` without touching PATH. The runtime venv lives in `%LOCALAPPDATA%\OpenTrack\venv`, separate from the panel folder, so panel updates never touch PyTorch.
- Model weights download from Google DeepMind on first tracking run. Re-running `install.bat` is safe and skips a complete runtime.
- Useful flags: `--verify-only`, `--torch-index <URL>`.
- FFmpeg ships via `imageio-ffmpeg`; a custom `ffmpeg.exe` path can be set in **Engine settings → Custom paths**.

</details>

---

## Online updates (Main / Beta) and rollback

OpenTrack updates itself straight from **GitHub Releases** — no manual zip copying:
- **Main** channel serves stable `X.Y.Z` releases only. **Beta** channel also serves lettered prereleases (like `1.0.14a`) and all stable releases. When a newer version exists, the button turns green; click it again to install.
- After installing or rolling back, the **panel closes and reopens itself automatically** so both the UI and the updated host scripts reload — **you do not need to restart After Effects**.
- **Rollback** lists earlier releases allowed by your channel and restores them with the same safety checks. Your settings, checkpoint paths, language, and `venv` survive.
- **What's new** opens once for a new version with **full version history** pinned below the current release (offline RU/EN archive), and reopens anytime from the Updates heading. Network is used **only** when you click — zero background calls.

> **Already have OpenTrack 1.0.14 or 1.0.15b installed?** Version **1.0.16** completed the full migration to clean OpenTrack naming: extension ID `com.opentrack.panel`, folder `com.opentrack.panel`, runtime folder `%LOCALAPPDATA%\OpenTrack` and repository `Open_tracker_AE`. Download and run **`OpenTrack-Setup-v1.0.17.exe`** once: the installer (and `install.bat`) automatically moves our old `com.aipointtracker.panel` panel folder into a backup outside Adobe's `extensions` folder, so **Window → Extensions shows exactly one OpenTrack**. Your downloaded model weights (~2.5 GB in `~/.cache/tapnextpp`) are **not** downloaded again, and a working legacy Python runtime keeps working seamlessly while the clean runtime folder is prepared. Older releases on GitHub (`1.0.14`, `1.0.15a`, `1.0.15b`) remain available via GitHub's automatic repository redirects — note that their built-in updater cannot switch the extension ID by itself, so those versions should be upgraded by running the new `.exe` installer.

---

## Community, support &amp; feedback

- **Telegram channel / author:** [@amisarik](https://t.me/amisarik) — questions, footage tests, release news. (The clickable **by anikmua** label under the panel logo opens this too.)
- **GitHub Issues:** [open an issue](https://github.com/llriglana420/Open_tracker_AE/issues). When reporting a bug, please attach: panel width in px, source codec/resolution, a screenshot of the error or trajectory, and whether Frame source was `FFmpeg` or `After Effects`.
- **Language:** switch **RU | EN** in the panel header; your choice is saved locally.

---

## Known limitations

- **Platform:** Windows only right now. GPU with CUDA is recommended; CPU mode works but is slower.
- **Time Remap and negative Time Stretch** on the source layer are rejected with a clear message (disable Time Remap before tracking).
- **Markers 3+ is experimental:** for Position + Rotation + Scale prefer **Two points (P1 + P2)** — centroid markers are sensitive to perspective warping, surface sliding, and close marker spacing.
- **Possible minor UI layout quirks** in extreme dock sizes or widths (wide layout was tuned across common widths; send a screenshot + panel width if anything overlaps).
- With **Frame source = FFmpeg**, EXR uses a basic Linear → BT.709 conversion rather than full project OCIO/ACES. Choose **Frame source = After Effects** for project color management and codecs only AE opens (AE's window is busy with Render Queue during PNG export; temporary files are cleaned up afterwards).
- Image sequences must be consecutive and share identical frame dimensions (trailing suffixes like `rgba_00001_.png` or `rgba_[00001-00376]_.png` are supported). Source media must stay available at its original path.

---

## Full technical reference

<details>
<summary><b>📋 Complete feature list</b></summary>

- Russian and English interface with persistent language selection.
- Automatic detection of the selected file-based video layer.
- Direct MP4/M4V preview for 8-bit H.264 (`yuv420p`); codec preflight and an `loadeddata` watchdog automatically route HEVC Main 10 and other unsupported codecs to FFmpeg for both preview and tracking.
- Cached, trimmed H.264 previews for sources that CEP cannot decode directly; original media is never modified.
- Proportionally sized video preview limited to **512 × 512 px**, including 4K and vertical sources.
- Playback, frame slider, and ±1 frame navigation.
- Mouse-wheel zoom around the cursor (100–800%), middle-button panning, and one-click zoom reset.
- Preview and tracking restricted to the layer's trimmed `inPoint/outPoint` range.
- Forward, backward, and bidirectional tracking from the query frame.
- Chronological merging of bidirectional tracks before applying them to the Null.
- **Smooth track start** (`Сглаживать старт трека`, on by default in Engine settings): blends the first ~14 frames of each model pass toward a local quadratic trend so the initial motion-memory jitter settles; the query frame stays exact. Plus guarded GPU model warmup.
- Clear model-initialization and per-frame progress states with ETA; UTF-8 Python messages.
- CUDA or CPU inference with cancellable Python processing.
- Null creation with linear Position keyframes in a single Undo group.
- Source-to-composition coordinate conversion through `sourcePointToComp()`, including animated transforms, scale, rotation, Anchor Point, and parenting.
- Occluded frames are excluded from Position keyframes (or handled per your *When hidden* setting).
- Multiple points and independent objects: names, colors, enable/disable, deletion, per-object retracking, and object merging.
- Points sharing a query frame run together in one model batch; other query frames run sequentially without overwriting unrelated tracks.
- **Two points (P1 + P2)** mode: Position from P1 (or P2) with Rotation and Scale from P2−P1, continuous angle unwrapping past 180°, P1/P2 role buttons, and Position/Rotation/Scale write checkboxes. **Markers 3+ (experimental)** and **Temporal chain** also included.
- Diagnostic result preview: colored trajectories with per-point color pickers, occlusion breaks, jump/occlusion markers, problem navigation with clickable badges/chips, and gold manual-edit markers.
- Partial retrack from a manually corrected frame forward or backward with merge and one-step undo.
- Version history in What's new: current release pinned on top and a collapsible offline changelog below (RU/EN).
- Adaptive two-column layout at panel width 900 px+; object list scrolls inside its card.
- Delete an individual point with a right-click on its marker on the video.
- **Smooth track** panel: adjustable window, Position/Rotation/Scale checkboxes, leading-frame smoothing; manual edits and chain anchors never move; Undo supported.
- **When hidden** per object: skip keys, hold last visible position, or interpolate across gaps, plus per-frame **Opacity keys (100/0)**.
- **Null offset (X/Y)** in composition pixels when creating Nulls.
- Locally bundled React + Motion interface; no UI CDN required.
- Separate **Main** and **Beta** update channels, confirmed rollback, automatic panel reopen after update.
- **Scene cuts** panel: OpenCV detector with cut chips, **Pause at cut (manual anchor)**, and **Auto patch search** (`cv2.matchTemplate` multi-scale) into one Null track in Chain mode.
- **Frame source**: **FFmpeg** (fast, default) or **After Effects** (Render Queue → PNG with automatic PNG template detection including hidden `_HIDDEN X-Factor` templates, exact frame-count verification, and cleanup of temp comps, queue items, and temp files).

</details>

<details>
<summary><b>🔢 Python runtime, checkpoints &amp; development setup</b></summary>

**Backend &amp; checkpoints**

The backend requires `torch`, `torchvision`, `opencv`, `numpy`, `einops`, and `tapnet`; MOV/sequence support additionally uses FFmpeg or `imageio-ffmpeg`. Checkpoint lookup order:

1. Custom path in the panel settings.
2. `cep/backend/weights`
3. `cep/weights`
4. `weights` in the repository root
5. `~/.cache/tapnextpp`
6. Automatic download of the official checkpoint into the user cache (`tapnextpp_512.ckpt` or `tapnextpp_256.ckpt`).

**Development installation (Windows)**

1. Close After Effects.
2. Run `install-dev.bat` — it copies `cep` to the user Adobe CEP directory, links the current `venv` to the installed panel, and enables `PlayerDebugMode` for unsigned CEP extensions.
3. Start After Effects and open **Window → Extensions → OpenTrack**.

Manual panel location:

```text
%APPDATA%\Adobe\CEP\extensions\com.opentrack.panel
```

Node.js is needed only to modify the UI (`ui/app.jsx` → `cep/js/ui.js`), never to run the released panel:

```bash
npm install
npm run build:ui
npm run dev   # optional browser preview
```

</details>

<details>
<summary><b>🔄 Update mechanism details (for maintainers)</b></summary>

The update section reads GitHub Releases from `llriglana420/Open_tracker_AE` (`releaseCandidates` filters by channel and `prerelease` flag: lettered versions require `prerelease: true`, numbered `X.Y.Z` require normal releases; drafts are ignored). When a newer release is available, the updater downloads the release source archive (`zipball`), validates trusted URLs, extension ID, exact manifest version, and required UI files, backs up replaced files, and restores them on failure.

After a successful update or rollback the panel closes and reopens itself via `app.scheduleTask` + `closeExtension` with a cache-busted fallback reload. `localStorage` (`aipt.*`) settings and `venv` junctions survive. **What's new** summaries live in `cep/js/i18n.js` (`releaseNotes` + `releaseDates` in RU/EN); add matching entries when releasing.

</details>

<details>
<summary><b>📦 Project structure &amp; test suite</b></summary>

```text
install.bat              Automatic Windows installer
install-cuda.bat         CUDA PyTorch installation / repair for NVIDIA GPUs
requirements.txt         Runtime dependencies (PyTorch installed separately)
package.json             Pinned React/Motion/esbuild/Vite setup and UI scripts
ui/app.jsx               React + Motion panel presentation layer
installer/bootstrap.py   Runtime creation, verification, and panel installation
cep/
  CSXS/manifest.xml       CEP manifest
  index.html              Panel root and ordered script loading
  css/panel.css           Blue theme, responsive preview, controls
  js/i18n.js              Russian and English panel messages + release notes
  js/ui.js                Generated local React + Motion bundle (committed)
  js/multi-track.js       Group model, frame alignment, problem detection
  js/panel.js             Preview, multi-object state, tracking queue, updates
  jsx/hostscript.jsx      Localized After Effects API, Null creation, PNG rendering
  backend/tracker.py      Localized TAPNext++ backend, smooth-start, JSON output
  backend/media.py        FFmpeg preview cache, frame decoding, cut/patch tools
  backend/updater.py      GitHub Releases, Main/Beta, validation, safe rollback
tests/                    Node + Python smoke tests
README.md                 English storefront README
README.ru.md              Russian storefront README
CHANGELOG.md              Full release history
docs/assets/              Vector banner/logo (SVG) and rendered PNGs
LICENSE                   MIT license for this project's code
THIRD_PARTY_NOTICES.md    Third-party licenses and attribution
```

Run the smoke suites locally:

```bash
npm install
npm run build:ui
node --check cep/js/panel.js
node --check cep/js/i18n.js
for f in tests/*_smoke.js; do node "$f" || exit 1; done
./venv/Scripts/python.exe -m unittest tests.backend_smoke tests.bootstrap_smoke tests.media_smoke tests.updater_smoke tests.scene_media_smoke tests.smooth_start_smoke -v
```

Smoke tests complement rather than replace testing inside After Effects.

</details>

<details>
<summary><b>⚖️ Licenses, model origin &amp; technical identifiers</b></summary>

- **Model weights and `tapnet` code:** official Google DeepMind sources — `https://storage.googleapis.com/gresearch/tapnextpp/`, `https://storage.googleapis.com/dm-tapnet/tapnextpp/`, and `https://github.com/google-deepmind/tapnet` (licensed **Apache-2.0**), never third-party re-uploads. Weights are not bundled in release archives; they download from Google on first use or load from a local path.
- **Independent implementation:** the CEP panel UI, React/Motion layer, tracking orchestration (multi-object queues, temporal chains, partial-track merge, diagnostics, scene cuts), ExtendScript host scripts, installer, and updater are written specifically for this project. Project code is **MIT** ([LICENSE](LICENSE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)). Not affiliated with Adobe or Google.
- **Clean technical identifiers (since 1.0.16):**
  - Extension ID: `com.opentrack.panel` (menu shows `OpenTrack`)
  - Extension folder: `%APPDATA%\Adobe\CEP\extensions\com.opentrack.panel`
  - Python/runtime folder: `%LOCALAPPDATA%\OpenTrack`
  - GitHub repository: `llriglana420/Open_tracker_AE`

</details>
