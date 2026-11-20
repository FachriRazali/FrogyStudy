import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useApp } from '../context/AppContext';
import { APP_COPY } from '../lib/i18n';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { language } = useApp();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-24 lg:bottom-6 left-5 z-50 inline-flex items-center gap-2 rounded-full border border-[var(--yellow)]/30 bg-[var(--yellow-light)] px-4 py-2 text-[13px] font-semibold text-[#8A580F] dark:text-[#F6C873] shadow-[var(--shadow-soft)]"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>{APP_COPY[language].pwa.offlineBanner}</span>
    </div>
  );
};
