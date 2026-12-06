import { PdfDocument, textWidth, type PdfPage } from '@shared/util/pdf';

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
  fit,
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
  const w = (CONTENT_W - 3 * GAP) / 4;
  items.forEach((item, i) => {
    const x = MARGIN + i * (w + GAP);
    page.rect(x, y, w, 66, { fill: '#ffffff', stroke: LINE, lineWidth: 0.8, radius: 8 });
    page.text(x + 12, y + 20, item.label, { size: 9, color: MUTED });
    page.text(x + 12, y + 46, String(item.value), { size: 24, bold: true, color: item.color });
    page.text(x + 12, y + 59, item.hint, { size: 7.5, color: MUTED });
  });
  return y + 66;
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
  const cy = y + 106;
  const outer = 54;
  const inner = 38;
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
  page.text(cx, cy + 6, pct(view.rate), { size: 22, bold: true, align: 'center' });
  page.text(cx, cy + 19, 'réalisé', { size: 8, color: MUTED, align: 'center' });

  const rows = [
    ['Réalisées', total.done, view.split.done, GREEN],
    ['En retard', total.late, view.split.late, RED],
    ['Restantes', total.remaining, view.split.remaining, MINT],
  ] as const;
  rows.forEach(([label, count, percent, color], i) => {
    const ly = y + 176 + i * 15;
    page.rect(x + 18, ly - 7, 8, 8, { fill: color, radius: 2 });
    page.text(x + 32, ly, label, { size: 9 });
    page.text(x + w - 16, ly, `${count} · ${percent} %`, { size: 9, bold: true, align: 'right' });
  });
  if (delta) {
    const down = delta.points < 0;
    const n = Math.abs(delta.points);
    const line =
      n === 0
        ? `Stable ${delta.text}`
        : `${down ? '-' : '+'}${n} point${n > 1 ? 's' : ''} ${delta.text}`;
    // Deux lignes au plus : coupe à l'espace le plus proche de la largeur disponible.
    const lines: string[] = [];
    let rest = line;
    while (rest && lines.length < 2) {
      if (textWidth(rest, 7.5, true) <= w - 28 || lines.length === 1) {
        lines.push(fit(rest, w - 28, 7.5, true));
        rest = '';
      } else {
        let cut = rest.lastIndexOf(' ');
        while (cut > 0 && textWidth(rest.slice(0, cut), 7.5, true) > w - 28) {
          cut = rest.lastIndexOf(' ', cut - 1);
        }
        lines.push(rest.slice(0, cut > 0 ? cut : rest.length));
        rest = cut > 0 ? rest.slice(cut + 1) : '';
      }
    }
    lines.forEach((text, i) => {
      page.text(x + 14, y + h - 22 + i * 10, text, {
        size: 7.5,
        bold: true,
        color: down ? RED : GREEN,
      });
    });
  }
}

function familiesCard(
  page: PdfPage,
  x: number,
  y: number,
  w: number,
  h: number,
  view: AnalysisView,
  scope: string,
): void {
  card(page, x, y, w, h, 'Par famille d’activité', `Réalisées, en retard et restantes · ${scope}`);
  view.families.forEach((f, i) => {
    const top = y + 54 + i * 52;
    page.text(x + 14, top + 10, f.label, { size: 10, bold: true });
    page.text(x + 14, top + 22, `${f.planned} prévues`, { size: 8, color: MUTED });
    const barX = x + 110;
    const barW = w - 110 - 16;
    stackedBar(page, barX, top + 2, barW, 12, f.done, f.late, f.remaining);
    const cols = [
      `${f.done} réalisées · ${f.split.done} %`,
      `${f.late} en retard · ${f.split.late} %`,
      `${f.remaining} restantes · ${f.split.remaining} %`,
    ];
    cols.forEach((text, c) => {
      page.text(barX + (c * barW) / 3, top + 29, fit(text, barW / 3 - 4, 7.5), {
        size: 7.5,
        color: MUTED,
      });
    });
    if (i < view.families.length - 1) {
      page.line(x + 14, top + 40, x + w - 14, top + 40, { color: LINE });
    }
  });
  const ky = y + h - 12;
  [
    ['Réalisées', GREEN],
    ['En retard', RED],
    ['Restantes', MINT],
  ].forEach(([label, color], i) => {
    page.rect(x + 14 + i * 74, ky - 7, 8, 8, { fill: color, radius: 2 });
    page.text(x + 27 + i * 74, ky, label ?? '', { size: 8, color: MUTED });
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
  rowH = 26,
): void {
  card(page, x, y, w, h, view.unitKind === 'lot' ? 'Taux par lot' : 'Taux par secteur', scope);
  const stacked = view.unitKind === 'sector';
  const compact = !stacked && rowH < 18;
  const textSize = compact ? 7.5 : 9;
  const barH = compact ? 6 : 9;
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
    const top = y + 54 + i * rowH + (last ? 6 : 0);
    if (last) {
      page.line(x + 14, top - 10, x + w - 14, top - 10, { color: LINE });
    }
    if (row.on) {
      page.rect(x + 8, top - rowH / 2 - 1, w - 16, rowH - 4, {
        fill: '#f1faf4',
        stroke: MINT,
        lineWidth: 0.8,
        radius: 6,
      });
    }
    const color = row.tone === 'neutral' ? MUTED : TONE_COLOR[row.tone];
    // Secteurs : le nom est long, il prend sa propre ligne au-dessus de la barre.
    const barX = stacked ? x + 16 : x + 54;
    const barW = stacked ? w - 32 - 40 : w - 54 - 46;
    const barTop = stacked ? top + 6 : top - barH / 2 + 0.5;
    page.text(
      x + 16,
      top + (stacked ? -2 : 3),
      fit(row.label, w - 32 - (stacked ? 0 : 40), textSize, true),
      {
        size: textSize,
        bold: true,
      },
    );
    page.rect(barX, barTop, barW, barH, { fill: LINE, radius: barH / 2 });
    if (row.rate !== null && row.rate > 0) {
      page.rect(barX, barTop, Math.max(barH, barW * row.rate), barH, {
        fill: TONE_COLOR[row.tone],
        radius: barH / 2,
      });
    }
    page.text(x + w - 16, stacked ? barTop + barH - 1 : top + 3, pct(row.rate), {
      size: textSize,
      bold: true,
      align: 'right',
      color,
    });
  });
  ['À jour : 90 % et plus', 'Léger retard : 75 % et plus', 'En retard : en dessous'].forEach(
    (t, i) => {
      page.text(x + 14, y + h - 30 + i * 9, t, { size: 6.5, color: MUTED });
    },
  );
}

