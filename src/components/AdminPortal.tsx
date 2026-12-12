'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Tabs } from '@base-ui/react/tabs';
import NumberFlow from '@number-flow/react';
import { OTPInput, REGEXP_ONLY_DIGITS } from 'input-otp';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  LogOut,
  Megaphone,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  Upload,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { clsx } from 'clsx';
import { DeptBadge } from '@/components/DeptBadge';
import { PortalHeader } from '@/components/PortalHeader';
import { SetupDialog } from '@/components/SetupDialog';
import { DEPARTMENTS } from '@/lib/departments';
import {
  downloadAllocationPdfReport,
  downloadPendingStudentsPdf,
} from '@/lib/pdf-reports';
import type {
  AdminDashboardResponse,
  DeptCode,
  PortalSettings,
} from '@/lib/types';

interface InitialAdminState {
  authenticated: boolean;
  setupRequired: boolean;
  setupError?: string;
  schemaSql?: string;
  dashboard?: AdminDashboardResponse;
}

interface AdminChallenge {
  challengeId: string;
  email: string;
  expiresAt: string;
  requestedAtMs: number;
  cooldownSeconds: number;
}

interface CgpaPreviewResponse {
  filename: string;
  scannedRows: number;
  matchedCount: number;
  blankCount: number;
  unknownRegNos: string[];
  unknownCount: number;
  invalidRows: { rowLabel: string; regNo: string; value: string; reason: string }[];
  invalidCount: number;
  sample: {
    regNo: string;
    name: string;
    deptCode: string;
    section: string;
    previousCgpa: string | null;
    newCgpa: string | null;
  }[];
}

type MonitorStatusFilter =
  | 'all'
  | 'submitted'
  | 'not_submitted'
  | 'logged_in_pending'
  | 'otp_only'
  | 'no_activity';

const PAGE_SIZE = 50;

