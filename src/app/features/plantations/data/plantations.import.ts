import type { XlsxSheet } from '@shared/util/xlsx';

/**
 * Modèle d'import des plantations (Excel). Chaque colonne correspond à une colonne du fichier CSV que lit le back
 * (`key`) : le navigateur convertit le classeur rempli en CSV avant de l'envoyer, le back ne change pas.
 * Le contour (colonne `geom`) ne se renseigne pas dans Excel : il reste fourni par un GeoJSON.
 */
export interface ImportColumn {
  /** Nom de la colonne côté back. */
  readonly key: string;
  /** En-tête affiché dans le modèle ; les colonnes obligatoires finissent par « * ». */
  readonly label: string;
  readonly required: boolean;
  readonly rule: string;
  readonly example: string;
  /** Numéros et codes : au format texte dans Excel, pour garder les zéros de tête. */
  readonly text?: boolean;
}

export const IMPORT_COLUMNS: readonly ImportColumn[] = [
  {
    key: 'ref_lot',
    label: 'Lot (numéro) *',
    required: true,
    rule: 'Numéro du lot, de 1 à 55, dans votre périmètre.',
    example: '1',
  },
  {
    key: 'nom_plantation',
    label: 'Nom de la plantation *',
    required: true,
    rule: 'Texte libre.',
    example: 'Plantation Konan Yao',
  },
  {
    key: 'num_nat_plantation',
    label: 'N° national de la plantation',
    required: false,
    rule: 'Identifie la plantation : si elle existe déjà, elle est mise à jour.',
    example: 'PL-04502',
    text: true,
  },
  {
    key: 'code_plantation',
    label: 'Code chez l’opérateur',
    required: false,
    rule: 'Code interne de l’opérateur, unique chez lui. Sert à retrouver la plantation sans n° national.',
    example: '4502',
    text: true,
  },
  {
    key: 'ref_operateur',
    label: 'Opérateur',
    required: false,
    rule: 'Acronyme de l’opérateur ; doit être celui qui encadre le lot.',
    example: 'SAPH',
  },
  {
    key: 'nom_planteur',
    label: 'Nom du planteur',
    required: false,
    rule: 'Texte libre.',
    example: 'Konan Yao',
  },
  {
    key: 'num_nat_planteur',
    label: 'N° national du planteur',
    required: false,
    rule: 'Rattache la plantation à son planteur.',
    example: 'CI-2291-04',
    text: true,
  },
  {
    key: 'code_planteur',
    label: 'Code planteur chez l’opérateur',
    required: false,
    rule: 'Code interne de l’opérateur.',
    example: '2291',
    text: true,
  },
  {
    key: 'contact_planteur',
    label: 'Contact du planteur',
    required: false,
    rule: 'Téléphone ; visible seulement par ceux qui gèrent le lot.',
    example: '0700000000',
    text: true,
  },
  {
    key: 'type_piece_planteur',
    label: 'Type de pièce',
    required: false,
    rule: 'Carte nationale d’identité (CNI), Carte consulaire, Passeport ou Extrait de naissance.',
    example: 'CNI',
  },
  {
    key: 'num_piece_planteur',
    label: 'N° de pièce',
    required: false,
    rule: 'Jamais affiché en entier après l’import.',
    example: '',
    text: true,
  },
  { key: 'village', label: 'Village', required: false, rule: 'Texte libre.', example: 'Gnagne' },
  {
    key: 'superficie_declaree_ha',
    label: 'Superficie déclarée (ha)',
    required: false,
    rule: 'Nombre, avec virgule ou point.',
    example: '17,5',
  },
  { key: 'clone', label: 'Clone', required: false, rule: 'Texte libre.', example: 'PB 217' },
  {
    key: 'annee_planting',
    label: 'Année de plantation',
    required: false,
    rule: 'Année sur 4 chiffres.',
    example: '2015',
  },
  {
    key: 'annee_saignee',
    label: 'Année de saignée',
    required: false,
    rule: 'Année sur 4 chiffres.',
    example: '2020',
  },
  {
    key: 'annee_destruction',
    label: 'Année de destruction',
    required: false,
    rule: 'Année sur 4 chiffres, seulement si la plantation est détruite.',
    example: '',
  },
  {
    key: 'code_geo',
    label: 'Code de géoréférencement',
    required: false,
    rule: 'Code unique attribué au contour de la plantation.',
    example: 'GEO-04502',
    text: true,
  },
];

