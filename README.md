# OpenTrack for After Effects

**[English](README.md) | [Русский](README.ru.md) | [Changelog](CHANGELOG.md)** · License: **MIT** ([LICENSE](LICENSE))

**OpenTrack** (by **anikmua**) is a free, open-source, independent CEP panel for point tracking in Adobe After Effects. It previews the selected video layer, accepts tracking points, runs the open **Google DeepMind TAPNext++** model (Apache-2.0), and creates Nulls with frame-by-frame keyframes. The project is not affiliated with Adobe or Google.

> **Renamed from AI Point Tracker — updates keep working.** The visible brand, panel header, and After Effects menu item are now `OpenTrack`. Technical identifiers are intentionally unchanged so that existing installations, saved settings, Python environments, and online updates continue without reinstalling:
> - Extension ID: `com.aipointtracker.panel` (menu item appears as `OpenTrack` after restarting After Effects; until then After Effects may still display the old menu name `AI Point Tracker` for the same single panel).
> - Extension folder: `%APPDATA%\Adobe\CEP\extensions\com.aipointtracker.panel`
> - Python/runtime folder: `%LOCALAPPDATA%\AI_Point_Tracker`
> - GitHub repository: `llriglana420/AI_Point_Tracker_AE`

## Features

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
- **Smooth track start** (`Сглаживать старт трека`, on by default in Engine settings): blends the first ~14 frames of each model pass toward a local quadratic trend so the initial motion-memory jitter settles; the query frame stays exact.
- Clear model-initialization and per-frame progress states; UTF-8 Python messages.
- CUDA or CPU inference with cancellable Python processing.
- Null creation with linear Position keyframes in a single Undo group.
- Source-to-composition coordinate conversion through `sourcePointToComp()`, including animated transforms, scale, rotation, Anchor Point, and parenting.
- Occluded frames are excluded from Position keyframes.
- Blue `#1D62DB` interface theme.
- Multiple points and independent objects: names, colors, enable/disable, deletion, per-object retracking, and object merging.
- Points sharing a query frame run together in one model batch; other query frames run sequentially without overwriting unrelated tracks.
- **Two points (P1 + P2)** mode: two markers on the same object give Position from P1 (or P2) with Rotation and Scale from the vector P2−P1 relative to the reference frame, continuous angle unwrapping past 180°, P1/P2 role buttons on each point, and Position/Rotation/Scale write checkboxes. **Markers 3+ (experimental)** remains as an experimental multi-marker mode (centroid + outlier rejection with 3+ points), alongside **Temporal chain** for anchors at different frames.
- Diagnostic result preview: colored trajectories, occlusion breaks, jump/occlusion markers, problem navigation, and gold manual-edit markers with frame-level correction.
- Partial retrack from a manually corrected frame forward or backward with merge: existing segments and manual edits are preserved, with one-step undo of the last retrack.
- Version history in What's new: current release pinned on top and a collapsible offline changelog below (RU/EN).
- Adaptive two-column layout (panel width 900 px and up): preview and settings on the left, objects and tracking buttons on the right; the object list scrolls inside its card. Narrow panels keep the vertical layout.
- Delete an individual point with a right-click on its marker on the video.
- Main engine settings stay visible; custom Python, FFmpeg, and checkpoint paths are grouped in a separate submenu.
- Model resolution (**512 — accurate** / **256 — faster**) selected in **Engine settings** (persisted automatically) and **ETA** («Осталось ~…») during frame processing.
- **Smooth track** panel: adjustable smoothing window, Position/Rotation/Scale checkboxes, optional leading-frame smoothing; manual edits and chain anchors never move, and Undo reverts smoothing. Applied live to the preview and written via **Create Nulls**.
- **When hidden** per object: skip keys (default), hold last visible position, or interpolate across gaps, plus optional per-frame **Opacity keys (100/0)** on the Null for expressions and scripts (child layer opacity itself is unchanged).
- **Null offset (X/Y)** in composition pixels when creating Nulls.
- Automatic Python and checkpoint detection with optional custom paths.
- Locally bundled React + Motion presentation layer with subtle interaction/status animation and reduced-motion support; no UI CDN is required.
- Separate **Main** and **Beta** update channels, plus confirmed rollback to eligible earlier releases.
- Local RU/EN **What's new** dialog: shown once for a new version after an update (and once on first launch) and available anytime from the Updates heading.
- **Scene cuts** panel: OpenCV scene-cut detector (no extra models) with **Find cuts** chips, plus **Pause at cut (manual anchor)** and **Auto patch search** (`cv2.matchTemplate` multi-scale matching). Tracks objects in **Chain** mode across montage cuts into a single Null track, marks cut frames on the preview, and falls back to a manual anchor pause when patch confidence is low.
- **Frame source** setting: **FFmpeg** (fast, default) or **After Effects** — renders the trimmed layer range to PNG via Render Queue (with protection for other Render Queue jobs and temporary folder cleanup), enabling codecs only AE can decode and project EXR/ACES/OCIO color.

