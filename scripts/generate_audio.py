#!/usr/bin/env python3
"""
Deterministic 128 BPM Straight Melodic/Club House Beat for jp-butterflies.
15.00s exact (8 bars @ 128 BPM, 1 beat = 0.46875s, 1 bar = 1.875s), 48 kHz stereo WAV.
ZERO shuffle, ZERO 16th-note shaker chatter, ZERO hissy white-noise sweeps.
Clean modern melodic house: deep 4-on-the-floor kick, tight dry 2&4 snap, clean off-beat
open hat, rolling straight analog bassline, lush sidechained stereo synth chords, and
crystalline ping-pong melodic plucks.
"""

import os
import wave
import numpy as np

SR = 48000
BPM = 128.0
BEAT = 60.0 / BPM         # 0.46875 s
BAR = BEAT * 4.0          # 1.875 s
DURATION = BAR * 8.0      # 15.000 s exact
N = int(round(DURATION * SR))  # 720,000 samples exact


def lp_fft(x, cutoff_hz):
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    spec = np.fft.rfft(x)
    h = 1.0 / np.sqrt(1.0 + (freqs / max(cutoff_hz, 20.0)) ** 4)
    return np.fft.irfft(spec * h, n=len(x))


def hp_fft(x, cutoff_hz):
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    spec = np.fft.rfft(x)
    f_safe = np.maximum(freqs, 1.0)
    h = 1.0 / np.sqrt(1.0 + (max(cutoff_hz, 20.0) / f_safe) ** 4)
    h[0] = 0.0
    return np.fft.irfft(spec * h, n=len(x))


def bp_fft(x, f_lo, f_hi):
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    spec = np.fft.rfft(x)
    f_safe = np.maximum(freqs, 1.0)
    hp = 1.0 / np.sqrt(1.0 + (f_lo / f_safe) ** 4)
    lp = 1.0 / np.sqrt(1.0 + (freqs / f_hi) ** 4)
    h = hp * lp
    h[0] = 0.0
    return np.fft.irfft(spec * h, n=len(x))


def add_stereo(buf, start_s, sig_l, sig_r=None):
    if sig_r is None:
        sig_r = sig_l
    i0 = int(round(start_s * SR))
    if i0 >= N:
        return
    if i0 < 0:
        sig_l = sig_l[-i0:]
        sig_r = sig_r[-i0:]
        i0 = 0
    end = min(N, i0 + len(sig_l))
    length = end - i0
    if length <= 0:
        return
    buf[i0:end, 0] += sig_l[:length]
    buf[i0:end, 1] += sig_r[:length]


def synth_clean_kick(dur=0.34, punch=1.0, gain=0.88):
    """Deep, tight, clean club house 4-on-the-floor kick."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    freq = 46.0 + (128.0 * punch) * np.exp(-t * 36.0) + 38.0 * np.exp(-t * 160.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * 9.5) * (1.0 - np.exp(-t * 1100.0))
    # Subtle woody transient click (clean, no harsh fuzz)
    click = np.sin(2.0 * np.pi * 1650.0 * t) * np.exp(-t * 340.0) * 0.22 * punch
    sig = np.tanh((body * 1.40 + click) * 1.18) * gain
    return sig


def synth_tight_snap(rng, dur=0.11, gain=0.40):
    """Crisp, dry, minimal 2&4 house rim/clap snap (zero messy scatter tail)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    # Pitched crisp rim wood knock + very tight filtered snap
    rim = (
        np.sin(2.0 * np.pi * 410.0 * t * np.exp(-t * 18.0)) * np.exp(-t * 55.0) * 0.55
        + np.sin(2.0 * np.pi * 1180.0 * t) * np.exp(-t * 95.0) * 0.35
    )
    nl = bp_fft(rng.standard_normal(n), 1200.0, 4800.0) * np.exp(-t * 44.0) * 0.95
    nr = bp_fft(rng.standard_normal(n), 1200.0, 4800.0) * np.exp(-t * 44.0) * 0.95
    l = np.tanh((rim + nl * 0.72 + nr * 0.28) * 1.2) * gain
    r = np.tanh((rim + nr * 0.72 + nl * 0.28) * 1.2) * gain
    return l, r


