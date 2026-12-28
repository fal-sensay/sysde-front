import { PdfDocument, type PdfFonts, type PdfPage } from '@shared/util/pdf';

import type { RateTone } from './department-analysis';
import { OPERATOR_STATUS_LABEL, type OperatorLine } from './national-analysis';
import {
  BOTTOM,
  BRAND,
  CONTENT_W,
  GAP,
  AMBER,
  GREEN,
  INK,
  LINE,
  MARGIN,
  MINT,
  MUTED,
  PAGE_H,
  PAGE_W,
  RED,
  pageFooter,
  pageHeader,
  pct,
  stackedBar,
} from './reporting.pdf';

export interface NationalPdfStat {
  readonly label: string;
  readonly value: string;
  readonly hint: string;
  readonly accent: '' | 'red' | 'green';
}

export interface NationalPdfCard {
  readonly label: string;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly remaining: number;
}

export interface NationalPdfPlans {
  readonly validated: number;
  readonly submitted: number;
  readonly draft: number;
}

export interface NationalPdfData {
  readonly stats: readonly NationalPdfStat[];
  readonly cards: readonly NationalPdfCard[];
  readonly plans: NationalPdfPlans;
  readonly rows: readonly OperatorLine[];
}

export interface NationalPdfMeta {
  /** « Année 2026 », « Mars 2026 ». */
  readonly period: string;
  /** Sélection : « Tous les opérateurs · Tous les postes ». */
  readonly scope: string;
  /** Date d'édition lisible : « 28/12/2026 ». */
  readonly generatedOn: string;
}

const TOP = 112;
const PAD = 10;
const COLUMNS = [
  { title: 'Opérateur', w: 128, align: 'left' },
  { title: 'Secteurs', w: 46, align: 'center' },
  { title: 'Collab.', w: 46, align: 'center' },
  { title: 'Prévues', w: 48, align: 'center' },
  { title: 'Réalisées', w: 56, align: 'center' },
  { title: 'En retard', w: 54, align: 'center' },
  { title: 'Taux', w: 44, align: 'center' },
  { title: 'Statut', w: 101, align: 'left' },
] as const;

const TINT: Readonly<Record<RateTone, { fill: string; ink: string }>> = {
  green: { fill: '#e3f5ec', ink: GREEN },
  amber: { fill: '#fdf3d8', ink: AMBER },
  red: { fill: '#fde8e8', ink: RED },
  neutral: { fill: '#eef1ef', ink: MUTED },
};

function stats(page: PdfPage, y: number, items: readonly NationalPdfStat[]): number {
  const w = (CONTENT_W - GAP * 3) / 4;
  const h = 80;
  items.forEach((item, i) => {
    const x = MARGIN + i * (w + GAP);
    const color = item.accent === 'red' ? RED : item.accent === 'green' ? GREEN : INK;
    page.rect(x, y, w, h, { fill: '#ffffff', stroke: LINE, lineWidth: 0.8, radius: 8 });
    page.text(x + 12, y + 21, page.fit(item.label, w - 24, 8.5), { size: 8.5, color: MUTED });
    page.text(x + 12, y + 52, item.value, { size: 26, bold: true, color });
    page.text(x + 12, y + 69, page.fit(item.hint, w - 24, 8), { size: 8, color: MUTED });
  });
  return y + h;
}

type CardLine = readonly [label: string, value: string, color: string, dot: string];

function cards(page: PdfPage, y: number, data: NationalPdfData): number {
  const w = (CONTENT_W - GAP * 3) / 4;
  const h = 134;
  const boxes = [
    ...data.cards.map((c) => ({
      title: c.label,
      sub: c.planned ? `${c.planned} prévue${c.planned > 1 ? 's' : ''}` : 'Aucune sur la période',
      bar: [c.done, c.late, c.remaining] as const,
      lines: [
        ['Réalisées', c.planned ? `${c.done} · ${pct(c.done / c.planned)}` : '—', GREEN, GREEN],
        ['En retard', c.planned ? `${c.late} · ${pct(c.late / c.planned)}` : '—', RED, RED],
        [
          'Restantes',
          c.planned ? `${c.remaining} · ${pct(c.remaining / c.planned)}` : '—',
          MUTED,
          MINT,
        ],
      ] as readonly CardLine[],
    })),
    {
      title: 'Plannings',
      sub: `${data.plans.validated + data.plans.submitted + data.plans.draft} plannings annuels`,
      bar: [data.plans.validated, data.plans.submitted, data.plans.draft] as const,
      lines: [
        ['Validés', String(data.plans.validated), GREEN, GREEN],
        ['Soumis', String(data.plans.submitted), RED, RED],
        ['Brouillons', String(data.plans.draft), MUTED, MINT],
      ] as readonly CardLine[],
    },
  ];
  boxes.forEach((b, i) => {
    const x = MARGIN + i * (w + GAP);
    page.rect(x, y, w, h, { fill: '#ffffff', stroke: LINE, lineWidth: 0.8, radius: 8 });
    page.text(x + 14, y + 25, page.fit(b.title, w - 28, 10.5, true), { size: 10.5, bold: true });
    page.text(x + 14, y + 42, b.sub, { size: 9, color: MUTED });
    stackedBar(page, x + 14, y + 53, w - 28, 8, b.bar[0], b.bar[1], b.bar[2]);
    b.lines.forEach(([label, value, color, dot], k) => {
      const top = y + 82 + k * 17;
      page.rect(x + 14, top - 7, 6, 6, { fill: dot, radius: 3 });
      page.text(x + 26, top, label, { size: 9, color: INK });
      page.text(x + w - 14, top, value, { size: 9, bold: true, color, align: 'right' });
    });
  });
  return y + h;
}

