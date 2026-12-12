import type { DepartmentMeta, DeptCode } from '@/lib/types';

export const DEPARTMENTS: DepartmentMeta[] = [
  { code: 'CE', name: 'Civil Engineering', shortLabel: 'Civil', sortOrder: 1 },
  { code: 'ME', name: 'Mechanical Engineering', shortLabel: 'Mechanical', sortOrder: 2 },
  {
    code: 'ECE',
    name: 'Electronics and Communication Engineering',
    shortLabel: 'ECE',
    sortOrder: 3,
  },
  {
    code: 'CSE',
    name: 'Computer Science and Engineering',
    shortLabel: 'CSE',
    sortOrder: 4,
  },
  {
    code: 'EEE',
    name: 'Electrical and Electronics Engineering',
    shortLabel: 'EEE',
    sortOrder: 5,
  },
  {
    code: 'EIE',
    name: 'Electronics and Instrumentation Engineering',
    shortLabel: 'EIE',
    sortOrder: 6,
  },
  { code: 'CHE', name: 'Chemical Engineering', shortLabel: 'Chemical', sortOrder: 7 },
  { code: 'IT', name: 'Information Technology', shortLabel: 'IT', sortOrder: 8 },
  {
    code: 'MTE',
    name: 'Mechatronics Engineering',
    shortLabel: 'Mechatronics',
    sortOrder: 9,
  },
];

export const DEPARTMENT_BY_CODE = new Map<DeptCode, DepartmentMeta>(
  DEPARTMENTS.map((d) => [d.code, d])
);

export const VALID_DEPT_CODES = new Set<DeptCode>(DEPARTMENTS.map((d) => d.code));

/**
 * Eligibility rules:
 * 1. Own home department is always excluded.
 * 2. CSE students cannot choose IT, and IT students cannot choose CSE.
 * 3. Students from all other departments can choose any department except their own (including both CSE and IT).
 */
export function isDepartmentEligibleForStudent(
  studentHomeDept: DeptCode,
  candidateDept: DeptCode
): boolean {
  if (candidateDept === studentHomeDept) return false;
  if (studentHomeDept === 'CSE' && candidateDept === 'IT') return false;
  if (studentHomeDept === 'IT' && candidateDept === 'CSE') return false;
  return true;
}

export function getEligibleDepartments(studentHomeDept: DeptCode): DepartmentMeta[] {
  return DEPARTMENTS.filter((dept) => isDepartmentEligibleForStudent(studentHomeDept, dept.code));
}

export function getExcludedDepartments(studentHomeDept: DeptCode): DepartmentMeta[] {
  return DEPARTMENTS.filter((dept) => !isDepartmentEligibleForStudent(studentHomeDept, dept.code));
}

export function validateStudentPreferences(
  studentHomeDept: DeptCode,
  preferences: unknown
): { valid: boolean; error?: string; normalized: DeptCode[] } {
  if (!Array.isArray(preferences)) {
    return { valid: false, error: 'Preferences must be a ranked list of departments.', normalized: [] };
  }

  const eligible = getEligibleDepartments(studentHomeDept);
  const eligibleSet = new Set<DeptCode>(eligible.map((d) => d.code));
  const seen = new Set<DeptCode>();
  const normalized: DeptCode[] = [];

  for (const item of preferences) {
    const code = String(item || '').trim().toUpperCase() as DeptCode;
    if (!VALID_DEPT_CODES.has(code)) {
      return { valid: false, error: `Unknown department code: ${item}`, normalized: [] };
    }
    if (!eligibleSet.has(code)) {
      if (code === studentHomeDept) {
        return {
          valid: false,
          error: `You cannot select your own home department (${code}).`,
          normalized: [],
        };
      }
      return {
        valid: false,
        error: `Students from ${studentHomeDept} are not eligible to select ${code}.`,
        normalized: [],
      };
    }
    if (seen.has(code)) {
      return {
        valid: false,
        error: `Duplicate choice detected for ${code}. Each department can only appear once.`,
        normalized: [],
      };
    }
    seen.add(code);
    normalized.push(code);
  }

  if (normalized.length !== eligible.length) {
    return {
      valid: false,
      error: `Please rank all ${eligible.length} eligible departments in priority order (currently ${normalized.length}).`,
      normalized: [],
    };
  }

  return { valid: true, normalized };
}

export function normalizeStudentEmailOrRegNo(
  input: string
): { regNo: string; email: string } | { error: string } {
  const raw = input.trim().toLowerCase();
  if (!raw) {
    return { error: 'Enter your Register Number or @ptuniv.edu.in college email.' };
  }

  if (raw.includes('@')) {
    const match = /^(\d{10})@ptuniv\.edu\.in$/.exec(raw);
    if (!match) {
      return {
        error: 'Email must follow the exact format <10-digit Register No>@ptuniv.edu.in.',
      };
    }
    return { regNo: match[1], email: `${match[1]}@ptuniv.edu.in` };
  }

  if (/^\d{10}$/.test(raw)) {
    return { regNo: raw, email: `${raw}@ptuniv.edu.in` };
  }

  return {
    error: 'Enter a valid 10-digit Register Number or <regNo>@ptuniv.edu.in email.',
  };
}
