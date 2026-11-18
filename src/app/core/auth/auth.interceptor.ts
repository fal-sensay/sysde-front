import { HttpErrorResponse, type HttpInterceptorFn, type HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';

import { AuthService } from './auth.service';

/** Connexion, rafraîchissement et déconnexion portent leurs propres justificatifs (ou n'en ont pas besoin). */
const isAuthCall = (req: HttpRequest<unknown>): boolean =>
  /\/auth\/(login|refresh|logout)\b/.test(req.url);

const withToken = (req: HttpRequest<unknown>, token: string | undefined): HttpRequest<unknown> =>
  token && !/\/auth\/(login|refresh)\b/.test(req.url)
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;

/**
 * Joint le jeton aux appels API. Sur un 401 (jeton d'accès expiré), renouvelle la session avec le jeton de rafraîchissement et
 * rejoue l'appel une seule fois ; si le renouvellement échoue, ou s'il n'y a pas de jeton de rafraîchissement, ferme la session.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);

  const sent = auth.session()?.token;
  return next(withToken(req, sent)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || isAuthCall(req)) {
        return throwError(() => error);
      }
      // La session a déjà été renouvelée entre-temps par un autre appel : on rejoue avec le jeton courant.
      const current = auth.session()?.token;
      if (current && current !== sent) {
        return next(withToken(req, current));
      }
      if (!auth.canRefresh()) {
        auth.logout();
        return throwError(() => error);
      }
      return auth.refresh().pipe(
        catchError(() => {
          auth.logout();
          return throwError(() => error);
        }),
        switchMap((session) => next(withToken(req, session.token))),
      );
    }),
  );
};
