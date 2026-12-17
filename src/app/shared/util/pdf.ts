// Écriture d'un document PDF vectoriel sans bibliothèque : texte (Helvetica et Helvetica gras, les polices de base de tout lecteur
// PDF), rectangles, lignes et secteurs d'anneau. Les coordonnées sont en points depuis le coin haut-gauche de la page (A4 : 595 × 842).

export type Color = string; // « #rrggbb »

export interface TextStyle {
  readonly size?: number;
  readonly bold?: boolean;
  readonly color?: Color;
  readonly align?: 'left' | 'center' | 'right';
}

import type { TtfFont } from './pdf-ttf';

const ENCODER = new TextEncoder();

/** Polices TrueType incorporées au document (à la place d'Helvetica). */
export interface PdfFonts {
  readonly regular: TtfFont;
  readonly bold: TtfFont;
}

// ------------------------------------------------------------------ largeurs des caractères (Helvetica, millièmes d'em)

const REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
] as const;

const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
  611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
  278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
] as const;

/** Largeur d'un texte en points ; les lettres accentuées prennent la largeur de leur lettre de base. */
export function textWidth(text: string, size: number, bold = false): number {
  const table = bold ? BOLD : REGULAR;
  let total = 0;
  for (const char of text) {
    const base = char.normalize('NFD')[0] ?? ' ';
    const code = base.charCodeAt(0);
    let width = 556;
    if (code >= 32 && code <= 126) {
      width = table[code - 32] ?? 556;
    } else if (char === '—' || char === '…') {
      width = 1000;
    } else if (char === '’' || char === '‘') {
      width = bold ? 278 : 222;
    } else if (char === '·') {
      width = 278;
    } else if (/\s/.test(char)) {
      width = 278;
    }
    total += width;
  }
  return (total * size) / 1000;
}

// ------------------------------------------------------------------ encodage

const WIN_ANSI: Readonly<Record<number, number>> = {
  0x20ac: 0x80,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x2026: 0x85,
  0x0152: 0x8c,
  0x0153: 0x9c,
};

/** Texte → octets WinAnsi (accents français compris) ; les espaces insécables deviennent des espaces. */
export function winAnsi(text: string): number[] {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 63;
    if (code === 0xa0 || code === 0x202f || code === 0x2009) {
      bytes.push(0x20);
    } else if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) {
      bytes.push(code);
    } else {
      bytes.push(WIN_ANSI[code] ?? 63);
    }
  }
  return bytes;
}

/** Chaîne PDF littérale : parenthèses, barre oblique et octets hors ASCII échappés. */
function literal(bytes: readonly number[]): string {
  let out = '(';
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) {
      out += `\\${String.fromCharCode(b)}`;
    } else if (b < 32 || b > 126) {
      out += `\\${b.toString(8).padStart(3, '0')}`;
    } else {
      out += String.fromCharCode(b);
    }
  }
  return `${out})`;
}

const num = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

function rgb(color: Color): string {
  const hex = color.replace('#', '');
  const channel = (i: number): string => num(parseInt(hex.slice(i, i + 2), 16) / 255);
  return `${channel(0)} ${channel(2)} ${channel(4)}`;
}

// ------------------------------------------------------------------ page

const KAPPA = 0.5522847498;

export class PdfPage {
  private readonly ops: string[] = [];

  constructor(
    readonly width: number,
    readonly height: number,
    private readonly fonts?: PdfFonts,
  ) {}

  /** Largeur d'un texte en points, avec la police du document. */
  measure(text: string, size: number, bold = false): number {
    if (!this.fonts) {
      return textWidth(text, size, bold);
    }
    return (bold ? this.fonts.bold : this.fonts.regular).measure(text, size);
  }

  /** Tronque un texte avec « … » pour qu'il tienne dans `width`. */
  fit(text: string, width: number, size: number, bold = false): string {
    if (this.measure(text, size, bold) <= width) {
      return text;
    }
    let cut = text;
    while (cut.length > 1 && this.measure(`${cut}…`, size, bold) > width) {
      cut = cut.slice(0, -1);
    }
    return `${cut.trimEnd()}…`;
  }

  /** Coupe un texte en lignes d'au plus `width` points (au plus `max` lignes, la dernière terminée par « … » si besoin). */
  wrap(text: string, width: number, size: number, max: number, bold = false): string[] {
    const lines: string[] = [];
    let line = '';
    const words = text.split(/\s+/).filter(Boolean);
    for (const [i, word] of words.entries()) {
      const next = line ? `${line} ${word}` : word;
      if (this.measure(next, size, bold) <= width || !line) {
        line = next;
      } else if (lines.length === max - 1) {
        return [...lines, this.fit([line, ...words.slice(i)].join(' '), width, size, bold)];
      } else {
        lines.push(line);
        line = word;
      }
    }
    if (line) {
      lines.push(this.fit(line, width, size, bold));
    }
    return lines;
  }

