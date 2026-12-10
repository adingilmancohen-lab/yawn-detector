// Original score generated locally with Web Audio. The transport keeps running
// through mood changes, so the harmony and percussion share a downbeat.
const CHORDS = [
  [45, 57, 60, 64, 67], // Am7
  [41, 57, 60, 64, 65], // Fmaj7
  [48, 55, 59, 60, 64], // Cmaj7
  [43, 55, 59, 62, 69], // Gadd9
];
const DANCE_CHORDS = [
  [48, 60, 64, 67, 74], // Cadd9
  [45, 60, 64, 67, 69], // Am7
  [41, 60, 64, 65, 69], // Fmaj7
  [43, 59, 62, 67, 74], // G
];
const LEAD = [3, 2, 4, 3, 1, 4, 2, 3];
const frequency = (note) => 440 * 2 ** ((note - 69) / 12);

export class RoomMusic {
  constructor(channel) {
    this.channel = channel;
    this.audio = new AudioContext();
    this.mix = this.audio.createGain();
    this.mix.gain.value = 0;
    this.mix.connect(this.audio.createDynamicsCompressor()).connect(this.audio.destination);
    this.awake = 1;
    this.activity = 0;
    this.moving = false;
    this.enabled = true;
    this.sleepUntil = -Infinity;
    this.sleepiness = 0;
    this.bpm = 78;
    this.step = 0;
    this.next = this.audio.currentTime + 0.06;

    this.noise = this.audio.createBuffer(1, this.audio.sampleRate / 5, this.audio.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    setInterval(() => this.schedule(), 30);
  }

  resume() {
    this.audio.resume().catch(console.error);
  }

  setMovement(active, activity) {
    this.activity = activity;
    if (active === this.moving) return;
    this.moving = active;
    if (active) {
      // Start the dance arrangement on a downbeat immediately.
      this.step = 0;
      this.bpm = this.danceTempo();
      this.next = this.audio.currentTime + 0.025;
      this.schedule();
    } else {
      this.step = 0;
    }
  }

  danceTempo() {
    return 92 + 52 * this.awake + 8 * this.activity;
  }

  yawn(chime) {
    const now = this.audio.currentTime;
    this.sleepUntil = now + 2;
    this.sleepiness = Math.min(0.95, Math.max(0.65, this.sleepiness + 0.18));
    if (this.enabled) {
      this.tone(64, now + 0.025, 0.55, 0.08, "sine");
      this.tone(60, now + 0.2, 0.65, 0.075, "sine");
      this.tone(57, now + 0.43, 1.1, 0.075, "triangle");
    }
    if (chime) {
      this.tone(76, now + 0.02, 0.25, 0.085, "sine", this.audio.destination);
      this.tone(69, now + 0.15, 0.4, 0.07, "sine", this.audio.destination);
    }
  }

  tone(note, at, length, volume, type, output = this.mix) {
    const osc = this.audio.createOscillator();
    const envelope = this.audio.createGain();
    osc.type = type;
    osc.frequency.value = frequency(note);
    this.play(osc, envelope, at, length, volume, output);
  }

  play(source, envelope, at, length, volume, output) {
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), at + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(envelope).connect(output);
    source.start(at);
    source.stop(at + length + 0.02);
    source.onended = () => { source.disconnect(); envelope.disconnect(); };
  }

  drums(at, step, drive, brightness) {
    if (step % 2 === 0) {
      const kick = this.audio.createOscillator();
      kick.frequency.setValueAtTime(125, at);
      kick.frequency.exponentialRampToValueAtTime(43, at + 0.11);
      this.play(kick, this.audio.createGain(), at, 0.22, 0.28 * drive, this.mix);
    }
    if (step % 2 === 1 || step % 4 === 2) {
      const noise = this.audio.createBufferSource();
      const filter = this.audio.createBiquadFilter();
      noise.buffer = this.noise;
      filter.type = "highpass";
      filter.frequency.value = step % 4 === 2 ? 1400 + 1100 * brightness : 4700 + 3300 * brightness;
      filter.connect(this.mix);
      this.play(noise, this.audio.createGain(), at, step % 4 === 2 ? 0.14 : 0.07, drive * (step % 4 === 2 ? 0.11 : 0.055), filter);
    }
  }

  schedule() {
    if (this.audio.state !== "running") return;
    const now = this.audio.currentTime;
    this.mix.gain.setTargetAtTime(this.enabled ? 0.55 : 0, now, 0.08);
    // Skip past elapsed notes after a rendering stall instead of dumping a
    // backlog of notes and beats onto the same instant.
    this.next = Math.max(this.next, now + 0.015);
    while (this.next < now + 0.15) {
      const at = this.next;
      const dancing = this.moving;
      const drowsy = !dancing && at < this.sleepUntil;
      const brightness = this.awake;
      const targetBpm = dancing ? this.danceTempo()
        : 54 + 44 * brightness * (1 - 0.35 * this.sleepiness);
      this.bpm += ((drowsy ? 58 : targetBpm) - this.bpm) * (dancing ? 0.35 : 0.42);
      if (dancing) this.sleepiness = Math.max(0, this.sleepiness - 0.04);
      const beatLength = 60 / this.bpm;
      const step = this.step % 8;
      const progression = dancing ? DANCE_CHORDS : CHORDS;
      const chord = progression[Math.floor(this.step / 8) % progression.length];
      if (this.enabled && dancing) {
        this.drums(at, step, 0.72 + 0.24 * brightness + 0.04 * this.activity, brightness);
        if ([0, 1, 3, 4, 6, 7].includes(step)) {
          const bass = chord[0] + (step === 3 || step === 7 ? 0 : -12);
          this.tone(bass, at, beatLength * 0.38, 0.18, "triangle");
        }
        if (step % 2 === 1) {
          chord.slice(1, 4).forEach((note) => this.tone(note, at, 0.14, 0.045, "triangle"));
        }
        const leadNote = chord[LEAD[step]] + 12;
        this.tone(leadNote, at, beatLength * 0.37, step % 2 === 0 ? 0.07 + 0.035 * brightness : 0.045, "triangle");
        if (brightness > 0.55 && (step === 3 || step === 7)) {
          this.tone(leadNote + 12, at + beatLength / 4, beatLength * 0.22, 0.07 * brightness, "sine");
        }
      } else if (this.enabled) {
        if (step === 0) {
          chord.slice(1).forEach((note, i) =>
            this.tone(note - (drowsy ? 12 : 0), at + i * 0.035, beatLength * 3.6, 0.036, "sine"));
        }
        if (step % 4 === 0) this.tone(chord[0] - 12, at, beatLength * 1.7, 0.11, "sine");
        if (step === 2 || step === 6 || (!drowsy && brightness > 0.65 && step % 2 === 1)) {
          const note = chord[LEAD[step]];
          this.tone(note, at, beatLength * (step % 2 ? 0.48 : 1.3), 0.04 + 0.02 * brightness, "sine");
        }
      }
      if (dancing && step % 2 === 0) {
        this.channel.postMessage({ type: "beat", at: Date.now() + (at - now) * 1000 });
      }
      this.step++;
      this.next += beatLength / 2;
    }
  }
}
