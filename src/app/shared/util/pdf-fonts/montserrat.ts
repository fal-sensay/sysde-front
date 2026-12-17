import type { PdfFonts } from '../pdf';
import { TtfFont, fromBase64 } from '../pdf-ttf';

/** Montserrat (la police de l'application) pour un PDF ; chargée à la demande, elle pèse une centaine de Ko. */
export async function loadMontserrat(): Promise<PdfFonts> {
  const [regular, bold] = await Promise.all([
    import('./montserrat-regular'),
    import('./montserrat-bold'),
  ]);
  return {
    regular: TtfFont.parse('Montserrat-Regular', fromBase64(regular.MONTSERRAT_REGULAR_BASE64)),
    bold: TtfFont.parse('Montserrat-Bold', fromBase64(bold.MONTSERRAT_BOLD_BASE64)),
  };
}
