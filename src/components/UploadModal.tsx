import React, { useState, useEffect, useRef } from 'react';
import { X, UploadCloud, FileText, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { formatFileSize } from '../lib/api';
import { APP_COPY } from '../lib/i18n';
import { Button } from './ui';

export function UploadModal() {
  const { uploadModalOpen, setUploadModalOpen, folders, uploadStudyFile, language } = useApp();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [folderId, setFolderId] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const t = APP_COPY[language].upload;

  useEffect(() => {
    if (uploadModalOpen && folders.length > 0 && !folderId) {
      setFolderId(folders[0].id);
    }
  }, [uploadModalOpen, folders, folderId]);

  const pickFile = (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      setSelectedFile(null);
      setError(
        language === 'en'
          ? 'File exceeds the 25 MB maximum size.'
          : 'Ukuran file melebihi batas maksimal 25 MB.'
      );
      return;
    }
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
      setError(t.errorEmpty);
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
      setError(err.message || t.errorFail);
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
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-modal-title"
            className="relative z-10 w-full max-w-lg rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-[var(--shadow-soft)]"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <h2
                  id="upload-modal-title"
                  className="font-display text-[20px] font-semibold text-[var(--ink)]"
                >
                  {t.title}
                </h2>
                <p className="text-[14px] text-[var(--muted)] mt-1">{t.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="p-2 rounded-xl text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--soft)] cursor-pointer"
                aria-label={t.closeAria}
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
                className={`rounded-[18px] border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                  dragActive
                    ? 'border-[var(--green)] bg-[var(--green-light)]/60'
                    : 'border-[var(--line)] hover:border-[var(--green)] bg-[var(--soft)]/60'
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
                    <div className="w-11 h-11 rounded-[14px] bg-[var(--blue-light)] text-[var(--blue)] flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[var(--ink)] truncate max-w-[260px]">
                        {selectedFile.name}
                      </p>
                      <p className="text-[13px] text-[var(--muted)] tabular-nums">
                        {formatFileSize(selectedFile.size)} · {t.clickToChange}
                      </p>
                    </div>
                    <Check className="w-5 h-5 text-[var(--green)] shrink-0" />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="w-12 h-12 mx-auto rounded-[14px] bg-[var(--blue-light)] text-[var(--blue)] flex items-center justify-center">
                      <UploadCloud className="w-6 h-6" />
                    </div>
                    <p className="text-[15px] font-semibold text-[var(--ink)]">{t.dropPrompt}</p>
                    <p className="text-[13px] text-[var(--muted)]">{t.formats}</p>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[var(--muted)] mb-1.5">
                  {t.titleLabel}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t.titlePlaceholder}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-[14px] border border-[var(--line)] bg-[var(--soft)]/50 text-[15px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--green)]"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[var(--muted)] mb-1.5">
                  {t.folderLabel}
                </label>
                <select
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-[14px] border border-[var(--line)] bg-[var(--soft)]/50 text-[15px] text-[var(--ink)] focus:outline-none focus:border-[var(--green)]"
                >
                  <option value="">{t.noFolder}</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              </div>

              {error && (
                <p className="text-[13px] text-[#DC2626] font-medium">{error}</p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button variant="ghost" size="md" onClick={() => setUploadModalOpen(false)}>
                  {t.cancel}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={uploading || !selectedFile}
                >
                  {uploading ? t.uploading : t.saveToDrive}
                </Button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
