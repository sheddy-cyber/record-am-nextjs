"use client";

// The voice conversation (the phone's store/voiceStore.ts):
//
//   listening → processing → question ↺ (answer by voice, typing or a click)
//                           → review (editable cards) → saving → saved
//                           → error (retry / type)
//
// Every async step carries a session number; a result that arrives after the
// sheet was closed or restarted is dropped. Nothing is saved without the
// person's click on Save, and each draft has a key so it can't be saved twice.
// Unlike the phone, what is said offline isn't kept for later, and there is
// no Undo: a saved record is changed or deleted from its own screen.

import { useSyncExternalStore } from "react";
import { dbMessage } from "@/lib/client/db";
import { askVoiceAgent, today, voiceCatalogue, VoiceError, type VoiceData } from "./client";
import { createEndpointer, type EndpointEvent } from "./endpointer";
import { interpret } from "./interpret";
import type { ModelResult, VoiceTurn } from "./model";
import { blobToBase64, canRecord, openMicrophone, speak, startRecording, stopSpeaking, type Recording } from "./recorder";
import { saveVoiceDraft, undoVoiceRecord, type SaveContext, type SavedVoiceRecord } from "./save";
import type { VoiceDraft, VoiceQuestion, VoiceQuestionOption, VoiceStage } from "./types";

export const MAX_RECORDING_SECONDS = 30;
/** How long Undo stays offered after saving. */
export const UNDO_SECONDS = 10;

/** Reading questions aloud (the phone's spoken replies setting), kept on this device. */
const SPEAK_KEY = "record-am:voice-speak";
export function speakingOn(): boolean {
  try {
    return localStorage.getItem(SPEAK_KEY) === "1";
  } catch {
    return false;
  }
}
export function setSpeaking(on: boolean) {
  try {
    localStorage.setItem(SPEAK_KEY, on ? "1" : "0");
  } catch {
    /* private mode */
  }
  if (!on) stopSpeaking();
  set({ speakOn: on });
}

export type VoiceErrorState = {
  kind: "offline" | "busy" | "timeout" | "no_speech" | "service" | "signed_out" | "too_long" | "mic_denied" | "mic_blocked" | "unsupported" | "save" | "undo";
  message: string;
  suggestion?: string;
};

export interface DraftEntry {
  key: string;
  draft: VoiceDraft;
  saved?: boolean;
}

export interface VoiceState {
  isOpen: boolean;
  stage: VoiceStage;
  level: number;
  seconds: number;
  heardSpeech: boolean;
  /** What was heard in the latest turn. */
  transcript: string;
  /** Everything heard in this conversation (numbers are checked against it). */
  heard: string[];
  turns: VoiceTurn[];
  question: VoiceQuestion | null;
  drafts: DraftEntry[];
  error: VoiceErrorState | null;
  saved: SavedVoiceRecord[];
  canRetry: boolean;
  undoing: boolean;
  /** Everything saved from this command was taken back. */
  undone: boolean;
  speakOn: boolean;
}

const FRESH: Omit<VoiceState, "isOpen" | "speakOn"> = {
  undoing: false,
  undone: false,
  stage: "idle",
  level: 0,
  seconds: 0,
  heardSpeech: false,
  transcript: "",
  heard: [],
  turns: [],
  question: null,
  drafts: [],
  error: null,
  saved: [],
  canRetry: false,
};

// ── State ────────────────────────────────────────────────────────────────────
let state: VoiceState = { isOpen: false, speakOn: false, ...FRESH };
const listeners = new Set<() => void>();
const get = () => state;
function set(patch: Partial<VoiceState> | ((s: VoiceState) => Partial<VoiceState>)) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useVoice = () => useSyncExternalStore(subscribe, get, get);

// ── Runtime (not render state) ───────────────────────────────────────────────
let session = 0;
let recording: Recording | null = null;
let tick: ReturnType<typeof setInterval> | null = null;
let inflight: AbortController | null = null;
let lastResult: ModelResult | null = null;
let overrides: Record<string, string> = {};
let lastInput: { audio?: { base64: string; mimeType: string }; text?: string } | null = null;
let answering = false;
let startedAt = 0;
let smoothed = 0;
/** What the shop knows, and who is saving: set by the sheet on every render. */
let data: (VoiceData & Omit<SaveContext, "products" | "customers" | "debts" | "branchId">) | null = null;

export function setVoiceData(next: typeof data) {
  data = next;
}

const newKey = () => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function stopTimers() {
  if (tick) clearInterval(tick);
  tick = null;
}
function abortInflight() {
  inflight?.abort();
  inflight = null;
}
function dropRecording() {
  const rec = recording;
  recording = null;
  rec?.cancel();
}