export function AdminPortal({ initialState }: { initialState: InitialAdminState }) {
  const [authenticated, setAuthenticated] = useState(initialState.authenticated);
  const [setupState, setSetupState] = useState({
    setupRequired: initialState.setupRequired,
    setupError: initialState.setupError,
    schemaSql: initialState.schemaSql,
  });
  const [dashboard, setDashboard] = useState<AdminDashboardResponse | null>(
    initialState.dashboard ?? null
  );

  // Admin OTP Login state (strictly zero hardcoded admin emails in client!)
  const [authView, setAuthView] = useState<'folder' | 'otp'>('folder');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminEmailError, setAdminEmailError] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [challenge, setChallenge] = useState<AdminChallenge | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Dashboard tabs & state
  const [activeTab, setActiveTab] = useState<'monitor' | 'cgpa' | 'allocation'>('monitor');
  const [syncing, setSyncing] = useState(false);
  const [updatingSettings, setUpdatingSettings] = useState(false);
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [publishingResults, setPublishingResults] = useState(false);

  // Monitor filters
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<MonitorStatusFilter>('all');
  const [page, setPage] = useState(1);

  // Seat limits form state
  const [seatInputs, setSeatInputs] = useState<Record<DeptCode, string>>(() => {
    const map = {} as Record<DeptCode, string>;
    for (const d of DEPARTMENTS) {
      const existing = initialState.dashboard?.departments.find((x) => x.code === d.code);
      map[d.code] =
        existing?.seatLimit !== null && existing?.seatLimit !== undefined
          ? String(existing.seatLimit)
          : '';
    }
    return map;
  });
  const [savingSeats, setSavingSeats] = useState(false);

  // CGPA upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [cgpaPreview, setCgpaPreview] = useState<CgpaPreviewResponse | null>(null);
  const [clearBlanksOnUpload, setClearBlanksOnUpload] = useState(false);
  const [previewingCgpa, setPreviewingCgpa] = useState(false);
  const [committingCgpa, setCommittingCgpa] = useState(false);
  const [cgpaSearch, setCgpaSearch] = useState('');

  // Allocation & export state
  const [runningAllocation, setRunningAllocation] = useState(false);
  const [allocDeptFilter, setAllocDeptFilter] = useState<string>('all');
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (!challenge) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [challenge]);

  const syncSeatInputsFromDashboard = useCallback((nextDash: AdminDashboardResponse) => {
    const map = {} as Record<DeptCode, string>;
    for (const d of DEPARTMENTS) {
      const existing = nextDash.departments.find((x) => x.code === d.code);
      map[d.code] =
        existing?.seatLimit !== null && existing?.seatLimit !== undefined
          ? String(existing.seatLimit)
          : '';
    }
    setSeatInputs(map);
  }, []);

  const refreshDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setSyncing(true);
      try {
        const res = await fetch('/api/admin/session', { cache: 'no-store' });
        const payload = await res.json();
        setSetupState({
          setupRequired: Boolean(payload.setupRequired),
          setupError: payload.setupError,
          schemaSql: payload.schemaSql,
        });
        if (!payload.authenticated) {
          setAuthenticated(false);
          setDashboard(null);
          return;
        }
        setAuthenticated(true);
        setDashboard(payload as AdminDashboardResponse);
        syncSeatInputsFromDashboard(payload as AdminDashboardResponse);
      } catch {
        if (!silent) toast.error('Could not sync Admin dashboard.');
      } finally {
        if (!silent) setSyncing(false);
      }
    },
    [syncSeatInputsFromDashboard]
  );

  // Admin OTP handlers
  const handleSendAdminOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetEmail = (challenge ? challenge.email : adminEmail).trim().toLowerCase();
    if (!targetEmail) {
      setAdminEmailError('Enter the authorized administrator email address.');
      return;
    }

    setSendingOtp(true);
    setAdminEmailError(null);
    setOtpError(null);
    const toastId = toast.loading('Sending Admin verification OTP...');

    try {
      const res = await fetch('/api/admin/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail }),
      });
      const payload = await res.json();
      if (!res.ok) {
        const msg = payload.error || 'Could not send Admin OTP.';
        toast.error(msg, { id: toastId });
        if (!challenge) setAdminEmailError(msg);
        return;
      }
      setChallenge({
        challengeId: payload.challengeId,
        email: payload.email || targetEmail,
        expiresAt: payload.expiresAt,
        requestedAtMs: Date.now(),
        cooldownSeconds: payload.cooldownSeconds ?? 30,
      });
      setOtpCode('');
      setNowMs(Date.now());
      toast.success(`6-digit Admin OTP sent to ${payload.email || targetEmail}.`, {
        id: toastId,
        description: 'Check Spam / Junk folder if it does not appear in Inbox.',
      });
    } catch {
      toast.error('Network error while requesting Admin OTP.', { id: toastId });
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyAdminOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    if (otpCode.length !== 6) {
      setOtpError('Enter all 6 digits of the verification code.');
      return;
    }

    setVerifyingOtp(true);
    setOtpError(null);

    try {
      const res = await fetch('/api/admin/otp/verify', {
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

      setAuthenticated(true);
      setDashboard(payload as AdminDashboardResponse);
      syncSeatInputsFromDashboard(payload as AdminDashboardResponse);
      setChallenge(null);
      setOtpCode('');
      toast.success('Admin console unlocked.');
    } catch {
      toast.error('Network error while verifying Admin OTP.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => undefined);
    setAuthenticated(false);
    setDashboard(null);
    setChallenge(null);
    setAuthView('folder');
    toast.info('Signed out of Admin Console.');
  };

  // Publish / Unpublish Results
  const handleTogglePublish = async (publish: boolean) => {
    if (!dashboard) return;
    setPublishingResults(true);
    try {
      const res = await fetch('/api/admin/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publish }),
      });
      const payload = await res.json();
      if (!res.ok) {
        toast.error(payload.error || 'Could not update publish status.');
        return;
      }
      setDashboard((prev) => (prev ? { ...prev, settings: payload.settings } : prev));
      setPublishDialogOpen(false);
      toast.success(
        publish
          ? 'Results published! Students will now see their allotment in their dashboard.'
          : 'Results unpublished. Student dashboards will no longer display allotments.'
      );
    } catch {
      toast.error('Network error while publishing results.');
    } finally {
      setPublishingResults(false);
    }
  };

  // Portal settings toggle
  const handleToggleSetting = async (patch: Partial<Pick<PortalSettings, 'acceptingResponses' | 'allowEdits'>>) => {
    if (!dashboard) return;
    setUpdatingSettings(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const payload = await res.json();
      if (!res.ok) {
        toast.error(payload.error || 'Failed to update portal settings.');
        return;
      }
      setDashboard((prev) => (prev ? { ...prev, settings: payload.settings } : prev));
      toast.success('Portal response controls updated.');
    } catch {
      toast.error('Network error while updating settings.');
    } finally {
      setUpdatingSettings(false);
    }
  };

  // Seat limits save
  const totalEnteredSeats = useMemo(() => {
    return DEPARTMENTS.reduce((acc, d) => {
      const v = Number(seatInputs[d.code]);
      return acc + (Number.isFinite(v) && v >= 0 ? v : 0);
    }, 0);
  }, [seatInputs]);

  const firstChoiceDemandMap = useMemo(() => {
    const map = new Map<DeptCode, number>();
    for (const d of DEPARTMENTS) map.set(d.code, 0);
    for (const s of dashboard?.students ?? []) {
      const first = s.preferences?.[0];
      if (first) map.set(first, (map.get(first) ?? 0) + 1);
    }
    return map;
  }, [dashboard?.students]);

  const handleSaveSeatLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSeats(true);
    try {
      const res = await fetch('/api/admin/departments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seatLimits: seatInputs }),
      });
      const payload = await res.json();
      if (!res.ok) {
        toast.error(payload.error || 'Could not save seat limits.');
        return;
      }
      setDashboard((prev) =>
        prev
          ? {
              ...prev,
              departments: payload.departments,
              settings: payload.settings,
              summary: {
                ...prev.summary,
                totalSeatCapacity: payload.departments.reduce(
                  (sum: number, d: { seatLimit: number | null }) => sum + (d.seatLimit ?? 0),
                  0
                ),
              },
            }
          : prev
      );
      toast.success('Seat limits saved! CGPA Upload and Allocation Report are now unlocked.');
    } catch {
      toast.error('Network error while saving seat limits.');
    } finally {
      setSavingSeats(false);
    }
  };

  // CGPA preview + commit
  const handleSelectCgpaFile = async (file: File | null) => {
    setSelectedFile(file);
    setCgpaPreview(null);
    if (!file) return;

    setPreviewingCgpa(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('dryRun', 'true');
      const res = await fetch('/api/admin/cgpa/upload', {
        method: 'POST',
        body: form,
      });
      const payload = await res.json();
      if (!res.ok) {
        toast.error(payload.error || 'Could not read Excel file.');
        return;
      }
      setCgpaPreview(payload as CgpaPreviewResponse);
      toast.info(`Parsed ${payload.matchedCount} CGPA entries from ${file.name}. Review & confirm.`);
    } catch {
      toast.error('Network error while parsing CGPA file.');
    } finally {
      setPreviewingCgpa(false);
    }
  };

  const handleConfirmCgpaUpload = async () => {
    if (!selectedFile) return;
    setCommittingCgpa(true);
    const toastId = toast.loading('Uploading CGPAs to Supabase...');
    try {
      const form = new FormData();
      form.append('file', selectedFile);
      form.append('dryRun', 'false');
      form.append('clearBlanks', clearBlanksOnUpload ? 'true' : 'false');
      const res = await fetch('/api/admin/cgpa/upload', {
        method: 'POST',
        body: form,
      });
      const payload = await res.json();
      if (!res.ok) {
        toast.error(payload.error || 'CGPA upload failed.', { id: toastId });
        return;
      }
      toast.success(`Updated CGPA for ${payload.updatedCount} students!`, { id: toastId });
      setSelectedFile(null);
      setCgpaPreview(null);
      await refreshDashboard(true);
    } catch {
      toast.error('Network error while committing CGPAs.', { id: toastId });
    } finally {
      setCommittingCgpa(false);
    }
  };

  // Run CGPA Allocation
  const handleRunAllocation = async () => {
    setRunningAllocation(true);
    const toastId = toast.loading('Running CGPA merit priority allocation...');
    try {
      const res = await fetch('/api/admin/allocate', { method: 'POST' });
      const payload = await res.json();
      if (!res.ok) {
        toast.error(payload.error || 'Allocation failed.', { id: toastId });
        return;
      }
      if (payload.dashboard) {
        setDashboard(payload.dashboard as AdminDashboardResponse);
        syncSeatInputsFromDashboard(payload.dashboard as AdminDashboardResponse);
      }
      const t = payload.result?.totals;
      toast.success(
        `Allocated ${t?.allocatedCount ?? 0} of ${t?.submittedWithCgpa ?? 0} eligible students!`,
        { id: toastId }
      );
    } catch {
      toast.error('Network error while running allocation.', { id: toastId });
    } finally {
      setRunningAllocation(false);
    }
  };

  // Derived data for Monitor tab
  const sections = useMemo(() => {
    if (!dashboard) return [];
    const seen = new Set<string>();
    const list: { section: string; deptCode: DeptCode; deptName: string }[] = [];
    for (const s of dashboard.students) {
      if (!seen.has(s.section)) {
        seen.add(s.section);
        list.push({ section: s.section, deptCode: s.deptCode, deptName: s.deptName });
      }
    }
    return list;
  }, [dashboard]);

  const sectionStats = useMemo(() => {
    if (!dashboard) return [];
    return sections.map((sec) => {
      const group = dashboard.students.filter((s) => s.section === sec.section);
      const otpStudents = group.filter((s) => s.otpRequestCount > 0).length;
      const otpPresses = group.reduce((sum, s) => sum + s.otpRequestCount, 0);
      const loggedIn = group.filter((s) => s.loginCount > 0).length;
      const submitted = group.filter((s) => Boolean(s.submittedAt)).length;
      const pending = group.length - submitted;
      const pct = group.length > 0 ? Math.round((submitted / group.length) * 100) : 0;
      return {
        ...sec,
        total: group.length,
        otpStudents,
        otpPresses,
        loggedIn,
        submitted,
        pending,
        pct,
      };
    });
  }, [dashboard, sections]);

  const filteredMonitorStudents = useMemo(() => {
    if (!dashboard) return [];
    const q = searchQuery.trim().toLowerCase();
    return dashboard.students.filter((s) => {
      if (sectionFilter !== 'all' && s.section !== sectionFilter) return false;
      if (statusFilter === 'submitted' && !s.submittedAt) return false;
      if (statusFilter === 'not_submitted' && s.submittedAt) return false;
      if (statusFilter === 'logged_in_pending' && (s.submittedAt || s.loginCount === 0)) {
        return false;
      }
      if (
        statusFilter === 'otp_only' &&
        (s.submittedAt || s.loginCount > 0 || s.otpRequestCount === 0)
      ) {
        return false;
      }
      if (statusFilter === 'no_activity' && (s.submittedAt || s.otpRequestCount > 0 || s.loginCount > 0)) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.regNo.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.section.toLowerCase().includes(q)
      );
    });
  }, [dashboard, searchQuery, sectionFilter, statusFilter]);

  const totalMonitorPages = Math.max(1, Math.ceil(filteredMonitorStudents.length / PAGE_SIZE));
  const currentMonitorPage = Math.min(page, totalMonitorPages);
  const paginatedMonitorStudents = useMemo(() => {
    const start = (currentMonitorPage - 1) * PAGE_SIZE;
    return filteredMonitorStudents.slice(start, start + PAGE_SIZE);
  }, [filteredMonitorStudents, currentMonitorPage]);

  // CGPA table filter
  const cgpaViewerStudents = useMemo(() => {
    if (!dashboard) return [];
    const q = cgpaSearch.trim().toLowerCase();
    const list = dashboard.students.filter((s) => {
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.regNo.toLowerCase().includes(q) ||
        s.section.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const ca = a.cgpa ?? -1;
      const cb = b.cgpa ?? -1;
      if (Math.abs(cb - ca) > 1e-9) return cb - ca;
      return a.slNo - b.slNo;
    });
  }, [dashboard, cgpaSearch]);

  const cgpaStats = useMemo(() => {
    if (!dashboard) return { uploaded: 0, highest: '—', avg: '—', missing: 0 };
    const vals = dashboard.students
      .map((s) => s.cgpa)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    if (vals.length === 0) {
      return { uploaded: 0, highest: '—', avg: '—', missing: dashboard.students.length };
    }
    const max = Math.max(...vals);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return {
      uploaded: vals.length,
      highest: max.toFixed(3),
      avg: avg.toFixed(3),
      missing: dashboard.students.length - vals.length,
    };
  }, [dashboard]);

  // Allocation merit preview list
  const allocatedPreviewStudents = useMemo(() => {
    if (!dashboard) return [];
    return dashboard.students
      .filter((s) => {
        if (s.allocationStatus !== 'allocated') return false;
        if (allocDeptFilter !== 'all' && s.allocatedDeptCode !== allocDeptFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const diff = (b.cgpa ?? -1) - (a.cgpa ?? -1);
        if (Math.abs(diff) > 1e-9) return diff;
        return a.regNo.localeCompare(b.regNo);
      });
  }, [dashboard, allocDeptFilter]);

  const cooldownLeft = challenge
    ? Math.max(
        0,
        challenge.cooldownSeconds - Math.floor((nowMs - challenge.requestedAtMs) / 1000)
      )
    : 0;
  const expiresMs = challenge ? Math.max(0, new Date(challenge.expiresAt).getTime() - nowMs) : 0;
  const expMin = Math.floor(expiresMs / 60000);
  const expSec = Math.floor((expiresMs % 60000) / 1000);

  const handleExportPdf = async (kind: 'allocation' | 'pending') => {
    if (!dashboard) return;
    setExportingPdf(true);
    try {
      if (kind === 'allocation') {
        await downloadAllocationPdfReport(dashboard.students, dashboard.departments);
        toast.success('Downloaded PTU-Ancillary-Allocation-Report.pdf');
      } else {
        await downloadPendingStudentsPdf(dashboard.students);
        toast.success('Downloaded PTU-Ancillary-Not-Submitted.pdf');
      }
    } catch {
      toast.error('Failed to generate PDF report.');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <PortalHeader
        activeRoute="admin"
        submittedCount={dashboard?.summary.submittedCount}
        totalStudents={dashboard?.summary.totalStudents ?? 733}
        acceptingResponses={dashboard?.settings.acceptingResponses ?? true}
        onShowFolder={!authenticated && authView === 'otp' ? () => setAuthView('folder') : undefined}
        rightSlot={
          authenticated ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshDashboard(false)}
                disabled={syncing}
                aria-label="Sync Admin dashboard"
                className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] surface-hairline cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  className={clsx('h-3.5 w-3.5', syncing && 'animate-spin')}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Sync</span>
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] surface-hairline cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : undefined
        }
      />

      <main
        id="main-content"
        className={clsx(
          'mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 sm:px-6',
          !authenticated || !dashboard ? 'pt-4 pb-10' : 'pt-6 pb-12 sm:pt-8'
        )}
      >
        <SetupDialog
          setupRequired={setupState.setupRequired}
          setupError={setupState.setupError}
          schemaSql={setupState.schemaSql}
          onRefresh={() => refreshDashboard(false)}
        />

        {(!authenticated || !dashboard) && authView === 'folder' ? (
          <div className="my-auto mx-auto w-full max-w-xl py-6">
            <button
              type="button"
              onClick={() => setAuthView('otp')}
              className="folder-portal pressable group relative flex w-full flex-col justify-between rounded-[24px] p-7 text-start surface-card cursor-pointer focus-visible:outline-none"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div aria-hidden="true" className="relative h-28 w-36 shrink-0 select-none">
                    <div className="absolute inset-x-0 top-2 h-24 rounded-2xl bg-gradient-to-b from-emerald-700 to-emerald-800 shadow-sm">
                      <div className="absolute -top-2.5 left-0 h-5 w-14 rounded-t-xl bg-emerald-700" />
                    </div>
                    <div className="folder-sheet-back absolute left-3 right-5 top-3.5 h-16 rounded-xl bg-white/90 p-2.5 shadow-sm ring-1 ring-black/5">
                      <div className="h-1.5 w-14 rounded-full bg-emerald-200" />
                      <div className="mt-1.5 h-1.5 w-16 rounded-full bg-slate-200" />
                    </div>
                    <div className="folder-sheet-front absolute left-4 right-3 top-5 h-16 rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-black/5">
                      <div className="flex items-center justify-between">
                        <span className="h-1.5 w-10 rounded-full bg-slate-300" />
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                      </div>
                      <div className="mt-2 h-1.5 w-20 rounded-full bg-slate-200" />
                    </div>
                    <div className="folder-flap absolute inset-x-0 bottom-0 top-9 rounded-2xl bg-gradient-to-b from-emerald-400 to-teal-600 p-3.5 shadow-md ring-1 ring-inset ring-white/35 flex items-end justify-between">
                      <SlidersHorizontal className="h-6 w-6 text-white/95" strokeWidth={1.75} />
                      <span className="rounded-full bg-white/22 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                        Admin
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>OTP Protected</span>
                    </span>
                    <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                      Batch 2025–2029
                    </span>
                  </div>
                </div>

                <h1 className="section-title mt-6 text-2xl font-semibold text-[var(--ink)]">
                  Admin Dashboard
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  Monitor department-wise student progress and OTP activity, pause responses or
                  edits, configure seat limits, upload CGPAs, run merit allocation, and publish
                  results to students.
                </p>
              </div>

              <div className="mt-7 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
                <span className="text-xs font-medium text-[var(--ink-muted)]">
                  Requires one-time administrator verification
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2 text-xs font-semibold text-[var(--surface)]">
                  <span>Open Console</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </button>
          </div>
        ) : !authenticated || !dashboard ? (
          /* Hidden-Email Admin OTP Login View */
          <div className="my-auto mx-auto w-full max-w-md py-6">
            <div className="surface-card rounded-[24px] p-6 sm:p-8">
              <span className="eyebrow text-[var(--ink-muted)]">Protected Console</span>
              <h1 className="section-title mt-2 text-2xl font-semibold text-[var(--ink)]">
                Admin Verification
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                {challenge
                  ? `Enter the 6-digit verification code sent to ${challenge.email}.`
                  : 'Enter whom to send the one-time verification code to access the Ancillary Admin Dashboard.'}
              </p>

              {!challenge ? (
                <form onSubmit={handleSendAdminOtp} className="mt-6 space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="admin-email-input"
                      className="block text-xs font-semibold text-[var(--ink)]"
                    >
                      Administrator Email
                    </label>
                    <p id="admin-email-hint" className="mt-0.5 mb-2 text-xs text-[var(--ink-muted)]">
                      Enter an authorized <code className="font-mono">@ptuniv.edu.in</code> admin
                      email to receive the OTP.
                    </p>
                    <input
                      id="admin-email-input"
                      name="email"
                      type="email"
                      value={adminEmail}
                      onChange={(e) => {
                        setAdminEmail(e.target.value);
                        if (adminEmailError) setAdminEmailError(null);
                      }}
                      placeholder="name@ptuniv.edu.in"
                      autoComplete="email"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="send"
                      required
                      aria-invalid={adminEmailError ? 'true' : 'false'}
                      aria-describedby={
                        adminEmailError ? 'admin-email-hint admin-email-error' : 'admin-email-hint'
                      }
                      className="field-control w-full rounded-xl px-3.5 text-sm font-mono"
                    />
                    {adminEmailError && (
                      <p
                        id="admin-email-error"
                        className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[var(--danger)]"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{adminEmailError}</span>
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={sendingOtp || setupState.setupRequired}
                    className="pressable flex w-full items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-5 py-3 text-sm font-semibold text-[var(--surface)] shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>{sendingOtp ? 'Sending Admin OTP...' : 'Send Admin OTP'}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyAdminOtp} className="mt-6 space-y-5">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs surface-hairline">
                    <span className="font-mono text-[var(--ink-secondary)] truncate">
                      {challenge.email}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--ink)] tabular-nums shrink-0">
                      <Timer className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                      <span>
                        {String(expMin).padStart(2, '0')}:{String(expSec).padStart(2, '0')}
                      </span>
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor="admin-otp-input"
                      className="block text-xs font-semibold text-[var(--ink)]"
                    >
                      6-Digit Admin OTP
                    </label>
                    <p id="admin-otp-hint" className="mt-0.5 mb-2.5 text-xs text-[var(--ink-muted)]">
                      Check Spam / Junk if the code does not appear in your primary Inbox.
                    </p>

                    <OTPInput
                      id="admin-otp-input"
                      maxLength={6}
                      pattern={REGEXP_ONLY_DIGITS}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      aria-describedby={otpError ? 'admin-otp-hint admin-otp-error' : 'admin-otp-hint'}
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
                        id="admin-otp-error"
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
                      <span>Change Email</span>
                    </button>

                    <button
                      type="button"
                      disabled={sendingOtp || cooldownLeft > 0}
                      onClick={() => void handleSendAdminOtp()}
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
                    className="pressable flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-ink)] shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{verifyingOtp ? 'Verifying...' : 'Verify & Open Admin Console'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          /* Authenticated Admin Dashboard */
          <div className="space-y-6">
            {/* Top Header & Response Controls */}
            <section className="surface-card rounded-[22px] p-5 sm:p-6">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <span className="eyebrow text-[var(--ink-muted)]">
                    PTU B.Tech Batch 2025–2029 · Administration
                  </span>
                  <h1 className="section-title mt-1 text-2xl font-semibold text-[var(--ink)]">
                    Ancillary Allocation &amp; Progress Console
                  </h1>
                  <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                    Monitor OTP attempts and submissions across departments, control response/edit
                    windows, upload CGPAs, and generate CGPA-based merit allocations.
                  </p>
                </div>

                {/* Pause / Resume Controls + Instant Pending Export */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dashboard.settings.acceptingResponses}
                    disabled={updatingSettings}
                    onClick={() =>
                      void handleToggleSetting({
                        acceptingResponses: !dashboard.settings.acceptingResponses,
                      })
                    }
                    className={clsx(
                      'pressable inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-60',
                      dashboard.settings.acceptingResponses
                        ? 'bg-emerald-500/12 text-emerald-800 ring-1 ring-emerald-600/25'
                        : 'bg-amber-500/15 text-amber-900 ring-1 ring-amber-600/30'
                    )}
                  >
                    {dashboard.settings.acceptingResponses ? (
                      <PlayCircle className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <PauseCircle className="h-4 w-4 text-amber-700" aria-hidden="true" />
                    )}
                    <span>
                      Responses:{' '}
                      {dashboard.settings.acceptingResponses ? 'Accepting' : 'Paused (All Stopped)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={dashboard.settings.allowEdits}
                    disabled={updatingSettings}
                    onClick={() =>
                      void handleToggleSetting({
                        allowEdits: !dashboard.settings.allowEdits,
                      })
                    }
                    className={clsx(
                      'pressable inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-60',
                      dashboard.settings.allowEdits
                        ? 'bg-blue-500/12 text-blue-800 ring-1 ring-blue-600/25'
                        : 'bg-slate-500/15 text-slate-800 ring-1 ring-slate-600/25'
                    )}
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edits: {dashboard.settings.allowEdits ? 'Allowed' : 'Paused'}</span>
                  </button>

                  <a
                    href="/api/admin/export/pending"
                    className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--ink)] surface-hairline"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                    <span>Not Submitted Excel ({dashboard.summary.pendingCount})</span>
                  </a>

                  {dashboard.settings.resultsPublished && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3.5 py-2 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-600/25">
                      <BellRing className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      <span>Results Published</span>
                    </span>
                  )}
                </div>
              </div>

              {/* KPI Strip */}
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-xl bg-[var(--surface-subtle)] p-3.5 surface-hairline">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">Submitted</div>
                  <div className="mt-1 text-xl font-semibold text-emerald-700 tabular-nums">
                    <NumberFlow value={dashboard.summary.submittedCount} />{' '}
                    <span className="text-xs font-normal text-[var(--ink-muted)]">
                      / {dashboard.summary.totalStudents}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-subtle)] p-3.5 surface-hairline">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">Not Submitted</div>
                  <div className="mt-1 text-xl font-semibold text-amber-700 tabular-nums">
                    <NumberFlow value={dashboard.summary.pendingCount} />
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-subtle)] p-3.5 surface-hairline">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">Logged In</div>
                  <div className="mt-1 text-xl font-semibold text-[var(--ink)] tabular-nums">
                    <NumberFlow value={dashboard.summary.loggedInCount} />
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-subtle)] p-3.5 surface-hairline">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">OTP Requests</div>
                  <div className="mt-1 text-xl font-semibold text-[var(--ink)] tabular-nums">
                    <NumberFlow value={dashboard.summary.totalOtpPresses} />{' '}
                    <span className="text-xs font-normal text-[var(--ink-muted)]">
                      ({dashboard.summary.otpRequestedCount} stu)
                    </span>
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-subtle)] p-3.5 surface-hairline">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">CGPAs Uploaded</div>
                  <div className="mt-1 text-xl font-semibold text-[var(--ink)] tabular-nums">
                    <NumberFlow value={dashboard.summary.cgpaUploadedCount} />
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-subtle)] p-3.5 surface-hairline">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">Allocated</div>
                  <div className="mt-1 text-xl font-semibold text-blue-700 tabular-nums">
                    <NumberFlow value={dashboard.summary.allocatedCount} />
                  </div>
                </div>
              </div>
            </section>

            {/* Tab Bar */}
            <Tabs.Root
              value={activeTab}
              onValueChange={(val) => setActiveTab(val as 'monitor' | 'cgpa' | 'allocation')}
            >
              <div className="surface-card rounded-[20px] p-2.5 flex flex-wrap items-center justify-between gap-3">
                <Tabs.List
                  aria-label="Admin sections"
                  className="relative inline-flex flex-wrap gap-1 rounded-xl bg-[var(--surface-muted)] p-1"
                >
                  <Tabs.Indicator
                    className="absolute inset-y-1 left-0 rounded-lg bg-[var(--surface)] shadow-sm transition-[transform,width] duration-200 ease-[var(--ease-in-out)]"
                    style={{
                      transform: 'translateX(var(--active-tab-left, 0px))',
                      width: 'var(--active-tab-width, 0px)',
                    }}
                  />
                  <Tabs.Tab
                    value="monitor"
                    className="relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] whitespace-nowrap data-[active]:font-semibold data-[active]:text-[var(--ink)] cursor-pointer"
                  >
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Department Monitor &amp; Roster</span>
                  </Tabs.Tab>
                  <Tabs.Tab
                    value="cgpa"
                    className="relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] whitespace-nowrap data-[active]:font-semibold data-[active]:text-[var(--ink)] cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Seat Limits &amp; CGPA Upload</span>
                  </Tabs.Tab>
                  <Tabs.Tab
                    value="allocation"
                    className="relative z-10 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] whitespace-nowrap data-[active]:font-semibold data-[active]:text-[var(--ink)] cursor-pointer"
                  >
                    <Award className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Allocation &amp; Reports</span>
                  </Tabs.Tab>
                </Tabs.List>

                <div className="flex items-center gap-2 pr-2 text-xs">
                  {dashboard.settings.seatLimitsConfigured ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-1 font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Seats Configured ({dashboard.summary.totalSeatCapacity})</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Set Seat Limits First</span>
                    </span>
                  )}
                </div>
              </div>

              {/* TAB 1: Department Progress & Student Monitor */}
              <Tabs.Panel value="monitor" className="mt-6 space-y-6">
                {/* Section-wise Breakdown Table */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[var(--ink)]">
                      Department &amp; Section Progress (13 Sections)
                    </h2>
                    <span className="text-xs text-[var(--ink-muted)]">
                      Click a section row to filter the student table below
                    </span>
                  </div>

                  <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby="section-progress-caption"
                    className="table-wrapper"
                  >
                    <table className="roster-table">
                      <caption id="section-progress-caption" className="visually-hidden">
                        Department and section-wise OTP, login, and submission counts
                      </caption>
                      <thead>
                        <tr className="text-xs font-semibold text-[var(--ink-secondary)]">
                          <th scope="col" className="px-4 py-3">
                            Section
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Home Dept
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Strength
                          </th>
                          <th scope="col" className="px-4 py-3">
                            OTP Sent (Presses)
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Logged In
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Submitted
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Pending
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Progress
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                        {sectionStats.map((sec) => (
                          <tr
                            key={sec.section}
                            onClick={() => {
                              setSectionFilter(sec.section);
                              setPage(1);
                            }}
                            className="cursor-pointer hover:bg-[var(--surface-subtle)]"
                          >
                            <th scope="row" className="px-4 py-2.5 text-sm text-[var(--ink)]">
                              {sec.section}
                            </th>
                            <td data-label="Home Dept" className="px-4 py-2.5">
                              <DeptBadge code={sec.deptCode} compact />
                            </td>
                            <td data-label="Strength" className="px-4 py-2.5 tabular-nums">
                              {sec.total}
                            </td>
                            <td data-label="OTP Sent" className="px-4 py-2.5 tabular-nums">
                              {sec.otpStudents}{' '}
                              <span className="text-xs text-[var(--ink-muted)]">
                                ({sec.otpPresses} req)
                              </span>
                            </td>
                            <td data-label="Logged In" className="px-4 py-2.5 tabular-nums">
                              {sec.loggedIn}
                            </td>
                            <td
                              data-label="Submitted"
                              className="px-4 py-2.5 font-semibold text-emerald-700 tabular-nums"
                            >
                              {sec.submitted}
                            </td>
                            <td
                              data-label="Pending"
                              className="px-4 py-2.5 font-semibold text-amber-700 tabular-nums"
                            >
                              {sec.pending}
                            </td>
                            <td data-label="Progress" className="px-4 py-2.5 min-w-[140px]">
                              <div className="flex items-center gap-2">
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                                  <div
                                    className="h-full rounded-full bg-emerald-600"
                                    style={{ width: `${sec.pct}%` }}
                                  />
                                </div>
                                <span className="text-xs font-medium tabular-nums text-[var(--ink-secondary)]">
                                  {sec.pct}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Filter & Pending Download Toolbar */}
                <section className="space-y-4">
                  <div className="surface-card rounded-[20px] p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <select
                        aria-label="Filter by section"
                        value={sectionFilter}
                        onChange={(e) => {
                          setSectionFilter(e.target.value);
                          setPage(1);
                        }}
                        className="field-control rounded-xl px-3 text-xs font-medium"
                      >
                        <option value="all">All Sections ({dashboard.students.length})</option>
                        {sections.map((s) => (
                          <option key={s.section} value={s.section}>
                            {s.section} · {s.deptCode}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Filter by student activity status"
                        value={statusFilter}
                        onChange={(e) => {
                          setStatusFilter(e.target.value as MonitorStatusFilter);
                          setPage(1);
                        }}
                        className="field-control rounded-xl px-3 text-xs font-medium"
                      >
                        <option value="all">All Statuses</option>
                        <option value="submitted">Submitted Choices</option>
                        <option value="not_submitted">Not Submitted (All Pending)</option>
                        <option value="logged_in_pending">Logged In · Not Submitted</option>
                        <option value="otp_only">OTP Requested · Never Verified</option>
                        <option value="no_activity">No Portal Activity Yet</option>
                      </select>

                      <a
                        href="/api/admin/export/pending"
                        className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] surface-hairline whitespace-nowrap"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                        <span>Download Pending (.xlsx)</span>
                      </a>

                      <button
                        type="button"
                        disabled={exportingPdf}
                        onClick={() => void handleExportPdf('pending')}
                        className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] surface-hairline whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <FileText className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                        <span>Pending (.pdf)</span>
                      </button>
                    </div>

                    <search className="w-full lg:max-w-xs">
                      <label htmlFor="admin-student-search" className="visually-hidden">
                        Search students by name, register number, or section
                      </label>
                      <div className="relative">
                        <Search
                          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                          aria-hidden="true"
                        />
                        <input
                          id="admin-student-search"
                          type="search"
                          value={searchQuery}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setPage(1);
                          }}
                          placeholder="Search name, reg no, section..."
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="field-control w-full rounded-xl pl-10 pr-4 text-sm"
                        />
                      </div>
                    </search>
                  </div>

                  {/* Student Activity Table */}
                  <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby="monitor-table-caption"
                    className="table-wrapper"
                  >
                    <table className="roster-table">
                      <caption
                        id="monitor-table-caption"
                        className="px-5 py-3 text-start text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)] border-b border-[var(--border-subtle)]"
                      >
                        Showing {filteredMonitorStudents.length} of {dashboard.students.length}{' '}
                        Students · Page {currentMonitorPage} of {totalMonitorPages}
                      </caption>
                      <thead>
                        <tr className="text-xs font-semibold text-[var(--ink-secondary)]">
                          <th scope="col" className="px-4 py-3">
                            Student
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Reg. No.
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Section
                          </th>
                          <th scope="col" className="px-4 py-3">
                            OTP Presses
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Logins
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Choices / Priority Order
                          </th>
                          <th scope="col" className="px-4 py-3">
                            CGPA
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Allocated
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                        {paginatedMonitorStudents.map((stu) => (
                          <tr key={stu.regNo}>
                            <th scope="row" className="px-4 py-3 text-sm text-[var(--ink)]">
                              <span className="mr-2 text-xs font-normal text-[var(--ink-muted)] tabular-nums">
                                #{stu.slNo}
                              </span>
                              {stu.name}
                            </th>
                            <td
                              data-label="Reg. No."
                              className="px-4 py-3 font-mono text-xs text-[var(--ink-secondary)] tabular-nums"
                            >
                              {stu.regNo}
                            </td>
                            <td data-label="Section" className="px-4 py-3">
                              <span className="inline-flex items-center gap-1.5">
                                <DeptBadge code={stu.deptCode} compact />
                                <span className="text-xs text-[var(--ink-muted)]">{stu.section}</span>
                              </span>
                            </td>
                            <td data-label="OTP Presses" className="px-4 py-3 text-xs tabular-nums">
                              <span className="font-semibold text-[var(--ink)]">
                                {stu.otpRequestCount}
                              </span>
                              {stu.lastOtpRequestedAt && (
                                <span className="block text-[11px] text-[var(--ink-muted)]">
                                  {new Date(stu.lastOtpRequestedAt).toLocaleString('en-IN', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                  })}
                                </span>
                              )}
                            </td>
                            <td data-label="Logins" className="px-4 py-3 text-xs tabular-nums">
                              <span className="font-semibold text-[var(--ink)]">
                                {stu.loginCount}
                              </span>
                              {stu.lastLoginAt && (
                                <span className="block text-[11px] text-[var(--ink-muted)]">
                                  {new Date(stu.lastLoginAt).toLocaleString('en-IN', {
                                    dateStyle: 'short',
                                    timeStyle: 'short',
                                  })}
                                </span>
                              )}
                            </td>
                            <td data-label="Choices" className="px-4 py-3 text-xs">
                              {stu.preferences && stu.preferences.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1">
                                  {stu.preferences.map((p, idx) => (
                                    <span
                                      key={p}
                                      className={clsx(
                                        'rounded-md px-1.5 py-0.5 text-[11px] font-mono font-semibold',
                                        idx === 0
                                          ? 'bg-blue-500/12 text-blue-800'
                                          : 'bg-[var(--surface-muted)] text-[var(--ink-secondary)]'
                                      )}
                                    >
                                      {idx + 1}:{p}
                                    </span>
                                  ))}
                                </div>
                              ) : stu.loginCount > 0 ? (
                                <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-medium text-blue-700">
                                  Logged in · Not submitted
                                </span>
                              ) : stu.otpRequestCount > 0 ? (
                                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                                  OTP sent only
                                </span>
                              ) : (
                                <span className="text-[var(--ink-muted)]">Not started</span>
                              )}
                            </td>
                            <td
                              data-label="CGPA"
                              className="px-4 py-3 font-mono text-xs font-semibold tabular-nums"
                            >
                              {stu.cgpaDisplay ?? '—'}
                            </td>
                            <td data-label="Allocated" className="px-4 py-3 text-xs">
                              {stu.allocatedDeptCode ? (
                                <span className="inline-flex items-center gap-1.5">
                                  <DeptBadge code={stu.allocatedDeptCode} compact />
                                  <span className="text-[11px] text-[var(--ink-muted)]">
                                    #{stu.allocatedPreferenceRank}
                                  </span>
                                </span>
                              ) : stu.allocationStatus === 'unallocated_full' ? (
                                <span className="text-[var(--danger)] font-medium">Choices full</span>
                              ) : (
                                <span className="text-[var(--ink-muted)]">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  {totalMonitorPages > 1 && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                        Page {currentMonitorPage} of {totalMonitorPages} ({filteredMonitorStudents.length}{' '}
                        matching students)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={currentMonitorPage <= 1}
                          onClick={() => setPage((p) => Math.max(1, p - 1))}
                          className="pressable inline-flex items-center gap-1 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] surface-hairline cursor-pointer disabled:opacity-45"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Previous</span>
                        </button>
                        <button
                          type="button"
                          disabled={currentMonitorPage >= totalMonitorPages}
                          onClick={() => setPage((p) => Math.min(totalMonitorPages, p + 1))}
                          className="pressable inline-flex items-center gap-1 rounded-full bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] surface-hairline cursor-pointer disabled:opacity-45"
                        >
                          <span>Next</span>
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Recent OTP & Submission Audit Log */}
                {dashboard.recentLogs.length > 0 && (
                  <section className="surface-card rounded-[22px] p-5">
                    <h2 className="text-sm font-semibold text-[var(--ink)]">
                      Recent OTP &amp; Submission Activity
                    </h2>
                    <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {dashboard.recentLogs.slice(0, 25).map((log) => (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-3 py-2 surface-hairline"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--ink)]">
                              {log.eventType.replaceAll('_', ' ')}
                            </span>
                            <span className="font-medium text-[var(--ink)] truncate">
                              {log.regNo
                                ? `${log.studentName ?? ''} (${log.regNo})`
                                : 'Admin Console'}
                            </span>
                            {log.detail && (
                              <span className="text-[var(--ink-muted)] truncate">{log.detail}</span>
                            )}
                          </div>
                          <time
                            dateTime={log.createdAt}
                            className="text-[11px] text-[var(--ink-muted)] tabular-nums shrink-0"
                          >
                            {new Date(log.createdAt).toLocaleString('en-IN', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </time>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </Tabs.Panel>

              {/* TAB 2: Seat Limits (Gate) & CGPA Excel Upload */}
              <Tabs.Panel value="cgpa" className="mt-6 space-y-6">
                {/* Step 1: Mandatory Seat Limits Configuration */}
                <section className="surface-card rounded-[22px] p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="eyebrow text-[var(--ink-muted)]">Step 1 · Required Gate</span>
                      <h2 className="section-title mt-1 text-xl font-semibold text-[var(--ink)]">
                        Configure Ancillary Department Seat Limits
                      </h2>
                      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                        Enter the maximum incoming seat capacity for all 9 ancillary departments
                        before uploading CGPAs or generating the CGPA merit allocation report.
                      </p>
                    </div>

                    <div className="rounded-xl bg-[var(--surface-subtle)] px-4 py-2.5 text-end surface-hairline">
                      <div className="text-[11px] text-[var(--ink-muted)]">Total Seats Entered</div>
                      <div
                        className={clsx(
                          'text-lg font-semibold tabular-nums',
                          totalEnteredSeats >= dashboard.summary.totalStudents
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        )}
                      >
                        {totalEnteredSeats}{' '}
                        <span className="text-xs font-normal text-[var(--ink-muted)]">
                          / {dashboard.summary.totalStudents} students
                        </span>
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleSaveSeatLimits} className="mt-5 space-y-5">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                      {DEPARTMENTS.map((dept) => {
                        const demand = firstChoiceDemandMap.get(dept.code) ?? 0;
                        const inputId = `seat-limit-${dept.code}`;
                        return (
                          <div
                            key={dept.code}
                            className="rounded-2xl bg-[var(--surface-subtle)] p-4 surface-hairline"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <DeptBadge code={dept.code} />
                              <span className="text-[11px] font-medium text-[var(--ink-muted)] tabular-nums">
                                #1 demand: <strong className="text-[var(--ink)]">{demand}</strong>
                              </span>
                            </div>
                            <label
                              htmlFor={inputId}
                              className="mt-2 block text-xs font-semibold text-[var(--ink)]"
                            >
                              {dept.name}
                            </label>
                            <input
                              id={inputId}
                              type="number"
                              min={0}
                              max={1000}
                              step={1}
                              required
                              value={seatInputs[dept.code] ?? ''}
                              onChange={(e) =>
                                setSeatInputs((prev) => ({
                                  ...prev,
                                  [dept.code]: e.target.value,
                                }))
                              }
                              placeholder="Enter seat limit"
                              className="field-control mt-2 w-full rounded-xl px-3 text-sm font-mono tabular-nums"
                            />
                          </div>
                        );
                      })}
                    </div>

                    {totalEnteredSeats > 0 && totalEnteredSeats < dashboard.summary.totalStudents && (
                      <div
                        role="note"
                        className="flex items-start gap-2 rounded-xl bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-950 ring-1 ring-inset ring-amber-600/25"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                        <span>
                          Total configured seats ({totalEnteredSeats}) are fewer than the{' '}
                          {dashboard.summary.totalStudents} students in Batch 2025–2029. Some lower-CGPA
                          students could remain unallocated if all seats fill up.
                        </span>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingSeats}
                        className="pressable inline-flex items-center gap-2 rounded-full bg-[var(--ink)] px-6 py-2.5 text-xs font-semibold text-[var(--surface)] shadow-sm cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>{savingSeats ? 'Saving Seat Limits...' : 'Save Seat Limits'}</span>
                      </button>
                    </div>
                  </form>
                </section>

                {/* Step 2: CGPA Excel Template & Upload (Locked until Step 1 saved) */}
                <section className="surface-card rounded-[22px] p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <span className="eyebrow text-[var(--ink-muted)]">Step 2 · Student CGPA Sheet</span>
                      <h2 className="section-title mt-1 text-xl font-semibold text-[var(--ink)]">
                        Download CGPA Template &amp; Upload Filled Excel
                      </h2>
                      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                        Download the pre-filled 733-student Excel template, enter everyone&apos;s CGPA,
                        and upload it back to inspect and save in the database.
                      </p>
                    </div>

                    {dashboard.settings.seatLimitsConfigured && (
                      <a
                        href="/api/admin/cgpa/template"
                        className="pressable inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-ink)] shadow-sm"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span>Download CGPA Template (.xlsx)</span>
                      </a>
                    )}
                  </div>

                  {!dashboard.settings.seatLimitsConfigured ? (
                    <div className="mt-5 space-y-4">
                      <div className="flex items-center gap-3 rounded-2xl bg-amber-500/10 p-4 text-xs text-amber-950 ring-1 ring-amber-600/25">
                        <Lock className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                        <span>
                          <strong>Locked:</strong> Save seat limits for all 9 departments in Step 1
                          above to unlock CGPA template download &amp; Excel upload.
                        </span>
                      </div>

                      {/* CGPA Excel Format Preview (visible even before unlocking upload) */}
                      <div className="rounded-2xl bg-[var(--surface-subtle)] p-4 surface-hairline space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-semibold text-[var(--ink)]">
                              CGPA Excel Template Format Preview (Sheet: CGPA Entry)
                            </h3>
                            <p className="text-[11px] text-[var(--ink-muted)]">
                              Pre-filled with all 733 students — you only fill Column G (CGPA
                              0.000–10.000) and upload back.
                            </p>
                          </div>
                          <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                            7 columns · 733 rows
                          </span>
                        </div>

                        <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-900 text-white">
                              <tr>
                                <th className="px-3 py-2 text-center font-semibold">Sl. No.</th>
                                <th className="px-3 py-2 text-start font-semibold">Register No.</th>
                                <th className="px-3 py-2 text-start font-semibold">Student Name</th>
                                <th className="px-3 py-2 text-center font-semibold">Home Dept</th>
                                <th className="px-3 py-2 text-center font-semibold">Section</th>
                                <th className="px-3 py-2 text-center font-semibold">Batch</th>
                                <th className="bg-[#0066CC] px-3 py-2 text-center font-semibold">
                                  CGPA
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border-subtle)]">
                              {dashboard.students.slice(0, 3).map((stu) => (
                                <tr key={stu.regNo}>
                                  <td className="px-3 py-2 text-center tabular-nums">{stu.slNo}</td>
                                  <td className="px-3 py-2 font-mono">{stu.regNo}</td>
                                  <td className="px-3 py-2 font-medium">{stu.name}</td>
                                  <td className="px-3 py-2 text-center">{stu.deptCode}</td>
                                  <td className="px-3 py-2 text-center">{stu.section}</td>
                                  <td className="px-3 py-2 text-center">{stu.batch}</td>
                                  <td className="bg-blue-50/70 px-3 py-2 text-center font-mono font-semibold text-blue-800">
                                    {stu.cgpaDisplay ?? '8.750'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5 space-y-5">
                      {/* File Picker */}
                      <div className="rounded-2xl border border-dashed border-[var(--border-input)] bg-[var(--surface-subtle)] p-5">
                        <label
                          htmlFor="cgpa-file-input"
                          className="block text-xs font-semibold text-[var(--ink)]"
                        >
                          Upload Filled CGPA Excel (.xlsx) or CSV (.csv)
                        </label>
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                          Validates Register Numbers against all 733 students and previews changes
                          before saving.
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                          <input
                            id="cgpa-file-input"
                            type="file"
                            accept=".xlsx,.csv"
                            onChange={(e) =>
                              void handleSelectCgpaFile(e.target.files?.[0] ?? null)
                            }
                            className="block text-xs text-[var(--ink-secondary)] file:mr-3 file:rounded-full file:border-0 file:bg-[var(--ink)] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[var(--surface)] file:cursor-pointer"
                          />
                          {previewingCgpa && (
                            <span className="text-xs font-medium text-[var(--ink-muted)]">
                              Parsing file...
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Dry-Run Preview Card */}
                      {cgpaPreview && (
                        <div className="rounded-2xl bg-[var(--surface)] p-5 surface-hairline space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-semibold text-[var(--ink)]">
                                Upload Preview: {cgpaPreview.filename}
                              </h3>
                              <p className="text-xs text-[var(--ink-muted)]">
                                Scanned {cgpaPreview.scannedRows} rows · Matched{' '}
                                <strong>{cgpaPreview.matchedCount}</strong> CGPAs ·{' '}
                                {cgpaPreview.blankCount} blank · {cgpaPreview.unknownCount} unknown
                                Reg Nos · {cgpaPreview.invalidCount} invalid
                              </p>
                            </div>
                          </div>

                          {cgpaPreview.invalidCount > 0 && (
                            <div className="rounded-xl bg-red-500/10 p-3 text-xs text-[var(--danger)] space-y-1">
                              <strong>Invalid rows found (fix before uploading):</strong>
                              {cgpaPreview.invalidRows.slice(0, 5).map((r, i) => (
                                <div key={i}>
                                  {r.rowLabel} ({r.regNo}): &quot;{r.value}&quot; — {r.reason}
                                </div>
                              ))}
                            </div>
                          )}

                          {cgpaPreview.sample.length > 0 && (
                            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                              <table className="w-full text-xs">
                                <thead className="bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
                                  <tr>
                                    <th className="px-3 py-2 text-start">Reg No</th>
                                    <th className="px-3 py-2 text-start">Student</th>
                                    <th className="px-3 py-2 text-start">Section</th>
                                    <th className="px-3 py-2 text-start">Current CGPA</th>
                                    <th className="px-3 py-2 text-start">New CGPA</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border-subtle)]">
                                  {cgpaPreview.sample.map((row) => (
                                    <tr key={row.regNo}>
                                      <td className="px-3 py-2 font-mono">{row.regNo}</td>
                                      <td className="px-3 py-2 font-medium">{row.name}</td>
                                      <td className="px-3 py-2">{row.section}</td>
                                      <td className="px-3 py-2 font-mono">
                                        {row.previousCgpa ?? '—'}
                                      </td>
                                      <td className="px-3 py-2 font-mono font-semibold text-blue-700">
                                        {row.newCgpa ?? '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={clearBlanksOnUpload}
                                onChange={(e) => setClearBlanksOnUpload(e.target.checked)}
                                className="h-4 w-4 rounded accent-[var(--accent)]"
                              />
                              <span>Also clear existing CGPAs for blank cells in this sheet</span>
                            </label>

                            <button
                              type="button"
                              disabled={committingCgpa || cgpaPreview.invalidCount > 0}
                              onClick={() => void handleConfirmCgpaUpload()}
                              className="pressable inline-flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm cursor-pointer disabled:opacity-45"
                            >
                              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {committingCgpa
                                  ? 'Saving CGPAs...'
                                  : `Confirm & Save ${cgpaPreview.matchedCount} CGPAs`}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Uploaded CGPA Viewer */}
                      <div className="space-y-3 pt-2">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            <span className="font-semibold text-[var(--ink)]">
                              Uploaded CGPA Directory
                            </span>
                            <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 tabular-nums">
                              Uploaded: <strong>{cgpaStats.uploaded}</strong> /{' '}
                              {dashboard.summary.totalStudents}
                            </span>
                            <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 tabular-nums">
                              Highest: <strong>{cgpaStats.highest}</strong>
                            </span>
                            <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 tabular-nums">
                              Mean: <strong>{cgpaStats.avg}</strong>
                            </span>
                          </div>

                          <search className="w-full sm:max-w-xs">
                            <label htmlFor="cgpa-viewer-search" className="visually-hidden">
                              Search uploaded student CGPAs
                            </label>
                            <div className="relative">
                              <Search
                                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
                                aria-hidden="true"
                              />
                              <input
                                id="cgpa-viewer-search"
                                type="search"
                                value={cgpaSearch}
                                onChange={(e) => setCgpaSearch(e.target.value)}
                                placeholder="Search student or Reg No..."
                                autoCorrect="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                className="field-control w-full rounded-xl pl-9 pr-3 text-xs"
                              />
                            </div>
                          </search>
                        </div>

                        <div
                          tabIndex={0}
                          role="region"
                          aria-labelledby="cgpa-table-caption"
                          className="table-wrapper max-h-[380px]"
                        >
                          <table className="roster-table">
                            <caption id="cgpa-table-caption" className="visually-hidden">
                              Uploaded CGPAs sorted from highest to lowest
                            </caption>
                            <thead>
                              <tr className="text-xs font-semibold text-[var(--ink-secondary)]">
                                <th scope="col" className="px-4 py-2.5">
                                  Student
                                </th>
                                <th scope="col" className="px-4 py-2.5">
                                  Reg. No.
                                </th>
                                <th scope="col" className="px-4 py-2.5">
                                  Section
                                </th>
                                <th scope="col" className="px-4 py-2.5">
                                  CGPA
                                </th>
                                <th scope="col" className="px-4 py-2.5">
                                  Choices Filled?
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                              {cgpaViewerStudents.slice(0, 120).map((stu) => (
                                <tr key={stu.regNo}>
                                  <th scope="row" className="px-4 py-2.5 text-[var(--ink)]">
                                    {stu.name}
                                  </th>
                                  <td data-label="Reg. No." className="px-4 py-2.5 font-mono">
                                    {stu.regNo}
                                  </td>
                                  <td data-label="Section" className="px-4 py-2.5">
                                    <DeptBadge code={stu.deptCode} compact />{' '}
                                    <span className="ml-1 text-[var(--ink-muted)]">{stu.section}</span>
                                  </td>
                                  <td
                                    data-label="CGPA"
                                    className="px-4 py-2.5 font-mono font-semibold tabular-nums"
                                  >
                                    {stu.cgpaDisplay ?? (
                                      <span className="text-[var(--ink-muted)]">Not uploaded</span>
                                    )}
                                  </td>
                                  <td data-label="Choices" className="px-4 py-2.5">
                                    {stu.submittedAt ? (
                                      <span className="text-emerald-700 font-semibold">
                                        Yes ({stu.preferences?.[0]} #1)
                                      </span>
                                    ) : (
                                      <span className="text-amber-700">Pending</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {cgpaViewerStudents.length > 120 && (
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            Showing top 120 matching rows sorted by CGPA. Use search above to jump to
                            any student.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              </Tabs.Panel>

              {/* TAB 3: Allocation Engine & Excel/PDF Reports */}
              <Tabs.Panel value="allocation" className="mt-6 space-y-6">
                <section className="surface-card rounded-[22px] p-6 space-y-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <span className="eyebrow text-[var(--ink-muted)]">
                        Step 3 · Merit Allocation &amp; Downloads
                      </span>
                      <h2 className="section-title mt-1 text-xl font-semibold text-[var(--ink)]">
                        CGPA Merit Priority Allocation Report
                      </h2>
                      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                        Allocates students from highest CGPA downward according to their priority
                        order and configured department seat limits. Own home department and CSE ↔ IT
                        cross-picks are strictly excluded.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={
                          runningAllocation ||
                          !dashboard.settings.seatLimitsConfigured ||
                          dashboard.summary.cgpaUploadedCount === 0
                        }
                        onClick={() => void handleRunAllocation()}
                        className="pressable inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-ink)] shadow-sm cursor-pointer disabled:opacity-45"
                      >
                        <Award className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {runningAllocation
                            ? 'Allocating...'
                            : dashboard.settings.lastAllocationAt
                              ? 'Re-Run Allocation Engine'
                              : 'Run Allocation Engine'}
                        </span>
                      </button>

                      <a
                        href="/api/admin/export/allocation"
                        className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-4 py-2.5 text-xs font-semibold text-[var(--surface)] shadow-sm"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download Excel Report</span>
                      </a>

                      <button
                        type="button"
                        disabled={exportingPdf}
                        onClick={() => void handleExportPdf('allocation')}
                        className="pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-4 py-2.5 text-xs font-semibold text-[var(--ink)] surface-hairline cursor-pointer disabled:opacity-60"
                      >
                        <FileText className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                        <span>Download PDF</span>
                      </button>

                      <AlertDialog.Root open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
                        <AlertDialog.Trigger
                          disabled={
                            publishingResults ||
                            (!dashboard.settings.resultsPublished &&
                              (!dashboard.settings.lastAllocationAt ||
                                dashboard.summary.allocatedCount === 0))
                          }
                          className={clsx(
                            'pressable inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                            dashboard.settings.resultsPublished
                              ? 'bg-emerald-600 text-white'
                              : 'bg-emerald-700 text-white'
                          )}
                        >
                          {dashboard.settings.resultsPublished ? (
                            <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {dashboard.settings.resultsPublished
                              ? 'Published to Students'
                              : 'Publish Results'}
                          </span>
                        </AlertDialog.Trigger>

                        <AlertDialog.Portal>
                          <AlertDialog.Backdrop className="ui-backdrop fixed inset-0 z-50" />
                          <AlertDialog.Popup className="ui-modal fixed left-1/2 top-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-[22px] p-6">
                            <AlertDialog.Title
                              render={<h1 />}
                              className="text-lg font-semibold text-[var(--ink)]"
                            >
                              {dashboard.settings.resultsPublished
                                ? 'Unpublish student allotment results?'
                                : 'Publish allotment results to all students?'}
                            </AlertDialog.Title>
                            <AlertDialog.Description className="mt-2 text-sm text-[var(--ink-secondary)]">
                              {dashboard.settings.resultsPublished
                                ? 'Students will no longer see their allotted ancillary department on their dashboard until you publish again.'
                                : `Every student (${dashboard.summary.allocatedCount} allocated) will immediately see a Result Published notification and their allotted ancillary department when they open their dashboard.`}
                            </AlertDialog.Description>
                            <div className="mt-6 flex items-center justify-end gap-2.5">
                              <AlertDialog.Close className="pressable rounded-full bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--ink)] cursor-pointer">
                                Cancel
                              </AlertDialog.Close>
                              <button
                                type="button"
                                disabled={publishingResults}
                                onClick={() =>
                                  void handleTogglePublish(!dashboard.settings.resultsPublished)
                                }
                                className={clsx(
                                  'pressable rounded-full px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50',
                                  dashboard.settings.resultsPublished
                                    ? 'bg-[var(--danger)]'
                                    : 'bg-emerald-600'
                                )}
                              >
                                {publishingResults
                                  ? 'Updating...'
                                  : dashboard.settings.resultsPublished
                                    ? 'Unpublish Results'
                                    : 'Confirm & Publish'}
                              </button>
                            </div>
                          </AlertDialog.Popup>
                        </AlertDialog.Portal>
                      </AlertDialog.Root>
                    </div>
                  </div>

                  {(!dashboard.settings.seatLimitsConfigured ||
                    dashboard.summary.cgpaUploadedCount === 0) && (
                    <div className="flex items-start gap-2.5 rounded-2xl bg-amber-500/12 p-4 text-xs text-amber-950 ring-1 ring-amber-600/25">
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                      <div>
                        {!dashboard.settings.seatLimitsConfigured
                          ? 'Save department seat limits in the Seat Limits & CGPA tab before running allocation.'
                          : 'Upload student CGPAs in the Seat Limits & CGPA tab before running allocation.'}
                      </div>
                    </div>
                  )}

                  {/* Department Seat Summary Table */}
                  <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby="alloc-summary-caption"
                    className="table-wrapper"
                  >
                    <table className="roster-table">
                      <caption id="alloc-summary-caption" className="visually-hidden">
                        Ancillary department seat limit and allocation summary
                      </caption>
                      <thead>
                        <tr className="text-xs font-semibold text-[var(--ink-secondary)]">
                          <th scope="col" className="px-4 py-3">
                            Ancillary Dept
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Seat Limit
                          </th>
                          <th scope="col" className="px-4 py-3">
                            #1 Demand
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Allocated
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Remaining
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Got #1
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Got #2
                          </th>
                          <th scope="col" className="px-4 py-3">
                            Got #3+
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                        {dashboard.departments.map((dept) => {
                          const inc = dashboard.students.filter(
                            (s) => s.allocatedDeptCode === dept.code
                          );
                          const limit = dept.seatLimit ?? 0;
                          const demand = firstChoiceDemandMap.get(dept.code) ?? 0;
                          const c1 = inc.filter((s) => s.allocatedPreferenceRank === 1).length;
                          const c2 = inc.filter((s) => s.allocatedPreferenceRank === 2).length;
                          const c3 = inc.filter((s) => (s.allocatedPreferenceRank ?? 99) >= 3).length;
                          return (
                            <tr key={dept.code}>
                              <th scope="row" className="px-4 py-3 text-sm text-[var(--ink)]">
                                <DeptBadge code={dept.code} showFull />
                              </th>
                              <td data-label="Seat Limit" className="px-4 py-3 tabular-nums">
                                {dept.seatLimit === null ? '—' : limit}
                              </td>
                              <td data-label="#1 Demand" className="px-4 py-3 tabular-nums">
                                {demand}
                              </td>
                              <td
                                data-label="Allocated"
                                className="px-4 py-3 font-semibold text-blue-700 tabular-nums"
                              >
                                {inc.length}
                              </td>
                              <td data-label="Remaining" className="px-4 py-3 tabular-nums">
                                {dept.seatLimit === null ? '—' : Math.max(0, limit - inc.length)}
                              </td>
                              <td data-label="Got #1" className="px-4 py-3 tabular-nums">
                                {c1}
                              </td>
                              <td data-label="Got #2" className="px-4 py-3 tabular-nums">
                                {c2}
                              </td>
                              <td data-label="Got #3+" className="px-4 py-3 tabular-nums">
                                {c3}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Merit Preview */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[var(--ink)]">
                        Allocated Merit Roll ({allocatedPreviewStudents.length})
                      </h3>
                      <select
                        aria-label="Filter allocated roll by ancillary department"
                        value={allocDeptFilter}
                        onChange={(e) => setAllocDeptFilter(e.target.value)}
                        className="field-control rounded-xl px-3 text-xs font-medium"
                      >
                        <option value="all">All Allocated Departments</option>
                        {DEPARTMENTS.map((d) => (
                          <option key={d.code} value={d.code}>
                            {d.code} · {d.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {allocatedPreviewStudents.length === 0 ? (
                      <div className="rounded-2xl bg-[var(--surface-subtle)] p-6 text-center text-xs text-[var(--ink-muted)] surface-hairline">
                        No allocation results yet. Save seat limits, upload student CGPAs, and click{' '}
                        <strong>Run Allocation Engine</strong>.
                      </div>
                    ) : (
                      <div
                        tabIndex={0}
                        role="region"
                        aria-labelledby="merit-roll-caption"
                        className="table-wrapper max-h-[420px]"
                      >
                        <table className="roster-table">
                          <caption id="merit-roll-caption" className="visually-hidden">
                            Allocated students sorted by CGPA descending
                          </caption>
                          <thead>
                            <tr className="text-xs font-semibold text-[var(--ink-secondary)]">
                              <th scope="col" className="px-4 py-2.5">
                                Rank
                              </th>
                              <th scope="col" className="px-4 py-2.5">
                                Student
                              </th>
                              <th scope="col" className="px-4 py-2.5">
                                Reg. No.
                              </th>
                              <th scope="col" className="px-4 py-2.5">
                                Home Dept
                              </th>
                              <th scope="col" className="px-4 py-2.5">
                                CGPA
                              </th>
                              <th scope="col" className="px-4 py-2.5">
                                Allocated Dept
                              </th>
                              <th scope="col" className="px-4 py-2.5">
                                Choice Got
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                            {allocatedPreviewStudents.slice(0, 150).map((stu, idx) => (
                              <tr key={stu.regNo}>
                                <td data-label="Rank" className="px-4 py-2.5 font-mono tabular-nums">
                                  #{idx + 1}
                                </td>
                                <th scope="row" className="px-4 py-2.5 text-[var(--ink)]">
                                  {stu.name}
                                </th>
                                <td data-label="Reg. No." className="px-4 py-2.5 font-mono">
                                  {stu.regNo}
                                </td>
                                <td data-label="Home Dept" className="px-4 py-2.5">
                                  <DeptBadge code={stu.deptCode} compact />{' '}
                                  <span className="ml-1 text-[var(--ink-muted)]">{stu.section}</span>
                                </td>
                                <td
                                  data-label="CGPA"
                                  className="px-4 py-2.5 font-mono font-semibold tabular-nums"
                                >
                                  {stu.cgpaDisplay}
                                </td>
                                <td data-label="Allocated Dept" className="px-4 py-2.5">
                                  {stu.allocatedDeptCode && (
                                    <DeptBadge code={stu.allocatedDeptCode} showFull />
                                  )}
                                </td>
                                <td data-label="Choice Got" className="px-4 py-2.5 font-semibold">
                                  Choice #{stu.allocatedPreferenceRank}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>
              </Tabs.Panel>
            </Tabs.Root>
          </div>
        )}
      </main>
    </div>
  );
}
