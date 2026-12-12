'use client';

import Link from 'next/link';
import NumberFlow from '@number-flow/react';
import { BellRing, FolderOpen, GraduationCap, Lock, ShieldCheck } from 'lucide-react';
import { clsx } from 'clsx';

interface PortalHeaderProps {
  activeRoute: 'student' | 'admin';
  submittedCount?: number;
  totalStudents?: number;
  acceptingResponses?: boolean;
  resultsPublished?: boolean;
  onShowFolder?: () => void;
  rightSlot?: React.ReactNode;
}

export function PortalHeader({
  activeRoute,
  submittedCount,
  totalStudents = 733,
  acceptingResponses = true,
  resultsPublished = false,
  onShowFolder,
  rightSlot,
}: PortalHeaderProps) {
  const brandHref = activeRoute === 'admin' ? '/admin' : '/';

  return (
    <header className="sticky top-3 z-40 px-3 sm:px-6 pointer-events-none">
      <div className="floating-nav pointer-events-auto mx-auto flex max-w-7xl items-center justify-between gap-3 rounded-[22px] px-4 py-2.5 sm:px-5">
        {onShowFolder ? (
          <button
            type="button"
            onClick={onShowFolder}
            className="pressable flex min-w-0 items-center gap-2.5 text-start cursor-pointer"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ink)] text-[var(--surface)] shadow-sm">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold text-[var(--ink)] leading-tight">
                PTU · Ancillary Portal
              </span>
              <span className="hidden sm:block truncate text-[11px] text-[var(--ink-muted)] leading-tight">
                Puducherry Technological University · Batch 2025–2029
              </span>
            </div>
          </button>
        ) : (
          <Link
            href={brandHref}
            className="pressable flex min-w-0 items-center gap-2.5 text-start"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ink)] text-[var(--surface)] shadow-sm">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="block truncate text-sm font-semibold text-[var(--ink)] leading-tight">
                PTU · Ancillary Portal
              </span>
              <span className="hidden sm:block truncate text-[11px] text-[var(--ink-muted)] leading-tight">
                Puducherry Technological University · Batch 2025–2029
              </span>
            </div>
          </Link>
        )}

        <nav aria-label="Primary" className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          {activeRoute === 'admin' && typeof submittedCount === 'number' && (
            <div className="hidden lg:flex items-center gap-2.5 rounded-full bg-[var(--surface)]/80 px-3.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] surface-hairline tabular-nums">
              <span>
                <strong className="font-semibold text-[var(--ink)]">
                  <NumberFlow value={submittedCount} />
                </strong>{' '}
                / {totalStudents} filled
              </span>
              <span aria-hidden="true" className="text-[var(--ink-muted)]">
                ·
              </span>
              <span
                className={clsx(
                  'inline-flex items-center gap-1 font-semibold',
                  acceptingResponses ? 'text-emerald-700' : 'text-amber-700'
                )}
              >
                {!acceptingResponses && <Lock className="h-3 w-3" aria-hidden="true" />}
                <span>{acceptingResponses ? 'Responses Open' : 'Paused'}</span>
              </span>
            </div>
          )}

          {activeRoute === 'student' && resultsPublished && (
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
              <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Results Published</span>
            </span>
          )}

          {activeRoute === 'student' && (
            <span
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold surface-hairline whitespace-nowrap',
                acceptingResponses ? 'text-emerald-700' : 'text-amber-800'
              )}
            >
              {!acceptingResponses && <Lock className="h-3 w-3" aria-hidden="true" />}
              <span>{acceptingResponses ? 'Responses Open' : 'Paused'}</span>
            </span>
          )}

          {onShowFolder && (
            <button
              type="button"
              onClick={onShowFolder}
              className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] surface-hairline whitespace-nowrap cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Folder</span>
            </button>
          )}

          {activeRoute === 'admin' && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3 py-1.5 text-xs font-semibold text-[var(--surface)] shadow-sm whitespace-nowrap">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Admin Console</span>
            </span>
          )}

          {rightSlot}
        </nav>
      </div>
    </header>
  );
}
