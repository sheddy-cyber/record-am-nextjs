"use client";

// The voice conversation (the phone's store/voiceStore.ts):
//
//   listening → processing → question ↺ (answer by voice, typing or a click)
//                           → review (editable cards; a spoken correction
//                             such as "no, he owes 2000" updates them)
//                           → saving → saved (Undo)
//                           → error (retry / type)
//
// What was said is understood in the browser by the voice engine (./engine):
// the whole sentence is read into commands, everything that can be worked out
// is, and only what is truly missing is asked, one question at a time. The
// server is used for speech-to-text and, only when the engine cannot make
// sense of a sentence, for the language model's reading.
//
// Every async step carries a session number; a result that arrives after the
// sheet was closed or restarted is dropped. Nothing is saved without the
// person's click on Save, and each draft has a key so it can't be saved twice.
// Unlike the phone, what is said offline isn't kept for later.

import { useSyncExternalStore } from "react";
import { dbMessage } from "@/lib/client/db";
import { engineContext, readWithModel, rememberAliases, transcribe, VoiceError, type VoiceData } from "./client";
import { answerTurn, chooseOption, startTurn, withCardEdit, withoutCard, type Pending, type Turn } from "./engine/dialogue";
import { createEndpointer, type EndpointEvent } from "./endpointer";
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
  kind:
    | "offline"
    | "busy"
    | "timeout"
    | "no_speech"
    | "service"
    | "signed_out"
    | "too_long"
    | "mic_denied"
    | "mic_blocked"
    | "unsupported"
    | "save"
    | "undo"
    | "not_changed";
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
  /** Everything heard in this conversation. */
  heard: string[];
  question: VoiceQuestion | null;
  drafts: DraftEntry[];
  error: VoiceErrorState | null;
  saved: SavedVoiceRecord[];
  canRetry: boolean;
  undoing: boolean;
  /** Everything saved from this command was taken back. */
  undone: boolean;
  speakOn: boolean;
  /** The next thing said changes the cards on screen instead of starting again. */
  correcting: boolean;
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
  question: null,
  drafts: [],
  error: null,
  saved: [],
  canRetry: false,
  correcting: false,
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
/** The conversation so far: the commands understood and the question asked. */
let pending: Pending | null = null;
let lastInput: { audio?: { base64: string; mimeType: string }; text?: string; answering: boolean } | null = null;
let startedAt = 0;
let smoothed = 0;
/** What the shop knows, and who is saving: set by the sheet on every render. */
let data: (VoiceData & Pick<SaveContext, "userId" | "canManageStock">) | null = null;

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

/** How far a turn got: a finished record beats a question, a question beats "couldn't tell". */
const progress = (t: Turn) =>
  t.status === "ready" ? 3 : t.status === "ask" ? (t.question.slot.field === "action" ? 1 : 2) : t.status === "unsupported" ? 0 : -1;

/** The engine could not make sense of the sentence: worth asking the language model. */
const needsModel = (t: Turn) =>
  (t.status === "unsupported" && !t.final) ||
  (t.status === "ask" && (t.question.slot.field === "action" || (t.question.slot.field === "items" && t.state.unknown.length > 0)));

/** Shows the result of a turn: a question, the cards, or why it couldn't be recorded. */
function show(turn: Turn, mySession: number, answering: boolean) {
  if (mySession !== session) return;
  if (turn.status === "cancelled") {
    voice.startOver();
    set({ stage: "error", error: { kind: "unsupported", message: "Cancelled. Nothing was recorded." } });
    return;
  }
  if (turn.status === "ask") {
    pending = turn.state;
    set({ stage: "question", question: turn.question, drafts: [], error: null, correcting: false });
    if (get().speakOn) speak(turn.question.text);
    return;
  }
  if (turn.status === "ready") {
    pending = turn.state;
    set({ stage: "review", question: null, drafts: turn.drafts.map((draft) => ({ key: newKey(), draft })), error: null, correcting: false });
    return;
  }
  // A change that could not be applied: keep the cards and say so.
  if (answering && get().drafts.length) {
    set({ stage: "review", correcting: false, error: { kind: "not_changed", message: turn.message } });
    return;
  }
  set({
    stage: "error",
    drafts: [],
    question: null,
    correcting: false,
    // A sentence that is clearly not a record already says where to go instead.
    error: { kind: "unsupported", message: turn.message, suggestion: turn.final ? undefined : "Try saying it another way, or type it." },
  });
}

/** Works out what a sentence or an answer means, in the browser first. */
async function understand(text: string, mySession: number, answering: boolean, signal: AbortSignal) {
  if (!data) return;
  const shop = data;
  if (answering && pending) {
    show(answerTurn(pending, text, engineContext(shop)), mySession, true);
    return;
  }
  let turn = startTurn(text, engineContext(shop));
  if (needsModel(turn)) {
    // A second reading from the language model; the engine's own stands if it is no better.
    try {
      const reading = await readWithModel({ text, data: shop, signal });
      if (mySession !== session) return;
      if (reading) {
        const modelTurn = startTurn(text, engineContext(shop), reading);
        if (progress(modelTurn) > progress(turn)) turn = modelTurn;
      }
    } catch {
      // Offline, busy or the service had a problem: keep the engine's reading.
    }
  }
  show(turn, mySession, false);
}

