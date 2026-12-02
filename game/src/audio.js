// Every sound is synthesized live with WebAudio — no audio files. An
// engine hum that follows the speed, a skid, a thud, countdown beeps and
// a light menu arpeggio. Everything is guarded: with no audio device, or
// before the first gesture, the game simply stays silent.

export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;
  let musicTimer = 0;
  let musicStep = 0;

  // A minor-pentatonic loop for the menu, in Hz (A minor).
  const MELODY = [220, 261.63, 329.63, 392, 329.63, 261.63, 220, 196];
  const BASS = [110, 110, 130.81, 98];

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      const master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineGain.connect(master);
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineOsc.connect(engineGain);
      engineOsc2 = context.createOscillator();
      engineOsc2.type = 'square';
      engineOsc2.frequency.value = 82;
      const g2 = context.createGain();
      g2.gain.value = 0.4;
      engineOsc2.connect(g2);
      g2.connect(engineGain);
      engineOsc.start();
      engineOsc2.start();
      // Skid: looped noise through a band-pass filter.
      const length = context.sampleRate * 1;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      skidGain = context.createGain();
      skidGain.gain.value = 0;
      noise.connect(filter);
      filter.connect(skidGain);
      skidGain.connect(master);
      noise.start();
      audio._master = master;
    } catch {
      context = null;
      return false;
    }
    return true;
  }

  function beep(freq, duration, volume, when = 0) {
    if (!context || muted) return;
    try {
      const t = context.currentTime + when;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      osc.connect(gain);
      gain.connect(audio._master);
      osc.start(t);
      osc.stop(t + duration + 0.05);
    } catch {
      // A beep that fails is silence, never a crash.
    }
  }

  function thud(volume) {
    if (!context || muted) return;
    try {
      const t = context.currentTime;
      const length = context.sampleRate * 0.18;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = context.createBufferSource();
      src.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      const gain = context.createGain();
      gain.gain.value = volume;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(audio._master);
      src.start(t);
    } catch {
      // Silence on failure.
    }
  }

  const audio = {
    _master: null,
    /** Call from any user gesture; browsers need one before sound plays. */
    unlock() {
      if (ensure() && context && context.state === 'suspended') {
        context.resume().catch(() => {});
      }
    },
    toggleMute() {
      muted = !muted;
      if (audio._master) audio._master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() {
      return muted;
    },
    /** Engine pitch and skid follow the car, every frame. */
    engine(speedRatio, throttle, drifting, racing) {
      if (!context || muted) return;
      try {
        const target = racing ? 0.05 + speedRatio * 0.1 + (throttle ? 0.03 : 0) : 0;
        engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
        const freq = 52 + speedRatio * 175;
        engineOsc.frequency.setTargetAtTime(freq, context.currentTime, 0.06);
        engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, context.currentTime, 0.06);
        skidGain.gain.setTargetAtTime(drifting ? 0.05 : 0, context.currentTime, 0.05);
      } catch {
        // Silence on failure.
      }
    },
    countBeep() {
      beep(440, 0.16, 0.35);
    },
    goBeep() {
      beep(880, 0.4, 0.4);
      beep(1320, 0.3, 0.2, 0.02);
    },
    lapBeep() {
      beep(660, 0.12, 0.3);
      beep(990, 0.2, 0.3, 0.1);
    },
    wallHit(hard) {
      thud(hard ? 0.7 : 0.35);
      beep(90, 0.12, 0.3);
    },
    bump() {
      thud(0.45);
    },
    finish() {
      beep(523.25, 0.18, 0.35);
      beep(659.25, 0.18, 0.35, 0.16);
      beep(783.99, 0.18, 0.35, 0.32);
      beep(1046.5, 0.45, 0.4, 0.48);
    },
    /** One pluck of the menu melody; the loop calls it on a beat. */
    musicTick(dt, onMenu) {
      if (!context || muted || !onMenu) return;
      musicTimer -= dt;
      if (musicTimer > 0) return;
      musicTimer = 0.24;
      const note = MELODY[musicStep % MELODY.length];
      const bass = BASS[Math.floor(musicStep / 2) % BASS.length];
      musicStep += 1;
      beep(note, 0.22, 0.12);
      if (musicStep % 2 === 0) beep(bass, 0.4, 0.1);
    },
  };
  return audio;
}
