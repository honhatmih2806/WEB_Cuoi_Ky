'use client';

import React, { useEffect } from 'react';
import { ArrowLeft, X } from 'lucide-react';

interface LayerShellProps {
  title: string;
  breadcrumb?: string;
  onClose: () => void;
  children: React.ReactNode;
  fullScreen?: boolean;
}

export const LayerShell: React.FC<LayerShellProps> = ({ title, breadcrumb, onClose, children, fullScreen = true }) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[70] bg-brand-dark/70 backdrop-blur-sm p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <section className={`relative flex h-full flex-col overflow-hidden bg-brand-light shadow-2xl ${fullScreen ? 'rounded-none sm:rounded-2xl' : 'mx-auto max-w-3xl rounded-none sm:rounded-2xl'}`}>
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-brand-slate/15 bg-brand-dark px-5 py-4 text-white sm:px-8">
          <div className="min-w-0">
            {breadcrumb && <p className="mb-1 truncate text-[11px] font-medium text-brand-light/75">{breadcrumb}</p>}
            <h2 className="truncate text-lg font-semibold tracking-tight text-white sm:text-xl">{title}</h2>
          </div>
          <div className="ml-4 flex shrink-0 items-center gap-2">
            <button onClick={onClose} className="hidden items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-brand-light hover:bg-brand-navy sm:flex" aria-label="Quay lại">
              <ArrowLeft className="h-4 w-4 text-brand-accent" /> Quay lại
            </button>
            <button onClick={onClose} className="rounded-lg p-2 text-brand-light hover:bg-brand-navy hover:text-white" aria-label="Đóng layer">
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto bg-white">{children}</div>
      </section>
    </div>
  );
};
