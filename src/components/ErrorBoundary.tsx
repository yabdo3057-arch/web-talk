import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { FIREBASE_PROJECT_ID, FIRESTORE_DATABASE_ID } from '../lib/firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        readable = `${parsed.error}${
          parsed.path ? ` (${parsed.operationType ?? 'op'} on ${parsed.path})` : ''
        }`;
      }
    } catch {
      // keep raw message
    }

    const isQuotaError = readable.toLowerCase().includes('quota exceeded');
    return {
      hasError: true,
      message: readable,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error) {
    console.error('TalkStage ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const upgradeUrl = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-[#0B0E14] p-6">
        <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121722] p-6 shadow-xl">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-lg bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                {this.state.isQuotaError
                  ? 'Firestore Daily Quota Reached'
                  : 'Something went wrong'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                TalkStage caught a runtime or permissions error
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-800 rounded-lg p-3 font-mono break-words leading-relaxed">
            {this.state.message}
          </p>

          {this.state.isQuotaError && (
            <p className="mt-3 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              The Firestore free tier daily limit resets tomorrow, or you can upgrade your project in the{' '}
              <a
                href={upgradeUrl}
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 dark:text-blue-400 underline"
              >
                Firebase Console
              </a>
              .
            </p>
          )}

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '', isQuotaError: false });
                window.location.reload();
              }}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reload TalkStage
            </button>
          </div>
        </div>
      </div>
    );
  }
}
