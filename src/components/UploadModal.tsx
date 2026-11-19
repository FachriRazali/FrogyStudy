import React, { useState, useEffect, useRef } from 'react';
import { X, UploadCloud, FileText, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { formatFileSize } from '../lib/api';

export function UploadModal() {
  const { uploadModalOpen, setUploadModalOpen, folders, uploadStudyFile } = useApp();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (uploadModalOpen && folders.length > 0 && !folderId) {
      setFolderId(folders[0].id);
    }
  }, [uploadModalOpen, folders, folderId]);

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
      await uploadStudyFile(selectedFile, title.trim() || selectedFile.name, folderId || null);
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
            className="relative z-10 w-full max-w-lg rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  Unggah Materi Belajar
                </h2>
                <p className="text-sm text-[#324a6d] dark:text-[#a8b2d1] mt-1">
                  Mendukung PDF, DOCX, PPTX, Gambar, Markdown, dan TXT hingga 20 MB.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="p-1.5 rounded-lg text-[#4a6285] dark:text-[#8892b0] hover:bg-[#edf4fc] dark:hover:bg-[#1d3456] cursor-pointer"
                aria-label="Tutup dialog unggah"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpload} className="space-y-4">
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
                    ? 'border-[#FF4081] bg-[#FF4081]/8'
                    : 'border-[#c5d6ec] dark:border-[#233554] hover:border-[#64ffda] bg-[#edf4fc] dark:bg-[#0a192f]'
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
                    <div className="w-10 h-10 rounded-xl bg-[#0ea5e9]/15 dark:bg-[#64ffda]/15 text-[#0369a1] dark:text-[#64ffda] flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff] truncate max-w-[280px]">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] font-mono tabular-nums">
                        {formatFileSize(selectedFile.size)} · Klik untuk ganti file
                      </p>
                    </div>
                    <Check className="w-5 h-5 text-[#10b981] dark:text-[#64ffda] shrink-0" />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <UploadCloud className="w-8 h-8 mx-auto text-[#0284c7] dark:text-[#64ffda]" />
                    <p className="text-sm font-semibold text-[#0a192f] dark:text-[#e6f1ff]">
                      Seret & lepas file di sini, atau klik untuk memilih
                    </p>
                    <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1]">
                      PDF · DOCX · PPTX · PNG/JPG · Markdown
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                  Judul Materi
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Rangkuman Bab 5 Basis Data"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#324a6d] dark:text-[#a8b2d1] mb-1.5">
                  Simpan ke Folder Mata Kuliah
                </label>
                <select
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#c5d6ec] dark:border-[#233554] bg-[#edf4fc] dark:bg-[#0a192f] text-sm text-[#0a192f] dark:text-[#e6f1ff] focus:outline-none focus:border-[#64ffda]"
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
                  className="px-4 py-2.5 rounded-xl text-sm font-medium text-[#324a6d] dark:text-[#a8b2d1] hover:bg-[#edf4fc] dark:hover:bg-[#1d3456] transition-colors cursor-pointer"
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
