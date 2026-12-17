import { downloadCsvModel } from '@shared/util/table-file';

import { GROUP_TEMPLATE_HEADER } from './groups.import';
import type { Lot, Section, User } from './settings.models';

/** Modèle CSV des groupes : l'en-tête à remplir et, en commentaires, l'aide (lots, sections et moniteurs du secteur). */
export function downloadGroupTemplate(
  lots: readonly Lot[],
  sections: readonly Section[],
  monitors: readonly User[],
): void {
  const lotNumber = (id: string) => lots.find((l) => l.id === id)?.number ?? 0;
  const sorted = [...sections]
    .filter((s) => lots.some((l) => l.id === s.lotId))
    .sort((a, b) => lotNumber(a.lotId) - lotNumber(b.lotId) || a.name.localeCompare(b.name, 'fr'));
  downloadCsvModel(
    GROUP_TEMPLATE_HEADER,
    [],
    [
      [
        'Importer des groupes de vulgarisation. Les lignes qui commencent par # sont ignorées.',
        'Un groupe par ligne, à partir de la ligne 2.',
        'Lot : numéro du lot (ex. 3). Section : nom d’une section existante de ce lot.',
        'Groupe : nom unique dans la section (50 caractères au plus). Village et Délégué : facultatifs.',
        'Matricule du moniteur : celui d’un moniteur actif de votre secteur (liste ci-dessous).',
      ],
      [
        'Sections existantes :',
        ...(sorted.length > 0
          ? sorted.map((s) => `Lot ${lotNumber(s.lotId)} · ${s.name}`)
          : ['Aucune pour le moment : créez d’abord les sections.']),
      ],
      [
        'Moniteurs du secteur :',
        ...(monitors.length > 0
          ? monitors.map((m) => `${m.matricule ?? '—'} · ${m.lastName} ${m.firstName}`)
          : ['Aucun moniteur actif dans votre secteur.']),
      ],
    ],
    'modele-groupes-vulgarisation.csv',
  );
}
