import { loadMontserrat } from '@shared/util/pdf-fonts/montserrat';

import type { CollaboratorRow } from './sector-realisation';
import { buildSectorPdf, type SectorPdfData, type SectorPdfMeta } from './sector-realisation.pdf';

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => String.fromCharCode(b)).join('');

const meta: SectorPdfMeta = {
  sector: 'Secteur 01 · DABOU',
  operator: 'SAPH',
  scope: 'Tous les postes',
  year: 2026,
  generatedOn: '15/12/2026',
  todayLabel: '15/12/2026',
};

const row = (i: number): CollaboratorRow => ({
  id: `u${i}`,
  name: `Collaborateur ${i}`,
  matricule: `SAPH-MO-${i}`,
  poste: 'Moniteur',
  planned: 10,
  done: 6,
  late: i % 2,
  rate: 0.6,
  status: i % 2 ? 'EN_RETARD' : 'A_JOUR',
});

const data = (n: number): SectorPdfData => ({
  totals: { planned: 10 * n, done: 6 * n, late: n, remaining: 3 * n, today: 2 },
  categories: ['FORMATION', 'VISITE', 'RENCONTRE'].map((code) => ({
    code,
    label: code,
    planned: 4,
    done: 2,
    late: 1,
    remaining: 1,
    today: 0,
  })),
  rows: Array.from({ length: n }, (_, i) => row(i + 1)),
});

describe('PDF du reporting du secteur', () => {
  it('écrit un PDF valide avec les chiffres et les collaborateurs', () => {
    const text = latin1(buildSectorPdf(data(3), meta));
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text).toContain('Collaborateur 3');
    expect(text).toContain('Page 1 / 1');
  });

  it('continue sur une seconde page quand le tableau est long', () => {
    expect(latin1(buildSectorPdf(data(60), meta))).toMatch(/Page 2 \/ \d/);
  });

  it('incorpore Montserrat quand on la fournit', async () => {
    const fonts = await loadMontserrat();
    const text = latin1(buildSectorPdf(data(3), meta, fonts));
    expect(text).toContain('/BaseFont /Montserrat-Regular');
    expect(text).toContain('/Montserrat-Bold');
    expect(text).toContain('/FontFile2');
    expect(text).toContain('beginbfchar');
  });

  it('reste valide sans aucun collaborateur', () => {
    expect(latin1(buildSectorPdf(data(0), meta))).toContain('Aucun collaborateur');
  });
});
