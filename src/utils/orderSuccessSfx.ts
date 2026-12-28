/**
 * Zero-latency Web Audio API synthesizer for Nix Network's signature
 * 3-part Indian UPI / Instamart-style order confirmation chime.
 *
 * Works completely offline with no external MP3/audio files.
 */

export interface OrderSuccessToneSpec {
  id: 'sparkle-ping' | 'ascending-mid' | 'ascending-resolve' | 'harmonic-shimmer';
  note: string;
  frequencyHz: number;
  startOffsetSec: number;
  durationSec: number;
  peakGain: number;
  waveform: OscillatorType;
}

export const ORDER_SUCCESS_CHIME_SPEC: readonly OrderSuccessToneSpec[] = [
  {
    id: 'sparkle-ping',
    note: 'E6',
    frequencyHz: 1318.5,
    startOffsetSec: 0,
    durationSec: 0.075,
    peakGain: 0.24,
    waveform: 'sine',
  },
  {
    id: 'ascending-mid',
    note: 'G#6',
    frequencyHz: 1661.2,
    startOffsetSec: 0.07,
    durationSec: 0.115,
    peakGain: 0.22,
    waveform: 'sine',
  },
  {
    id: 'ascending-resolve',
    note: 'B6',
    frequencyHz: 1975.5,
    startOffsetSec: 0.15,
    durationSec: 0.52,
    peakGain: 0.28,
    waveform: 'sine',
  },
  {
    id: 'harmonic-shimmer',
    note: 'E7',
    frequencyHz: 2637.0,
    startOffsetSec: 0.15,
    durationSec: 0.52,
    peakGain: 0.085,
    waveform: 'triangle',
  },
] as const;

export function getOrderSuccessChimeSpec(): readonly OrderSuccessToneSpec[] {
  return ORDER_SUCCESS_CHIME_SPEC;
}

type AudioContextConstructor = typeof AudioContext;

let sharedAudioCtx: AudioContext | null = null;

function resolveAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = resolveAudioContextConstructor();
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks and resumes the shared AudioContext directly inside a user tap/click
 * gesture so mobile Chrome, Android, and iOS Safari allow instant playback later.
 */
export function unlockOrderSuccessAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    // Plays a silent 1-sample buffer to satisfy strict iOS Safari audio unlock rules
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Silent-mode or restricted devices must never throw
  }
}

/**
 * Plays the signature 3-part UPI / Instamart-style order success harmonic chime:
 *   1. Crisp opening sparkle ping: E6 (1318.5 Hz, 75ms)
 *   2. Uplifting ascending interval: G#6 (1661.2 Hz) -> B6 (1975.5 Hz)
 *   3. Subtle E7 (2637.0 Hz) harmonic shimmer with warm 520ms exponential bell decay
 */
export function playOrderSuccessSFX(): boolean {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime + 0.008;

    // Master bus keeps volume crisp, balanced, and free of speaker clipping
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.88, now);

    let destinationNode: AudioNode = masterGain;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, now);
      compressor.knee.setValueAtTime(12, now);
      compressor.ratio.setValueAtTime(4, now);
      compressor.attack.setValueAtTime(0.003, now);
      compressor.release.setValueAtTime(0.18, now);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
    } else {
      masterGain.connect(ctx.destination);
    }

    for (const tone of ORDER_SUCCESS_CHIME_SPEC) {
      const startTime = now + tone.startOffsetSec;
      const stopTime = startTime + tone.durationSec + 0.04;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = tone.waveform;
      osc.frequency.setValueAtTime(tone.frequencyHz, startTime);

      // Gentle bell warmth: whisper-soft attack + exponential tail decay
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(tone.peakGain, startTime + 0.004);

      if (tone.id === 'sparkle-ping') {
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + tone.durationSec);
      } else if (tone.id === 'ascending-mid') {
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + tone.durationSec);
      } else {
        // Warm 520ms exponential bell decay on B6 + E7 shimmer
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + tone.durationSec);
      }

      osc.connect(gain);
      gain.connect(destinationNode);

      osc.start(startTime);
      osc.stop(stopTime);

      // Add a tiny delicate upper glint on the opening E6 ping for crisp sparkle
      if (tone.id === 'sparkle-ping') {
        const glintOsc = ctx.createOscillator();
        const glintGain = ctx.createGain();
        glintOsc.type = 'sine';
        glintOsc.frequency.setValueAtTime(tone.frequencyHz * 2, startTime);
        glintGain.gain.setValueAtTime(0.0001, startTime);
        glintGain.gain.linearRampToValueAtTime(0.05, startTime + 0.003);
        glintGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.055);
        glintOsc.connect(glintGain);
        glintGain.connect(destinationNode);
        glintOsc.start(startTime);
        glintOsc.stop(startTime + 0.07);
      }
    }

    return true;
  } catch {
    // Never break checkout flow if audio playback is blocked or unavailable
    return false;
  }
}
