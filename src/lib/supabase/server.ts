import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { BATCH_2025_2029_STUDENTS } from '@/data/students';
import { DEPARTMENTS } from '@/lib/departments';
import type {
  AdminDashboardResponse,
  AllocationStatus,
  DepartmentRecord,
  DeptCode,
  PortalSettings,
  PublicOverviewResponse,
  StudentProgressRecord,
} from '@/lib/types';

function getEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function createSupabaseAdmin() {
  const url = getEnv('NEXT_PUBLIC_SUPABASE_URL');
  const secretKey = getEnv('SUPABASE_SECRET_KEY');
  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function formatSupabaseError(
  error: unknown,
  fallback = 'Unable to connect to Supabase.'
): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const err = error as { message?: string; hint?: string; details?: string };
    if (err.message) {
      return err.hint ? `${err.message} (${err.hint})` : err.message;
    }
  }
  return fallback;
}

export function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string };
  return (
    err.code === '42501' ||
    Boolean(err.message && /permission denied/i.test(err.message))
  );
}

export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string };
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    Boolean(err.message && /could not find the table|relation .* does not exist/i.test(err.message))
  );
}

export async function readSchemaSql(): Promise<string | undefined> {
  try {
    return await readFile(path.join(process.cwd(), 'supabase', 'schema.sql'), 'utf8');
  } catch {
    return undefined;
  }
}

async function setupErrorResponse(error: unknown): Promise<{
  setupRequired: boolean;
  setupError?: string;
  schemaSql?: string;
} | null> {
  if (isMissingTableError(error)) {
    return {
      setupRequired: true,
      setupError:
        'Supabase database tables are not created yet. Run supabase/schema.sql once in your Supabase SQL Editor.',
      schemaSql: await readSchemaSql(),
    };
  }
  if (isPermissionDeniedError(error)) {
    return {
      setupRequired: true,
      setupError:
        'Supabase tables exist, but service_role permission grants are missing. Re-run the updated supabase/schema.sql in your Supabase SQL Editor.',
      schemaSql: await readSchemaSql(),
    };
  }
  return null;
}

let dbSeededVerified = false;

export async function ensureDatabaseSeeded(): Promise<{
  setupRequired: boolean;
  setupError?: string;
  schemaSql?: string;
}> {
  if (dbSeededVerified) {
    return { setupRequired: false };
  }

  const supabase = createSupabaseAdmin();

  const [deptCheck, stuCheck] = await Promise.all([
    supabase.from('departments').select('code', { count: 'exact' }).limit(1),
    supabase.from('students').select('reg_no', { count: 'exact' }).limit(1),
  ]);

  if (deptCheck.error) {
    const setupRes = await setupErrorResponse(deptCheck.error);
    if (setupRes) return setupRes;
    throw deptCheck.error;
  }

  if (stuCheck.error) {
    const setupRes = await setupErrorResponse(stuCheck.error);
    if (setupRes) return setupRes;
    throw stuCheck.error;
  }

  const deptCount = deptCheck.count;
  const studentCount = stuCheck.count;

  if (!deptCount || deptCount < DEPARTMENTS.length) {
    const deptRows = DEPARTMENTS.map((d) => ({
      code: d.code,
      name: d.name,
      short_label: d.shortLabel,
      sort_order: d.sortOrder,
    }));

    const { error: upsertDeptErr } = await supabase
      .from('departments')
      .upsert(deptRows, { onConflict: 'code', ignoreDuplicates: true });

    if (upsertDeptErr) {
      const setupRes = await setupErrorResponse(upsertDeptErr);
      if (setupRes) return setupRes;
      throw upsertDeptErr;
    }
  }

  // Ensure portal_settings singleton row exists
  const { error: settingsErr } = await supabase
    .from('portal_settings')
    .upsert(
      {
        id: 1,
        accepting_responses: true,
        allow_edits: true,
        seat_limits_configured: false,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    );

  if (settingsErr) {
    const setupRes = await setupErrorResponse(settingsErr);
    if (setupRes) return setupRes;
    throw settingsErr;
  }

  if (!studentCount || studentCount < BATCH_2025_2029_STUDENTS.length) {
    const rows = BATCH_2025_2029_STUDENTS.map((s) => ({
      reg_no: s.regNo,
      sl_no: s.slNo,
      section_sl_no: s.sectionSlNo,
      name: s.name,
      dept_code: s.deptCode,
      dept_name: s.deptName,
      section: s.section,
      batch: s.batch,
      email: s.email,
    }));

    const chunkSize = 250;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const { error: upsertErr } = await supabase
        .from('students')
        .upsert(chunk, { onConflict: 'reg_no', ignoreDuplicates: true });
      if (upsertErr) throw upsertErr;
    }
  }

  dbSeededVerified = true;
  return { setupRequired: false };
}

