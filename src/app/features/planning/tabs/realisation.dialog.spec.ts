import { DIALOG_DATA } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@core/http/api-error';

import { RealisationApi } from '../data/realisation.api';
import { RealisationDialog, type RealisationDialogData } from './realisation.dialog';

const data: RealisationDialogData = {
  who: 'Kra Estelle',
  activity: {
    lineId: 'l1',
    realisationId: 'r1',
    spontaneous: false,
    activityId: 'a1',
    activity: 'Contrôle de saignée',
    category: 'VISITE',
    plannedOn: '2026-03-04',
    plannedEnd: '2026-03-04',
    state: 'REALISEE',
    anomaly: 'SANS_GEO',
    hasPosition: false,
    photoCount: 2,
    presentCount: 1,
  },
};

describe('RealisationDialog', () => {
  it('montre la fiche, les participants et les photos, et libère les images à la fermeture', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const api: Partial<RealisationApi> = {
      detail: () =>
        of({
          id: 'r1',
          status: 'TERMINEE' as const,
          startedAt: '2026-03-04T08:00:00Z',
          endedAt: '2026-03-04T08:45:00Z',
          receivedAt: '2026-03-04T17:00:00Z',
          observations: 'Parcelle propre',
          attendance: [{ participantId: 'p1', day: '2026-03-04', present: true }],
          evaluations: [],
          appreciations: [],
          people: [{ id: 'p1', lastName: 'KOFFI', firstName: 'Yao' }],
        }),
      criteria: () => of([]),
      photos: () => of([{ id: 'ph1' }, { id: 'ph2' }]),
      photo: (_, id) =>
        id === 'ph1' ? of(new Blob()) : throwError(() => new ApiError(500, 'Erreur')),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: DIALOG_DATA, useValue: data },
        { provide: RealisationApi, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(RealisationDialog);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const text = root.textContent ?? '';

    expect(text).toContain('Kra Estelle · 04/03/2026');
    expect(text).toContain("Aucune position n'a été relevée");
    expect(text).toContain('45 min');
    expect(text).toContain('Parcelle propre');
    expect(text).toContain('KOFFI Yao');
    expect(text).toContain('Photo indisponible');
    expect(root.querySelectorAll('img')).toHaveLength(1);

    fixture.destroy();
    expect(revoke).toHaveBeenCalledWith('blob:photo');
    create.mockRestore();
    revoke.mockRestore();
  });

  const visit = (reportStatus: 'AUCUN' | 'PDF_ATTENDU' | 'DISPONIBLE') => ({
    ...data,
    activity: { ...data.activity, reportStatus },
  });

  const render = async (dialogData: RealisationDialogData, over: Partial<RealisationApi>) => {
    const api: Partial<RealisationApi> = {
      detail: () =>
        of({
          id: 'r1',
          status: 'TERMINEE' as const,
          startedAt: '2026-03-04T08:00:00Z',
          receivedAt: '2026-03-04T17:00:00Z',
          attendance: [],
          evaluations: [],
          appreciations: [],
          people: [],
        }),
      criteria: () => of([]),
      photos: () => of([]),
      ...over,
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: DIALOG_DATA, useValue: dialogData },
        { provide: RealisationApi, useValue: api },
      ],
    });
    const fixture = TestBed.createComponent(RealisationDialog);
    await fixture.whenStable();
    return fixture;
  };

  const report = {
    number: 'SAPH-CO-00001-260304-0800',
    version: 2,
    establishedAt: '2026-03-04T08:45:00Z',
    receivedAt: '2026-03-04T17:00:00Z',
    hasPdf: true,
    controllerSigned: false,
    content: { planter: { present: false, representativeName: 'KOFFI Yao' }, controller: {} },
  };

  it('propose de voir et de télécharger le rapport reçu, et libère le PDF à la fermeture', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pdf');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const reportPdf = vi.fn(() => of(new Blob()));
    const fixture = await render(visit('DISPONIBLE'), { report: () => of(report), reportPdf });
    const root = fixture.nativeElement as HTMLElement;
    const text = root.textContent ?? '';

    expect(text).toContain('SAPH-CO-00001-260304-0800 · version 2');
    expect(text).toContain('Représenté par KOFFI Yao');
    expect(text).toContain('Sans visa');
    expect(reportPdf).toHaveBeenCalledWith('r1', 2);
    const links = [...root.querySelectorAll<HTMLAnchorElement>('a[href="blob:pdf"]')];
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Voir le rapport', 'Télécharger']);
    expect(links[1].getAttribute('download')).toBe('SAPH-CO-00001-260304-0800-v2.pdf');

    fixture.destroy();
    expect(revoke).toHaveBeenCalledWith('blob:pdf');
    create.mockRestore();
    revoke.mockRestore();
  });

  it('attend le PDF sans le demander, et ne demande rien quand il n’y a pas de rapport', async () => {
    const reportPdf = vi.fn(() => of(new Blob()));
    const waiting = await render(visit('PDF_ATTENDU'), {
      report: () => of({ ...report, hasPdf: false }),
      reportPdf,
    });
    expect((waiting.nativeElement as HTMLElement).textContent).toContain('pas encore arrivé');
    expect(reportPdf).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    const ask = vi.fn(() => of(report));
    const none = await render(visit('AUCUN'), { report: ask });
    expect((none.nativeElement as HTMLElement).textContent).toContain('Aucun rapport reçu');
    expect(ask).not.toHaveBeenCalled();
  });
});