  /** Ordonnée PDF (origine en bas) d'une ordonnée depuis le haut. */
  private y(top: number): number {
    return this.height - top;
  }

  private roundedPath(x: number, top: number, w: number, h: number, radius: number): string {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    const y0 = this.y(top + h);
    const y1 = this.y(top);
    const k = r * KAPPA;
    return [
      `${num(x + r)} ${num(y0)} m`,
      `${num(x + w - r)} ${num(y0)} l`,
      `${num(x + w - r + k)} ${num(y0)} ${num(x + w)} ${num(y0 + r - k)} ${num(x + w)} ${num(y0 + r)} c`,
      `${num(x + w)} ${num(y1 - r)} l`,
      `${num(x + w)} ${num(y1 - r + k)} ${num(x + w - r + k)} ${num(y1)} ${num(x + w - r)} ${num(y1)} c`,
      `${num(x + r)} ${num(y1)} l`,
      `${num(x + r - k)} ${num(y1)} ${num(x)} ${num(y1 - r + k)} ${num(x)} ${num(y1 - r)} c`,
      `${num(x)} ${num(y0 + r)} l`,
      `${num(x)} ${num(y0 + r - k)} ${num(x + r - k)} ${num(y0)} ${num(x + r)} ${num(y0)} c`,
      'h',
    ].join('\n');
  }

  /** Rectangle (coins arrondis si `radius`), rempli et/ou bordé. */
  rect(
    x: number,
    top: number,
    w: number,
    h: number,
    style: { fill?: Color; stroke?: Color; lineWidth?: number; radius?: number } = {},
  ): void {
    const path =
      style.radius && style.radius > 0
        ? this.roundedPath(x, top, w, h, style.radius)
        : `${num(x)} ${num(this.y(top + h))} ${num(w)} ${num(h)} re`;
    const ops: string[] = [];
    if (style.fill) {
      ops.push(`${rgb(style.fill)} rg`);
    }
    if (style.stroke) {
      ops.push(`${rgb(style.stroke)} RG`, `${num(style.lineWidth ?? 0.75)} w`);
    }
    const paint = style.fill && style.stroke ? 'B' : style.fill ? 'f' : style.stroke ? 'S' : 'n';
    this.ops.push(`${ops.join('\n')}\n${path}\n${paint}`);
  }

  /** Découpe les tracés suivants à un rectangle arrondi, jusqu'à `restore()`. */
  clipRounded(x: number, top: number, w: number, h: number, radius: number): void {
    this.ops.push(`q\n${this.roundedPath(x, top, w, h, radius)}\nW n`);
  }

  restore(): void {
    this.ops.push('Q');
  }

  line(
    x1: number,
    top1: number,
    x2: number,
    top2: number,
    style: { color?: Color; width?: number; dash?: readonly number[] } = {},
  ): void {
    const dash = style.dash ? `[${style.dash.join(' ')}] 0 d` : '[] 0 d';
    this.ops.push(
      `${rgb(style.color ?? '#000000')} RG\n${num(style.width ?? 0.75)} w\n${dash}\n${num(x1)} ${num(this.y(top1))} m ${num(x2)} ${num(this.y(top2))} l S\n[] 0 d`,
    );
  }

  /**
   * Secteur d'anneau plein entre deux angles (degrés, 0 = haut, sens horaire). Tracé en petits segments : fidèle à l'écran
   * sans dépendre d'un lecteur particulier.
   */
  ringSegment(
    cx: number,
    cy: number,
    outer: number,
    inner: number,
    fromDeg: number,
    toDeg: number,
    color: Color,
  ): void {
    if (toDeg - fromDeg <= 0) {
      return;
    }
    const steps = Math.max(2, Math.ceil((toDeg - fromDeg) / 2));
    const point = (radius: number, deg: number): string => {
      const a = ((deg - 90) * Math.PI) / 180;
      return `${num(cx + radius * Math.cos(a))} ${num(this.y(cy + radius * Math.sin(a)))}`;
    };
    const path: string[] = [];
    for (let i = 0; i <= steps; i++) {
      path.push(
        `${point(outer, fromDeg + ((toDeg - fromDeg) * i) / steps)} ${i === 0 ? 'm' : 'l'}`,
      );
    }
    for (let i = steps; i >= 0; i--) {
      path.push(`${point(inner, fromDeg + ((toDeg - fromDeg) * i) / steps)} l`);
    }
    this.ops.push(`${rgb(color)} rg\n${path.join('\n')}\nh f`);
  }