/** One turn, spoken or typed: speech-to-text if needed, then understanding. */
async function hear(input: { audio?: { base64: string; mimeType: string }; text?: string }, answering: boolean) {
  if (!data) return;
  const shop = data;
  const mySession = ++session;
  lastInput = { ...input, answering };
  if (!answering) {
    pending = null;
    set({ heard: [], drafts: [], question: null });
  }
  set({ stage: "processing", error: null, canRetry: false, transcript: input.text ?? "" });
  const controller = new AbortController();
  inflight = controller;
  try {
    let text = input.text?.trim() ?? "";
    if (!text && input.audio) text = await transcribe({ audio: input.audio, data: shop, signal: controller.signal });
    if (mySession !== session) return;
    set((s) => ({ transcript: text, heard: [...s.heard, text] }));
    await understand(text, mySession, answering, controller.signal);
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
              ? "Type it instead: typing works without the voice service."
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

/** The next thing said answers the question or changes the cards. */
function isAnswering() {
  const s = get();
  return Boolean(pending) && (s.stage === "question" || s.correcting || (s.stage === "listening" && (s.question !== null || s.correcting)));
}

export const voice = {
  open() {
    session += 1;
    stopTimers();
    abortInflight();
    pending = null;
    set({ isOpen: true, speakOn: speakingOn(), ...FRESH });
    if (canRecord()) void voice.startListening();
  },

  close() {
    session += 1;
    stopTimers();
    abortInflight();
    dropRecording();
    stopSpeaking();
    pending = null;
    set({ isOpen: false, ...FRESH });
  },

  async startListening() {
    const keepState = get().stage === "question" || get().correcting;
    const mySession = ++session;
    stopTimers();
    abortInflight();
    dropRecording();
    // Don't record the app reading its own question.
    stopSpeaking();
    if (!keepState) set({ correcting: false });
    set({ stage: "listening", level: 0, seconds: 0, heardSpeech: false, error: null, canRetry: false });

    const mic = await openMicrophone();
    if (mySession !== session) {
      if ("stream" in mic) mic.stream.getTracks().forEach((t) => t.stop());
      return;
    }
    if ("error" in mic) {
      const error: VoiceErrorState =
        mic.error === "blocked"
          ? { kind: "mic_blocked", message: "Microphone access is off for this site.", suggestion: "Allow it from the lock icon next to the web address, or type instead." }
          : mic.error === "unsupported"
            ? { kind: "mic_denied", message: "This browser can't record here.", suggestion: "Type what happened instead." }
            : { kind: "mic_denied", message: "Record Am needs the microphone to hear you.", suggestion: "Allow it when the browser asks, or type instead." };
      // A change to the cards, or an answer, that can't be said: keep the cards or the question.
      const s = get();
      if (s.correcting && s.drafts.length) set({ stage: "review", correcting: false, error });
      else if (s.question) set({ stage: "question", error });
      else set({ stage: "error", error });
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
    const answering = isAnswering();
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
    await hear({ audio: { base64: await blobToBase64(audio.blob), mimeType: audio.mimeType } }, answering);
  },

  async submitText(text: string) {
    const t = text.trim();
    if (!t) return;
    const answering = isAnswering();
    voice.cancelListening();
    await hear({ text: t }, answering);
  },

  /** Stops listening to type instead. */
  pauseForTyping() {
    if (get().stage !== "listening") return;
    voice.cancelListening();
    session += 1;
    set({ stage: get().question ? "question" : get().correcting ? "review" : "idle" });
  },

  choose(option: VoiceQuestionOption) {
    if (!pending || !data) return;
    show(chooseOption(pending, option.value, engineContext(data)), ++session, true);
  },

  /**
   * The V key while the sheet is open, as the mic button would: finishes
   * speaking, starts listening (a new command or an answer), or starts a
   * spoken change to the cards. Does nothing while working or after saving.
   */
  pressMic() {
    const s = get();
    if (!canRecord()) return;
    if (s.stage === "listening") void voice.stopListening();
    else if (s.stage === "idle" || s.stage === "question" || s.stage === "error") void voice.startListening();
    else if (s.stage === "review" && !s.drafts.some((d) => d.saved)) {
      voice.startCorrection();
      void voice.startListening();
    }
  },

  /** Say or type a change to the cards being checked. */
  startCorrection() {
    if (!pending || get().stage !== "review") return;
    set({ correcting: true, error: null });
  },

  /** Back to the cards without a change. */
  stopCorrection() {
    set({ correcting: false });
  },

  updateDraft(index: number, draft: VoiceDraft) {
    // Kept in the conversation too, so a correction said next builds on the card.
    if (pending) pending = withCardEdit(pending, index, draft);
    set((s) => ({ drafts: s.drafts.map((d, i) => (i === index ? { ...d, draft } : d)) }));
  },

  removeDraft(index: number) {
    if (pending) pending = withoutCard(pending, index);
    const drafts = get().drafts.filter((_, i) => i !== index);
    set({ drafts, stage: drafts.length ? "review" : "idle" });
  },

  async saveAll() {
    if (get().stage === "saving" || !data) return;
    const ctx = data;
    const mySession = session;
    set({ stage: "saving", error: null, correcting: false });
    const transcript = get().heard.join(" · ");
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
    // Names the person picked ("charger" → HP Charger) are remembered for next time.
    if (pending) rememberAliases(ctx.businessId, pending.learned);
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
    if (!lastInput) return;
    const { answering, ...input } = lastInput;
    await hear(input, answering);
  },

  startOver() {
    session += 1;
    stopTimers();
    abortInflight();
    dropRecording();
    pending = null;
    set({ ...FRESH });
  },
};
