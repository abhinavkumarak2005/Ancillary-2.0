export type DeptCode =
  | 'CE'
  | 'ME'
  | 'ECE'
  | 'CSE'
  | 'EEE'
  | 'EIE'
  | 'CHE'
  | 'IT'
  | 'MTE';

export interface DepartmentMeta {
  code: DeptCode;
  name: string;
  shortLabel: string;
  sortOrder: number;
}

export interface DepartmentRecord extends DepartmentMeta {
  seatLimit: number | null;
}

export interface StudentRecord {
  slNo: number;
  sectionSlNo: number;
  regNo: string;
  name: string;
  deptCode: DeptCode;
  deptName: string;
  section: string;
  batch: string;
  email: string;
}

export type AllocationStatus =
  | 'pending'
  | 'allocated'
  | 'unallocated_full'
  | 'unallocated_no_choices'
  | 'unallocated_no_cgpa';

export interface StudentProgressRecord extends StudentRecord {
  cgpa: number | null;
  cgpaDisplay: string | null;
  cgpaUpdatedAt: string | null;
  otpRequestCount: number;
  lastOtpRequestedAt: string | null;
  lastOtpError: string | null;
  loginCount: number;
  firstLoginAt: string | null;
  lastLoginAt: string | null;
  preferences: DeptCode[] | null;
  submittedAt: string | null;
  choicesUpdatedAt: string | null;
  editCount: number;
  allocatedDeptCode: DeptCode | null;
  allocatedPreferenceRank: number | null;
  allocationStatus: AllocationStatus;
  allocatedAt: string | null;
}

export interface PortalSettings {
  acceptingResponses: boolean;
  allowEdits: boolean;
  seatLimitsConfigured: boolean;
  resultsPublished: boolean;
  resultsPublishedAt: string | null;
  lastAllocationAt: string | null;
  lastCgpaUploadAt: string | null;
}

export interface PublicOverviewResponse {
  setupRequired: boolean;
  setupError?: string;
  schemaSql?: string;
  settings: PortalSettings;
  stats: {
    totalStudents: number;
    submittedCount: number;
    loggedInCount: number;
    otpRequestedCount: number;
    pendingCount: number;
    totalDepartments: number;
  };
}

export interface StudentSessionPayload {
  student: StudentProgressRecord;
  eligibleDepartments: DepartmentMeta[];
  settings: PortalSettings;
}

export interface AdminDashboardResponse {
  setupRequired: boolean;
  setupError?: string;
  schemaSql?: string;
  settings: PortalSettings;
  departments: DepartmentRecord[];
  students: StudentProgressRecord[];
  recentLogs: {
    id: string;
    role: 'student' | 'admin';
    regNo: string | null;
    studentName: string | null;
    eventType: string;
    detail: string | null;
    createdAt: string;
  }[];
  summary: {
    totalStudents: number;
    submittedCount: number;
    pendingCount: number;
    loggedInCount: number;
    otpRequestedCount: number;
    totalOtpPresses: number;
    cgpaUploadedCount: number;
    allocatedCount: number;
    unallocatedFullCount: number;
    totalSeatCapacity: number;
  };
}
