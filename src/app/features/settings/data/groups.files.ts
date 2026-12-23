import { downloadCsvModel } from '@shared/util/table-file';

import { GROUP_TEMPLATE_HEADER } from './groups.import';
import type { Lot, Section } from './settings.models';

/** Modèle CSV des groupes : l'en-tête à remplir et, en commentaires, l'aide (sections et villages du secteur). */
export function downloadGroupTemplate(lots: readonly Lot[], sections: readonly Section[]): void {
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
        'Village : un village de la section (liste ci-dessous). Le moniteur du groupe est celui de sa section.',
      ],
      [
        'Sections existantes :',
        ...(sorted.length > 0
          ? sorted.map(
              (s) =>
                `Lot ${lotNumber(s.lotId)} · ${s.name}${s.villages.length > 0 ? ` (villages : ${s.villages.join(', ')})` : ''}`,
            )
          : ['Aucune pour le moment : créez d’abord les sections.']),
      ],
    ],
    'modele-groupes-vulgarisation.csv',
  );
}
