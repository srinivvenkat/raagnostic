# Raagnostic

Listens to Carnatic music and draws its melody against the swaras. It suggests Sa, and marks held notes, oscillations (kampita) and slides (jaru). It does not name the raaga yet.

It takes the same inputs as [Chorde](https://github.com/srinivvenkat/chorde): the microphone, another browser tab (Chrome, Edge and Opera on computers), a recording, or a built-in demo. Sound is analysed on the device and never leaves it.

## Run it

It is a static page with no build step, but it has to come from a web server:

    python3 -m http.server 8000

Then open http://localhost:8000. The microphone works on localhost or over HTTPS.

## How it works

- **Melody.** For singing with accompaniment, a neural network trained on Carnatic music (FTA-Net) picks out the voice. For one voice or instrument, SwiftF0 is used alone. SwiftF0 also draws a quick first line while listening, and refines the pitch where the two agree.
- **Sa.** Pitches that keep sounding (the drone) and the notes held steady are scored together. The three best candidates are offered. Sa can be changed, nudged by 10 cents, or hummed.
- **Movements.** A held note stays within 30 cents for at least 80 ms. An oscillation has at least four turning points of similar height. A slide goes one way. Nothing is rounded to the nearest swara.

## What has been measured

| | Result | On |
| --- | --- | --- |
| Melody pitch within 50 cents | 90% of sung frames | 35 test clips of the Saraga Carnatic Melody Synth dataset. They are synthetic, and the network was trained on the same kind, so expect less on concerts |
| First suggestion for Sa right | 77% after 1 minute, 86% after 2 | 57 clips from 19 Saraga concerts. The balance of the score was tuned on some of them |
| Sa among the three suggestions | 95% | the same clips |

Labels for held notes, oscillations and slides have been checked on made-up melodies only, not against a musician's markings.

## Files

`app.js` is the page, `worker.js` the analysis and `net.js` one copy of the FTA-Net model. `lib/` holds the signal processing, and `tools/` the scripts that made the models. Tests: `node --test test/notes.test.mjs`.

## Licence

MIT. The models and fonts have their own licences: see [models/README.md](models/README.md), `fonts/OFL.txt` and `vendor/onnxruntime/`.