  /** Texte dont `top` est la ligne de base ; `align` positionne le texte par rapport à `x`. */
  text(x: number, top: number, text: string, style: TextStyle = {}): void {
    const size = style.size ?? 10;
    const width = this.measure(text, size, style.bold);
    const at = style.align === 'right' ? x - width : style.align === 'center' ? x - width / 2 : x;
    const shown = this.fonts
      ? `<${(style.bold ? this.fonts.bold : this.fonts.regular).encode(text)}>`
      : literal(winAnsi(text));
    this.ops.push(
      `BT\n${rgb(style.color ?? '#0e1a14')} rg\n/${style.bold ? 'F2' : 'F1'} ${num(size)} Tf\n${num(at)} ${num(this.y(top))} Td\n${shown} Tj\nET`,
    );
  }

  content(): string {
    return this.ops.join('\n');
  }
}

// ------------------------------------------------------------------ document

export class PdfDocument {
  private readonly pages: PdfPage[] = [];

  constructor(
    private readonly title = '',
    private readonly fonts?: PdfFonts,
  ) {}

  addPage(width = 595.28, height = 841.89): PdfPage {
    const page = new PdfPage(width, height, this.fonts);
    this.pages.push(page);
    return page;
  }

  build(): Uint8Array {
    const chunks: Uint8Array[] = [];
    const offsets: number[] = [];
    let length = 0;
    const push = (bytes: Uint8Array): void => {
      chunks.push(bytes);
      length += bytes.length;
    };
    const ascii = (text: string): Uint8Array => ENCODER.encode(text);
    const object = (id: number, body: string): void => {
      offsets[id] = length;
      push(ascii(`${id} 0 obj\n${body}\nendobj\n`));
    };

    push(ascii('%PDF-1.4\n'));
    push(Uint8Array.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const pageIds = this.pages.map((_, i) => 6 + i * 2);
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    object(
      2,
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${this.pages.length} >>`,
    );
    const embedded = this.fonts ? ([this.fonts.regular, this.fonts.bold] as const) : undefined;
    // Objets des polices incorporées : après les pages, quatre par police (CID, descripteur, fichier, copie du texte).
    const fontBase = 6 + this.pages.length * 2;
    if (embedded) {
      embedded.forEach((font, i) => {
        const base = fontBase + i * 4;
        object(
          3 + i,
          `<< /Type /Font /Subtype /Type0 /BaseFont /${font.name} /Encoding /Identity-H /DescendantFonts [${base} 0 R] /ToUnicode ${base + 3} 0 R >>`,
        );
      });
    } else {
      object(
        3,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      );
      object(
        4,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      );
    }
    object(5, `<< /Title ${literal(winAnsi(this.title))} /Producer (SysDE) >>`);
    this.pages.forEach((page, i) => {
      const id = pageIds[i] ?? 0;
      object(
        id,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(page.width)} ${num(page.height)}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id + 1} 0 R >>`,
      );
      const body = page.content();
      object(id + 1, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    });

    embedded?.forEach((font, i) => {
      const base = fontBase + i * 4;
      const widths = font.widths.join(' ');
      object(
        base,
        `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${font.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${base + 1} 0 R /DW 600 /W [0 [${widths}]] /CIDToGIDMap /Identity >>`,
      );
      object(
        base + 1,
        `<< /Type /FontDescriptor /FontName /${font.name} /Flags 32 /FontBBox [${font.bbox.map(Math.round).join(' ')}] /ItalicAngle 0 /Ascent ${font.ascent} /Descent ${font.descent} /CapHeight 700 /StemV 80 /FontFile2 ${base + 2} 0 R >>`,
      );
      offsets[base + 2] = length;
      push(
        ascii(
          `${base + 2} 0 obj\n<< /Length ${font.data.length} /Length1 ${font.data.length} >>\nstream\n`,
        ),
      );
      push(font.data);
      push(ascii('\nendstream\nendobj\n'));
      object(base + 3, toUnicode(font));
    });

    const count = 6 + this.pages.length * 2 + (embedded ? 8 : 0);
    const xref = length;
    let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
    for (let id = 1; id < count; id++) {
      table += `${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`;
    }
    table += `trailer\n<< /Size ${count} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    push(ascii(table));

    const out = new Uint8Array(length);
    let at = 0;
    for (const chunk of chunks) {
      out.set(chunk, at);
      at += chunk.length;
    }
    return out;
  }
}

/** Table de copie du texte : glyphe utilisé → caractère Unicode. */
function toUnicode(font: TtfFont): string {
  const hex = (n: number): string => n.toString(16).padStart(4, '0');
  const lines = [...font.used].map(([gid, code]) => {
    const point = code - 0x10000;
    const text =
      code > 0xffff ? hex(0xd800 + (point >> 10)) + hex(0xdc00 + (point & 0x3ff)) : hex(code);
    return `<${hex(gid)}> <${text}>`;
  });
  const chunks: string[] = [];
  for (let i = 0; i < lines.length; i += 100) {
    const part = lines.slice(i, i + 100);
    chunks.push(`${part.length} beginbfchar\n${part.join('\n')}\nendbfchar`);
  }
  const body = [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange',
    ...chunks,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');
  return `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
}

export const PDF_MIME = 'application/pdf';
