export interface ExportColumn<T = any> {
  header: string;
  key?: Extract<keyof T, string>;
  accessor?: (row: T, index: number) => string | number | boolean | null | undefined;
  width?: number;
  align?: 'left' | 'right';
}

export interface ExportSummaryPair {
  label: string;
  value: string | number;
}

function sanitizePdfText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/₹/g, 'Rs. ')
    .replace(/—|–/g, '-')
    .replace(/•/g, '*')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfLiteral(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

export function extractCellValue<T>(
  row: T,
  col: ExportColumn<T>,
  index: number
): string | number {
  let raw: unknown;
  if (col.accessor) {
    raw = col.accessor(row, index);
  } else if (col.key && row && typeof row === 'object') {
    raw = (row as Record<string, unknown>)[col.key];
  } else {
    raw = '';
  }

  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : '';
  if (typeof raw === 'boolean') return raw ? 'Yes' : 'No';
  return String(raw);
}

// ---------- 1. GENUINE BINARY .XLSX BUILDER (OOXML + ZIP STORE) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipStore(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    // Local file header (30 bytes + name)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression: 0 (store)
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, file.data);

    // Central directory header (46 bytes + name)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralParts.push(ch);
    offset += lh.length + size;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen =
    offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

function excelColName(idx: number): string {
  let name = '';
  let n = idx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

export function buildXlsxUint8Array<T>(
  title: string,
  columns: ExportColumn<T>[],
  rows: T[],
  summaryPairs: ExportSummaryPair[] = []
): Uint8Array {
  const encoder = new TextEncoder();
  const safeSheetTitle = title.replace(/[\[\]\*\?\/\\:]/g, ' ').slice(0, 31).trim() || 'Report';
  const generatedStr = new Date().toLocaleString('en-IN');

  // Track max char widths per column
  const colWidths = columns.map((c) => Math.max(c.header.length + 4, c.width ? Math.round(c.width / 5) : 14));

  const rowXmls: string[] = [];

  // Row 1: Report Title Banner
  rowXmls.push(
    `<row r="1" ht="24" customHeight="1"><c r="A1" s="1" t="inlineStr"><is><t>${escapeXml(
      `TOLAND — ${title}`
    )}</t></is></c></row>`
  );

  // Row 2: Timestamp & KPI Summary
  const summaryText = [
    `Generated: ${generatedStr}`,
    ...summaryPairs.map((s) => `${s.label}: ${s.value}`),
  ].join('  |  ');
  rowXmls.push(
    `<row r="2" ht="18" customHeight="1"><c r="A2" s="2" t="inlineStr"><is><t>${escapeXml(
      summaryText
    )}</t></is></c></row>`
  );

  // Row 4: Table Headers
  const headerCells = columns
    .map(
      (col, cIdx) =>
        `<c r="${excelColName(cIdx)}4" s="3" t="inlineStr"><is><t>${escapeXml(col.header)}</t></is></c>`
    )
    .join('');
  rowXmls.push(`<row r="4" ht="22" customHeight="1">${headerCells}</row>`);

  // Row 5+: Data rows
  rows.forEach((row, rIdx) => {
    const excelRow = rIdx + 5;
    const styleIdx = rIdx % 2 === 1 ? '5' : '4';
    const cells = columns
      .map((col, cIdx) => {
        const val = extractCellValue(row, col, rIdx);
        const ref = `${excelColName(cIdx)}${excelRow}`;
        const len = String(val).length + 3;
        if (len > colWidths[cIdx]) {
          colWidths[cIdx] = Math.min(48, len);
        }
        if (typeof val === 'number' && Number.isFinite(val)) {
          return `<c r="${ref}" s="${styleIdx}" t="n"><v>${val}</v></c>`;
        }
        return `<c r="${ref}" s="${styleIdx}" t="inlineStr"><is><t>${escapeXml(String(val))}</t></is></c>`;
      })
      .join('');
    rowXmls.push(`<row r="${excelRow}">${cells}</row>`);
  });

  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <cols>${colsXml}</cols>
  <sheetData>${rowXmls.join('')}</sheetData>
</worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="10"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FF14532D"/><name val="Calibri"/></font>
    <font><i/><sz val="9"/><color rgb="FF475569"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF14532D"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border/>
    <border><left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>
  </cellXfs>
</styleSheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${escapeXml(safeSheetTitle)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return buildZipStore([
    { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(wbRelsXml) },
    { name: 'xl/styles.xml', data: encoder.encode(stylesXml) },
    { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheetXml) },
  ]);
}

// ---------- 2. GENUINE MULTI-PAGE BINARY .PDF BUILDER (PDF 1.4) ----------

function wrapTextToLines(text: string, maxChars: number): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [''];
  if (clean.length <= maxChars) return [clean];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3); // Keep row height bounded
}

