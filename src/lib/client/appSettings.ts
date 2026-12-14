"use client";

// This device's own preferences, as the phone keeps them (lib/appSettings.ts):
// the daily summary reminder, automatic day close, linking restocks to goods
// bought, and voice. Same storage key and defaults as the phone.
import { useSyncExternalStore } from "react";

const KEY = "record-am:app-settings:v1";

export interface AppSettings {
  dailySummaryEnabled: boolean;
  dailySummaryTime: string;
  autoCloseEnabled: boolean;
  autoCloseTime: string;
  inventoryPurchaseSyncEnabled: boolean;
  autoCloseLastRunByBranch: Record<string, string>;
  voiceAssistantEnabled: boolean;
  voiceTtsEnabled: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  dailySummaryEnabled: true,
  dailySummaryTime: "20:00",
  autoCloseEnabled: false,
  autoCloseTime: "21:00",
  inventoryPurchaseSyncEnabled: true,
  autoCloseLastRunByBranch: {},
  voiceAssistantEnabled: true,
  voiceTtsEnabled: true,
};

export function normalizeTimeInput(value: string, fallback = "20:00"): string {
  const match = value.trim().match(/^(\d{1,2})(?::(\d{1,2}))?$/);
  if (!match) return fallback;
  const hour = Number(match[1]);
  const minute = match[2] === undefined ? 0 : Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return fallback;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export const isValidTimeInput = (value: string) => normalizeTimeInput(value, "__invalid__") !== "__invalid__";

export function getTimeParts(value: string, fallback = "20:00") {
  const normalized = normalizeTimeInput(value, fallback);
  const [hour, minute] = normalized.split(":").map(Number);
  return { hour, minute, normalized };
}

let cache: AppSettings | null = null;
const listeners = new Set<() => void>();

export function getAppSettings(): AppSettings {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<AppSettings>) : {};
    cache = {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      dailySummaryTime: normalizeTimeInput(parsed.dailySummaryTime ?? DEFAULT_APP_SETTINGS.dailySummaryTime, DEFAULT_APP_SETTINGS.dailySummaryTime),
      autoCloseTime: normalizeTimeInput(parsed.autoCloseTime ?? DEFAULT_APP_SETTINGS.autoCloseTime, DEFAULT_APP_SETTINGS.autoCloseTime),
      autoCloseLastRunByBranch: parsed.autoCloseLastRunByBranch ?? {},
    };
  } catch {
    cache = { ...DEFAULT_APP_SETTINGS };
  }
  return cache;
}

export function saveAppSettings(updates: Partial<AppSettings>): AppSettings {
  const current = getAppSettings();
  const next: AppSettings = {
    ...current,
    ...updates,
    dailySummaryTime: normalizeTimeInput(updates.dailySummaryTime ?? current.dailySummaryTime, DEFAULT_APP_SETTINGS.dailySummaryTime),
    autoCloseTime: normalizeTimeInput(updates.autoCloseTime ?? current.autoCloseTime, DEFAULT_APP_SETTINGS.autoCloseTime),
  };
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* kept for this visit */
  }
  for (const l of listeners) l();
  return next;
}

export function markAutoCloseProcessed(branchId: string, date: string) {
  const current = getAppSettings();
  return saveAppSettings({ autoCloseLastRunByBranch: { ...current.autoCloseLastRunByBranch, [branchId]: date } });
}

export function useAppSettings(): AppSettings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getAppSettings,
    () => DEFAULT_APP_SETTINGS,
  );
}
