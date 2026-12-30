# Models

| File | What it is | Licence |
| --- | --- | --- |
| `ftanet-carnatic.onnx` | FTA-Net trained on Carnatic singing with accompaniment: Plaja-Roglans, Nuttall, Pearson, Serra and Miron, "Repertoire-Specific Vocal Pitch Data Generation for Improved Melodic Analysis of Carnatic Music", TISMIR 2023. [Original weights](https://zenodo.org/records/13981708). Changed here: converted to ONNX, large weights stored in half precision, by `tools/convert_ftanet.py`. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `swiftf0.onnx` | [SwiftF0](https://github.com/lars76/swift-f0) by Lars Nieradzik, unchanged | MIT, in `LICENSE-SwiftF0` |
| `rmvpe-small.onnx` | RMVPE, a model of the voice's pitch in polyphonic music: Wei, Cao, Dan and Chen, Interspeech 2023, with the weights of [RVC](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI) as [exported to ONNX by Scicom](https://huggingface.co/Scicom-intl/rmvpe-onnx). Changed here by `tools/shrink_rmvpe.py`: 18 blocks that hardly mattered taken out, large weights stored in 8 bits, sound to mel bands moved to `lib/film.js` | MIT, in `LICENSE-RMVPE`, from an [original](https://github.com/Dream-High/RMVPE) under Apache 2.0, in `LICENSE-APACHE-2.0` |
| `basic-pitch.onnx` | [Basic Pitch](https://github.com/spotify/basic-pitch) by Spotify: Bittner, Bosch, Rubinstein, Meseguer-Brocal and Ewert, ICASSP 2022. Unchanged | Apache 2.0, in `LICENSE-APACHE-2.0`, with `NOTICE-Basic-Pitch` |
| `notation.onnx` | A small network that reads swaras from a melody, learned by `tools/learn_notation.py` from 35 songs (237 minutes) that [Shivkumar Kalyanaraman](https://www.shivkumar.org/music/) sings and has written down in notation. None of his recordings or pages is here | **Non-commercial**, credit Shivkumar Kalyanaraman. He allows copying his work "provided you do not use it for commercial gain, and acknowledge original authorship" |
| `notation.json` | How often each swara follows another, and how the steps follow the aarohanam and avarohanam, in 240 of his notations, in 97 raagas. The seven varnams of the test set are left out | the same |

The weights `HELD` in `lib/sa.js` were learned from the Carnatic part of the [Indian Art Music Raga Recognition Dataset](https://zenodo.org/records/7278506) (CC BY 4.0) by `tools/learn_sa.py`.

`raaga.bin` was learned from the pitch lines and tonics of the same dataset (S. Gulati, J. Serrà, K. K. Ganguli, S. Şentürk and X. Serra, "Time-Delayed Melody Surfaces for Rāga Recognition", ISMIR 2016; CC BY 4.0) by `tools/learn_raaga.py`. It holds averages and sung phrases for 40 raagas, and predictions for 70 more from the scales in `lib/raagas.json`, which follow [Karnatik](https://www.karnatik.com/ragas.shtml). No recordings from other sources were used to learn it.
