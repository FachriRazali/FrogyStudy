import React from 'react';
import { APP_COPY, getSavedLanguage } from '../lib/i18n';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    const t = APP_COPY[getSavedLanguage()].errorBoundary;
    return { hasError: true, message: error.message || t.fallbackMsg };
  }

  render() {
    if (this.state.hasError) {
      const t = APP_COPY[getSavedLanguage()].errorBoundary;
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#e6f1ff] dark:bg-[#0a192f] text-[#0a192f] dark:text-[#e6f1ff]">
          <div className="max-w-md w-full rounded-2xl border border-[#c5d6ec] dark:border-[#233554] bg-white dark:bg-[#172a45] p-6 space-y-3">
            <h2 className="font-display text-lg font-bold">{t.title}</h2>
            <p className="text-xs text-[#324a6d] dark:text-[#a8b2d1] break-words font-mono">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#FF4081] text-white text-xs font-semibold cursor-pointer"
            >
              {t.reloadBtn}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
