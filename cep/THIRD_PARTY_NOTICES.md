# Third-Party Notices / Сторонние лицензии

Этот проект (**OpenTrack**, автор **anikmua**) — независимая реализация CEP-панели для Adobe After Effects. Код панели, пользовательский интерфейс, ExtendScript-хост, установщик и логика обновлений распространяются под лицензией **MIT** (см. файл `LICENSE`).

Проект использует сторонние открытые компоненты и модели перечисленные ниже. Все полные тексты соответствующих лицензий находятся в папке `licenses/`.

This project (**OpenTrack**, by **anikmua**) is an independent CEP panel for Adobe After Effects. The panel code, UI, ExtendScript host, installer, and update logic are licensed under the **MIT License** (see `LICENSE`). It uses the third-party open-source components and models listed below; full license texts are included in `licenses/`.

---

## 1. Модель и код трекинга / Tracking model and code

### TAPNet / TAPNext++
- **Правообладатель / Copyright:** Google LLC (Google DeepMind)
- **Лицензия / License:** Apache License 2.0 (`licenses/LICENSE-Apache-2.0.txt`)
- **Источник кода / Source code:** https://github.com/google-deepmind/tapnet
- **Источник весов / Model weights source:** https://storage.googleapis.com/gresearch/tapnextpp/ (512) и https://storage.googleapis.com/dm-tapnet/tapnextpp/ (256) — официальные чекпоинты Google

Важно: веса нейросети **не вшиваются в наш репозиторий и установочные архивы**. При первом запуске панель (или пользовательская команда) загружает официальный чекпоинт напрямую с серверов Google (`storage.googleapis.com`) либо использует путь к локальному чекпоинту, указанный пользователем. Python-пакет `tapnet` устанавливается `pip` напрямую из официального архива исходного кода `github.com/google-deepmind/tapnet` (закреплённый коммит `ceedd60bb9f6c9f7c74796e4445aff6c6ddf7c9b`).

Weights are **not bundled** in this repository or its release archives. They are downloaded directly from Google's official servers (or provided by the user from a local checkpoint file).

---

## 2. Python-зависимости / Python runtime dependencies

Устанавливаются автоматически в отдельное виртуальное окружение при запуске `install.bat` / `bootstrap.py` (см. `requirements.txt`):

| Компонент | Лицензия / License | Правообладатель / Copyright | Ссылка / URL | Текст лицензии |
|---|---|---|---|---|
| PyTorch (`torch`) | BSD-3-Clause | PyTorch contributors / Meta Platforms | https://github.com/pytorch/pytorch | `licenses/LICENSE-BSD-3-Clause.txt` |
| TorchVision (`torchvision`) | BSD-3-Clause | PyTorch contributors | https://github.com/pytorch/vision | `licenses/LICENSE-BSD-3-Clause.txt` |
| NumPy (`numpy`) | BSD-3-Clause | NumPy Developers | https://numpy.org | `licenses/LICENSE-BSD-3-Clause.txt` |
| OpenCV (`opencv-python`) | Apache-2.0 | OpenCV contributors | https://github.com/opencv/opencv | `licenses/LICENSE-Apache-2.0.txt` |
| imageio-ffmpeg (`imageio-ffmpeg`) | BSD-2-Clause (код обёртки) | ImageIO contributors | https://github.com/imageio/imageio-ffmpeg | `licenses/LICENSE-BSD-2-Clause.txt` |
| einops (`einops`) | MIT | Alex Rogozhnikov | https://github.com/arogozhnikov/einops | `licenses/LICENSE-MIT.txt` |

Примечания к нативным библиотекам / Notes on native binary libraries:

- **FFmpeg:** пакеты `imageio-ffmpeg` и `opencv-python` поставляются вместе с предсобранными бинарными файлами FFmpeg. Сам код FFmpeg распространяется под **LGPL-2.1-or-later** (в сборках, содержащих GPL-компоненты, — под **GPL**). Подробности и исходный код: https://ffmpeg.org/legal.html и https://github.com/ffmpeg/ffmpeg. Сборки FFmpeg не модифицируются нами.
- **CUDA-библиотеки NVIDIA:** при установке CUDA-сборки PyTorch (`+cu128`) пакеты NVIDIA (cuBLAS, cuDNN и др.) загружаются с официального индекса PyTorch и распространяются на условиях лицензий NVIDIA: https://docs.nvidia.com/cuda/eula/index.html
- **imageio-ffmpeg wrapper:** код Python-обёртки распространяется под лицензией BSD-2-Clause (`licenses/LICENSE-BSD-2-Clause.txt`).
- **Транзитивные зависимости:** дополнительные Python-пакеты, которые `pip` устанавливает автоматически по метаданным перечисленных выше библиотек (включая зависимости `tapnet`), распространяются под собственными открытыми лицензиями, указанными в их метаданных и папках `.dist-info/licenses` внутри `venv`.

---

## 3. Компоненты интерфейса / Bundled JavaScript UI libraries

Библиотеки ниже компилируются локально (`npm run build:ui`) внутрь файла `cep/js/ui.js` и поставляются вместе с панелью:

| Компонент | Лицензия / License | Правообладатель / Copyright | Ссылка / URL | Текст лицензии |
|---|---|---|---|---|
| React, ReactDOM (`react`, `react-dom` 18.3.1) | MIT | Meta Platforms, Inc. and affiliates | https://github.com/facebook/react | `licenses/LICENSE-MIT.txt` |
| Motion (`motion` 11.18.2) | MIT | Matt Perry and Motion contributors | https://github.com/motiondivision/motion | `licenses/LICENSE-MIT.txt` |

Для MIT-библиотек выше сохраняются их стандартные уведомления об авторских правах в собранном пакете и в полном тексте `licenses/LICENSE-MIT.txt` («The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software»).

---

## 4. Переносимый Python (только когда скачивается установщиком)

Если на компьютере нет подходящего Python 3.10–3.12, `installer/install-python.ps1` скачивает переносимую сборку CPython 3.12 из официального проекта **astral-sh/python-build-standalone** (https://github.com/astral-sh/python-build-standalone). Сборка CPython распространяется под лицензией **Python Software Foundation (PSF License)**, а сам загрузчик/скрипт проекта python-build-standalone — под MIT (тексты лицензий включены в архив самого дистрибутива CPython и в папку `python/`).

---

## 5. Товарные знаки / Trademarks

- Adobe, After Effects и Adobe Premiere — товарные знаки Adobe Inc. Проект является независимой разработкой и не аффилирован с Adobe.
- Google и DeepMind — товарные знаки Google LLC. Использование весов и кода TAPNext++ осуществляется по лицензии Apache-2.0 без подразумевания одобрения или партнёрства со стороны Google.