## Automatic installation (Windows)

1. Download and extract `OpenTrack-Setup-v1.0.14.zip`.
2. Close After Effects and run `install.bat`.
3. Start After Effects and open **Window → Extensions → OpenTrack**.

No manual Python installation is required. The installer reuses a supported 64-bit Python 3.10–3.12 when available. Otherwise it downloads a SHA-256-pinned portable CPython 3.12.16 build into `%LOCALAPPDATA%\AI_Point_Tracker\python`. This private interpreter does not change the system Python, Python registry entries, file associations, or PATH and requires no administrator rights.

The installer creates a persistent runtime in `%LOCALAPPDATA%\AI_Point_Tracker\venv`, installs NumPy, OpenCV, PyTorch, TAPNet, and FFmpeg support, verifies every import including TAPNext++, copies the CEP panel, and enables unsigned-extension debugging for the current user. An internet connection is required for Python packages. Model weights are downloaded separately on first use.

The installer is safe to rerun after an interrupted setup: a complete runtime is detected and package installation is skipped. TAPNet is installed from a pinned official Google DeepMind source archive, so Git is not required. An incomplete runtime created by an unsupported Python version is preserved under `%LOCALAPPDATA%\AI_Point_Tracker\backups` before a compatible runtime is created. Use `install.bat --cpu` to force a CPU-only PyTorch build, `install.bat --verify-only` to check the runtime, or `install.bat --torch-index <URL>` for a specific PyTorch wheel index.

For NVIDIA GPUs, run `install-cuda.bat`. It installs the matching `torch 2.11.0+cu128` and `torchvision 0.26.0+cu128` pair and replaces an existing CPU build even when the rest of the runtime is complete. The regular `install.bat` selects this CUDA build automatically when its `nvidia-smi` check succeeds; the separate launcher helps when auto-detection is unavailable. An up-to-date NVIDIA driver and an internet connection are required; a separate CUDA Toolkit installation is not. The final log reports the CUDA runtime, availability check, and GPU name.

The installer window stays open after an interactive run. Logs are written to `%LOCALAPPDATA%\AI_Point_Tracker\install.log`; automatic Python preparation is recorded in `install-python.log` in the same directory.

## Development installation (Windows)

1. Close After Effects.
2. Run `install-dev.bat`. It copies `cep` to the user Adobe CEP directory, links the current `venv` to the installed panel, and enables `PlayerDebugMode` for unsigned CEP extensions for the current user.
3. Start After Effects and open **Window → Extensions → OpenTrack**.

Node.js is needed only to modify the UI, not to use the released panel. Install the pinned dependencies and rebuild the local React + Motion bundle after changing `ui/app.jsx`:

```bash
npm install
npm run build:ui
```

Run `npm run dev` for the browser preview. The generated `cep/js/ui.js` is part of the extension and must be committed and included in every release.

For manual installation, copy the contents of `cep` to:

```text
%APPDATA%\Adobe\CEP\extensions\com.aipointtracker.panel
```

If Python is not detected automatically, set its path under **Engine settings → Custom paths**.

The automatic installer provides FFmpeg support. For a manually maintained development environment, install `requirements.txt` and a suitable PyTorch build. The backend automatically finds the FFmpeg executable supplied by `imageio-ffmpeg`. Alternatively, install FFmpeg into `PATH` or set the full path to `ffmpeg.exe` under **Engine settings → Custom paths**. No conversion is needed for directly supported MP4/M4V previews.

## Usage

1. Open a composition and select one file-based video layer. If the composition contains only one eligible layer, the panel finds it automatically.
2. Click ↻ after selecting, trimming, or replacing the layer.
3. Move to a query frame and click the video to add a point. Repeat for as many objects as needed. Right-click directly on a point marker to remove only that point. Use the wheel to zoom and hold the middle mouse button to pan.
4. Optionally rename/recolor objects, disable points, or use **In group** on several objects and click **Merge**.
5. Choose **Backward**, **Forward**, or **Both ways** and start tracking. You can also retrack an individual object from its card. Only the trimmed layer range is processed.
6. Review trajectories and problem markers on the video. Use the problem navigation buttons to jump between occluded/jump frames. To edit a frame, choose **Adjust track**, move to that frame, and click the new position; manual edits appear in gold.
7. Click **Create Nulls** to create a separate Null for each enabled object with results.

Nulls are created above the source layer in one Undo group, and the original composition time is restored. For a merged object, the Null follows the centroid of visible member positions; when one member is occluded, the others keep the group moving.

