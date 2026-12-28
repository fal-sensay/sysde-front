import { describe, expect, it } from 'vitest';

import { buildNationalPdf } from './national-analysis.pdf';

describe('PDF du reporting national', () => {
  const meta = {
    period: 'Année 2026',
    scope: 'Tous les opérateurs · Tous les postes',
    generatedOn: '28/12/2026',
  };
  const data = {
    stats: [{ label: 'Activités au total', value: '9', hint: 'Prévues', accent: '' as const }],
    cards: [{ label: 'Visite', planned: 8, done: 3, late: 5, remaining: 0 }],
    plans: { validated: 3, submitted: 0, draft: 4 },
    rows: [],
  };

  it('produit un document PDF, même sans opérateur', () => {
    const bytes = buildNationalPdf(data, meta);
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
  });

  it('passe à une nouvelle page quand le tableau est long', () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({
      id: String(i),
      acronym: `OP${i}`,
      name: `Opérateur ${i}`,
      sectors: 1,
      collaborators: 2,
      planned: 10,
      done: 5,
      late: 1,
      rate: 0.5,
      tone: 'red' as const,
    }));
    const text = new TextDecoder('latin1').decode(buildNationalPdf({ ...data, rows }, meta));
    expect(text.match(/\/Type\s*\/Page\b(?!s)/g)?.length).toBeGreaterThan(1);
  });
});
