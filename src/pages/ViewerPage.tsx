import React, { useState, useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  Save,
  Eye,
  Edit3,
  RefreshCw,
} from 'lucide-react';
import { apiRequest, formatFileSize } from '../lib/api';
import { useApp } from '../context/AppContext';
import { RewardEvent, StudyFile, UserProfile } from '../types';
import { FrogyMascot } from '../components/FrogyMascot';

const MOTIVATIONS = [
  'Sedikit demi sedikit menjadi bukit! Tulis 3 poin paling penting dari dokumen ini di catatanmu.',
  'Jangan terburu-buru. Pahami satu sub-bab dengan utuh, lalu klik Tandai Selesai untuk +50 XP!',
  'Fokus 15 menit lagi! Setiap catatan yang kamu simpan otomatis tersinkron ke database.',
  'Keren sekali konsistensimu hari ini. Setelah materi ini tuntas, cek koleksi topi baru di Frogy Shop!',
];

function renderSimpleMarkdown(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    if (line.startsWith('# ')) {
      return (
        <h3 key={i} className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC] mt-4 first:mt-0 mb-2">
          {line.slice(2)}
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h4 key={i} className="font-display text-base font-bold text-[#4F6240] dark:text-[#B4C6A3] mt-4 mb-1.5">
          {line.slice(3)}
        </h4>
      );
    }
    if (line.startsWith('- ')) {
      return (
        <li key={i} className="ml-4 list-disc text-sm text-[#3A3631] dark:text-[#D9D2C9] leading-relaxed">
          {line.slice(2)}
        </li>
      );
    }
    if (!line.trim()) {
      return <div key={i} className="h-2" />;
    }
    return (
      <p key={i} className="text-sm text-[#3A3631] dark:text-[#D9D2C9] leading-relaxed">
        {line}
      </p>
    );
  });
}

