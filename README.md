# AI Point Tracker for After Effects

**[English](README.md) | [Русский](README.ru.md)**

A local CEP panel that previews the selected After Effects video layer, accepts a tracking point, runs TAPNext++, and creates a Null with frame-by-frame **Position** keyframes.

## Features

- Russian and English interface with persistent language selection.
- Automatic detection of the selected file-based video layer.
- Proportionally sized video preview limited to **512 × 512 px**, including 4K and vertical sources.
- Playback, frame slider, and ±1 frame navigation.
- Mouse-wheel zoom around the cursor (100–800%), middle-button panning, and one-click zoom reset.
- Preview and tracking restricted to the layer's trimmed `inPoint/outPoint` range.
- Forward, backward, and bidirectional tracking from the query frame.
- Chronological merging of bidirectional tracks before applying them to the Null.
- Clear model-initialization and per-frame progress states; UTF-8 Python messages.
- CUDA or CPU inference with cancellable Python processing.
- Null creation with linear Position keyframes in a single Undo group.
- Source-to-composition coordinate conversion through `sourcePointToComp()`, including animated transforms, scale, rotation, Anchor Point, and parenting.
- Occluded frames are excluded from Position keyframes.
- Blue `#1D62DB` interface theme.
- Main engine settings stay visible; custom Python and checkpoint paths are grouped in a separate submenu.
- Automatic Python and checkpoint detection with optional custom paths.

## Development installation (Windows)

1. Close After Effects.
2. Run `install-dev.bat`. It copies `cep` to the user Adobe CEP directory, links the current `venv` to the installed panel, and enables `PlayerDebugMode` for unsigned CEP extensions for the current user.
3. Start After Effects and open **Window → Extensions → AI Point Tracker**.

For manual installation, copy the contents of `cep` to:

```text
%APPDATA%\Adobe\CEP\extensions\com.aipointtracker.panel
```

If Python is not detected automatically, set its path under **Engine settings → Custom paths**.

## Usage

1. Open a composition and select one file-based video layer. If the composition contains only one eligible layer, the panel finds it automatically.
2. Click ↻ after selecting, trimming, or replacing the layer.
3. Move to the query frame and click the object. Use the wheel to zoom and hold the middle mouse button to pan.
4. Choose **Backward**, **Forward**, or **Both ways** and start tracking. Only the trimmed layer range is processed.
5. Click **Create Null with Position keyframes**.

The Null is created above the source layer and selected. The original composition time is restored.

Use **RU | EN** in the header to switch the interface language. The selection is saved locally.

## Python and checkpoints

The backend requires `torch`, `opencv`, `numpy`, and `tapnet`. Checkpoints are searched in this order:

1. Custom path in the panel settings.
2. `cep/backend/weights`.
3. `cep/weights`.
4. `weights` in the repository root.
5. `~/.cache/tapnextpp`.
6. Automatic download of the official checkpoint into the user cache.

The 512 model uses `tapnextpp_512.ckpt`; the 256 model uses `tapnextpp_256.ckpt` or `tapnextpp_ckpt.pt`.

## Updates

The **Check for updates** button reads semantic-version tags (`vX.Y.Z`) from `llriglana420/AI_Point_Tracker_AE`. When a newer tag is available, the button turns green; click it again to install the update. The updater downloads the GitHub source archive, validates the extension ID and manifest version, backs up replaced files, and restores them if installation fails.

Restart After Effects after a successful update. The `venv` junction, custom checkpoint files, and panel settings are preserved. Updates are checked only on demand; there is no background network activity.

## Project structure

```text
cep/
  CSXS/manifest.xml       CEP manifest
  index.html              Panel layout and localization attributes
  css/panel.css           Blue theme, responsive preview, controls
  js/cs-interface.js      Minimal CEP bridge
  js/i18n.js              Russian and English panel messages
  js/panel.js             Preview, navigation, Python process, progress
  jsx/hostscript.jsx      Localized After Effects API and Null creation
  backend/tracker.py      Localized TAPNext++ backend and JSON output
  backend/updater.py      GitHub update check, validation, backup, install
tests/
  backend_smoke.py        Backend, ranges, and bidirectional merging
  hostscript_smoke.js     After Effects mock and Null keyframe checks
  panel_zoom_smoke.js     Zoom, middle-button pan, and click coordinates
  panel_path_smoke.js     Installed-panel backend discovery
  i18n_smoke.js           RU/EN dictionary completeness
  updater_smoke.py        GitHub tags, package validation, safe installation
  update_panel_smoke.js   Update UI helpers and version consistency
README.md                 English documentation
README.ru.md              Russian documentation
```

## Checks

```bash
node --check cep/js/panel.js
node --check cep/js/i18n.js
node tests/hostscript_smoke.js
node tests/panel_zoom_smoke.js
node tests/panel_path_smoke.js
node tests/i18n_smoke.js
node tests/update_panel_smoke.js
./venv/Scripts/python.exe -m unittest tests/backend_smoke.py tests/updater_smoke.py -v
```

The ExtendScript smoke test uses the real `tracks.json` and checks a trimmed layer, 50% scale, occlusion handling, linear keyframes, and composition-time restoration. Smoke tests complement rather than replace testing inside After Effects.

## Current limitations

- One track/Null per run, although the backend accepts multiple points.
- Time Remap and negative Time Stretch are rejected with a localized message.
- The built-in preview requires a CEP-decodable format; H.264 MP4 is recommended. Other After Effects formats require a separate preview converter.
- The source movie must remain available at its original path; image sequences are not supported yet.
- Update checks require access to GitHub and are performed only when the button is clicked.
