import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'full' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { language } = useApp();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const t = APP_COPY[language].pwa;

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-[14px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          variant === 'full' ? 'min-h-[44px] px-4 py-2 text-[14px]' : 'min-h-[44px] px-3.5 text-[13px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{t.installAppBtn}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-[14px] border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] font-semibold hover:bg-[var(--soft)] transition-colors cursor-pointer whitespace-nowrap ${
            variant === 'full' ? 'min-h-[44px] px-4 py-2 text-[14px]' : 'min-h-[44px] px-3.5 text-[13px]'
          }`}
        >
          <Smartphone className="w-4 h-4 shrink-0 text-[var(--green)]" />
          <span>{t.installIosBtn}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
            <div className="w-full max-w-sm rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-[18px] font-semibold text-[var(--ink)]">
                  {t.iosModalTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-2 rounded-[12px] text-[var(--muted)] hover:bg-[var(--soft)] cursor-pointer"
                  aria-label={t.closeBtn}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2.5 text-[14px] text-[var(--muted)] list-decimal pl-5 leading-relaxed">
                <li>{t.iosStep1}</li>
                <li>{t.iosStep2}</li>
                <li>{t.iosStep3}</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-[14px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[14px] font-semibold transition-colors cursor-pointer"
              >
                {t.closeBtn}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
