/**
 * Pure Web Audio API procedural holiday soundscape.
 * Zero external audio assets needed — gentle celesta/music-box chimes,
 * gift wiggle rattle, and sparkling unwrap chords.
 */
export class Soundscape {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.ambientTimer = null;
    this.noteIdx = 0;
    // Gentle winter lullaby pentatonic/lydian celesta motif (Hz)
    this.melody = [
      523.25, 659.25, 783.99, 987.77, 783.99, 659.25,
      587.33, 739.99, 880.00, 1174.66, 880.00, 739.99,
      493.88, 659.25, 783.99, 1046.50, 987.77, 783.99,
    ];
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.ensureContext();
      this.playSparkle();
      this.startAmbient();
    } else {
      this.stopAmbient();
    }
    return this.enabled;
  }

  startAmbient() {
    this.stopAmbient();
    const tick = () => {
      if (!this.enabled) return;
      const freq = this.melody[this.noteIdx % this.melody.length];
      this.noteIdx += 1;
      this.playBell(freq, 0.032, 2.4);
      const jitter = 820 + Math.random() * 520;
      this.ambientTimer = setTimeout(tick, jitter);
    };
    this.ambientTimer = setTimeout(tick, 900);
  }

  stopAmbient() {
    if (this.ambientTimer) {
      clearTimeout(this.ambientTimer);
      this.ambientTimer = null;
    }
  }

  playBell(freq, volume = 0.08, duration = 1.6, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overtoneGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.0, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    overtoneGain.gain.setValueAtTime(0.0001, now);
    overtoneGain.gain.exponentialRampToValueAtTime(volume * 0.22, now + 0.012);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.45);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
  }

  playSparkle() {
    if (!this.enabled) return;
    const notes = [659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, i) => this.playBell(f, 0.055, 1.3, i * 0.075));
  }

  playRattle() {
    if (!this.enabled) return;
    this.playBell(440, 0.045, 0.35, 0);
    this.playBell(523.25, 0.04, 0.35, 0.08);
  }

  playPlaceGift() {
    if (!this.enabled) return;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1567.98];
    chord.forEach((f, i) => this.playBell(f, 0.065, 1.9, i * 0.085));
  }

  playUnwrap() {
    if (!this.enabled) return;
    const arp = [587.33, 739.99, 880, 1174.66, 1479.98, 1760];
    arp.forEach((f, i) => this.playBell(f, 0.07, 2.2, i * 0.065));
  }

  playSoftClick() {
    if (!this.enabled) return;
    this.playBell(880, 0.025, 0.25, 0);
  }

  playElfDelivery() {
    if (!this.enabled) return;
    // Playful elf trotting bells + magical placement chord
    const trot = [659.25, 783.99, 880, 1046.5, 987.77, 1318.51];
    trot.forEach((f, i) => this.playBell(f, 0.052, 0.75, i * 0.14));
  }

  playTreeNote(normY = 0.5) {
    if (!this.enabled) return;
    // Pentatonic-lydian winter harp scale mapped cleanly from low boughs -> crown spire
    const scale = [392.0, 440.0, 493.88, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const idx = Math.max(0, Math.min(scale.length - 1, Math.floor(normY * scale.length)));
    this.playBell(scale[idx], 0.068, 1.5, 0);
    this.playBell(scale[Math.min(scale.length - 1, idx + 2)], 0.032, 1.2, 0.06);
  }

  stopSong() {
    if (this.songTimers) {
      this.songTimers.forEach((t) => clearTimeout(t));
      this.songTimers = [];
    }
    this.activeSongId = null;
  }

  playSong(songId, onEnd = null) {
    this.stopSong();
    this.ensureContext();
    this.activeSongId = songId;
    this.songTimers = [];

    const songs = {
      jingle_bells: [
        [659.25, 0.26], [659.25, 0.26], [659.25, 0.52],
        [659.25, 0.26], [659.25, 0.26], [659.25, 0.52],
        [659.25, 0.26], [783.99, 0.26], [523.25, 0.36], [587.33, 0.18], [659.25, 0.8],
        [698.46, 0.26], [698.46, 0.26], [698.46, 0.36], [698.46, 0.18],
        [698.46, 0.26], [659.25, 0.26], [659.25, 0.26], [659.25, 0.26],
        [783.99, 0.26], [783.99, 0.26], [698.46, 0.26], [587.33, 0.26], [523.25, 0.9],
      ],
      silent_night: [
        [392.0, 0.52], [440.0, 0.22], [392.0, 0.38], [329.63, 0.95],
        [392.0, 0.52], [440.0, 0.22], [392.0, 0.38], [329.63, 0.95],
        [587.33, 0.65], [587.33, 0.36], [493.88, 0.95],
        [523.25, 0.65], [523.25, 0.36], [392.0, 1.05],
      ],
      winter_waltz: [
        [523.25, 0.38], [659.25, 0.38], [783.99, 0.38],
        [987.77, 0.55], [880.0, 0.35], [783.99, 0.55],
        [698.46, 0.38], [880.0, 0.38], [1046.5, 0.55],
        [987.77, 0.38], [783.99, 0.38], [659.25, 0.6],
        [587.33, 0.38], [739.99, 0.38], [880.0, 0.38], [1046.5, 0.95],
      ],
    };

    const seq = songs[songId] || songs.jingle_bells;
    let cursorMs = 40;
    seq.forEach(([freq, dur]) => {
      const timer = setTimeout(() => {
        if (this.activeSongId !== songId) return;
        this.playBell(freq, 0.085, dur * 2.1, 0);
      }, cursorMs);
      this.songTimers.push(timer);
      cursorMs += Math.round(dur * 1000);
    });

    const endTimer = setTimeout(() => {
      if (this.activeSongId === songId) {
        this.activeSongId = null;
        if (onEnd) onEnd();
      }
    }, cursorMs + 450);
    this.songTimers.push(endTimer);
  }
}

