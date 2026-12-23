import type { FormSettings, QuestionItem, SessionId, SessionQuestionsMap, TestSubmission } from '../types';
import {
  DEFAULT_SETTINGS,
  DEFAULT_ANSWER_KEYS_SESI_1,
  DEFAULT_ANSWER_KEYS_SESI_2,
  DEFAULT_ANSWER_KEYS_SESI_3,
  buildQuestions,
  extractKeysFromQuestions,
} from '../data/defaultConfig';
import {
  saveSubmissionToSupabase,
  deleteSubmissionFromSupabase,
  clearAllSubmissionsFromSupabase,
} from './supabase';
import * as XLSX from 'xlsx';

const SETTINGS_KEY = 'ati_form_settings_v5';
const KEYS_1_KEY = 'ati_answer_keys_sesi_1_v1';
const KEYS_2_KEY = 'ati_answer_keys_sesi_2_v1';
const KEYS_3_KEY = 'ati_answer_keys_sesi_3_v5';
const QUESTIONS_1_KEY = 'ati_questions_sesi_1_v1';
const QUESTIONS_2_KEY = 'ati_questions_sesi_2_v1';
const QUESTIONS_3_KEY = 'ati_questions_sesi_3_v1';
const SUBMISSIONS_KEY = 'ati_submissions_v1';
const DELETED_IDS_KEY = 'ati_deleted_submissions_v1';
const CLEAR_TIMESTAMP_KEY = 'ati_cleared_at_v1';

export function loadSettings(): FormSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      sessions: {
        ...DEFAULT_SETTINGS.sessions,
        ...(parsed.sessions || {}),
        1: {
          ...DEFAULT_SETTINGS.sessions[1],
          ...(parsed.sessions?.[1] || {}),
          optionsTemplate:
            Array.isArray(parsed.sessions?.[1]?.optionsTemplate) && parsed.sessions[1].optionsTemplate.length > 0
              ? parsed.sessions[1].optionsTemplate
              : DEFAULT_SETTINGS.sessions[1].optionsTemplate,
          optionLabelsTemplate:
            parsed.sessions?.[1]?.optionLabelsTemplate ?? DEFAULT_SETTINGS.sessions[1].optionLabelsTemplate,
        },
        2: {
          ...DEFAULT_SETTINGS.sessions[2],
          ...(parsed.sessions?.[2] || {}),
          title: parsed.sessions?.[2]?.title?.includes('Benar / Salah')
            ? DEFAULT_SETTINGS.sessions[2].title
            : (parsed.sessions?.[2]?.title || DEFAULT_SETTINGS.sessions[2].title),
          description: parsed.sessions?.[2]?.description?.includes('Benar')
            ? DEFAULT_SETTINGS.sessions[2].description
            : (parsed.sessions?.[2]?.description || DEFAULT_SETTINGS.sessions[2].description),
          optionsTemplate:
            Array.isArray(parsed.sessions?.[2]?.optionsTemplate) && parsed.sessions[2].optionsTemplate.length > 0
              ? parsed.sessions[2].optionsTemplate
              : DEFAULT_SETTINGS.sessions[2].optionsTemplate,
          optionLabelsTemplate:
            parsed.sessions?.[2]?.optionLabelsTemplate ?? DEFAULT_SETTINGS.sessions[2].optionLabelsTemplate,
        },
        3: {
          ...DEFAULT_SETTINGS.sessions[3],
          ...(parsed.sessions?.[3] || {}),
          description: parsed.sessions?.[3]?.description?.includes('Sesuai')
            ? DEFAULT_SETTINGS.sessions[3].description
            : (parsed.sessions?.[3]?.description || DEFAULT_SETTINGS.sessions[3].description),
          optionsTemplate:
            Array.isArray(parsed.sessions?.[3]?.optionsTemplate) && parsed.sessions[3].optionsTemplate.length > 0
              ? parsed.sessions[3].optionsTemplate
              : DEFAULT_SETTINGS.sessions[3].optionsTemplate,
          optionLabelsTemplate:
            parsed.sessions?.[3]?.optionLabelsTemplate ?? DEFAULT_SETTINGS.sessions[3].optionLabelsTemplate,
          totalQuestions:
            typeof parsed.sessions?.[3]?.totalQuestions === 'number'
              ? parsed.sessions[3].totalQuestions
              : DEFAULT_SETTINGS.sessions[3].totalQuestions,
          shuffleQuestions:
            typeof parsed.sessions?.[3]?.shuffleQuestions === 'boolean'
              ? parsed.sessions[3].shuffleQuestions
              : DEFAULT_SETTINGS.sessions[3].shuffleQuestions,
          showReferencePdf:
            typeof parsed.sessions?.[3]?.showReferencePdf === 'boolean'
              ? parsed.sessions[3].showReferencePdf
              : DEFAULT_SETTINGS.sessions[3].showReferencePdf,
        },
      },
      supabaseUrl: parsed.supabaseUrl || DEFAULT_SETTINGS.supabaseUrl,
      supabaseAnonKey: parsed.supabaseAnonKey || DEFAULT_SETTINGS.supabaseAnonKey,
      timerMode: parsed.timerMode || DEFAULT_SETTINGS.timerMode,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: FormSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.error('Failed to save settings:', e);
  }
}