/** Compare deux en-têtes sans tenir compte des accents, de la casse, des « * » ni de la ponctuation. */
export function normalizeHeader(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Un en-tête est reconnu par son libellé du modèle ou par le nom de colonne du back (« ref_lot »). */
const BY_HEADER: ReadonlyMap<string, ImportColumn> = new Map(
  IMPORT_COLUMNS.flatMap((c) => [
    [normalizeHeader(c.label), c] as const,
    [normalizeHeader(c.key), c] as const,
  ]),
);

export const IMPORT_TEMPLATE_FILE = 'modele-import-plantations.xlsx';

/** Les feuilles du modèle : « Plantations » (en-têtes à remplir) puis « Notice » (règles par colonne). */
export function importTemplate(): readonly [XlsxSheet, XlsxSheet] {
  return [
    {
      name: 'Plantations',
      header: IMPORT_COLUMNS.map((c) => c.label),
      rows: [],
      widths: IMPORT_COLUMNS.map((c) => Math.max(16, c.label.length + 4)),
      textColumns: IMPORT_COLUMNS.flatMap((c, i) => (c.text ? [i] : [])),
    },
    {
      name: 'Notice',
      header: ['Colonne', 'Obligatoire', 'Règle', 'Exemple'],
      rows: [
        ...IMPORT_COLUMNS.map((c) => [
          c.label.replace(/ \*$/, ''),
          c.required ? 'Oui' : 'Non',
          c.rule,
          c.example,
        ]),
        [],
        [
          'Règles générales',
          '',
          'Remplir la feuille « Plantations » à partir de la ligne 2, sans modifier ni déplacer les en-têtes (ligne 1). 5 000 lignes au plus.',
          '',
        ],
        [
          '',
          '',
          'Une plantation déjà connue (même n° national, sinon même code chez l’opérateur) est mise à jour ; les autres sont créées.',
          '',
        ],
        [
          '',
          '',
          'Le contour de la plantation ne se renseigne pas ici : importez-le avec un fichier GeoJSON.',
          '',
        ],
      ],
      widths: [32, 12, 90, 24],
    },
  ];
}

export type ImportConversion =
  | { readonly ok: true; readonly csv: string; readonly rows: number }
  | { readonly ok: false; readonly errors: readonly string[] };

/** Marque d'ordre des octets : Excel et le back lisent ainsi le CSV en UTF-8. */
const BOM = String.fromCharCode(0xfeff);

const quote = (cell: string): string =>
  /[;"\r\n]/.test(cell) || cell !== cell.trim() ? `"${cell.replace(/"/g, '""')}"` : cell;

/**
 * Contrôle l'en-tête d'un classeur lu depuis le modèle, puis le convertit en CSV (séparateur « ; ») avec les noms de colonnes
 * du back. Les lignes vides restent des lignes vides : la numérotation des rejets est celle d'Excel.
 */
export function convertImportRows(rows: readonly (readonly string[])[]): ImportConversion {
  const header = rows[0];
  if (!header || header.every((h) => h.trim() === '')) {
    return {
      ok: false,
      errors: ['La première ligne du classeur doit contenir les en-têtes du modèle d’import.'],
    };
  }
  const errors: string[] = [];
  const columns: (ImportColumn | null)[] = [];
  const seen = new Set<string>();
  const unknown: string[] = [];
  const duplicated: string[] = [];
  header.forEach((raw) => {
    const label = raw.trim();
    if (label === '') {
      columns.push(null);
      return;
    }
    const column = BY_HEADER.get(normalizeHeader(label));
    if (!column) {
      unknown.push(label);
      columns.push(null);
      return;
    }
    if (seen.has(column.key)) {
      duplicated.push(label);
    }
    seen.add(column.key);
    columns.push(column);
  });
  const missing = IMPORT_COLUMNS.filter((c) => c.required && !seen.has(c.key)).map(
    (c) => `« ${c.label.replace(/ \*$/, '')} »`,
  );
  if (missing.length > 0) {
    errors.push(`Colonnes obligatoires absentes : ${missing.join(' et ')}.`);
  }
  if (unknown.length > 0) {
    errors.push(
      `Colonnes inconnues : ${unknown.map((u) => `« ${u} »`).join(', ')}. Utilisez les en-têtes du modèle d’import.`,
    );
  }
  if (duplicated.length > 0) {
    errors.push(`Colonnes en double : ${duplicated.map((d) => `« ${d} »`).join(', ')}.`);
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  while (columns.length > 0 && columns[columns.length - 1] === null) {
    columns.pop();
  }
  const lines: string[] = [columns.map((c) => c?.key ?? '').join(';')];
  for (const row of rows.slice(1)) {
    const cells = columns.map((_, i) => (row[i] ?? '').trim());
    lines.push(cells.every((c) => c === '') ? '' : cells.map(quote).join(';'));
  }
  while (lines.length > 1 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  const rowsCount = lines.slice(1).filter((l) => l !== '').length;
  if (rowsCount === 0) {
    return {
      ok: false,
      errors: [
        'Le classeur ne contient aucune plantation : remplissez la feuille à partir de la ligne 2.',
      ],
    };
  }
  return { ok: true, csv: `${BOM}${lines.join('\r\n')}\r\n`, rows: rowsCount };
}

/** Remplace, dans un motif de rejet du back, les noms de colonnes (« annee_planting ») par les en-têtes du modèle. */
export function reasonInFrench(reason: string): string {
  return reason.replace(/«\s*([a-z_]+)\s*»/g, (whole, key: string) => {
    const column = IMPORT_COLUMNS.find((c) => c.key === key);
    return column ? `« ${column.label.replace(/ \*$/, '')} »` : whole;
  });
}
