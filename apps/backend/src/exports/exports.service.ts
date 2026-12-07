import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  APP_NAME,
  DEFAULT_SUB_CITY,
  PERMISSION_KEYS,
  type SiteVisitReportDto,
  type VisitFilterParams,
} from '@repo/shared-types';
import { formatAddisAbabaDateTime, formatDuration } from '@repo/validation';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedRequestUser } from '../common/decorators/auth.decorators';
import { VisitsService } from '../visits/visits.service';

function escapeCsvCell(value: string | null | undefined): string {
  const str = value ?? '';
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

interface PdfTableColumn {
  header: string;
  width: number;
  align?: 'left' | 'center';
}

const PDF_COLUMNS: PdfTableColumn[] = [
  { header: '#', width: 22, align: 'center' },
  { header: 'Ticket', width: 68 },
  { header: 'Employee', width: 82 },
  { header: 'Permit No.', width: 76 },
  { header: 'Site & Address', width: 112 },
  { header: 'Woreda', width: 38, align: 'center' },
  { header: 'Purpose', width: 80 },
  { header: 'Status', width: 58, align: 'center' },
  { header: 'Started (Eth. Cal & Time)', width: 98 },
  { header: 'Finished / Duration', width: 96 },
  { header: 'Notes / Audit', width: 47 },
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
    const includeAdminMeta =
      actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL) ||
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
        r.status,
        formatAddisAbabaDateTime(r.startedAt),
        r.finishedAt ? formatAddisAbabaDateTime(r.finishedAt) : '',
        r.finishedAt ? formatDuration(r.startedAt, r.finishedAt) : 'Active',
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
        format: 'csv',
        rowCount: rows.length,
        scopedToAll: actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL),
        filters,
      },
    });

    return lines.join('\r\n');
  }

  async generateVisitsPdf(
    filters: VisitFilterParams,
    actor: AuthenticatedRequestUser,
  ): Promise<Buffer> {
    const rows = await this.visitsService.findAllForExport(filters, actor);
    const pdfBuffer = await this.buildPdfBuffer(rows, actor);

    await this.auditService.record({
      actorId: actor.id,
      action: 'EXPORT_PDF_GENERATED',
      targetType: 'SiteVisitExport',
      metadata: {
        format: 'pdf',
        rowCount: rows.length,
        scopedToAll: actor.permissions.includes(PERMISSION_KEYS.VISITS_READ_ALL),
        filters,
      },
    });

    return pdfBuffer;
  }

  private buildPdfBuffer(
    rows: SiteVisitReportDto[],
    actor: AuthenticatedRequestUser,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const margin = 32;
      const doc = new PDFDocument({
        margin,
        size: 'A4',
        layout: 'landscape',
        bufferPages: true,
      });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const pageWidth = doc.page.width - margin * 2;
      const pageBottom = doc.page.height - margin - 24;

      // Title banner
      doc.rect(margin, margin, pageWidth, 46).fill('#312E81');
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(15)
        .text(`${APP_NAME} — Official Site Visit Report`, margin + 12, margin + 10);
      doc
        .font('Helvetica')
        .fontSize(9)
        .text(
          `${DEFAULT_SUB_CITY} Sub-City · Generated by ${actor.fullName} · ${formatAddisAbabaDateTime(new Date())}`,
          margin + 12,
          margin + 28,
        );

      // Summary counts strip
      const activeCount = rows.filter((r) => r.status === 'in_progress').length;
      const completedCount = rows.filter((r) => r.status === 'completed').length;
      const cancelledCount = rows.filter((r) => r.status === 'cancelled').length;

      let y = margin + 54;
      doc.rect(margin, y, pageWidth, 24).fillAndStroke('#EEF2FF', '#C7D2FE');
      doc
        .fillColor('#0F172A')
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(
          `Total Records: ${rows.length}     |     In Progress: ${activeCount}     |     Completed: ${completedCount}     |     Cancelled: ${cancelledCount}`,
          margin + 10,
          y + 7,
        );
      y += 32;

      const drawTableHeader = (startY: number): number => {
        const headerHeight = 26;
        let x = margin;
        doc.rect(margin, startY, pageWidth, headerHeight).fill('#312E81');
        doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8);

        for (const col of PDF_COLUMNS) {
          doc.text(col.header, x + 4, startY + 7, {
            width: col.width - 8,
            align: col.align ?? 'left',
          });
          x += col.width;
        }
        return startY + headerHeight;
      };

      y = drawTableHeader(y);

      if (rows.length === 0) {
        doc.rect(margin, y, pageWidth, 32).fillAndStroke('#FFFFFF', '#D0D5DD');
        doc
          .fillColor('#44474E')
          .font('Helvetica')
          .fontSize(10)
          .text('No site visit records matched the selected filters.', margin + 10, y + 10);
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
            r.status.replace('_', ' ').toUpperCase(),
            formatAddisAbabaDateTime(r.startedAt),
            r.finishedAt
              ? `${formatAddisAbabaDateTime(r.finishedAt)}\n(${formatDuration(r.startedAt, r.finishedAt)})`
              : `Ongoing\n(${formatDuration(r.startedAt)})`,
            reasonNotes || '-',
          ];

          doc.font('Helvetica').fontSize(7.5);
          let maxTextHeight = 14;
          cells.forEach((cellText, colIdx) => {
            const colWidth = PDF_COLUMNS[colIdx]!.width - 8;
            const h = doc.heightOfString(cellText, { width: colWidth });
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
              colIdx === 6
                ? r.status === 'completed'
                  ? '#059669'
                  : r.status === 'cancelled'
                    ? '#E11D48'
                    : '#4F46E5'
                : '#0F172A';

            doc
              .fillColor(textColor)
              .font(colIdx === 6 || colIdx === 2 ? 'Helvetica-Bold' : 'Helvetica')
              .fontSize(7.5)
              .text(cellText, x + 4, y + 5, {
                width: col.width - 8,
                align: col.align ?? 'left',
              });
            x += col.width;
          });

          y += rowHeight;
        });
      }

      // Page footers
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        doc
          .fillColor('#74777F')
          .font('Helvetica')
          .fontSize(8)
          .text(
            `${APP_NAME} · ${DEFAULT_SUB_CITY} · Ethiopian Calendar (E.C.) & Ethiopian Time (UTC+3)   |   Page ${i + 1} of ${range.count}`,
            margin,
            doc.page.height - margin - 12,
            { width: pageWidth, align: 'center' },
          );
      }

      doc.end();
    });
  }
}
