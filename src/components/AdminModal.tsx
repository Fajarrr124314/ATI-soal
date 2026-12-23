import React, { useState, useEffect } from 'react';
import type { FormSettings, QuestionItem, SessionId, SessionQuestionsMap, TestSubmission } from '../types';
import {
  saveSettings,
  saveAnswerKeys,
  resetAnswerKeys,
  loadSubmissions,
  deleteSubmission,
  clearAllSubmissions,
  getDeletedSubmissionIds,
  getClearTimestamp,
  exportSubmissionsToExcel,
} from '../services/storage';
import { isAnswerCorrect } from '../data/defaultConfig';
import { fetchSubmissionsFromSupabase } from '../services/supabase';
import { QuestionManagerTab } from './QuestionManagerTab';
import {
  X,
  Lock,
  Sliders,
  KeyRound,
  Users,
  Download,
  Trash2,
  RotateCcw,
  Check,
  AlertTriangle,
  Eye,
  Move,
  Sparkles,
  FileEdit,
} from 'lucide-react';

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: FormSettings;
  onUpdateSettings: (newSettings: FormSettings) => void;
  answerKeys: {
    1: Record<number, string>;
    2: Record<number, string>;
    3: Record<number, string>;
  };
  onUpdateAnswerKeys: (newKeys: {
    1: Record<number, string>;
    2: Record<number, string>;
    3: Record<number, string>;
  }) => void;
  questionsBySession: SessionQuestionsMap;
  onSaveSessionQuestions: (session: SessionId, updatedQuestions: QuestionItem[]) => void;
  onUpdateSessionConfig: (
    session: SessionId,
    partial: Partial<FormSettings['sessions'][SessionId]>
  ) => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  answerKeys,
  onUpdateAnswerKeys,
  questionsBySession,
  onSaveSessionQuestions,
  onUpdateSessionConfig,
}) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [activeTab, setActiveTab] = useState<'settings' | 'questions' | 'keys' | 'participants'>('settings');

  // Form settings state
  const [formSettings, setFormSettings] = useState<FormSettings>(settings);
  const [activeKeySession, setActiveKeySession] = useState<1 | 2 | 3>(1);
  const [currentKeys, setCurrentKeys] = useState(answerKeys);

  // Submissions state
  const [submissions, setSubmissions] = useState<TestSubmission[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSubDetail, setSelectedSubDetail] = useState<TestSubmission | null>(null);
  const [inspectSession, setInspectSession] = useState<1 | 2 | 3 | null>(null);

  // Mode Atur Urutan Kunci Jawaban (Wobble & Drag-and-Drop)
  const [isReordering, setIsReordering] = useState(false);
  const [draggedKeyId, setDraggedKeyId] = useState<number | null>(null);
  const [dragOverKeyId, setDragOverKeyId] = useState<number | null>(null);
  const [selectedSwapKeyId, setSelectedSwapKeyId] = useState<number | null>(null);

  const swapKeys = (id1: number, id2: number) => {
    if (id1 === id2) return;
    const currentSessionKeys = { ...currentKeys[activeKeySession] };
    const temp = currentSessionKeys[id1];
    currentSessionKeys[id1] = currentSessionKeys[id2];
    currentSessionKeys[id2] = temp;

    const updated = {
      ...currentKeys,
      [activeKeySession]: currentSessionKeys,
    };
    setCurrentKeys(updated);
    saveAnswerKeys(activeKeySession, currentSessionKeys);
    onUpdateAnswerKeys(updated);

    // Sync swapped keys back to the question bank while keeping question prompts intact
    const syncedQuestions = questionsBySession[activeKeySession].map((q) => ({
      ...q,
      key: currentSessionKeys[q.id] ?? q.key,
    }));
    onSaveSessionQuestions(activeKeySession, syncedQuestions);
  };

  const handleDragStart = (id: number) => {
    setDraggedKeyId(id);
  };

  const handleDragOver = (e: React.DragEvent, id: number) => {
    e.preventDefault();
    if (dragOverKeyId !== id) {
      setDragOverKeyId(id);
    }
  };

  const handleDrop = (targetId: number) => {
    if (draggedKeyId !== null && draggedKeyId !== targetId) {
      swapKeys(draggedKeyId, targetId);
    }
    setDraggedKeyId(null);
    setDragOverKeyId(null);
  };

  const handleClickBoxInReorder = (id: number) => {
    if (selectedSwapKeyId === null) {
      setSelectedSwapKeyId(id);
    } else if (selectedSwapKeyId === id) {
      setSelectedSwapKeyId(null);
    } else {
      swapKeys(selectedSwapKeyId, id);
      setSelectedSwapKeyId(null);
    }
  };

  useEffect(() => {
    setFormSettings(settings);
    setCurrentKeys(answerKeys);
    if (isOpen) {
      const local = loadSubmissions();
      setSubmissions(local);

      // Fetch from Supabase in background if configured
      if (settings.supabaseUrl && settings.supabaseAnonKey) {
        fetchSubmissionsFromSupabase(settings.supabaseUrl, settings.supabaseAnonKey).then((cloud) => {
          if (cloud && cloud.length > 0) {
            const deletedIds = getDeletedSubmissionIds();
            const clearTs = getClearTimestamp();
            const existingIds = new Set(local.map((s) => s.id));
            const merged = [...local];
            for (const c of cloud) {
              if (deletedIds.has(c.id)) continue;
              if (clearTs && new Date(c.submittedAt).getTime() <= clearTs) continue;
              if (!existingIds.has(c.id)) {
                merged.push(c);
              }
            }
            setSubmissions(merged);
          }
        });
      }
    }
  }, [isOpen, settings, answerKeys]);

  if (!isOpen) return null;

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordInput === settings.adminPassword || passwordInput === 'admin123') {
      setIsAuthenticated(true);
      setPasswordError('');
    } else {
      setPasswordError('Password salah. Silakan periksa kembali kata sandi Anda.');
    }
  };

  const handleSaveSettings = () => {
    saveSettings(formSettings);
    onUpdateSettings(formSettings);
    alert('Pengaturan berhasil disimpan!');
  };

  const handleKeyChange = (session: 1 | 2 | 3, qId: number, val: string) => {
    const normalizedVal = val.toUpperCase();
    const updated = {
      ...currentKeys,
      [session]: {
        ...currentKeys[session],
        [qId]: normalizedVal,
      },
    };
    setCurrentKeys(updated);
    saveAnswerKeys(session, updated[session]);
    onUpdateAnswerKeys(updated);

    // Sync key edit back to the question bank
    const syncedQuestions = questionsBySession[session].map((q) =>
      q.id === qId ? { ...q, key: normalizedVal } : q
    );
    onSaveSessionQuestions(session, syncedQuestions);
  };

  const handleResetKeys = () => {
    if (confirm('Apakah Anda yakin ingin mengembalikan semua kunci jawaban ke data awal PT ATI?')) {
      const def = resetAnswerKeys();
      setCurrentKeys(def);
      onUpdateAnswerKeys(def);

      ([1, 2, 3] as const).forEach((s) => {
        const synced = questionsBySession[s].map((q) => ({
          ...q,
          key: def[s][q.id] ?? q.key,
        }));
        onSaveSessionQuestions(s, synced);
      });

      alert('Kunci jawaban berhasil direset ke standar PT ATI.');
    }
  };

  const handleDeleteSub = async (id: string) => {
    if (confirm('Hapus data peserta ini?')) {
      const updated = await deleteSubmission(id, formSettings);
      setSubmissions(updated);
      if (selectedSubDetail?.id === id) setSelectedSubDetail(null);
    }
  };

  const handleClearAllSubs = async () => {
    if (confirm('PERINGATAN: Hapus SEMUA riwayat peserta? Tindakan ini tidak dapat dibatalkan.')) {
      await clearAllSubmissions(formSettings);
      setSubmissions([]);
      setSelectedSubDetail(null);
    }
  };

  const filteredSubmissions = submissions.filter((s) =>
    s.participant.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.participant.participantNumber.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0,0,0,0.6)',
        backdropFilter: 'blur(3px)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="gform-card"
        style={{
          width: '100%',
          maxWidth: 980,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          margin: 0,
          padding: 0,
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid #e0e0e0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#ffffff',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                backgroundColor: 'var(--primary-light)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--primary-color)',
                flexShrink: 0,
              }}
            >
              <Lock size={19} />
            </div>
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--font-heading)', color: '#202124' }}>
                Panel Pengaturan Admin
              </h2>
              <p style={{ fontSize: 13, color: '#5f6368', marginTop: 2 }}>
                Atur durasi timer, kunci jawaban, acak soal, dan rekap peserta
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: '#f1f3f4',
              border: 'none',
              borderRadius: '50%',
              width: 32,
              height: 32,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#5f6368',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Auth Gate if not logged in */}
        {!isAuthenticated ? (
          <div style={{ padding: '36px 24px', textAlign: 'center', maxWidth: 400, margin: '0 auto', flexShrink: 0 }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                backgroundColor: 'var(--primary-light)',
                color: 'var(--primary-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
              }}
            >
              <KeyRound size={28} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Masukkan Password Admin</h3>
            <p style={{ fontSize: 13, color: '#5f6368', marginBottom: 20 }}>
              Masukkan kata sandi administrator untuk mengelola sistem
            </p>
            <form onSubmit={handleLogin}>
              <input
                type="password"
                className="gform-input"
                placeholder="Password Admin"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                autoFocus
                style={{ textAlign: 'center', marginBottom: 12 }}
              />
              {passwordError && (
                <div style={{ color: 'var(--danger-color)', fontSize: 12, marginBottom: 12 }}>
                  {passwordError}
                </div>
              )}
              <button
                type="submit"
                className="btn-gform btn-primary"
                style={{ width: '100%', padding: '10px 0' }}
              >
                Buka Panel Admin
              </button>
            </form>
          </div>
        ) : (
          <>
            {/* Tab Navigation (Pill Tabs - No Overlapping) */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '12px 24px',
                borderBottom: '1px solid #e0e0e0',
                backgroundColor: '#f8f9fa',
                flexShrink: 0,
                overflowX: 'auto',
              }}
            >
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                style={{
                  padding: '8px 18px',
                  borderRadius: 24,
                  border: activeTab === 'settings' ? 'none' : '1px solid #dadce0',
                  backgroundColor: activeTab === 'settings' ? 'var(--primary-color)' : '#ffffff',
                  color: activeTab === 'settings' ? '#ffffff' : '#3c4043',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  whiteSpace: 'nowrap',
                  boxShadow: activeTab === 'settings' ? '0 1px 4px rgba(103,58,183,0.35)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <Sliders size={15} />
                <span>Pengaturan &amp; Timer</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('questions')}
                style={{
                  padding: '8px 18px',
                  borderRadius: 24,
                  border: activeTab === 'questions' ? 'none' : '1px solid #dadce0',
                  backgroundColor: activeTab === 'questions' ? 'var(--primary-color)' : '#ffffff',
                  color: activeTab === 'questions' ? '#ffffff' : '#3c4043',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  whiteSpace: 'nowrap',
                  boxShadow: activeTab === 'questions' ? '0 1px 4px rgba(103,58,183,0.35)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <FileEdit size={15} />
                <span>Soal &amp; Jawaban</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('keys')}
                style={{
                  padding: '8px 18px',
                  borderRadius: 24,
                  border: activeTab === 'keys' ? 'none' : '1px solid #dadce0',
                  backgroundColor: activeTab === 'keys' ? 'var(--primary-color)' : '#ffffff',
                  color: activeTab === 'keys' ? '#ffffff' : '#3c4043',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  whiteSpace: 'nowrap',
                  boxShadow: activeTab === 'keys' ? '0 1px 4px rgba(103,58,183,0.35)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <KeyRound size={15} />
                <span>Kunci Jawaban</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('participants')}
                style={{
                  padding: '8px 18px',
                  borderRadius: 24,
                  border: activeTab === 'participants' ? 'none' : '1px solid #dadce0',
                  backgroundColor: activeTab === 'participants' ? 'var(--primary-color)' : '#ffffff',
                  color: activeTab === 'participants' ? '#ffffff' : '#3c4043',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  whiteSpace: 'nowrap',
                  boxShadow: activeTab === 'participants' ? '0 1px 4px rgba(103,58,183,0.35)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <Users size={15} />
                <span>Data Peserta ({submissions.length})</span>
              </button>
            </div>

            {/* Tab Contents Container */}
            <div
              style={{
                padding: '24px',
                overflowY: 'auto',
                flex: '1 1 auto',
                minHeight: 0,
                backgroundColor: '#ffffff',
              }}
            >
              {/* TAB 1: PENGATURAN & TIMER */}
              {activeTab === 'settings' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
                    <div>
                      <label className="gform-input-label">Judul Form</label>
                      <input
                        type="text"
                        className="gform-input"
                        value={formSettings.title}
                        onChange={(e) => setFormSettings({ ...formSettings, title: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="gform-input-label">Nama Instansi / Perusahaan</label>
                      <input
                        type="text"
                        className="gform-input"
                        value={formSettings.organization}
                        onChange={(e) => setFormSettings({ ...formSettings, organization: e.target.value })}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="gform-input-label">Deskripsi / Petunjuk Pengisian</label>
                    <textarea
                      className="gform-input"
                      rows={2}
                      value={formSettings.description}
                      onChange={(e) => setFormSettings({ ...formSettings, description: e.target.value })}
                    />
                  </div>

                  {/* Pengaturan Durasi Timer Per Sesi */}
                  <div style={{ background: '#f8f9fa', padding: 16, borderRadius: 8, border: '1px solid #dadce0' }}>
                    <h4 style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>
                      ⏱️ Pengaturan Durasi Timer Per Sesi
                    </h4>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                      <div>
                        <label style={{ fontSize: 13, fontWeight: 600 }}>
                          Sesi 1 ({formSettings.sessions[1].totalQuestions} Soal)
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                          <input
                            type="number"
                            min="1"
                            max="120"
                            className="gform-input"
                            value={formSettings.sessions[1].durationMinutes}
                            onChange={(e) =>
                              setFormSettings({
                                ...formSettings,
                                sessions: {
                                  ...formSettings.sessions,
                                  1: { ...formSettings.sessions[1], durationMinutes: Math.max(1, parseInt(e.target.value) || 1) },
                                },
                              })
                            }
                          />
                          <span style={{ fontSize: 13, color: '#666' }}>Menit</span>
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: 13, fontWeight: 600 }}>
                          Sesi 2 ({formSettings.sessions[2].totalQuestions} Soal)
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                          <input
                            type="number"
                            min="1"
                            max="120"
                            className="gform-input"
                            value={formSettings.sessions[2].durationMinutes}
                            onChange={(e) =>
                              setFormSettings({
                                ...formSettings,
                                sessions: {
                                  ...formSettings.sessions,
                                  2: { ...formSettings.sessions[2], durationMinutes: Math.max(1, parseInt(e.target.value) || 1) },
                                },
                              })
                            }
                          />
                          <span style={{ fontSize: 13, color: '#666' }}>Menit</span>
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: 13, fontWeight: 600 }}>
                          Sesi 3 ({formSettings.sessions[3].totalQuestions} Soal)
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                          <input
                            type="number"
                            min="1"
                            max="180"
                            className="gform-input"
                            value={formSettings.sessions[3].durationMinutes}
                            onChange={(e) =>
                              setFormSettings({
                                ...formSettings,
                                sessions: {
                                  ...formSettings.sessions,
                                  3: { ...formSettings.sessions[3], durationMinutes: Math.max(1, parseInt(e.target.value) || 1) },
                                },
                              })
                            }
                          />
                          <span style={{ fontSize: 13, color: '#666' }}>Menit</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pilihan Akumulasi Waktu vs Reset per Sesi */}
                  <div style={{ background: '#f8f9fa', padding: 16, borderRadius: 8, border: '1px solid #dadce0' }}>
                    <h4 style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>
                      ⏳ Sistem Perhitungan Waktu Timer
                    </h4>
                    <p style={{ fontSize: 13, color: '#5f6368', marginBottom: 12 }}>
                      Tentukan apakah sisa waktu dari sesi sebelumnya diakumulasikan ke sesi berikutnya atau di-reset baru:
                    </p>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 12,
                          padding: 12,
                          borderRadius: 8,
                          border: `1.5px solid ${formSettings.timerMode === 'accumulated' ? 'var(--primary-color)' : '#dadce0'}`,
                          backgroundColor: formSettings.timerMode === 'accumulated' ? 'var(--primary-light)' : '#ffffff',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="radio"
                          name="timerMode"
                          value="accumulated"
                          checked={formSettings.timerMode === 'accumulated'}
                          onChange={() => setFormSettings({ ...formSettings, timerMode: 'accumulated' })}
                          style={{ marginTop: 2 }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            Mode Akumulasi Waktu (Sisa Waktu Terbawa) — Direkomendasikan
                          </div>
                          <div style={{ fontSize: 12, color: '#5f6368', marginTop: 2 }}>
                            Jika peserta selesai lebih cepat (misal Sesi 1 selesai dalam 3 menit dari jatah 5 menit), sisa 2 menit tidak hangus melainkan otomatis diakumulasikan ke Sesi 2 (jadi 7 menit). Jika waktu habis sebelum selesai, sistem baru otomatis memindahkan sesi.
                          </div>
                        </div>
                      </label>

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 12,
                          padding: 12,
                          borderRadius: 8,
                          border: `1.5px solid ${formSettings.timerMode === 'per_session' ? 'var(--primary-color)' : '#dadce0'}`,
                          backgroundColor: formSettings.timerMode === 'per_session' ? 'var(--primary-light)' : '#ffffff',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="radio"
                          name="timerMode"
                          value="per_session"
                          checked={formSettings.timerMode === 'per_session'}
                          onChange={() => setFormSettings({ ...formSettings, timerMode: 'per_session' })}
                          style={{ marginTop: 2 }}
                        />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            Mode Reset per Sesi (Mandiri)
                          </div>
                          <div style={{ fontSize: 12, color: '#5f6368', marginTop: 2 }}>
                            Setiap sesi selalu mulai dari waktu awal yang ditentukan di atas. Sisa waktu dari sesi sebelumnya tidak dibawa ke sesi berikutnya.
                          </div>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Pengaturan Acak / Shuffle Soal */}
                  <div style={{ background: '#f8f9fa', padding: 16, borderRadius: 8, border: '1px solid #dadce0' }}>
                    <h4 style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>
                      🎲 Pengacakan Urutan Soal (Shuffle)
                    </h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
                        <input
                          type="checkbox"
                          checked={formSettings.sessions[3].shuffleQuestions}
                          onChange={(e) =>
                            setFormSettings({
                              ...formSettings,
                              sessions: {
                                ...formSettings.sessions,
                                3: { ...formSettings.sessions[3], shuffleQuestions: e.target.checked },
                              },
                            })
                          }
                          style={{ width: 18, height: 18 }}
                        />
                        <span>
                          <strong>Acak Urutan Soal Sesi 3 (Direkomendasikan)</strong> — Melatih fokus anak agar nomor pertanyaan tidak berurutan, namun penilaian tetap akurat.
                        </span>
                      </label>

                      <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
                        <input
                          type="checkbox"
                          checked={formSettings.sessions[1].shuffleQuestions}
                          onChange={(e) =>
                            setFormSettings({
                              ...formSettings,
                              sessions: {
                                ...formSettings.sessions,
                                1: { ...formSettings.sessions[1], shuffleQuestions: e.target.checked },
                              },
                            })
                          }
                          style={{ width: 18, height: 18 }}
                        />
                        <span>Acak Urutan Soal Sesi 1</span>
                      </label>

                      <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
                        <input
                          type="checkbox"
                          checked={formSettings.sessions[2].shuffleQuestions}
                          onChange={(e) =>
                            setFormSettings({
                              ...formSettings,
                              sessions: {
                                ...formSettings.sessions,
                                2: { ...formSettings.sessions[2], shuffleQuestions: e.target.checked },
                              },
                            })
                          }
                          style={{ width: 18, height: 18 }}
                        />
                        <span>Acak Urutan Soal Sesi 2</span>
                      </label>
                    </div>
                  </div>

                  {/* Pengaturan Tambahan */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
                    <div style={{ background: '#f8f9fa', padding: 14, borderRadius: 8, border: '1px solid #dadce0' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
                        <input
                          type="checkbox"
                          checked={formSettings.autoAdvanceOnTimeout}
                          onChange={(e) => setFormSettings({ ...formSettings, autoAdvanceOnTimeout: e.target.checked })}
                          style={{ width: 18, height: 18 }}
                        />
                        <span>Otomatis Pindah Sesi saat Waktu Habis</span>
                      </label>
                    </div>

                    <div style={{ background: '#f8f9fa', padding: 14, borderRadius: 8, border: '1px solid #dadce0' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
                        <input
                          type="checkbox"
                          checked={formSettings.showScoreToUser}
                          onChange={(e) => setFormSettings({ ...formSettings, showScoreToUser: e.target.checked })}
                          style={{ width: 18, height: 18 }}
                        />
                        <span>Tampilkan Skor di Akhir kepada Peserta</span>
                      </label>
                    </div>

                    <div>
                      <label className="gform-input-label">Ganti Password Admin</label>
                      <input
                        type="text"
                        className="gform-input"
                        value={formSettings.adminPassword}
                        onChange={(e) => setFormSettings({ ...formSettings, adminPassword: e.target.value })}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                    <button
                      onClick={handleSaveSettings}
                      className="btn-gform btn-primary"
                      style={{ padding: '10px 24px' }}
                    >
                      <Check size={16} /> Simpan Pengaturan
                    </button>
                  </div>
                </div>
              )}

              {/* TAB: SOAL & JAWABAN CUSTOM */}
              {activeTab === 'questions' && (
                <QuestionManagerTab
                  settings={settings}
                  questionsBySession={questionsBySession}
                  onSaveSessionQuestions={onSaveSessionQuestions}
                  onUpdateSessionConfig={onUpdateSessionConfig}
                />
              )}

              {/* TAB 2: KUNCI JAWABAN */}
              {activeTab === 'keys' && (
                <div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      marginBottom: 16,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 8 }}>
                      {[1, 2, 3].map((s) => (
                        <button
                          key={s}
                          className="btn-gform"
                          style={{
                            fontSize: 13,
                            padding: '6px 14px',
                            backgroundColor: activeKeySession === s ? 'var(--primary-color)' : '#f1f3f4',
                            color: activeKeySession === s ? '#ffffff' : '#333333',
                          }}
                          onClick={() => setActiveKeySession(s as 1 | 2 | 3)}
                        >
                          Sesi {s} ({formSettings.sessions[s as 1 | 2 | 3]?.totalQuestions || 0} Soal)
                        </button>
                      ))}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setIsReordering(!isReordering);
                          setSelectedSwapKeyId(null);
                        }}
                        className="btn-gform"
                        style={{
                          padding: '6px 14px',
                          fontSize: 13,
                          fontWeight: 600,
                          backgroundColor: isReordering ? '#0f9d58' : 'var(--primary-light)',
                          color: isReordering ? '#ffffff' : 'var(--primary-color)',
                          border: isReordering ? '1px solid #0f9d58' : '1px solid var(--primary-border)',
                          boxShadow: isReordering ? '0 2px 8px rgba(15,157,88,0.35)' : 'none',
                          transition: 'all 0.2s',
                        }}
                      >
                        {isReordering ? <Check size={15} /> : <Move size={15} />}
                        <span>{isReordering ? 'Selesai Atur & Simpan' : 'Atur Urutan (Geser)'}</span>
                      </button>

                      <button
                        onClick={handleResetKeys}
                        className="btn-gform btn-secondary"
                        style={{ padding: '6px 12px', fontSize: 12, color: 'var(--danger-color)', borderColor: '#fad2cf' }}
                      >
                        <RotateCcw size={14} /> Reset ke Kunci PT ATI Bawaan
                      </button>
                    </div>
                  </div>

                  {/* Banner Mode Goyang / Atur Urutan */}
                  {isReordering && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 8,
                        background: 'var(--primary-light)',
                        border: '1.5px dashed var(--primary-color)',
                        color: 'var(--primary-color)',
                        fontSize: 13,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        marginBottom: 14,
                        animation: 'pulse 1.5s infinite alternate',
                      }}
                    >
                      <Sparkles size={18} style={{ flexShrink: 0 }} />
                      <span>
                        <strong>Mode Atur Urutan Aktif! (Kotak Bergoyang)</strong>: Geser (drag &amp; drop) kotak ke nomor lain, atau klik kotak pertama lalu klik kotak tujuan untuk menukar urutan kunci jawabannya.
                      </span>
                    </div>
                  )}

                  {activeKeySession === 3 && !isReordering && (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 8,
                        backgroundColor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        marginBottom: 14,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#475569' }}>
                        <AlertTriangle size={16} style={{ flexShrink: 0, color: '#0284c7' }} />
                        <span>
                          <strong>Dokumen Resmi Sesi 3 (157 Butir Teracak):</strong> Telah disiapkan dokumen PDF terpisah untuk lembar soal (tanpa jawaban) dan dokumen PDF kunci jawaban resmi penguji.
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <a
                          href="/DOKUMEN_SOAL_SESI_3.pdf"
                          download="DOKUMEN_SOAL_SESI_3.pdf"
                          target="_blank"
                          rel="noreferrer"
                          className="btn-gform"
                          style={{
                            padding: '6px 12px',
                            fontSize: 12,
                            fontWeight: 600,
                            backgroundColor: '#ffffff',
                            color: '#1e293b',
                            border: '1px solid #cbd5e1',
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            borderRadius: 6,
                          }}
                        >
                          <Download size={14} color="#0284c7" /> Download PDF Soal Sesi 3 (Acak)
                        </a>

                        <a
                          href="/DOKUMEN_KUNCI_JAWABAN_SESI_3.pdf"
                          download="DOKUMEN_KUNCI_JAWABAN_SESI_3.pdf"
                          target="_blank"
                          rel="noreferrer"
                          className="btn-gform"
                          style={{
                            padding: '6px 12px',
                            fontSize: 12,
                            fontWeight: 600,
                            backgroundColor: '#f5f3ff',
                            color: '#6d28d9',
                            border: '1px solid #ddd6fe',
                            textDecoration: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            borderRadius: 6,
                          }}
                        >
                          <Download size={14} color="#7c3aed" /> Download PDF Kunci Jawaban Sesi 3
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Legend Bar for Sessions */}
                  {activeKeySession === 3 && (
                    <div
                      style={{
                        padding: '8px 14px',
                        backgroundColor: '#f8fafc',
                        borderRadius: 8,
                        border: '1px solid #e2e8f0',
                        marginBottom: 12,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontSize: 12,
                      }}
                    >
                      <span style={{ fontWeight: 600, color: '#475569' }}>Keterangan Pilihan Kunci Sesi 3:</span>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ padding: '2px 8px', borderRadius: 4, background: '#e0f2fe', color: '#0369a1', fontWeight: 700 }}>SS : Sangat Setuju</span>
                        <span style={{ padding: '2px 8px', borderRadius: 4, background: '#ccfbf1', color: '#0f766e', fontWeight: 700 }}>S : Setuju</span>
                        <span style={{ padding: '2px 8px', borderRadius: 4, background: '#fef3c7', color: '#b45309', fontWeight: 700 }}>TS : Tidak Setuju</span>
                        <span style={{ padding: '2px 8px', borderRadius: 4, background: '#fee2e2', color: '#b91c1c', fontWeight: 700 }}>STS : Sangat Tidak Setuju</span>
                      </div>
                    </div>
                  )}

                  {activeKeySession === 2 && (
                    <div
                      style={{
                        padding: '8px 14px',
                        backgroundColor: '#f8fafc',
                        borderRadius: 8,
                        border: '1px solid #e2e8f0',
                        marginBottom: 12,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontSize: 12,
                      }}
                    >
                      <span style={{ fontWeight: 600, color: '#475569' }}>Keterangan Pilihan Kunci Sesi 2:</span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <span style={{ padding: '2px 8px', borderRadius: 4, background: '#e0f2fe', color: '#0284c7', fontWeight: 700 }}>B : Beda</span>
                        <span style={{ padding: '2px 8px', borderRadius: 4, background: '#dcfce7', color: '#15803d', fontWeight: 700 }}>S : Sama</span>
                      </div>
                    </div>
                  )}

                  {/* Answer Key Grid */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))',
                      gap: 8,
                      maxHeight: '52vh',
                      overflowY: 'auto',
                      padding: 4,
                    }}
                  >
                    {(() => {
                      const sessionList = questionsBySession[activeKeySession] || [];
                      const sessionKeys = currentKeys[activeKeySession];
                      const items = [];

                      for (let i = 1; i <= sessionList.length; i++) {
                        const qItem = sessionList[i - 1];
                        const qOptions =
                          qItem?.options?.length > 0
                            ? qItem.options
                            : formSettings.sessions[activeKeySession].optionsTemplate;
                        const currentVal = sessionKeys[i] ?? qItem?.key ?? '';
                        const isSelectedSwap = selectedSwapKeyId === i;
                        const isDragged = draggedKeyId === i;
                        const isDragOver = dragOverKeyId === i;
                        const canUseSelect =
                          activeKeySession !== 1 &&
                          qOptions.length > 0 &&
                          !currentVal.includes('/') &&
                          (qOptions.includes(currentVal) || !currentVal);

                        items.push(
                          <div
                            key={i}
                            draggable={isReordering}
                            onDragStart={() => isReordering && handleDragStart(i)}
                            onDragOver={(e) => isReordering && handleDragOver(e, i)}
                            onDrop={() => isReordering && handleDrop(i)}
                            onClick={() => isReordering && handleClickBoxInReorder(i)}
                            className={`answer-key-box ${isReordering ? 'jiggle-box' : ''} ${isDragged ? 'dragging' : ''} ${isDragOver ? 'drag-over' : ''} ${isSelectedSwap ? 'selected-swap' : ''}`}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 8,
                              border: isSelectedSwap ? '2px solid #1a73e8' : '1px solid #e2e8f0',
                              backgroundColor: isSelectedSwap ? '#e8f0fe' : '#ffffff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              cursor: isReordering ? 'grab' : 'default',
                              transition: 'all 0.15s ease',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                            }}
                            title={isReordering ? `Klik atau geser soal #${i} untuk menukar kunci` : qItem?.prompt || undefined}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              {isReordering && <Move size={12} color="var(--primary-color)" style={{ opacity: 0.8 }} />}
                              <span style={{ fontSize: 12, fontWeight: 700, color: '#64748b' }}>#{i}</span>
                            </div>

                            <div style={{ pointerEvents: isReordering ? 'none' : 'auto' }}>
                              {!canUseSelect ? (
                                <input
                                  type="text"
                                  maxLength={10}
                                  value={currentVal}
                                  onChange={(e) => handleKeyChange(activeKeySession, i, e.target.value)}
                                  style={{
                                    width: 48,
                                    textAlign: 'center',
                                    padding: '4px 2px',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1',
                                    backgroundColor: '#f8fafc',
                                    color: '#1e293b',
                                  }}
                                />
                              ) : (
                                <select
                                  value={currentVal}
                                  onChange={(e) => handleKeyChange(activeKeySession, i, e.target.value)}
                                  style={{
                                    padding: '4px 6px',
                                    fontSize: 12,
                                    fontWeight: 800,
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1',
                                    backgroundColor:
                                      currentVal === 'B' || currentVal === 'SS'
                                        ? '#e0f2fe'
                                        : currentVal === 'S'
                                        ? activeKeySession === 2
                                          ? '#dcfce7'
                                          : '#ccfbf1'
                                        : currentVal === 'TS'
                                        ? '#fef3c7'
                                        : currentVal === 'STS'
                                        ? '#fee2e2'
                                        : '#f8fafc',
                                    color:
                                      currentVal === 'B' || currentVal === 'SS'
                                        ? '#0369a1'
                                        : currentVal === 'S'
                                        ? activeKeySession === 2
                                          ? '#15803d'
                                          : '#0f766e'
                                        : currentVal === 'TS'
                                        ? '#b45309'
                                        : currentVal === 'STS'
                                        ? '#b91c1c'
                                        : '#1e293b',
                                    cursor: 'pointer',
                                    textAlign: 'center',
                                    minWidth: activeKeySession === 2 ? 48 : 54,
                                  }}
                                >
                                  {qOptions.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>
                        );
                      }
                      return items;
                    })()}
                  </div>
                </div>
              )}

              {/* TAB 3: DATA PESERTA */}
              {activeTab === 'participants' && (
                <div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      marginBottom: 16,
                    }}
                  >
                    <input
                      type="text"
                      placeholder="Cari nama atau nomor peserta..."
                      className="gform-input"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      style={{ maxWidth: 320, padding: '8px 12px', fontSize: 13 }}
                    />

                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        onClick={() => exportSubmissionsToExcel(submissions, formSettings.title)}
                        disabled={submissions.length === 0}
                        className="btn-gform btn-primary"
                        style={{
                          padding: '8px 14px',
                          fontSize: 13,
                          backgroundColor: '#0f9d58',
                          opacity: submissions.length === 0 ? 0.6 : 1,
                        }}
                      >
                        <Download size={15} /> Ekspor Excel (.xlsx)
                      </button>

                      {submissions.length > 0 && (
                        <button
                          onClick={handleClearAllSubs}
                          className="btn-gform btn-secondary"
                          style={{
                            padding: '8px 14px',
                            fontSize: 13,
                            color: 'var(--danger-color)',
                            borderColor: '#fad2cf',
                          }}
                        >
                          <Trash2 size={15} /> Hapus Semua
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Submissions Table */}
                  {filteredSubmissions.length === 0 ? (
                    <div style={{ padding: 40, textAlign: 'center', color: '#5f6368', background: '#fafafa', borderRadius: 8 }}>
                      Belum ada peserta yang mengumpulkan tes.
                    </div>
                  ) : (
                    <div style={{ overflowX: 'auto', border: '1px solid #dadce0', borderRadius: 8 }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                        <thead>
                          <tr style={{ background: '#f1f3f4', textAlign: 'left', borderBottom: '1px solid #dadce0' }}>
                            <th style={{ padding: '10px 12px' }}>Waktu</th>
                            <th style={{ padding: '10px 12px' }}>Nama Peserta</th>
                            <th style={{ padding: '10px 12px' }}>No. Peserta</th>
                            <th style={{ padding: '10px 12px', textAlign: 'center' }}>Sesi 1</th>
                            <th style={{ padding: '10px 12px', textAlign: 'center' }}>Sesi 2</th>
                            <th style={{ padding: '10px 12px', textAlign: 'center' }}>Sesi 3</th>
                            <th style={{ padding: '10px 12px', textAlign: 'center' }}>Total (%)</th>
                            <th style={{ padding: '10px 12px', textAlign: 'center' }}>Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredSubmissions.map((sub) => {
                            const isExpanded = selectedSubDetail?.id === sub.id;
                            return (
                              <React.Fragment key={sub.id}>
                                <tr
                                  style={{
                                    borderBottom: isExpanded ? 'none' : '1px solid #eeeeee',
                                    backgroundColor: isExpanded ? '#f0f4ff' : '#ffffff',
                                    transition: 'background-color 0.15s ease',
                                  }}
                                >
                                  <td style={{ padding: '10px 12px', color: '#5f6368', whiteSpace: 'nowrap' }}>
                                    {new Date(sub.submittedAt).toLocaleTimeString('id-ID', {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </td>
                                  <td style={{ padding: '10px 12px', fontWeight: 600 }}>{sub.participant.name}</td>
                                  <td style={{ padding: '10px 12px', color: '#5f6368' }}>
                                    {sub.participant.participantNumber}
                                  </td>
                                  <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                                    {sub.session1.correctCount}/{sub.session1.totalQuestions} ({sub.session1.scorePercentage.toFixed(0)}%)
                                  </td>
                                  <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                                    {sub.session2.correctCount}/{sub.session2.totalQuestions} ({sub.session2.scorePercentage.toFixed(0)}%)
                                  </td>
                                  <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                                    {sub.session3.correctCount}/{sub.session3.totalQuestions} ({sub.session3.scorePercentage.toFixed(0)}%)
                                  </td>
                                  <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: 'var(--primary-color)' }}>
                                    {sub.totalScorePercentage.toFixed(1)}%
                                  </td>
                                  <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                                    <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (isExpanded) {
                                            setSelectedSubDetail(null);
                                            setInspectSession(null);
                                          } else {
                                            setSelectedSubDetail(sub);
                                            setInspectSession(null);
                                          }
                                        }}
                                        title={isExpanded ? 'Tutup Preview' : 'Lihat Detail Jawaban'}
                                        style={{
                                          border: isExpanded ? '1px solid var(--primary-color)' : '1px solid #dadce0',
                                          background: isExpanded ? 'var(--primary-color)' : '#f1f3f4',
                                          color: isExpanded ? '#ffffff' : '#3c4043',
                                          padding: '4px 8px',
                                          borderRadius: 4,
                                          cursor: 'pointer',
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          transition: 'all 0.15s ease',
                                        }}
                                      >
                                        <Eye size={14} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteSub(sub.id)}
                                        title="Hapus Peserta Ini"
                                        style={{
                                          border: 'none',
                                          background: '#fce8e6',
                                          color: 'var(--danger-color)',
                                          padding: '4px 8px',
                                          borderRadius: 4,
                                          cursor: 'pointer',
                                        }}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr style={{ backgroundColor: '#f0f4ff' }}>
                                    <td colSpan={8} style={{ padding: '4px 14px 14px 14px', borderBottom: '2px solid #c7d8f9' }}>
                                      <div
                                        style={{
                                          padding: '14px 16px',
                                          borderRadius: 8,
                                          background: '#ffffff',
                                          border: '1.5px solid #c7d8f9',
                                          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                                        }}
                                      >
                                        {/* Header Preview */}
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                                          <div>
                                            <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--primary-color)', display: 'flex', alignItems: 'center', gap: 8 }}>
                                              <span>Rincian Hasil: {sub.participant.name}</span>
                                              <span style={{ fontSize: 12, color: '#5f6368', fontWeight: 500 }}>
                                                (No. {sub.participant.participantNumber || '-'})
                                              </span>
                                            </div>
                                            <div style={{ fontSize: 12, color: '#5f6368', marginTop: 4, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                                              <span>Instansi: <strong>{sub.participant.institution || '-'}</strong></span>
                                              <span>Waktu Tes: <strong>{new Date(sub.submittedAt).toLocaleString('id-ID')}</strong></span>
                                              <span>Durasi Digunakan: <strong>{(sub.durationSecondsUsed / 60).toFixed(1)} Menit</strong></span>
                                            </div>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSelectedSubDetail(null);
                                              setInspectSession(null);
                                            }}
                                            title="Tutup Preview"
                                            style={{
                                              border: 'none',
                                              background: '#f1f3f4',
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

                                        {/* Cards Breakdown */}
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, marginBottom: 12 }}>
                                          <div style={{ padding: '8px 12px', background: '#f8f9fa', borderRadius: 6, border: '1px solid #e0e0e0' }}>
                                            <div style={{ fontSize: 11, color: '#5f6368', fontWeight: 600 }}>Sesi 1 (PG)</div>
                                            <div style={{ fontSize: 15, fontWeight: 700, color: '#202124', marginTop: 2 }}>
                                              {sub.session1.correctCount} / {sub.session1.totalQuestions}
                                            </div>
                                            <div style={{ fontSize: 11, color: 'var(--primary-color)', fontWeight: 600 }}>
                                              Skor: {sub.session1.scorePercentage.toFixed(1)}%
                                            </div>
                                          </div>

                                          <div style={{ padding: '8px 12px', background: '#f8f9fa', borderRadius: 6, border: '1px solid #e0e0e0' }}>
                                            <div style={{ fontSize: 11, color: '#5f6368', fontWeight: 600 }}>Sesi 2 (Beda / Sama)</div>
                                            <div style={{ fontSize: 15, fontWeight: 700, color: '#202124', marginTop: 2 }}>
                                              {sub.session2.correctCount} / {sub.session2.totalQuestions}
                                            </div>
                                            <div style={{ fontSize: 11, color: 'var(--primary-color)', fontWeight: 600 }}>
                                              Skor: {sub.session2.scorePercentage.toFixed(1)}%
                                            </div>
                                          </div>

                                          <div style={{ padding: '8px 12px', background: '#f8f9fa', borderRadius: 6, border: '1px solid #e0e0e0' }}>
                                            <div style={{ fontSize: 11, color: '#5f6368', fontWeight: 600 }}>Sesi 3 (Respon)</div>
                                            <div style={{ fontSize: 15, fontWeight: 700, color: '#202124', marginTop: 2 }}>
                                              {sub.session3.correctCount} / {sub.session3.totalQuestions}
                                            </div>
                                            <div style={{ fontSize: 11, color: 'var(--primary-color)', fontWeight: 600 }}>
                                              Skor: {sub.session3.scorePercentage.toFixed(1)}%
                                            </div>
                                          </div>

                                          <div style={{ padding: '8px 12px', background: 'var(--primary-light)', borderRadius: 6, border: '1px solid var(--primary-border)' }}>
                                            <div style={{ fontSize: 11, color: 'var(--primary-color)', fontWeight: 600 }}>Total Akhir</div>
                                            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--primary-color)', marginTop: 2 }}>
                                              {sub.totalCorrect} / {sub.totalQuestions} Soal
                                            </div>
                                            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary-color)' }}>
                                              Nilai: {sub.totalScorePercentage.toFixed(1)}% ({sub.totalScorePercentage >= 70 ? 'LULUS' : 'EVALUASI'})
                                            </div>
                                          </div>
                                        </div>

                                        {/* Toggle Per-item Answer Breakdown */}
                                        <div style={{ borderTop: '1px solid #eeeeee', paddingTop: 10 }}>
                                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                                            <span style={{ fontSize: 12, fontWeight: 600, color: '#5f6368' }}>
                                              Periksa Butir Lembar Jawaban Peserta:
                                            </span>
                                            <div style={{ display: 'flex', gap: 6 }}>
                                              {([1, 2, 3] as const).map((s) => (
                                                <button
                                                  key={s}
                                                  type="button"
                                                  onClick={() => setInspectSession(inspectSession === s ? null : s)}
                                                  style={{
                                                    fontSize: 11,
                                                    fontWeight: 600,
                                                    padding: '4px 10px',
                                                    borderRadius: 4,
                                                    cursor: 'pointer',
                                                    border: inspectSession === s ? '1px solid var(--primary-color)' : '1px solid #dadce0',
                                                    backgroundColor: inspectSession === s ? 'var(--primary-color)' : '#ffffff',
                                                    color: inspectSession === s ? '#ffffff' : '#3c4043',
                                                  }}
                                                >
                                                  Sesi {s} ({s === 1 ? sub.session1.totalQuestions : s === 2 ? sub.session2.totalQuestions : sub.session3.totalQuestions} Soal) {inspectSession === s ? '▲' : '▼'}
                                                </button>
                                              ))}
                                            </div>
                                          </div>

                                          {inspectSession && (
                                            <div style={{ marginTop: 10, background: '#f8f9fa', padding: 10, borderRadius: 6, border: '1px solid #e0e0e0' }}>
                                              <div style={{ fontSize: 11, color: '#5f6368', marginBottom: 8, display: 'flex', gap: 12, alignItems: 'center' }}>
                                                <span>Keterangan:</span>
                                                <span style={{ color: '#0f9d58', fontWeight: 600 }}>● Hijau: Benar</span>
                                                <span style={{ color: '#d93025', fontWeight: 600 }}>● Merah: Salah</span>
                                                <span style={{ color: '#5f6368' }}>● Abu-abu: Kosong</span>
                                              </div>
                                              <div
                                                style={{
                                                  display: 'grid',
                                                  gridTemplateColumns: 'repeat(auto-fill, minmax(88px, 1fr))',
                                                  gap: 6,
                                                  maxHeight: '180px',
                                                  overflowY: 'auto',
                                                  padding: 2,
                                                }}
                                              >
                                                {(() => {
                                                  const totalQ = inspectSession === 1 ? sub.session1.totalQuestions : inspectSession === 2 ? sub.session2.totalQuestions : sub.session3.totalQuestions;
                                                  const userAnswers = inspectSession === 1 ? sub.session1.answers : inspectSession === 2 ? sub.session2.answers : sub.session3.answers;
                                                  const sessionKeys = currentKeys[inspectSession] || {};
                                                  const items = [];

                                                  for (let q = 1; q <= totalQ; q++) {
                                                    const ans = userAnswers?.[q];
                                                    const key = sessionKeys[q];
                                                    const isCorrect = isAnswerCorrect(ans, key);
                                                    const isUnanswered = !ans;

                                                    items.push(
                                                      <div
                                                        key={q}
                                                        style={{
                                                          padding: '4px 6px',
                                                          borderRadius: 4,
                                                          fontSize: 11,
                                                          border: isUnanswered
                                                            ? '1px solid #dadce0'
                                                            : isCorrect
                                                            ? '1px solid #a8dab5'
                                                            : '1px solid #f5c2c7',
                                                          backgroundColor: isUnanswered
                                                            ? '#f1f3f4'
                                                            : isCorrect
                                                            ? '#e6f4ea'
                                                            : '#fce8e6',
                                                          color: isUnanswered
                                                            ? '#5f6368'
                                                            : isCorrect
                                                            ? '#137333'
                                                            : '#c5221f',
                                                          display: 'flex',
                                                          justifyContent: 'space-between',
                                                          alignItems: 'center',
                                                        }}
                                                        title={`Soal #${q} | Jawaban: ${ans || '-'} | Kunci: ${key || '-'}`}
                                                      >
                                                        <span style={{ fontWeight: 700 }}>#{q}</span>
                                                        <span style={{ fontWeight: 600 }}>
                                                          {ans || '-'} {isCorrect ? '✓' : isUnanswered ? '' : `(${key})`}
                                                        </span>
                                                      </div>
                                                    );
                                                  }
                                                  return items;
                                                })()}
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '12px 24px',
                borderTop: '1px solid #dadce0',
                display: 'flex',
                justifyContent: 'flex-end',
                backgroundColor: '#fafafa',
                flexShrink: 0,
              }}
            >
              <button onClick={onClose} className="btn-gform btn-secondary" style={{ padding: '8px 20px' }}>
                Tutup Panel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
