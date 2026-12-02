import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let readable = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed.error) {
          readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'op'} on ${parsed.path})` : ''}`;
        }
      } catch {
        // Not JSON
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#141518] p-6">
          <div className="max-w-md w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1C1E22] p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/15 flex items-center justify-center text-[#B48612] dark:text-[#E2BE53]">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="font-brand text-xl font-bold gold-brand-text">Alnas Stand</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-300 break-words">{readable}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#C59D28] text-[#141518] font-semibold text-sm transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Return to Platform
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
