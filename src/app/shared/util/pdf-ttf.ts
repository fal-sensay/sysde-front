/**
 * Police TrueType lue pour l'incorporer à un PDF : correspondance caractère → glyphe, largeurs et mesures de la fiche.
 * Prend en charge les tables `cmap` (formats 4 et 12), `head`, `hhea`, `hmtx` et `maxp` ; le fichier est incorporé tel quel.
 */
export class TtfFont {
  /** Glyphes utilisés (identifiant → caractère), pour la table de copie du texte (`ToUnicode`). */
  readonly used = new Map<number, number>();

  private constructor(
    readonly name: string,
    readonly data: Uint8Array,
    readonly unitsPerEm: number,
    /** Largeur de chaque glyphe, en millièmes d'em. */
    readonly widths: readonly number[],
    private readonly glyphs: ReadonlyMap<number, number>,
    readonly bbox: readonly [number, number, number, number],
    readonly ascent: number,
    readonly descent: number,
  ) {}

  static parse(name: string, data: Uint8Array): TtfFont {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const tables = new Map<string, number>();
    const count = view.getUint16(4);
    for (let i = 0; i < count; i++) {
      const at = 12 + i * 16;
      const tag = String.fromCharCode(...data.subarray(at, at + 4));
      tables.set(tag, view.getUint32(at + 8));
    }
    const table = (tag: string): number => {
      const at = tables.get(tag);
      if (at === undefined) {
        throw new Error(`Police illisible : table « ${tag} » absente.`);
      }
      return at;
    };

    const head = table('head');
    const upem = view.getUint16(head + 18);
    const scale = 1000 / upem;
    const bbox = [
      view.getInt16(head + 36) * scale,
      view.getInt16(head + 38) * scale,
      view.getInt16(head + 40) * scale,
      view.getInt16(head + 42) * scale,
    ] as const;
    const hhea = table('hhea');
    const metrics = view.getUint16(hhea + 34);
    const glyphCount = view.getUint16(table('maxp') + 4);
    const hmtx = table('hmtx');
    const widths: number[] = [];
    for (let g = 0; g < glyphCount; g++) {
      const index = Math.min(g, metrics - 1);
      widths.push(Math.round(view.getUint16(hmtx + index * 4) * scale));
    }

    return new TtfFont(
      name,
      data,
      upem,
      widths,
      readCmap(view, table('cmap')),
      bbox,
      Math.round(view.getInt16(hhea + 4) * scale),
      Math.round(view.getInt16(hhea + 6) * scale),
    );
  }

  /** Glyphe d'un caractère ; le glyphe 0 (« notdef ») s'il manque à la police. */
  glyph(char: string): number {
    const code = char.codePointAt(0) ?? 0x3f;
    const plain = code === 0xa0 || code === 0x202f || code === 0x2009 ? 0x20 : code;
    return this.glyphs.get(plain) ?? this.glyphs.get(0x3f) ?? 0;
  }

  /** Texte → identifiants de glyphes sur deux octets, en hexadécimal (pour `<…> Tj`). */
  encode(text: string): string {
    let hex = '';
    for (const char of text) {
      const gid = this.glyph(char);
      this.used.set(gid, char.codePointAt(0) ?? 0x3f);
      hex += gid.toString(16).padStart(4, '0');
    }
    return hex;
  }

  /** Largeur d'un texte en points. */
  measure(text: string, size: number): number {
    let total = 0;
    for (const char of text) {
      total += this.widths[this.glyph(char)] ?? 0;
    }
    return (total * size) / 1000;
  }
}

function readCmap(view: DataView, cmap: number): ReadonlyMap<number, number> {
  const subtables = view.getUint16(cmap + 2);
  let best = -1;
  for (let i = 0; i < subtables; i++) {
    const platform = view.getUint16(cmap + 4 + i * 8);
    const encoding = view.getUint16(cmap + 6 + i * 8);
    const offset = cmap + view.getUint32(cmap + 8 + i * 8);
    const format = view.getUint16(offset);
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    if (unicode && (format === 4 || format === 12) && (best < 0 || format === 12)) {
      best = offset;
    }
  }
  if (best < 0) {
    throw new Error('Police illisible : aucune table de caractères Unicode.');
  }
  const map = new Map<number, number>();
  if (view.getUint16(best) === 12) {
    const groups = view.getUint32(best + 12);
    for (let i = 0; i < groups; i++) {
      const at = best + 16 + i * 12;
      const first = view.getUint32(at);
      const last = view.getUint32(at + 4);
      const start = view.getUint32(at + 8);
      for (let c = first; c <= last; c++) {
        map.set(c, start + c - first);
      }
    }
    return map;
  }
  const segments = view.getUint16(best + 6) / 2;
  const ends = best + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const ranges = deltas + segments * 2;
  for (let s = 0; s < segments; s++) {
    const end = view.getUint16(ends + s * 2);
    const start = view.getUint16(starts + s * 2);
    const delta = view.getInt16(deltas + s * 2);
    const rangeAt = ranges + s * 2;
    const range = view.getUint16(rangeAt);
    for (let c = start; c <= end && c !== 0xffff; c++) {
      const raw = range === 0 ? c : view.getUint16(rangeAt + range + (c - start) * 2);
      const gid = range !== 0 && raw === 0 ? 0 : (raw + delta) & 0xffff;
      if (gid !== 0) {
        map.set(c, gid);
      }
    }
  }
  return map;
}

/** Décode un texte base64 en octets (les polices sont livrées sous cette forme). */
export function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}
