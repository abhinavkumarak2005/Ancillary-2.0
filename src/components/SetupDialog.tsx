'use client';

import { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { AlertTriangle, Check, Copy, Database, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';

interface SetupDialogProps {
  setupRequired: boolean;
  setupError?: string;
  schemaSql?: string;
  onRefresh: () => Promise<void>;
}

export function SetupDialog({
  setupRequired,
  setupError,
  schemaSql,
  onRefresh,
}: SetupDialogProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [checking, setChecking] = useState(false);

  if (!setupRequired) return null;

  const handleCopy = async () => {
    if (!schemaSql) return;
    await navigator.clipboard.writeText(schemaSql);
    setCopied(true);
    toast.success('Copied supabase/schema.sql to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRecheck = async () => {
    setChecking(true);
    try {
      await onRefresh();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      role="status"
      className="mb-6 rounded-2xl bg-amber-500/10 p-4 ring-1 ring-inset ring-amber-600/25"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-semibold text-amber-950">
              One-Time Supabase Table Setup Required
            </p>
            <p className="mt-0.5 text-xs text-amber-900/80">
              {setupError ||
                'Run supabase/schema.sql once in your Supabase SQL Editor, then click Check & Auto-Seed 733 Students.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-sm ring-1 ring-black/10 cursor-pointer">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View SQL Script</span>
            </Dialog.Trigger>

            <Dialog.Portal>
              <Dialog.Backdrop className="ui-backdrop fixed inset-0 z-50" />
              <Dialog.Popup className="ui-modal fixed left-1/2 top-1/2 z-50 w-[min(92vw,740px)] -translate-x-1/2 -translate-y-1/2 rounded-[22px] p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <Dialog.Title render={<h1 />} className="text-lg font-semibold text-[var(--ink)]">
                      Run SQL Migration in Supabase
                    </Dialog.Title>
                    <Dialog.Description className="mt-1 text-sm text-[var(--ink-secondary)]">
                      Open your Supabase project SQL Editor, paste this script once, and click Run.
                      The portal will automatically seed all 9 departments and 733 Batch 2025–2029 students.
                    </Dialog.Description>
                  </div>
                  <Dialog.Close
                    aria-label="Close SQL modal"
                    className="pressable rounded-full p-2 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Dialog.Close>
                </div>

                <div className="mt-4 max-h-[50dvh] overflow-auto rounded-xl bg-slate-950 p-4 text-xs text-slate-100 font-mono leading-relaxed">
                  <pre className="whitespace-pre-wrap">{schemaSql || 'See supabase/schema.sql'}</pre>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy SQL'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRecheck}
                    disabled={checking}
                    className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-ink)] cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{checking ? 'Checking...' : 'Verify & Auto-Seed 733 Students'}</span>
                  </button>
                </div>
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>

          <button
            type="button"
            onClick={handleRecheck}
            disabled={checking}
            className="pressable inline-flex items-center gap-1.5 rounded-full bg-amber-950 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{checking ? 'Checking...' : 'Check & Seed'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