export function ViewerPage() {
  const { fileId } = useParams<{ fileId: string }>();
  const { user, setUser, triggerReward, showToast } = useApp();

  const [file, setFile] = useState<StudyFile | null>(null);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [notesTab, setNotesTab] = useState<'edit' | 'preview'>('edit');
  const [docViewMode, setDocViewMode] = useState<'reader' | 'embed'>('reader');
  const [completing, setCompleting] = useState(false);
  const [quoteIdx, setQuoteIdx] = useState(0);

  const initialLoadedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!fileId) return;
    setLoading(true);
    initialLoadedRef.current = false;
    apiRequest<{ file: StudyFile }>(`/api/files/${fileId}`)
      .then((res) => {
        setFile(res.file);
        setNotes(res.file.notes || '');
        setDocViewMode(res.file.contentText ? 'reader' : 'embed');
        initialLoadedRef.current = true;
      })
      .catch(() => {
        setFile(null);
      })
      .finally(() => setLoading(false));
  }, [fileId]);

  const persistNotes = async (textToSave: string) => {
    if (!fileId) return;
    setSaveState('saving');
    try {
      const res = await apiRequest<{
        savedAt: string;
        status: StudyFile['status'];
        user: UserProfile;
        reward: RewardEvent | null;
      }>(`/api/files/${fileId}/notes`, {
        method: 'PATCH',
        body: JSON.stringify({ notes: textToSave }),
      });
      setUser(res.user);
      setFile((prev) => (prev ? { ...prev, notes: textToSave, status: res.status } : prev));
      setSaveState('saved');
      if (res.reward) {
        triggerReward(res.reward, 'Catatan Tersimpan & Misi Harian Selesai!');
      }
    } catch {
      setSaveState('idle');
    }
  };

  // Debounced autosave to database
  useEffect(() => {
    if (!initialLoadedRef.current) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSaveState('idle');
    saveTimerRef.current = window.setTimeout(() => {
      persistNotes(notes);
    }, 950);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [notes]);

  const handleMarkComplete = async () => {
    if (!file || completing) return;
    setCompleting(true);
    try {
      const nextStatus = file.status === 'COMPLETED' ? 'IN_PROGRESS' : 'COMPLETED';
      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>(`/api/files/${file.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFile(res.file);
      setUser(res.user);
      if (res.reward) {
        triggerReward(res.reward, `"${res.file.title}" Tuntas!`);
      } else {
        showToast('Status materi diperbarui', undefined, 'sage');
      }
    } catch (err: any) {
      showToast('Gagal memperbarui status', err.message, 'error');
    } finally {
      setCompleting(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
        <div className="lg:col-span-7 h-[70vh] rounded-2xl bg-[#EAE6DE] dark:bg-[#26221F]" />
        <div className="lg:col-span-5 h-[70vh] rounded-2xl bg-[#EAE6DE] dark:bg-[#26221F]" />
      </div>
    );
  }

  if (!file) {
    return (
      <div className="rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-12 text-center">
        <h2 className="font-display text-lg font-bold">File materi tidak ditemukan</h2>
        <Link
          to="/drive"
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#839174] text-white text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Study Drive</span>
        </Link>
      </div>
    );
  }

  const isCompleted = file.status === 'COMPLETED';

  return (
    <div className="space-y-5">
      {/* Contextual Viewer Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#E6E2DA] dark:border-[#342F2A]">
        <div className="min-w-0">
          <Link
            to="/drive"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5F6E51] dark:text-[#A5B694] hover:underline mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Study Drive</span>
          </Link>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC] truncate">
            {file.title}
          </h1>
          <p className="text-xs text-[#6B655D] dark:text-[#9E968C] mt-0.5 font-mono tabular-nums">
            {file.folderName || 'Tanpa Folder'} · {file.fileType} · {formatFileSize(file.fileSize)}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <a
            href={file.fileUrl}
            download
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-white dark:bg-[#24201D] text-xs font-semibold text-[#3D3934] dark:text-[#E5DFD7] hover:border-[#839174] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Unduh File</span>
          </a>

          <button
            type="button"
            disabled={completing}
            onClick={handleMarkComplete}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              isCompleted
                ? 'bg-[#839174] text-white hover:bg-[#6E7C60]'
                : 'bg-[#FF4081] hover:bg-[#E73370] text-white'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isCompleted ? 'Materi Tuntas ✓' : 'Tandai Selesai (+50 XP & +20 Koin)'}</span>
          </button>
        </div>
      </div>

      {/* Split-Screen Study Mode */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Pane: Document / PDF Viewer */}
        <section className="lg:col-span-7 rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] flex flex-col min-h-[580px] overflow-hidden">
          <div className="px-5 py-3 border-b border-[#EFECE5] dark:border-[#312C27] flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[#5C564F] dark:text-[#B4ACA3]">
              Pratinjau Dokumen ({file.fileType})
            </span>

            {file.contentText && file.fileType === 'PDF' && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#EFECE5] dark:bg-[#1B1816]">
                <button
                  type="button"
                  onClick={() => setDocViewMode('reader')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    docViewMode === 'reader'
                      ? 'bg-white dark:bg-[#312C28] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                      : 'text-[#6B655D] dark:text-[#9E968C]'
                  }`}
                >
                  Mode Baca
                </button>
                <button
                  type="button"
                  onClick={() => setDocViewMode('embed')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    docViewMode === 'embed'
                      ? 'bg-white dark:bg-[#312C28] text-[#1F1D1A] dark:text-[#F4F1EC] shadow-xs'
                      : 'text-[#6B655D] dark:text-[#9E968C]'
                  }`}
                >
                  PDF Asli
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col">
            {file.fileType === 'IMAGE' ? (
              <div className="flex-1 p-6 flex items-center justify-center bg-[#FAF9F7] dark:bg-[#1C1916]">
                <img
                  src={file.fileUrl}
                  alt={file.title}
                  className="max-h-[540px] w-auto rounded-xl object-contain border border-[#E6E2DA] dark:border-[#342F2A]"
                />
              </div>
            ) : docViewMode === 'reader' && file.contentText ? (
              <div className="flex-1 p-6 sm:p-8 overflow-y-auto max-h-[680px]">
                <div className="max-w-prose space-y-1">
                  {renderSimpleMarkdown(file.contentText)}
                </div>
              </div>
            ) : file.fileType === 'PDF' ? (
              <iframe
                src={file.fileUrl}
                title={file.title}
                className="w-full flex-1 min-h-[540px] bg-[#FAF9F7]"
              />
            ) : (
              <div className="flex-1 p-8 flex flex-col items-center justify-center text-center">
                <FileText className="w-12 h-12 text-[#839174]" />
                <h3 className="font-display text-base font-bold text-[#1F1D1A] dark:text-[#F4F1EC] mt-3">
                  Dokumen {file.fileType} Siap Dipelajari
                </h3>
                <p className="text-sm text-[#6B655D] dark:text-[#A39B91] mt-1 max-w-sm">
                  Browser tidak merender pratinjau langsung untuk format {file.fileType}. Unduh file untuk membukanya sambil mencatat di panel sebelah kanan.
                </p>
                <a
                  href={file.fileUrl}
                  download
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#839174] hover:bg-[#6E7C60] text-white text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh {file.title}</span>
                </a>
              </div>
            )}
          </div>
        </section>

        {/* Right Pane: Auto-Saving Personal Notes + Frogy Motivation */}
        <section className="lg:col-span-5 flex flex-col gap-5">
          {/* Notes Editor */}
          <div className="flex-1 rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-[#EFECE5] dark:border-[#312C27] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#1F1D1A] dark:text-[#F4F1EC]">
                  Catatan Pribadi
                </span>
                <span className="text-[11px] font-mono text-[#6B655D] dark:text-[#9E968C]">
                  {saveState === 'saving'
                    ? '· Menyimpan...'
                    : saveState === 'saved'
                      ? '· Tersimpan'
                      : '· Auto-save'}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setNotesTab((t) => (t === 'edit' ? 'preview' : 'edit'))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[#5C564F] dark:text-[#B4ACA3] hover:bg-[#F1EFEA] dark:hover:bg-[#2E2925] cursor-pointer"
                >
                  {notesTab === 'edit' ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Pratinjau</span>
                    </>
                  ) : (
                    <>
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => persistNotes(notes)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#839174]/16 text-[#4D5D40] dark:text-[#C4D3B4] hover:bg-[#839174]/26 text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan</span>
                </button>
              </div>
            </div>

            {notesTab === 'edit' ? (
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Tulis poin penting, rumus, atau pertanyaan untuk dosen di sini (mendukung format Markdown # judul dan - daftar)..."
                className="flex-1 w-full min-h-[340px] p-5 bg-transparent text-sm text-[#1F1D1A] dark:text-[#F4F1EC] placeholder:text-[#9C948A] focus:outline-none resize-none leading-relaxed font-sans"
              />
            ) : (
              <div className="flex-1 min-h-[340px] p-5 overflow-y-auto">
                {notes.trim() ? (
                  renderSimpleMarkdown(notes)
                ) : (
                  <p className="text-sm text-[#8C857B]">Belum ada catatan yang ditulis.</p>
                )}
              </div>
            )}
          </div>

          {/* Frogy Motivation Card */}
          <div className="rounded-2xl border border-[#839174]/25 dark:border-[#839174]/30 bg-[#839174]/10 dark:bg-[#839174]/14 p-5 flex items-center gap-4">
            <FrogyMascot
              mood={isCompleted ? 'celebrating' : 'studying'}
              equippedHat={user?.equippedHat}
              equippedGlasses={user?.equippedGlasses}
              equippedBackground={user?.equippedBackground}
              size="md"
              interactive
              onClick={() => setQuoteIdx((i) => (i + 1) % MOTIVATIONS.length)}
            />
            <div className="min-w-0 flex-1">
              <p className="font-display text-sm font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                {isCompleted ? 'Frogy Bangga Padamu!' : 'Frogy Menemanimu Belajar'}
              </p>
              <p className="text-xs text-[#4C4740] dark:text-[#CFC8BF] mt-1 leading-relaxed">
                {isCompleted
                  ? 'Materi ini sudah tuntas dan poin XP sudah masuk ke profilmu. Siap lanjut ke topik berikutnya?'
                  : MOTIVATIONS[quoteIdx]}
              </p>
              <button
                type="button"
                onClick={() => setQuoteIdx((i) => (i + 1) % MOTIVATIONS.length)}
                className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-[#FF4081] hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Semangat Lainnya</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
