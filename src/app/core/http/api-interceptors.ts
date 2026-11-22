import type { HttpInterceptorFn } from '@angular/common/http';

import { authInterceptor } from '@core/auth/auth.interceptor';

import { apiUrlInterceptor } from './api-url.interceptor';
import { httpErrorInterceptor } from './http-error.interceptor';

/**
 * Chaîne des intercepteurs de l'API, de l'extérieur vers l'intérieur. **L'ordre compte** : une réponse en erreur remonte
 * dans l'ordre inverse. `authInterceptor` doit donc être placé **après** `httpErrorInterceptor`, pour voir l'erreur HTTP
 * brute (401) avant qu'elle ne devienne une `ApiError` au message lisible. Dans l'ordre inverse, aucun 401 n'était reconnu :
 * ni renouvellement, ni retour à la connexion, l'utilisateur restait sur des pages vides (rules/session-expiree.md).
 */
export const API_INTERCEPTORS: HttpInterceptorFn[] = [
  apiUrlInterceptor,
  httpErrorInterceptor,
  authInterceptor,
];
