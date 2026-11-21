import React from 'react';
import { APP_COPY, getSavedLanguage } from '../lib/i18n';

interface State {
  hasError: boolean;
  errorRef: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorRef: '' };
  }

  static getDerivedStateFromError(): State {
    const ref = `ERR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    return { hasError: true, errorRef: ref };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Log sanitized diagnostic reference without exposing raw stacks in UI
    console.error(`[ErrorBoundary ${this.state.errorRef}]`, error?.name || 'Error', info?.componentStack?.slice(0, 200));
  }

  render() {
    if (this.state.hasError) {
      const lang = getSavedLanguage();
      const t = APP_COPY[lang].errorBoundary;
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--ink)]">
          <div className="max-w-md w-full rounded-[20px] border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4 shadow-[0_2px_10px_rgba(31,42,36,0.04)]">
            <h2 className="font-display text-[18px] font-semibold text-[var(--ink)]">{t.title}</h2>
            <p className="text-[13px] text-[var(--muted)] leading-relaxed">
              {t.fallbackMsg}
            </p>
            {this.state.errorRef && (
              <p className="text-[12px] font-mono text-[var(--muted)]">
                {lang === 'en' ? 'Reference ID:' : 'ID Referensi:'} {this.state.errorRef}
              </p>
            )}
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
