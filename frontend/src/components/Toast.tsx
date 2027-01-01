'use client';

import { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { useT } from '@/lib/i18n-context';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface Toast {
  id: string;
  type: ToastType;
  message: string;
  duration?: number;
}

interface ToastContextType {
  toast: (type: ToastType, message: string, duration?: number) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  warning: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextType | null>(null);

const toastConfig: Record<ToastType, { icon: string; bg: string; iconColor: string }> = {
  success: { icon: 'check_circle', bg: 'bg-success-container text-on-success-container', iconColor: 'text-success' },
  error: { icon: 'error', bg: 'bg-error-container text-on-error-container', iconColor: 'text-error' },
  warning: { icon: 'warning', bg: 'bg-warning-container text-on-warning-container', iconColor: 'text-warning' },
  info: { icon: 'info', bg: 'bg-primary-fixed text-primary', iconColor: 'text-primary' },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const { t: tr } = useT();

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const addToast = useCallback((type: ToastType, message: string, duration = 4000) => {
    const id = crypto.randomUUID();
    setToasts(prev => [...prev, { id, type, message, duration }]);
    if (duration > 0) {
      setTimeout(() => removeToast(id), duration);
    }
  }, [removeToast]);

  // Stable identity: consumers put `toast` in effect/callback dependency lists, so a new object on
  // every render would re-run their effects (e.g. reload data and discard unsaved edits).
  const ctx = useMemo<ToastContextType>(() => ({
    toast: addToast,
    success: (msg) => addToast('success', msg),
    error: (msg) => addToast('error', msg),
    warning: (msg) => addToast('warning', msg),
    info: (msg) => addToast('info', msg),
  }), [addToast]);

  return (
    <ToastContext.Provider value={ctx}>
      {children}

      {/* Toast container */}
      {/* y8: on a phone the toasts sit at the top, so they never cover a form's "Devam et" at the bottom */}
      <div className="pointer-events-none fixed inset-x-4 top-4 z-[100] space-y-2 sm:inset-x-auto sm:top-auto sm:bottom-4 sm:right-4 sm:max-w-sm [&>*]:pointer-events-auto">
        {toasts.map(t => {
          const cfg = toastConfig[t.type];
          return (
            <div key={t.id}
              className={`flex items-start gap-3 px-4 py-3 rounded-xl shadow-lg animate-in slide-in-from-right-5 fade-in duration-200 ${cfg.bg}`}>
              <span aria-hidden="true" className={`material-symbols-outlined text-[18px] mt-0.5 shrink-0 ${cfg.iconColor}`}>{cfg.icon}</span>
              <p className="text-sm flex-1">{t.message}</p>
              <button onClick={() => removeToast(t.id)} aria-label={tr('Bildirimi kapat')} className="shrink-0 opacity-60 hover:opacity-100">
                <span aria-hidden="true" className="material-symbols-outlined text-[14px]">close</span>
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