export function loadAnswerKeys(): {
  1: Record<number, string>;
  2: Record<number, string>;
  3: Record<number, string>;
} {
  const parseOr = (key: string, fallback: Record<number, string>) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };

  return {
    1: parseOr(KEYS_1_KEY, DEFAULT_ANSWER_KEYS_SESI_1),
    2: parseOr(KEYS_2_KEY, DEFAULT_ANSWER_KEYS_SESI_2),
    3: parseOr(KEYS_3_KEY, DEFAULT_ANSWER_KEYS_SESI_3),
  };
}

export function saveAnswerKeys(session: 1 | 2 | 3, keys: Record<number, string>): void {
  const k = session === 1 ? KEYS_1_KEY : session === 2 ? KEYS_2_KEY : KEYS_3_KEY;
  try {
    localStorage.setItem(k, JSON.stringify(keys));
  } catch (e) {
    console.error('Failed to save answer keys:', e);
  }
}

export function resetAnswerKeys(): {
  1: Record<number, string>;
  2: Record<number, string>;
  3: Record<number, string>;
} {
  localStorage.removeItem(KEYS_1_KEY);
  localStorage.removeItem(KEYS_2_KEY);
  localStorage.removeItem(KEYS_3_KEY);
  return {
    1: { ...DEFAULT_ANSWER_KEYS_SESI_1 },
    2: { ...DEFAULT_ANSWER_KEYS_SESI_2 },
    3: { ...DEFAULT_ANSWER_KEYS_SESI_3 },
  };
}

function getQuestionsStorageKey(session: SessionId): string {
  return session === 1 ? QUESTIONS_1_KEY : session === 2 ? QUESTIONS_2_KEY : QUESTIONS_3_KEY;
}

function normalizeLoadedQuestions(
  rawList: unknown,
  session: SessionId,
  fallbackOptions: string[],
  fallbackLabels?: Record<string, string>
): QuestionItem[] | null {
  if (!Array.isArray(rawList)) return null;
  const safeFallbackOpts = fallbackOptions.length > 0 ? fallbackOptions : ['A', 'B', 'C', 'D', 'E'];

  const normalized: QuestionItem[] = rawList
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item, idx) => {
      const options =
        Array.isArray(item.options) && item.options.length > 0
          ? item.options.map((o) => String(o).trim().toUpperCase()).filter(Boolean)
          : [...safeFallbackOpts];

      const uniqueOptions = Array.from(new Set(options));
      const finalOptions = uniqueOptions.length > 0 ? uniqueOptions : [...safeFallbackOpts];

      let optionLabels: Record<string, string> | undefined;
      if (item.optionLabels && typeof item.optionLabels === 'object' && !Array.isArray(item.optionLabels)) {
        optionLabels = {};
        for (const [k, v] of Object.entries(item.optionLabels as Record<string, unknown>)) {
          if (typeof v === 'string' && v.trim()) {
            optionLabels[k.trim().toUpperCase()] = v;
          }
        }
        if (Object.keys(optionLabels).length === 0) {
          optionLabels = undefined;
        }
      } else if (fallbackLabels && Object.keys(fallbackLabels).length > 0) {
        optionLabels = { ...fallbackLabels };
      }

      const rawPrompt = typeof item.prompt === 'string' ? item.prompt : '';
      const id = typeof item.id === 'number' && Number.isFinite(item.id) && item.id > 0 ? Math.floor(item.id) : idx + 1;
      const key = typeof item.key === 'string' && item.key.trim() ? item.key.trim().toUpperCase() : finalOptions[0];

      return {
        id,
        session,
        prompt: rawPrompt,
        options: finalOptions,
        optionLabels,
        key,
      };
    });

  // Ensure sequential unique IDs 1..N while keeping existing order
  return normalized.map((q, idx) => ({ ...q, id: idx + 1, session }));
}

