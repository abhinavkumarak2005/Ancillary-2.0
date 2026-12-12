import { clsx } from 'clsx';
import { DEPARTMENT_BY_CODE } from '@/lib/departments';
import type { DeptCode } from '@/lib/types';

const DEPT_COLORS: Record<DeptCode, string> = {
  CE: 'bg-amber-500/12 text-amber-800 ring-amber-600/20',
  ME: 'bg-orange-500/12 text-orange-800 ring-orange-600/20',
  ECE: 'bg-cyan-500/12 text-cyan-800 ring-cyan-600/20',
  CSE: 'bg-blue-500/12 text-blue-800 ring-blue-600/20',
  EEE: 'bg-yellow-500/14 text-yellow-900 ring-yellow-600/25',
  EIE: 'bg-teal-500/12 text-teal-800 ring-teal-600/20',
  CHE: 'bg-emerald-500/12 text-emerald-800 ring-emerald-600/20',
  IT: 'bg-indigo-500/12 text-indigo-800 ring-indigo-600/20',
  MTE: 'bg-purple-500/12 text-purple-800 ring-purple-600/20',
};

export function DeptBadge({
  code,
  showFull = false,
  compact = false,
}: {
  code: DeptCode;
  showFull?: boolean;
  compact?: boolean;
}) {
  const meta = DEPARTMENT_BY_CODE.get(code);
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full font-semibold ring-1 ring-inset whitespace-nowrap',
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
        DEPT_COLORS[code] || 'bg-slate-500/10 text-slate-800 ring-slate-500/20'
      )}
    >
      <span>{code}</span>
      {showFull && meta && (
        <span className="font-medium opacity-85">· {meta.shortLabel}</span>
      )}
    </span>
  );
}
