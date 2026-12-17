import { downloadCsvModel, readTableFile } from '@shared/util/table-file';
import { buildXlsx, downloadBytes, sheetName, XLSX_MIME } from '@shared/util/xlsx';

import { ACTIVITY_CATEGORIES } from '../../settings/data/settings.constants';
import type { Activity } from '../../settings/data/settings.models';
import { teamTemplateRows, type TeamMember } from './planning.rules';
import { PLAN_HELP_SHEET, sheetHeader, type PlanSheet } from './planning.sheets';

const IGNORED = 'Les lignes qui commencent par # sont ignorées : vous pouvez les supprimer.';
const DATES = [
  'Les dates de début et de fin doivent être dans l’année du planning.',
  'Date fin : facultative, déduite de la durée de l’activité si vous la laissez vide.',
];

/**
 * Lecture d'un fichier de planning : un classeur Excel donne toutes ses feuilles (une par activité), un CSV une seule
 * feuille sans nom.
 */
export async function readPlanFile(file: File): Promise<readonly PlanSheet[]> {
  if (file.name.toLowerCase().endsWith('.csv')) {
    return [{ name: '', rows: await readTableFile(file) }];
  }
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  const sheets = await readXlsxFile(file);
  return sheets.map((sheet) => ({ name: sheet.sheet, rows: sheet.data }));
}

/**
 * Télécharge le modèle Excel : une feuille par activité du poste (visites de plantation, formations initiales, suivis
 * post-perfectionnement…). Chaque feuille est une grille : la plantation (visites seulement) et le lot ou la section en
 * lignes, les mois de Jan. à Déc. en colonnes avec les jours où l'activité a lieu ; puis une feuille d'aide.
 */
export function downloadPlanTemplate(year: number, activities: readonly Activity[]): void {
  const used = new Set<string>();
  const sheets = activities.map((activity) => {
    let name = sheetName(activity.label);
    for (let n = 2; used.has(name.toLowerCase()); n++) {
      name = `${sheetName(activity.label).slice(0, 27)} (${n})`;
    }
    used.add(name.toLowerCase());
    const header = sheetHeader(activity);
    const months = 12;
    return {
      name,
      header,
      rows: [],
      widths: [
        ...header.slice(0, header.length - months).map((_, i) => (i === 0 ? 30 : 18)),
        ...Array<number>(months).fill(7),
      ],
    };
  });
  const help = {
    name: PLAN_HELP_SHEET,
    header: [`Comment remplir ce modèle (planning ${year})`],
    rows: [
      [
        'Une feuille par activité de votre poste : remplissez celle de l’activité concernée. Ne renommez pas les feuilles.',
      ],
      [
        'Visite de plantation : une ligne par plantation, avec son lot ou sa section (ex. « Lot 1 », « Lot 1 · Section A »).',
      ],
      ['Autres activités : une ligne par lot ou section.'],
      [
        'Dans la colonne d’un mois, indiquez le jour de l’activité (ex. 12), ou plusieurs jours séparés par une virgule (ex. 5, 20).',
      ],
      ['Une case vide signifie qu’il n’y a pas d’activité ce mois-là.'],
      [
        'Une activité de plusieurs jours : indiquez son premier jour, la fin est déduite de sa durée.',
      ],
      ['Exemple : « Plantation Kouassi | Lot 1 | Mars : 5, 20 » = visites les 5 et 20 mars.'],
    ],
    widths: [120],
  };
  const [first, ...rest] =
    sheets.length > 0
      ? [...sheets, help]
      : [
          {
            name: `Planning ${year}`,
            header: sheetHeader({ category: 'FORMATION' } as Activity),
            rows: [],
          },
          help,
        ];
  downloadBytes(buildXlsx(first!, ...rest), `modele-planning-${year}.xlsx`, XLSX_MIME);
}

/** Télécharge le modèle CSV de l'équipe : colonne Matricule, exemples et, en commentaires, les activités par personne. */
export function downloadTeamTemplate(year: number, members: readonly TeamMember[]): void {
  const [header, ...examples] = teamTemplateRows(year, members);
  downloadCsvModel(
    header!.map(String),
    examples,
    [
      [IGNORED],
      [
        'Une ligne par activité et par personne : indiquez son matricule dans la première colonne.',
        ...DATES,
      ],
      [
        'Activités admises, par personne :',
        ...members.map(
          (m) => `${m.matricule} · ${m.name} : ${m.activities.map((a) => a.label).join(' · ')}`,
        ),
      ],
    ],
    `modele-equipe-${year}.csv`,
  );
}
