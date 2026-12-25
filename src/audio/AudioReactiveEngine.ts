import type { AudioBands } from '../core/types';

export type AudioInputMode = 'off' | 'synth' | 'mic';

const BIN_COUNT = 12;
const FFT_SIZE = 256;
const BPM = 120;
const BEAT_SECONDS = 60 / BPM; // 0.5s
const EIGHTH_SECONDS = BEAT_SECONDS * 0.5; // 0.25s
const MASTER_VOLUME = 0.16;

// A-minor synthwave bass progression (A1, F1, C2, G1).
const BASS_ROOT_HZ = [55.0, 43.65, 65.41, 49.0];

// Eighth-note synthwave arpeggio frequencies mapped over the 4-bar cycle.
const ARP_PATTERNS_HZ: ReadonlyArray<ReadonlyArray<number>> = [
  [220.0, 261.63, 329.63, 392.0, 329.63, 261.63, 220.0, 329.63],
  [174.61, 220.0, 261.63, 349.23, 261.63, 220.0, 174.61, 261.63],
  [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 261.63, 392.0],
  [196.0, 246.94, 293.66, 392.0, 293.66, 246.94, 196.0, 329.63],
];

// Logarithmic frequency-bin slice boundaries across the 128 FFT bins (0..~22 kHz).
const BIN_RANGES: ReadonlyArray<[number, number]> = [
  [0, 2],
  [2, 4],
  [4, 6],
  [6, 9],
  [9, 13],
  [13, 18],
  [18, 25],
  [25, 34],
  [34, 46],
  [46, 62],
  [62, 84],
  [84, 112],
];

