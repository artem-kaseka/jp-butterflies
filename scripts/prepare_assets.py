#!/usr/bin/env python3
"""
Convert Nano Banana 3 flash-on-black specimen JPGs into clean, solid-wing RGBA PNGs.
Uses border-seeded flood-fill so interior black wing veins/borders stay 100% opaque
while the exterior pitch-black void becomes transparently matted with clean anti-aliased edges.
"""

import os
import subprocess
import numpy as np
from collections import deque

CAND_DIR = "/home/artem/.t3/projects/jp-butterflies/assets/candidates"
OUT_DIR = "/home/artem/.t3/projects/jp-butterflies/assets/selected"


def load_rgb(path):
    probe = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height", "-of", "csv=p=0", path
        ],
        text=True,
    ).strip()
    w, h = map(int, probe.split(","))
    raw = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    )
    return np.frombuffer(raw, dtype=np.uint8).reshape((h, w, 3)).copy()


def save_rgba(arr, path):
    h, w, _ = arr.shape
    os.makedirs(os.path.dirname(path), exist_ok=True)
    proc = subprocess.Popen(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}", "-i", "-",
            "-frames:v", "1", path
        ],
        stdin=subprocess.PIPE,
    )
    proc.communicate(arr.tobytes())
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg failed writing {path}")


def border_flood_bg(is_dark):
    """Fast vectorized iterative flood-fill from image edges on a boolean dark mask."""
    h, w = is_dark.shape
    bg = np.zeros((h, w), dtype=bool)
    # Seed edges
    bg[0, :] = is_dark[0, :]
    bg[-1, :] = is_dark[-1, :]
    bg[:, 0] = is_dark[:, 0]
    bg[:, -1] = is_dark[:, -1]

    # Fast BFS using python deque over packed indices is ~0.35s for 1M pixels,
    # OR iterative dilation on 4x downsampled + full-res refinement.
    # Let's do clean exact BFS on flat array (very fast for ~450k bg pixels).
    flat_dark = is_dark.ravel()
    flat_bg = bg.ravel()
    q = deque(np.flatnonzero(flat_bg).tolist())
    size = h * w
    while q:
        idx = q.popleft()
        x = idx % w
        # Left
        if x > 0:
            n = idx - 1
            if flat_dark[n] and not flat_bg[n]:
                flat_bg[n] = True
                q.append(n)
        # Right
        if x + 1 < w:
            n = idx + 1
            if flat_dark[n] and not flat_bg[n]:
                flat_bg[n] = True
                q.append(n)
        # Up
        if idx >= w:
            n = idx - w
            if flat_dark[n] and not flat_bg[n]:
                flat_bg[n] = True
                q.append(n)
        # Down
        if idx + w < size:
            n = idx + w
            if flat_dark[n] and not flat_bg[n]:
                flat_bg[n] = True
                q.append(n)

    return flat_bg.reshape((h, w))


def dilate1(mask):
    out = mask.copy()
    out[1:, :] |= mask[:-1, :]
    out[:-1, :] |= mask[1:, :]
    out[:, 1:] |= mask[:, :-1]
    out[:, :-1] |= mask[:, 1:]
    return out


def process_specimen(src_name, dst_name, thresh=14):
    src = os.path.join(CAND_DIR, src_name)
    dst = os.path.join(OUT_DIR, dst_name)
    rgb = load_rgb(src)
    maxc = rgb.max(axis=2)

    # Identify exterior pitch-black void via border-seeded flood fill
    is_dark = maxc <= thresh
    bg = border_flood_bg(is_dark)

    # Soft 2-pixel transition zone right along the exterior boundary only
    edge1 = dilate1(bg) & (~bg)
    edge2 = dilate1(edge1) & (~bg) & (~edge1)

    alpha = np.full(maxc.shape, 255, dtype=np.float32)
    alpha[bg] = 0.0
    # Smooth anti-aliased ramp on boundary pixels proportional to luminance
    alpha[edge1] = np.clip((maxc[edge1].astype(np.float32) - 4.0) / 28.0, 0.0, 1.0) * 255.0
    alpha[edge2] = np.clip((maxc[edge2].astype(np.float32) - 2.0) / 14.0, 0.35, 1.0) * 255.0

    # Slight 3x3 box soften strictly on the 2px boundary ring
    a_pad = np.pad(alpha, 1, mode="edge")
    a_blur = (
        a_pad[:-2, :-2] + a_pad[:-2, 1:-1] + a_pad[:-2, 2:]
        + a_pad[1:-1, :-2] + a_pad[1:-1, 1:-1] * 2.0 + a_pad[1:-1, 2:]
        + a_pad[2:, :-2] + a_pad[2:, 1:-1] + a_pad[2:, 2:]
    ) / 10.0
    ring = edge1 | edge2
    alpha[ring] = a_blur[ring]

    rgba = np.dstack([rgb, np.clip(alpha, 0, 255).astype(np.uint8)])
    save_rgba(rgba, dst)
    fg_pct = 100.0 * (1.0 - bg.mean())
    print(f"Prepared {dst_name}: fg={fg_pct:.1f}%, shape={rgba.shape}")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    mapping = [
        ("morpho_solo_a.jpg", "morpho_a.png", 14),
        ("morpho_solo_b.jpg", "morpho_b.png", 14),
        ("orange_butterfly_a.jpg", "monarch.png", 14),
        ("lime_moth_a.jpg", "luna_moth.png", 14),
        ("pale_moth_a.jpg", "pale_moth.png", 14),
        ("sunset_moth_a.jpg", "sunset_moth.png", 14),
        ("rosy_moth_a.jpg", "rosy_moth.png", 14),
        ("swallowtail_a.jpg", "swallowtail.png", 14),
    ]
    for src, dst, th in mapping:
        if os.path.exists(os.path.join(CAND_DIR, src)):
            process_specimen(src, dst, th)
        else:
            print(f"Skipping missing {src}")


if __name__ == "__main__":
    main()