export async function fetchPortalSettings(): Promise<PortalSettings> {
  const supabase = createSupabaseAdmin();
  const { data, error } = await supabase
    .from('portal_settings')
    .select('*')
    .eq('id', 1)
    .single();

  if (error) throw error;

  return {
    acceptingResponses: Boolean(data.accepting_responses),
    allowEdits: Boolean(data.allow_edits),
    seatLimitsConfigured: Boolean(data.seat_limits_configured),
    resultsPublished: Boolean(data.results_published),
    resultsPublishedAt: data.results_published_at ?? null,
    lastAllocationAt: data.last_allocation_at ?? null,
    lastCgpaUploadAt: data.last_cgpa_upload_at ?? null,
  };
}

export async function fetchDepartments(): Promise<DepartmentRecord[]> {
  const supabase = createSupabaseAdmin();
  const { data, error } = await supabase
    .from('departments')
    .select('*')
    .order('sort_order', { ascending: true });

  if (error) throw error;

  return (data || []).map((row) => ({
    code: row.code as DeptCode,
    name: row.name,
    shortLabel: row.short_label,
    sortOrder: row.sort_order,
    seatLimit: row.seat_limit === null || row.seat_limit === undefined ? null : Number(row.seat_limit),
  }));
}

interface RawStudentRow {
  reg_no: string;
  sl_no: number;
  section_sl_no: number;
  name: string;
  dept_code: DeptCode;
  dept_name: string;
  section: string;
  batch: string;
  email: string;
  cgpa: number | string | null;
  cgpa_display: string | null;
  cgpa_updated_at: string | null;
  otp_request_count: number;
  last_otp_requested_at: string | null;
  last_otp_error: string | null;
  login_count: number;
  first_login_at: string | null;
  last_login_at: string | null;
  allocated_dept_code: DeptCode | null;
  allocated_preference_rank: number | null;
  allocation_status: AllocationStatus | null;
  allocated_at: string | null;
}

interface RawChoiceRow {
  reg_no: string;
  preferences: string[];
  submitted_at: string;
  updated_at: string;
  edit_count: number;
}

function mapStudentProgress(
  row: RawStudentRow,
  choice?: RawChoiceRow
): StudentProgressRecord {
  return {
    slNo: row.sl_no,
    sectionSlNo: row.section_sl_no,
    regNo: row.reg_no,
    name: row.name,
    deptCode: row.dept_code,
    deptName: row.dept_name,
    section: row.section,
    batch: row.batch,
    email: row.email,
    cgpa: row.cgpa === null || row.cgpa === undefined ? null : Number(row.cgpa),
    cgpaDisplay: row.cgpa_display ?? null,
    cgpaUpdatedAt: row.cgpa_updated_at ?? null,
    otpRequestCount: Number(row.otp_request_count ?? 0),
    lastOtpRequestedAt: row.last_otp_requested_at ?? null,
    lastOtpError: row.last_otp_error ?? null,
    loginCount: Number(row.login_count ?? 0),
    firstLoginAt: row.first_login_at ?? null,
    lastLoginAt: row.last_login_at ?? null,
    preferences: choice ? (choice.preferences as DeptCode[]) : null,
    submittedAt: choice?.submitted_at ?? null,
    choicesUpdatedAt: choice?.updated_at ?? null,
    editCount: Number(choice?.edit_count ?? 0),
    allocatedDeptCode: row.allocated_dept_code ?? null,
    allocatedPreferenceRank:
      row.allocated_preference_rank === null || row.allocated_preference_rank === undefined
        ? null
        : Number(row.allocated_preference_rank),
    allocationStatus: (row.allocation_status ?? 'pending') as AllocationStatus,
    allocatedAt: row.allocated_at ?? null,
  };
}

