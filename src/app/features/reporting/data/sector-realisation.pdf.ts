import { PdfDocument, type PdfFonts, type PdfPage } from '@shared/util/pdf';

import type { CategoryCounts, CollaboratorRow, Counts } from './sector-realisation';
import { STATUS_LABEL } from './sector-realisation';
import {
  BOTTOM,
  BRAND,
  CONTENT_W,
  GAP,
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

export interface SectorPdfMeta {
  /** « Secteur 01 · DABOU ». */
  /** Titre du document ; « Reporting du secteur » par défaut (« Reporting du lot » pour le contrôleur de saignée). */
  readonly title?: string;
  readonly sector: string;
  /** Acronyme de l'opérateur. */
  readonly operator: string;
  /** Sélection affichée : « Tous les postes », « Moniteur », « Moniteur · Yao Konan ». */
  readonly scope: string;
  readonly year: number;
  /** Date d'édition lisible : « 15/12/2026 ». */
  readonly generatedOn: string;
  /** Date du jour lisible, pour « Tâches du jour ». */
  readonly todayLabel: string;
}

export interface SectorPdfData {
  readonly totals: Counts;
  readonly categories: readonly (CategoryCounts & { readonly label: string })[];
  readonly rows: readonly CollaboratorRow[];
}

const TOP = 112;

/** Colonnes du tableau : titre, largeur, alignement. */
const COLUMNS = [
  { title: 'Collaborateur', w: 138, align: 'left' },
  { title: 'Poste', w: 104, align: 'left' },
  { title: 'Prévues', w: 46, align: 'center' },
  { title: 'Réalisées', w: 58, align: 'center' },
  { title: 'En retard', w: 56, align: 'center' },
  { title: 'Taux', w: 40, align: 'center' },
  { title: 'Statut', w: 81, align: 'left' },
] as const;

const PAD = 10;
const GREEN_TINT = '#e3f5ec';
const RED_TINT = '#fde8e8';

function kpis(page: PdfPage, y: number, t: Counts, meta: SectorPdfMeta): number {
  const items = [
    { label: 'Activités au total', value: t.planned, hint: `Prévues sur ${meta.year}`, color: INK },
    { label: 'Tâches du jour', value: t.today, hint: meta.todayLabel, color: INK },
    { label: 'Tâches en retard', value: t.late, hint: 'À rattraper', color: RED },
    {
      label: 'Tâches terminées',
      value: t.done,
      hint: `${pct(t.planned ? t.done / t.planned : null)} du planning`,
      color: GREEN,
    },
  ];
  const w = (CONTENT_W - GAP * 3) / 4;
  const h = 80;
  items.forEach((item, i) => {
    const x = MARGIN + i * (w + GAP);
    page.rect(x, y, w, h, { fill: '#ffffff', stroke: LINE, lineWidth: 0.8, radius: 8 });
    page.text(x + 12, y + 21, page.fit(item.label, w - 24, 8.5), { size: 8.5, color: MUTED });
    page.text(x + 12, y + 52, String(item.value), { size: 26, bold: true, color: item.color });
    page.text(x + 12, y + 69, page.fit(item.hint, w - 24, 8), { size: 8, color: MUTED });
  });
  return y + h;
}

function categories(page: PdfPage, y: number, data: SectorPdfData): number {
  const w = (CONTENT_W - GAP * 2) / 3;
  const h = 134;
  data.categories.forEach((c, i) => {
    const x = MARGIN + i * (w + GAP);
    page.rect(x, y, w, h, { fill: '#ffffff', stroke: LINE, lineWidth: 0.8, radius: 8 });
    page.text(x + 14, y + 25, c.label, { size: 13, bold: true });
    page.text(x + 14, y + 42, c.planned ? `${c.planned} prévues` : 'Aucune au planning', {
      size: 9,
      color: MUTED,
    });
    stackedBar(page, x + 14, y + 53, w - 28, 8, c.done, c.late, c.remaining);
    const lines = [
      ['Réalisées', c.done, GREEN],
      ['En retard', c.late, RED],
      ['Restantes', c.remaining, MUTED],
    ] as const;
    lines.forEach(([label, n, color], k) => {
      const top = y + 82 + k * 17;
      page.rect(x + 14, top - 7, 6, 6, { fill: k === 0 ? GREEN : k === 1 ? RED : MINT, radius: 3 });
      page.text(x + 26, top, label, { size: 9, color: INK });
      page.text(x + w - 14, top, c.planned ? `${n} · ${pct(n / c.planned)}` : '—', {
        size: 9,
        bold: true,
        color,
        align: 'right',
      });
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

/** Hauteur d'une ligne : le nom (sur deux lignes au plus), le matricule dessous. */
function rowHeight(page: PdfPage, r: CollaboratorRow): number {
  const lines = page.wrap(r.name, COLUMNS[0].w - PAD - 4, 9, 2, true).length;
  return 12 + lines * 12 + (r.matricule ? 11 : 0);
}

function tableRow(page: PdfPage, y: number, h: number, r: CollaboratorRow): void {
  const mid = y + h / 2 + 3;
  const late = r.status === 'EN_RETARD';
  let x = MARGIN + PAD;

  const nameLines = page.wrap(r.name, COLUMNS[0].w - PAD - 4, 9, 2, true);
  const textH = nameLines.length * 12 + (r.matricule ? 11 : 0);
  const first = y + (h - textH) / 2 + 9;
  nameLines.forEach((line, i) => page.text(x, first + i * 12, line, { size: 9, bold: true }));
  if (r.matricule) {
    page.text(x, first + nameLines.length * 12 - 1, r.matricule, { size: 7.5, color: MUTED });
  }
  x += COLUMNS[0].w;

  const posteLines = page.wrap(r.poste, COLUMNS[1].w - PAD - 4, 9, 2);
  const posteFirst = y + (h - posteLines.length * 12) / 2 + 9;
  posteLines.forEach((line, i) => page.text(x, posteFirst + i * 12, line, { size: 9 }));
  x += COLUMNS[1].w;

  const numbers = [
    [String(r.planned), INK, false],
    [String(r.done), INK, false],
    [String(r.late), late ? RED : INK, late],
    [pct(r.rate), INK, false],
  ] as const;
  numbers.forEach(([text, color, bold], i) => {
    const col = COLUMNS[i + 2];
    page.text(x + col.w / 2 - PAD / 2, mid, text, {
      size: 9,
      bold,
      color,
      align: 'center',
    });
    x += col.w;
  });

  const label = STATUS_LABEL[r.status];
  const pillW = page.measure(label, 8, true) + 16;
  page.rect(x, y + h / 2 - 9, pillW, 18, { fill: late ? RED_TINT : GREEN_TINT, radius: 9 });
  page.text(x + 8, mid - 0.5, label, { size: 8, bold: true, color: late ? RED : GREEN });

  page.line(MARGIN, y + h, MARGIN + CONTENT_W, y + h, { color: LINE });
}

/** PDF du reporting du chef secteur : les quatre chiffres, les trois catégories et le tableau par collaborateur. */
export function buildSectorPdf(
  data: SectorPdfData,
  meta: SectorPdfMeta,
  fonts?: PdfFonts,
): Uint8Array {
  const title = meta.title ?? 'Reporting du secteur';
  const doc = new PdfDocument(`${title} — ${meta.sector} — ${meta.year}`, fonts);
  const pages: PdfPage[] = [];
  const newPage = (first: boolean): PdfPage => {
    const page = doc.addPage(PAGE_W, PAGE_H);
    pages.push(page);
    if (first) {
      pageHeader(
        page,
        title,
        `${meta.sector} — ${meta.scope}`,
        `Planning ${meta.year} · ${meta.operator}`,
      );
    } else {
      page.rect(0, 0, PAGE_W, 44, { fill: BRAND });
      page.text(MARGIN, 28, `${title} — ${meta.sector} (suite)`, {
        size: 11,
        bold: true,
        color: '#ffffff',
      });
    }
    return page;
  };

  let page = newPage(true);
  let y = kpis(page, TOP, data.totals, meta) + GAP;
  y = categories(page, y, data) + GAP + 14;

  page.text(MARGIN, y + 6, 'Réalisation par collaborateur', { size: 13, bold: true });
  const count = data.rows.length;
  page.text(
    MARGIN,
    y + 22,
    `${count} collaborateur${count > 1 ? 's' : ''} · les plus en retard en premier`,
    { size: 9, color: MUTED },
  );
  y += 34;

  if (count === 0) {
    page.text(MARGIN, y + 22, 'Aucun collaborateur ne correspond à cette sélection.', {
      size: 10,
      color: MUTED,
    });
  } else {
    y = tableHeader(page, y);
    for (const row of data.rows) {
      const h = rowHeight(page, row);
      if (y + h > BOTTOM) {
        page = newPage(false);
        y = tableHeader(page, 62);
      }
      tableRow(page, y, h, row);
      y += h;
    }
  }

  pages.forEach((p, i) => pageFooter(p, meta.generatedOn, i + 1, pages.length));
  return doc.build();
}
