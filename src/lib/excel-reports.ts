import ExcelJS from 'exceljs';
import { DEPARTMENT_BY_CODE, DEPARTMENTS } from '@/lib/departments';
import { runCgpaPriorityAllocation } from '@/lib/allocation';
import type { DepartmentRecord, StudentProgressRecord } from '@/lib/types';

function formatIst(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function styleHeaderRow(row: ExcelJS.Row, fillArgb = 'FF0F172A'): void {
  row.height = 28;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
}

function styleDataRow(
  row: ExcelJS.Row,
  fillArgb?: string,
  bold = false
): void {
  row.height = 22;
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { name: 'Calibri', size: 10.5, bold, color: { argb: 'FF111827' } };
    if (fillArgb) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
    }
    cell.alignment = { vertical: 'middle', wrapText: false };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    };
  });
}

function addTitleBanner(
  ws: ExcelJS.Worksheet,
  title: string,
  subtitle: string,
  colSpan: number
): void {
  const r1 = ws.addRow([title]);
  r1.height = 28;
  ws.mergeCells(1, 1, 1, colSpan);
  r1.getCell(1).font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0F172A' } };
  r1.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  const r2 = ws.addRow([subtitle]);
  r2.height = 20;
  ws.mergeCells(2, 1, 2, colSpan);
  r2.getCell(1).font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  r2.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  ws.addRow([]);
}

/**
 * Generates the clean CGPA entry Excel template pre-populated with all 733 Batch 2025-2029 students.
 */
export async function buildCgpaTemplateWorkbook(
  students: StudentProgressRecord[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PTU Ancillary Choice Portal';
  wb.created = new Date();

  const ws = wb.addWorksheet('CGPA Entry', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  addTitleBanner(
    ws,
    'PTU B.Tech Batch 2025–2029 — Student CGPA Upload Template',
    'Fill the CGPA column (0.000 to 10.000) without modifying Register No., then re-upload this Excel file in the Admin Dashboard.',
    7
  );

  const header = ws.addRow([
    'Sl. No.',
    'Register No.',
    'Student Name',
    'Home Dept',
    'Section',
    'Batch',
    'CGPA',
  ]);
  styleHeaderRow(header);
  header.getCell(7).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0066CC' } };
  header.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };

  ws.columns = [
    { width: 10 },
    { width: 16 },
    { width: 34 },
    { width: 14 },
    { width: 12 },
    { width: 13 },
    { width: 14 },
  ];

  const ordered = [...students].sort((a, b) => a.slNo - b.slNo);
  for (const stu of ordered) {
    const row = ws.addRow([
      stu.slNo,
      stu.regNo,
      stu.name,
      stu.deptCode,
      stu.section,
      stu.batch,
      stu.cgpa !== null ? Number(stu.cgpa) : null,
    ]);
    styleDataRow(row);
    row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(2).font = { name: 'Consolas', size: 10.5, color: { argb: 'FF111827' } };
    row.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(6).alignment = { vertical: 'middle', horizontal: 'center' };

    const cgpaCell = row.getCell(7);
    cgpaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    cgpaCell.alignment = { vertical: 'middle', horizontal: 'center' };
    cgpaCell.numFmt = '0.000';
  }

  ws.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4 + ordered.length, column: 7 },
  };

  const instructions = wb.addWorksheet('Instructions');
  addTitleBanner(
    instructions,
    'Instructions for Filling Student CGPA',
    'Follow these rules before uploading back into the PTU Ancillary Admin Console.',
    2
  );
  const instHeader = instructions.addRow(['Rule', 'Details']);
  styleHeaderRow(instHeader);
  instructions.columns = [{ width: 26 }, { width: 78 }];
  const rules = [
    ['Do not change Register No.', 'Register No. (Column B) is used to match each student in the nominal roll.'],
    ['Valid CGPA range', 'Enter numeric CGPA values between 0.000 and 10.000 (e.g. 8.75 or 9.120).'],
    ['Repeaters / NIL CGPA', 'Leave blank or enter 0 if a student has no CGPA yet.'],
    ['Excel or CSV supported', 'You can upload this .xlsx workbook directly (even if edited in Excel or Google Sheets).'],
  ];
  for (const [k, v] of rules) {
    const r = instructions.addRow([k, v]);
    styleDataRow(r);
    r.getCell(1).font = { name: 'Calibri', size: 10.5, bold: true };
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

/**
 * Parses an uploaded .xlsx or .csv CGPA file into validated updates.
 */
export interface ParsedCgpaUpload {
  matchedUpdates: { regNo: string; cgpa: number | null; cgpaDisplay: string | null }[];
  blankRegNos: string[];
  unknownRegNos: string[];
  invalidRows: { rowLabel: string; regNo: string; value: string; reason: string }[];
  scannedRows: number;
}

function normalizeHeaderKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function cellValueToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object' && val !== null) {
    if ('result' in val) return cellValueToString((val as { result?: unknown }).result);
    if ('text' in val) return String((val as { text?: unknown }).text ?? '');
    if ('richText' in val && Array.isArray((val as { richText?: { text: string }[] }).richText)) {
      return (val as { richText: { text: string }[] }).richText.map((t) => t.text).join('');
    }
  }
  return String(val).trim();
}

