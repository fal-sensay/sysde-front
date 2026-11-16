import { HttpErrorResponse } from '@angular/common/http';

import { ApiError, toApiError } from './api-error';

describe('toApiError', () => {
  it('traduit un statut connu', () => {
    const error = toApiError(new HttpErrorResponse({ status: 404 }));
    expect(error.status).toBe(404);
    expect(error.message).toContain('introuvable');
  });

  it('signale un serveur injoignable', () => {
    expect(toApiError(new HttpErrorResponse({ status: 0 })).message).toContain('injoignable');
  });

  it('regroupe les erreurs 5xx', () => {
    expect(toApiError(new HttpErrorResponse({ status: 503 })).message).toContain('serveur');
  });

  it('garde le message du back pour une erreur 4xx', () => {
    const error = toApiError(
      new HttpErrorResponse({
        status: 401,
        error: { code: 'IDENTIFIANTS_INVALIDES', message: 'Matricule ou mot de passe incorrect.' },
      }),
    );
    expect(error.status).toBe(401);
    expect(error.message).toBe('Matricule ou mot de passe incorrect.');
  });

  it("ignore le corps d'une erreur 500 et un message absent", () => {
    expect(
      toApiError(new HttpErrorResponse({ status: 500, error: { message: 'trace interne' } }))
        .message,
    ).toContain('serveur');
    expect(toApiError(new HttpErrorResponse({ status: 409, error: {} })).message).toContain(
      'conflit',
    );
  });

  it('laisse passer une ApiError et enveloppe le reste', () => {
    const original = new ApiError(409, 'conflit');
    expect(toApiError(original)).toBe(original);
    expect(toApiError(new Error('x'))).toBeInstanceOf(ApiError);
  });
});