function postsCard(
  page: PdfPage,
  x: number,
  y: number,
  w: number,
  h: number,
  view: AnalysisView,
  scope: string,
): void {
  card(page, x, y, w, h, 'Par poste', `Part de ses activités prévues · ${scope}`);
  const labelW = 92;
  // Bords droits des quatre colonnes de chiffres : prévues, restantes, en retard, réalisées.
  const r4 = x + w - 14;
  const r3 = r4 - 40;
  const r2 = r3 - 46;
  const r1 = r2 - 48;
  const headY = y + 56;
  page.text(x + 14, headY, 'POSTE', { size: 6.5, bold: true, color: MUTED });
  page.text(x + 14 + labelW + 6, headY, 'RÉPARTITION', { size: 6.5, bold: true, color: MUTED });
  page.text(r1, headY, 'RÉALISÉES', { size: 6.5, bold: true, color: MUTED, align: 'right' });
  page.text(r2, headY, 'EN RETARD', { size: 6.5, bold: true, color: MUTED, align: 'right' });
  page.text(r3, headY, 'RESTANTES', { size: 6.5, bold: true, color: MUTED, align: 'right' });
  page.text(r4, headY, 'PRÉVUES', { size: 6.5, bold: true, color: MUTED, align: 'right' });
  page.line(x + 14, headY + 6, x + w - 14, headY + 6, { color: LINE });
  view.posts.forEach((p, i) => {
    const top = headY + 24 + i * 28;
    page.text(x + 14, top, fit(p.label, labelW, 8.5, true), { size: 8.5, bold: true });
    const barX = x + 14 + labelW + 6;
    stackedBar(page, barX, top - 8, Math.max(24, r1 - 44 - barX), 9, p.done, p.late, p.remaining);
    page.text(r1, top, `${p.split.done} %`, { size: 9, bold: true, color: GREEN, align: 'right' });
    page.text(r2, top, `${p.split.late} %`, { size: 9, bold: true, color: RED, align: 'right' });
    page.text(r3, top, `${p.split.remaining} %`, { size: 9, align: 'right' });
    page.text(r4, top, String(p.planned), { size: 9, align: 'right' });
    if (i < view.posts.length - 1) {
      page.line(x + 14, top + 9, x + w - 14, top + 9, { color: LINE });
    }
  });
  page.text(x + 14, y + h - 12, 'Chaque ligne fait 100 % des activités prévues de ce poste.', {
    size: 7,
    color: MUTED,
  });
}

/**
 * PDF du reporting d'un secteur : les mêmes cartes et graphiques que l'écran, tracés en vectoriel (anneau, barres, taux par lot).
 * Une page A4 ; une seconde si les lots ou les postes sont nombreux.
 */
export function buildAnalysisPdf(view: AnalysisView, meta: AnalysisPdfMeta): Uint8Array {
  const doc = new PdfDocument(`Reporting du département — ${meta.sector} — ${meta.period}`);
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

    const leftW = 160;
    const rightW = CONTENT_W - leftW - GAP;
    const upperH = Math.max(266, 60 + view.families.length * 52 + 20);
    ringCard(page, MARGIN, y, leftW, upperH, view, scope, meta.delta);
    familiesCard(page, MARGIN + leftW + GAP, y, rightW, upperH, view, scope);
    y += upperH + GAP;

    // Beaucoup de lots : les lignes se resserrent pour que la carte tienne sur une page.
    const unitH = view.unitKind === 'sector' ? 34 : 26;
    const rowH = Math.min(
      unitH,
      Math.max(
        view.unitKind === 'sector' ? 26 : 11,
        (BOTTOM - 112 - 110) / (view.units.length + 1),
      ),
    );
    const lowerH = Math.max(
      60 + (view.units.length + 1) * rowH + 46,
      64 + 24 + view.posts.length * 28 + 24,
      150,
    );
    if (y + lowerH > BOTTOM) {
      page = newPage();
      y = 112;
    }
    const lotsW = 150;
    lotsCard(page, MARGIN, y, lotsW, lowerH, view, scope, rowH);
    postsCard(page, MARGIN + lotsW + GAP, y, CONTENT_W - lotsW - GAP, lowerH, view, scope);
  }

  pages.forEach((p, i) => pageFooter(p, meta.generatedOn, i + 1, pages.length));
  return doc.build();
}