export function loadQuestions(
  settings: FormSettings,
  answerKeys: { 1: Record<number, string>; 2: Record<number, string>; 3: Record<number, string> }
): SessionQuestionsMap {
  const loadOne = (session: SessionId): QuestionItem[] => {
    const cfg = settings.sessions[session];
    try {
      const raw = localStorage.getItem(getQuestionsStorageKey(session));
      if (raw) {
        const parsed = JSON.parse(raw);
        const normalized = normalizeLoadedQuestions(parsed, session, cfg.optionsTemplate, cfg.optionLabelsTemplate);
        if (normalized) return normalized;
      }
    } catch (e) {
      console.error(`Failed to load custom questions for session ${session}:`, e);
    }
    return buildQuestions(
      session,
      answerKeys[session],
      cfg.optionsTemplate,
      cfg.totalQuestions,
      cfg.optionLabelsTemplate
    );
  };

  return {
    1: loadOne(1),
    2: loadOne(2),
    3: loadOne(3),
  };
}

export function saveQuestions(session: SessionId, questions: QuestionItem[]): void {
  const storageKey = getQuestionsStorageKey(session);
  try {
    localStorage.setItem(storageKey, JSON.stringify(questions));
    saveAnswerKeys(session, extractKeysFromQuestions(questions));
  } catch (e) {
    console.error(`Failed to save custom questions for session ${session}:`, e);
  }
}

export function resetSessionQuestions(session: SessionId): {
  questions: QuestionItem[];
  keys: Record<number, string>;
  defaultConfig: FormSettings['sessions'][SessionId];
} {
  localStorage.removeItem(getQuestionsStorageKey(session));
  const keyStorage = session === 1 ? KEYS_1_KEY : session === 2 ? KEYS_2_KEY : KEYS_3_KEY;
  localStorage.removeItem(keyStorage);

  const defaultKeys =
    session === 1
      ? { ...DEFAULT_ANSWER_KEYS_SESI_1 }
      : session === 2
      ? { ...DEFAULT_ANSWER_KEYS_SESI_2 }
      : { ...DEFAULT_ANSWER_KEYS_SESI_3 };
  const defaultConfig = {
    ...DEFAULT_SETTINGS.sessions[session],
    optionsTemplate: [...DEFAULT_SETTINGS.sessions[session].optionsTemplate],
    optionLabelsTemplate: DEFAULT_SETTINGS.sessions[session].optionLabelsTemplate
      ? { ...DEFAULT_SETTINGS.sessions[session].optionLabelsTemplate }
      : undefined,
  };
  const questions = buildQuestions(
    session,
    defaultKeys,
    defaultConfig.optionsTemplate,
    defaultConfig.totalQuestions,
    defaultConfig.optionLabelsTemplate
  );

  return { questions, keys: defaultKeys, defaultConfig };
}

