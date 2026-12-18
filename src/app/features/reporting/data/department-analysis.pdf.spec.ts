import { buildAnalysisView } from './department-analysis';
import type { AnalysisCell, DepartmentAnalysis } from './department-analysis.models';
import { buildAnalysisPdf, type AnalysisPdfMeta } from './department-analysis.pdf';

const latin1 = (bytes: Uint8Array): string =>
  Array.from(bytes, (b) => String.fromCharCode(b)).join('');

const meta: AnalysisPdfMeta = {
  sector: 'Secteur 01 · DABOU',
  lotLabel: 'Tous les lots',
  period: 'Décembre 2026',
  operator: 'SAPH',
  generatedOn: '06/12/2026',
  delta: { points: -3, text: 'par rapport à novembre' },
};

function analysis(lots: number): DepartmentAnalysis {
  const cells: AnalysisCell[] = [];
  for (let lot = 1; lot <= lots; lot++) {
    for (const profile of ['CO', 'MO', 'CF', 'FS', 'ES']) {
      for (const category of ['VISITE', 'FORMATION', 'RENCONTRE'] as const) {
        cells.push({ lot, profile, category, planned: 6, done: 4, late: 1 });
      }
    }
  }
  return { sectorId: 's', lots: Array.from({ length: lots }, (_, i) => i + 1), cells };
}

describe('PDF du reporting', () => {
  it('trace les cartes, l’anneau, les barres et le tableau des postes', () => {
    const bytes = buildAnalysisPdf(buildAnalysisView(analysis(3), null), meta);
    const text = latin1(bytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    // Cinq postes sur des lignes aérées : le résumé tient sur la première page, lots et postes sur la seconde.
    expect(text).toContain('/Count 2');
    for (const wanted of [
      'Taux de r\\351alisation',
      'R\\351partition par cat\\351gorie',
      'Taux par lot',
      'R\\351partition par poste',
      'Page 2 / 2',
    ]) {
      expect(text).toContain(wanted);
    }
    expect(text).toContain('-3 point');
    expect(text).not.toContain('?');
  });

  it('met en évidence le lot choisi', () => {
    const view = buildAnalysisView(analysis(3), 2);
    expect(latin1(buildAnalysisPdf(view, { ...meta, lotLabel: 'Lot 2' }))).toContain('Lot 2');
  });

  it('reste lisible avec beaucoup de lots (lignes resserrées, une seule page de graphiques)', () => {
    const bytes = buildAnalysisPdf(buildAnalysisView(analysis(40), null), meta);
    expect(latin1(bytes)).toMatch(/\/Count [12]/);
  });

  it('dit qu’il n’y a rien à montrer sans activité prévue', () => {
    const bytes = buildAnalysisPdf(
      buildAnalysisView({ sectorId: 's', lots: [1], cells: [] }, null),
      meta,
    );
    expect(latin1(bytes)).toContain('Aucune activit\\351 pr\\351vue');
  });
});
