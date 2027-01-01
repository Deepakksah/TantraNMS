// Enterprise Data Export Utilities (CSV, JSON & PDF) for Tantra NMS Tables & Telemetry
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import html2canvas from 'html2canvas';

/**
 * Format current timestamp for filenames: YYYYMMDD_HHMMSS
 */
function getTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/**
 * Triggers a native browser file download from a Blob
 */
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Clean & format a cell value for CSV
 */
function formatCSVCell(val: any): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'object') {
    if (val instanceof Date) return val.toISOString();
    return `"${JSON.stringify(val).replace(/"/g, '""')}"`;
  }
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Export any array of objects to standard CSV format
 */
export function exportToCSV(data: any[], filenamePrefix: string, columnHeaders?: Record<string, string>): void {
  if (!data || data.length === 0) {
    alert('No data available to export.');
    return;
  }

  // Determine headers from data keys or custom mapping
  const sample = data[0];
  const keys = columnHeaders ? Object.keys(columnHeaders) : Object.keys(sample);
  const headerLabels = keys.map(k => (columnHeaders && columnHeaders[k]) ? columnHeaders[k] : k);

  const csvRows: string[] = [];
  // 1. Header row
  csvRows.push(headerLabels.map(formatCSVCell).join(','));

  // 2. Data rows
  for (const row of data) {
    const rowValues = keys.map(k => formatCSVCell(row[k]));
    csvRows.push(rowValues.join(','));
  }

  const csvContent = '\uFEFF' + csvRows.join('\r\n'); // Include UTF-8 BOM for Excel compatibility
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${filenamePrefix}_${getTimestamp()}.csv`);
}

/**
 * Export any array of objects or telemetry object directly to pretty JSON
 */
export function exportToJSON(data: any, filenamePrefix: string): void {
  if (!data || (Array.isArray(data) && data.length === 0)) {
    alert('No data available to export.');
    return;
  }

  const jsonString = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
  downloadBlob(blob, `${filenamePrefix}_${getTimestamp()}.json`);
}

/**
 * Export any array of objects to a formatted Landscape A4 PDF report
 */
export function exportToPDF(
  data: any[],
  filenamePrefix: string,
  options?: {
    title?: string;
    subtitle?: string;
    columnHeaders?: Record<string, string>;
  }
): void {
  if (!data || data.length === 0) {
    alert('No data available to export.');
    return;
  }

  const columnHeaders = options?.columnHeaders;
  const keys = columnHeaders ? Object.keys(columnHeaders) : Object.keys(data[0]);
  const head = [keys.map(k => (columnHeaders && columnHeaders[k]) ? columnHeaders[k] : k)];
  const body = data.map(row =>
    keys.map(k => {
      const val = row[k];
      if (val === null || val === undefined) return '-';
      if (typeof val === 'object') return JSON.stringify(val);
      return String(val);
    })
  );

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(options?.title || 'Tantra Network Management System (Tantra NMS) — Telemetry Report', 12, 10);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  const sub = options?.subtitle ? `${options.subtitle}  |  ` : '';
  doc.text(`${sub}Records: ${data.length}  |  Generated: ${new Date().toLocaleString()}`, 12, 17);

  autoTable(doc, {
    head,
    body,
    startY: 26,
    theme: 'grid',
    styles: { fontSize: 7, cellPadding: 1.8, overflow: 'linebreak' },
    headStyles: { fillColor: [2, 132, 199], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { top: 26, left: 10, right: 10, bottom: 12 },
  });

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Tantra NMS Enterprise Monitoring  •  Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 5,
      { align: 'center' }
    );
  }

  doc.save(`${filenamePrefix}_${getTimestamp()}.pdf`);
}

/**
 * Captures the master chart and each sensor card cleanly so no chart is ever sliced across
 * an A4 sheet boundary, laying them out with crisp A4 margins and server details.
 */
export async function exportVisualChartsToPDF(
  element: HTMLElement | null,
  filenamePrefix: string,
  options: {
    title: string;
    subtitle?: string;
    details?: { label: string; value: string }[];
    isDark?: boolean;
  }
): Promise<void> {
  if (!element) {
    alert('Charts container is not ready to export.');
    return;
  }

  const bgCapture = options.isDark ? '#0f172a' : '#ffffff';
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();   // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;          // 277mm
  const footerReserve = 12;

  // Page 1 Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 19, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12.5);
  doc.setFont('helvetica', 'bold');
  doc.text(options.title, margin, 8.5);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  const sub = options.subtitle ? `${options.subtitle}  |  ` : '';
  doc.text(`${sub}A4 Landscape Report  |  Generated: ${new Date().toLocaleString()}`, margin, 14.5);

  let cursorY = 23;

  // Server / Group Details Summary Box
  if (options.details && options.details.length > 0) {
    const cols = 4;
    const cellW = contentWidth / cols;
    const rowsNeeded = Math.ceil(options.details.length / cols);
    const boxH = rowsNeeded * 10.5 + 4;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, cursorY, contentWidth, boxH, 2, 2, 'FD');

    options.details.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = margin + col * cellW + 3;
      const y = cursorY + 5 + row * 10.5;

      doc.setFontSize(6.8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text(item.label.toUpperCase(), x, y);

      doc.setFontSize(8.2);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(String(item.value || '-').slice(0, 34), x, y + 4);
    });

    cursorY += boxH + 4;
  }

  const masterEl = element.querySelector<HTMLElement>('[data-pdf-master="true"]');
  const cardEls = Array.from(element.querySelectorAll<HTMLElement>('[data-pdf-card="true"]'));

  if (masterEl || cardEls.length > 0) {
    // 1. Render Master Chart on Page 1 fitting cleanly within remaining A4 height
    if (masterEl) {
      const masterCanvas = await html2canvas(masterEl, {
        scale: 2,
        backgroundColor: bgCapture,
        useCORS: true,
        logging: false,
      });
      const availH = pageHeight - cursorY - footerReserve;
      let wMm = contentWidth;
      let hMm = (masterCanvas.height / masterCanvas.width) * wMm;
      if (hMm > availH) {
        hMm = availH;
        wMm = (masterCanvas.width / masterCanvas.height) * hMm;
      }
      const xOffset = margin + (contentWidth - wMm) / 2;
      doc.addImage(masterCanvas.toDataURL('image/png'), 'PNG', xOffset, cursorY, wMm, hMm);
      cursorY += hMm + 5;
    }

    // 2. Render Sensor Cards in clean 3-column A4 rows without ever splitting a card across pages
    if (cardEls.length > 0) {
      const colsPerRow = 3;
      const gapMm = 4;
      const cardWidthMm = (contentWidth - gapMm * (colsPerRow - 1)) / colsPerRow;

      for (let i = 0; i < cardEls.length; i += colsPerRow) {
        const rowEls = cardEls.slice(i, i + colsPerRow);
        const rowCanvases = await Promise.all(
          rowEls.map(el =>
            html2canvas(el, {
              scale: 2,
              backgroundColor: bgCapture,
              useCORS: true,
              logging: false,
            })
          )
        );

        const rowHeightsMm = rowCanvases.map(c => (c.height / c.width) * cardWidthMm);
        const maxRowHeightMm = Math.max(...rowHeightsMm, 30);

        if (cursorY + maxRowHeightMm > pageHeight - footerReserve) {
          doc.addPage();
          cursorY = margin + 2;
        }

        rowCanvases.forEach((c, idx) => {
          const x = margin + idx * (cardWidthMm + gapMm);
          const hMm = rowHeightsMm[idx];
          doc.addImage(c.toDataURL('image/png'), 'PNG', x, cursorY, cardWidthMm, hMm);
        });

        cursorY += maxRowHeightMm + 4;
      }
    }
  } else {
    // Fallback single-element capture
    const canvas = await html2canvas(element, {
      scale: 2,
      backgroundColor: bgCapture,
      useCORS: true,
      logging: false,
    });
    const availH = pageHeight - cursorY - footerReserve;
    const hMm = Math.min(availH, (canvas.height / canvas.width) * contentWidth);
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', margin, cursorY, contentWidth, hMm);
  }

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Tantra Network Management System (Tantra NMS)  •  A4 Visual Sensor & Telemetry Report  •  Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 5,
      { align: 'center' }
    );
  }

  doc.save(`${filenamePrefix}_${getTimestamp()}.pdf`);
}