/** Re-runs the checks on the latest reading with the person's picks applied. */
function recompute(mySession: number) {
  if (!data) return;
  const outcome = interpret(lastResult, { transcript: get().heard.join(" . "), today: today().day, ...voiceCatalogue(data), overrides });
  if (mySession !== session) return;
  if (outcome.status === "ready") {
    set({ stage: "review", question: null, drafts: outcome.drafts.map((draft) => ({ key: newKey(), draft })), error: null });
  } else if (outcome.status === "ask") {
    set({ stage: "question", question: outcome.question ?? null, drafts: [], error: null });
    if (get().speakOn && outcome.question) speak(outcome.question.text);
  } else {
    set({
      stage: "error",
      drafts: [],
      question: null,
      error: { kind: "unsupported", message: outcome.message ?? "I can't record that.", suggestion: outcome.suggestion },
    });
  }
}

/** Sends one turn (audio or text) and moves to the next stage. */
async function send(input: NonNullable<typeof lastInput>) {
  if (!data) return;
  const mySession = ++session;
  lastInput = input;
  const history = answering ? get().turns : [];
  if (!answering) {
    overrides = {};
    set({ heard: [], turns: [] });
  }
  set({ stage: "processing", error: null, canRetry: false, transcript: input.text ?? (answering ? "" : get().transcript) });
  const controller = new AbortController();
  inflight = controller;
  try {
    const reply = await askVoiceAgent({ ...input, history, data, signal: controller.signal });
    if (mySession !== session) return;
    lastResult = reply.result;
    set((s) => ({
      transcript: reply.transcript,
      heard: [...s.heard, reply.transcript],
      turns: [...s.turns, { transcript: reply.transcript, result: reply.result }],
    }));
    answering = false;
    recompute(mySession);
  } catch (err) {
    if (mySession !== session || controller.signal.aborted) return;
    if (err instanceof VoiceError) {
      set({
        stage: "error",
        canRetry: err.kind !== "no_speech" && err.kind !== "signed_out",
        error: {
          kind: err.kind,
          message: err.message,
          suggestion:
            err.kind === "offline"
              ? "Voice needs a connection. Record it from its own screen, or try again when you're back online."
              : err.kind === "no_speech"
                ? "Speak a little closer to the microphone, or type it."
                : err.kind === "busy"
                  ? `Try again in about ${err.retryAfter ?? 30} seconds, or type it.`
                  : err.kind === "timeout"
                    ? "The connection is slow. Try again, or type it."
                    : err.kind === "service"
                      ? "Try again in a moment, or type it."
                      : undefined,
        },
      });
      return;
    }
    set({ stage: "error", canRetry: true, error: { kind: "service", message: "Something went wrong.", suggestion: "Try again, or type it." } });
  } finally {
    if (inflight === controller) inflight = null;
  }
}