function tableHeader(page: PdfPage, y: number): number {
  const h = 30;
  page.rect(MARGIN, y, CONTENT_W, h, { fill: GREEN, radius: 6 });
  let x = MARGIN + PAD;
  for (const c of COLUMNS) {
    const at = c.align === 'center' ? x + c.w / 2 - PAD / 2 : x;
    page.text(at, y + 19, c.title.toUpperCase(), {
      size: 7.5,
      bold: true,
      color: '#ffffff',
      align: c.align,
    });
    x += c.w;
  }
  return y + h;
}

const ROW_H = 34;

function tableRow(page: PdfPage, y: number, r: OperatorLine): void {
  const mid = y + ROW_H / 2 + 3;
  let x = MARGIN + PAD;
  page.text(x, y + 15, page.fit(r.acronym, COLUMNS[0].w - PAD - 4, 9, true), {
    size: 9,
    bold: true,
  });
  page.text(x, y + 26, page.fit(r.name, COLUMNS[0].w - PAD - 4, 7.5), {
    size: 7.5,
    color: MUTED,
  });
  x += COLUMNS[0].w;

  const late = r.late > 0;
  const numbers = [
    [String(r.sectors), INK, false],
    [String(r.collaborators), INK, false],
    [String(r.planned), INK, false],
    [String(r.done), INK, false],
    [String(r.late), late ? RED : INK, late],
    [r.planned ? pct(r.rate) : '—', INK, false],
  ] as const;
  numbers.forEach(([text, color, bold], i) => {
    const col = COLUMNS[i + 1];
    page.text(x + col.w / 2 - PAD / 2, mid, text, { size: 9, bold, color, align: 'center' });
    x += col.w;
  });

  const label = OPERATOR_STATUS_LABEL[r.tone];
  const pillW = page.measure(label, 8, true) + 16;
  page.rect(x, y + ROW_H / 2 - 9, pillW, 18, { fill: TINT[r.tone].fill, radius: 9 });
  page.text(x + 8, mid - 0.5, label, { size: 8, bold: true, color: TINT[r.tone].ink });

  page.line(MARGIN, y + ROW_H, MARGIN + CONTENT_W, y + ROW_H, { color: LINE });
}

/** PDF du reporting national : les quatre chiffres, les cartes par famille et plannings annuels, le tableau par opérateur. */
export function buildNationalPdf(
  data: NationalPdfData,
  meta: NationalPdfMeta,
  fonts?: PdfFonts,
): Uint8Array {
  const title = 'Reporting national';
  const doc = new PdfDocument(`${title} — ${meta.period}`, fonts);
  const pages: PdfPage[] = [];
  const newPage = (first: boolean): PdfPage => {
    const page = doc.addPage(PAGE_W, PAGE_H);
    pages.push(page);
    if (first) {
      pageHeader(page, title, meta.scope, `Programme · ${meta.period}`);
    } else {
      page.rect(0, 0, PAGE_W, 44, { fill: BRAND });
      page.text(MARGIN, 28, `${title} — ${meta.period} (suite)`, {
        size: 11,
        bold: true,
        color: '#ffffff',
      });
    }
    return page;
  };

  let page = newPage(true);
  let y = stats(page, TOP, data.stats) + GAP;
  y = cards(page, y, data) + GAP + 14;

  page.text(MARGIN, y + 6, 'Réalisation par opérateur', { size: 13, bold: true });
  const count = data.rows.length;
  page.text(
    MARGIN,
    y + 22,
    `${count} opérateur${count > 1 ? 's' : ''} · les plus en retard en premier`,
    { size: 9, color: MUTED },
  );
  y += 34;

  if (count === 0) {
    page.text(MARGIN, y + 22, 'Aucun opérateur ne correspond à cette sélection.', {
      size: 10,
      color: MUTED,
    });
  } else {
    y = tableHeader(page, y);
    for (const row of data.rows) {
      if (y + ROW_H > BOTTOM) {
        page = newPage(false);
        y = tableHeader(page, 62);
      }
      tableRow(page, y, row);
      y += ROW_H;
    }
  }

  pages.forEach((p, i) => pageFooter(p, meta.generatedOn, i + 1, pages.length));
  return doc.build();
}