export async function parseCgpaUploadFile(
  buffer: Buffer,
  filename: string,
  knownRegNos: Set<string>
): Promise<ParsedCgpaUpload> {
  const isCsv = filename.toLowerCase().endsWith('.csv');
  const wb = new ExcelJS.Workbook();

  if (isCsv) {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    const ws = wb.addWorksheet('CSV');
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (const line of lines) {
      const cells: string[] = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i += 1;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === ',' && !inQuotes) {
          cells.push(cur);
          cur = '';
        } else {
          cur += ch;
        }
      }
      cells.push(cur);
      ws.addRow(cells);
    }
  } else {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await wb.xlsx.load(buffer as any);
  }

  const matchedMap = new Map<string, { regNo: string; cgpa: number | null; cgpaDisplay: string | null }>();
  const blankSet = new Set<string>();
  const unknownRegNos: string[] = [];
  const invalidRows: { rowLabel: string; regNo: string; value: string; reason: string }[] = [];
  let scannedRows = 0;
  let foundColumnsInAnySheet = false;

  for (const ws of wb.worksheets) {
    if (ws.name.toLowerCase() === 'instructions') continue;

    let headerRowNum = -1;
    let regCol = -1;
    let cgpaCol = -1;

    const maxHeaderScan = Math.min(20, ws.rowCount);
    for (let r = 1; r <= maxHeaderScan; r++) {
      const row = ws.getRow(r);
      let candidateReg = -1;
      let candidateCgpa = -1;
      row.eachCell((cell, colNumber) => {
        const norm = normalizeHeaderKey(cellValueToString(cell.value));
        if (
          norm === 'regno' ||
          norm === 'regnumber' ||
          norm === 'registerno' ||
          norm === 'registernumber'
        ) {
          candidateReg = colNumber;
        } else if (norm === 'cgpa' || norm === 'gpa' || norm === 'cgpa010') {
          candidateCgpa = colNumber;
        }
      });
      if (candidateReg !== -1 && candidateCgpa !== -1) {
        headerRowNum = r;
        regCol = candidateReg;
        cgpaCol = candidateCgpa;
        foundColumnsInAnySheet = true;
        break;
      }
    }

    if (headerRowNum === -1) continue;

    for (let r = headerRowNum + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const rawReg = cellValueToString(row.getCell(regCol).value);
      const rawCgpa = cellValueToString(row.getCell(cgpaCol).value);
      if (!rawReg && !rawCgpa) continue;

      scannedRows += 1;
      // Handle scientific notation / float formatting like "2501107001.0"
      const normalizedReg = rawReg.replace(/\.0+$/, '').trim();

      if (!knownRegNos.has(normalizedReg)) {
        if (normalizedReg) unknownRegNos.push(normalizedReg);
        continue;
      }

      if (!rawCgpa || /^(nil|na|n\/a|-|—)$/i.test(rawCgpa)) {
        blankSet.add(normalizedReg);
        continue;
      }

      const num = Number(rawCgpa);
      if (!Number.isFinite(num) || num < 0 || num > 10) {
        invalidRows.push({
          rowLabel: `${ws.name} row ${r}`,
          regNo: normalizedReg,
          value: rawCgpa,
          reason: 'CGPA must be a number between 0.000 and 10.000.',
        });
        continue;
      }

      const rounded = Math.round(num * 1000) / 1000;
      matchedMap.set(normalizedReg, {
        regNo: normalizedReg,
        cgpa: rounded,
        cgpaDisplay: rounded.toFixed(3),
      });
      blankSet.delete(normalizedReg);
    }
  }

  if (!foundColumnsInAnySheet) {
    throw new Error(
      'Could not locate "Register No." and "CGPA" columns. Please use the downloaded CGPA Excel template.'
    );
  }

  return {
    matchedUpdates: Array.from(matchedMap.values()),
    blankRegNos: Array.from(blankSet),
    unknownRegNos,
    invalidRows,
    scannedRows,
  };
}

