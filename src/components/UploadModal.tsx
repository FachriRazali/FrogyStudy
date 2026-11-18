import React, { useState, useEffect, useRef } from 'react';
import { X, UploadCloud, FileText, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatFileSize } from '../lib/api';
import { FolderItem, RewardEvent, StudyFile, UserProfile } from '../types';

export function UploadModal() {
  const { uploadModalOpen, setUploadModalOpen, setUser, triggerReward, showToast } = useApp();
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!uploadModalOpen) return;
    apiRequest<{ folders: FolderItem[] }>('/api/folders')
      .then((res) => {
        setFolders(res.folders);
        if (res.folders.length > 0 && !folderId) {
          setFolderId(res.folders[0].id);
        }
      })
      .catch(() => {});
  }, [uploadModalOpen]);

  const pickFile = (file: File) => {
    setSelectedFile(file);
    setError('');
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      pickFile(e.dataTransfer.files[0]);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Pilih atau seret file materi terlebih dahulu.');
      return;
    }

    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', title.trim() || selectedFile.name);
      if (folderId) formData.append('folderId', folderId);

      const res = await apiRequest<{
        file: StudyFile;
        user: UserProfile;
        reward: RewardEvent | null;
      }>('/api/files/upload', {
        method: 'POST',
        body: formData,
      });

      setUser(res.user);
      if (res.reward) {
        triggerReward(res.reward, 'File Terunggah & Misi Harian Selesai!');
      } else {
        showToast('Materi berhasil diunggah', `${res.file.title} tersimpan di Study Drive`, 'sage');
      }

      setSelectedFile(null);
      setTitle('');
      setUploadModalOpen(false);
    } catch (err: any) {
      setError(err.message || 'Gagal mengunggah file.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <AnimatePresence>
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setUploadModalOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-[#E6E2DA] dark:border-[#36312C] bg-white dark:bg-[#24201D] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1F1D1A] dark:text-[#F4F1EC]">
                  Unggah Materi Belajar
                </h2>
                <p className="text-sm text-[#6B655D] dark:text-[#A39B91] mt-1">
                  Mendukung PDF, DOCX, PPTX, Gambar, Markdown, dan TXT hingga 20 MB.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="p-1.5 rounded-lg text-[#7D766D] hover:bg-[#F1EFEA] dark:hover:bg-[#312C28]"
                aria-label="Tutup dialog unggah"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpload} className="space-y-4">
              {/* Drag & Drop Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => inputRef.current?.click()}
                className={`rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                  dragActive
                    ? 'border-[#FF4081] bg-[#FF4081]/6'
                    : 'border-[#D5D0C5] dark:border-[#3E3933] hover:border-[#839174] bg-[#FAF9F7] dark:bg-[#1D1A17]'
                }`}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.md"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) pickFile(e.target.files[0]);
                  }}
                />

                {selectedFile ? (
                  <div className="flex items-center justify-center gap-3 text-left">
                    <div className="w-10 h-10 rounded-xl bg-[#839174]/18 text-[#5F6E51] dark:text-[#B4C4A3] flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1F1D1A] dark:text-[#F4F1EC] truncate max-w-[280px]">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-[#6B655D] dark:text-[#9E968C] font-mono tabular-nums">
                        {formatFileSize(selectedFile.size)} · Klik untuk ganti file
                      </p>
                    </div>
                    <Check className="w-5 h-5 text-[#839174] shrink-0" />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <UploadCloud className="w-8 h-8 mx-auto text-[#839174]" />
                    <p className="text-sm font-semibold text-[#1F1D1A] dark:text-[#F4F1EC]">
                      Seret & lepas file di sini, atau klik untuk memilih
                    </p>
                    <p className="text-xs text-[#6B655D] dark:text-[#9E968C]">
                      PDF · DOCX · PPTX · PNG/JPG · Markdown
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C564F] dark:text-[#B4ACA3] mb-1.5">
                  Judul Materi
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Rangkuman Bab 5 Basis Data"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FAF9F7] dark:bg-[#1B1816] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#839174]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5C564F] dark:text-[#B4ACA3] mb-1.5">
                  Simpan ke Folder Mata Kuliah
                </label>
                <select
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#DFDBD2] dark:border-[#3A3530] bg-[#FAF9F7] dark:bg-[#1B1816] text-sm text-[#1F1D1A] dark:text-[#F4F1EC] focus:outline-none focus:border-[#839174]"
                >
                  <option value="">Tanpa Folder</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              </div>

              {error && (
                <p className="text-xs text-[#DC2626] dark:text-[#F87171] font-medium">{error}</p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-[#5C564F] dark:text-[#B4ACA3] hover:bg-[#F1EFEA] dark:hover:bg-[#2F2A26] transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="px-5 py-2.5 rounded-xl bg-[#FF4081] hover:bg-[#E73370] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {uploading ? 'Mengunggah...' : 'Simpan ke Drive'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
