"use client";

// Microphone capture in the browser (the phone's lib/voice/recorder.ts).
// Opus in WebM where the browser supports it (Chrome, Edge, Firefox), AAC in
// MP4 on Safari; both are about 4 KB a second at 32 kbps. Loudness is measured
// every ~80 ms so the sheet can show a level meter and notice when the person
// has stopped talking (lib/voice/endpointer.ts).

export type MicPermission = "granted" | "denied" | "blocked" | "unsupported";

export interface Recording {
  /** Stops and returns the audio, or null if nothing was captured. */
  stop: () => Promise<{ blob: Blob; mimeType: string } | null>;
  /** Stops and throws the recording away. */
  cancel: () => void;
  /** Loudness readings are always available in the browser. */
  metering: boolean;
}

export const canRecord = () =>
  typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"];
const pickType = () => TYPES.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";

/** Opens the microphone, asking for permission when needed. */
export async function openMicrophone(): Promise<{ stream: MediaStream } | { error: MicPermission }> {
  if (!canRecord()) return { error: "unsupported" };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    return { stream };
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      // The browser remembers a refusal: asking again shows nothing.
      const state = await navigator.permissions?.query({ name: "microphone" as PermissionName }).then((s) => s.state, () => null);
      return { error: state === "denied" ? "blocked" : "denied" };
    }
    return { error: "unsupported" };
  }
}

/**
 * `onLevel` gets loudness about every 80 ms: 0..1 for the meter, and the
 * reading in dBFS for end-of-speech detection.
 */
export function startRecording(stream: MediaStream, onLevel: (level: number, db: number) => void): Recording {
  const mimeType = pickType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 32000 } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };

  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audio = new AudioCtx();
  const analyser = audio.createAnalyser();
  analyser.fftSize = 1024;
  audio.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  void audio.resume().catch(() => undefined);

  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let peak = 0;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    // The peak in each slice, as Android reports it; the detector works relative to the room.
    const db = peak > 0 ? Math.max(-160, 20 * Math.log10(peak)) : -160;
    onLevel(Math.max(0, Math.min(1, (db + 60) / 50)), db);
  }, 80);

  recorder.start(250);
  let finished = false;
  const release = () => {
    window.clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    void audio.close().catch(() => undefined);
  };

  return {
    metering: true,
    stop: () =>
      new Promise((resolve) => {
        if (finished) return resolve(null);
        finished = true;
        const type = recorder.mimeType || mimeType || "audio/webm";
        const done = () => {
          release();
          const blob = new Blob(chunks, { type });
          // Under ~0.15 s of audio: nothing worth sending.
          resolve(blob.size < 700 ? null : { blob, mimeType: type.split(";")[0] });
        };
        if (recorder.state === "inactive") return done();
        recorder.onstop = done;
        recorder.stop();
      }),
    cancel: () => {
      if (finished) return;
      finished = true;
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      release();
    },
  };
}

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Reads a question aloud (the phone's spoken replies setting). */
export function speak(text: string) {
  if (!canSpeak()) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-NG";
    window.speechSynthesis.speak(u);
  } catch {
    /* not available */
  }
}

export function stopSpeaking() {
  if (!canSpeak()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* not available */
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  return btoa(binary);
}
