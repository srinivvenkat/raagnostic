# Models

| File | What it is | Licence |
| --- | --- | --- |
| `ftanet-carnatic.onnx` | FTA-Net trained on Carnatic singing with accompaniment: Plaja-Roglans, Nuttall, Pearson, Serra and Miron, "Repertoire-Specific Vocal Pitch Data Generation for Improved Melodic Analysis of Carnatic Music", TISMIR 2023. [Original weights](https://zenodo.org/records/13981708). Changed here: converted to ONNX, large weights stored in half precision, by `tools/convert_ftanet.py`. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `swiftf0.onnx` | [SwiftF0](https://github.com/lars76/swift-f0) by Lars Nieradzik, unchanged | MIT, in `LICENSE-SwiftF0` |

The weights `HELD` in `lib/sa.js` were learned from the Carnatic part of the [Indian Art Music Raga Recognition Dataset](https://zenodo.org/records/7278506) (CC BY 4.0) by `tools/learn_sa.py`.
