# jp-butterflies — Production Report

## Concept
A kinetic 15.0-second square (1080×1080, 60 fps) motion-design piece featuring eight real, flash-lit macro butterfly and moth species floating diagonally across a pitch-black void filled with multicolored glowing pollen specks and short 30° diagonal dashes. Built as a deterministic 2-pass WebGL2 HyperFrames composition with 3D perspective wing-flapping, discrete stepped stutter shimmer, 30° top-left-to-bottom-right prismatic diagonal smear, RGB ghost echoes, heavy film grain, and an original **128 BPM house beat** synthesized procedurally in code.

## House Music Track (`audio/soundtrack.wav`)
Synthesized 100% deterministically in [scripts/generate_audio.py](/home/artem/.t3/projects/jp-butterflies/scripts/generate_audio.py) (48 kHz stereo, 15.00s, 8 exact bars at 128 BPM — straight melodic/club house with zero shuffle, zero 16th-note shaker chatter, and zero white-noise sweeps):
- **Clean straight 4-on-the-floor kick** driving every quarter note (`0.46875s`), with a 2-beat breath before the Bar 7 drop.
- **Tight, dry 2&4 rim/clap snap** and a **light straight off-beat open hi-hat** only (no swung 16th shuffle).
- **Rolling straight analog house bassline** (`Dm9 -> Bbmaj7 -> Gm9 -> Am7 -> Dm11`) and **lush sidechained stereo analog pad chords** pumping cleanly against the kick.
- **Crystalline straight 8th-note melodic house pluck lead** with dotted-8th stereo ping-pong delay, flowing continuously across all 8 bars with no image-switching or transition sound effects.

## Timeline (15.00s @ 128 BPM / 1 beat = 0.46875s / 1 bar = 1.875s / 900 frames)
- **0.000s – 3.750s (Bars 0–1, Act 1 — Macro Morpho Impact)**: Opens on a punchy flash-smear hit revealing a giant iridescent blue *Morpho menelaus* flapping on the 4-on-the-floor kick, with a macro scale punch on Bar 1 (`1.875s`) as the bass & 909 hats lock in.
- **3.59s – 3.91s (Diagonal Streak Wipe #1)**: 30° top-left-to-bottom-right prismatic smear wipe on Bar 2 downbeat (`3.750s`).
- **3.750s – 5.625s (Bar 2, Act 2A — Chromatic Macro Duet)**: Blazing orange Monarch + acid-lime Luna moth + sapphire Morpho dancing on the full house groove.
- **5.625s – 7.500s (Bar 3, Act 2B — RGB-Split Flash Cut)**: Hard beat-synced flash cut on Bar 3 (`5.625s`) to the ivory Giant Leopard moth, rainbow Madagascan Sunset moth, and neon Rosy Maple moth.
- **7.34s – 7.66s (Diagonal Streak Wipe #2)**: 30° prismatic smear sweep on Bar 4 downbeat (`7.500s`).
- **7.500s – 11.250s (Bars 4–5, Act 3 — Diagonal Swarm Scatter)**: 11 butterflies and moths gliding and flapping diagonally from bottom-left up to top-right across three depth planes, with a camera zoom punch on Bar 5 (`9.375s`).
- **11.09s – 11.41s (Diagonal Streak Wipe #3)**: 30° diagonal streak wipe into Bar 6 (`11.250s`).
- **11.250s – 13.125s (Bar 6, Act 4 — Full Diagonal Cluster Build)**: All 14 butterflies and moths densely clustered diagonally bottom-left to top-right, escalating with the house snare/clap buildup roll (`12.1875s – 13.125s`).
- **13.125s – 15.000s (Bar 7 — Climax House Drop & Prismatic Scatter Burst)**: Huge house drop synced to a prismatic 30° smear explosion at `13.125s` as the butterflies burst outward and scatter across the pitch-black star/pollen field through the final 4 house beats.

## Output Video & `ffprobe` Verification
- **Video path**: `/home/artem/.t3/projects/jp-butterflies/demo/jp-butterflies.mp4`
- **Resolution**: `1080×1080` (`1:1` square)
- **Frame rate**: `60 fps` (`60/1`, `900` frames)
- **Duration**: `15.018000 s` (`15.00s` video + AAC frame padding)
- **Video stream**: `h264` (`High` profile, Level 4.2, `yuv420p`, CRF 24, `~15.66 Mbps`)
- **Audio stream**: `aac` (`LC`, `48000 Hz`, `stereo` 2ch, `~204 kbps`)
- **Container**: MP4 with `+faststart` verified (`moov` at byte 36 before `mdat` at byte 25240)
- **File size**: `29,766,762 bytes` (`28.39 MiB` / `29.8 MB`, under 40 MB cap)

## Final Stills Extracted from `demo/jp-butterflies.mp4`
1. `/home/artem/.t3/projects/jp-butterflies/stills/still_01_0.10s_morpho_impact.png`
2. `/home/artem/.t3/projects/jp-butterflies/stills/still_02_1.95s_morpho_punch.png`
3. `/home/artem/.t3/projects/jp-butterflies/stills/still_03_3.75s_streak_wipe.png`
4. `/home/artem/.t3/projects/jp-butterflies/stills/still_04_4.70s_monarch_luna.png`
5. `/home/artem/.t3/projects/jp-butterflies/stills/still_05_6.55s_leopard_sunset.png`
6. `/home/artem/.t3/projects/jp-butterflies/stills/still_06_8.90s_diagonal_swarm.png`
7. `/home/artem/.t3/projects/jp-butterflies/stills/still_07_11.90s_full_cluster.png`
8. `/home/artem/.t3/projects/jp-butterflies/stills/still_08_13.15s_climax_drop.png`
9. `/home/artem/.t3/projects/jp-butterflies/stills/still_09_14.35s_scatter_settle.png`

## Nano Banana 3 Photographic Imagery
All 8 specimen plates were generated via Nano Banana 3 (`assets/candidates/*.jpg`) and matted to solid-wing RGBA PNGs via `scripts/prepare_assets.py`:
- `assets/selected/morpho_a.png` (`morpho_solo_a.jpg`)
- `assets/selected/morpho_b.png` (`morpho_solo_b.jpg`)
- `assets/selected/monarch.png` (`orange_butterfly_a.jpg`)
- `assets/selected/luna_moth.png` (`lime_moth_a.jpg`)
- `assets/selected/pale_moth.png` (`pale_moth_a.jpg`)
- `assets/selected/sunset_moth.png` (`sunset_moth_a.jpg`)
- `assets/selected/rosy_moth.png` (`rosy_moth_a.jpg`)
- `assets/selected/swallowtail.png` (`swallowtail_a.jpg`)