export async function fetchAllStudentProgress(): Promise<StudentProgressRecord[]> {
  const supabase = createSupabaseAdmin();

  const [studentsRes, choicesRes] = await Promise.all([
    supabase
      .from('students')
      .select('*')
      .order('sl_no', { ascending: true })
      .range(0, 1999),
    supabase.from('student_choices').select('*').range(0, 1999),
  ]);

  if (studentsRes.error) throw studentsRes.error;
  if (choicesRes.error) throw choicesRes.error;

  const choiceByReg = new Map<string, RawChoiceRow>(
    ((choicesRes.data || []) as RawChoiceRow[]).map((c) => [c.reg_no, c])
  );

  return ((studentsRes.data || []) as RawStudentRow[]).map((row) =>
    mapStudentProgress(row, choiceByReg.get(row.reg_no))
  );
}

export async function fetchSingleStudentProgress(
  regNo: string
): Promise<StudentProgressRecord | null> {
  const supabase = createSupabaseAdmin();

  const [stuRes, choiceRes] = await Promise.all([
    supabase.from('students').select('*').eq('reg_no', regNo).maybeSingle(),
    supabase.from('student_choices').select('*').eq('reg_no', regNo).maybeSingle(),
  ]);

  if (stuRes.error) throw stuRes.error;
  if (choiceRes.error) throw choiceRes.error;
  if (!stuRes.data) return null;

  return mapStudentProgress(
    stuRes.data as RawStudentRow,
    (choiceRes.data as RawChoiceRow | null) ?? undefined
  );
}

export function redactUnpublishedAllocation(
  student: StudentProgressRecord,
  settings: PortalSettings
): StudentProgressRecord {
  if (settings.resultsPublished) return student;
  return {
    ...student,
    allocatedDeptCode: null,
    allocatedPreferenceRank: null,
    allocationStatus: 'pending',
    allocatedAt: null,
  };
}

export async function fetchPublicOverview(): Promise<PublicOverviewResponse> {
  const seed = await ensureDatabaseSeeded();
  if (seed.setupRequired) {
    return {
      setupRequired: true,
      setupError: seed.setupError,
      schemaSql: seed.schemaSql,
      settings: {
        acceptingResponses: true,
        allowEdits: true,
        seatLimitsConfigured: false,
        resultsPublished: false,
        resultsPublishedAt: null,
        lastAllocationAt: null,
        lastCgpaUploadAt: null,
      },
      stats: {
        totalStudents: BATCH_2025_2029_STUDENTS.length,
        submittedCount: 0,
        loggedInCount: 0,
        otpRequestedCount: 0,
        pendingCount: BATCH_2025_2029_STUDENTS.length,
        totalDepartments: DEPARTMENTS.length,
      },
    };
  }

  const supabase = createSupabaseAdmin();
  const [settings, totalRes, submittedRes, loggedInRes, otpReqRes] = await Promise.all([
    fetchPortalSettings(),
    supabase.from('students').select('reg_no', { count: 'exact' }).limit(1),
    supabase.from('student_choices').select('reg_no', { count: 'exact' }).limit(1),
    supabase.from('students').select('reg_no', { count: 'exact' }).gt('login_count', 0).limit(1),
    supabase
      .from('students')
      .select('reg_no', { count: 'exact' })
      .gt('otp_request_count', 0)
      .limit(1),
  ]);

  if (totalRes.error) throw totalRes.error;
  if (submittedRes.error) throw submittedRes.error;
  if (loggedInRes.error) throw loggedInRes.error;
  if (otpReqRes.error) throw otpReqRes.error;

  const totalStudents = totalRes.count ?? BATCH_2025_2029_STUDENTS.length;
  const submittedCount = submittedRes.count ?? 0;

  return {
    setupRequired: false,
    settings,
    stats: {
      totalStudents,
      submittedCount,
      loggedInCount: loggedInRes.count ?? 0,
      otpRequestedCount: otpReqRes.count ?? 0,
      pendingCount: Math.max(0, totalStudents - submittedCount),
      totalDepartments: DEPARTMENTS.length,
    },
  };
}