For MOV, image sequences, and unsupported MP4 codecs, the panel shows FFmpeg conversion progress. Directly playable MP4/M4V files switch to FFmpeg automatically after a CEP decoding error; tracking then uses FFmpeg as well. The trimmed H.264 preview is cached in `~/.cache/ai-point-tracker/previews` and reused until relevant source metadata changes.

Ordinary numbered files and After Effects range notation without a trailing suffix are supported. For example, `shot_0100.exr` becomes `shot_%04d.exr`, and `frame_[00000-00032].exr` becomes `frame_%05d.exr`. Prefixes and zero padding are preserved. Sequence frames must be consecutive and have identical dimensions.

EXR is treated as scene-linear and converted to BT.709 for both preview and tracking. This is a basic Linear → BT.709 conversion, not a full ACES/OCIO color-management pipeline.

Use **RU | EN** in the header to switch the interface language. The selection is saved locally.

## Python and checkpoints

The backend requires `torch`, `torchvision`, `opencv`, `numpy`, `einops`, and `tapnet`; MOV/sequence support additionally requires FFmpeg or `imageio-ffmpeg`. The panel automatically checks the custom Python path, development `venv`, and `%LOCALAPPDATA%\AI_Point_Tracker\venv`. A working custom path keeps priority; if its Python is unsupported or dependencies are missing, the panel automatically falls back to the installed runtime. Panel settings are stored in CEP's internal storage and survive extension-file reinstallation. Missing dependencies produce a localized instruction to run `install.bat` instead of a raw import traceback. Checkpoints are searched in this order:

1. Custom path in the panel settings.
2. `cep/backend/weights`.
3. `cep/weights`.
4. `weights` in the repository root.
5. `~/.cache/tapnextpp`.
6. Automatic download of the official checkpoint into the user cache.

The 512 model uses `tapnextpp_512.ckpt`; the 256 model uses `tapnextpp_256.ckpt` or `tapnextpp_ckpt.pt`.

## Updates

The update section reads GitHub Releases from `llriglana420/AI_Point_Tracker_AE`, not raw tags. Select a channel before checking:

- **Main:** stable numbered `X.Y.Z` releases only; beta versions are never offered as updates or rollback targets.
- **Beta:** lettered prereleases such as `1.0.8a` / `1.0.8b` and stable releases. A stable `1.0.8` is newer than `1.0.8b`.

Draft releases and releases whose Prerelease flag does not match the lettered suffix are ignored. When a newer release is available, the button turns green; click it again to install. The updater downloads the release source archive, validates trusted URLs, extension ID, exact manifest version, and required UI files, backs up replaced files, and restores them if installation fails.

After a check, **Roll back version** lists older releases allowed by the selected channel. Choose a version and confirm the operation. Rollback uses the same validation and failure restoration as an update. The channel selection and other panel settings persist locally.

**What's new** summaries are stored locally in `cep/js/i18n.js`. The dialog is shown once per installed version (tracked in `localStorage`) and can always be reopened from the Updates heading. When adding a release, add matching `releaseNotes` entries for its product version in both languages.

After a successful update or rollback the CEP panel closes and reopens itself automatically through an After Effects menu command (`app.scheduleTask` + `closeExtension`) so both the UI and the updated `hostscript.jsx` are reloaded; restarting After Effects is not required. If the panel context survives, a cache-busted page reload is used as a fallback. The `venv` junction, custom checkpoint files, language, channel, and panel settings are preserved. Updates are checked only on demand; there is no background network activity.

When publishing, use tags such as `v1.0.8a` and mark lettered versions as **Prerelease**. Publish numbered `X.Y.Z` versions as normal releases. Mismatched flags are intentionally ignored by the updater.

## Model weights sources, license, and origin

