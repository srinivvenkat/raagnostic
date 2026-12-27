"""Learn how each raaga moves, and write models/raaga.bin for lib/raaga.js.

    pip install numpy scipy
    python tools/learn_raaga.py folder models/raaga.bin

folder holds the Carnatic part of the Indian Art Music Raga Recognition Dataset (features), unzipped from
https://zenodo.org/records/7278506 (CC BY 4.0): 480 recordings in 40 raagas, each with name.pitch and name.tonicFine.

A clip is described by 3,720 numbers: time on each pitch, time on each pitch held steady, and how often one pitch is
followed by another 0.3 s later (time-delayed melody surfaces, Gulati et al., ISMIR 2016). Each raaga is the average of
its clips, and clips are compared with it after discounting the ways in which clips of one raaga differ from each other
(linear discriminant analysis). A raaga without recordings gets the average predicted from its scale, by ridge
regression from the scales and averages of the 40.
"""
import json
import pathlib
import sys
from multiprocessing import Pool

import numpy as np
from scipy.ndimage import gaussian_filter

BINS = 60  # steps of 20 cents
DELAY = 30  # hundredths of a second
KEPT = 64  # directions in which clips of one raaga differ most
SEMITONE = {"S": 0, "R1": 1, "R2": 2, "G1": 2, "R3": 3, "G2": 3, "G3": 4, "M1": 5, "M2": 6, "P": 7,
            "D1": 8, "D2": 9, "N1": 9, "D3": 10, "N2": 10, "N3": 11}  # fmt: skip


def describe(cents):
    """cents above Sa every 0.01 s, nan where silent. The same as describe in lib/raaga.js."""
    heard = ~np.isnan(cents)
    step = np.floor(np.nan_to_num(cents) / 20 + 0.5).astype(int) % BINS
    pitch = np.bincount(step[heard], minlength=BINS)
    windows = np.lib.stride_tricks.sliding_window_view(cents, 10)
    held = windows[np.ptp(windows, axis=1) < 50].mean(axis=1)
    steady = np.bincount(np.floor(held / 20 + 0.5).astype(int) % BINS, minlength=BINS)
    both = heard[:-DELAY] & heard[DELAY:]
    moves = np.bincount(step[:-DELAY][both] * BINS + step[DELAY:][both], minlength=BINS**2).reshape(BINS, BINS)
    parts = [gaussian_filter(p.astype(float), 0.8, mode="wrap") for p in (pitch, steady, moves)]
    return np.concatenate([np.sqrt(p / max(p.sum(), 1)).ravel() for p in parts])


def clips(job):
    number, path = job
    rng = np.random.default_rng(number)
    rows = np.fromstring(path.read_text(), sep=" ").reshape(-1, 2)
    hop = np.median(np.diff(rows[:2000, 0]))
    at = np.round(np.arange(0, rows[-1, 0], 0.01) / hop).astype(int)
    hz = rows[np.minimum(at, len(rows) - 1), 1]
    tonic = float(path.with_suffix(".tonicFine").read_text().split()[0])
    cents = np.where(hz > 0, 1200 * np.log2(np.maximum(hz, 1) / tonic), np.nan)
    out = []
    for i in range(24):
        n = [15, 30, 60, 120][i % 4] * 100
        start = rng.integers(0, max(1, len(cents) - n))
        part = cents[start : start + n]
        if (~np.isnan(part)).sum() >= 500:
            out.append(describe(part + rng.normal(0, 8)))
    return np.array(out, "f4")


def transpose(x, k):
    """The same clips, as they would look if Sa were taken k semitones too high."""
    n = -5 * k
    moves = np.roll(x[:, 2 * BINS :].reshape(-1, BINS, BINS), (n, n), (1, 2)).reshape(len(x), -1)
    return np.concatenate([np.roll(x[:, :BINS], n, 1), np.roll(x[:, BINS : 2 * BINS], n, 1), moves], 1)


def scale(raaga):
    """Which swaras go up and down, and which steps are taken between them."""
    out = []
    steps = []
    for way in ("up", "down"):
        notes = [SEMITONE[s] for s in raaga[way].split()]
        used, taken = np.zeros(12), np.zeros((12, 12))
        used[notes] = 1
        taken[notes[:-1], notes[1:]] = 0.6
        out.append(used)
        steps.append(taken.ravel())
    return np.concatenate(out + steps)


def whole(a):
    """Rows of small whole numbers, and what to multiply each row by."""
    by = np.abs(a).max(1) / 127
    return np.round(a / by[:, None]).astype("i1"), by.astype("f4")


def learn(x, y, raagas):
    """x: clips, y: raaga of each as a place in raagas. Returns what lib/raaga.js needs."""
    centre = x.mean(0)
    known = np.unique(y)
    own = np.stack([x[y == r].mean(0) for r in known]) - centre
    spread = (x - centre - own[np.searchsorted(known, y)])[::3]
    _, size, ways = np.linalg.svd(spread / np.sqrt(len(spread)), full_matrices=False)
    noise = 0.02 / 64 + (size[KEPT:] ** 2).sum() / x.shape[1]
    amount = size[:KEPT] ** 2 / (size[:KEPT] ** 2 + noise)
    scales = np.array([scale(r) for r in raagas])
    middle = scales[known].mean(0)
    near = (scales - middle) @ (scales[known] - middle).T
    means = near @ np.linalg.solve(near[known] + 3 * np.eye(len(known)), own)
    means[known] = own
    wrong = np.stack([(transpose(x[::3], k) - centre).mean(0) for k in range(1, 12)])
    return dict(centre=centre, ways=ways[:KEPT], amount=amount, noise=noise, means=np.concatenate([means, wrong]))


if __name__ == "__main__":
    folder, target = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    raagas = json.loads((pathlib.Path(__file__).parent.parent / "lib/raagas.json").read_text())
    names = json.loads(next(folder.rglob("ragaId_to_ragaName_mapping.json")).read_text())
    place = {r["dataset"]: i for i, r in enumerate(raagas) if "dataset" in r}
    paths = sorted(folder.rglob("*.pitch"))
    with Pool() as pool:
        found = pool.map(clips, enumerate(paths), chunksize=4)
    raaga = [place[names[next(p for p in path.parts if p in names)]] for path in paths]
    model = learn(np.concatenate(found), np.repeat(raaga, [len(f) for f in found]), raagas)
    ways, ways_by = whole(model["ways"])
    means, means_by = whole(model["means"])
    head = json.dumps(dict(noise=float(model["noise"]), kept=KEPT, means=len(means))).encode()
    head += b" " * (-len(head) % 4)
    with open(target, "wb") as f:
        f.write(np.uint32(len(head)).tobytes() + head)
        for a in (model["centre"], model["amount"], ways_by, means_by):
            f.write(a.astype("<f4").tobytes())
        f.write(ways.tobytes() + means.tobytes())
    print(f"{len(paths)} recordings, {target.stat().st_size / 1e6:.2f} MB")
