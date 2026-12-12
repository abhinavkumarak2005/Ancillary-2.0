'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { OTPInput, REGEXP_ONLY_DIGITS } from 'input-otp';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Ban,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardList,
  GripVertical,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { clsx } from 'clsx';
import { DeptBadge } from '@/components/DeptBadge';
import { PortalHeader } from '@/components/PortalHeader';
import { SetupDialog } from '@/components/SetupDialog';
import {
  DEPARTMENT_BY_CODE,
  getExcludedDepartments,
  normalizeStudentEmailOrRegNo,
} from '@/lib/departments';
import type {
  DepartmentMeta,
  DeptCode,
  PortalSettings,
  StudentProgressRecord,
} from '@/lib/types';

interface InitialStudentState {
  authenticated: boolean;
  setupRequired: boolean;
  setupError?: string;
  schemaSql?: string;
  settings: PortalSettings;
  student?: StudentProgressRecord;
  eligibleDepartments?: DepartmentMeta[];
}

interface PendingChallenge {
  challengeId: string;
  regNo: string;
  email: string;
  deptCode: DeptCode;
  section: string;
  expiresAt: string;
  requestedAtMs: number;
  cooldownSeconds: number;
}

interface SortablePriorityItemProps {
  code: DeptCode;
  index: number;
  total: number;
  disabled: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}

