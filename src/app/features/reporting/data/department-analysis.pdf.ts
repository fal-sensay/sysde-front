import { PdfDocument, type PdfFonts, type PdfPage } from '@shared/util/pdf';

import type { AnalysisView, RateTone } from './department-analysis';

export interface AnalysisPdfMeta {
  /** « Secteur 01 · DABOU ». */
  readonly sector: string;
  /** « Tous les lots » ou « Lot 2 » ; vide pour tout le département. */
  readonly lotLabel: string;
  /** « Décembre 2026 ». */
  readonly period: string;
  /** Acronyme de l'opérateur du chef de département. */
  readonly operator: string;
  /** Date d'édition lisible : « 06/12/2026 ». */
  readonly generatedOn: string;
  /** « ▲ 3 points … » sans le triangle : le texte et le sens. */
  readonly delta: { readonly points: number; readonly text: string } | null;
}

import {
  AMBER,
  BOTTOM,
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
  card,
  pageFooter,
  pageHeader,
  pct,
  stackedBar,
} from './reporting.pdf';

const TONE_COLOR: Readonly<Record<RateTone, string>> = {
  green: GREEN,
  amber: AMBER,
  red: RED,
  neutral: MUTED,
};

const PAD = 16;

function kpis(page: PdfPage, y: number, view: AnalysisView): number {
  const { total, split } = view;
  const items = [
    { label: 'Prévues', value: total.planned, hint: 'activités au planning', color: INK },
    { label: 'Réalisées', value: total.done, hint: `${split.done} % des prévues`, color: GREEN },
    { label: 'En retard', value: total.late, hint: `${split.late} % des prévues`, color: RED },
    {
      label: 'Restantes',
      value: total.remaining,
      hint: `${split.remaining} % des prévues`,
      color: INK,
    },
  ];
  const h = 74;
  const w = (CONTENT_W - 3 * GAP) / 4;
  items.forEach((item, i) => {
    const x = MARGIN + i * (w + GAP);
    page.rect(x, y, w, h, { fill: '#ffffff', stroke: LINE, lineWidth: 0.8, radius: 8 });
    page.text(x + PAD, y + 22, item.label, { size: 9, color: MUTED });
    page.text(x + PAD, y + 50, String(item.value), { size: 24, bold: true, color: item.color });
    page.text(x + PAD, y + 65, page.fit(item.hint, w - 2 * PAD, 7.5), { size: 7.5, color: MUTED });
  });
  return y + h;
}

function ringCard(
  page: PdfPage,
  x: number,
  y: number,
  w: number,
  h: number,
  view: AnalysisView,
  scope: string,
  delta: AnalysisPdfMeta['delta'],
): void {
  card(page, x, y, w, h, 'Taux de réalisation', scope);
  const cx = x + w / 2;
  const cy = y + 120;
  const outer = 56;
  const inner = 41;
  const { total } = view;
  page.ringSegment(cx, cy, outer, inner, 0, 360, LINE);
  if (total.planned > 0) {
    const gapDeg = total.done > 0 && (total.late > 0 || total.remaining > 0) ? 2 : 0;
    let angle = 0;
    for (const [count, color] of [
      [total.done, GREEN],
      [total.late, RED],
      [total.remaining, MINT],
    ] as const) {
      if (count > 0) {
        const sweep = (count / total.planned) * 360;
        page.ringSegment(cx, cy, outer, inner, angle, angle + Math.max(0, sweep - gapDeg), color);
        angle += sweep;
      }
    }
  }
  page.text(cx, cy + 5, pct(view.rate), { size: 18, bold: true, align: 'center' });
  page.text(cx, cy + 18, 'réalisé', { size: 7.5, color: MUTED, align: 'center' });

  const rows = [
    ['Réalisées', total.done, view.split.done, GREEN],
    ['En retard', total.late, view.split.late, RED],
    ['Restantes', total.remaining, view.split.remaining, MINT],
  ] as const;
  rows.forEach(([label, count, percent, color], i) => {
    const ly = y + 204 + i * 20;
    page.rect(x + PAD, ly - 7, 8, 8, { fill: color, radius: 2 });
    page.text(x + PAD + 14, ly, label, { size: 8.5 });
    page.text(x + w - PAD, ly, `${count} · ${percent} %`, {
      size: 8.5,
      bold: true,
      align: 'right',
    });
  });
  if (delta) {
    const down = delta.points < 0;
    const n = Math.abs(delta.points);
    const line =
      n === 0
        ? `Stable ${delta.text}`
        : `${down ? '-' : '+'}${n} point${n > 1 ? 's' : ''} ${delta.text}`;
    // Deux lignes au plus, coupées à l'espace.
    page.wrap(line, w - 2 * PAD, 7.5, 2, true).forEach((text, i) => {
      page.text(x + PAD, y + h - 24 + i * 11, text, {
        size: 7.5,
        bold: true,
        color: down ? RED : GREEN,
      });
    });
  }
}

