"use client";

// Reading and writing spreadsheets in the browser for the import screens.
// Excel (.xlsx) and CSV are read here; nothing is uploaded. Old .xls files
// aren't supported: Excel saves them as .xlsx with "Save As".

export type SheetRow = Record<string, unknown>;

/** The first sheet as rows keyed by the header row, as the phone's sheet_to_json. */
export async function readSpreadsheet(file: File): Promise<SheetRow[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || file.type === "text/csv") {
    const Papa = (await import("papaparse")).default;
    const text = await file.text();
    const parsed = Papa.parse<SheetRow>(text, { header: true, skipEmptyLines: true });
    return parsed.data;
  }
  if (name.endsWith(".xls")) throw new Error("Old Excel files (.xls) can't be read here. In Excel, choose Save As and pick .xlsx, or save as CSV.");
  if (!name.endsWith(".xlsx")) throw new Error("Choose an Excel (.xlsx) or CSV file.");
  const readXlsxFile = (await import("read-excel-file/browser")).default;
  const sheets = await readXlsxFile(file);
  const rows = sheets[0]?.data ?? [];
  const header = (rows[0] ?? []).map((h) => String(h ?? "").trim());
  return rows
    .slice(1)
    .filter((r) => r.some((c) => c !== null && String(c).trim() !== ""))
    .map((r) => Object.fromEntries(header.map((h, i) => [h || `Column ${i + 1}`, r[i] ?? ""])));
}

/** Downloads a template workbook with a header row and examples. */
export async function downloadTemplate(fileName: string, sheet: string, headers: string[], rows: (string | number)[][], widths: number[]) {
  const writeXlsxFile = (await import("write-excel-file/browser")).default;
  const data = [headers.map((h) => ({ value: h, fontWeight: "bold" as const })), ...rows.map((r) => r.map((v) => ({ value: v })))];
  await writeXlsxFile(data, { sheet, columns: widths.map((width) => ({ width })), stickyRowsCount: 1 }).toFile(fileName);
}

/**
 * The column whose header matches one of these names (spaces and symbols
 * ignored). Exact names win over partial ones, in the order given, and a
 * column is only used once. (The phone takes the first header that merely
 * contains a name, so "price" picks "Cost Price" as the selling price.)
 */
export function columnFinder(rows: SheetRow[]) {
  const keys = Object.keys(rows[0] ?? {});
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const used = new Set<string>();
  return (...synonyms: string[]) => {
    const wanted = synonyms.map(clean);
    const free = keys.filter((k) => !used.has(k));
    const hit =
      wanted.map((w) => free.find((k) => clean(k) === w)).find(Boolean) ??
      wanted.map((w) => free.find((k) => clean(k).includes(w))).find(Boolean);
    if (hit) used.add(hit);
    return hit;
  };
}

export const cleanString = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim().replace(/\s+/g, " "));
export const cleanNumber = (v: unknown) => {
  if (v === undefined || v === null || v === "") return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v).replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
export const hasNumber = (v: unknown) => (typeof v === "number" ? Number.isFinite(v) : v !== undefined && v !== null && String(v).trim() !== "" && /[0-9]/.test(String(v)));