function SortablePriorityItem({
  code,
  index,
  total,
  disabled,
  onMoveUp,
  onMoveDown,
  onRemove,
}: SortablePriorityItemProps) {
  const meta = DEPARTMENT_BY_CODE.get(code);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: code,
    disabled,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={clsx(
        'flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-3 transition-shadow',
        isDragging
          ? 'bg-[var(--surface)] shadow-lg ring-2 ring-[var(--accent)]/40 scale-[1.01]'
          : index === 0
            ? 'bg-blue-500/8 ring-1 ring-blue-600/25'
            : 'bg-[var(--surface-subtle)] surface-hairline'
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {!disabled && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Drag to reorder ${meta?.name ?? code}, currently priority ${index + 1}`}
            className="drag-handle flex h-8 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <span
          className={clsx(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums',
            index === 0
              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'bg-[var(--ink)] text-[var(--surface)]'
          )}
        >
          {index + 1}
        </span>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <DeptBadge code={code} compact />
            {index === 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/12 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                1st Choice
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-sm font-semibold text-[var(--ink)]">
            {meta?.name ?? code}
          </div>
        </div>
      </div>

      {!disabled && (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onMoveUp}
            disabled={index === 0}
            aria-label={`Move ${meta?.name ?? code} up to priority ${index}`}
            className="pressable flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface)] text-[var(--ink-secondary)] surface-hairline cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={index === total - 1}
            aria-label={`Move ${meta?.name ?? code} down to priority ${index + 2}`}
            className="pressable flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface)] text-[var(--ink-secondary)] surface-hairline cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${meta?.name ?? code} from priority list`}
            className="pressable flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-red-500/10 hover:text-[var(--danger)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export function StudentPortal({ initialState }: { initialState: InitialStudentState }) {
  const [setupState, setSetupState] = useState({
    setupRequired: initialState.setupRequired,
    setupError: initialState.setupError,
    schemaSql: initialState.schemaSql,
  });
  const [settings, setSettings] = useState<PortalSettings>(initialState.settings);
  const [student, setStudent] = useState<StudentProgressRecord | null>(
    initialState.student ?? null
  );
  const [eligibleDepartments, setEligibleDepartments] = useState<DepartmentMeta[]>(
    initialState.eligibleDepartments ?? []
  );

  // View state: single Student Folder -> centered Sign-In / Choice Dashboard
  const [view, setView] = useState<'folder' | 'portal'>(
    initialState.student ? 'portal' : 'folder'
  );

  // Login / OTP state
  const [identifier, setIdentifier] = useState('');
  const [identifierError, setIdentifierError] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [challenge, setChallenge] = useState<PendingChallenge | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Priority ranking state
  const [rankedOrder, setRankedOrder] = useState<DeptCode[]>(
    () => initialState.student?.preferences ?? []
  );
  const [savingChoices, setSavingChoices] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const identifierInputRef = useRef<HTMLInputElement | null>(null);
  const notifiedPublishedRef = useRef(false);

  useEffect(() => {
    if (student && settings.resultsPublished && !notifiedPublishedRef.current) {
      notifiedPublishedRef.current = true;
      toast.success('Ancillary results have been published!', {
        description:
          student.allocationStatus === 'allocated' && student.allocatedDeptCode
            ? `Allotted department: ${student.allocatedDeptCode} (Choice #${student.allocatedPreferenceRank ?? '?'})`
            : 'Check the published result notice at the top of your dashboard.',
      });
    }
  }, [student, settings.resultsPublished]);

  useEffect(() => {
    if (!challenge) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [challenge]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/student/session', { cache: 'no-store' });
      const data = await res.json();
      setSetupState({
        setupRequired: Boolean(data.setupRequired),
        setupError: data.setupError,
        schemaSql: data.schemaSql,
      });
      if (data.settings) setSettings(data.settings);
      if (data.authenticated && data.student) {
        setStudent(data.student);
        setEligibleDepartments(data.eligibleDepartments || []);
        setRankedOrder(data.student.preferences || []);
      } else {
        setStudent(null);
        setEligibleDepartments([]);
      }
    } catch {
      toast.error('Failed to sync session state.');
    }
  }, []);

  const parsedIdentifierPreview = useMemo(() => {
    if (!identifier.trim()) return null;
    const res = normalizeStudentEmailOrRegNo(identifier);
    return 'error' in res ? null : res;
  }, [identifier]);

  const handleIdentifierBlur = () => {
    if (!identifier.trim()) return;
    const res = normalizeStudentEmailOrRegNo(identifier);
    if ('error' in res) {
      setIdentifierError(res.error);
    } else {
      setIdentifierError(null);
    }
  };

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetInput = challenge ? challenge.email : identifier;
    const resCheck = normalizeStudentEmailOrRegNo(targetInput);
    if ('error' in resCheck) {
      setIdentifierError(resCheck.error);
      identifierInputRef.current?.focus();
      return;
    }

    setSendingOtp(true);
    setOtpError(null);
    const toastId = toast.loading(`Sending OTP via Gmail to ${resCheck.email}...`);

    try {
      const res = await fetch('/api/student/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: resCheck.email }),
      });
      const payload = await res.json();

      if (!res.ok) {
        toast.error(payload.error || 'Could not send OTP.', { id: toastId });
        if (!challenge) setIdentifierError(payload.error || 'Could not send OTP.');
        return;
      }

      setChallenge({
        challengeId: payload.challengeId,
        regNo: payload.regNo,
        email: payload.email,
        deptCode: payload.deptCode,
        section: payload.section,
        expiresAt: payload.expiresAt,
        requestedAtMs: Date.now(),
        cooldownSeconds: payload.cooldownSeconds ?? 45,
      });
      setOtpCode('');
      setNowMs(Date.now());
      toast.success(`6-digit OTP sent to ${payload.email}`, {
        id: toastId,
        description: 'Check Spam / Junk folder if it does not arrive in Inbox.',
      });
    } catch {
      toast.error('Network error while sending OTP.', { id: toastId });
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    if (otpCode.trim().length !== 6) {
      setOtpError('Enter all 6 digits from your @ptuniv.edu.in email.');
      return;
    }

    setVerifyingOtp(true);
    setOtpError(null);

    try {
      const res = await fetch('/api/student/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: challenge.challengeId,
          otp: otpCode.trim(),
        }),
      });
      const payload = await res.json();

      if (!res.ok) {
        setOtpError(payload.error || 'Invalid or expired OTP.');
        toast.error(payload.error || 'Invalid or expired OTP.');
        return;
      }

      setStudent(payload.student);
      setEligibleDepartments(payload.eligibleDepartments || []);
      setSettings(payload.settings);
      setRankedOrder(payload.student?.preferences || []);
      setChallenge(null);
      setOtpCode('');
      setView('portal');
      toast.success(`Signed in as ${payload.student.name}`);
    } catch {
      toast.error('Network error while verifying OTP.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/student/logout', { method: 'POST' }).catch(() => undefined);
    setStudent(null);
    setEligibleDepartments([]);
    setRankedOrder([]);
    setChallenge(null);
    notifiedPublishedRef.current = false;
    setView('folder');
    toast.info('Signed out.');
  };

  // Priority editing logic
  const isSubmitted = Boolean(student?.submittedAt);
  const canEdit = settings.acceptingResponses && (!isSubmitted || settings.allowEdits);

  const unrankedDepartments = useMemo(() => {
    const selectedSet = new Set(rankedOrder);
    return eligibleDepartments.filter((d) => !selectedSet.has(d.code));
  }, [eligibleDepartments, rankedOrder]);

  const excludedDepartments = useMemo(
    () => (student ? getExcludedDepartments(student.deptCode) : []),
    [student]
  );

  const hasUnsavedChanges = useMemo(() => {
    const saved = student?.preferences ?? [];
    if (saved.length !== rankedOrder.length) return true;
    return saved.some((code, idx) => code !== rankedOrder[idx]);
  }, [student?.preferences, rankedOrder]);

  const handleAddDepartment = (dept: DepartmentMeta) => {
    if (!canEdit) return;
    if (rankedOrder.includes(dept.code)) return;
    const next = [...rankedOrder, dept.code];
    setRankedOrder(next);
    setLiveAnnouncement(`Added ${dept.name} at priority ${next.length}`);
  };

  const handleRemoveDepartment = (code: DeptCode) => {
    if (!canEdit) return;
    const meta = DEPARTMENT_BY_CODE.get(code);
    setRankedOrder((prev) => prev.filter((c) => c !== code));
    setLiveAnnouncement(`Removed ${meta?.name ?? code} from priority list`);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    if (!canEdit) return;
    const target = index + direction;
    if (target < 0 || target >= rankedOrder.length) return;
    const movedCode = rankedOrder[index];
    const next = arrayMove(rankedOrder, index, target);
    setRankedOrder(next);
    const meta = DEPARTMENT_BY_CODE.get(movedCode);
    setLiveAnnouncement(`Moved ${meta?.name ?? movedCode} to priority ${target + 1}`);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    if (!canEdit) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = rankedOrder.indexOf(active.id as DeptCode);
    const newIndex = rankedOrder.indexOf(over.id as DeptCode);
    if (oldIndex === -1 || newIndex === -1) return;
    const next = arrayMove(rankedOrder, oldIndex, newIndex);
    setRankedOrder(next);
    const meta = DEPARTMENT_BY_CODE.get(active.id as DeptCode);
    setLiveAnnouncement(`Moved ${meta?.name ?? active.id} to priority ${newIndex + 1}`);
  };

  const handleFillRemaining = () => {
    if (!canEdit) return;
    setRankedOrder((prev) => [...prev, ...unrankedDepartments.map((d) => d.code)]);
    setLiveAnnouncement('Added all remaining eligible departments to priority order.');
  };

  const handleResetToSavedOrClear = () => {
    if (!canEdit) return;
    setRankedOrder([]);
    setLiveAnnouncement('Cleared priority list.');
  };

  const handleSaveChoices = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    if (!canEdit) {
      toast.error('Submissions are currently paused by the Admin.');
      return;
    }
    if (rankedOrder.length !== eligibleDepartments.length) {
      toast.error(
        `Please rank all ${eligibleDepartments.length} eligible departments before submitting.`
      );
      return;
    }

    setSavingChoices(true);
    const loadingId = toast.loading(
      isSubmitted ? 'Updating priority choices...' : 'Submitting priority choices...'
    );

    try {
      const res = await fetch('/api/student/choices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferences: rankedOrder }),
      });
      const payload = await res.json();

      if (!res.ok) {
        toast.error(payload.error || 'Could not save choices.', { id: loadingId });
        if (res.status === 403) void refreshSession();
        return;
      }

      setStudent(payload.student);
      setSettings(payload.settings);
      setRankedOrder(payload.student.preferences || rankedOrder);
      toast.success(
        payload.isEdit
          ? 'Priority choices updated successfully!'
          : 'Priority choices submitted successfully!',
        { id: loadingId }
      );
    } catch {
      toast.error('Network error while saving choices.', { id: loadingId });
    } finally {
      setSavingChoices(false);
    }
  };

  const cooldownLeft = challenge
    ? Math.max(
        0,
        challenge.cooldownSeconds - Math.floor((nowMs - challenge.requestedAtMs) / 1000)
      )
    : 0;
  const expiresMs = challenge ? Math.max(0, new Date(challenge.expiresAt).getTime() - nowMs) : 0;
  const expMin = Math.floor(expiresMs / 60000);
  const expSec = Math.floor((expiresMs % 60000) / 1000);

  return (
    <div className="min-h-dvh flex flex-col">
      <PortalHeader
        activeRoute="student"
        acceptingResponses={settings.acceptingResponses}
        resultsPublished={Boolean(student && settings.resultsPublished)}
        onShowFolder={!student && view === 'portal' ? () => setView('folder') : undefined}
        rightSlot={
          student ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] surface-hairline whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          ) : undefined
        }
      />

      <main
        id="main-content"
        className={clsx(
          'mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 sm:px-6',
          !student ? 'pt-4 pb-10' : 'pt-6 pb-12 sm:pt-8'
        )}
      >
        <SetupDialog
          setupRequired={setupState.setupRequired}
          setupError={setupState.setupError}
          schemaSql={setupState.schemaSql}
          onRefresh={refreshSession}
        />

        {/* Polite screen-reader announcer for priority moves */}
        <div aria-live="polite" className="visually-hidden">
          {liveAnnouncement}
        </div>

        {!student && view === 'folder' ? (
          <div className="my-auto mx-auto w-full max-w-xl py-6">
            <button
              type="button"
              onClick={() => setView('portal')}
              className="folder-portal pressable group relative flex w-full flex-col justify-between rounded-[24px] p-7 text-start surface-card cursor-pointer focus-visible:outline-none"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div aria-hidden="true" className="relative h-28 w-36 shrink-0 select-none">
                    <div className="absolute inset-x-0 top-2 h-24 rounded-2xl bg-gradient-to-b from-blue-600 to-blue-700 shadow-sm">
                      <div className="absolute -top-2.5 left-0 h-5 w-14 rounded-t-xl bg-blue-600" />
                    </div>
                    <div className="folder-sheet-back absolute left-3 right-5 top-3.5 h-16 rounded-xl bg-white/90 p-2.5 shadow-sm ring-1 ring-black/5">
                      <div className="h-1.5 w-12 rounded-full bg-blue-200" />
                      <div className="mt-1.5 h-1.5 w-20 rounded-full bg-slate-200" />
                    </div>
                    <div className="folder-sheet-front absolute left-4 right-3 top-5 h-16 rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-black/5">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-blue-500" />
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        <span className="h-2 w-2 rounded-full bg-amber-500" />
                      </div>
                      <div className="mt-2 h-1.5 w-16 rounded-full bg-slate-200" />
                    </div>
                    <div className="folder-flap absolute inset-x-0 bottom-0 top-9 rounded-2xl bg-gradient-to-b from-sky-400 to-blue-500 p-3.5 shadow-md ring-1 ring-inset ring-white/35 flex items-end justify-between">
                      <ClipboardList className="h-6 w-6 text-white/90" strokeWidth={1.75} />
                      <span className="rounded-full bg-white/22 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                        Student
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    {settings.resultsPublished ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700">
                        <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Results Published</span>
                      </span>
                    ) : settings.acceptingResponses ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-700">
                        <span>Open for Choices</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-800">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        <span>Responses Paused</span>
                      </span>
                    )}
                    <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                      B.Tech Batch 2025–2029
                    </span>
                  </div>
                </div>

                <h1 className="section-title mt-6 text-2xl font-semibold text-[var(--ink)]">
                  Student Login &amp; Ancillary Choices
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  Sign in with your PTU Register Number or{' '}
                  <span className="font-mono text-xs">&lt;regNo&gt;@ptuniv.edu.in</span> email via
                  Gmail OTP to rank your eligible ancillary departments in priority order.
                </p>
              </div>

              <div className="mt-7 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
                <span className="text-xs font-medium text-[var(--ink-muted)]">
                  {settings.resultsPublished
                    ? 'Sign in to view your published allotment'
                    : settings.acceptingResponses
                      ? 'Instant OTP verification via @ptuniv.edu.in'
                      : 'Sign in to view your submitted choices'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 text-xs font-semibold text-[var(--surface)]">
                  <span>Open Folder</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </button>
          </div>
        ) : !student ? (
          <div className="my-auto mx-auto w-full max-w-lg py-6">
            <div className="surface-card rounded-[24px] p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <span className="eyebrow text-[var(--ink-muted)]">
                  Student Portal · Batch 2025–2029
                </span>
                {!settings.acceptingResponses && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span>Responses Paused</span>
                  </span>
                )}
              </div>

              <h1 className="section-title mt-2 text-2xl font-semibold text-[var(--ink)]">
                {challenge ? 'Verify Your Email OTP' : 'Student Sign In'}
              </h1>
              <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
                {challenge
                  ? `Enter the 6-digit code sent via Gmail to ${challenge.email}.`
                  : 'Enter your Register Number or PTU email to receive a 6-digit one-time login code.'}
              </p>

              {!challenge ? (
                <form onSubmit={handleRequestOtp} className="mt-6 space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="student-identifier"
                      className="block text-xs font-semibold text-[var(--ink)]"
                    >
                      PTU College Email or Register Number
                    </label>
                    <p id="student-id-hint" className="mt-0.5 mb-2 text-xs text-[var(--ink-muted)]">
                      Format: <code className="font-mono">&lt;regNo&gt;@ptuniv.edu.in</code> (e.g.{' '}
                      <span className="font-mono">2501107001@ptuniv.edu.in</span>)
                    </p>
                    <input
                      ref={identifierInputRef}
                      id="student-identifier"
                      name="identifier"
                      type="text"
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        if (identifierError) setIdentifierError(null);
                      }}
                      onBlur={handleIdentifierBlur}
                      placeholder="2501107001@ptuniv.edu.in"
                      autoComplete="email"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="send"
                      required
                      aria-invalid={identifierError ? 'true' : 'false'}
                      aria-describedby={
                        identifierError ? 'student-id-hint student-id-error' : 'student-id-hint'
                      }
                      className="field-control w-full rounded-xl px-3.5 text-sm font-mono"
                    />

                    {parsedIdentifierPreview && !identifierError && (
                      <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-800">
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          OTP recipient:{' '}
                          <strong className="font-mono">{parsedIdentifierPreview.email}</strong>
                        </span>
                      </div>
                    )}

                    {identifierError && (
                      <p
                        id="student-id-error"
                        className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[var(--danger)]"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{identifierError}</span>
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={sendingOtp || setupState.setupRequired}
                    className="pressable flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-ink)] shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>{sendingOtp ? 'Sending OTP via Gmail...' : 'Send 6-Digit Email OTP'}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="mt-6 space-y-5">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs surface-hairline">
                    <div className="font-mono text-[var(--ink-secondary)] truncate">
                      {challenge.email} · {challenge.section}
                    </div>
                    <div className="flex items-center gap-1 font-mono font-semibold text-[var(--ink)] tabular-nums shrink-0">
                      <Timer className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                      <span>
                        {String(expMin).padStart(2, '0')}:{String(expSec).padStart(2, '0')}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="student-otp-input"
                      className="block text-xs font-semibold text-[var(--ink)]"
                    >
                      6-Digit Verification Code
                    </label>
                    <p id="student-otp-hint" className="mt-0.5 mb-2.5 text-xs text-[var(--ink-muted)]">
                      Check your <strong>Spam / Junk folder</strong> if the email from{' '}
                      <span className="font-mono">icaisda2026@ptuniv.edu.in</span> is not in Inbox.
                    </p>

                    <OTPInput
                      id="student-otp-input"
                      maxLength={6}
                      pattern={REGEXP_ONLY_DIGITS}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      aria-describedby={otpError ? 'student-otp-hint student-otp-error' : 'student-otp-hint'}
                      aria-invalid={otpError ? 'true' : 'false'}
                      value={otpCode}
                      onChange={(val) => {
                        setOtpCode(val);
                        if (otpError) setOtpError(null);
                      }}
                      containerClassName="group flex items-center"
                      render={({ slots }) => (
                        <div className="flex w-full items-center justify-between gap-1.5">
                          {slots.map((slot, idx) => (
                            <div
                              key={idx}
                              className={clsx(
                                'relative flex h-12 flex-1 items-center justify-center rounded-xl border text-lg font-semibold font-mono tabular-nums transition-colors',
                                slot.isActive
                                  ? 'border-[var(--accent)] bg-[var(--surface)] ring-2 ring-[var(--accent)]/20'
                                  : otpError
                                    ? 'border-[var(--danger)] bg-[var(--surface)]'
                                    : 'border-[var(--border-input)] bg-[var(--surface-subtle)]'
                              )}
                            >
                              {slot.char ?? <span className="text-[var(--ink-muted)]/35">·</span>}
                              {slot.hasFakeCaret && (
                                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                  <div className="h-5 w-0.5 animate-pulse bg-[var(--accent)]" />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    />

                    {otpError && (
                      <p
                        id="student-otp-error"
                        className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[var(--danger)]"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{otpError}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setChallenge(null);
                        setOtpCode('');
                        setOtpError(null);
                      }}
                      className="pressable inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Change ID</span>
                    </button>

                    <button
                      type="button"
                      disabled={sendingOtp || cooldownLeft > 0}
                      onClick={() => void handleRequestOtp()}
                      className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] surface-hairline cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={clsx('h-3.5 w-3.5', sendingOtp && 'animate-spin')}
                        aria-hidden="true"
                      />
                      <span>{cooldownLeft > 0 ? `Resend (${cooldownLeft}s)` : 'Resend OTP'}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={verifyingOtp || otpCode.length !== 6}
                    className="pressable flex w-full items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-5 py-3 text-sm font-semibold text-[var(--surface)] shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{verifyingOtp ? 'Verifying OTP...' : 'Verify & Open Choice Dashboard'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          /* Authenticated Student Priority Dashboard */
          <div className="space-y-6">
            {/* Published Result Notification Card */}
            {settings.resultsPublished && (
              <section
                role="status"
                aria-labelledby="published-result-heading"
                className={clsx(
                  'surface-card rounded-[22px] p-5 sm:p-6',
                  student.allocationStatus === 'allocated'
                    ? 'ring-2 ring-emerald-600/35 bg-emerald-500/8'
                    : 'ring-2 ring-amber-600/30 bg-amber-500/8'
                )}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <span
                      className={clsx(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-sm',
                        student.allocationStatus === 'allocated'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-600 text-white'
                      )}
                    >
                      {student.allocationStatus === 'allocated' ? (
                        <Award className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <BellRing className="h-5 w-5" aria-hidden="true" />
                      )}
                    </span>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800 surface-hairline">
                          <BellRing className="h-3 w-3" aria-hidden="true" />
                          <span>Ancillary Results Published</span>
                        </span>
                        {settings.resultsPublishedAt && (
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            {new Date(settings.resultsPublishedAt).toLocaleString('en-IN', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </span>
                        )}
                      </div>

                      {student.allocationStatus === 'allocated' && student.allocatedDeptCode ? (
                        <>
                          <h2
                            id="published-result-heading"
                            className="section-title mt-2 text-xl font-semibold text-[var(--ink)]"
                          >
                            Allotted Ancillary:{' '}
                            {DEPARTMENT_BY_CODE.get(student.allocatedDeptCode)?.name ??
                              student.allocatedDeptCode}{' '}
                            ({student.allocatedDeptCode})
                          </h2>
                          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                            Awarded your{' '}
                            <strong>Choice #{student.allocatedPreferenceRank ?? '?'}</strong> based
                            on merit priority (CGPA{' '}
                            <span className="font-mono font-semibold">
                              {student.cgpaDisplay ?? '—'}
                            </span>
                            ).
                          </p>
                        </>
                      ) : (
                        <>
                          <h2
                            id="published-result-heading"
                            className="section-title mt-2 text-lg font-semibold text-[var(--ink)]"
                          >
                            {student.allocationStatus === 'unallocated_full'
                              ? 'All Ranked Choices Reached Seat Capacity'
                              : student.allocationStatus === 'unallocated_no_choices'
                                ? 'No Ancillary Choices Were Submitted'
                                : 'Allotment Pending CGPA Verification'}
                          </h2>
                          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                            Please contact your department academic coordinator for next steps.
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  {student.allocationStatus === 'allocated' && student.allocatedDeptCode && (
                    <div className="shrink-0">
                      <DeptBadge code={student.allocatedDeptCode} showFull />
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Student Header Profile Card */}
            <section className="surface-card rounded-[22px] p-5 sm:p-6">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <DeptBadge code={student.deptCode} showFull />
                    <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                      Section {student.section}
                    </span>
                    {isSubmitted ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Choices Submitted</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                        <span>Action Required</span>
                      </span>
                    )}
                  </div>

                  <h1 className="section-title mt-2.5 text-2xl font-semibold text-[var(--ink)]">
                    {student.name}
                  </h1>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)] font-mono">
                    {student.regNo} · {student.email}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2 text-xs text-[var(--ink-secondary)] surface-hairline">
                    <div className="text-[11px] text-[var(--ink-muted)]">Academic CGPA</div>
                    <div
                      className={clsx(
                        'font-mono font-semibold tabular-nums',
                        student.cgpaDisplay ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                      )}
                    >
                      {student.cgpaDisplay ?? 'Pending Upload'}
                    </div>
                  </div>

                  {student.submittedAt && (
                    <div className="rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2 text-xs text-[var(--ink-secondary)] surface-hairline">
                      <div className="text-[11px] text-[var(--ink-muted)]">Last Saved</div>
                      <div className="font-semibold text-[var(--ink)]">
                        {new Date(student.choicesUpdatedAt || student.submittedAt).toLocaleString(
                          'en-IN',
                          { dateStyle: 'medium', timeStyle: 'short' }
                        )}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void refreshSession()}
                    className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] surface-hairline cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              {/* Pause Warning Banner */}
              {!canEdit && (
                <div
                  role="status"
                  className="mt-4 flex items-start gap-2.5 rounded-xl bg-amber-500/12 p-3.5 text-xs text-amber-950 ring-1 ring-inset ring-amber-600/25"
                >
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <strong>
                      {!settings.acceptingResponses
                        ? 'Accepting responses is currently paused by the Admin.'
                        : 'Editing submitted choices has been paused by the Admin.'}
                    </strong>{' '}
                    {isSubmitted
                      ? 'Your previously submitted priority order below is locked and recorded.'
                      : 'New submissions are temporarily closed.'}
                  </div>
                </div>
              )}

              {/* Eligibility Rules Strip */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--surface-subtle)] px-4 py-3 text-xs text-[var(--ink-secondary)] surface-hairline">
                <div className="flex flex-wrap items-center gap-2">
                  <Ban className="h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>
                    Excluded for <strong>{student.deptCode}</strong>:
                  </span>
                  {excludedDepartments.map((ex) => (
                    <span
                      key={ex.code}
                      className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                    >
                      {ex.code} ({ex.code === student.deptCode ? 'Own Dept' : 'CSE/IT Rule'})
                    </span>
                  ))}
                </div>
                <span className="font-medium text-[var(--ink)] tabular-nums">
                  Rank all {eligibleDepartments.length} eligible departments in order
                </span>
              </div>
            </section>

            {/* Priority Builder Grid */}
            <form onSubmit={handleSaveChoices} className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
              {/* Left: Eligible Pool to Click & Add */}
              <section
                aria-labelledby="eligible-pool-heading"
                className="surface-card rounded-[22px] p-5 lg:col-span-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 id="eligible-pool-heading" className="text-base font-semibold text-[var(--ink)]">
                      Eligible Departments ({unrankedDepartments.length} left)
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Tap a department to add it as your next priority choice.
                    </p>
                  </div>
                  {canEdit && unrankedDepartments.length > 0 && (
                    <button
                      type="button"
                      onClick={handleFillRemaining}
                      className="pressable inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] cursor-pointer shrink-0"
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>Add Remaining</span>
                    </button>
                  )}
                </div>

                <div className="mt-4 space-y-2">
                  {unrankedDepartments.length === 0 ? (
                    <div className="rounded-2xl bg-emerald-500/8 p-5 text-center text-xs font-medium text-emerald-800 ring-1 ring-emerald-600/20">
                      <CheckCircle2 className="mx-auto mb-1.5 h-5 w-5 text-emerald-600" aria-hidden="true" />
                      All {eligibleDepartments.length} eligible departments are ranked in your
                      priority list! Drag or use arrow buttons to fine-tune the order.
                    </div>
                  ) : (
                    unrankedDepartments.map((dept) => (
                      <button
                        key={dept.code}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => handleAddDepartment(dept)}
                        className="pressable interactive-row flex w-full items-center justify-between gap-3 rounded-xl bg-[var(--surface-subtle)] px-3.5 py-3 text-start cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <DeptBadge code={dept.code} compact />
                            <span className="truncate text-sm font-semibold text-[var(--ink)]">
                              {dept.name}
                            </span>
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)] surface-hairline">
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>#{rankedOrder.length + 1}</span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </section>

              {/* Right: Drag & Drop + Button Reorderable Priority List */}
              <section
                aria-labelledby="priority-order-heading"
                className="surface-card rounded-[22px] p-5 lg:col-span-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 id="priority-order-heading" className="text-base font-semibold text-[var(--ink)]">
                      Your Priority Order ({rankedOrder.length} / {eligibleDepartments.length})
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      #1 is your highest priority. Allocation is processed from highest CGPA downward.
                    </p>
                  </div>

                  {canEdit && rankedOrder.length > 0 && (
                    <button
                      type="button"
                      onClick={handleResetToSavedOrClear}
                      className="pressable inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                <div className="mt-4 space-y-2.5">
                  {rankedOrder.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[var(--border-input)] p-8 text-center text-sm text-[var(--ink-muted)]">
                      Click departments on the left to build your priority order from Priority #1 to
                      Priority #{eligibleDepartments.length}.
                    </div>
                  ) : (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleDragEnd}
                    >
                      <SortableContext items={rankedOrder} strategy={verticalListSortingStrategy}>
                        <div className="space-y-2.5">
                          {rankedOrder.map((code, idx) => (
                            <SortablePriorityItem
                              key={code}
                              code={code}
                              index={idx}
                              total={rankedOrder.length}
                              disabled={!canEdit}
                              onMoveUp={() => handleMove(idx, -1)}
                              onMoveDown={() => handleMove(idx, 1)}
                              onRemove={() => handleRemoveDepartment(code)}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  )}
                </div>

                <div className="mt-6 flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-xs text-[var(--ink-secondary)]">
                    {rankedOrder.length === eligibleDepartments.length ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--success)]">
                        <Check className="h-4 w-4" aria-hidden="true" />
                        <span>
                          All {eligibleDepartments.length} priorities ranked · Top choice:{' '}
                          <strong>{rankedOrder[0]}</strong>
                        </span>
                      </span>
                    ) : (
                      <span>
                        Rank {eligibleDepartments.length - rankedOrder.length} more{' '}
                        {eligibleDepartments.length - rankedOrder.length === 1
                          ? 'department'
                          : 'departments'}{' '}
                        to submit
                      </span>
                    )}
                  </div>

                  {canEdit && (
                    <button
                      type="submit"
                      disabled={
                        savingChoices ||
                        rankedOrder.length !== eligibleDepartments.length ||
                        (isSubmitted && !hasUnsavedChanges)
                      }
                      className="pressable inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[var(--accent-ink)] shadow-sm cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {savingChoices
                          ? 'Saving...'
                          : isSubmitted
                            ? hasUnsavedChanges
                              ? 'Update Priority Choices'
                              : 'Choices Saved'
                            : 'Submit Priority Choices'}
                      </span>
                    </button>
                  )}
                </div>
              </section>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