const FAMILY_ROW = 64;

function familiesCard(
  page: PdfPage,
  x: number,
  y: number,
  w: number,
  h: number,
  view: AnalysisView,
  scope: string,
): void {
  card(
    page,
    x,
    y,
    w,
    h,
    'Répartition par catégorie',
    `Réalisées, en retard et restantes · ${scope}`,
  );
  const inner = w - 2 * PAD;
  view.families.forEach((f, i) => {
    const top = y + 62 + i * FAMILY_ROW;
    page.text(x + PAD, top + 8, f.label, { size: 10, bold: true });
    page.text(x + w - PAD, top + 8, `${f.planned} prévue${f.planned > 1 ? 's' : ''}`, {
      size: 8,
      color: MUTED,
      align: 'right',
    });
    stackedBar(page, x + PAD, top + 18, inner, 10, f.done, f.late, f.remaining);
    const cols = [
      `${f.done} réalisées · ${f.split.done} %`,
      `${f.late} en retard · ${f.split.late} %`,
      `${f.remaining} restantes · ${f.split.remaining} %`,
    ];
    cols.forEach((text, c) => {
      page.text(x + PAD + (c * inner) / 3, top + 44, page.fit(text, inner / 3 - 6, 7.5), {
        size: 7.5,
        color: MUTED,
      });
    });
    if (i < view.families.length - 1) {
      page.line(x + PAD, top + 54, x + w - PAD, top + 54, { color: LINE });
    }
  });
  const ky = y + h - 16;
  [
    ['Réalisées', GREEN],
    ['En retard', RED],
    ['Restantes', MINT],
  ].forEach(([label, color], i) => {
    page.rect(x + PAD + i * 80, ky - 7, 8, 8, { fill: color, radius: 2 });
    page.text(x + PAD + 13 + i * 80, ky, label ?? '', { size: 8, color: MUTED });
  });
}

function lotsCard(
  page: PdfPage,
  x: number,
  y: number,
  w: number,
  h: number,
  view: AnalysisView,
  scope: string,
  rowH: number,
): void {
  card(page, x, y, w, h, view.unitKind === 'lot' ? 'Taux par lot' : 'Taux par secteur', scope);
  // Beaucoup d'unités : le texte et la barre se resserrent un peu.
  const compact = rowH < 30;
  const textSize = compact ? 8 : 9;
  const barH = compact ? 6 : 8;
  const inner = w - 2 * PAD;
  const rows = [
    ...view.units.map((u) => ({
      label: u.label,
      rate: u.rate,
      tone: u.tone,
      on: view.lot !== null && u.key === String(view.lot),
    })),
    {
      label: view.unitKind === 'lot' ? 'Secteur' : 'Département',
      rate: view.sectorRate,
      tone: 'green' as RateTone,
      on: false,
    },
  ];
  rows.forEach((row, i) => {
    const last = i === rows.length - 1;
    const top = y + 62 + i * rowH + (last ? 8 : 0);
    if (last) {
      page.line(x + PAD, top - rowH / 2 + 2, x + w - PAD, top - rowH / 2 + 2, { color: LINE });
    }
    if (row.on) {
      page.rect(x + 8, top - 13, w - 16, rowH - 2, {
        fill: '#f1faf4',
        stroke: MINT,
        lineWidth: 0.8,
        radius: 6,
      });
    }
    const color = row.tone === 'neutral' ? MUTED : TONE_COLOR[row.tone];
    // Le nom et le taux sur une ligne, la barre dessous sur toute la largeur : même gabarit pour les lots et les secteurs.
    page.text(x + PAD, top, page.fit(row.label, inner - 38, textSize, true), {
      size: textSize,
      bold: true,
    });
    page.text(x + w - PAD, top, pct(row.rate), {
      size: textSize,
      bold: true,
      align: 'right',
      color,
    });
    page.rect(x + PAD, top + 5, inner, barH, { fill: LINE, radius: barH / 2 });
    if (row.rate !== null && row.rate > 0) {
      page.rect(x + PAD, top + 5, Math.max(barH, inner * row.rate), barH, {
        fill: TONE_COLOR[row.tone],
        radius: barH / 2,
      });
    }
  });
  ['À jour : 90 % et plus', 'Léger retard : 75 % et plus', 'En retard : en dessous'].forEach(
    (t, i) => {
      page.text(x + PAD, y + h - 32 + i * 10, page.fit(t, inner, 6.5), { size: 6.5, color: MUTED });
    },
  );
}