export const voice = {
  open() {
    session += 1;
    stopTimers();
    abortInflight();
    lastResult = null;
    overrides = {};
    answering = false;
    set({ isOpen: true, speakOn: speakingOn(), ...FRESH });
    if (canRecord()) void voice.startListening();
  },

  close() {
    session += 1;
    stopTimers();
    abortInflight();
    dropRecording();
    stopSpeaking();
    answering = false;
    set({ isOpen: false, ...FRESH });
  },

  async startListening() {
    const wasQuestion = get().stage === "question";
    const mySession = ++session;
    stopTimers();
    abortInflight();
    dropRecording();
    // Don't record the app reading its own question.
    stopSpeaking();
    answering = wasQuestion;
    set({ stage: "listening", level: 0, seconds: 0, heardSpeech: false, error: null, canRetry: false });

    const mic = await openMicrophone();
    if (mySession !== session) {
      if ("stream" in mic) mic.stream.getTracks().forEach((t) => t.stop());
      return;
    }
    if ("error" in mic) {
      set({
        stage: "error",
        error:
          mic.error === "blocked"
            ? { kind: "mic_blocked", message: "Microphone access is off for this site.", suggestion: "Allow it from the lock icon next to the web address, or type instead." }
            : mic.error === "unsupported"
              ? { kind: "mic_denied", message: "This browser can't record here.", suggestion: "Type what happened instead." }
              : { kind: "mic_denied", message: "Record Am needs the microphone to hear you.", suggestion: "Allow it when the browser asks, or type instead." },
      });
      return;
    }

    startedAt = Date.now();
    smoothed = 0;
    // Decides when the person has finished, relative to the room's own noise.
    const endpointer = createEndpointer();
    const onEndpoint = (event: EndpointEvent) => {
      if (mySession !== session) return;
      if (event === "speech_start") set({ heardSpeech: true });
      else if (event === "end" || event === "unsure" || event === "max_length") void voice.stopListening();
      else if (event === "no_speech") {
        voice.cancelListening();
        set({ stage: "error", error: { kind: "no_speech", message: "I didn't hear anything.", suggestion: "Click the mic and speak, or type it." } });
      }
    };
    try {
      recording = startRecording(mic.stream, (level, db) => {
        if (mySession !== session) return;
        smoothed = smoothed * 0.55 + level * 0.45;
        set({ level: smoothed });
        onEndpoint(endpointer.push(Date.now() - startedAt, db));
      });
      tick = setInterval(() => {
        if (mySession !== session) return;
        const elapsed = Date.now() - startedAt;
        set({ seconds: Math.floor(elapsed / 1000) });
        // Keeps time moving if loudness readings pause for a moment.
        onEndpoint(endpointer.tick(elapsed));
      }, 250);
    } catch {
      mic.stream.getTracks().forEach((t) => t.stop());
      stopTimers();
      set({ stage: "error", error: { kind: "service", message: "The microphone could not start.", suggestion: "Close other apps using it, or type instead." } });
    }
  },

  cancelListening() {
    stopTimers();
    dropRecording();
    set({ level: 0 });
  },

  async stopListening() {
    const rec = recording;
    if (!rec || get().stage !== "listening") return;
    recording = null;
    stopTimers();
    const mySession = session;
    set({ stage: "processing", level: 0 });
    const audio = await rec.stop();
    if (mySession !== session) return;
    if (!audio) {
      set({ stage: "error", error: { kind: "no_speech", message: "Nothing was recorded.", suggestion: "Move closer to the microphone and try again, or type it." } });
      return;
    }
    await send({ audio: { base64: await blobToBase64(audio.blob), mimeType: audio.mimeType } });
  },

  async submitText(text: string) {
    const t = text.trim();
    if (!t) return;
    answering = get().stage === "question" || (get().stage === "listening" && get().question !== null);
    voice.cancelListening();
    await send({ text: t });
  },

  /** Stops listening to type instead. */
  pauseForTyping() {
    if (get().stage !== "listening") return;
    voice.cancelListening();
    session += 1;
    set({ stage: get().question ? "question" : "idle" });
  },

  choose(option: VoiceQuestionOption) {
    overrides = { ...overrides, [option.key]: option.value };
    recompute(++session);
  },

  updateDraft(index: number, draft: VoiceDraft) {
    set((s) => ({ drafts: s.drafts.map((d, i) => (i === index ? { ...d, draft } : d)) }));
  },

  removeDraft(index: number) {
    const drafts = get().drafts.filter((_, i) => i !== index);
    set({ drafts, stage: drafts.length ? "review" : "idle" });
  },

  async saveAll() {
    if (get().stage === "saving" || !data) return;
    const ctx = data;
    const mySession = session;
    set({ stage: "saving", error: null });
    const transcript = get().heard.join(" . ");
    const saved = [...get().saved];
    for (let i = 0; i < get().drafts.length; i++) {
      const entry = get().drafts[i];
      if (entry.saved) continue;
      try {
        const record = await saveVoiceDraft(entry.draft, entry.key, transcript, {
          businessId: ctx.businessId,
          branchId: ctx.branchId,
          userId: ctx.userId,
          canManageStock: ctx.canManageStock,
          suppliers: ctx.suppliers,
          products: ctx.products,
          customers: ctx.customers,
          debts: ctx.debts,
        });
        saved.push(record);
        set((s) => ({ drafts: s.drafts.map((d, j) => (j === i ? { ...d, saved: true } : d)), saved }));
      } catch (err) {
        if (mySession !== session) return;
        // Problems found here are worded for the person; the server's go through dbMessage.
        const message =
          err instanceof Error && err.name === "Error" ? err.message : dbMessage(err as { message?: string }, "That could not be saved. Nothing was recorded; try again.");
        set({ stage: "review", error: { kind: "save", message } });
        return;
      }
    }
    if (mySession !== session) return;
    set({ stage: "saved" });
    if (get().speakOn) speak(saved.length === 1 ? "Saved." : `Saved ${saved.length} records.`);
  },

  /** Takes back everything this command saved, newest first (the phone's Undo). */
  async undo() {
    const records = get().saved;
    if (!records.length || get().undoing || !data) return;
    const ctx = data;
    set({ undoing: true, error: null });
    const left = [...records];
    try {
      for (const record of [...records].reverse()) {
        await undoVoiceRecord(record, ctx);
        left.pop();
      }
      set({ undoing: false, undone: true, saved: [] });
    } catch (err) {
      set({
        undoing: false,
        saved: left,
        error: {
          kind: "undo",
          message: "Undo didn't finish.",
          suggestion:
            (err instanceof Error && err.name === "Error" ? err.message : dbMessage(err as { message?: string }, "")) ||
            "Check the record and delete it from its own screen.",
        },
      });
    }
  },

  async retry() {
    if (lastInput) await send(lastInput);
  },

  startOver() {
    session += 1;
    stopTimers();
    abortInflight();
    dropRecording();
    lastResult = null;
    overrides = {};
    answering = false;
    set({ ...FRESH });
  },
};