- **Weights and model code:** the weights `.ckpt` and the `tapnet` Python code come directly from official Google DeepMind sources — `https://storage.googleapis.com/gresearch/tapnextpp/`, `https://storage.googleapis.com/dm-tapnet/tapnextpp/`, and `https://github.com/google-deepmind/tapnet` — never from third-party Hugging Face repositories. Weights are not bundled in release archives; they are downloaded from Google on first use or read from a user-specified local checkpoint.
- **Independent implementation:** the CEP panel UI, React/Motion layer, tracking orchestration (multi-object tracking, temporal chains of anchors, track merging after manual correction, diagnostic badges and preview), ExtendScript host script, installer, and updater are written specifically for this project. Weights are licensed by Google under Apache-2.0; our code is released under MIT.
- **Licensing files:** [LICENSE](LICENSE) (MIT for this project's code) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) with full license texts in `licenses/` (Apache-2.0, MIT, BSD-3-Clause) are included both in the repository root and inside the installed CEP panel folder.

## Project structure

```text
install.bat              Automatic Windows installer
install-cuda.bat         CUDA PyTorch installation / repair for NVIDIA GPUs
requirements.txt         Runtime dependencies (PyTorch installed separately)
package.json             Pinned React/Motion/esbuild/Vite setup and UI scripts
package-lock.json        Reproducible UI dependency lockfile
ui/app.jsx               React + Motion panel presentation layer
installer/bootstrap.py   Runtime creation, verification, and panel installation
cep/
  CSXS/manifest.xml       CEP manifest
  index.html              Panel root and ordered script loading
  css/panel.css           Blue theme, responsive preview, controls
  js/cs-interface.js      Minimal CEP bridge
  js/i18n.js              Russian and English panel messages
  js/ui.js                Generated local React + Motion bundle (committed)
  js/multi-track.js       Group centroid, frame alignment, problem detection model
  js/panel.js             Preview, multi-object state, tracking queue, progress
  jsx/hostscript.jsx      Localized After Effects API and Null creation
  backend/tracker.py      Localized TAPNext++ backend and JSON output
  backend/media.py        FFmpeg preview cache and directional frame decoding
  backend/updater.py      GitHub Releases, Main/Beta, validation, safe rollback
tests/
  backend_smoke.py        Backend, ranges, and bidirectional merging
  bootstrap_smoke.py      Installer, clean dry-run, and runtime verification
  media_smoke.py          ProRes/HEVC, PNG/EXR, ranges, cache, frame accuracy
  media_panel_smoke.js    Trimmed timing and automatic codec fallback
  hostscript_smoke.js     After Effects mock and Null keyframe checks
  panel_zoom_smoke.js     Zoom, middle-button pan, and click coordinates
  panel_path_smoke.js     Installed-panel backend discovery
  i18n_smoke.js           RU/EN dictionary completeness
  updater_smoke.py        Releases, channels, legacy rollback, safe installation
  update_panel_smoke.js   Channel/rollback UI and version consistency
  panel_python_smoke.js   Python discovery, custom paths, and runtime fallback
README.md                 English documentation
README.ru.md              Russian documentation
CHANGELOG.md              Release history and known issues
LICENSE                   MIT license for this project's code
THIRD_PARTY_NOTICES.md    Third-party licenses and attribution (also in cep/)
licenses/                 Full texts of Apache-2.0, MIT, and BSD-3-Clause (also in cep/)
```

## Checks

```bash
npm install
npm run build:ui
npm audit
node --check cep/js/panel.js
node --check cep/js/i18n.js
node tests/hostscript_smoke.js
node tests/media_panel_smoke.js
node tests/panel_zoom_smoke.js
node tests/panel_path_smoke.js
node tests/panel_python_smoke.js
node tests/i18n_smoke.js
node tests/update_panel_smoke.js
node tests/multi_track_smoke.js
node tests/multi_tracking_queue_smoke.js
node tests/overlay_multi_smoke.js
node tests/ae_render_host_smoke.js
node tests/block_b_scene_panel_smoke.js
node tests/smooth_start_panel_smoke.js
./venv/Scripts/python.exe -m unittest tests/backend_smoke.py tests/bootstrap_smoke.py tests/media_smoke.py tests/updater_smoke.py tests/scene_media_smoke.py tests/smooth_start_smoke.py -v
```

The ExtendScript smoke test uses the real `tracks.json` and checks a trimmed layer, 50% scale, occlusion handling, linear keyframes, and composition-time restoration. Smoke tests complement rather than replace testing inside After Effects.

## Current limitations

- The group checkbox merges selected points into a single object card (Temporal chain or Markers mode); the old shared-centroid mode has been removed.
- **Track start smoothing:** initial warm-up jitter of TAPNext++ is softened by default via **Smooth track start** in Engine settings (first ~14 frames per pass toward a local trend, anchor frame exact); can be disabled there if raw model output is preferred.
- **Experimental feature — Rotation / Scale:** the "Markers: Position / Rotation / Scale" mode estimates rotation and scale from the relative positions of 2+ markers. It is sensitive to perspective warping, surface sliding, and marker occlusion; small inter-marker distances can amplify angle and scale jitter. Always inspect curves on the preview before creating Nulls.
- **Possible UI bugs:** the new adaptive layout was verified locally but has not been tested across all remote workstations and After Effects dock widths. If elements overlap at your panel width, please send a screenshot and the panel width.
- Time Remap and negative Time Stretch are rejected with a localized message.
- MP4/M4V use direct CEP preview only for 8-bit H.264 `yuv420p`; other codecs and timed-out frame decoding use the selected FFmpeg build.
- Numbered image sequences must be consecutive, and every frame must have the same dimensions.
- EXR currently uses basic Linear → BT.709 conversion rather than the After Effects OCIO/ACES project settings.
- The source movie or sequence must remain available at its original path.
- Update checks require access to GitHub and are performed only when the button is clicked.
