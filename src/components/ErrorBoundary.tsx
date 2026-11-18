import React from 'react';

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
    return { hasError: true, message: error.message || 'Terjadi kesalahan tak terduga.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#F9F8F6] dark:bg-[#1A1715] text-[#1F1D1A] dark:text-[#F4F1EC]">
          <div className="max-w-md w-full rounded-2xl border border-[#E6E2DA] dark:border-[#342F2A] bg-white dark:bg-[#24201D] p-6 space-y-3">
            <h2 className="font-display text-lg font-bold">Ups, terjadi kendala sinkronisasi</h2>
            <p className="text-xs text-[#6B655D] dark:text-[#A39B91] break-words font-mono">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#FF4081] text-white text-xs font-semibold cursor-pointer"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
