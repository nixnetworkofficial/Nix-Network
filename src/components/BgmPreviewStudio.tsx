import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  Check,
  Film,
  Flame,
  Gamepad2,
  Headphones,
  Pause,
  Play,
  ShoppingCart,
  Sparkles,
} from 'lucide-react';
import {
  BGM_MOODS,
  formatInr,
  type BgmMoodPreset,
  type CatalogItem,
} from '../data/catalog';
import { SpotlightCard } from './SpotlightCard';

import { getDiscountMeta } from '../utils/studioCms';

interface BgmPreviewStudioProps {
  moods?: BgmMoodPreset[];
  onAddToCart: (item: CatalogItem) => void;
}

const PREVIEW_DURATION_SEC = 15;
const BAR_COUNT = 44;

const MOOD_ICON_MAP: Record<string, typeof Headphones> = {
  lofi: Headphones,
  trap: Flame,
  cinematic: Film,
  gaming: Gamepad2,
  devotional: Sparkles,
};

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, Math.min(PREVIEW_DURATION_SEC, Math.floor(seconds)));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/** Deterministic musical waveform envelope per mood so every genre feels unique */
function getWaveformShape(moodId: string): number[] {
  const seed = moodId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return Array.from({ length: BAR_COUNT }, (_, i) => {
    const progress = i / (BAR_COUNT - 1);
    const edgeFade = Math.sin(progress * Math.PI);
    const waveA = Math.abs(Math.sin((i + seed * 0.13) * 0.58));
    const waveB = Math.abs(Math.cos((i * 1.37 + seed) * 0.34));
    const raw =
      moodId === 'trap' || moodId === 'gaming'
        ? 0.28 + (waveA * 0.52 + waveB * 0.32) * (0.55 + edgeFade * 0.45)
        : moodId === 'devotional'
        ? 0.24 + (waveB * 0.48 + 0.18) * (0.5 + edgeFade * 0.5)
        : 0.22 + (waveA * 0.45 + waveB * 0.36) * (0.45 + edgeFade * 0.55);
    return Number(Math.max(0.18, Math.min(0.96, raw)).toFixed(3));
  });
}