export function exportQuestionsToExcel(
  session: SessionId,
  questions: QuestionItem[],
  optionsTemplate: string[]
): void {
  // Collect all unique option codes used across the session so every label column is exported
  const optionSet = new Set<string>(optionsTemplate.map((o) => o.toUpperCase()));
  for (const q of questions) {
    for (const o of q.options) optionSet.add(o.toUpperCase());
  }
  const allOptionCodes = Array.from(optionSet);

  const rows = questions.map((q) => {
    const row: Record<string, string | number> = {
      No: q.id,
      Pertanyaan: q.prompt || '',
      Kunci: q.key || '',
      Opsi: q.options.join(','),
    };
    for (const code of allOptionCodes) {
      row[`Label_${code}`] = q.optionLabels?.[code] || '';
    }
    return row;
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, `Sesi ${session}`);
  const filename = `Bank_Soal_Sesi_${session}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(workbook, filename);
}

export async function importQuestionsFromExcel(
  file: File,
  session: SessionId,
  defaultOptions: string[],
  defaultLabels?: Record<string, string>
): Promise<QuestionItem[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File Excel kosong atau tidak memiliki sheet.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rows.length === 0) {
    throw new Error('Tidak ada baris data soal ditemukan di file Excel.');
  }

  const pickField = (row: Record<string, unknown>, candidates: string[]): string => {
    const keys = Object.keys(row);
    for (const c of candidates) {
      const found = keys.find((k) => k.trim().toLowerCase() === c.toLowerCase());
      if (found !== undefined) {
        return String(row[found] ?? '').trim();
      }
    }
    return '';
  };

  const imported: QuestionItem[] = rows.map((row, idx) => {
    const prompt = pickField(row, ['Pertanyaan', 'Soal', 'Teks Soal', 'Prompt', 'Question']);
    const rawOptions = pickField(row, ['Opsi', 'Pilihan', 'Options']);
    const optionsFromCol = rawOptions
      ? rawOptions
          .split(/[,;|]/)
          .map((o) => o.trim().toUpperCase())
          .filter(Boolean)
      : [];

    const optionLabels: Record<string, string> = {};
    const optionsFromLabelCols: string[] = [];
    for (const [colName, colVal] of Object.entries(row)) {
      const trimmedCol = colName.trim();
      const match = trimmedCol.match(/^(?:Label|Opsi|Pilihan)[_\s]+([A-Za-z0-9]+)$/i);
      if (match) {
        const code = match[1].toUpperCase();
        const val = String(colVal ?? '').trim();
        if (val) {
          optionLabels[code] = val;
          if (!optionsFromLabelCols.includes(code)) {
            optionsFromLabelCols.push(code);
          }
        }
      }
    }

    const finalOptions =
      optionsFromCol.length > 0
        ? Array.from(new Set(optionsFromCol))
        : optionsFromLabelCols.length > 0
        ? Array.from(new Set(optionsFromLabelCols))
        : defaultOptions.length > 0
        ? [...defaultOptions]
        : ['A', 'B', 'C', 'D', 'E'];

    const rawKey = pickField(row, ['Kunci', 'Kunci Jawaban', 'Jawaban', 'Key', 'Answer']).toUpperCase();
    const key = rawKey || finalOptions[0];

    const mergedLabels =
      Object.keys(optionLabels).length > 0
        ? optionLabels
        : defaultLabels && Object.keys(defaultLabels).length > 0
        ? { ...defaultLabels }
        : undefined;

    return {
      id: idx + 1,
      session,
      prompt,
      options: finalOptions,
      optionLabels: mergedLabels,
      key,
    };
  });

  return imported;
}

export function exportQuestionsToJson(
  session: SessionId,
  questions: QuestionItem[],
  sessionConfig: FormSettings['sessions'][SessionId]
): void {
  const payload = {
    version: 1,
    session,
    exportedAt: new Date().toISOString(),
    config: {
      title: sessionConfig.title,
      description: sessionConfig.description,
      optionsTemplate: sessionConfig.optionsTemplate,
      optionLabelsTemplate: sessionConfig.optionLabelsTemplate || {},
      showReferencePdf: sessionConfig.showReferencePdf,
    },
    questions,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Bank_Soal_Sesi_${session}_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importQuestionsFromJson(
  file: File,
  session: SessionId,
  defaultOptions: string[],
  defaultLabels?: Record<string, string>
): Promise<{
  questions: QuestionItem[];
  config?: Partial<FormSettings['sessions'][SessionId]>;
}> {
  const text = await file.text();
  const parsed = JSON.parse(text);
  const rawList = Array.isArray(parsed) ? parsed : parsed?.questions;
  const normalized = normalizeLoadedQuestions(rawList, session, defaultOptions, defaultLabels);
  if (!normalized || normalized.length === 0) {
    throw new Error('Format JSON tidak valid atau tidak berisi daftar soal.');
  }

  let config: Partial<FormSettings['sessions'][SessionId]> | undefined;
  if (parsed && !Array.isArray(parsed) && parsed.config && typeof parsed.config === 'object') {
    config = {
      title: typeof parsed.config.title === 'string' ? parsed.config.title : undefined,
      description: typeof parsed.config.description === 'string' ? parsed.config.description : undefined,
      optionsTemplate:
        Array.isArray(parsed.config.optionsTemplate) && parsed.config.optionsTemplate.length > 0
          ? parsed.config.optionsTemplate.map((o: unknown) => String(o).trim().toUpperCase()).filter(Boolean)
          : undefined,
      optionLabelsTemplate:
        parsed.config.optionLabelsTemplate && typeof parsed.config.optionLabelsTemplate === 'object'
          ? parsed.config.optionLabelsTemplate
          : undefined,
      showReferencePdf:
        typeof parsed.config.showReferencePdf === 'boolean' ? parsed.config.showReferencePdf : undefined,
    };
  }

  return { questions: normalized, config };
}

export function getDeletedSubmissionIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DELETED_IDS_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

export function markSubmissionAsDeleted(id: string): void {
  try {
    const set = getDeletedSubmissionIds();
    set.add(id);
    localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch (e) {
    console.error('Failed to mark submission as deleted:', e);
  }
}

export function getClearTimestamp(): number {
  try {
    const raw = localStorage.getItem(CLEAR_TIMESTAMP_KEY);
    return raw ? parseInt(raw, 10) : 0;
  } catch {
    return 0;
  }
}

export function loadSubmissions(): TestSubmission[] {
  try {
    const raw = localStorage.getItem(SUBMISSIONS_KEY);
    if (!raw) return [];
    const list: TestSubmission[] = JSON.parse(raw);
    const deletedIds = getDeletedSubmissionIds();
    const clearTs = getClearTimestamp();
    return list.filter((s) => {
      if (deletedIds.has(s.id)) return false;
      if (clearTs && new Date(s.submittedAt).getTime() <= clearTs) return false;
      return true;
    });
  } catch {
    return [];
  }
}

export async function addSubmission(
  sub: TestSubmission,
  settings: FormSettings
): Promise<void> {
  const list = loadSubmissions();
  list.unshift(sub);
  try {
    localStorage.setItem(SUBMISSIONS_KEY, JSON.stringify(list));
  } catch (e) {
    console.error('Failed to save submission locally:', e);
  }

  // Attempt sync to Supabase if configured
  if (settings.supabaseUrl && settings.supabaseAnonKey) {
    try {
      await saveSubmissionToSupabase(sub, settings.supabaseUrl, settings.supabaseAnonKey);
    } catch (err) {
      console.warn('Could not sync to Supabase:', err);
    }
  }
}

export async function deleteSubmission(
  id: string,
  settings?: FormSettings
): Promise<TestSubmission[]> {
  markSubmissionAsDeleted(id);
  const list = loadSubmissions().filter((s) => s.id !== id);
  localStorage.setItem(SUBMISSIONS_KEY, JSON.stringify(list));

  const url = settings?.supabaseUrl || import.meta.env.VITE_SUPABASE_URL;
  const key = settings?.supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (url && key) {
    try {
      await deleteSubmissionFromSupabase(id, url, key);
    } catch (err) {
      console.warn('Could not delete from Supabase:', err);
    }
  }

  return list;
}

export async function clearAllSubmissions(settings?: FormSettings): Promise<void> {
  const current = loadSubmissions();
  for (const s of current) {
    markSubmissionAsDeleted(s.id);
  }
  localStorage.setItem(CLEAR_TIMESTAMP_KEY, Date.now().toString());
  localStorage.removeItem(SUBMISSIONS_KEY);

  const url = settings?.supabaseUrl || import.meta.env.VITE_SUPABASE_URL;
  const key = settings?.supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (url && key) {
    try {
      await clearAllSubmissionsFromSupabase(url, key);
    } catch (err) {
      console.warn('Could not clear all from Supabase:', err);
    }
  }
}

// Export responses to Excel (.xlsx)
export function exportSubmissionsToExcel(submissions: TestSubmission[], formTitle: string): void {
  const rows = submissions.map((s, idx) => ({
    No: idx + 1,
    'Waktu Selesai': new Date(s.submittedAt).toLocaleString('id-ID'),
    'Nama Lengkap': s.participant.name,
    'Nomor Peserta': s.participant.participantNumber || '-',
    Instansi: s.participant.institution || '-',
    'Durasi (Menit)': (s.durationSecondsUsed / 60).toFixed(1),
    'Sesi 1 Benar': `${s.session1.correctCount} / ${s.session1.totalQuestions}`,
    'Sesi 1 Skor (%)': s.session1.scorePercentage.toFixed(1),
    'Sesi 2 Benar': `${s.session2.correctCount} / ${s.session2.totalQuestions}`,
    'Sesi 2 Skor (%)': s.session2.scorePercentage.toFixed(1),
    'Sesi 3 Benar': `${s.session3.correctCount} / ${s.session3.totalQuestions}`,
    'Sesi 3 Skor (%)': s.session3.scorePercentage.toFixed(1),
    'Total Benar': `${s.totalCorrect} / ${s.totalQuestions}`,
    'Total Skor (%)': s.totalScorePercentage.toFixed(1),
    Status: s.totalScorePercentage >= 70 ? 'LULUS / BAIK' : 'PERLU EVALUASI',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Rekap Hasil');

  const filename = `Rekap_Hasil_${formTitle.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(workbook, filename);
}