function clamp01(v: number): number {
  if (!Number.isFinite(v)) {
    return 0;
  }
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export class AudioReactiveEngine {
  private mode: AudioInputMode = 'off';
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private activeOscs = new Set<AudioScheduledSourceNode>();

  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private synthFallbackActive = false;
  private fallbackStartMs = 0;

  private smoothBass = 0;
  private smoothMid = 0;
  private smoothTreble = 0;
  private smoothLevel = 0;
  private smoothBins = new Array<number>(BIN_COUNT).fill(0);

  public async setMode(
    mode: AudioInputMode
  ): Promise<{ ok: boolean; error?: string }> {
    if (mode === this.mode && mode !== 'off') {
      return { ok: true };
    }

    this.stopCurrentSource();
    this.mode = mode;

    if (mode === 'off') {
      return { ok: true };
    }

    if (mode === 'synth') {
      return this.startSynthMode();
    }

    return this.startMicMode();
  }

  public getBands(): AudioBands {
    let rawBass = 0;
    let rawMid = 0;
    let rawTreble = 0;
    const rawBins = new Array<number>(BIN_COUNT).fill(0);

    if (this.mode === 'synth' || this.mode === 'mic') {
      const canReadFft =
        this.analyser !== null &&
        this.freqData !== null &&
        this.audioCtx !== null &&
        this.audioCtx.state === 'running';

      if (canReadFft && this.analyser && this.freqData) {
        this.analyser.getByteFrequencyData(this.freqData);
        const data = this.freqData;

        for (let b = 0; b < BIN_COUNT; b++) {
          const [start, end] = BIN_RANGES[b];
          let sum = 0;
          let count = 0;
          for (let i = start; i < end && i < data.length; i++) {
            sum += data[i];
            count += 1;
          }
          const avg = count > 0 ? sum / (count * 255) : 0;
          // Slight treble gain compensation so visualizers feel balanced across spectrum.
          const weight = 1.0 + (b / (BIN_COUNT - 1)) * 0.55;
          rawBins[b] = clamp01(avg * weight);
        }

        rawBass = clamp01((rawBins[0] * 0.42 + rawBins[1] * 0.38 + rawBins[2] * 0.2) * 1.15);
        rawMid = clamp01(
          (rawBins[3] + rawBins[4] + rawBins[5] + rawBins[6]) * 0.25 * 1.25
        );
        rawTreble = clamp01(
          (rawBins[7] + rawBins[8] + rawBins[9] + rawBins[10] + rawBins[11]) * 0.2 * 1.45
        );
      } else if (this.mode === 'synth' && this.synthFallbackActive) {
        // Deterministic 120 BPM oscillation fallback when autoplay blocks AudioContext.
        const t = (performance.now() - this.fallbackStartMs) * 0.001;
        const beatPhase = (t / BEAT_SECONDS) % 1;
        const eighthPhase = (t / EIGHTH_SECONDS) % 1;
        const barPhase = (t / (BEAT_SECONDS * 4)) % 1;
        const step = Math.floor(t / EIGHTH_SECONDS);

        const kick = Math.exp(-beatPhase * 6.5);
        const bassPump = 0.24 + 0.52 * Math.exp(-((beatPhase + 0.04) % 1) * 3.8);
        const arpPulse =
          Math.exp(-eighthPhase * 5.2) * (0.45 + 0.35 * Math.sin(step * 1.7 + 0.4));
        const hat = Math.exp(-(((t + EIGHTH_SECONDS) / BEAT_SECONDS) % 1) * 14.0);
        const pad = 0.25 + 0.2 * Math.sin(barPhase * Math.PI * 2);

        rawBass = clamp01(0.18 + kick * 0.62 + bassPump * 0.22);
        rawMid = clamp01(0.14 + arpPulse * 0.55 + pad * 0.24);
        rawTreble = clamp01(0.08 + hat * 0.56 + arpPulse * 0.26);

        for (let b = 0; b < BIN_COUNT; b++) {
          const norm = b / (BIN_COUNT - 1);
          const wave = 0.5 + 0.5 * Math.sin(t * (2.6 + b * 0.9) + b * 1.15);
          const envelope =
            norm < 0.3
              ? rawBass * (0.75 + 0.25 * wave)
              : norm < 0.68
                ? rawMid * (0.65 + 0.42 * wave)
                : rawTreble * (0.55 + 0.52 * wave);
          rawBins[b] = clamp01(envelope);
        }
      }
    }

    const rawLevel = clamp01(rawBass * 0.45 + rawMid * 0.35 + rawTreble * 0.2);

    const smooth = (prev: number, target: number): number => {
      const rate = target > prev ? 0.42 : 0.16;
      const next = prev + (target - prev) * rate;
      return next < 0.002 ? 0 : next;
    };

    this.smoothBass = smooth(this.smoothBass, rawBass);
    this.smoothMid = smooth(this.smoothMid, rawMid);
    this.smoothTreble = smooth(this.smoothTreble, rawTreble);
    this.smoothLevel = smooth(this.smoothLevel, rawLevel);

    for (let b = 0; b < BIN_COUNT; b++) {
      this.smoothBins[b] = smooth(this.smoothBins[b], rawBins[b]);
    }

    return {
      bass: this.smoothBass,
      mid: this.smoothMid,
      treble: this.smoothTreble,
      level: this.smoothLevel,
      bins: this.smoothBins.slice(),
    };
  }

  public dispose(): void {
    this.stopCurrentSource();
    this.mode = 'off';
    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      this.analyser = null;
      this.masterGain = null;
      this.noiseBuffer = null;
      this.freqData = null;
      void ctx.close().catch(() => {
        // Ignore close errors on already-closed contexts.
      });
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (this.audioCtx) {
      return this.audioCtx;
    }
    const Ctor = getAudioContextConstructor();
    if (!Ctor) {
      return null;
    }
    try {
      const ctx = new Ctor();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0.72;

      const masterGain = ctx.createGain();
      masterGain.gain.value = MASTER_VOLUME;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.14;

      masterGain.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      this.audioCtx = ctx;
      this.analyser = analyser;
      this.masterGain = masterGain;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.15));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private async startSynthMode(): Promise<{ ok: boolean; error?: string }> {
    this.fallbackStartMs = performance.now();
    this.synthFallbackActive = true;

    const ctx = this.ensureAudioContext();
    if (!ctx || !this.masterGain) {
      return { ok: true };
    }

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      // Autoplay policies may block resume; deterministic fallback remains active.
    }

    if (this.mode !== 'synth' || this.audioCtx !== ctx || !this.masterGain) {
      return { ok: false, error: 'Synth mode was cancelled.' };
    }

    this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
    this.masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.masterGain.gain.linearRampToValueAtTime(MASTER_VOLUME, ctx.currentTime + 0.12);

    this.stepIndex = 0;
    this.nextStepTime = ctx.currentTime + 0.04;
    this.scheduleSynthSteps();
    this.schedulerTimer = window.setInterval(() => {
      this.scheduleSynthSteps();
    }, 80);

    return { ok: true };
  }

  private scheduleSynthSteps(): void {
    const ctx = this.audioCtx;
    const dest = this.masterGain;
    if (!ctx || !dest || this.mode !== 'synth') {
      return;
    }
    if (ctx.state !== 'running') {
      this.nextStepTime = ctx.currentTime + 0.05;
      return;
    }

    const lookaheadSec = 0.22;
    while (this.nextStepTime < ctx.currentTime + lookaheadSec) {
      const time = this.nextStepTime;
      const barStep = this.stepIndex % 32;
      const chordIdx = Math.floor(barStep / 8);
      const arpStep = barStep % 8;

      // Kick drum on every quarter note (even eighth-note steps).
      if (this.stepIndex % 2 === 0) {
        this.triggerKick(ctx, dest, time);
      } else {
        // Off-beat shimmer hi-hat for lively treble band response.
        this.triggerHiHat(ctx, dest, time);
      }

      // Pumping synthwave bass pulse.
      this.triggerBass(ctx, dest, time, BASS_ROOT_HZ[chordIdx], this.stepIndex % 2 === 1);

      // Warm analog eighth-note arpeggio.
      const arpHz = ARP_PATTERNS_HZ[chordIdx][arpStep];
      this.triggerArp(ctx, dest, time, arpHz);

      this.nextStepTime += EIGHTH_SECONDS;
      this.stepIndex += 1;
    }
  }

  private registerSource(node: AudioScheduledSourceNode): void {
    this.activeOscs.add(node);
    node.onended = () => {
      this.activeOscs.delete(node);
    };
  }

  private triggerKick(ctx: AudioContext, dest: AudioNode, time: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.85, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);

    osc.connect(gain);
    gain.connect(dest);
    this.registerSource(osc);
    osc.start(time);
    osc.stop(time + 0.26);
  }

  private triggerBass(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    freq: number,
    offBeat: boolean
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(offBeat ? 480 : 280, time);
    filter.frequency.exponentialRampToValueAtTime(160, time + 0.2);

    const peak = offBeat ? 0.34 : 0.22;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.23);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.registerSource(osc);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  private triggerArp(
    ctx: AudioContext,
    dest: AudioNode,
    time: number,
    freq: number
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(1900, time);
    filter.frequency.exponentialRampToValueAtTime(620, time + 0.2);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.24, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.registerSource(osc);
    osc.start(time);
    osc.stop(time + 0.24);
  }

  private triggerHiHat(ctx: AudioContext, dest: AudioNode, time: number): void {
    if (!this.noiseBuffer) {
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6800, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.14, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.075);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.registerSource(src);
    src.start(time);
    src.stop(time + 0.09);
  }

  private async startMicMode(): Promise<{ ok: boolean; error?: string }> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.mode = 'off';
      return {
        ok: false,
        error: 'Microphone input is unavailable in this browser or context.',
      };
    }

    const ctx = this.ensureAudioContext();
    if (!ctx || !this.analyser) {
      this.mode = 'off';
      return {
        ok: false,
        error: 'WebAudio API is not supported in this browser.',
      };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      if (this.mode !== 'mic') {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return { ok: false, error: 'Microphone request was superseded.' };
      }

      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      if (this.mode !== 'mic' || this.audioCtx !== ctx || !this.analyser) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return { ok: false, error: 'Microphone request was superseded.' };
      }

      // Disconnect analyser output from destination while monitoring mic to avoid feedback.
      this.analyser.disconnect();
      if (this.masterGain) {
        this.masterGain.gain.value = 0;
      }

      const source = ctx.createMediaStreamSource(stream);
      source.connect(this.analyser);
      this.micStream = stream;
      this.micSource = source;
      return { ok: true };
    } catch (error) {
      this.mode = 'off';
      const message =
        error instanceof Error
          ? error.message
          : 'Microphone access was denied or unavailable.';
      return { ok: false, error: message };
    }
  }

  private stopCurrentSource(): void {
    this.synthFallbackActive = false;

    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }

    for (const node of this.activeOscs) {
      try {
        node.stop();
      } catch {
        // Ignore nodes that have already stopped.
      }
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
    this.activeOscs.clear();

    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
      this.micSource = null;
    }

    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }

    if (this.analyser && this.audioCtx) {
      try {
        this.analyser.disconnect();
        this.analyser.connect(this.audioCtx.destination);
      } catch {
        // Ignore graph reconnection errors during teardown.
      }
    }
  }
}
