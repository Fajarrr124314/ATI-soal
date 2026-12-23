import React, { useState, useRef, useMemo, useEffect } from 'react';
import type { FormSettings, QuestionItem, SessionId } from '../types';
import {
  exportQuestionsToExcel,
  importQuestionsFromExcel,
  exportQuestionsToJson,
  importQuestionsFromJson,
  resetSessionQuestions,
} from '../services/storage';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Copy,
  ChevronUp,
  ChevronDown,
  Check,
  X,
  Download,
  Upload,
  RotateCcw,
  Settings2,
  FileSpreadsheet,
  FileJson,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

interface QuestionManagerTabProps {
  settings: FormSettings;
  questionsBySession: {
    1: QuestionItem[];
    2: QuestionItem[];
    3: QuestionItem[];
  };
  onSaveSessionQuestions: (session: SessionId, updatedQuestions: QuestionItem[]) => void;
  onUpdateSessionConfig: (
    session: SessionId,
    partial: Partial<FormSettings['sessions'][SessionId]>
  ) => void;
}

interface DraftOptionRow {
  uid: string;
  code: string;
  label: string;
  isKey: boolean;
}

function makeUid(): string {
  return Math.random().toString(36).slice(2, 9);
}

function renumber(list: QuestionItem[], session: SessionId): QuestionItem[] {
  return list.map((q, idx) => ({ ...q, id: idx + 1, session }));
}

function parseKeySet(keyStr: string): Set<string> {
  return new Set(
    (keyStr || '')
      .split('/')
      .map((k) => k.trim().toUpperCase())
      .filter(Boolean)
  );
}