export function BgmPreviewStudio({
  moods = BGM_MOODS,
  onAddToCart,
}: BgmPreviewStudioProps) {
  const activeMoods = moods.length > 0 ? moods : BGM_MOODS;
  const [selectedId, setSelectedId] = useState<string>(activeMoods[0].id);
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [justAdded, setJustAdded] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const noteIntervalRef = useRef<number | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartPerfRef = useRef<number>(0);
  const startOffsetRef = useRef<number>(0);
  const addedTimerRef = useRef<number | null>(null);
  const barsRef = useRef<(HTMLSpanElement | null)[]>([]);

  const selected: BgmMoodPreset =
    activeMoods.find((mood) => mood.id === selectedId) ?? activeMoods[0];
  const discount = getDiscountMeta(selected.price, selected.mrp);

  const baseHeights = useMemo(() => getWaveformShape(selected.id), [selected.id]);
  const SelectedMoodIcon = MOOD_ICON_MAP[selected.id] ?? Headphones;

  const stopAudio = (resetProgress = false) => {
    if (noteIntervalRef.current !== null) {
      window.clearInterval(noteIntervalRef.current);
      noteIntervalRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (ctxRef.current) {
      const ctx = ctxRef.current;
      ctxRef.current = null;
      if (gainRef.current) {
        try {
          gainRef.current.gain.exponentialRampToValueAtTime(
            0.0001,
            ctx.currentTime + 0.12
          );
        } catch {
          // AudioContext may already be closed
        }
      }
      setTimeout(() => {
        ctx.close().catch(() => {});
      }, 150);
    }

    // Reset dynamic GPU scale transforms cleanly
    barsRef.current.forEach((bar, i) => {
      if (bar) {
        bar.style.transform = `scaleY(${baseHeights[i]})`;
      }
    });

    setIsPlaying(false);
    if (resetProgress) {
      startOffsetRef.current = 0;
      setElapsedSec(0);
    } else {
      startOffsetRef.current = elapsedSec;
    }
  };

  useEffect(() => {
    return () => {
      if (noteIntervalRef.current !== null) {
        window.clearInterval(noteIntervalRef.current);
      }
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
      if (ctxRef.current) {
        ctxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const startPlayback = (mood: BgmMoodPreset, fromSeconds = 0) => {
    stopAudio(false);

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    if (AudioCtx) {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.085;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value =
        mood.id === 'trap' || mood.id === 'gaming' ? 960 : 700;
      filter.Q.value = 1.4;

      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      ctxRef.current = ctx;
      gainRef.current = masterGain;

      let step = 0;
      const triggerNote = () => {
        if (!ctxRef.current) return;
        const now = ctx.currentTime;
        const ratio = mood.chordRatios[step % mood.chordRatios.length];
        step += 1;

        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = mood.waveform;
        osc.frequency.setValueAtTime(mood.baseFreq * ratio, now);

        env.gain.setValueAtTime(0.001, now);
        env.gain.exponentialRampToValueAtTime(0.45, now + 0.055);
        env.gain.exponentialRampToValueAtTime(
          0.001,
          now + (mood.pulseRateMs / 1000) * 1.4
        );

        osc.connect(env);
        env.connect(filter);
        osc.start(now);
        osc.stop(now + (mood.pulseRateMs / 1000) * 1.45);

        if (step % 2 === 1) {
          const sub = ctx.createOscillator();
          const subEnv = ctx.createGain();
          sub.type = 'sine';
          sub.frequency.setValueAtTime(mood.baseFreq * 0.5, now);
          subEnv.gain.setValueAtTime(0.001, now);
          subEnv.gain.exponentialRampToValueAtTime(0.55, now + 0.03);
          subEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
          sub.connect(subEnv);
          subEnv.connect(masterGain);
          sub.start(now);
          sub.stop(now + 0.45);
        }
      };

      triggerNote();
      noteIntervalRef.current = window.setInterval(
        triggerNote,
        mood.pulseRateMs
      );
    }

    startOffsetRef.current = fromSeconds;
    playStartPerfRef.current = performance.now();
    setElapsedSec(fromSeconds);
    setIsPlaying(true);

    const shape = getWaveformShape(mood.id);
    const speedFactor =
      mood.id === 'trap' ? 9.5 : mood.id === 'gaming' ? 8.2 : mood.id === 'devotional' ? 3.2 : 5.4;

    let lastUiTickPerf = 0;

    const tick = (nowPerf: number) => {
      const current = startOffsetRef.current + (nowPerf - playStartPerfRef.current) / 1000;
      if (current >= PREVIEW_DURATION_SEC) {
        stopAudio(true);
        return;
      }

      if (nowPerf - lastUiTickPerf >= 100) {
        lastUiTickPerf = nowPerf;
        setElapsedSec(current);
      }

      // Animate waveform bars purely via GPU scaleY at native refresh rate
      const playheadIdx = (current / PREVIEW_DURATION_SEC) * BAR_COUNT;
      barsRef.current.forEach((bar, i) => {
        if (!bar) return;
        const dist = Math.abs(i - playheadIdx);
        const focusBoost = dist < 4.5 ? (1 - dist / 4.5) * 0.32 : 0;
        const liveWave = Math.sin(current * speedFactor + i * 0.52) * 0.16;
        const nextScale = Math.max(
          0.16,
          Math.min(1, shape[i] + liveWave + focusBoost)
        );
        bar.style.transform = `scaleY(${nextScale.toFixed(3)})`;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopAudio(false);
    } else {
      const startAt = elapsedSec >= PREVIEW_DURATION_SEC - 0.15 ? 0 : elapsedSec;
      startPlayback(selected, startAt);
    }
  };

  const handleSelectMood = (mood: BgmMoodPreset) => {
    setSelectedId(mood.id);
    startOffsetRef.current = 0;
    setElapsedSec(0);
    if (isPlaying) {
      startPlayback(mood, 0);
    }
  };

  const handleScrub = (barIndex: number) => {
    const nextSec = (barIndex / Math.max(1, BAR_COUNT - 1)) * PREVIEW_DURATION_SEC;
    startOffsetRef.current = nextSec;
    setElapsedSec(nextSec);
    if (isPlaying) {
      startPlayback(selected, nextSec);
    }
  };

  const handleOrderCustomTrack = () => {
    onAddToCart({
      id: `srv-bgm-custom-${selected.id}`,
      hub: 'services',
      category: 'Custom AI Music',
      title: `Custom ${selected.label} BGM Track`,
      summary: `Original claim-free ${selected.label.toLowerCase()} soundtrack (${selected.bpm}, ${selected.musicalKey}) crafted for ${selected.useCase.toLowerCase()}.`,
      deliverables: [
        `Custom ${selected.label} mood · ${selected.bpm} · ${selected.musicalKey}`,
        'Seamless loop & voiceover-safe EQ pocket',
        '100% Copyright-free WAV + MP3 master files',
      ],
      price: selected.price,
      priceLabel: formatInr(selected.price),
      mrp: selected.mrp,
      image: selected.image,
      unitLabel: 'one-time license',
      turnaround: '24–48 hrs',
    });

    setJustAdded(true);
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      setJustAdded(false);
      addedTimerRef.current = null;
    }, 1400);
  };

  const playedRatio = Math.max(0, Math.min(1, elapsedSec / PREVIEW_DURATION_SEC));

  return (
    <section
      id="custom-bgm"
      className="scroll-mt-20 mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8"
      aria-labelledby="bgm-studio-heading"
    >
      {/* 1. Sleek Studio Header & Genre Selector */}
      <div className="mx-auto max-w-3xl text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#00ff88]/25 bg-[#00ff88]/10 px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.18em] text-[#00ff88]">
          <AudioWaveform className="h-3.5 w-3.5" />
          STUDIO AUDIO ENGINE
        </span>

        <h2
          id="bgm-studio-heading"
          className="mt-4 text-2xl sm:text-4xl font-bold tracking-tight text-white [text-wrap:balance]"
        >
          Original background music tuned to your exact video pacing.
        </h2>

        <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#a1a1aa]">
          Select a genre mood, preview the sound signature right in your browser,
          and commission a custom claim-free soundtrack built around your edit.
        </p>
      </div>

      {/* Evenly spaced 5-mood selector bar */}
      <div
        className="mx-auto mt-8 grid max-w-4xl grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
        role="tablist"
        aria-label="BGM genre mood presets"
      >
        {activeMoods.map((mood) => {
          const active = mood.id === selected.id;
          const MoodIcon = MOOD_ICON_MAP[mood.id] ?? Headphones;
          return (
            <button
              key={mood.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectMood(mood)}
              className={`btn-tactile inline-flex h-11 items-center justify-center gap-2 rounded-xl border px-3 text-xs sm:text-sm font-semibold whitespace-nowrap ${
                active
                  ? 'border-[#00ff88] bg-[#00ff88]/12 text-[#00ff88]'
                  : 'border-[#18181b] bg-[#070707] text-[#a1a1aa] hover:border-[#27272a] hover:text-white'
              }`}
            >
              <MoodIcon
                className={`h-3.5 w-3.5 shrink-0 ${
                  active ? 'text-[#00ff88]' : 'text-[#71717a]'
                }`}
              />
              <span>{mood.label}</span>
            </button>
          );
        })}
      </div>

      {/* 2. Pro DAW Waveform Deck Card */}
      <div className="mx-auto mt-6 max-w-4xl">
        <SpotlightCard className="!bg-[#070707] p-6 sm:p-8">
          {/* Optional Custom Thumbnail Cover */}
          {selected.image && (
            <div className="mb-5 overflow-hidden rounded-2xl border border-[#18181b] bg-black aspect-[21/7]">
              <img
                src={selected.image}
                alt={selected.label}
                className="h-full w-full object-cover"
              />
            </div>
          )}

          {/* Top Row: Track info + metadata chips left, price top-right */}
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00ff88]/25 bg-[#00ff88]/10 text-[#00ff88] shrink-0">
                  <SelectedMoodIcon className="h-5 w-5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                      {selected.label}
                    </h3>
                    {selected.featured && (
                      <span className="inline-flex items-center rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2 py-0.5 font-mono text-[9.5px] font-bold tracking-[0.08em] text-[#00ff88]">
                        FEATURED
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#71717a]">{selected.useCase}</p>
                </div>
              </div>

              {/* Metadata chips */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-md border border-[#18181b] bg-black px-2.5 py-1 font-mono text-[11px] font-medium text-[#d4d4d8]">
                  {selected.bpm}
                </span>
                <span className="inline-flex items-center rounded-md border border-[#18181b] bg-black px-2.5 py-1 font-mono text-[11px] font-medium text-[#d4d4d8]">
                  {selected.musicalKey}
                </span>
                <span className="inline-flex items-center rounded-md border border-[#18181b] bg-black px-2.5 py-1 font-mono text-[11px] font-medium text-[#00ff88]">
                  {selected.format}
                </span>
              </div>
            </div>

            <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-start gap-2 sm:gap-1 border-t border-[#18181b] pt-4 sm:border-t-0 sm:pt-0 shrink-0">
              <div className="flex items-baseline gap-2">
                {discount.hasDiscount && selected.mrp && (
                  <span className="font-mono tabular-nums text-sm text-[#71717a] line-through">
                    {formatInr(selected.mrp)}
                  </span>
                )}
                <p className="font-mono tabular-nums text-3xl font-bold text-white leading-none">
                  {formatInr(selected.price)}
                </p>
              </div>
              {discount.hasDiscount && (
                <span className="inline-flex items-center rounded-full border border-[#00ff88]/30 bg-[#00ff88]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#00ff88]">
                  SAVE {formatInr(discount.saveAmount)} • {discount.percentOff}% OFF
                </span>
              )}
              <p className="text-xs text-[#71717a]">One-time license</p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-[#a1a1aa]">
            {selected.description}
          </p>

          {/* Integrated Studio Player Strip */}
          <div className="mt-6 flex items-center gap-3.5 sm:gap-5 rounded-2xl border border-[#18181b] bg-black px-4 py-4 sm:px-5">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="btn-tactile flex h-12 w-12 items-center justify-center rounded-full bg-[#00ff88] text-black hover:bg-[#19ff96] shrink-0"
              aria-label={isPlaying ? 'Pause track preview' : 'Play track preview'}
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </button>

            {/* Interactive 44-bar waveform visualizer */}
            <div
              className="flex h-14 flex-1 items-center gap-[3px] sm:gap-1 overflow-hidden cursor-pointer"
              role="slider"
              aria-label="Preview playback position"
              aria-valuemin={0}
              aria-valuemax={PREVIEW_DURATION_SEC}
              aria-valuenow={Math.round(elapsedSec)}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') {
                  handleScrub(Math.min(BAR_COUNT - 1, Math.round(playedRatio * BAR_COUNT) + 3));
                } else if (e.key === 'ArrowLeft') {
                  handleScrub(Math.max(0, Math.round(playedRatio * BAR_COUNT) - 3));
                }
              }}
            >
              {baseHeights.map((height, index) => {
                const barProgress = index / BAR_COUNT;
                const isPlayed = barProgress <= playedRatio && elapsedSec > 0;
                return (
                  <span
                    key={`${selected.id}-${index}`}
                    ref={(el) => {
                      barsRef.current[index] = el;
                    }}
                    onClick={() => handleScrub(index)}
                    className={`h-full flex-1 rounded-full transition-colors duration-150 ${
                      isPlayed
                        ? 'bg-[#00ff88]'
                        : isPlaying
                        ? 'bg-[#3f3f46]'
                        : 'bg-[#27272a] hover:bg-[#3f3f46]'
                    }`}
                    style={{
                      transform: `scaleY(${height})`,
                      transformOrigin: 'center',
                    }}
                  />
                );
              })}
            </div>

            <div className="font-mono tabular-nums text-xs sm:text-sm text-[#a1a1aa] whitespace-nowrap shrink-0">
              <span className="text-white">{formatTimer(elapsedSec)}</span>
              <span className="mx-1 text-[#52525b]">/</span>
              <span>{formatTimer(PREVIEW_DURATION_SEC)}</span>
            </div>
          </div>

          {/* 3 Clear Deliverable Trust Pills */}
          <div className="mt-5 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#18181b] bg-[#0a0a0c] px-3 py-1.5 text-xs font-medium text-[#d4d4d8]">
              <Check className="h-3.5 w-3.5 text-[#00ff88]" />
              100% Copyright-Free
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#18181b] bg-[#0a0a0c] px-3 py-1.5 text-xs font-medium text-[#d4d4d8]">
              <Check className="h-3.5 w-3.5 text-[#00ff88]" />
              Seamless Loop
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#18181b] bg-[#0a0a0c] px-3 py-1.5 text-xs font-medium text-[#d4d4d8]">
              <Check className="h-3.5 w-3.5 text-[#00ff88]" />
              24–48h Custom Delivery
            </span>
          </div>

          {/* Full-width Primary Action Button */}
          <div className="mt-6 border-t border-[#18181b] pt-5">
            <button
              type="button"
              onClick={handleOrderCustomTrack}
              className={`btn-tactile inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold whitespace-nowrap ${
                justAdded
                  ? 'border border-[#00ff88] bg-[#00ff88] text-black'
                  : 'border border-[#00ff88] bg-[#00ff88] text-black hover:bg-[#19ff96]'
              }`}
            >
              {justAdded ? (
                <>
                  <Check className="h-4 w-4 shrink-0" />
                  <span>Added {selected.label} Track to Cart</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="h-4 w-4 shrink-0" />
                  <span>Add to Cart</span>
                </>
              )}
            </button>
          </div>
        </SpotlightCard>
      </div>
    </section>
  );
}
