#!/usr/bin/env python3
"""
Procedural Audio Synthesizer for Paper Clash: Capture the Flag.
Creates crisp, tactile papercraft & paintball .wav SFX + an upbeat acoustic
marimba/woodblock craft-room background loop with zero external dependencies.
"""

import math
import os
import wave
import numpy as np

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "audio")
os.makedirs(OUT_DIR, exist_ok=True)
SR = 22050


def save_wav(filename: str, samples: np.ndarray):
    samples = np.clip(samples, -0.98, 0.98)
    pcm = (samples * 32767.0).astype(np.int16)
    path = os.path.join(OUT_DIR, filename)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def gen_paintball_shoot():
    """Snappy pneumatic paintball marker 'THWOP-POP!' sound."""
    dur = 0.14
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(1)
    # Pneumatic pitch drop pop
    freq = 280.0 * np.exp(-t * 28.0) + 72.0
    phase = 2.0 * math.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * 26.0) * 0.72
    # Crisp air puff burst
    noise = rng.normal(0, 1, len(t))
    puff = noise * np.exp(-t * 55.0) * 0.35
    # Click transient
    click = np.sin(2.0 * math.pi * 1200.0 * t) * np.exp(-t * 140.0) * 0.25
    save_wav("sfx_shoot.wav", body + puff + click)


def gen_paint_splat():
    """Juicy wet paintball splatter impact sound."""
    dur = 0.18
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(2)
    noise = rng.normal(0, 1, len(t))
    # Simple low-pass smoothing for wet squelch
    kernel = np.exp(-np.linspace(0, 3, 11))
    kernel /= kernel.sum()
    wet = np.convolve(noise, kernel, mode="same") * np.exp(-t * 22.0) * 0.65
    bubble_f = 190.0 + 380.0 * np.exp(-t * 30.0)
    bubble = np.sin(2.0 * math.pi * np.cumsum(bubble_f) / SR) * np.exp(-t * 28.0) * 0.42
    save_wav("sfx_splat.wav", wet + bubble)


def gen_paper_dash():
    """Tactile paper-fold flutter whoosh for dash/dodge."""
    dur = 0.22
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(3)
    noise = rng.normal(0, 1, len(t))
    env = np.sin(math.pi * np.clip(t / dur, 0, 1)) ** 1.3
    flutter = 0.6 + 0.4 * np.sin(2.0 * math.pi * 42.0 * t)
    # Band-ish crisp paper crinkle
    diff = np.diff(noise, prepend=0) * 0.45 + noise * 0.35
    whoosh = diff * env * flutter * 0.55
    tone = np.sin(2.0 * math.pi * (320 + 260 * t / dur) * t) * env * 0.18
    save_wav("sfx_dash.wav", whoosh + tone)


def gen_confetti_ko():
    """Cheerful papercraft party-popper burst when tagged out."""
    dur = 0.36
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(4)
    pop = np.sin(2.0 * math.pi * (150 * np.exp(-t * 18) + 60) * t) * np.exp(-t * 18) * 0.65
    crackle = rng.normal(0, 1, len(t)) * np.exp(-t * 11.0) * 0.38
    sparkle = (
        np.sin(2.0 * math.pi * 880 * t) * 0.16
        + np.sin(2.0 * math.pi * 1175 * t) * 0.14
    ) * np.exp(-t * 14.0)
    save_wav("sfx_ko.wav", pop + crackle + sparkle)


def gen_flag_pickup():
    """Bright rising paper-chime arpeggio when grabbing a flag."""
    notes = [523.25, 659.25, 783.99, 1046.5]
    dur = 0.42
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    out = np.zeros_like(t)
    for i, freq in enumerate(notes):
        start = i * 0.065
        local_t = np.maximum(0.0, t - start)
        active = (t >= start).astype(np.float32)
        env = np.exp(-local_t * 11.0) * active
        out += (np.sin(2 * math.pi * freq * local_t) * 0.32 + np.sin(4 * math.pi * freq * local_t) * 0.08) * env
    save_wav("sfx_flag_pickup.wav", out)


def gen_flag_return():
    """Warm crisp two-note return chime."""
    notes = [659.25, 880.0]
    dur = 0.32
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    out = np.zeros_like(t)
    for i, freq in enumerate(notes):
        start = i * 0.09
        local_t = np.maximum(0.0, t - start)
        active = (t >= start).astype(np.float32)
        env = np.exp(-local_t * 10.0) * active
        out += np.sin(2 * math.pi * freq * local_t) * 0.38 * env
    save_wav("sfx_flag_return.wav", out)


