#!/usr/bin/env python3


import argparse
import json
from pathlib import Path

import cv2
import numpy as np
import torch

CKPT_URLS = {
    256: "https://storage.googleapis.com/dm-tapnet/tapnextpp/tapnextpp_ckpt.pt",
    512: "https://storage.googleapis.com/gresearch/tapnextpp/tapnextpp_512.ckpt",
}


def load_checkpoint(res: int, ckpt_path: str | None) -> str:
    if ckpt_path:
        return ckpt_path
    import urllib.request

    cache = Path.home() / ".cache" / "tapnextpp"
    cache.mkdir(parents=True, exist_ok=True)
    dst = cache / f"tapnextpp_{res}.ckpt"
    if not dst.exists():
        print(f"Скачиваю чекпоинт {res}x{res}: {CKPT_URLS[res]}")
        urllib.request.urlretrieve(CKPT_URLS[res], dst)
    return str(dst)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True)
    ap.add_argument("--points", required=True,
                    help='"x,y;x,y;..." в пикселях исходного видео на стартовом кадре')
    ap.add_argument("--res", type=int, default=512, choices=[256, 512])
    ap.add_argument("--out", default="tracked.mp4")
    ap.add_argument("--json-out", default=None, help="куда сохранить треки (JSON)")
    ap.add_argument("--start-frame", type=int, default=0)
    ap.add_argument("--checkpoint", default=None)
    ap.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    args = ap.parse_args()

    from tapnet.tapnextpp.votsp2026.model import TAPNextPP

    ckpt = load_checkpoint(args.res, args.checkpoint)
    model = TAPNextPP.from_checkpoint(ckpt, device=args.device,
                                      input_resolution=args.res)

    cap = cv2.VideoCapture(args.video)
    if not cap.isOpened():
        raise RuntimeError(f"Не могу открыть видео: {args.video}")

    pts = np.array([[float(v) for v in token.split(",")]
                    for token in args.points.split(";")], dtype=np.float32)

    tracks, visibles = [], []
    n_pts = len(pts)
    colors = np.random.default_rng(0).integers(0, 255, (n_pts, 3)).tolist()

    W = H = None
    state = None
    idx = -1
    hist = [[] for _ in range(n_pts)]
    writer = None

    while True:
        ok, frame = cap.read()  # BGR uint8
        if not ok:
            break
        idx += 1
        if idx < args.start_frame:
            continue
        if W is None:
            H, W = frame.shape[:2]
            fourcc = cv2.VideoWriter_fourcc(*"mp4v")
            writer = cv2.VideoWriter(args.out, fourcc, 25, (W, H))
            if not writer.isOpened():
                raise RuntimeError(f"Не могу создать выходное видео: {args.out}")

        if state is None:
            pos, vis, state = model.track_frame(frame, pts)  # запросные точки
        else:
            pos, vis, state = model.track_frame(frame, state=state)
        tracks.append(pos.copy())
        visibles.append(vis.copy())

        # --- отрисовка ---
        for n in range(n_pts):
            xi, yi = int(round(pos[n, 0])), int(round(pos[n, 1]))
            if not vis[n]:  # окклюзия — красный кружок
                if 0 <= xi < W and 0 <= yi < H:
                    cv2.circle(frame, (xi, yi), 5, (0, 0, 255), 2)
                continue
            hist[n].append((xi, yi))
            if len(hist[n]) > 30:
                hist[n].pop(0)
            for (x1, y1), (x2, y2) in zip(hist[n][:-1], hist[n][1:]):
                cv2.line(frame, (x1, y1), (x2, y2), colors[n], 2)
            if 0 <= xi < W and 0 <= yi < H:
                cv2.circle(frame, (xi, yi), 4, colors[n], -1)
                cv2.circle(frame, (xi, yi), 6, (255, 255, 255), 1)
        writer.write(frame)

    cap.release()
    if writer:
        writer.release()
    if not tracks:
        raise RuntimeError("Видео не содержит кадров (проверьте --start-frame)")

    tracks = np.stack(tracks)      # [T, N, 2] в пикселях исходного видео
    visibles = np.stack(visibles)  # [T, N]

    if args.json_out:
        payload = {
            "resolution": [W, H],
            "start_frame": args.start_frame,
            "points": args.points,
            "tracks": [
                {"point": n,
                 "positions": [[float(tracks[i, n, 0]), float(tracks[i, n, 1])]
                               for i in range(tracks.shape[0])],
                 "occluded": [bool(v) for v in ~visibles[:, n]]}
                for n in range(n_pts)
            ],
        }
        Path(args.json_out).write_text(json.dumps(payload))
        print(f"Треки сохранены: {args.json_out}")

    print(f"Готово: {args.out}  (трекинг с кадра {args.start_frame}, точек: {n_pts})")
    print(f"Кадр 0: {tracks[0].tolist()}")


if __name__ == "__main__":
    main()
