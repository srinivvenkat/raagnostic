"""Learn how held notes lie around Sa: the HELD weights in lib/sa.js.

    pip install numpy scipy
    python tools/learn_sa.py folder

folder holds the Carnatic features of the Indian Art Music Raga Recognition Dataset (https://zenodo.org/records/7278506,
CC BY 4.0): pairs of name.pitch (time and Hz on every line) and name.tonicFine (Sa in Hz). 200 recordings were used.
"""
import pathlib
import sys

import numpy as np
from scipy.optimize import minimize

BINS = 120  # pitch classes, in steps of 10 cents
SECONDS = 100


def steady_time(hz, hop):
    """Time on steady notes by pitch class. The same rule as steadyTime in lib/sa.js."""
    n = max(3, round(0.1 / hop))
    cents = np.where(hz > 0, 1200 * np.log2(np.maximum(hz, 1e-9) / 55), np.nan)
    if len(cents) < n:
        return np.zeros(BINS)
    windows = np.lib.stride_tricks.sliding_window_view(cents, n)
    held = windows[np.ptp(windows, axis=1) < 50].mean(axis=1)
    return np.bincount(np.round(held / 10).astype(int) % BINS, minlength=BINS).astype(float)


def smooth_root(h):
    bell = np.exp(-0.5 * (np.arange(-6, 7) / 2) ** 2)
    padded = np.concatenate([h[-6:], h, h[:6]]) / h.sum()
    return np.sqrt(np.convolve(padded, bell / bell.sum(), "valid"))


def loss(w, seen, target):
    score = seen @ w
    score -= score.max(1, keepdims=True)
    p = np.exp(score)
    p /= p.sum(1, keepdims=True)
    value = -(target * np.log(p + 1e-12)).sum() / len(seen) + 1e-4 * w @ w
    return value, -np.einsum("nc,ncl->l", target - p, seen) / len(seen) + 2e-4 * w


def fit(seen, sa):
    target = np.zeros(seen.shape[:2])
    for q in (-1, 0, 1):
        target[np.arange(len(sa)), (sa + q) % BINS] = 1 / 3
    return minimize(loss, np.zeros(12), args=(seen, target), jac=True).x


def right(w, seen, sa):
    return (np.abs(((seen @ w).argmax(1) - sa + 60) % BINS - 60) <= 5).mean()


rng = np.random.default_rng(0)
seen, sa = [], []
for path in sorted(pathlib.Path(sys.argv[1]).rglob("*.pitch")):
    rows = np.loadtxt(path)
    hop = np.median(np.diff(rows[:, 0]))
    n = int(SECONDS / hop)
    start = rng.integers(0, max(1, len(rows) - n))
    h = steady_time(rows[start : start + n, 1], hop)
    if h.sum():
        root = smooth_root(h)
        seen.append(np.stack([np.roll(root, -10 * k) for k in range(12)], -1))
        tonic = float(path.with_suffix(".tonicFine").read_text().split()[0])
        sa.append(round(120 * np.log2(tonic / 55)) % BINS)
seen, sa = np.array(seen), np.array(sa)
half = np.arange(len(sa)) % 2 == 0
print(f"{len(sa)} recordings; Sa right in {right(fit(seen[half], sa[half]), seen[~half], sa[~half]):.0%} of the half not learned from")
print("HELD =", np.round(fit(seen, sa), 1).tolist())