def gen_flag_capture():
    """Triumphant joyful craft-band fanfare chord for capturing the flag!"""
    chord_steps = [
        (0.00, [523.25, 659.25]),
        (0.11, [659.25, 783.99]),
        (0.22, [783.99, 987.77]),
        (0.34, [523.25, 659.25, 783.99, 1046.50]),
    ]
    dur = 0.95
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    out = np.zeros_like(t)
    for start, freqs in chord_steps:
        local_t = np.maximum(0.0, t - start)
        active = (t >= start).astype(np.float32)
        decay = 4.2 if start > 0.3 else 9.0
        env = np.exp(-local_t * decay) * active
        for f in freqs:
            out += (np.sin(2 * math.pi * f * local_t) * 0.20 + np.sin(6 * math.pi * f * local_t) * 0.03) * env
    save_wav("sfx_capture.wav", out)


def gen_ui_click():
    """Tactile paper-card tap click for buttons."""
    dur = 0.06
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    click = np.sin(2 * math.pi * (680 * np.exp(-t * 35) + 220) * t) * np.exp(-t * 60) * 0.45
    save_wav("sfx_ui_click.wav", click)


def gen_bgm_loop():
    """Cheerful 8-bar marimba & woodblock tabletop diorama music loop (seamless)."""
    bpm = 118.0
    beat = 60.0 / bpm
    total_beats = 16  # 4 bars seamless loop
    dur = beat * total_beats
    n_samples = int(SR * dur)
    t = np.linspace(0, dur, n_samples, endpoint=False)
    out = np.zeros(n_samples, dtype=np.float32)

    # Playful C-major pentatonic / lydian-ish craft melody
    melody = [
        (0.0, 523.25), (0.5, 659.25), (1.0, 783.99), (1.5, 659.25),
        (2.0, 880.00), (2.5, 783.99), (3.0, 659.25), (3.5, 587.33),
        (4.0, 523.25), (4.5, 587.33), (5.0, 659.25), (5.5, 783.99),
        (6.0, 659.25), (7.0, 587.33),
        (8.0, 523.25), (8.5, 659.25), (9.0, 783.99), (9.5, 1046.50),
        (10.0, 880.00), (10.5, 783.99), (11.0, 659.25), (11.5, 783.99),
        (12.0, 659.25), (12.5, 587.33), (13.0, 523.25), (13.5, 587.33),
        (14.0, 659.25), (15.0, 523.25),
    ]
    bass = [
        (0.0, 130.81), (2.0, 196.00), (4.0, 146.83), (6.0, 196.00),
        (8.0, 130.81), (10.0, 164.81), (12.0, 174.61), (14.0, 196.00),
    ]

    def add_marimba(start_beat, freq, amp=0.14, decay=8.5):
        s_idx = int(start_beat * beat * SR)
        length = min(int(0.55 * SR), n_samples - s_idx)
        if length <= 0:
            return
        lt = np.linspace(0, length / SR, length, endpoint=False)
        env = (1.0 - np.exp(-lt * 160.0)) * np.exp(-lt * decay)
        tone = (np.sin(2 * math.pi * freq * lt) + 0.18 * np.sin(2 * math.pi * freq * 3.98 * lt) * np.exp(-lt * 18.0))
        out[s_idx:s_idx + length] += tone * env * amp

    for b, f in melody:
        add_marimba(b, f, amp=0.13, decay=7.5)
    for b, f in bass:
        add_marimba(b, f, amp=0.17, decay=4.5)

    # Light woodblock groove on offbeats
    for b in range(total_beats * 2):
        if b % 2 == 1:
            add_marimba(b * 0.5, 920.0 if (b % 4 == 1) else 1120.0, amp=0.045, decay=38.0)

    save_wav("bgm_craft_loop.wav", out)


if __name__ == "__main__":
    gen_paintball_shoot()
    gen_paint_splat()
    gen_paper_dash()
    gen_confetti_ko()
    gen_flag_pickup()
    gen_flag_return()
    gen_flag_capture()
    gen_ui_click()
    gen_bgm_loop()
    print("All procedural audio assets generated successfully!")
