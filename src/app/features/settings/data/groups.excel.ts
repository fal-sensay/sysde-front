import { GROUP_TEMPLATE_HEADER } from './groups.import';
import type { Lot, Section, User } from './settings.models';

/** Modèle Excel des groupes : l'en-tête à remplir et une feuille d'aide (lots, sections et moniteurs du secteur). */
export async function downloadGroupTemplate(
  lots: readonly Lot[],
  sections: readonly Section[],
  monitors: readonly User[],
): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const bold = (value: string) => ({ value, fontWeight: 'bold' as const });
  const lotNumber = (id: string) => lots.find((l) => l.id === id)?.number ?? 0;
  const sorted = [...sections]
    .filter((s) => lots.some((l) => l.id === s.lotId))
    .sort((a, b) => lotNumber(a.lotId) - lotNumber(b.lotId) || a.name.localeCompare(b.name, 'fr'));
  const help = [
    [bold('Importer des groupes de vulgarisation')],
    [''],
    ['Un groupe par ligne, à partir de la ligne 2.'],
    ['Lot : numéro du lot (ex. 3). Section : nom d’une section existante de ce lot.'],
    [
      'Groupe : nom unique dans la section (50 caractères au plus). Village et Délégué : facultatifs.',
    ],
    ['Matricule du moniteur : celui d’un moniteur actif de votre secteur (liste ci-dessous).'],
    [''],
    [bold('Sections existantes'), ''],
    ...(sorted.length > 0
      ? sorted.map((s) => [`Lot ${lotNumber(s.lotId)}`, s.name])
      : [['Aucune pour le moment : créez d’abord les sections.']]),
    [''],
    [bold('Moniteurs du secteur'), ''],
    ...(monitors.length > 0
      ? monitors.map((m) => [m.matricule ?? '—', `${m.lastName} ${m.firstName}`])
      : [['Aucun moniteur actif dans votre secteur.']]),
  ];
  await writeXlsxFile(
    [
      {
        data: [GROUP_TEMPLATE_HEADER.map(bold)],
        sheet: 'Groupes',
        columns: [
          { width: 8 },
          { width: 18 },
          { width: 28 },
          { width: 22 },
          { width: 24 },
          { width: 24 },
        ],
      },
      { data: help, sheet: 'Aide', columns: [{ width: 28 }, { width: 40 }] },
    ],
    {},
  ).toFile('modele-groupes-vulgarisation.xlsx');
}