export function buildPdfUint8Array<T>(
  title: string,
  subtitle: string,
  columns: ExportColumn<T>[],
  rows: T[],
  summaryPairs: ExportSummaryPair[] = []
): Uint8Array {
  const isLandscape = columns.length > 5;
  const pageW = isLandscape ? 842 : 595;
  const pageH = isLandscape ? 595 : 842;
  const marginX = 32;
  const tableW = pageW - marginX * 2;
  const bottomLimit = 44;

  // Compute proportional column widths
  const rawWeights = columns.map((c, cIdx) => {
    if (c.width) return c.width;
    let maxLen = c.header.length;
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const len = sanitizePdfText(extractCellValue(rows[i], c, i)).length;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(34, Math.max(8, maxLen));
  });
  const totalWeight = rawWeights.reduce((s, w) => s + w, 0) || 1;
  const colWidths = rawWeights.map((w) => (w / totalWeight) * tableW);

  const pagesContent: string[] = [];
  const generatedStr = sanitizePdfText(new Date().toLocaleString('en-IN'));
  const cleanTitle = sanitizePdfText(title);
  const cleanSubtitle = sanitizePdfText(subtitle);

  let cmds: string[] = [];
  let curY = pageH;

  const startNewPage = (isFirst: boolean) => {
    if (cmds.length > 0) {
      pagesContent.push(cmds.join('\n'));
    }
    cmds = [];
    curY = pageH - 28;

    // Top TOLAND green header bar
    cmds.push(`0.078 0.325 0.176 rg ${marginX} ${curY - 40} ${tableW} 40 re f`);
    cmds.push(`1 1 1 rg BT /F2 13 Tf ${marginX + 12} ${curY - 18} Td (${escapePdfLiteral(`TOLAND - ${cleanTitle}`)}) Tj ET`);
    cmds.push(`0.85 0.95 0.88 rg BT /F1 8 Tf ${marginX + 12} ${curY - 31} Td (${escapePdfLiteral(`${cleanSubtitle} | Generated: ${generatedStr}`)}) Tj ET`);
    curY -= 50;

    // KPI Summary strip on page 1
    if (isFirst && summaryPairs.length > 0) {
      cmds.push(`0.941 0.969 0.949 rg ${marginX} ${curY - 22} ${tableW} 22 re f`);
      cmds.push(`0.812 0.878 0.835 RG 0.5 w ${marginX} ${curY - 22} ${tableW} 22 re S`);
      const summaryLine = sanitizePdfText(
        summaryPairs.map((p) => `${p.label}: ${p.value}`).join('   |   ')
      );
      cmds.push(`0.078 0.325 0.176 rg BT /F2 8 Tf ${marginX + 8} ${curY - 14} Td (${escapePdfLiteral(summaryLine.slice(0, isLandscape ? 145 : 95))}) Tj ET`);
      curY -= 30;
    }

    // Table Header Bar
    cmds.push(`0.059 0.090 0.165 rg ${marginX} ${curY - 20} ${tableW} 20 re f`);
    let xPos = marginX;
    columns.forEach((col, i) => {
      const cw = colWidths[i];
      const maxChars = Math.max(4, Math.floor((cw - 8) / 4.6));
      const hTxt = sanitizePdfText(col.header).slice(0, maxChars);
      cmds.push(`1 1 1 rg BT /F2 7.5 Tf ${xPos + 4} ${curY - 13} Td (${escapePdfLiteral(hTxt)}) Tj ET`);
      xPos += cw;
    });
    curY -= 20;
  };

  startNewPage(true);

  if (rows.length === 0) {
    cmds.push(`0.4 0.45 0.5 rg BT /F1 10 Tf ${marginX + 12} ${curY - 26} Td (No records match the current filter.) Tj ET`);
  } else {
    rows.forEach((row, rIdx) => {
      const cellLines = columns.map((col, cIdx) => {
        const cw = colWidths[cIdx];
        const maxChars = Math.max(4, Math.floor((cw - 8) / 4.2));
        return wrapTextToLines(String(extractCellValue(row, col, rIdx)), maxChars);
      });
      const maxLineCount = Math.max(1, ...cellLines.map((l) => l.length));
      const rowH = Math.max(17, maxLineCount * 10 + 7);

      if (curY - rowH < bottomLimit) {
        startNewPage(false);
      }

      // Alternating row fill
      if (rIdx % 2 === 1) {
        cmds.push(`0.973 0.980 0.988 rg ${marginX} ${curY - rowH} ${tableW} ${rowH} re f`);
      }
      cmds.push(`0.886 0.910 0.941 RG 0.4 w ${marginX} ${curY - rowH} ${tableW} ${rowH} re S`);

      let xPos = marginX;
      cellLines.forEach((lines, cIdx) => {
        const cw = colWidths[cIdx];
        lines.forEach((line, lIdx) => {
          const textY = curY - 11 - lIdx * 10;
          cmds.push(
            `0.12 0.16 0.23 rg BT /F1 7.5 Tf ${xPos + 4} ${textY} Td (${escapePdfLiteral(line)}) Tj ET`
          );
        });
        xPos += cw;
      });

      curY -= rowH;
    });
  }

  if (cmds.length > 0) {
    pagesContent.push(cmds.join('\n'));
  }

  // Add page footer to each page
  const totalPages = pagesContent.length;
  const finalizedStreams = pagesContent.map((stream, idx) => {
    const footerCmd = `0.45 0.50 0.58 rg BT /F1 7.5 Tf ${marginX} 20 Td (${escapePdfLiteral(
      `TOLAND | Page ${idx + 1} of ${totalPages} | Total Rows: ${rows.length}`
    )}) Tj ET`;
    return `${stream}\n${footerCmd}`;
  });

  // Assemble PDF 1.4 objects with byte-accurate xref table
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    bytePos += b.length;
  };

  pushStr('%PDF-1.4\n');

  // Object IDs:
  // 1: Catalog, 2: Pages, 3: Font F1 (Helvetica), 4: Font F2 (Helvetica-Bold)
  // Per page i (0..N-1): Page obj = 5 + i*2, Content obj = 6 + i*2
  const addObj = (id: number, body: string) => {
    offsets[id] = bytePos;
    pushStr(`${id} 0 obj\n${body}\nendobj\n`);
  };

  const pageIds = finalizedStreams.map((_, i) => 5 + i * 2);

  addObj(1, `<< /Type /Catalog /Pages 2 0 R >>`);
  addObj(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  addObj(3, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`);
  addObj(4, `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`);

  finalizedStreams.forEach((streamStr, i) => {
    const pageObjId = 5 + i * 2;
    const contentObjId = 6 + i * 2;
    const streamBytes = encoder.encode(streamStr);

    addObj(
      pageObjId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>`
    );
    offsets[contentObjId] = bytePos;
    pushStr(`${contentObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
    chunks.push(streamBytes);
    bytePos += streamBytes.length;
    pushStr(`\nendstream\nendobj\n`);
  });

  const xrefOffset = bytePos;
  const totalObjs = offsets.length;
  pushStr(`xref\n0 ${totalObjs}\n`);
  pushStr(`0000000000 65535 f \n`);
  for (let id = 1; id < totalObjs; id++) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const result = new Uint8Array(bytePos);
  let pos = 0;
  for (const c of chunks) {
    result.set(c, pos);
    pos += c.length;
  }
  return result;
}

// ---------- 3. GOOGLE SHEETS & WHATSAPP HELPERS ----------

export function buildGoogleSheetsTsv<T>(
  columns: ExportColumn<T>[],
  rows: T[]
): string {
  const esc = (v: string | number) => String(v).replace(/[\t\r\n]+/g, ' ').trim();
  const lines = [
    columns.map((c) => esc(c.header)).join('\t'),
    ...rows.map((r, i) => columns.map((c) => esc(extractCellValue(r, c, i))).join('\t')),
  ];
  return lines.join('\n');
}

export function buildWhatsAppSummaryText<T>(
  title: string,
  columns: ExportColumn<T>[],
  rows: T[],
  summaryPairs: ExportSummaryPair[] = [],
  customNote = ''
): string {
  const lines: string[] = [];
  lines.push(`*TOLAND — ${title}*`);
  lines.push(`Date: ${new Date().toLocaleDateString('en-IN')}`);
  if (customNote.trim()) {
    lines.push(`_${customNote.trim()}_`);
  }
  lines.push('');

  if (summaryPairs.length > 0) {
    lines.push('*Summary:*');
    summaryPairs.forEach((s) => {
      lines.push(`• ${s.label}: *${s.value}*`);
    });
    lines.push('');
  }

  const maxPreview = Math.min(rows.length, 8);
  lines.push(`*Records (${rows.length} total${rows.length > maxPreview ? `, showing top ${maxPreview}` : ''}):*`);

  for (let i = 0; i < maxPreview; i++) {
    const r = rows[i];
    const primaryCols = columns.slice(0, 4);
    const parts = primaryCols
      .map((c) => {
        const val = extractCellValue(r, c, i);
        return val !== '' ? `${c.header}: ${val}` : null;
      })
      .filter(Boolean);
    lines.push(`${i + 1}. ${parts.join(' | ')}`);
  }

  if (rows.length > maxPreview) {
    lines.push(`... +${rows.length - maxPreview} more rows`);
  }

  return lines.join('\n');
}

export function downloadBinaryFile(
  bytes: Uint8Array,
  filename: string,
  mimeType: string
) {
  const blobBytes = new Uint8Array(bytes.byteLength);
  blobBytes.set(bytes);
  const blob = new Blob([blobBytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...Array.from(slice));
  }
  return btoa(binary);
}
