import { PdfDocument, type PdfFonts, type PdfPage } from '@shared/util/pdf';

import { STAGE_LABEL, type Plantation } from './plantations.models';

export interface PlantationsPdfMeta {
  /** « Tous les opérateurs » ou l'acronyme choisi. */
  readonly operator: string;
  /** Secteur choisi, ou « Tous les secteurs ». */
  readonly sector: string;
  /** Date d'édition lisible : « 15/12/2026 ». */
  readonly generatedOn: string;
}

const PAGE_W = 841.89;
const PAGE_H = 595.28;
const MARGIN = 36;
const CONTENT_W = PAGE_W - 2 * MARGIN;
const BOTTOM = PAGE_H - 44;
const ROW_H = 22;
const PAD = 8;
const INK = '#0e1a14';
const MUTED = '#5b6b62';
const LINE = '#e6ece8';
const GREEN = '#0f6b47';
const BRAND = '#0f3d28';

interface Column {
  readonly title: string;
  readonly w: number;
  readonly align: 'left' | 'right' | 'center';
  readonly value: (p: Plantation) => string;
}

const number = (n: number): string => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

const COLUMNS: readonly Column[] = [
  { title: 'Code', w: 70, align: 'left', value: (p) => p.code },
  { title: 'Nom', w: 120, align: 'left', value: (p) => p.name },
  { title: 'Planteur', w: 130, align: 'left', value: (p) => p.planter.name },
  { title: 'Village', w: 100, align: 'left', value: (p) => p.village },
  { title: 'Lot', w: 30, align: 'center', value: (p) => String(p.lot) },
  { title: 'Section', w: 90, align: 'left', value: (p) => p.sectionName ?? 'Non affectée' },
  { title: 'Ha', w: 50, align: 'right', value: (p) => number(p.hectares) },
  {
    title: 'Planté',
    w: 44,
    align: 'center',
    value: (p) => (p.plantedYear ? String(p.plantedYear) : ''),
  },
  { title: 'Clone', w: 50, align: 'left', value: (p) => p.clone },
  { title: 'État', w: 0, align: 'left', value: (p) => STAGE_LABEL[p.stage] },
];

const FIXED = COLUMNS.reduce((n, c) => n + c.w, 0);
const widthOf = (c: Column): number => (c.w > 0 ? c.w : CONTENT_W - FIXED);

function header(page: PdfPage, y: number): number {
  page.rect(MARGIN, y, CONTENT_W, 26, { fill: GREEN, radius: 6 });
  let x = MARGIN;
  for (const c of COLUMNS) {
    const w = widthOf(c);
    const at = c.align === 'right' ? x + w - PAD : c.align === 'center' ? x + w / 2 : x + PAD;
    page.text(at, y + 17, c.title.toUpperCase(), {
      size: 7.5,
      bold: true,
      color: '#ffffff',
      align: c.align,
    });
    x += w;
  }
  return y + 26;
}

function row(page: PdfPage, y: number, p: Plantation): void {
  let x = MARGIN;
  for (const c of COLUMNS) {
    const w = widthOf(c);
    const text = page.fit(c.value(p), w - PAD * 2, 8.5);
    const at = c.align === 'right' ? x + w - PAD : c.align === 'center' ? x + w / 2 : x + PAD;
    page.text(at, y + 14.5, text, { size: 8.5, color: INK, align: c.align });
    x += w;
  }
  page.line(MARGIN, y + ROW_H, MARGIN + CONTENT_W, y + ROW_H, { color: LINE });
}

/** PDF des plantations affichées (paysage) : un tableau paginé, avec le total d'hectares. */
export function buildPlantationsPdf(
  rows: readonly Plantation[],
  meta: PlantationsPdfMeta,
  fonts?: PdfFonts,
): Uint8Array {
  const doc = new PdfDocument(`Plantations — ${meta.operator}`, fonts);
  const pages: PdfPage[] = [];
  const newPage = (first: boolean): PdfPage => {
    const page = doc.addPage(PAGE_W, PAGE_H);
    pages.push(page);
    if (first) {
      page.rect(0, 0, PAGE_W, 80, { fill: BRAND });
      page.text(MARGIN, 36, 'Plantations', { size: 20, bold: true, color: '#ffffff' });
      page.text(MARGIN, 56, `${meta.operator} — ${meta.sector}`, { size: 11, color: '#dff3e6' });
      const hectares = rows.reduce((n, p) => n + p.hectares, 0);
      page.text(
        MARGIN,
        70,
        `${rows.length} plantation${rows.length > 1 ? 's' : ''} · ${number(hectares)} ha`,
        { size: 9, color: '#9ddfbf' },
      );
      page.text(PAGE_W - MARGIN, 36, 'SysDE', {
        size: 16,
        bold: true,
        color: '#ffffff',
        align: 'right',
      });
    } else {
      page.rect(0, 0, PAGE_W, 40, { fill: BRAND });
      page.text(MARGIN, 26, `Plantations — ${meta.operator} (suite)`, {
        size: 11,
        bold: true,
        color: '#ffffff',
      });
    }
    return page;
  };

  let page = newPage(true);
  let y = 80 + 16;
  if (rows.length === 0) {
    page.text(MARGIN, y + 14, 'Aucune plantation ne correspond à cette sélection.', {
      size: 10,
      color: MUTED,
    });
  } else {
    y = header(page, y);
    for (const p of rows) {
      if (y + ROW_H > BOTTOM) {
        page = newPage(false);
        y = header(page, 56);
      }
      row(page, y, p);
      y += ROW_H;
    }
  }

  pages.forEach((p, i) => {
    p.line(MARGIN, PAGE_H - 34, PAGE_W - MARGIN, PAGE_H - 34, { color: LINE });
    p.text(MARGIN, PAGE_H - 20, `Document généré par SysDE le ${meta.generatedOn}`, {
      size: 7.5,
      color: MUTED,
    });
    p.text(PAGE_W - MARGIN, PAGE_H - 20, `Page ${i + 1} / ${pages.length}`, {
      size: 7.5,
      color: MUTED,
      align: 'right',
    });
  });
  return doc.build();
}
