'use strict';
/*
 * Report generators with no dependencies: a STORE-only ZIP writer → minimal .xlsx (inline strings),
 * and a minimal text/table PDF (Helvetica, WinAnsi). Both return Uint8Array; the native bridge
 * (shareFile) hands the bytes to the share sheet / "open with".
 */
window.Reports = (function () {
  const enc = new TextEncoder();

  // ------------------------------------------------------------------ ZIP (store, no compression)
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function dosDateTime(d) {
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { time, date };
  }
  function u16(v) { return [v & 0xFF, (v >>> 8) & 0xFF]; }
  function u32(v) { return [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF]; }
  /** files: [{ name, data: string | Uint8Array }] → Uint8Array */
  function zip(files, now = new Date()) {
    const { time, date } = dosDateTime(now);
    const parts = []; const central = []; let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const local = new Uint8Array([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(time), ...u16(date),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...name]);
      parts.push(local, data);
      central.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(time), ...u16(date),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
        ...u32(0), ...u32(offset), ...name]));
      offset += local.length + data.length;
    }
    const cdSize = central.reduce((n, c) => n + c.length, 0);
    const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), ...u16(0)]);
    const total = offset + cdSize + end.length;
    const out = new Uint8Array(total); let p = 0;
    for (const b of [...parts, ...central, end]) { out.set(b, p); p += b.length; }
    return out;
  }

  // ------------------------------------------------------------------ XLSX
  function xmlEscape(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function colName(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function sheetXml(rows, widths) {
    let out = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    if (widths && widths.length) out += '<cols>' + widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>';
    out += '<sheetData>';
    rows.forEach((row, r) => {
      out += `<row r="${r + 1}">`;
      row.forEach((v, c) => {
        const ref = colName(c) + (r + 1);
        if (typeof v === 'number' && Number.isFinite(v)) out += `<c r="${ref}"${r === 0 ? '' : ''}><v>${v}</v></c>`;
        else if (v === null || v === undefined || v === '') return;
        else out += `<c r="${ref}" t="inlineStr"${r === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${xmlEscape(v)}</t></is></c>`;
      });
      out += '</row>';
    });
    return out + '</sheetData></worksheet>';
  }
  /** sheets: [{ name, rows: any[][], widths?: number[] }] → Uint8Array (.xlsx) */
  function xlsx(sheets) {
    const files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map((s, i) => `<sheet name="${xmlEscape(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
    ];
    sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.rows, s.widths) }));
    return zip(files);
  }

  // ------------------------------------------------------------------ PDF (Helvetica, WinAnsi)
  const WINANSI = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97 };
  function winAnsi(s) {
    let out = '';
    for (const ch of String(s)) {
      const code = ch.codePointAt(0);
      if (code < 0x80) out += ch;
      else if (WINANSI[ch] !== undefined) out += String.fromCharCode(WINANSI[ch]);
      else if (code >= 0xA0 && code <= 0xFF) out += ch;
      else out += '?';
    }
    return out.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/\r?\n/g, ' ');
  }
  function latin1Bytes(s) { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xFF; return b; }
  // Helvetica widths (per 1000 em) for the characters we print; everything else ≈ 556.
  const HW = { ' ': 278, '!': 278, '"': 355, '#': 556, '$': 556, '%': 889, '&': 667, "'": 191, '(': 333, ')': 333, '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278, '0': 556, '1': 556, '2': 556, '3': 556, '4': 556, '5': 556, '6': 556, '7': 556, '8': 556, '9': 556, ':': 278, ';': 278, '<': 584, '=': 584, '>': 584, '?': 556, '@': 1015, 'A': 667, 'B': 667, 'C': 722, 'D': 722, 'E': 667, 'F': 611, 'G': 778, 'H': 722, 'I': 278, 'J': 500, 'K': 667, 'L': 556, 'M': 833, 'N': 722, 'O': 778, 'P': 667, 'Q': 778, 'R': 722, 'S': 667, 'T': 611, 'U': 722, 'V': 667, 'W': 944, 'X': 667, 'Y': 667, 'Z': 611, 'a': 556, 'b': 556, 'c': 500, 'd': 556, 'e': 556, 'f': 278, 'g': 556, 'h': 556, 'i': 222, 'j': 222, 'k': 500, 'l': 222, 'm': 833, 'n': 556, 'o': 556, 'p': 556, 'q': 556, 'r': 333, 's': 500, 't': 278, 'u': 556, 'v': 500, 'w': 722, 'x': 500, 'y': 500, 'z': 500, '€': 556, 'ä': 556, 'ö': 556, 'ü': 556, 'Ä': 667, 'Ö': 778, 'Ü': 722, 'ß': 611, '–': 556 };
  function textWidth(s, size) { let w = 0; for (const ch of String(s)) w += (HW[ch] || 556); return w * size / 1000; }

  /**
   * doc: { title, subtitle, lines: [{ text, size?, bold? }], tables: [{ title?, columns: [{ label, width, align? }], rows: string[][] }] }
   * A4 portrait, automatic page breaks. Returns Uint8Array.
   */
  function pdf(doc) {
    const W = 595.28, H = 841.89, M = 48, LH = 15;
    const pages = []; let content = []; let y = H - M;
    const newPage = () => { if (content.length) pages.push(content); content = []; y = H - M; };
    const ensure = (h) => { if (y - h < M) { newPage(); } };
    const text = (x, yy, s, size = 10, bold = false, align = 'left', width = 0) => {
      let tx = x;
      if (align === 'right') tx = x + width - textWidth(s, size);
      else if (align === 'center') tx = x + (width - textWidth(s, size)) / 2;
      content.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${tx.toFixed(2)} ${yy.toFixed(2)} Tm (${winAnsi(s)}) Tj ET`);
    };
    const hline = (yy, x1 = M, x2 = W - M, gray = 0.75) => content.push(`${gray} G 0.5 w ${x1.toFixed(2)} ${yy.toFixed(2)} m ${x2.toFixed(2)} ${yy.toFixed(2)} l S 0 G`);

    newPage();
    text(M, y - 18, doc.title || '', 18, true); y -= 24;
    if (doc.subtitle) { text(M, y - 12, doc.subtitle, 11); y -= 16; }
    hline(y - 4); y -= 14;
    for (const l of doc.lines || []) { ensure(LH); text(M, y - 11, l.text, l.size || 11, !!l.bold); y -= (l.size || 11) + 5; }
    for (const t of doc.tables || []) {
      y -= 8; ensure(LH * 3);
      if (t.title) { text(M, y - 12, t.title, 12, true); y -= 20; }
      const header = () => {
        let x = M; t.columns.forEach((c) => { text(x + 2, y - 11, c.label, 9, true, c.align, c.width - 4); x += c.width; });
        hline(y - 14, M, M + t.columns.reduce((n, c) => n + c.width, 0), 0.4); y -= 18;
      };
      header();
      for (const row of t.rows) {
        if (y - LH < M) { newPage(); header(); }
        let x = M; row.forEach((cell, i) => { const c = t.columns[i]; text(x + 2, y - 11, cell, 9, false, c.align, c.width - 4); x += c.width; });
        hline(y - 14, M, M + t.columns.reduce((n, c) => n + c.width, 0), 0.88); y -= LH;
      }
    }
    newPage(); // flush the last page
    // objects
    const objs = [];
    const add = (s) => { objs.push(s); return objs.length; };
    add('<< /Type /Catalog /Pages 2 0 R >>');          // 1
    add('');                                             // 2 (pages, filled later)
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');      // 3
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'); // 4
    const pageIds = [];
    pages.forEach((c, i) => {
      const stream = c.join('\n');
      const sId = add(`<< /Length ${latin1Bytes(stream).length} >>\nstream\n${stream}\nendstream`);
      const footer = `BT /F1 8 Tf 1 0 0 1 ${(W - M - 60).toFixed(2)} ${(M / 2).toFixed(2)} Tm (Seite ${i + 1} / ${pages.length}) Tj ET`;
      const fId = add(`<< /Length ${footer.length} >>\nstream\n${footer}\nendstream`);
      const pId = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents [${sId} 0 R ${fId} 0 R] >>`);
      pageIds.push(pId);
    });
    objs[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => id + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`;
    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const offsets = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return latin1Bytes(out);
  }

  function toBase64(bytes) {
    let s = ''; const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(s);
  }

  return { zip, xlsx, pdf, toBase64, crc32 };
})();