const POST_ROW = 58;

function postsCard(
  page: PdfPage,
  x: number,
  y: number,
  w: number,
  h: number,
  view: AnalysisView,
  scope: string,
): void {
  card(page, x, y, w, h, 'Répartition par poste', `Part de ses activités prévues · ${scope}`);
  const inner = w - 2 * PAD;
  // Même gabarit que les catégories : nom et total, barre sur toute la largeur, puis les trois parts.
  view.posts.forEach((p, i) => {
    const top = y + 62 + i * POST_ROW;
    page.text(x + PAD, top + 8, page.fit(p.label, inner - 70, 9.5, true), {
      size: 9.5,
      bold: true,
    });
    page.text(x + w - PAD, top + 8, `${p.planned} prévue${p.planned > 1 ? 's' : ''}`, {
      size: 8,
      color: MUTED,
      align: 'right',
    });
    stackedBar(page, x + PAD, top + 17, inner, 9, p.done, p.late, p.remaining);
    const cols = [
      [`${p.done} réalisées · ${p.split.done} %`, MUTED],
      [`${p.late} en retard · ${p.split.late} %`, MUTED],
      [`${p.remaining} restantes · ${p.split.remaining} %`, MUTED],
    ] as const;
    cols.forEach(([text, color], c) => {
      page.text(x + PAD + (c * inner) / 3, top + 40, page.fit(text, inner / 3 - 6, 7.5), {
        size: 7.5,
        color,
      });
    });
    if (i < view.posts.length - 1) {
      page.line(x + PAD, top + 49, x + w - PAD, top + 49, { color: LINE });
    }
  });
  page.text(
    x + PAD,
    y + h - 16,
    page.fit('Chaque ligne fait 100 % des activités prévues de ce poste.', inner, 7),
    { size: 7, color: MUTED },
  );
}

/**
 * PDF du reporting d'un secteur : les mêmes cartes et graphiques que l'écran, tracés en vectoriel (anneau, barres, taux par lot).
 * Une page A4 ; une seconde si les lots ou les postes sont nombreux.
 */
export function buildAnalysisPdf(
  view: AnalysisView,
  meta: AnalysisPdfMeta,
  fonts?: PdfFonts,
): Uint8Array {
  const doc = new PdfDocument(`Reporting du département — ${meta.sector} — ${meta.period}`, fonts);
  const pages: PdfPage[] = [];
  const newPage = (): PdfPage => {
    const page = doc.addPage(PAGE_W, PAGE_H);
    pages.push(page);
    pageHeader(
      page,
      'Reporting du département',
      meta.lotLabel ? `${meta.sector} — ${meta.lotLabel}` : meta.sector,
      `${meta.period} · ${meta.operator}`,
    );
    return page;
  };
  let page = newPage();
  const scope = meta.lotLabel ? `${meta.sector} · ${meta.lotLabel.toLowerCase()}` : meta.sector;

  if (view.total.planned === 0) {
    page.text(MARGIN, 140, 'Aucune activité prévue pour cette sélection et cette période.', {
      size: 12,
      bold: true,
    });
    page.text(MARGIN, 160, scope, { size: 10, color: MUTED });
  } else {
    let y = kpis(page, 112, view) + GAP + 6;

    const leftW = 176;
    const rightW = CONTENT_W - leftW - GAP;
    const upperH = Math.max(292, 62 + view.families.length * FAMILY_ROW + 36);
    ringCard(page, MARGIN, y, leftW, upperH, view, scope, meta.delta);
    familiesCard(page, MARGIN + leftW + GAP, y, rightW, upperH, view, scope);
    y += upperH + GAP;

    // Beaucoup de lots ou de secteurs : les lignes se resserrent pour que la carte tienne sur une page.
    const rowH = Math.min(36, Math.max(24, (BOTTOM - 112 - 130) / (view.units.length + 1)));
    const lowerH = Math.max(
      62 + (view.units.length + 1) * rowH + 8 + 46,
      62 + view.posts.length * POST_ROW + 30,
      170,
    );
    if (y + lowerH > BOTTOM) {
      page = newPage();
      y = 112;
    }
    const lotsW = 180;
    lotsCard(page, MARGIN, y, lotsW, lowerH, view, scope, rowH);
    postsCard(page, MARGIN + lotsW + GAP, y, CONTENT_W - lotsW - GAP, lowerH, view, scope);
  }

  pages.forEach((p, i) => pageFooter(p, meta.generatedOn, i + 1, pages.length));
  return doc.build();
}
