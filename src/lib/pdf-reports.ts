'use client';

import { DEPARTMENT_BY_CODE } from '@/lib/departments';
import type { DepartmentRecord, StudentProgressRecord } from '@/lib/types';

export async function downloadAllocationPdfReport(
  students: StudentProgressRecord[],
  departments: DepartmentRecord[]
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const nowStr = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Puducherry Technological University — B.Tech Batch 2025–2029', 40, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(80, 90, 105);
  doc.text(`Ancillary Course CGPA Merit Allocation Report · Generated ${nowStr}`, 40, 58);
  doc.setTextColor(17, 24, 39);

  // Table 1: Department Seat Summary
  const summaryBody = departments.map((d) => {
    const deptAllocated = students.filter((s) => s.allocatedDeptCode === d.code);
    const limit = d.seatLimit ?? 0;
    const c1 = deptAllocated.filter((s) => s.allocatedPreferenceRank === 1).length;
    const c2 = deptAllocated.filter((s) => s.allocatedPreferenceRank === 2).length;
    const c3 = deptAllocated.filter((s) => (s.allocatedPreferenceRank ?? 99) >= 3).length;
    return [
      d.code,
      d.name,
      String(limit),
      String(deptAllocated.length),
      String(Math.max(0, limit - deptAllocated.length)),
      String(c1),
      String(c2),
      String(c3),
    ];
  });

  autoTable(doc, {
    startY: 72,
    head: [['Code', 'Ancillary Department', 'Seat Limit', 'Allocated', 'Remaining', 'Choice #1', 'Choice #2', 'Choice #3+']],
    body: summaryBody,
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  // Page 2+: Merit Allocation List
  const allocated = students
    .filter((s) => s.allocationStatus === 'allocated' && s.allocatedDeptCode)
    .sort((a, b) => {
      const diff = (b.cgpa ?? -1) - (a.cgpa ?? -1);
      if (Math.abs(diff) > 1e-9) return diff;
      return a.regNo.localeCompare(b.regNo);
    });

  if (allocated.length > 0) {
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`Allocated Students in CGPA Merit Order (${allocated.length})`, 40, 40);

    autoTable(doc, {
      startY: 54,
      head: [['Rank', 'Reg. No.', 'Student Name', 'Home Dept', 'Section', 'CGPA', 'Allocated Dept', 'Priority Got']],
      body: allocated.map((stu, idx) => [
        String(idx + 1),
        stu.regNo,
        stu.name,
        stu.deptCode,
        stu.section,
        stu.cgpaDisplay ?? '—',
        `${stu.allocatedDeptCode} · ${DEPARTMENT_BY_CODE.get(stu.allocatedDeptCode!)?.shortLabel ?? ''}`,
        stu.allocatedPreferenceRank ? `Choice #${stu.allocatedPreferenceRank}` : '—',
      ]),
      styles: { fontSize: 8, cellPadding: 4.5 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
  }

  doc.save('PTU-Ancillary-Allocation-Report.pdf');
}

export async function downloadPendingStudentsPdf(
  students: StudentProgressRecord[]
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');

  const pending = students
    .filter((s) => !s.submittedAt)
    .sort((a, b) => a.slNo - b.slNo);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('PTU B.Tech Batch 2025–2029 — Pending Students (Choices Not Filled)', 40, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(80, 90, 105);
  doc.text(`${pending.length} of ${students.length} students have not yet submitted ancillary choices.`, 40, 58);
  doc.setTextColor(17, 24, 39);

  autoTable(doc, {
    startY: 72,
    head: [['Sl No', 'Register No.', 'Student Name', 'Home Dept', 'Section', 'College Email', 'OTP Requests', 'Logins', 'Status']],
    body: pending.map((stu) => [
      String(stu.slNo),
      stu.regNo,
      stu.name,
      stu.deptCode,
      stu.section,
      stu.email,
      String(stu.otpRequestCount),
      String(stu.loginCount),
      stu.loginCount > 0 ? 'Logged In Only' : stu.otpRequestCount > 0 ? 'OTP Sent Only' : 'Not Started',
    ]),
    styles: { fontSize: 8, cellPadding: 4.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [254, 249, 195] },
  });

  doc.save('PTU-Ancillary-Not-Submitted.pdf');
}