def synth_clean_offhat(rng, dur=0.16, gain=0.17):
    """Crisp, light, straight off-beat house hi-hat (sparkling, never harsh or shuffling)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    # Smooth high-passed air tick (gentle, silky, tight)
    air_l = hp_fft(rng.standard_normal(n), 8200.0)
    air_r = hp_fft(rng.standard_normal(n), 8200.0)
    env = np.exp(-t * 19.0) * (1.0 - np.exp(-t * 900.0)) * np.clip((dur - t) / 0.02, 0.0, 1.0)
    l = (air_l * 0.75 + air_r * 0.25) * env * gain
    r = (air_r * 0.75 + air_l * 0.25) * env * gain
    return l, r


def synth_analog_bass(freq, dur=0.45, cutoff=680.0, gain=0.46):
    """Warm, rolling straight Moog/Juno-style melodic house bass."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    # Rich pure sub + warm slightly detuned saw pair
    sub = np.sin(2.0 * np.pi * freq * t)
    saw1 = 2.0 * ((freq * 0.9985 * t) % 1.0) - 1.0
    saw2 = 2.0 * ((freq * 1.0015 * t) % 1.0) - 1.0
    warm_saw = lp_fft(0.5 * (saw1 + saw2), cutoff)
    bright_pluck = lp_fft(0.5 * (saw1 + saw2), cutoff * 2.2) * np.exp(-t * 14.0)
    env = np.exp(-t * 3.8) * (1.0 - np.exp(-t * 420.0)) * np.clip((dur - t) / 0.02, 0.0, 1.0)
    sig = np.tanh((sub * 0.78 + warm_saw * 0.65 + bright_pluck * 0.45) * 1.32) * env * gain
    return sig


def synth_lush_pad_chord(freqs, dur=1.875, cutoff=1500.0, gain=0.28):
    """Warm, wide stereo analog Juno/Prophet house pad chord (breathes with sidechain pump!)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig_l = np.zeros(n)
    sig_r = np.zeros(n)

    for idx, f in enumerate(freqs):
        # Soft chorus detuning per voice for lush analog stereo width
        det = 0.0038 + 0.001 * (idx % 3)
        # Warm triangle + soft saw blend
        def osc(freq_hz):
            ph = (freq_hz * t) % 1.0
            tri = 4.0 * np.abs(ph - 0.5) - 1.0
            saw = 2.0 * ph - 1.0
            return tri * 0.55 + saw * 0.45

        sig_l += osc(f * (1.0 - det))
        sig_r += osc(f * (1.0 + det))

    sig_l = bp_fft(sig_l / len(freqs), 160.0, cutoff)
    sig_r = bp_fft(sig_r / len(freqs), 160.0, cutoff)

    env = (1.0 - np.exp(-t * 18.0)) * np.clip((dur - t) / 0.08, 0.0, 1.0)
    return sig_l * env * gain, sig_r * env * gain


def synth_melodic_pluck(freq, dur=0.42, cutoff=2800.0, gain=0.22, pan=0.0):
    """Crystalline, warm melodic house pluck (straight groove, zero harshness)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    saw1 = 2.0 * ((freq * 0.998 * t) % 1.0) - 1.0
    saw2 = 2.0 * ((freq * 1.002 * t) % 1.0) - 1.0
    sine = np.sin(2.0 * np.pi * freq * t)
    warm = lp_fft(0.5 * (saw1 + saw2), cutoff * 0.42)
    bright = lp_fft(0.5 * (saw1 + saw2), cutoff) * np.exp(-t * 18.0)
    env = np.exp(-t * 7.2) * (1.0 - np.exp(-t * 600.0)) * np.clip((dur - t) / 0.02, 0.0, 1.0)
    mono = (sine * 0.45 + warm * 0.55 + bright * 0.72) * env * gain
    l = mono * np.cos((pan + 1.0) * np.pi * 0.25)
    r = mono * np.sin((pan + 1.0) * np.pi * 0.25)
    return l, r


