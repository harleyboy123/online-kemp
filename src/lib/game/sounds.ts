import type { Game } from "./rules";

export type GameSound = "swoosh" | "bell" | "womp";

export function resultSound(summary: Game["summary"], team: number | undefined): GameSound | null {
  if (!summary || team === undefined) return null;
  const benefited = summary.delta > 0 ? team === summary.team : team !== summary.team;
  return benefited ? "bell" : "womp";
}

// Construct only from a browser gesture; importing this module is SSR-safe.
export class GameAudio {
  private context: AudioContext | undefined;
  private master: GainNode | undefined;
  private muted = false;

  unlock() {
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.master = this.context.createGain();
        this.master.gain.value = this.muted ? 0 : 0.42;
        const limiter = this.context.createDynamicsCompressor();
        limiter.threshold.value = -12;
        limiter.ratio.value = 12;
        this.master.connect(limiter);
        limiter.connect(this.context.destination);
      }
      if (this.context.state === "suspended") void this.context.resume().catch(() => {});
    } catch {
      /* Audio must never interrupt gameplay on unsupported browsers. */
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.42, this.context.currentTime, 0.015);
    }
  }

  play(sound: GameSound) {
    const ctx = this.context;
    const master = this.master;
    if (!ctx || !master || this.muted || ctx.state !== "running") return;
    const start = ctx.currentTime + 0.012;
    if (sound === "swoosh") {
      const length = Math.floor(ctx.sampleRate * 0.16);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) samples[i] = Math.random() * 2 - 1;
      const source = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      source.buffer = buffer;
      filter.type = "bandpass";
      filter.Q.value = 0.75;
      filter.frequency.setValueAtTime(2200, start);
      filter.frequency.exponentialRampToValueAtTime(380, start + 0.16);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.8, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(start);
      source.stop(start + 0.17);
      source.onended = () => {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      };
      return;
    }
    const tone = (
      frequency: number,
      delay: number,
      duration: number,
      volume: number,
      end?: number,
      type: OscillatorType = "sine",
    ) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      const time = start + delay;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, time);
      if (end !== undefined)
        oscillator.frequency.exponentialRampToValueAtTime(end, time + duration);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.exponentialRampToValueAtTime(volume, time + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(time);
      oscillator.stop(time + duration + 0.02);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    };
    if (sound === "bell") {
      for (const [frequency, delay] of [
        [880, 0],
        [1174.66, 0.16],
        [1760, 0.32],
      ]) {
        if (frequency === undefined || delay === undefined) continue;
        tone(frequency, delay, 1.1, 0.28);
        tone(frequency * 2.76, delay, 0.5, 0.055);
      }
    } else {
      tone(220, 0, 0.36, 0.3, 145, "triangle");
      tone(175, 0.4, 0.65, 0.35, 75, "triangle");
      tone(110, 0.4, 0.65, 0.13, 47);
    }
  }

  dispose() {
    if (this.context) void this.context.close().catch(() => {});
    this.context = undefined;
    this.master = undefined;
  }
}
