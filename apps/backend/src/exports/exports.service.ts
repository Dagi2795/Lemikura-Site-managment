import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  APP_NAME,
  DEFAULT_SUB_CITY,
  PERMISSION_KEYS,
  type AuditFilterParams,
  type AuditLogDto,
  type SiteVisitReportDto,
  type VisitFilterParams,
} from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedRequestUser } from '../common/decorators/auth.decorators';
import { VisitsService } from '../visits/visits.service';
import { drawMixedText, measureMixedTextHeight, registerExportFonts } from './pdf-text';
import { buildXlsxBuffer } from './xlsx-builder';

function escapeCsvCell(value: string | null | undefined): string {
  const str = value ?? '';
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function humanizeStatus(status?: string): string {
  if (!status) return 'All statuses';
  if (status === 'in_progress') return 'In Progress';
  if (status === 'completed') return 'Completed';
  if (status === 'cancelled') return 'Cancelled';
  return status.replace(/_/g, ' ');
}

function formatEtb(amount?: number | null): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '-';
  return `${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;
}

function formatDateRangeAm(fromDate?: string, toDate?: string): string {
  if (!fromDate && !toDate) return 'All Dates';
  const from = fromDate ? formatAddisAbabaDateTime(fromDate, 'am') : 'Start';
  const to = toDate ? formatAddisAbabaDateTime(toDate, 'am') : 'Now';
  return `${from} – ${to}`;
}

function formatDateRangeEn(fromDate?: string, toDate?: string): string {
  if (!fromDate && !toDate) return 'All Dates';
  const from = fromDate ? formatAddisAbabaDateTime(fromDate, 'am') : 'Start';
  const to = toDate ? formatAddisAbabaDateTime(toDate, 'am') : 'Now';
  return `${from} to ${to}`;
}

const NOISY_META_KEYS = new Set(['page', 'pageSize', 'sortBy', 'sortOrder', 'hasSearch']);

function summarizeFilterObject(raw: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof raw.status === 'string' && raw.status) {
    parts.push(`Status: ${humanizeStatus(raw.status)}`);
  }
  if (typeof raw.outcome === 'string' && raw.outcome) {
    parts.push(`Outcome: ${raw.outcome === 'SUCCESS' ? 'Success only' : 'Failure only'}`);
  }
  if (raw.fromDate || raw.toDate) {
    parts.push(
      `Period: ${formatDateRangeAm(
        typeof raw.fromDate === 'string' ? raw.fromDate : undefined,
        typeof raw.toDate === 'string' ? raw.toDate : undefined,
      )}`,
    );
  }
  if (typeof raw.search === 'string' && raw.search.trim()) {
    parts.push(`Search: "${raw.search.trim()}"`);
  }
  if (typeof raw.woreda === 'string' && raw.woreda.trim()) {
    parts.push(`Woreda: ${raw.woreda.trim()}`);
  }
  if (typeof raw.permitNumber === 'string' && raw.permitNumber.trim()) {
    parts.push(`Permit: ${raw.permitNumber.trim()}`);
  }
  return parts.length > 0 ? parts.join(', ') : 'All records (no extra filters)';
}

function summarizeAuditMetadata(metadata: Record<string, unknown> | null): string {
  if (!metadata) return '';
  if (typeof metadata.summary === 'string' && metadata.summary.trim()) {
    const extras: string[] = [];
    if (typeof metadata.employeeScope === 'string') {
      extras.push(`Employee: ${metadata.employeeScope}`);
    }
    if (typeof metadata.status === 'string' && metadata.status !== 'All statuses') {
      extras.push(`Status: ${metadata.status}`);
    }
    if (typeof metadata.outcome === 'string' && metadata.outcome !== 'All outcomes') {
      extras.push(`Outcome: ${metadata.outcome}`);
    }
    if (typeof metadata.dateRange === 'string' && metadata.dateRange !== 'All Dates') {
      extras.push(`Period: ${metadata.dateRange}`);
    }
    if (typeof metadata.search === 'string' && metadata.search.trim()) {
      extras.push(`Search: "${metadata.search.trim()}"`);
    }
    return [metadata.summary.trim(), ...extras].join(' · ');
  }

  const parts: string[] = [];
  for (const [key, value] of Object.entries(metadata)) {
    if (NOISY_META_KEYS.has(key) || value === undefined || value === null || value === '') {
      continue;
    }
    if (key === 'filters' && typeof value === 'object' && !Array.isArray(value)) {
      parts.push(`Scope: ${summarizeFilterObject(value as Record<string, unknown>)}`);
      continue;
    }
    if (key === 'rowCount') {
      parts.push(`Records: ${String(value)}`);
      continue;
    }
    if (key === 'scopedToAll') {
      parts.push(value ? 'Scope: All employees' : 'Scope: Own visits only');
      continue;
    }
    const label = key
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    const rendered =
      typeof value === 'boolean'
        ? value
          ? 'Yes'
          : 'No'
        : typeof value === 'object'
          ? JSON.stringify(value)
          : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(String(value))
            ? formatAddisAbabaDateTime(String(value), 'am')
            : String(value);
    parts.push(`${label}: ${rendered.length > 90 ? `${rendered.slice(0, 87)}...` : rendered}`);
    if (parts.length >= 5) break;
  }
  return parts.join(' · ');
}

function humanizeActionName(action: string): string {
  return action
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

interface PdfTableColumn {
  header: string;
  width: number;
  align?: 'left' | 'center';
}

// Total width = 777pt (A4 landscape 841.89 - 64 margins)
const PDF_COLUMNS: PdfTableColumn[] = [
  { header: '#', width: 20, align: 'center' },
  { header: 'Ticket', width: 62 },
  { header: 'Employee', width: 72 },
  { header: 'Permit No.', width: 68 },
  { header: 'Site & Address', width: 96 },
  { header: 'Woreda', width: 34, align: 'center' },
  { header: 'Purpose', width: 72 },
  { header: 'Money (ETB)', width: 58, align: 'center' },
  { header: 'Status', width: 54, align: 'center' },
  { header: 'Started (E.C. / EAT)', width: 98 },
  { header: 'Finished / Duration', width: 96 },
  { header: 'Notes', width: 47 },
];

const AUDIT_PDF_COLUMNS: PdfTableColumn[] = [
  { header: '#', width: 24, align: 'center' },
  { header: 'Timestamp (E.C. / EAT)', width: 124 },
  { header: 'Action', width: 126 },
  { header: 'Actor', width: 90 },
  { header: 'Target', width: 88 },
  { header: 'Outcome', width: 54, align: 'center' },
  { header: 'Summary / Details', width: 271 },
];

@Injectable()
export class ExportsService {
  constructor(
    private readonly visitsService: VisitsService,
    private readonly auditService: AuditService,
  ) {}

  async generateVisitsCsv(
    filters: VisitFilterParams,
    actor: AuthenticatedRequestUser,
  ): Promise<string> {
    const rows = await this.visitsService.findAllForExport(filters, actor);
    const canReadAll = actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL);
    const includeAdminMeta =
      canReadAll ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_FORCE_CLOSE) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_CORRECT_TIME);

    const headers = [
      'Ticket No.',
      'Project Code',
      'Employee',
      'Building Permit No.',
      'Site / Project Name',
      'Site Address',
      'Sub-City',
      'Woreda',
      'Purpose',
      'Money Requested (ETB)',
      'Status',
      'Started At (Ethiopian Calendar & Time)',
      'Finished At (Ethiopian Calendar & Time)',
      'Duration',
      ...(includeAdminMeta ? ['Force-Close Reason', 'Cancel Reason', 'Correction Reason'] : []),
    ];

    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const r of rows) {
      const cells: Array<string | null> = [
        r.ticketNumber,
        r.projectCode ?? '',
        r.employeeName,
        r.permitNumber,
        r.siteName,
        r.siteAddress,
        r.subCity,
        r.woreda,
        r.purpose,
        r.moneyRequested !== null && r.moneyRequested !== undefined
          ? r.moneyRequested.toFixed(2)
          : '',
        humanizeStatus(r.status),
        formatAddisAbabaDateTime(r.startedAt, 'am'),
        r.finishedAt ? formatAddisAbabaDateTime(r.finishedAt, 'am') : '',
        r.finishedAt ? formatDuration(r.startedAt, r.finishedAt, Date.now(), 'am') : 'Active',
        ...(includeAdminMeta
          ? [r.forceCloseReason, r.cancelReason, r.correctionReason]
          : []),
      ];
      lines.push(cells.map(escapeCsvCell).join(','));
    }

    await this.auditService.record({
      actorId: actor.id,
      action: 'EXPORT_CSV_GENERATED',
      targetType: 'SiteVisitExport',
      metadata: {
        summary: `Exported ${rows.length} site visit report${rows.length === 1 ? '' : 's'} as CSV`,
        format: 'CSV',
        recordsExported: rows.length,
        employeeScope: filters.employeeId
          ? rows[0]?.employeeName ?? 'Selected employee'
          : canReadAll
            ? 'All employees'
            : 'Own visits only',
        status: humanizeStatus(filters.status),
        dateRange: formatDateRangeEn(filters.fromDate, filters.toDate),
        ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      },
    });

    return `\uFEFF${lines.join('\r\n')}`;
  }

  async generateVisitsPdf(
    filters: VisitFilterParams,
    actor: AuthenticatedRequestUser,
  ): Promise<Buffer> {
    const rows = await this.visitsService.findAllForExport(filters, actor);
    const canReadAll = actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL);
    const pdfBuffer = await this.buildPdfBuffer(rows, actor, filters);

    await this.auditService.record({
      actorId: actor.id,
      action: 'EXPORT_PDF_GENERATED',
      targetType: 'SiteVisitExport',
      metadata: {
        summary: `Exported ${rows.length} site visit report${rows.length === 1 ? '' : 's'} as PDF`,
        format: 'PDF',
        recordsExported: rows.length,
        employeeScope: filters.employeeId
          ? rows[0]?.employeeName ?? 'Selected employee'
          : canReadAll
            ? 'All employees'
            : 'Own visits only',
        status: humanizeStatus(filters.status),
        dateRange: formatDateRangeEn(filters.fromDate, filters.toDate),
        ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      },
    });

    return pdfBuffer;
  }

  async generateVisitsExcel(
    filters: VisitFilterParams,
    actor: AuthenticatedRequestUser,
  ): Promise<Buffer> {
    const rows = await this.visitsService.findAllForExport(filters, actor);
    const canReadAll = actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL);
    const includeAdminMeta =
      canReadAll ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_FORCE_CLOSE) ||
      actor.permissions.includes(PERMISSION_KEYS.VISITS_CORRECT_TIME);

    const employeeScope = filters.employeeId
      ? rows[0]?.employeeName ?? 'Selected Employee'
      : canReadAll
        ? 'All Employees'
        : actor.fullName;
    const totalMoney = rows.reduce((sum, r) => sum + (r.moneyRequested ?? 0), 0);
    const activeCount = rows.filter((r) => r.status === 'in_progress').length;
    const completedCount = rows.filter((r) => r.status === 'completed').length;
    const cancelledCount = rows.filter((r) => r.status === 'cancelled').length;

    const buffer = buildXlsxBuffer({
      sheetName: 'Site Visits Report',
      title: `${APP_NAME} — Official Site Visit Report (${DEFAULT_SUB_CITY} Sub-City)`,
      subtitle: `Generated by ${actor.fullName} · ${formatAddisAbabaDateTime(new Date(), 'am')}   |   Employee: ${employeeScope}   |   Period: ${formatDateRangeAm(filters.fromDate, filters.toDate)}   |   Status: ${humanizeStatus(filters.status)}`,
      summary: `Total Records: ${rows.length}   |   Completed: ${completedCount}   |   In Progress: ${activeCount}   |   Cancelled: ${cancelledCount}   |   Total Money Requested: ${formatEtb(totalMoney)}`,
      columns: [
        { header: '#', width: 6, align: 'center' },
        { header: 'Ticket No.', width: 16 },
        { header: 'Project Code', width: 15 },
        { header: 'Employee', width: 22 },
        { header: 'Permit No.', width: 18 },
        { header: 'Site / Project Name', width: 24 },
        { header: 'Address', width: 24 },
        { header: 'Sub-City', width: 14 },
        { header: 'Woreda', width: 10, align: 'center' },
        { header: 'Purpose', width: 26 },
        { header: 'Money Requested (ETB)', width: 20, align: 'right' },
        { header: 'Status', width: 14, align: 'center' },
        { header: 'Started (E.C. / EAT)', width: 28 },
        { header: 'Finished (E.C. / EAT)', width: 28 },
        { header: 'Duration', width: 14, align: 'center' },
        { header: 'Notes', width: 26 },
        ...(includeAdminMeta
          ? [
              { header: 'Force-Close Reason', width: 22 },
              { header: 'Cancel Reason', width: 22 },
              { header: 'Correction Reason', width: 22 },
            ]
          : []),
      ],
      rows: rows.map((r, idx) => ({
        values: [
          idx + 1,
          r.ticketNumber,
          r.projectCode ?? '',
          r.employeeName,
          r.permitNumber,
          r.siteName,
          r.siteAddress,
          r.subCity,
          r.woreda,
          r.purpose,
          r.moneyRequested !== null && r.moneyRequested !== undefined ? r.moneyRequested : null,
          humanizeStatus(r.status),
          formatAddisAbabaDateTime(r.startedAt, 'am'),
          r.finishedAt ? formatAddisAbabaDateTime(r.finishedAt, 'am') : 'በሂደት ላይ',
          r.finishedAt
            ? formatDuration(r.startedAt, r.finishedAt, Date.now(), 'am')
            : formatDuration(r.startedAt, null, Date.now(), 'am'),
          [r.notes, r.completionNotes].filter(Boolean).join(' | '),
          ...(includeAdminMeta
            ? [r.forceCloseReason ?? '', r.cancelReason ?? '', r.correctionReason ?? '']
            : []),
        ],
        currencyCols: [10],
        statusColIndex: 11,
        statusTone:
          r.status === 'completed'
            ? 'success'
            : r.status === 'cancelled'
              ? 'error'
              : 'primary',
      })),
      totalRow: {
        labelColIndex: 9,
        label: 'TOTAL MONEY REQUESTED (ETB)',
        sumColIndex: 10,
        sumValue: totalMoney,
      },
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'EXPORT_EXCEL_GENERATED',
      targetType: 'SiteVisitExport',
      metadata: {
        summary: `Exported ${rows.length} site visit report${rows.length === 1 ? '' : 's'} as Excel`,
        format: 'EXCEL',
        recordsExported: rows.length,
        employeeScope: filters.employeeId
          ? rows[0]?.employeeName ?? 'Selected employee'
          : canReadAll
            ? 'All employees'
            : 'Own visits only',
        status: humanizeStatus(filters.status),
        dateRange: formatDateRangeEn(filters.fromDate, filters.toDate),
        ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      },
    });

    return buffer;
  }

  async generateAuditLogsPdf(
    filters: AuditFilterParams,
    actor: AuthenticatedRequestUser,
  ): Promise<Buffer> {
    const rows = await this.auditService.findAllForExport(filters);
    const pdfBuffer = await this.buildAuditPdfBuffer(rows, actor, filters);

    await this.auditService.record({
      actorId: actor.id,
      action: 'AUDIT_LOGS_EXPORTED_PDF',
      targetType: 'AuditLogExport',
      metadata: {
        summary: `Exported ${rows.length} audit log event${rows.length === 1 ? '' : 's'} as PDF`,
        format: 'PDF',
        recordsExported: rows.length,
        outcome: filters.outcome
          ? filters.outcome === 'SUCCESS'
            ? 'Success only'
            : 'Failure only'
          : 'All outcomes',
        dateRange: formatDateRangeEn(filters.fromDate, filters.toDate),
        ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      },
    });

    return pdfBuffer;
  }

  async generateAuditLogsExcel(
    filters: AuditFilterParams,
    actor: AuthenticatedRequestUser,
  ): Promise<Buffer> {
    const rows = await this.auditService.findAllForExport(filters);
    const successCount = rows.filter((r) => r.outcome === 'SUCCESS').length;
    const failureCount = rows.filter((r) => r.outcome === 'FAILURE').length;
    const outcomeScope = filters.outcome
      ? filters.outcome === 'SUCCESS'
        ? 'Success only'
        : 'Failure only'
      : 'All Outcomes';

    const buffer = buildXlsxBuffer({
      sheetName: 'Audit Logs Report',
      title: `${APP_NAME} — Security & Audit Log Report`,
      subtitle: `Generated by ${actor.fullName} · ${formatAddisAbabaDateTime(new Date(), 'am')}   |   Outcome: ${outcomeScope}   |   Period: ${formatDateRangeAm(filters.fromDate, filters.toDate)}   |   Search: ${filters.search?.trim() || 'None'}`,
      summary: `Total Events: ${rows.length}   |   Success: ${successCount}   |   Failure: ${failureCount}`,
      columns: [
        { header: '#', width: 6, align: 'center' },
        { header: 'Timestamp (E.C. / EAT)', width: 28 },
        { header: 'Action', width: 28 },
        { header: 'Action Code', width: 26 },
        { header: 'Actor', width: 22 },
        { header: 'Target', width: 18 },
        { header: 'Target ID', width: 26 },
        { header: 'Outcome', width: 12, align: 'center' },
        { header: 'Reason', width: 26 },
        { header: 'Summary / Details', width: 42 },
      ],
      rows: rows.map((r, idx) => ({
        values: [
          idx + 1,
          formatAddisAbabaDateTime(r.occurredAt, 'am'),
          humanizeActionName(r.action),
          r.action,
          r.actorName ?? 'Anonymous / System',
          r.targetType,
          r.targetId ?? '',
          r.outcome,
          r.reason ?? '',
          summarizeAuditMetadata(r.metadata),
        ],
        statusColIndex: 7,
        statusTone: r.outcome === 'SUCCESS' ? 'success' : 'error',
      })),
    });

    await this.auditService.record({
      actorId: actor.id,
      action: 'AUDIT_LOGS_EXPORTED_EXCEL',
      targetType: 'AuditLogExport',
      metadata: {
        summary: `Exported ${rows.length} audit log event${rows.length === 1 ? '' : 's'} as Excel`,
        format: 'EXCEL',
        recordsExported: rows.length,
        outcome: filters.outcome
          ? filters.outcome === 'SUCCESS'
            ? 'Success only'
            : 'Failure only'
          : 'All outcomes',
        dateRange: formatDateRangeEn(filters.fromDate, filters.toDate),
        ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
      },
    });

    return buffer;
  }

  private buildPdfBuffer(
    rows: SiteVisitReportDto[],
    actor: AuthenticatedRequestUser,
    filters: VisitFilterParams,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const margin = 32;
      const doc = new PDFDocument({
        margin,
        size: 'A4',
        layout: 'landscape',
        bufferPages: true,
      });
      const fonts = registerExportFonts(doc);
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const pageWidth = doc.page.width - margin * 2;
      const pageBottom = doc.page.height - margin - 24;

      const employeeScope = filters.employeeId
        ? rows[0]?.employeeName ?? 'Selected Employee'
        : 'All Employees';
      const rangeScope = formatDateRangeAm(filters.fromDate, filters.toDate);
      const statusScope = humanizeStatus(filters.status);
      const totalMoney = rows.reduce((sum, r) => sum + (r.moneyRequested ?? 0), 0);

      doc.rect(margin, margin, pageWidth, 58).fill('#312E81');
      drawMixedText(doc, `${APP_NAME} — Official Site Visit Report`, margin + 12, margin + 8, {
        fonts,
        fontSize: 14,
        bold: true,
        color: '#FFFFFF',
      });
      drawMixedText(
        doc,
        `${DEFAULT_SUB_CITY} Sub-City · Generated by ${actor.fullName} · ${formatAddisAbabaDateTime(new Date(), 'am')}`,
        margin + 12,
        margin + 27,
        { fonts, fontSize: 8.5, color: '#FFFFFF' },
      );
      drawMixedText(
        doc,
        `Employee: ${employeeScope}   ·   Period: ${rangeScope}   ·   Status: ${statusScope}`,
        margin + 12,
        margin + 41,
        { fonts, fontSize: 8, bold: true, color: '#C7D2FE' },
      );

      const activeCount = rows.filter((r) => r.status === 'in_progress').length;
      const completedCount = rows.filter((r) => r.status === 'completed').length;
      const cancelledCount = rows.filter((r) => r.status === 'cancelled').length;

      let y = margin + 66;
      doc.rect(margin, y, pageWidth, 24).fillAndStroke('#EEF2FF', '#C7D2FE');
      drawMixedText(
        doc,
        `Total: ${rows.length}   |   In Progress: ${activeCount}   |   Completed: ${completedCount}   |   Cancelled: ${cancelledCount}   |   Total Money Requested: ${formatEtb(totalMoney)}`,
        margin + 10,
        y + 7,
        { fonts, fontSize: 8.5, bold: true, color: '#0F172A' },
      );
      y += 32;

      const drawTableHeader = (startY: number): number => {
        const headerHeight = 26;
        let x = margin;
        doc.rect(margin, startY, pageWidth, headerHeight).fill('#312E81');

        for (const col of PDF_COLUMNS) {
          drawMixedText(doc, col.header, x + 3, startY + 7, {
            width: col.width - 6,
            align: col.align ?? 'left',
            fonts,
            fontSize: 7,
            bold: true,
            color: '#FFFFFF',
          });
          x += col.width;
        }
        return startY + headerHeight;
      };

      y = drawTableHeader(y);

      if (rows.length === 0) {
        doc.rect(margin, y, pageWidth, 32).fillAndStroke('#FFFFFF', '#D0D5DD');
        drawMixedText(doc, 'No site visit records matched the selected filters.', margin + 10, y + 10, {
          fonts,
          fontSize: 10,
          color: '#44474E',
        });
      } else {
        rows.forEach((r, idx) => {
          const reasonNotes = [
            r.forceCloseReason ? `Force-Close: ${r.forceCloseReason}` : null,
            r.cancelReason ? `Cancel: ${r.cancelReason}` : null,
            r.correctionReason ? `Corrected: ${r.correctionReason}` : null,
            r.notes,
          ]
            .filter(Boolean)
            .join(' | ');

          const cells = [
            String(idx + 1),
            r.ticketNumber,
            r.employeeName,
            r.permitNumber,
            `${r.siteName}\n${r.siteAddress}`,
            `W-${r.woreda}`,
            r.purpose,
            r.moneyRequested !== null && r.moneyRequested !== undefined
              ? r.moneyRequested.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
              : '-',
            humanizeStatus(r.status).toUpperCase(),
            formatAddisAbabaDateTime(r.startedAt, 'am'),
            r.finishedAt
              ? `${formatAddisAbabaDateTime(r.finishedAt, 'am')}\n(${formatDuration(r.startedAt, r.finishedAt, Date.now(), 'am')})`
              : `በሂደት ላይ\n(${formatDuration(r.startedAt, null, Date.now(), 'am')})`,
            reasonNotes || '-',
          ];

          let maxTextHeight = 14;
          cells.forEach((cellText, colIdx) => {
            const colWidth = PDF_COLUMNS[colIdx]!.width - 6;
            const h = measureMixedTextHeight(
              doc,
              cellText,
              colWidth,
              fonts,
              7,
              colIdx === 8 || colIdx === 2,
            );
            if (h > maxTextHeight) maxTextHeight = h;
          });
          const rowHeight = Math.max(24, maxTextHeight + 10);

          if (y + rowHeight > pageBottom) {
            doc.addPage();
            y = drawTableHeader(margin);
          }

          const rowBg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
          let x = margin;
          doc.rect(margin, y, pageWidth, rowHeight).fill(rowBg);

          cells.forEach((cellText, colIdx) => {
            const col = PDF_COLUMNS[colIdx]!;
            doc.rect(x, y, col.width, rowHeight).stroke('#D0D5DD');
            const textColor =
              colIdx === 8
                ? r.status === 'completed'
                  ? '#059669'
                  : r.status === 'cancelled'
                    ? '#E11D48'
                    : '#4F46E5'
                : colIdx === 7 && cellText !== '-'
                  ? '#312E81'
                  : '#0F172A';

            drawMixedText(doc, cellText, x + 3, y + 5, {
              width: col.width - 6,
              align: col.align ?? 'left',
              fonts,
              fontSize: 7,
              bold: colIdx === 8 || colIdx === 2 || colIdx === 7,
              color: textColor,
            });
            x += col.width;
          });

          y += rowHeight;
        });
      }

      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        drawMixedText(
          doc,
          `${APP_NAME} · ${DEFAULT_SUB_CITY} · የኢትዮጵያ ቀን እና ሰዓት (UTC+3)   |   Page ${i + 1} of ${range.count}`,
          margin,
          doc.page.height - margin - 12,
          { width: pageWidth, align: 'center', fonts, fontSize: 7.5, color: '#74777F' },
        );
      }

      doc.end();
    });
  }

  private buildAuditPdfBuffer(
    rows: AuditLogDto[],
    actor: AuthenticatedRequestUser,
    filters: AuditFilterParams,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const margin = 32;
      const doc = new PDFDocument({
        margin,
        size: 'A4',
        layout: 'landscape',
        bufferPages: true,
      });
      const fonts = registerExportFonts(doc);
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const pageWidth = doc.page.width - margin * 2;
      const pageBottom = doc.page.height - margin - 24;

      const outcomeScope = filters.outcome
        ? filters.outcome === 'SUCCESS'
          ? 'Success only'
          : 'Failure only'
        : 'All Outcomes';
      const searchScope = filters.search?.trim() || 'None';
      const rangeScope = formatDateRangeAm(filters.fromDate, filters.toDate);

      doc.rect(margin, margin, pageWidth, 58).fill('#312E81');
      drawMixedText(doc, `${APP_NAME} — Security & Audit Log Report`, margin + 12, margin + 8, {
        fonts,
        fontSize: 14,
        bold: true,
        color: '#FFFFFF',
      });
      drawMixedText(
        doc,
        `${DEFAULT_SUB_CITY} Sub-City · Generated by ${actor.fullName} · ${formatAddisAbabaDateTime(new Date(), 'am')}`,
        margin + 12,
        margin + 27,
        { fonts, fontSize: 8.5, color: '#FFFFFF' },
      );
      drawMixedText(
        doc,
        `Outcome: ${outcomeScope}   ·   Period: ${rangeScope}   ·   Search: ${searchScope}`,
        margin + 12,
        margin + 41,
        { fonts, fontSize: 8, bold: true, color: '#C7D2FE' },
      );

      const successCount = rows.filter((r) => r.outcome === 'SUCCESS').length;
      const failureCount = rows.filter((r) => r.outcome === 'FAILURE').length;

      let y = margin + 66;
      doc.rect(margin, y, pageWidth, 24).fillAndStroke('#EEF2FF', '#C7D2FE');
      drawMixedText(
        doc,
        `Total Events: ${rows.length}     |     Success: ${successCount}     |     Failure: ${failureCount}`,
        margin + 10,
        y + 7,
        { fonts, fontSize: 9, bold: true, color: '#0F172A' },
      );
      y += 32;

      const drawTableHeader = (startY: number): number => {
        const headerHeight = 26;
        let x = margin;
        doc.rect(margin, startY, pageWidth, headerHeight).fill('#312E81');

        for (const col of AUDIT_PDF_COLUMNS) {
          drawMixedText(doc, col.header, x + 4, startY + 7, {
            width: col.width - 8,
            align: col.align ?? 'left',
            fonts,
            fontSize: 7.5,
            bold: true,
            color: '#FFFFFF',
          });
          x += col.width;
        }
        return startY + headerHeight;
      };

      y = drawTableHeader(y);

      if (rows.length === 0) {
        doc.rect(margin, y, pageWidth, 32).fillAndStroke('#FFFFFF', '#D0D5DD');
        drawMixedText(doc, 'No audit log records matched the selected filters.', margin + 10, y + 10, {
          fonts,
          fontSize: 10,
          color: '#44474E',
        });
      } else {
        rows.forEach((r, idx) => {
          const metaSummary = summarizeAuditMetadata(r.metadata);
          const details = [
            r.reason ? `Reason: ${r.reason}` : null,
            metaSummary || null,
          ]
            .filter(Boolean)
            .join(' | ');
          const safeDetails = details.length > 360 ? `${details.slice(0, 357)}...` : details;
          const targetLabel = r.targetId ? `${r.targetType}\n${r.targetId}` : r.targetType;

          const cells = [
            String(idx + 1),
            formatAddisAbabaDateTime(r.occurredAt, 'am'),
            humanizeActionName(r.action),
            r.actorName ?? 'Anonymous / System',
            targetLabel,
            r.outcome,
            safeDetails || '-',
          ];

          let maxTextHeight = 14;
          cells.forEach((cellText, colIdx) => {
            const colWidth = AUDIT_PDF_COLUMNS[colIdx]!.width - 8;
            const h = measureMixedTextHeight(
              doc,
              cellText,
              colWidth,
              fonts,
              7.2,
              colIdx === 5 || colIdx === 2,
            );
            if (h > maxTextHeight) maxTextHeight = h;
          });
          const rowHeight = Math.min(180, Math.max(24, maxTextHeight + 10));

          if (y + rowHeight > pageBottom) {
            doc.addPage();
            y = drawTableHeader(margin);
          }

          const rowBg = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
          let x = margin;
          doc.rect(margin, y, pageWidth, rowHeight).fill(rowBg);

          cells.forEach((cellText, colIdx) => {
            const col = AUDIT_PDF_COLUMNS[colIdx]!;
            doc.rect(x, y, col.width, rowHeight).stroke('#D0D5DD');
            const textColor =
              colIdx === 5
                ? r.outcome === 'SUCCESS'
                  ? '#059669'
                  : '#E11D48'
                : '#0F172A';

            drawMixedText(doc, cellText, x + 4, y + 5, {
              width: col.width - 8,
              maxHeight: rowHeight - 8,
              align: col.align ?? 'left',
              fonts,
              fontSize: 7.2,
              bold: colIdx === 5 || colIdx === 2,
              color: textColor,
            });
            x += col.width;
          });

          y += rowHeight;
        });
      }

      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        drawMixedText(
          doc,
          `${APP_NAME} · Audit Trail · የኢትዮጵያ ቀን እና ሰዓት (UTC+3)   |   Page ${i + 1} of ${range.count}`,
          margin,
          doc.page.height - margin - 12,
          { width: pageWidth, align: 'center', fonts, fontSize: 7.5, color: '#74777F' },
        );
      }

      doc.end();
    });
  }
}
