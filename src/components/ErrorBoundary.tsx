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
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--ink)]">
          <div className="max-w-md w-full rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4 shadow-[0_2px_10px_rgba(31,42,36,0.04)]">
            <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">{t.title}</h2>
            <p className="text-[13px] text-[var(--muted)] break-words leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 py-2.5 rounded-[14px] bg-[var(--green)] hover:bg-[var(--green-dark)] text-white text-[14px] font-semibold transition-colors cursor-pointer"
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
