import { DEPARTMENTS, isDepartmentEligibleForStudent } from '@/lib/departments';
import type { AllocationStatus, DepartmentRecord, DeptCode, StudentProgressRecord } from '@/lib/types';

export interface AllocationUpdateRow {
  regNo: string;
  allocatedDeptCode: DeptCode | null;
  allocatedPreferenceRank: number | null;
  allocationStatus: AllocationStatus;
}

export interface DepartmentAllocationSummary {
  code: DeptCode;
  name: string;
  seatLimit: number;
  allocatedCount: number;
  remainingSeats: number;
  firstChoiceDemand: number;
  choice1Allocated: number;
  choice2Allocated: number;
  choice3PlusAllocated: number;
}

export interface AllocationRunResult {
  updates: AllocationUpdateRow[];
  departmentSummary: DepartmentAllocationSummary[];
  totals: {
    totalStudents: number;
    submittedWithCgpa: number;
    allocatedCount: number;
    unallocatedFullCount: number;
    unallocatedNoChoicesCount: number;
    unallocatedNoCgpaCount: number;
    totalSeatsConfigured: number;
  };
}

/**
 * Runs deterministic CGPA-based merit priority allocation:
 * - Students who submitted choices AND have a CGPA are ordered by highest CGPA first
 *   (tie-breaker: earlier submission timestamp, then register number ascending).
 * - For each student in merit order, iterate through preferences[0..N] in priority order.
 * - Defense-in-depth eligibility check: own home department is excluded, and CSE <-> IT cannot cross-select.
 * - Assigns the highest-priority department that still has remaining seats.
 */
export function runCgpaPriorityAllocation(
  students: StudentProgressRecord[],
  departments: DepartmentRecord[]
): AllocationRunResult {
  const remaining = new Map<DeptCode, number>();
  const seatLimitMap = new Map<DeptCode, number>();

  for (const dept of departments) {
    const cap = Math.max(0, Number(dept.seatLimit ?? 0));
    remaining.set(dept.code, cap);
    seatLimitMap.set(dept.code, cap);
  }

  const firstChoiceDemand = new Map<DeptCode, number>();
  const choice1Allocated = new Map<DeptCode, number>();
  const choice2Allocated = new Map<DeptCode, number>();
  const choice3PlusAllocated = new Map<DeptCode, number>();

  for (const dept of DEPARTMENTS) {
    firstChoiceDemand.set(dept.code, 0);
    choice1Allocated.set(dept.code, 0);
    choice2Allocated.set(dept.code, 0);
    choice3PlusAllocated.set(dept.code, 0);
  }

  const eligibleForMerit: StudentProgressRecord[] = [];
  const updates: AllocationUpdateRow[] = [];

  let unallocatedNoChoicesCount = 0;
  let unallocatedNoCgpaCount = 0;

  for (const student of students) {
    const hasChoices = Array.isArray(student.preferences) && student.preferences.length > 0;
    if (hasChoices && student.preferences![0]) {
      const firstPref = student.preferences![0];
      firstChoiceDemand.set(firstPref, (firstChoiceDemand.get(firstPref) ?? 0) + 1);
    }

    if (!hasChoices) {
      unallocatedNoChoicesCount += 1;
      updates.push({
        regNo: student.regNo,
        allocatedDeptCode: null,
        allocatedPreferenceRank: null,
        allocationStatus: 'unallocated_no_choices',
      });
      continue;
    }

    if (student.cgpa === null || Number.isNaN(student.cgpa)) {
      unallocatedNoCgpaCount += 1;
      updates.push({
        regNo: student.regNo,
        allocatedDeptCode: null,
        allocatedPreferenceRank: null,
        allocationStatus: 'unallocated_no_cgpa',
      });
      continue;
    }

    eligibleForMerit.push(student);
  }

  // Highest CGPA first; deterministic tie-breaker by earlier submission then regNo
  eligibleForMerit.sort((a, b) => {
    const cgpaDiff = (b.cgpa ?? -1) - (a.cgpa ?? -1);
    if (Math.abs(cgpaDiff) > 1e-9) return cgpaDiff;

    const subA = a.submittedAt ? new Date(a.submittedAt).getTime() : Number.MAX_SAFE_INTEGER;
    const subB = b.submittedAt ? new Date(b.submittedAt).getTime() : Number.MAX_SAFE_INTEGER;
    if (subA !== subB) return subA - subB;

    return a.regNo.localeCompare(b.regNo);
  });

  let allocatedCount = 0;
  let unallocatedFullCount = 0;

  for (const student of eligibleForMerit) {
    const prefs = student.preferences ?? [];
    let assignedDept: DeptCode | null = null;
    let assignedRank: number | null = null;

    for (let i = 0; i < prefs.length; i++) {
      const candidate = prefs[i];
      if (!isDepartmentEligibleForStudent(student.deptCode, candidate)) {
        continue;
      }
      const left = remaining.get(candidate) ?? 0;
      if (left > 0) {
        remaining.set(candidate, left - 1);
        assignedDept = candidate;
        assignedRank = i + 1;
        break;
      }
    }

    if (assignedDept && assignedRank !== null) {
      allocatedCount += 1;
      if (assignedRank === 1) {
        choice1Allocated.set(assignedDept, (choice1Allocated.get(assignedDept) ?? 0) + 1);
      } else if (assignedRank === 2) {
        choice2Allocated.set(assignedDept, (choice2Allocated.get(assignedDept) ?? 0) + 1);
      } else {
        choice3PlusAllocated.set(assignedDept, (choice3PlusAllocated.get(assignedDept) ?? 0) + 1);
      }

      updates.push({
        regNo: student.regNo,
        allocatedDeptCode: assignedDept,
        allocatedPreferenceRank: assignedRank,
        allocationStatus: 'allocated',
      });
    } else {
      unallocatedFullCount += 1;
      updates.push({
        regNo: student.regNo,
        allocatedDeptCode: null,
        allocatedPreferenceRank: null,
        allocationStatus: 'unallocated_full',
      });
    }
  }

  let totalSeatsConfigured = 0;
  const departmentSummary: DepartmentAllocationSummary[] = DEPARTMENTS.map((dept) => {
    const seatLimit = seatLimitMap.get(dept.code) ?? 0;
    const remainingSeats = remaining.get(dept.code) ?? 0;
    const allocated = seatLimit - remainingSeats;
    totalSeatsConfigured += seatLimit;
    return {
      code: dept.code,
      name: dept.name,
      seatLimit,
      allocatedCount: allocated,
      remainingSeats,
      firstChoiceDemand: firstChoiceDemand.get(dept.code) ?? 0,
      choice1Allocated: choice1Allocated.get(dept.code) ?? 0,
      choice2Allocated: choice2Allocated.get(dept.code) ?? 0,
      choice3PlusAllocated: choice3PlusAllocated.get(dept.code) ?? 0,
    };
  });

  return {
    updates,
    departmentSummary,
    totals: {
      totalStudents: students.length,
      submittedWithCgpa: eligibleForMerit.length,
      allocatedCount,
      unallocatedFullCount,
      unallocatedNoChoicesCount,
      unallocatedNoCgpaCount,
      totalSeatsConfigured,
    },
  };
}
