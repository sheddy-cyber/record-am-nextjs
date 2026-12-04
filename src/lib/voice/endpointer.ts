// Copied from the Record Am phone app so voice on the web checks a reading exactly as the phone does. Keep the two in step.
// ============================================================
// RECORD AM - when has the person finished speaking?
//
// Fed the microphone level (dBFS) every ~80 ms. Works relative to the
// room's background noise, which it keeps re-measuring, so it behaves the
// same in a quiet office and a noisy market, and copes with noise that
// starts half-way (a generator, a radio, a customer talking nearby).
//
//   background = a low percentile of the last few seconds of sound
//   speech = above background AND jumping in loudness from one 80 ms slice to
//            the next, syllable by syllable; background noise (a crowd,
//            traffic, a generator) swells and fades slowly, so it does not count
//   speech starts = clearly above background for ~1/4 second in a row
//   speech ends = back near background for long enough to be a real stop,
//                 longer when only a word or two has been said (people pause
//                 to think after "ehm, I sold…")
//   not sure (loud sound for a while, but never clearly speech, e.g. a soft
//   voice in a loud market) = stop and let speech-to-text decide
//
// No imports: unit-tested from Node, and with real recordings.
// ============================================================

export interface EndpointerOptions {
  /** How far above background a sound must be to start speech (dB). */
  onsetDb: number;
  /** How far above background still counts as speech once talking (dB). */
  sustainDb: number;
  /** Loud frames, out of the last onsetFrames + 1, needed to decide speech has started. */
  onsetFrames: number;
  /** Quiet that ends the recording after a normal amount of speech (ms). */
  endSilenceMs: number;
  /** Quiet that ends it when only a little has been said so far (ms). */
  endSilenceShortMs: number;
  /** Below this much speech, use endSilenceShortMs (ms). */
  shortSpeechMs: number;
  /** Give up if speech never starts (ms). */
  noSpeechMs: number;
  /** Hard ceiling for one recording (ms). */
  maxMs: number;
  /** Seconds of sound the background is measured over. */
  noiseWindowMs: number;
  /** Anything quieter than this is never speech (dBFS). */
  minSpeechDb: number;
  /** Average jump in loudness between neighbouring slices for speech (dB). */
  minFluxDb: number;
  /** Slices the jumps are averaged over (~0.4 s at 80 ms). */
  fluxFrames: number;
  /** Loud sound (not clearly speech) that makes "no speech" a "not sure" (ms). */
  unsureActivityMs: number;
}

export const DEFAULT_ENDPOINTER: EndpointerOptions = {
  onsetDb: 12,
  sustainDb: 8,
  onsetFrames: 3,
  endSilenceMs: 1500,
  endSilenceShortMs: 2000,
  shortSpeechMs: 1200,
  noSpeechMs: 8000,
  maxMs: 30000,
  noiseWindowMs: 4000,
  minSpeechDb: -52,
  minFluxDb: 3,
  fluxFrames: 5,
  unsureActivityMs: 600,
};

/**
 * end: finished speaking. no_speech: nothing worth sending. unsure: sound but
 * never clearly speech; send it and let speech-to-text decide. max_length: the
 * recording reached its ceiling.
 */
export type EndpointEvent = 'none' | 'speech_start' | 'end' | 'no_speech' | 'unsure' | 'max_length';

export interface EndpointerState {
  readonly speaking: boolean;
  readonly heardSpeech: boolean;
  readonly noiseDb: number;
  readonly speechMs: number;
}

export function createEndpointer(options: Partial<EndpointerOptions> = {}) {
  const o: EndpointerOptions = { ...DEFAULT_ENDPOINTER, ...options };
  let startedAt: number | null = null;
  let lastAt: number | null = null;
  const window: { t: number; db: number }[] = [];
  let noiseDb = -60;
  const recent: number[] = [];
  let activityMs = 0;
  const onsetHistory: boolean[] = [];
  let heardSpeech = false;
  let lastVoiceAt = 0;
  let speechMs = 0;
  let done = false;

  const percentile = (values: number[], p: number) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  };

  /** One reading of the microphone. Returns what (if anything) just happened. */
  function push(t: number, dbRaw: number): EndpointEvent {
    if (done) return 'none';
    if (startedAt === null) startedAt = t;
    const frameMs = lastAt === null ? 80 : Math.max(1, Math.min(250, t - lastAt));
    lastAt = t;
    // Android reports exact silence (and its first reading) as -160: no information.
    if (!Number.isFinite(dbRaw) || dbRaw <= -100) {
      return checkTimers(t);
    }
    const db = Math.min(0, dbRaw);

    window.push({ t, db });
    while (window.length && window[0].t < t - o.noiseWindowMs) window.shift();
    // Background: a low percentile of everything heard lately. Speech has gaps
    // between words, so this follows the room, and rises when the room gets
    // louder for good. Until there is enough to measure, assume a quiet room.
    if (window.length >= 6) noiseDb = Math.max(-75, percentile(window.map((w) => w.db), 0.1));

    recent.push(db);
    if (recent.length > o.fluxFrames) recent.shift();
    // Speech jumps in loudness from slice to slice (syllables); steady or
    // slowly swelling noise does not, however loud it is.
    let flux = 0;
    for (let i = 1; i < recent.length; i++) flux += Math.abs(recent[i] - recent[i - 1]);
    flux = recent.length > 1 ? flux / (recent.length - 1) : 0;
    const moving = recent.length >= 3 && flux >= o.minFluxDb;
    if (db >= Math.max(o.minSpeechDb, noiseDb + 10)) activityMs += frameMs;
    const onset = moving && db >= Math.max(o.minSpeechDb, noiseDb + o.onsetDb);
    const sustain = moving && db >= Math.max(o.minSpeechDb, noiseDb + o.sustainDb);

    if (!heardSpeech) {
      // 3 loud slices out of the last 4: choppy speech counts, a knock does not.
      onsetHistory.push(onset);
      if (onsetHistory.length > o.onsetFrames + 1) onsetHistory.shift();
      const loud = onsetHistory.filter(Boolean).length;
      if (loud >= o.onsetFrames) {
        heardSpeech = true;
        lastVoiceAt = t;
        speechMs = loud * frameMs;
        return 'speech_start';
      }
      return checkTimers(t);
    }

    if (sustain) {
      lastVoiceAt = t;
      speechMs += frameMs;
    }
    return checkTimers(t);
  }

  function checkTimers(t: number): EndpointEvent {
    if (startedAt === null) return 'none';
    if (t - startedAt >= o.maxMs) {
      done = true;
      return 'max_length';
    }
    if (!heardSpeech) {
      if (t - startedAt >= o.noSpeechMs) {
        done = true;
        return activityMs >= o.unsureActivityMs ? 'unsure' : 'no_speech';
      }
      return 'none';
    }
    const needed = speechMs < o.shortSpeechMs ? o.endSilenceShortMs : o.endSilenceMs;
    if (t - lastVoiceAt >= needed) {
      done = true;
      return 'end';
    }
    return 'none';
  }

  return {
    push,
    /** For timers when no new reading arrived (e.g. metering stalled). */
    tick: (t: number) => (done ? 'none' : checkTimers(t)),
    get state(): EndpointerState {
      return { speaking: heardSpeech && lastAt !== null && lastAt - lastVoiceAt < 200, heardSpeech, noiseDb, speechMs };
    },
  };
}
