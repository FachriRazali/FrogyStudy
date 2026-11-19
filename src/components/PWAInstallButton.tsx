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
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#0f766e] dark:bg-[#64ffda] text-white dark:text-[#0a192f] font-bold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap ${
          variant === 'full' ? 'min-h-[42px] px-4 py-2 text-xs sm:text-sm' : 'h-9 px-3 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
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
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#0a192f] text-[#0a192f] dark:text-[#64ffda] font-semibold hover:border-[#64ffda] transition-colors cursor-pointer whitespace-nowrap ${
            variant === 'full' ? 'min-h-[42px] px-4 py-2 text-xs sm:text-sm' : 'h-9 px-3 text-xs'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>{t.installIosBtn}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040c18]/70 p-4">
            <div className="w-full max-w-sm rounded-3xl border border-[#c5d6ec] dark:border-[#2e4a72] bg-white dark:bg-[#172a45] p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-lg font-bold text-[#0a192f] dark:text-[#e6f1ff]">
                  {t.iosModalTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-lg text-[#4a6285] dark:text-[#a8b2d1] cursor-pointer"
                  aria-label={t.closeBtn}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-xs sm:text-sm text-[#324a6d] dark:text-[#ccd6f6] list-decimal pl-4">
                <li>{t.iosStep1}</li>
                <li>{t.iosStep2}</li>
                <li>{t.iosStep3}</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[40px] rounded-xl bg-[#FF4081] hover:bg-[#E73370] text-white text-xs font-bold cursor-pointer"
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
