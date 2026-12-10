/** Lot et section du back, tels que lus par `/lots` et `/sections`. */
export interface LotRef {
  readonly id: string;
  readonly sectorId: string;
  readonly number: number;
}

export interface SectionRef {
  readonly id: string;
  readonly lotId: string;
  readonly name: string;
}

export interface ResolvedPlace {
  readonly lotId: string;
  readonly sectionId?: string;
}

export type PlaceResult =
  | { readonly ok: true; readonly place: ResolvedPlace }
  | { readonly ok: false; readonly message: string };

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
}

/**
 * Le lieu d'une ligne est un texte pour l'utilisateur (« Lot 3 », « Lot 3 · Section B », « Section B ») ; le back veut des
 * identifiants. On cherche le lot par son numéro dans les lots du secteur, puis la section par son nom (casse et accents ignorés).
 * Sans numéro de lot, la section doit être unique dans le secteur.
 */
export function resolvePlace(
  text: string,
  lots: readonly LotRef[],
  sections: readonly SectionRef[],
): PlaceResult {
  const raw = text.trim();
  const lotMatch = /\blot\s*(\d+)\b/i.exec(raw);
  const strip = (t: string) => t.replace(/^[\s·/,;:–-]+|[\s·/,;:–-]+$/g, '');
  const label = strip(
    strip(lotMatch ? raw.replace(lotMatch[0], ' ') : raw).replace(/^section\b\s*/i, ''),
  );
  const name = normalize(label);

  if (lotMatch) {
    const number = Number(lotMatch[1]);
    const lot = lots.find((l) => l.number === number);
    if (!lot) {
      return { ok: false, message: `le lot ${number} n'existe pas dans votre secteur.` };
    }
    if (name === '') {
      return { ok: true, place: { lotId: lot.id } };
    }
    const section = sections.find((s) => s.lotId === lot.id && normalize(s.name) === name);
    return section
      ? { ok: true, place: { lotId: lot.id, sectionId: section.id } }
      : {
          ok: false,
          message: `la section « ${label} » n'existe pas dans le lot ${number} : créez-la d'abord (Paramètres › Références).`,
        };
  }
  const own = new Set(lots.map((l) => l.id));
  const found = sections.filter((s) => own.has(s.lotId) && normalize(s.name) === name);
  if (found.length === 1) {
    return { ok: true, place: { lotId: found[0]!.lotId, sectionId: found[0]!.id } };
  }
  return {
    ok: false,
    message:
      found.length > 1
        ? `la section « ${label} » existe dans plusieurs lots : précisez le lot (« Lot 3 · ${label} »).`
        : `« ${raw} » n'est ni un lot (« Lot 3 ») ni une section connue de votre secteur.`,
  };
}

/**
 * Champs de lieu proposés pour une ligne de planning :
 * - `lot` : un lot du secteur (chef secteur, visite) ;
 * - `section` : une section que le titulaire gère (contrôleur ordinaire, visite) — son lot en découle ;
 * - `lot-section` : un lot du secteur puis, facultativement, une section de ce lot (moniteur, visite) ;
 * - `free` : le texte libre d'avant, pour tout le reste (formations, rencontres, autres postes).
 */
export type PlaceMode = 'free' | 'lot' | 'section' | 'lot-section';

export function placeModeOf(poste: string | undefined, visit: boolean): PlaceMode {
  if (!visit) {
    return 'free';
  }
  switch (poste) {
    case 'CS':
      return 'lot';
    case 'CO':
      return 'section';
    case 'MO':
      return 'lot-section';
    default:
      return 'free';
  }
}

/** Numéro de lot et nom de section lus dans un lieu en texte (« Lot 3 · Section B », « Lot 3 », « Section B »). */
export function splitPlace(text: string): {
  readonly lotNumber?: number;
  readonly sectionName: string;
} {
  const raw = text.trim();
  const lotMatch = /\blot\s*(\d+)\b/i.exec(raw);
  const strip = (t: string) => t.replace(/^[\s·/,;:–-]+|[\s·/,;:–-]+$/g, '');
  const sectionName = strip(
    strip(lotMatch ? raw.replace(lotMatch[0], ' ') : raw).replace(/^section\b\s*/i, ''),
  );
  return lotMatch ? { lotNumber: Number(lotMatch[1]), sectionName } : { sectionName };
}