def synth_tonal_riser(f0, f1, dur=0.90, gain=0.18):
    """Clean melodic synth pitch-lift transition (replaces noisy white-noise swoosh!)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    u = t / dur
    freq = f0 * (f1 / f0) ** (u ** 1.3)
    ph = 2.0 * np.pi * np.cumsum(freq) / SR
    s1 = np.sin(ph) * 0.65 + np.sin(ph * 2.0) * 0.25
    s2 = np.sin(ph * 1.005) * 0.65 + np.sin(ph * 2.01) * 0.25
    env = (u ** 1.6) * np.clip((1.0 - u) / 0.05, 0.0, 1.0)
    return s1 * env * gain, s2 * env * gain


def apply_pingpong_delay(buf, delay_s, feedback=0.34, wet=0.32):
    """Clean tempo-synced dotted-8th / 8th ping-pong stereo delay for lush melodic depth."""
    d_samp = int(round(delay_s * SR))
    out = buf.copy()
    tap_l = buf[:, 0].copy()
    tap_r = buf[:, 1].copy()
    gain = wet
    for step in range(1, 5):
        shift = d_samp * step
        if shift >= N:
            break
        # Swap L/R each echo for wide stereo ping-pong
        if step % 2 == 1:
            out[shift:, 0] += tap_r[:-shift] * gain
            out[shift:, 1] += tap_l[:-shift] * gain
        else:
            out[shift:, 0] += tap_l[:-shift] * gain
            out[shift:, 1] += tap_r[:-shift] * gain
        gain *= feedback
    return out


def main():
    rng = np.random.default_rng(2026128)
    drums = np.zeros((N, 2), dtype=np.float64)
    bass_pad = np.zeros((N, 2), dtype=np.float64)
    plucks = np.zeros((N, 2), dtype=np.float64)

    # Soulful modern melodic house progression (D minor / F major):
    # Bar 0: Dm9 | Bar 1: Bbmaj7 | Bar 2: Gm9 | Bar 3: Am7
    # Bar 4: Dm9 | Bar 5: Bbmaj7 | Bar 6: Gm9 (lift!) | Bar 7: Dm11 (euphoric drop!)
    chords = [
        [293.66, 349.23, 440.00, 523.25, 659.25],  # Dm9
        [233.08, 293.66, 349.23, 440.00, 587.33],  # Bbmaj7
        [196.00, 293.66, 349.23, 440.00, 523.25],  # Gm9
        [220.00, 261.63, 329.63, 392.00, 523.25],  # Am7
        [293.66, 349.23, 440.00, 523.25, 659.25],  # Dm9
        [233.08, 293.66, 349.23, 440.00, 587.33],  # Bbmaj7
        [196.00, 293.66, 349.23, 440.00, 587.33],  # Gm9
        [293.66, 349.23, 440.00, 523.25, 659.25, 880.00],  # Dm11 drop!
    ]

    bass_roots = [73.42, 58.27, 49.00, 55.00, 73.42, 58.27, 49.00, 73.42]

    # Clean, catchy straight 8th-note melodic pluck motif (no shuffle, pure hypnotic groove!)
    # 8 eighth-note slots per bar (0..7); None = space to breathe
    melody_bars = [
        [587.33, None, 659.25, 698.46, None, 659.25, 587.33, 523.25],   # Bar 0 (Dm)
        [587.33, None, 698.46, 880.00, None, 698.46, 587.33, None],     # Bar 1 (Bb)
        [587.33, 659.25, 698.46, None, 880.00, None, 698.46, 659.25],   # Bar 2 (Gm)
        [523.25, None, 659.25, 783.99, None, 659.25, 523.25, 587.33],   # Bar 3 (Am)
        [880.00, None, 783.99, 698.46, None, 659.25, 587.33, 659.25],   # Bar 4 (Dm)
        [880.00, None, 1046.50, 880.00, None, 698.46, 587.33, None],    # Bar 5 (Bb)
        [698.46, 783.99, 880.00, 1046.50, 880.00, 1046.50, 1174.66, 1318.51],  # Bar 6 (climbing build!)
        [1174.66, None, 1046.50, 880.00, None, 698.46, 659.25, 587.33], # Bar 7 (euphoric drop!)
    ]

    kick_times = []

    for bar in range(8):
        b0 = bar * BAR

        # 1. CLEAN STRAIGHT 4-ON-THE-FLOOR HOUSE KICK (continuous across all 8 bars)
        for beat in range(4):
            kt = b0 + beat * BEAT
            punch = 1.06 if beat == 0 else 1.0
            add_stereo(drums, kt, synth_clean_kick(punch=punch, gain=0.88))
            kick_times.append(kt)

        # 2. TIGHT DRY 2 & 4 SNAP (zero noisy clap scatter, no buildup roll)
        if bar >= 1:
            for beat in (1, 3):
                sl, sr = synth_tight_snap(rng, gain=0.40 if bar >= 2 else 0.30)
                add_stereo(drums, b0 + beat * BEAT, sl, sr)

        # 3. CRISP STRAIGHT OFF-BEAT OPEN HI-HAT ONLY ("oom-TSS-oom-TSS" — ZERO 16th shuffle!)
        if bar >= 1:
            for beat in range(4):
                hl, hr = synth_clean_offhat(rng, dur=0.15, gain=0.17 if bar >= 2 else 0.13)
                add_stereo(drums, b0 + (beat + 0.5) * BEAT, hl, hr)

        # 4. STRAIGHT ROLLING ANALOG HOUSE BASSLINE (continuous warm groove)
        root = bass_roots[bar]
        bass_cut = 580.0 + bar * 75.0
        for beat in range(4):
            add_stereo(bass_pad, b0 + beat * BEAT, synth_analog_bass(root, dur=BEAT * 0.92, cutoff=bass_cut, gain=0.42))
            if bar >= 1:
                off_mult = 2.0 if (beat in (1, 3)) else 1.0
                add_stereo(bass_pad, b0 + (beat + 0.5) * BEAT, synth_analog_bass(root * off_mult, dur=BEAT * 0.48, cutoff=bass_cut * 1.15, gain=0.38))

        # 5. LUSH SIDECHAINED ANALOG PAD CHORDS (warm breathing stereo carpet)
        pad_cut = [1050.0, 1250.0, 1550.0, 1750.0, 2000.0, 2250.0, 2700.0, 3200.0][bar]
        pad_gain = [0.22, 0.25, 0.28, 0.29, 0.31, 0.32, 0.34, 0.38][bar]
        pl, pr = synth_lush_pad_chord(chords[bar], dur=BAR, cutoff=pad_cut, gain=pad_gain)
        add_stereo(bass_pad, b0, pl, pr)

        # 6. CRYSTALLINE STRAIGHT MELODIC HOUSE PLUCK LEAD (zero swing!)
        mel = melody_bars[bar]
        pluck_cut = 1900.0 + bar * 320.0
        pluck_gain = 0.18 if bar < 2 else (0.24 if bar < 7 else 0.27)
        for idx8, freq in enumerate(mel):
            if freq is None:
                continue
            pt = b0 + idx8 * (BEAT * 0.5)
            pan = -0.35 + 0.70 * ((idx8 % 4) / 3.0)
            ml, mr = synth_melodic_pluck(freq, dur=0.38, cutoff=pluck_cut, gain=pluck_gain, pan=pan)
            add_stereo(plucks, pt, ml, mr)

    # Add wide stereo tempo-synced delay on the melodic plucks (no transition SFX / risers)
    plucks_wet = apply_pingpong_delay(plucks, delay_s=BEAT * 0.75, feedback=0.36, wet=0.32)

    # 7. SIGNATURE CLEAN HOUSE SIDECHAIN PUMP ON BASS, PADS & PLUCKS
    sc_env = np.ones(N, dtype=np.float64)
    sc_len = int(0.30 * SR)
    sc_t = np.arange(sc_len) / SR
    sc_curve = 1.0 - 0.78 * np.exp(-sc_t * 12.5)
    for kt in kick_times:
        i0 = int(round(kt * SR))
        i1 = min(N, i0 + sc_len)
        L = i1 - i0
        if L > 0:
            sc_env[i0:i1] = np.minimum(sc_env[i0:i1], sc_curve[:L])

    bass_pad[:, 0] *= sc_env
    bass_pad[:, 1] *= sc_env
    # Lighter sidechain on plucks so melody stays crystal clear while still bouncing
    sc_soft = 0.45 + 0.55 * sc_env
    plucks_wet[:, 0] *= sc_soft
    plucks_wet[:, 1] *= sc_soft

    # 8. MASTER BUS MIX & CLEAN FADE OUT
    mix = drums * 0.96 + bass_pad * 0.94 + plucks_wet * 0.88

    fade_n = int(0.24 * SR)
    mix[-fade_n:, 0] *= np.linspace(1.0, 0.0, fade_n)
    mix[-fade_n:, 1] *= np.linspace(1.0, 0.0, fade_n)

    # Clean warm club mastering saturation + -1.0 dBFS peak normalize
    mix = np.tanh(mix * 1.14)
    peak = np.max(np.abs(mix))
    if peak > 1e-6:
        mix = mix * (0.89 / peak)

    pcm = np.clip(mix * 32767.0, -32768, 32767).astype(np.int16)

    out_path = "/home/artem/.t3/projects/jp-butterflies/audio/soundtrack.wav"
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

    rms = np.sqrt(np.mean(mix ** 2))
    print(f"Wrote {out_path}: {DURATION:.3f}s (8 bars @ {BPM:.0f} BPM straight melodic house), peak={np.max(np.abs(mix)):.3f}, rms={rms:.3f}")


if __name__ == "__main__":
    main()