export async function fetchAdminDashboardData(): Promise<AdminDashboardResponse> {
  const seed = await ensureDatabaseSeeded();
  if (seed.setupRequired) {
    return {
      setupRequired: true,
      setupError: seed.setupError,
      schemaSql: seed.schemaSql,
      settings: {
        acceptingResponses: true,
        allowEdits: true,
        seatLimitsConfigured: false,
        resultsPublished: false,
        resultsPublishedAt: null,
        lastAllocationAt: null,
        lastCgpaUploadAt: null,
      },
      departments: DEPARTMENTS.map((d) => ({ ...d, seatLimit: null })),
      students: [],
      recentLogs: [],
      summary: {
        totalStudents: BATCH_2025_2029_STUDENTS.length,
        submittedCount: 0,
        pendingCount: BATCH_2025_2029_STUDENTS.length,
        loggedInCount: 0,
        otpRequestedCount: 0,
        totalOtpPresses: 0,
        cgpaUploadedCount: 0,
        allocatedCount: 0,
        unallocatedFullCount: 0,
        totalSeatCapacity: 0,
      },
    };
  }

  const supabase = createSupabaseAdmin();
  const [settings, departments, students, logsRes] = await Promise.all([
    fetchPortalSettings(),
    fetchDepartments(),
    fetchAllStudentProgress(),
    supabase
      .from('otp_logs')
      .select('id, role, reg_no, event_type, detail, created_at')
      .order('created_at', { ascending: false })
      .limit(80),
  ]);

  if (logsRes.error) throw logsRes.error;

  const nameByReg = new Map<string, string>(students.map((s) => [s.regNo, s.name]));

  let submittedCount = 0;
  let loggedInCount = 0;
  let otpRequestedCount = 0;
  let totalOtpPresses = 0;
  let cgpaUploadedCount = 0;
  let allocatedCount = 0;
  let unallocatedFullCount = 0;

  for (const s of students) {
    if (s.submittedAt) submittedCount += 1;
    if (s.loginCount > 0) loggedInCount += 1;
    if (s.otpRequestCount > 0) otpRequestedCount += 1;
    totalOtpPresses += s.otpRequestCount;
    if (s.cgpa !== null) cgpaUploadedCount += 1;
    if (s.allocationStatus === 'allocated') allocatedCount += 1;
    if (s.allocationStatus === 'unallocated_full') unallocatedFullCount += 1;
  }

  const totalSeatCapacity = departments.reduce((sum, d) => sum + (d.seatLimit ?? 0), 0);

  return {
    setupRequired: false,
    settings,
    departments,
    students,
    recentLogs: (logsRes.data || []).map((log) => ({
      id: log.id,
      role: log.role as 'student' | 'admin',
      regNo: log.reg_no ?? null,
      studentName: log.reg_no ? nameByReg.get(log.reg_no) ?? null : null,
      eventType: log.event_type,
      detail: log.detail ?? null,
      createdAt: log.created_at,
    })),
    summary: {
      totalStudents: students.length,
      submittedCount,
      pendingCount: Math.max(0, students.length - submittedCount),
      loggedInCount,
      otpRequestedCount,
      totalOtpPresses,
      cgpaUploadedCount,
      allocatedCount,
      unallocatedFullCount,
      totalSeatCapacity,
    },
  };
}

export async function logPortalEvent(params: {
  role: 'student' | 'admin';
  regNo?: string | null;
  eventType:
    | 'otp_requested'
    | 'otp_sent'
    | 'otp_failed'
    | 'login_verified'
    | 'login_rejected'
    | 'choices_submitted'
    | 'choices_updated';
  detail?: string;
}): Promise<void> {
  const supabase = createSupabaseAdmin();
  await supabase.from('otp_logs').insert({
    role: params.role,
    reg_no: params.regNo ?? null,
    event_type: params.eventType,
    detail: params.detail ?? null,
  });
}
