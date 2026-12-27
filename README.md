# Raagnostic

Listens to Carnatic music, names the raaga, and draws the melody against the swaras. It suggests Sa, and marks held notes, oscillations (kampita) and slides (jaru).

It takes the same inputs as [Chorde](https://github.com/srinivvenkat/chorde): the microphone, another browser tab (Chrome, Edge and Opera on computers), a recording, or a built-in demo. Sound is analysed on the device and never leaves it.

## Run it

It is a static page with no build step, but it has to come from a web server:

    python3 -m http.server 8000

Then open http://localhost:8000. The microphone works on localhost or over HTTPS.

## How it works

- **Melody.** For singing with accompaniment, a neural network trained on Carnatic music (FTA-Net) picks out the voice. For one voice or instrument, SwiftF0 is used alone. SwiftF0 also draws a quick first line while listening, and refines the pitch where the two agree.
- **Sa.** Pitches that keep sounding (the drone) and the notes held steady are scored together. The three best candidates are offered. Sa can be changed, nudged by 10 cents, or hummed.
- **Raaga.** A clip is described by how long each pitch sounds, how long it is held, and which pitch follows which 0.3 seconds later, in steps of 20 cents. That is compared with 110 raagas. 40 of them were learned from recordings. The other 70 are predicted from their scale, marked "by scale", and held back a little. Because an average hides short notes, each scale is also judged by itself: which swaras are heard, missing, or only touched on the way up or down. Sa is weighed together with the raaga, unless it was set by hand. The page says so when it is not sure.
- **What sets it apart.** The page lists raagas that differ from its answer by one or two swaras, and plays the moments where those swaras are touched, so that you can decide by ear.
- **Teaching.** When a raaga is wrong or missing, name it yourself. The description of that recording (not its sound) is stored in the browser and moves that raaga's average. It can be downloaded, loaded elsewhere and forgotten, under About.
- **Movements.** A held note stays within 30 cents for at least 80 ms. An oscillation has at least four turning points of similar height. A slide goes one way. Nothing is rounded to the nearest swara.

## What has been measured

| | Result | On |
| --- | --- | --- |
| Melody pitch within 50 cents | 90% of sung frames | 35 test clips of the Saraga Carnatic Melody Synth dataset. They are synthetic, and the network was trained on the same kind, so expect less on concerts |
| First suggestion for Sa right | 77% after 1 minute, 86% after 2 | 57 clips from 19 Saraga concerts. The balance of the score was tuned on some of them |
| Sa among the three suggestions | 95% | the same clips |

| Raaga, for the 40 learned | right first 67% of the time (29 of 43), in the top three 81% | 43 clips of concerts and albums, first 90 seconds, Sa not given. Used only for testing, and to set how certain the page sounds |
| Raaga, for the 70 known by scale | right first 14% of the time (5 of 36), in the top three 25% | 36 recordings of the same kind |
| Those 70 after one or two lessons | right first 7 of 17, before 4 of 17 | the same kind, lessons from other songs in the raaga. The weight of a lesson was chosen on these |

The certainty on the page is rough: real clips it was surest of were right only about half the time.

The 40 learned: Anandabhairavi, Atana, Begada, Behag, Bhairavi, Bilahari, Devagandhari, Dhanyasi, Gaula, Harikambhoji, Husseni, Kalyani, Kamas, Kambhoji, Kanada, Kapi, Kedaragaula, Kharaharapriya, Madhyamavati, Mayamalavagaula, Mohanam, Mukhari, Natakurinji, Nattai, Pantuvarali, Purvikalyani, Ritigaula, Sahana, Sama, Sankarabharanam, Saveri, Senchurutti, Shanmukhapriya, Sindhubhairavi, Sri, Sriranjani, Surati, Todi, Varali, Yadukulakambhoji.

On the 40 raagas in turn left out of the training recordings, with Sa given, the right one came first 16% of the time and in the top three 40%, from their scale alone. Before the scale was judged by itself this was 9% and 30%.

Labels for held notes, oscillations and slides have been checked on made-up melodies only, not against a musician's markings.

## Files

`app.js` is the page, `worker.js` the analysis and `net.js` one copy of the FTA-Net model. `lib/` holds the signal processing, and `tools/` the scripts that made the models. Tests: `node --test test/*.test.mjs`.

## Licence

MIT. The models and fonts have their own licences: see [models/README.md](models/README.md), `fonts/OFL.txt` and `vendor/onnxruntime/`.