/**
 * Generates the comprehensive multi-sheet CGPA Merit Allocation Excel report.
 */
export async function buildAllocationReportWorkbook(
  students: StudentProgressRecord[],
  departments: DepartmentRecord[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PTU Ancillary Choice Portal';
  wb.created = new Date();

  // Compute live allocation summary directly from current student state (or run engine cleanly)
  const sim = runCgpaPriorityAllocation(students, departments);
  const summaryByCode = new Map(sim.departmentSummary.map((s) => [s.code, s]));

  // Sheet 1: Seat Matrix & Summary
  const s1 = wb.addWorksheet('Seat Matrix & Summary', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  addTitleBanner(
    s1,
    'PTU B.Tech Batch 2025–2029 — Ancillary Department Seat Matrix & Allocation Summary',
    `Generated on ${formatIst(new Date().toISOString())} · Merit-order allocation by CGPA (highest first). Own dept & CSE↔IT cross-picks excluded.`,
    10
  );

  const s1Header = s1.addRow([
    'Dept Code',
    'Ancillary Department',
    'Seat Limit',
    'Choice #1 Demand',
    'Allocated',
    'Remaining Seats',
    'Got Choice #1',
    'Got Choice #2',
    'Got Choice #3+',
    'Fill %',
  ]);
  styleHeaderRow(s1Header);
  s1.columns = [
    { width: 12 },
    { width: 42 },
    { width: 12 },
    { width: 16 },
    { width: 12 },
    { width: 15 },
    { width: 14 },
    { width: 14 },
    { width: 15 },
    { width: 11 },
  ];

  let totalLimit = 0;
  let totalDemand = 0;
  let totalAllocated = 0;
  let totalRemaining = 0;
  let totalC1 = 0;
  let totalC2 = 0;
  let totalC3Plus = 0;

  for (const dept of departments) {
    const stat = summaryByCode.get(dept.code);
    const allocatedStudentsInDept = students.filter((s) => s.allocatedDeptCode === dept.code);
    const c1 = allocatedStudentsInDept.filter((s) => s.allocatedPreferenceRank === 1).length;
    const c2 = allocatedStudentsInDept.filter((s) => s.allocatedPreferenceRank === 2).length;
    const c3 = allocatedStudentsInDept.filter(
      (s) => (s.allocatedPreferenceRank ?? 99) >= 3
    ).length;
    const limit = dept.seatLimit ?? 0;
    const alloc = allocatedStudentsInDept.length;
    const rem = Math.max(0, limit - alloc);
    const demand = stat?.firstChoiceDemand ?? 0;
    const fillPct = limit > 0 ? `${Math.round((alloc / limit) * 100)}%` : '0%';

    totalLimit += limit;
    totalDemand += demand;
    totalAllocated += alloc;
    totalRemaining += rem;
    totalC1 += c1;
    totalC2 += c2;
    totalC3Plus += c3;

    const r = s1.addRow([dept.code, dept.name, limit, demand, alloc, rem, c1, c2, c3, fillPct]);
    styleDataRow(r);
    r.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    for (const c of [3, 4, 5, 6, 7, 8, 9, 10]) {
      r.getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
    }
  }

  const totalRow = s1.addRow([
    'TOTAL',
    'All 9 Departments',
    totalLimit,
    totalDemand,
    totalAllocated,
    totalRemaining,
    totalC1,
    totalC2,
    totalC3Plus,
    totalLimit > 0 ? `${Math.round((totalAllocated / totalLimit) * 100)}%` : '0%',
  ]);
  styleDataRow(totalRow, 'FFF1F5F9', true);
  for (const c of [1, 3, 4, 5, 6, 7, 8, 9, 10]) {
    totalRow.getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
  }

  // Sheet 2: Allocated Students (Sorted by Merit / CGPA desc)
  const s2 = wb.addWorksheet('Allocated By Merit', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  addTitleBanner(
    s2,
    'Allocated Students — CGPA Merit Order',
    'Sorted from highest CGPA to lowest CGPA showing allotted ancillary department and priority rank received.',
    10
  );
  const s2Header = s2.addRow([
    'Merit Rank',
    'Register No.',
    'Student Name',
    'Home Dept',
    'Section',
    'CGPA',
    'Allocated Dept',
    'Allocated Dept Name',
    'Priority Got',
    'Submitted Priority Order',
  ]);
  styleHeaderRow(s2Header);
  s2.columns = [
    { width: 12 },
    { width: 15 },
    { width: 32 },
    { width: 12 },
    { width: 11 },
    { width: 10 },
    { width: 14 },
    { width: 38 },
    { width: 13 },
    { width: 42 },
  ];

  const allocatedList = students
    .filter((s) => s.allocationStatus === 'allocated' && s.allocatedDeptCode)
    .sort((a, b) => {
      const diff = (b.cgpa ?? -1) - (a.cgpa ?? -1);
      if (Math.abs(diff) > 1e-9) return diff;
      return a.regNo.localeCompare(b.regNo);
    });

  allocatedList.forEach((stu, idx) => {
    const allocMeta = DEPARTMENT_BY_CODE.get(stu.allocatedDeptCode!);
    const bg = stu.allocatedPreferenceRank === 1 ? 'FFECFDF5' : undefined;
    const row = s2.addRow([
      idx + 1,
      stu.regNo,
      stu.name,
      stu.deptCode,
      stu.section,
      stu.cgpa !== null ? Number(stu.cgpa) : '',
      stu.allocatedDeptCode,
      allocMeta?.name ?? stu.allocatedDeptCode,
      stu.allocatedPreferenceRank ? `Choice #${stu.allocatedPreferenceRank}` : '—',
      stu.preferences ? stu.preferences.join(' → ') : '—',
    ]);
    styleDataRow(row, bg);
    row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(2).font = { name: 'Consolas', size: 10.5 };
    row.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(6).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(6).numFmt = '0.000';
    row.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(7).font = { name: 'Calibri', size: 10.5, bold: true };
    row.getCell(9).alignment = { vertical: 'middle', horizontal: 'center' };
  });

  if (allocatedList.length > 0) {
    s2.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + allocatedList.length, column: 10 },
    };
  }

  // Sheet 3: Hosting Department-Wise Roll
  const s3 = wb.addWorksheet('Dept-Wise Ancillary Roll', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  addTitleBanner(
    s3,
    'Department-Wise Incoming Ancillary Student Roll',
    'Grouped by allotted ancillary department for distribution to respective departments.',
    8
  );
  const s3Header = s3.addRow([
    'Ancillary Dept',
    'Dept Sl. No.',
    'Register No.',
    'Student Name',
    'Home Dept',
    'Section',
    'CGPA',
    'Choice Priority Got',
  ]);
  styleHeaderRow(s3Header);
  s3.columns = [
    { width: 16 },
    { width: 12 },
    { width: 15 },
    { width: 34 },
    { width: 12 },
    { width: 11 },
    { width: 10 },
    { width: 18 },
  ];

  let s3Rows = 0;
  for (const dept of DEPARTMENTS) {
    const incoming = allocatedList
      .filter((s) => s.allocatedDeptCode === dept.code)
      .sort((a, b) => a.regNo.localeCompare(b.regNo));

    incoming.forEach((stu, idx) => {
      s3Rows += 1;
      const row = s3.addRow([
        `${dept.code} (${dept.shortLabel})`,
        idx + 1,
        stu.regNo,
        stu.name,
        stu.deptCode,
        stu.section,
        stu.cgpa !== null ? Number(stu.cgpa) : '',
        `Choice #${stu.allocatedPreferenceRank ?? '?'}`,
      ]);
      styleDataRow(row);
      row.getCell(2).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(3).font = { name: 'Consolas', size: 10.5 };
      row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(6).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
      row.getCell(7).numFmt = '0.000';
      row.getCell(8).alignment = { vertical: 'middle', horizontal: 'center' };
    });
  }
  if (s3Rows > 0) {
    s3.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + s3Rows, column: 8 },
    };
  }

  // Sheet 4: All 733 Students Complete Status
  const s4 = wb.addWorksheet(`All Students (${students.length})`, {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  addTitleBanner(
    s4,
    'Complete Nominal Roll & Ancillary Status',
    'All 733 Batch 2025–2029 students with OTP attempts, logins, choices, CGPA, and allocation outcome.',
    12
  );
  const s4Header = s4.addRow([
    'Sl. No.',
    'Register No.',
    'Student Name',
    'Home Dept',
    'Section',
    'CGPA',
    'OTP Requests',
    'Logins',
    'Choices Status',
    'Priority Choices',
    'Allocated Dept',
    'Allocation Status',
  ]);
  styleHeaderRow(s4Header);
  s4.columns = [
    { width: 9 },
    { width: 15 },
    { width: 32 },
    { width: 12 },
    { width: 11 },
    { width: 10 },
    { width: 13 },
    { width: 9 },
    { width: 15 },
    { width: 42 },
    { width: 15 },
    { width: 24 },
  ];

  const orderedStudents = [...students].sort((a, b) => a.slNo - b.slNo);
  for (const stu of orderedStudents) {
    const bg =
      stu.allocationStatus === 'allocated'
        ? 'FFECFDF5'
        : stu.allocationStatus === 'unallocated_full'
          ? 'FFFEF2F2'
          : !stu.submittedAt
            ? 'FFFEF3C7'
            : undefined;

    const statusText =
      stu.allocationStatus === 'allocated'
        ? `Allocated (Choice #${stu.allocatedPreferenceRank ?? '?'})`
        : stu.allocationStatus === 'unallocated_full'
          ? 'Unallocated (All Choices Full)'
          : stu.allocationStatus === 'unallocated_no_cgpa'
            ? 'Pending CGPA'
            : !stu.submittedAt
              ? 'Not Submitted'
              : 'Pending Allocation Run';

    const row = s4.addRow([
      stu.slNo,
      stu.regNo,
      stu.name,
      stu.deptCode,
      stu.section,
      stu.cgpa !== null ? Number(stu.cgpa) : '—',
      stu.otpRequestCount,
      stu.loginCount,
      stu.submittedAt ? 'Submitted' : 'Not Submitted',
      stu.preferences ? stu.preferences.join(' → ') : '—',
      stu.allocatedDeptCode ?? '—',
      statusText,
    ]);
    styleDataRow(row, bg);
    row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(2).font = { name: 'Consolas', size: 10.5 };
    row.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(6).alignment = { vertical: 'middle', horizontal: 'center' };
    if (stu.cgpa !== null) row.getCell(6).numFmt = '0.000';
    row.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(8).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(11).alignment = { vertical: 'middle', horizontal: 'center' };
  }
  s4.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4 + orderedStudents.length, column: 12 },
  };

  // Sheet 5: Unallocated / Pending
  const unallocated = orderedStudents.filter((s) => s.allocationStatus !== 'allocated');
  const s5 = wb.addWorksheet(`Not Allocated (${unallocated.length})`, {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  addTitleBanner(
    s5,
    'Unallocated / Pending Students',
    'Students who either have not submitted choices, have missing CGPA, or whose ranked departments filled up.',
    8
  );
  const s5Header = s5.addRow([
    'Sl. No.',
    'Register No.',
    'Student Name',
    'Home Dept',
    'Section',
    'CGPA',
    'College Email',
    'Reason / Status',
  ]);
  styleHeaderRow(s5Header);
  s5.columns = [
    { width: 9 },
    { width: 15 },
    { width: 32 },
    { width: 12 },
    { width: 11 },
    { width: 10 },
    { width: 28 },
    { width: 32 },
  ];

  for (const stu of unallocated) {
    const reason = !stu.submittedAt
      ? 'Choices Not Submitted'
      : stu.cgpa === null
        ? 'CGPA Not Uploaded'
        : stu.allocationStatus === 'unallocated_full'
          ? 'All Ranked Choices Reached Seat Limit'
          : 'Allocation Not Run Yet';
    const row = s5.addRow([
      stu.slNo,
      stu.regNo,
      stu.name,
      stu.deptCode,
      stu.section,
      stu.cgpa !== null ? Number(stu.cgpa) : '—',
      stu.email,
      reason,
    ]);
    styleDataRow(row, 'FFFEF3C7');
    row.getCell(2).font = { name: 'Consolas', size: 10.5 };
    row.getCell(7).font = { name: 'Consolas', size: 10.5 };
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

/**
 * Generates an Excel workbook specifically listing students who have NOT yet submitted choices.
 */
export async function buildPendingStudentsWorkbook(
  students: StudentProgressRecord[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PTU Ancillary Choice Portal';
  wb.created = new Date();

  const pending = [...students]
    .filter((s) => !s.submittedAt)
    .sort((a, b) => a.slNo - b.slNo);

  const ws = wb.addWorksheet(`Not Submitted (${pending.length})`, {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  addTitleBanner(
    ws,
    'PTU B.Tech Batch 2025–2029 — Students Who Have Not Yet Filled Choices',
    `Generated on ${formatIst(new Date().toISOString())} · ${pending.length} of ${students.length} students remaining.`,
    9
  );

  const header = ws.addRow([
    'Sl. No.',
    'Register No.',
    'Student Name',
    'Home Dept',
    'Section',
    'College Email',
    'OTP Requests',
    'Logged In Count',
    'Activity Status',
  ]);
  styleHeaderRow(header);
  ws.columns = [
    { width: 9 },
    { width: 15 },
    { width: 34 },
    { width: 12 },
    { width: 11 },
    { width: 28 },
    { width: 14 },
    { width: 15 },
    { width: 26 },
  ];

  for (const stu of pending) {
    const activity =
      stu.loginCount > 0
        ? 'Logged In (Draft Not Submitted)'
        : stu.otpRequestCount > 0
          ? 'Requested OTP (Never Verified)'
          : 'No Portal Activity Yet';
    const bg = stu.loginCount > 0 ? 'FFEFF6FF' : stu.otpRequestCount > 0 ? 'FFFEF3C7' : undefined;
    const row = ws.addRow([
      stu.slNo,
      stu.regNo,
      stu.name,
      stu.deptCode,
      stu.section,
      stu.email,
      stu.otpRequestCount,
      stu.loginCount,
      activity,
    ]);
    styleDataRow(row, bg);
    row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(2).font = { name: 'Consolas', size: 10.5 };
    row.getCell(4).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(5).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(6).font = { name: 'Consolas', size: 10.5 };
    row.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(8).alignment = { vertical: 'middle', horizontal: 'center' };
  }

  if (pending.length > 0) {
    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + pending.length, column: 9 },
    };
  }

  // Sheet 2: Section-wise Pending Summary
  const summaryWs = wb.addWorksheet('Section Summary', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  addTitleBanner(
    summaryWs,
    'Department & Section-Wise Completion Summary',
    'Breakdown of submitted vs pending choices per section.',
    7
  );
  const sumHeader = summaryWs.addRow([
    'Section',
    'Home Dept',
    'Total Students',
    'Submitted',
    'Not Submitted',
    'Pending (Logged In)',
    'Completion %',
  ]);
  styleHeaderRow(sumHeader);
  summaryWs.columns = [
    { width: 12 },
    { width: 14 },
    { width: 15 },
    { width: 13 },
    { width: 15 },
    { width: 19 },
    { width: 15 },
  ];

  const sectionOrder = Array.from(new Set(students.map((s) => s.section)));
  for (const sec of sectionOrder) {
    const group = students.filter((s) => s.section === sec);
    const sub = group.filter((s) => Boolean(s.submittedAt)).length;
    const notSub = group.length - sub;
    const pendingLoggedIn = group.filter((s) => !s.submittedAt && s.loginCount > 0).length;
    const pct = group.length > 0 ? `${Math.round((sub / group.length) * 100)}%` : '0%';
    const r = summaryWs.addRow([
      sec,
      group[0]?.deptCode ?? '',
      group.length,
      sub,
      notSub,
      pendingLoggedIn,
      pct,
    ]);
    styleDataRow(r);
    for (const c of [1, 2, 3, 4, 5, 6, 7]) {
      r.getCell(c).alignment = { vertical: 'middle', horizontal: 'center' };
    }
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
