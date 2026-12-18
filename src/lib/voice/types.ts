// Copied from the Record Am phone app (lib/voice/types.ts). Keep the two in step.
// ============================================================
// RECORD AM - voice drafts
// What a spoken command becomes: one draft per record, shown on an editable
// card and saved only when the user approves it. The shapes are the voice
// engine's (lib/voice/engine/types.ts); this file adds what the app keeps.
// ============================================================

export type {
  DebtDraft,
  DraftAccount,
  DraftPerson,
  EngineAccount as VoiceAccount,
  ExpenseDraft,
  Origin,
  PaymentAllocation,
  PaymentDraft,
  SaleDraft,
  SaleLine,
  Slot,
  StockDraft,
  StockLine,
  VoiceDraft,
  VoiceKind,
  VoicePayMethod,
  VoiceQuestion,
  VoiceQuestionOption,
} from './engine/types';
export type { EnginePerson as VoicePerson, EngineProduct as VoiceProduct } from './engine/match';
export type { OpenDebt as VoiceOpenDebt } from './engine/build';

export type VoiceStage = 'idle' | 'listening' | 'processing' | 'question' | 'review' | 'saving' | 'saved' | 'error';
