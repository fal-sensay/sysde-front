import { textWidth, type PdfPage } from '@shared/util/pdf';

// Éléments communs des PDF du reporting : couleurs, en-tête, pied de page, cartes et barres.

export const INK = '#0e1a14';
export const MUTED = '#5b6b62';
export const LINE = '#e6ece8';
export const GREEN = '#0f6b47';
export const RED = '#b42318';
export const MINT = '#9ddfbf';
export const AMBER = '#8a5d06';
export const BRAND = '#0f3d28';

export const PAGE_W = 595.28;
export const PAGE_H = 841.89;
export const MARGIN = 36;
export const CONTENT_W = PAGE_W - 2 * MARGIN;
export const GAP = 12;
export const BOTTOM = PAGE_H - 44;

/** Tronque un texte avec « … » pour qu'il tienne dans `width`. */
export function fit(text: string, width: number, size: number, bold = false): string {
  if (textWidth(text, size, bold) <= width) {
    return text;
  }
  let cut = text;
  while (cut.length > 1 && textWidth(`${cut}…`, size, bold) > width) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

export const pct = (rate: number | null): string =>
  rate === null ? '—' : `${Math.round(rate * 100)} %`;

/** Carte blanche à bord fin, avec son titre et son sous-titre. */
export function card(
  page: PdfPage,
  x: number,
  y: number,
  w: number,
  h: number,
  heading: string,
  sub: string,
): void {
  page.rect(x, y, w, h, { fill: '#ffffff', stroke: LINE, lineWidth: 0.8, radius: 8 });
  page.text(x + 16, y + 24, page.fit(heading, w - 32, 12, true), { size: 12, bold: true });
  page.text(x + 16, y + 38, page.fit(sub, w - 32, 8), { size: 8, color: MUTED });
}

/** Barre segmentée réalisées / en retard / restantes, aux extrémités arrondies. */
export function stackedBar(
  page: PdfPage,
  x: number,
  y: number,
  w: number,
  h: number,
  done: number,
  late: number,
  remaining: number,
): void {
  page.clipRounded(x, y, w, h, h / 2);
  page.rect(x, y, w, h, { fill: LINE });
  const total = done + late + remaining;
  if (total > 0) {
    let at = x;
    const gap = 1.5;
    for (const [count, color] of [
      [done, GREEN],
      [late, RED],
      [remaining, MINT],
    ] as const) {
      if (count > 0) {
        const width = (count / total) * w;
        page.rect(at, y, Math.max(0, width - gap), h, { fill: color });
        at += width;
      }
    }
  }
  page.restore();
}

/** Bandeau vert d'en-tête : titre, deux lignes de contexte, marque SysDE. */
export function pageHeader(page: PdfPage, title: string, line1: string, line2: string): void {
  page.rect(0, 0, PAGE_W, 92, { fill: BRAND });
  page.text(MARGIN, 38, title, { size: 20, bold: true, color: '#ffffff' });
  page.text(MARGIN, 58, line1, { size: 11, color: '#dff3e6' });
  page.text(MARGIN, 74, line2, { size: 9, color: '#9ddfbf' });
  page.text(PAGE_W - MARGIN, 38, 'SysDE', {
    size: 16,
    bold: true,
    color: '#ffffff',
    align: 'right',
  });
  page.text(PAGE_W - MARGIN, 58, 'Encadrement technique d’hévéa', {
    size: 8,
    color: '#9ddfbf',
    align: 'right',
  });
}

export function pageFooter(
  page: PdfPage,
  generatedOn: string,
  number: number,
  count: number,
): void {
  page.line(MARGIN, PAGE_H - 34, PAGE_W - MARGIN, PAGE_H - 34, { color: LINE });
  page.text(MARGIN, PAGE_H - 20, `Document généré par SysDE le ${generatedOn}`, {
    size: 7.5,
    color: MUTED,
  });
  page.text(PAGE_W - MARGIN, PAGE_H - 20, `Page ${number} / ${count}`, {
    size: 7.5,
    color: MUTED,
    align: 'right',
  });
}