export const QuestionManagerTab: React.FC<QuestionManagerTabProps> = ({
  settings,
  questionsBySession,
  onSaveSessionQuestions,
  onUpdateSessionConfig,
}) => {
  const [activeSession, setActiveSession] = useState<SessionId>(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(30);
  const [showSessionConfig, setShowSessionConfig] = useState(false);

  // Status feedback banner
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  // Inline question editor state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draftOptions, setDraftOptions] = useState<DraftOptionRow[]>([]);

  // Template option editor state (local copy when panel open)
  const [templateTitle, setTemplateTitle] = useState('');
  const [templateDesc, setTemplateDesc] = useState('');
  const [templateOptions, setTemplateOptions] = useState<Array<{ uid: string; code: string; label: string }>>([]);
  const [templateShowPdf, setTemplateShowPdf] = useState(true);

  const excelInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const currentQuestions = useMemo(
    () => questionsBySession[activeSession] || [],
    [questionsBySession, activeSession]
  );
  const currentConfig = settings.sessions[activeSession];

  const notify = (text: string, type: 'success' | 'error' = 'success') => {
    setStatusMsg({ type, text });
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusMsg(null), 3500);
  };

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  const loadSessionConfigIntoDraft = (s: SessionId) => {
    const cfg = settings.sessions[s];
    setTemplateTitle(cfg.title);
    setTemplateDesc(cfg.description);
    setTemplateOptions(
      cfg.optionsTemplate.map((code) => ({
        uid: makeUid(),
        code,
        label: cfg.optionLabelsTemplate?.[code] || '',
      }))
    );
    setTemplateShowPdf(cfg.showReferencePdf !== false);
  };

  const handleSwitchSession = (s: SessionId) => {
    setActiveSession(s);
    setEditingId(null);
    setSearchQuery('');
    setVisibleLimit(30);
    if (showSessionConfig) {
      loadSessionConfigIntoDraft(s);
    }
  };

  // Start editing an existing question
  const startEdit = (q: QuestionItem) => {
    const keySet = parseKeySet(q.key);
    const rows: DraftOptionRow[] = q.options.map((code) => ({
      uid: makeUid(),
      code,
      label: q.optionLabels?.[code] ?? currentConfig.optionLabelsTemplate?.[code] ?? '',
      isKey: keySet.has(code.toUpperCase()),
    }));
    // Fallback if somehow none marked
    if (rows.length > 0 && !rows.some((r) => r.isKey)) {
      rows[0].isKey = true;
    }
    setEditingId(q.id);
    setDraftPrompt(q.prompt || '');
    setDraftOptions(rows);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraftPrompt('');
    setDraftOptions([]);
  };

  const saveEdit = () => {
    if (editingId === null) return;

    const cleanedOptions: string[] = [];
    const cleanedLabels: Record<string, string> = {};
    const selectedKeys: string[] = [];

    for (const row of draftOptions) {
      const code = row.code.trim().toUpperCase().replace(/\//g, '');
      if (!code) continue;
      if (cleanedOptions.includes(code)) {
        notify(`Kode pilihan "${code}" duplikat. Gunakan kode berbeda.`, 'error');
        return;
      }
      cleanedOptions.push(code);
      if (row.label.trim()) {
        cleanedLabels[code] = row.label.trim();
      }
      if (row.isKey) {
        selectedKeys.push(code);
      }
    }

    if (cleanedOptions.length === 0) {
      notify('Minimal harus ada 1 pilihan jawaban.', 'error');
      return;
    }

    const finalKey = selectedKeys.length > 0 ? selectedKeys.join('/') : cleanedOptions[0];

    const updated = currentQuestions.map((q) => {
      if (q.id !== editingId) return q;
      return {
        ...q,
        prompt: draftPrompt.trim(),
        options: cleanedOptions,
        optionLabels: Object.keys(cleanedLabels).length > 0 ? cleanedLabels : undefined,
        key: finalKey,
      };
    });

    onSaveSessionQuestions(activeSession, updated);
    notify(`Soal #${editingId} berhasil disimpan.`);
    cancelEdit();
  };

  const handleAddQuestion = () => {
    const newId = currentQuestions.length + 1;
    const defaultOpts =
      currentConfig.optionsTemplate.length > 0 ? [...currentConfig.optionsTemplate] : ['A', 'B', 'C', 'D', 'E'];
    const defaultLabels = currentConfig.optionLabelsTemplate
      ? { ...currentConfig.optionLabelsTemplate }
      : undefined;

    const newQuestion: QuestionItem = {
      id: newId,
      session: activeSession,
      prompt: '',
      options: defaultOpts,
      optionLabels: defaultLabels && Object.keys(defaultLabels).length > 0 ? defaultLabels : undefined,
      key: defaultOpts[0],
    };

    const updated = [...currentQuestions, newQuestion];
    onSaveSessionQuestions(activeSession, updated);
    setSearchQuery('');
    setVisibleLimit(Math.max(visibleLimit, updated.length));
    startEdit(newQuestion);
    notify(`Soal #${newId} ditambahkan. Silakan edit teks & kunci jawaban.`);

    window.setTimeout(() => {
      const el = document.getElementById(`admin-q-row-${newId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleDuplicateQuestion = (q: QuestionItem) => {
    const idx = currentQuestions.findIndex((item) => item.id === q.id);
    if (idx === -1) return;
    const clone: QuestionItem = {
      ...q,
      options: [...q.options],
      optionLabels: q.optionLabels ? { ...q.optionLabels } : undefined,
    };
    const next = [...currentQuestions];
    next.splice(idx + 1, 0, clone);
    const renumbered = renumber(next, activeSession);
    onSaveSessionQuestions(activeSession, renumbered);
    notify(`Soal #${q.id} berhasil diduplikat menjadi #${idx + 2}.`);
  };

  const handleDeleteQuestion = (id: number) => {
    if (!confirm(`Hapus Soal #${id} dari Sesi ${activeSession}? Nomor soal berikutnya akan dirapikan otomatis.`)) {
      return;
    }
    const next = renumber(
      currentQuestions.filter((q) => q.id !== id),
      activeSession
    );
    onSaveSessionQuestions(activeSession, next);
    if (editingId === id) cancelEdit();
    notify(`Soal #${id} dihapus.`);
  };

  const handleMoveQuestion = (id: number, direction: 'up' | 'down') => {
    const idx = currentQuestions.findIndex((q) => q.id === id);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= currentQuestions.length) return;

    const next = [...currentQuestions];
    const temp = next[idx];
    next[idx] = next[targetIdx];
    next[targetIdx] = temp;
    const renumbered = renumber(next, activeSession);
    onSaveSessionQuestions(activeSession, renumbered);
    if (editingId === id) {
      setEditingId(targetIdx + 1);
    }
    notify(`Urutan soal #${id} dipindah ke #${targetIdx + 1}.`);
  };

  // Save session metadata & template options
  const handleSaveSessionTemplate = (applyToAllQuestions: boolean) => {
    const cleanedCodes: string[] = [];
    const cleanedLabels: Record<string, string> = {};

    for (const row of templateOptions) {
      const code = row.code.trim().toUpperCase().replace(/\//g, '');
      if (!code) continue;
      if (cleanedCodes.includes(code)) {
        notify(`Kode opsi template "${code}" duplikat.`, 'error');
        return;
      }
      cleanedCodes.push(code);
      if (row.label.trim()) {
        cleanedLabels[code] = row.label.trim();
      }
    }

    if (cleanedCodes.length === 0) {
      notify('Template pilihan minimal harus memiliki 1 opsi.', 'error');
      return;
    }

    onUpdateSessionConfig(activeSession, {
      title: templateTitle.trim() || currentConfig.title,
      description: templateDesc.trim(),
      optionsTemplate: cleanedCodes,
      optionLabelsTemplate: cleanedLabels,
      showReferencePdf: activeSession === 3 ? templateShowPdf : undefined,
    });

    if (applyToAllQuestions) {
      if (
        !confirm(
          `Terapkan pilihan [${cleanedCodes.join(', ')}] beserta label default ke SEMUA ${currentQuestions.length} soal di Sesi ${activeSession}? Kunci jawaban yang tidak cocok akan otomatis disesuaikan ke opsi pertama (${cleanedCodes[0]}).`
        )
      ) {
        notify('Pengaturan sesi & template disimpan.');
        return;
      }

      const updated = currentQuestions.map((q) => {
        const keyParts = Array.from(parseKeySet(q.key)).filter((k) => cleanedCodes.includes(k));
        return {
          ...q,
          options: [...cleanedCodes],
          optionLabels: Object.keys(cleanedLabels).length > 0 ? { ...cleanedLabels } : undefined,
          key: keyParts.length > 0 ? keyParts.join('/') : cleanedCodes[0],
        };
      });
      onSaveSessionQuestions(activeSession, updated);
      cancelEdit();
      notify(`Template diterapkan ke semua ${updated.length} soal Sesi ${activeSession}.`);
    } else {
      notify(`Pengaturan Sesi ${activeSession} berhasil disimpan.`);
    }
  };

  const handleResetSession = () => {
    if (
      !confirm(
        `Reset seluruh soal, kunci jawaban, dan judul Sesi ${activeSession} kembali ke pengaturan bawaan PT ATI?`
      )
    ) {
      return;
    }
    const { questions: defQ, defaultConfig } = resetSessionQuestions(activeSession);
    onUpdateSessionConfig(activeSession, defaultConfig);
    onSaveSessionQuestions(activeSession, defQ);
    setTemplateTitle(defaultConfig.title);
    setTemplateDesc(defaultConfig.description);
    setTemplateOptions(
      defaultConfig.optionsTemplate.map((code) => ({
        uid: makeUid(),
        code,
        label: defaultConfig.optionLabelsTemplate?.[code] || '',
      }))
    );
    setTemplateShowPdf(defaultConfig.showReferencePdf !== false);
    cancelEdit();
    notify(`Sesi ${activeSession} berhasil direset ke bawaan PT ATI.`);
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const imported = await importQuestionsFromExcel(
        file,
        activeSession,
        currentConfig.optionsTemplate,
        currentConfig.optionLabelsTemplate
      );
      if (
        !confirm(
          `Ditemukan ${imported.length} soal dari file Excel "${file.name}". Ganti seluruh soal Sesi ${activeSession} saat ini (${currentQuestions.length} soal)?`
        )
      ) {
        return;
      }
      onSaveSessionQuestions(activeSession, imported);
      cancelEdit();
      setVisibleLimit(Math.max(30, imported.length > 50 ? 30 : imported.length));
      notify(`Berhasil mengimpor ${imported.length} soal dari Excel ke Sesi ${activeSession}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membaca file Excel.', 'error');
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { questions: imported, config } = await importQuestionsFromJson(
        file,
        activeSession,
        currentConfig.optionsTemplate,
        currentConfig.optionLabelsTemplate
      );
      if (
        !confirm(
          `Ditemukan ${imported.length} soal dari file JSON "${file.name}". Ganti seluruh soal Sesi ${activeSession} saat ini (${currentQuestions.length} soal)?`
        )
      ) {
        return;
      }
      if (config) {
        onUpdateSessionConfig(activeSession, {
          ...(config.title ? { title: config.title } : {}),
          ...(config.description !== undefined ? { description: config.description } : {}),
          ...(config.optionsTemplate ? { optionsTemplate: config.optionsTemplate } : {}),
          ...(config.optionLabelsTemplate ? { optionLabelsTemplate: config.optionLabelsTemplate } : {}),
          ...(config.showReferencePdf !== undefined ? { showReferencePdf: config.showReferencePdf } : {}),
        });
        if (config.title) setTemplateTitle(config.title);
        if (config.description !== undefined) setTemplateDesc(config.description);
        if (config.optionsTemplate) {
          setTemplateOptions(
            config.optionsTemplate.map((code) => ({
              uid: makeUid(),
              code,
              label: config.optionLabelsTemplate?.[code] || '',
            }))
          );
        }
        if (config.showReferencePdf !== undefined) setTemplateShowPdf(config.showReferencePdf);
      }
      onSaveSessionQuestions(activeSession, imported);
      cancelEdit();
      notify(`Berhasil mengimpor ${imported.length} soal dari JSON ke Sesi ${activeSession}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membaca file JSON.', 'error');
    }
  };

  const filteredQuestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return currentQuestions;
    return currentQuestions.filter((item) => {
      const numMatch = String(item.id) === q || `#${item.id}`.includes(q) || String(item.id).includes(q);
      const promptMatch = (item.prompt || '').toLowerCase().includes(q);
      const keyMatch = (item.key || '').toLowerCase().includes(q);
      const labelMatch = Object.values(item.optionLabels || {}).some((lbl) => lbl.toLowerCase().includes(q));
      return numMatch || promptMatch || keyMatch || labelMatch;
    });
  }, [currentQuestions, searchQuery]);

  const visibleQuestions = filteredQuestions.slice(0, visibleLimit);
  const customPromptCount = useMemo(
    () => currentQuestions.filter((q) => (q.prompt || '').trim().length > 0).length,
    [currentQuestions]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Hidden file inputs for import */}
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        style={{ display: 'none' }}
        onChange={handleImportExcel}
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json"
        style={{ display: 'none' }}
        onChange={handleImportJson}
      />

      {/* Session Switcher */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {([1, 2, 3] as const).map((s) => (
            <button
              key={s}
              type="button"
              className="btn-gform"
              style={{
                fontSize: 13,
                padding: '6px 14px',
                backgroundColor: activeSession === s ? 'var(--primary-color)' : '#f1f3f4',
                color: activeSession === s ? '#ffffff' : '#333333',
              }}
              onClick={() => handleSwitchSession(s)}
            >
              Sesi {s} ({questionsBySession[s]?.length ?? 0} Soal)
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-gform btn-secondary"
            style={{
              padding: '6px 12px',
              fontSize: 12,
              backgroundColor: showSessionConfig ? 'var(--primary-light)' : '#ffffff',
              borderColor: showSessionConfig ? 'var(--primary-color)' : '#dadce0',
            }}
            onClick={() => {
              const next = !showSessionConfig;
              if (next) loadSessionConfigIntoDraft(activeSession);
              setShowSessionConfig(next);
            }}
          >
            <Settings2 size={14} />
            <span>{showSessionConfig ? 'Tutup Pengaturan Sesi' : 'Atur Sesi & Opsi Default'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetSession}
            className="btn-gform btn-secondary"
            style={{ padding: '6px 12px', fontSize: 12, color: 'var(--danger-color)', borderColor: '#fad2cf' }}
          >
            <RotateCcw size={14} /> Reset Sesi {activeSession}
          </button>
        </div>
      </div>

      {/* Status Toast Banner */}
      {statusMsg && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            backgroundColor: statusMsg.type === 'success' ? '#e6f4ea' : '#fce8e6',
            color: statusMsg.type === 'success' ? '#137333' : '#c5221f',
            border: `1px solid ${statusMsg.type === 'success' ? '#a8dab5' : '#f5c2c7'}`,
          }}
        >
          {statusMsg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Collapsible Session Config & Options Template */}
      {showSessionConfig && (
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            backgroundColor: '#f8f9fa',
            border: '1px solid #dadce0',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 14, color: '#202124' }}>
            ⚙️ Custom Sesi {activeSession} (Judul, Petunjuk &amp; Template Pilihan Jawaban)
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#5f6368', display: 'block', marginBottom: 4 }}>
                Judul Sesi {activeSession}
              </label>
              <input
                type="text"
                className="gform-input"
                style={{ padding: '8px 10px', fontSize: 13, backgroundColor: '#ffffff' }}
                value={templateTitle}
                onChange={(e) => setTemplateTitle(e.target.value)}
              />
            </div>

            {activeSession === 3 && (
              <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 6 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={templateShowPdf}
                    onChange={(e) => setTemplateShowPdf(e.target.checked)}
                    style={{ width: 16, height: 16 }}
                  />
                  <span>Tampilkan banner download Dokumen PDF Sesi 3 ke peserta</span>
                </label>
              </div>
            )}
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: '#5f6368', display: 'block', marginBottom: 4 }}>
              Deskripsi / Petunjuk Sesi
            </label>
            <textarea
              className="gform-input"
              rows={2}
              style={{ padding: '8px 10px', fontSize: 13, backgroundColor: '#ffffff' }}
              value={templateDesc}
              onChange={(e) => setTemplateDesc(e.target.value)}
            />
          </div>

          {/* Options Template Rows */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#5f6368' }}>
                Template Pilihan Jawaban Default (untuk soal baru / ubah massal)
              </label>
              <button
                type="button"
                onClick={() =>
                  setTemplateOptions((prev) => [...prev, { uid: makeUid(), code: '', label: '' }])
                }
                style={{
                  border: '1px solid var(--primary-color)',
                  background: '#ffffff',
                  color: 'var(--primary-color)',
                  padding: '3px 10px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Plus size={13} /> Tambah Opsi
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {templateOptions.map((row, idx) => (
                <div key={row.uid} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder="Kode (A)"
                    maxLength={8}
                    value={row.code}
                    onChange={(e) =>
                      setTemplateOptions((prev) =>
                        prev.map((r) => (r.uid === row.uid ? { ...r, code: e.target.value.toUpperCase() } : r))
                      )
                    }
                    className="gform-input"
                    style={{ width: 90, padding: '6px 8px', fontSize: 13, fontWeight: 700, textAlign: 'center', backgroundColor: '#fff' }}
                  />
                  <input
                    type="text"
                    placeholder={`Label default opsi ${idx + 1} (opsional, misal: Sangat Setuju)`}
                    value={row.label}
                    onChange={(e) =>
                      setTemplateOptions((prev) =>
                        prev.map((r) => (r.uid === row.uid ? { ...r, label: e.target.value } : r))
                      )
                    }
                    className="gform-input"
                    style={{ flex: 1, padding: '6px 10px', fontSize: 13, backgroundColor: '#fff' }}
                  />
                  <button
                    type="button"
                    disabled={templateOptions.length <= 1}
                    onClick={() => setTemplateOptions((prev) => prev.filter((r) => r.uid !== row.uid))}
                    style={{
                      border: 'none',
                      background: templateOptions.length <= 1 ? '#f1f3f4' : '#fce8e6',
                      color: templateOptions.length <= 1 ? '#9aa0a6' : 'var(--danger-color)',
                      padding: '6px 8px',
                      borderRadius: 6,
                      cursor: templateOptions.length <= 1 ? 'not-allowed' : 'pointer',
                    }}
                    title="Hapus opsi"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', paddingTop: 4 }}>
            <button
              type="button"
              onClick={() => handleSaveSessionTemplate(false)}
              className="btn-gform btn-primary"
              style={{ padding: '7px 14px', fontSize: 12 }}
            >
              <Check size={14} /> Simpan Pengaturan Sesi
            </button>
            <button
              type="button"
              onClick={() => handleSaveSessionTemplate(true)}
              className="btn-gform btn-secondary"
              style={{ padding: '7px 14px', fontSize: 12, borderColor: 'var(--primary-color)' }}
            >
              Terapkan Opsi ke Semua Soal Sesi {activeSession}
            </button>
          </div>
        </div>
      )}

      {/* Action Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          padding: '10px 12px',
          backgroundColor: '#f8f9fa',
          borderRadius: 8,
          border: '1px solid #e0e0e0',
        }}
      >
        {/* Search */}
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#80868b' }}
          />
          <input
            type="text"
            className="gform-input"
            placeholder="Cari nomor, teks soal, atau kunci..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(30);
            }}
            style={{ padding: '7px 10px 7px 32px', fontSize: 13, backgroundColor: '#ffffff' }}
          />
        </div>

        {/* CRUD & Import/Export buttons */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleAddQuestion}
            className="btn-gform btn-primary"
            style={{ padding: '7px 14px', fontSize: 13 }}
          >
            <Plus size={15} /> Tambah Soal
          </button>

          <button
            type="button"
            onClick={() => exportQuestionsToExcel(activeSession, currentQuestions, currentConfig.optionsTemplate)}
            className="btn-gform btn-secondary"
            style={{ padding: '6px 10px', fontSize: 12, backgroundColor: '#ffffff' }}
            title="Download soal & kunci dalam format Excel (.xlsx)"
          >
            <FileSpreadsheet size={14} color="#0f9d58" /> Export Excel
          </button>

          <button
            type="button"
            onClick={() => excelInputRef.current?.click()}
            className="btn-gform btn-secondary"
            style={{ padding: '6px 10px', fontSize: 12, backgroundColor: '#ffffff' }}
            title="Upload file Excel (.xlsx) dengan kolom Pertanyaan, Kunci, Opsi, Label_A, dll."
          >
            <Upload size={14} color="#0f9d58" /> Import Excel
          </button>

          <button
            type="button"
            onClick={() => exportQuestionsToJson(activeSession, currentQuestions, currentConfig)}
            className="btn-gform btn-secondary"
            style={{ padding: '6px 10px', fontSize: 12, backgroundColor: '#ffffff' }}
            title="Backup penuh bank soal sesi ini ke JSON"
          >
            <FileJson size={14} color="#1a73e8" /> <Download size={12} />
          </button>

          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="btn-gform btn-secondary"
            style={{ padding: '6px 10px', fontSize: 12, backgroundColor: '#ffffff' }}
            title="Restore bank soal sesi ini dari JSON"
          >
            <FileJson size={14} color="#1a73e8" /> <Upload size={12} />
          </button>
        </div>
      </div>

      {/* Info Summary Strip */}
      <div
        style={{
          fontSize: 12,
          color: '#5f6368',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 8,
          padding: '0 4px',
        }}
      >
        <span>
          Menampilkan <strong>{visibleQuestions.length}</strong> dari <strong>{filteredQuestions.length}</strong> soal
          {customPromptCount > 0 ? ` • ${customPromptCount} soal memiliki teks pertanyaan custom` : ' • Semua soal masih mode Lembar Jawaban bernomor (klik Edit untuk mengisi teks soal)'}
        </span>
        <span>Perubahan tersimpan otomatis</span>
      </div>

      {/* Questions List */}
      {filteredQuestions.length === 0 ? (
        <div
          style={{
            padding: 36,
            textAlign: 'center',
            backgroundColor: '#fafafa',
            borderRadius: 8,
            border: '1px dashed #dadce0',
            color: '#5f6368',
            fontSize: 13,
          }}
        >
          {currentQuestions.length === 0
            ? 'Belum ada soal pada sesi ini. Klik "Tambah Soal" untuk membuat soal baru.'
            : `Tidak ada soal yang cocok dengan pencarian "${searchQuery}".`}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visibleQuestions.map((q) => {
            const isEditing = editingId === q.id;
            const hasCustomPrompt = (q.prompt || '').trim().length > 0;
            const isFirstInFull = q.id === 1;
            const isLastInFull = q.id === currentQuestions.length;

            if (isEditing) {
              return (
                <div
                  key={q.id}
                  id={`admin-q-row-${q.id}`}
                  style={{
                    padding: 16,
                    borderRadius: 10,
                    border: '2px solid var(--primary-color)',
                    backgroundColor: '#fbfaff',
                    boxShadow: '0 4px 12px rgba(103, 58, 183, 0.14)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          backgroundColor: 'var(--primary-color)',
                          color: '#fff',
                          fontWeight: 700,
                          fontSize: 12,
                          padding: '3px 10px',
                          borderRadius: 12,
                        }}
                      >
                        Edit Soal #{q.id}
                      </span>
                      <span style={{ fontSize: 12, color: '#5f6368' }}>Sesi {activeSession}</span>
                    </div>
                    <button
                      type="button"
                      onClick={cancelEdit}
                      style={{
                        border: 'none',
                        background: '#e8eaed',
                        borderRadius: '50%',
                        width: 26,
                        height: 26,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        color: '#5f6368',
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>

                  {/* Prompt Input */}
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, color: '#3c4043', display: 'block', marginBottom: 4 }}>
                      Teks Pertanyaan / Soal (opsional — kosongkan jika hanya lembar jawaban Nomor {q.id})
                    </label>
                    <textarea
                      className="gform-input"
                      rows={3}
                      placeholder={`Contoh: Apa ibu kota negara Indonesia? (Kosongkan untuk tampil sebagai "Nomor ${q.id}")`}
                      value={draftPrompt}
                      onChange={(e) => setDraftPrompt(e.target.value)}
                      style={{ backgroundColor: '#ffffff', fontSize: 13, padding: '8px 12px' }}
                    />
                  </div>

                  {/* Options & Answer Keys Editor */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
                      <label style={{ fontSize: 12, fontWeight: 600, color: '#3c4043' }}>
                        Pilihan Jawaban &amp; Kunci (centang kotak hijau untuk menandai kunci jawaban; boleh lebih dari 1)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftOptions((prev) => {
                            const suggestedLetter = String.fromCharCode(65 + prev.length);
                            const nextCode = prev.some((r) => r.code === suggestedLetter) ? '' : suggestedLetter;
                            return [...prev, { uid: makeUid(), code: nextCode, label: '', isKey: false }];
                          })
                        }
                        style={{
                          border: '1px solid var(--primary-color)',
                          background: '#ffffff',
                          color: 'var(--primary-color)',
                          padding: '3px 10px',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Plus size={13} /> Tambah Pilihan
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {draftOptions.map((row, rIdx) => (
                        <div
                          key={row.uid}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '6px 8px',
                            borderRadius: 8,
                            backgroundColor: row.isKey ? '#e6f4ea' : '#ffffff',
                            border: `1px solid ${row.isKey ? '#34a853' : '#dadce0'}`,
                          }}
                        >
                          <label
                            title="Tandai sebagai kunci jawaban benar"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              cursor: 'pointer',
                              fontSize: 11,
                              fontWeight: 700,
                              color: row.isKey ? '#137333' : '#5f6368',
                              minWidth: 66,
                              userSelect: 'none',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={row.isKey}
                              onChange={(e) =>
                                setDraftOptions((prev) =>
                                  prev.map((r) => (r.uid === row.uid ? { ...r, isKey: e.target.checked } : r))
                                )
                              }
                              style={{ width: 16, height: 16, accentColor: '#0f9d58' }}
                            />
                            <span>{row.isKey ? 'Kunci' : 'Salah'}</span>
                          </label>

                          <input
                            type="text"
                            maxLength={8}
                            placeholder="Kode"
                            value={row.code}
                            onChange={(e) =>
                              setDraftOptions((prev) =>
                                prev.map((r) =>
                                  r.uid === row.uid ? { ...r, code: e.target.value.toUpperCase() } : r
                                )
                              )
                            }
                            className="gform-input"
                            style={{
                              width: 72,
                              padding: '5px 6px',
                              fontSize: 13,
                              fontWeight: 700,
                              textAlign: 'center',
                              backgroundColor: '#ffffff',
                            }}
                          />

                          <input
                            type="text"
                            placeholder={`Teks jawaban opsi ${row.code || rIdx + 1} (opsional)`}
                            value={row.label}
                            onChange={(e) =>
                              setDraftOptions((prev) =>
                                prev.map((r) => (r.uid === row.uid ? { ...r, label: e.target.value } : r))
                              )
                            }
                            className="gform-input"
                            style={{
                              flex: 1,
                              padding: '5px 10px',
                              fontSize: 13,
                              backgroundColor: '#ffffff',
                            }}
                          />

                          <button
                            type="button"
                            disabled={draftOptions.length <= 1}
                            onClick={() => setDraftOptions((prev) => prev.filter((r) => r.uid !== row.uid))}
                            style={{
                              border: 'none',
                              background: draftOptions.length <= 1 ? '#f1f3f4' : '#fce8e6',
                              color: draftOptions.length <= 1 ? '#9aa0a6' : 'var(--danger-color)',
                              padding: '6px 8px',
                              borderRadius: 6,
                              cursor: draftOptions.length <= 1 ? 'not-allowed' : 'pointer',
                            }}
                            title="Hapus pilihan ini"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Save / Cancel Footer */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
                    <span style={{ fontSize: 12, color: '#137333', fontWeight: 600 }}>
                      Kunci aktif:{' '}
                      {draftOptions
                        .filter((r) => r.isKey && r.code.trim())
                        .map((r) => r.code.trim().toUpperCase())
                        .join(' / ') || '(akan memakai opsi pertama)'}
                    </span>

                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="btn-gform btn-secondary"
                        style={{ padding: '7px 14px', fontSize: 13 }}
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={saveEdit}
                        className="btn-gform btn-primary"
                        style={{ padding: '7px 18px', fontSize: 13, backgroundColor: '#0f9d58' }}
                      >
                        <Check size={15} /> Simpan Soal #{q.id}
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            // Compact Preview Card
            const keySet = parseKeySet(q.key);
            return (
              <div
                key={q.id}
                id={`admin-q-row-${q.id}`}
                style={{
                  padding: '12px 14px',
                  borderRadius: 8,
                  border: '1px solid #e0e0e0',
                  backgroundColor: '#ffffff',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 0 }}>
                    <span
                      style={{
                        backgroundColor: 'var(--primary-light)',
                        color: 'var(--primary-color)',
                        fontWeight: 700,
                        fontSize: 12,
                        padding: '3px 9px',
                        borderRadius: 12,
                        flexShrink: 0,
                      }}
                    >
                      #{q.id}
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      {hasCustomPrompt ? (
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 500,
                            color: '#202124',
                            whiteSpace: 'pre-line',
                            wordBreak: 'break-word',
                          }}
                        >
                          {q.prompt}
                        </div>
                      ) : (
                        <div style={{ fontSize: 13, color: '#80868b', fontStyle: 'italic' }}>
                          Lembar Jawaban — Nomor {q.id} (belum ada teks soal custom)
                        </div>
                      )}

                      {/* Options Preview */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                        {q.options.map((code) => {
                          const isKey = keySet.has(code.toUpperCase());
                          const lbl = q.optionLabels?.[code];
                          return (
                            <span
                              key={code}
                              style={{
                                fontSize: 11,
                                fontWeight: isKey ? 700 : 500,
                                padding: '2px 8px',
                                borderRadius: 6,
                                backgroundColor: isKey ? '#e6f4ea' : '#f1f3f4',
                                color: isKey ? '#137333' : '#3c4043',
                                border: isKey ? '1px solid #34a853' : '1px solid #dadce0',
                                maxWidth: '100%',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                              title={lbl ? `${code}: ${lbl}` : code}
                            >
                              {code}
                              {lbl ? `: ${lbl}` : ''}
                              {isKey ? ' ✓' : ''}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, flexWrap: 'wrap' }}>
                    {!searchQuery.trim() && (
                      <>
                        <button
                          type="button"
                          disabled={isFirstInFull}
                          onClick={() => handleMoveQuestion(q.id, 'up')}
                          title="Geser ke Atas"
                          style={{
                            border: '1px solid #dadce0',
                            background: isFirstInFull ? '#f8f9fa' : '#ffffff',
                            color: isFirstInFull ? '#bdc1c6' : '#5f6368',
                            padding: '4px 6px',
                            borderRadius: 4,
                            cursor: isFirstInFull ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <ChevronUp size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={isLastInFull}
                          onClick={() => handleMoveQuestion(q.id, 'down')}
                          title="Geser ke Bawah"
                          style={{
                            border: '1px solid #dadce0',
                            background: isLastInFull ? '#f8f9fa' : '#ffffff',
                            color: isLastInFull ? '#bdc1c6' : '#5f6368',
                            padding: '4px 6px',
                            borderRadius: 4,
                            cursor: isLastInFull ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <ChevronDown size={14} />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => startEdit(q)}
                      title="Edit Soal & Jawaban"
                      style={{
                        border: '1px solid var(--primary-border)',
                        background: 'var(--primary-light)',
                        color: 'var(--primary-color)',
                        padding: '4px 8px',
                        borderRadius: 4,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      <Pencil size={13} /> Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDuplicateQuestion(q)}
                      title="Duplikat Soal"
                      style={{
                        border: '1px solid #dadce0',
                        background: '#ffffff',
                        color: '#5f6368',
                        padding: '4px 6px',
                        borderRadius: 4,
                        cursor: 'pointer',
                      }}
                    >
                      <Copy size={13} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(q.id)}
                      title="Hapus Soal"
                      style={{
                        border: 'none',
                        background: '#fce8e6',
                        color: 'var(--danger-color)',
                        padding: '4px 7px',
                        borderRadius: 4,
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {filteredQuestions.length > visibleLimit && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, paddingTop: 6 }}>
              <button
                type="button"
                className="btn-gform btn-secondary"
                style={{ padding: '8px 18px', fontSize: 13 }}
                onClick={() => setVisibleLimit((prev) => prev + 40)}
              >
                Tampilkan 40 Lagi ({filteredQuestions.length - visibleLimit} tersisa)
              </button>
              <button
                type="button"
                className="btn-gform btn-secondary"
                style={{ padding: '8px 18px', fontSize: 13 }}
                onClick={() => setVisibleLimit(filteredQuestions.length)}
              >
                Tampilkan Semua ({filteredQuestions.length})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
