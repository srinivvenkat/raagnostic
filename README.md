# Raagnostic

Listens to Carnatic music, names the raaga, and draws the melody against the swaras. It suggests Sa, and marks held notes, oscillations (kampita) and slides (jaru).

It takes the same inputs as [Chorde](https://github.com/srinivvenkat/chorde): the microphone, another browser tab (Chrome, Edge and Opera on computers), a recording, or a built-in demo. Sound is analysed on the device and never leaves it.

Use it at https://srinivvenkat.github.io/raagnostic/ or [get the Android app](https://github.com/srinivvenkat/raagnostic/releases/latest/download/raagnostic.apk) (Android 10 or newer), which can also listen to other apps on the phone, such as YouTube. [What is new](https://github.com/srinivvenkat/raagnostic/releases/latest).

## Run it

It is a static page with no build step, but it has to come from a web server:

    python3 -m http.server 8000

Then open http://localhost:8000. The microphone works on localhost or over HTTPS.

## How it works

- **What kind of music.** One voice or instrument, Carnatic music with accompaniment, or film and light music: the page tells them apart by how many pitch classes sound together besides the two commonest (a drone leaves few, chords and a bass leave more), and by how sure the one-voice model is. It decides after 8 seconds, and checks again at 15, 30 and 60. You can also choose.
- **Melody.** For Carnatic singing with accompaniment, a neural network trained on Carnatic music (FTA-Net) picks out the voice. For one voice or instrument, SwiftF0 is used alone. SwiftF0 also draws a quick first line while listening, and refines the pitch where the two agree. FTA-Net knows only singing and falls nearly silent when a veena or violin plays alone. So stretches of 2.5 seconds in which it finds melody less than half of the time, although the music goes on, are followed as film songs are (next point).
- **Melody of film songs.** Two networks listen: RMVPE, which is strong on a voice among instruments, and Basic Pitch, which hears every pitched note. Their results are added up, with more say for the voice where one is clearly heard, and otherwise a slight preference for the higher parts. The cheapest path through that, in which leaps, starts and stops cost something, is the melody. So it follows the singer, and the leading instrument in the interludes. The larger network (16 MB) is fetched the first time film music, or such a stretch, is heard.
- **Sa.** Pitches that keep sounding (the drone) and the notes held steady are scored together. The three best candidates are offered. Sa can be changed, nudged by 10 cents, or hummed.
- **Raaga.** A clip is described by how long each pitch sounds, how long it is held, and which pitch follows which 0.3 seconds later, in steps of 20 cents. That is compared with 110 raagas. 40 of them were learned from recordings. The other 70 are predicted from their scale, marked "by scale", and held back a little. 51 of those 70 were then moved towards one to seven songs each, sung by Shivkumar Kalyanaraman, and are held back less the more songs there were. Because an average hides short notes, each scale is also judged by itself: which swaras are heard, missing, or only touched on the way up or down. Every four swaras touched in a row are compared with how the 40 raagas are sung, and for the other 70 with what their scale leads one to expect. For Abheri, Arabhi and Suddha Dhanyasi, their typical phrases are counted too. Sa is weighed together with the raaga, unless it was set by hand. The page says so when it is not sure.
- **Narrowing down.** The shares of the raagas are added up by chakra (Ri, Ga, Ma) and by parent melakarta (Dha, Ni). Picking a family you are sure of leaves only its raagas to compare.
- **Typical phrases.** Where phrases of the raaga are on file, the page plays them where it heard them, and lists those marked by musicians in Saraga and those Subbarama Dikshitar gives in Sangita Sampradaya Pradarsini (1904).
- **What sets it apart.** The page lists raagas that differ from its answer by one or two swaras, and plays the moments where those swaras are touched, so that you can decide by ear.
- **Teaching.** When a raaga is wrong or missing, name it yourself. The description of that recording (not its sound) is stored in the browser and moves that raaga's average. It can be downloaded, loaded elsewhere and forgotten, under About.
- **Notation.** A small network, trained on Shivkumar Kalyanaraman's recordings lined up with his written notations, says how likely each of the raaga's swaras is every 20 ms. The cheapest path through them, counting also how often one swara follows another in his notations and whether the aarohanam or avarohanam has that step, is then written with small letters, capitals, commas and octave dots, as Carnatic textbooks do. Only the swaras of the raaga are written, or of the closest one when it is not certain, and the page says so. A swara outside it that is held for 0.3 seconds is underlined, and named if that happens three times. Pauses divide the phrases. The tanpura that a pitch tracker follows in them is left out: soft, steady sound on Sa or Pa. With a tala chosen and its beats tapped, it is laid out in cycles with bars. Kampita, etra jaru, irakka jaru, sphurita and pratyaghata get the signs of Subbarama Dikshitar's Sangita Sampradaya Pradarsini.
- **Practice.** The recording is divided into phrases at its pauses, and long ones on a held note; they can be split, joined and trimmed. You hear a phrase and sing it back, or sing along with headphones, at full, three quarter or half speed. Your voice is moved from your Sa to that of the recording, and to its octave, and drawn over the phrase as you sing. Afterwards the take is lined up with the phrase in time (dynamic time warping, where one step of either may cover at most three of the other, so that a wrong note stays visible). If a take fits much better a few semitones away, the page offers that as your Sa. A reference can be saved in the browser with its sound, melody and phrases. Takes are not saved, and nothing is scored.
- **Raaga lookup.** For each of the 147 raagas: its scale, parent and chakra, its nearest relatives and what sets them apart, phrases, and what references say. For the 40 learned raagas it also shows how each swara is sung, held or shaken, how widely and how fast, as measured in the recordings by `tools/measure_raagas.mjs`. The page says of each point whether it was measured or comes from a reference.
- **Melodies to listen to.** The lookup makes its own sounds; no recording is played. `lib/melody.js` draws each swara from how often it follows the two before it in the recordings, and shakes it as often, as widely and as fast as was measured. Only steps found in at least a quarter of the recordings of a raaga are kept. The outline of shakes and slides follows [named examples](https://freesound.org/people/gopalkoduri/packs/9949/) by gopalkoduri on Freesound (CC BY 4.0). The rhythm is invented. For the other 107 raagas the melody only walks along the scale on plain swaras. A melody can be loaded like a recording, for instance to practice against.
- **Movements.** A held note stays within 30 cents for at least 80 ms. An oscillation has at least four turning points of similar height. A slide goes one way. Nothing is rounded to the nearest swara.

## What has been measured

| | Result | On |
| --- | --- | --- |
| Melody pitch within 50 cents | 90% of sung frames | 35 test clips of the Saraga Carnatic Melody Synth dataset. They are synthetic, and the network was trained on the same kind, so expect less on concerts |
| First suggestion for Sa right | 77% after 1 minute, 86% after 2 | 57 clips from 19 Saraga concerts. The balance of the score was tuned on some of them |
| Sa among the three suggestions | 95% | the same clips |
| Raaga, for the 40 learned | right first 74% of the time (32 of 43), in the top three 79% | 43 clips of concerts and albums, first 90 seconds, Sa not given. Used only for testing, and to set how certain the page sounds |
| Raaga, for the 70 known by scale | right first 17% of the time (6 of 36), in the top three 36% | 36 recordings of the same kind |
| Family, Sa given | chakra right first 68% (54 of 79), in the top three 97%; parent melakarta 63% and 90%; raaga 52% and 68% | the same 79 clips |
| Raaga once the right parent is picked | right first 66% (52 of 79), in the top three 87% | the same 79 clips |
| **Fresh clips** | raaga right first 47% (28 of 60), in the top three 62%; parent melakarta 57% and 77%; chakra 53% and 90%. The 40 learned: 16 of 28 first. The 70 known by scale: 12 of 32 | 60 other clips from 45 raagas, spread evenly over the raagas, first 90 seconds, Sa not given. The best guide to what to expect. Before sung phrases were compared: raaga 23 of 60, parent 32, chakra 35. How much those phrases count was chosen on the 79 clips above, not on these |
| Raaga once the right parent is picked, fresh clips | right first 67% (40 of 60), in the top three 80% | the same 60 clips |
| Those 70 after one or two lessons | right first 8 of 17, before 6 of 17 | the same kind, lessons from other songs in the raaga. The weight of a lesson was chosen on these. Measured before sung phrases were compared |
| Practice: another singer lined up with the same tala cycle | median distance between the two melodies 16 to 42 cents, once each Sa is accounted for. In 9 of 12 comparisons at least 88% of the sung phrase found its place, in the other three 36% to 72% | 6 varnam recordings in 3 raagas, two singers each, two cycles, each singer as the reference in turn. Nobody has yet practised with it and judged it by ear |
| Practice: another Sa noticed | 6 of 12, each within 15 cents, and never when Sa was right | the same comparisons, moved by 1.5 to 5 semitones. The threshold was chosen on them |
| Written swaras right and in order | 65%, and 58% without the raaga | 12 solo recordings of 3 varnams (Mohanam, Saveri, Sri) by six singers against their printed notation, with Sa given. The network learned from other songs by another singer. The settings were tuned on 16 recordings of 4 other varnams, where it gets 63% and 57%. Matching by distance alone, as before the network: 59% and 54% |
| Phrase breaks | all 57 found at pauses of half a second, 25 of 26 at a quarter, none at a tenth or less | 10 made melodies in Kalyani over a tanpura, 8 with rising phrases only. Without leaving out the tanpura, none were found. In 5 varnams this left out 3% to 5% of the melody. In the 16 varnams the notation is tuned on, the share of right swaras fell by less than one point |
| Sphurita sign | 22 marked in a minute of janta varisai, where nearly every second swara should have it. In the gamakas pack 4 marked in the two clips of it, which have many more, and none in the other 13 | A minute of Shivkumar Kalyanaraman's janta class, and 15 short clips of named gamakas in another voice. The sign's limits were set on both. In songs it is far less sure |

The certainty on the page is rough: real clips it was surest of were right only about half the time.

The 40 learned: Anandabhairavi, Atana, Begada, Behag, Bhairavi, Bilahari, Devagandhari, Dhanyasi, Gaula, Harikambhoji, Husseni, Kalyani, Kamas, Kambhoji, Kanada, Kapi, Kedaragaula, Kharaharapriya, Madhyamavati, Mayamalavagaula, Mohanam, Mukhari, Natakurinji, Nattai, Pantuvarali, Purvikalyani, Ritigaula, Sahana, Sama, Sankarabharanam, Saveri, Senchurutti, Shanmukhapriya, Sindhubhairavi, Sri, Sriranjani, Surati, Todi, Varali, Yadukulakambhoji.

### Film and light music

No film songs with a written-out melody were at hand, so these stand in for them. "Right" is the share of the melody found within 50 cents. "Before" is the page up to version 0.9.1, which took everything for Carnatic singing. Now it finds the kind of music by itself.

| | Clips | Found at all, before / now | Right, before / now | Breaks a minute, before / now |
|---|---|---|---|---|
| Karaoke pop songs with a voice (MIR-1K, Chinese) | 19 singers | 62% / 99% | 50% / 92% | 20 / 3 |
| A song and a folk dance played by bands (MedleyDB sample) | 2 | 46% / 99% | 23% / 83% | 60 / 12 |
| Orchestras (Orchset) | 57 before, 63 now | 28% / 95% | 6% / 36%, or 60% if the octave does not count | 8 / 10 |
| Carnatic singing (Saraga Carnatic Melody Synth) | 15 | 90% / 97% | 86% / 93% | 9 / 8 |

The settings were tuned on 4 or 5 of the singers, both band songs and 13 of the orchestra clips. The clips not tuned on score the same. RMVPE may have learned from MIR-1K itself, so expect less on other songs. In a singer's pauses the page now follows whatever leads, which these numbers do not count as a mistake or a success. The kind of music was right for all 21 songs of the first two rows and none of the 15 Carnatic clips was taken for film music.

Five Tamil film songs from the 1940s to 1965, one minute each, were tried afterwards, without a written melody to compare with. **All five were taken for Carnatic music**, because their arrangements are sparse and follow the voice. The page says to choose Film or light music for such songs. With that chosen, a melody is found 91% of the time instead of 68%, with 28 breaks a minute instead of 38, and the added parts are mostly interludes. Newer film songs, with chords and a bass, are not tested. This was before version 0.10.2.

**Fast instrument passages (0.10.2).** Because such songs were followed as Carnatic singing, their veena and violin passages were mostly lost. Tested on made-up fast runs over the accompaniment of a pop song, with "Carnatic" chosen: a note counts as caught if at least 40% of it is within 60 cents.

| | Notes a second | Caught, before | Caught, now |
|---|---|---|---|
| Bowed | 4 to 13 | 6 to 48% | 83 to 100% |
| Plucked | 4 and 7 | 2 to 8% | 61 to 87% |
| Plucked, an octave lower | 4 to 13 | 16 to 35% | 76 to 88% |

When the accompaniment is louder than the plucked notes, about half are still missed (14 to 69% caught). No real veena or violin recording with a written-out melody was tried. The price: in the pauses of Carnatic singers, accompaniment is now followed 36% of the time instead of 3%. On the 15 clips, half a minute each, that did not clearly help or hurt naming the raaga: of the 7 whose song has a known raaga that the page can name, 4 come first instead of 3. One right answer became less sure (81% to 54%), and one clip got another Sa and moved away from the raaga its written melody gives. That is too few and too short to settle it.

### Learning from Shivkumar Kalyanaraman's songs

111 songs in 51 of the raagas known by scale, about three minutes of each, were learned beforehand. All the clips below are by other musicians, 90 seconds long, with Sa not given. How far a raaga moves and how much it is held back were chosen on the first two sets. The third was fetched and scored once, after that, and nothing was learned from it. The numbers in the table above are from before these songs.

| Right first / in the top three | Without the songs | With them |
|---|---|---|
| The 139 clips above | 66 / 84 | 69 / 88 |
| of these, the 51 raagas (56 clips) | 15 / 27 | 25 / 32 |
| of these, the 40 learned raagas (71) | 48 / 53 | 42 / 52 |
| 102 excerpts of older concerts | 33 / 49 | 37 / 58 |
| **House concerts in Mysore, 60 songs by singers** | 21 / 34 | 26 / 36 |
| of these, the 51 raagas (23) | 3 / 9 | 7 / 11 |
| of these, the 40 learned raagas (29) | 18 / 24 | 19 / 24 |

A stretch of 89 tracks was fetched from the house concerts. In 25 of them the page found less than 15 seconds of singing, mostly in instrumental solos and older tapes, so it would not have answered. The other 4 are played on instruments. Raagas are as the uploader named them.

### Learning song by song

Pick a song whose raaga is known, play it, and the page compares its guess with the label, then learns the song either way. With Test only ticked it learns nothing, and keeps a separate count. A song moves the raaga's average and adds its phrases (every four swaras touched in a row). The say of the phrases grows as songs add up: 5,000 of them weigh as much as what was known before. Each of the 40 raagas was hidden from training in turn, then taught from whole recordings, and tried on 2 minutes of recordings not learned from:

| Songs learned | 0 | 1 | 2 | 4 | 8 |
|---|---|---|---|---|---|
| Right first, average only | 10% | 57% | 63% | 71% | 76% |
| Right first, average and phrases | 10% | 60% | 68% | 78% | 84% |
| In the top three, average and phrases | 43% | 86% | 89% | 91% | 95% |

Phrases alone deciding was much worse (5% after one song, 48% after eight), and so was learning only from the songs guessed wrong. The weight was chosen on these same recordings. 37 more raagas, with scales from Karnatik, are named only after a song in them was learned.

On the 40 raagas in turn left out of the training recordings, with Sa given, the right one came first 16% of the time and in the top three 40%, from their scale alone. Before the scale was judged by itself this was 9% and 30%.

The phrases, and Arabhi's G3 and N3 sung close to M1 and S, were chosen while looking at three clips of Abheri and three of Arabhi. With Sa given, Arabhi came 1st, 3rd and 5th, and Abheri 1st, 1st and 4th. Before, the best was 6th. This needs new recordings to be sure of.

Phrases were also tried as printed: twelve raagas of Sangita Sampradaya Pradarsini, with Subbarama Dikshitar's prayogas and sancharis. For the eight of them with recordings, printed phrases found the right one among its relatives in the same family no more often than the plain scale did (53% each), while phrases learned from other recordings did so 94% of the time. Singing hides and adds swaras that print does not show, so the printed ones are only displayed.

The varnams are the [Carnatic Varnam Dataset](https://zenodo.org/records/7726167) (Koduri and others, 2014), used only for testing. None of its varnams is in the songs the network learned from. Singers also depart from the printed page, so 100% is not possible.

Labels for held notes, oscillations and slides have been checked on made-up melodies only, not against a musician's markings. The gamaka signs in the notation were also tried on the [gamakas pack](https://freesound.org/people/gopalkoduri/packs/9949/) by gopalkoduri on Freesound (CC BY 4.0). Kampitam clips mostly get the kampita sign and jaru clips the jaru signs, but light sphuritams are missed. Nokku, kandimpu, odukkal, orikkai and vali have no sign: two clips of each in one voice are too few to learn them and check them.

### Made melodies, a check of the program against itself

`node tools/make_melodies.mjs folder` writes made melodies with the exact swaras, times and gamakas in them, so that the notation and the rest can be checked against a known answer. These scores are kept apart from those above, because the melodies come from the same recordings the raagas were learned from. A good score shows that the program is consistent, not that it is right about real singing.

| `node tools/make_melodies.mjs check`: 90 seconds each, melody and Sa given | right first | in the top three |
| --- | --- | --- |
| 40 measured raagas, 5 melodies each | 80% (159 of 200) | 93% (186 of 200) |
| 70 raagas known by scale, 5 melodies each | 45% (158 of 350) | 93% (327 of 350) |

Sri, Atana, Yadukulakambhoji and Husseni were missed every time, mostly for a close relative.

### Parent and child raagas

A raaga that has all the swaras of another and more (its parent, such as Sankarabharanam to Hamsadhwani) fits whatever is sung in the other. It now loses support when its extra swaras are hardly held: little at first, because a parent may not have reached them yet, and more as the singing goes on. Swaras only touched in a gamaka do not count as held. The strength was chosen on the recordings below.

| Real recordings, Sa not given | Raaga right first, before / after | Child called by a parent's name | Parent called by a child's name |
|---|---|---|---|
| 331 clips, the first 20 seconds | 85 / 85 | 33 / 33 | 22 / 23 |
| The same, 45 seconds | 113 / 114 | 36 / 33 | 15 / 18 |
| The same, 90 seconds | 149 / 150 | 36 / 32 | 13 / 18 |
| 162 songs by Shivkumar Kalyanaraman, up to 200 seconds, each left out of what was learned | 49 / 54 | 30 / 25 | 6 / 7 |

The gain is small, and within what chance could give. Made melodies test the rule by itself, for all 176 pairs of a seven-swara raaga and one with fewer swaras in the same melakarta, melody and Sa given. They only show that it does what it should:

| Made melodies, 176 of each | Right first, before / after |
|---|---|
| Parent that leaves its extra swaras out for 30 seconds, judged then | 41 / 39 |
| The same melody, 60 seconds | 80 / 84 |
| The same melody, 2 minutes | 88 / 90 |
| Child, 2 minutes | 99 / 127 |
| Child that brushes the swaras it lacks, in about half of its longer notes, 2 minutes | 70 / 87 |

### Instruments

28 Creative Commons and public domain recordings on the Internet Archive, mostly veena by Pushpa Srivatsan and guitar by aswinsainarain, with the raaga checked against Karnatik. 200 seconds of each, Sa not given, none used for learning. For the 25 whose raaga the page can name, set to "One voice or instrument": raaga first 17 times, in the top three 21 times. In the 40 raagas learned from recordings it is 14 of 18 and 18 of 18, in the others 3 of 7 and 3 of 7. Set to "Singing with accompaniment" it is 15 and 19 of 25, so an instrument is best read as one voice.

Learning from the 8 recordings in raagas outside the 40 changed nothing on singing (132 of 301 stretches named right before, 132 after), so they are not built in.

## Files

`app.js` is the page, `written.js` its notation, `practice.js` the practice screen, `shelf.js` the saved references, `lookup.js` the raaga lookup, `worker.js` the analysis, `net.js` one copy of the melody models and `reader.js` the network that reads swaras. `lib/` holds the signal processing, `data/` the phrases and what the lookup shows, and `tools/` the scripts that made the models and the measurements. Tests: `node --test test/*.test.mjs`.

## Licence

The code is under the [MIT License](LICENSE). These files are not MIT:

| Files | Terms |
| --- | --- |
| `data/saraga-phrases.json` | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/): **non-commercial**, credit Saraga, share changes under the same licence |
| `data/shivkumar-songs.json` | **Non-commercial**, credit Shivkumar Kalyanaraman |
| `data/shivkumar-lessons.json` | **Non-commercial**, credit Shivkumar Kalyanaraman: learned from his recordings |
| `data/lookup-measured.json` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), credit the Indian Art Music Raga Recognition Dataset |
| `models/notation.onnx`, `models/notation.json` | **Non-commercial**, credit Shivkumar Kalyanaraman: learned from his recordings and notations |
| `models/`, the rest | CC BY 4.0, MIT and Apache 2.0, see [models/README.md](models/README.md) |
| `fonts/` | SIL Open Font License 1.1, see `fonts/OFL.txt` |
| `vendor/onnxruntime/` | MIT, by Microsoft, see the notices there |

The notation works without its network, by distance alone. Where the phrases and songs come from: [data/README.md](data/README.md).
