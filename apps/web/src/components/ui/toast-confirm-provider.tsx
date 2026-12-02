'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

type ToastVariant = 'success' | 'error' | 'info' | 'warning';

interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ConfirmState extends ConfirmOptions {
  resolve: (accepted: boolean) => void;
}

interface UIFeedbackContextValue {
  notify: (message: string, variant?: ToastVariant) => void;
  confirmAction: (options: ConfirmOptions | string) => Promise<boolean>;
}

const UIFeedbackContext = createContext<UIFeedbackContextValue | null>(null);

type Listener = {
  notify: (message: string, variant?: ToastVariant) => void;
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
};

let globalFeedbackListener: Listener | null = null;

/**
 * Imperative branded toast replacement for browser alert().
 */
export function showAppToast(message: string, variant: ToastVariant = 'info') {
  if (globalFeedbackListener) {
    globalFeedbackListener.notify(message, variant);
  } else if (typeof window !== 'undefined') {
    window.alert(message);
  }
}

/**
 * Imperative branded confirm replacement for browser confirm().
 */
export function askAppConfirm(options: ConfirmOptions | string): Promise<boolean> {
  if (globalFeedbackListener) {
    return globalFeedbackListener.confirm(options);
  }
  if (typeof window !== 'undefined') {
    const msg = typeof options === 'string' ? options : options.message;
    return Promise.resolve(window.confirm(msg));
  }
  return Promise.resolve(false);
}

export function useUIFeedback() {
  const ctx = useContext(UIFeedbackContext);
  if (!ctx) {
    return {
      notify: showAppToast,
      confirmAction: askAppConfirm,
    };
  }
  return ctx;
}

export function UIFeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const notify = useCallback((message: string, variant: ToastVariant = 'info') => {
    const inferred: ToastVariant =
      variant !== 'info'
        ? variant
        : /error|fail|cannot|invalid|required/i.test(message)
        ? 'error'
        : /success|saved|created|updated|deleted|queued/i.test(message)
        ? 'success'
        : 'info';

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, variant: inferred }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const confirmAction = useCallback((options: ConfirmOptions | string): Promise<boolean> => {
    const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
    return new Promise((resolve) => {
      setConfirmState({
        title: opts.title || 'Please Confirm',
        message: opts.message,
        confirmLabel: opts.confirmLabel || 'Confirm',
        cancelLabel: opts.cancelLabel || 'Cancel',
        danger:
          opts.danger !== undefined
            ? opts.danger
            : /delete|remove|cancel|revoke/i.test(opts.message),
        resolve,
      });
    });
  }, []);

  useEffect(() => {
    globalFeedbackListener = { notify, confirm: confirmAction };
    return () => {
      globalFeedbackListener = null;
    };
  }, [notify, confirmAction]);

  useEffect(() => {
    if (!confirmState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        confirmState.resolve(false);
        setConfirmState(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmState]);

  const closeConfirm = (accepted: boolean) => {
    if (!confirmState) return;
    confirmState.resolve(accepted);
    setConfirmState(null);
  };

  return (
    <UIFeedbackContext.Provider value={{ notify, confirmAction }}>
      {children}

      {/* Branded Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-auto pointer-events-none"
        >
          {toasts.map((t) => {
            const Icon =
              t.variant === 'success'
                ? CheckCircle2
                : t.variant === 'error'
                ? XCircle
                : t.variant === 'warning'
                ? AlertTriangle
                : Info;
            const style =
              t.variant === 'success'
                ? 'bg-[#14532D] text-white border-emerald-700'
                : t.variant === 'error'
                ? 'bg-rose-700 text-white border-rose-800'
                : t.variant === 'warning'
                ? 'bg-amber-600 text-white border-amber-700'
                : 'bg-slate-900 text-white border-slate-700';

            return (
              <div
                key={t.id}
                className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-xs font-semibold ${style}`}
              >
                <Icon className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1 leading-relaxed">{t.message}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                  className="opacity-75 hover:opacity-100 p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Branded Confirmation Dialog */}
      {confirmState && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div
            className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-[#CFE0D5] space-y-4 max-h-[90vh] overflow-y-auto"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  confirmState.danger
                    ? 'bg-rose-50 text-rose-600'
                    : 'bg-[#F0F7F2] text-[#14532D]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">{confirmState.title}</h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                  {confirmState.message}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => closeConfirm(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 transition"
              >
                {confirmState.cancelLabel}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => closeConfirm(true)}
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold shadow-sm transition ${
                  confirmState.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#14532D] hover:bg-[#0F3F22]'
                }`}
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </UIFeedbackContext.Provider>
  );
}
