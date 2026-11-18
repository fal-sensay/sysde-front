import { HttpClient, HttpEventType } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, filter, map, of, type OperatorFunction } from 'rxjs';

import { APP_CONFIG } from '@core/config/app-config';

import type { ToastTone } from './toast.service';

/** Notification telle que le back la renvoie (`GET /notifications`) : le destinataire est déduit du jeton. */
export interface NotificationDto {
  readonly id: string;
  readonly title: string;
  readonly message: string;
  readonly tone: ToastTone;
  readonly createdAt: string;
  readonly read: boolean;
}

/** Accès aux notifications ; deux implémentations interchangeables selon `useDemoData`. */
@Injectable({
  providedIn: 'root',
  useFactory: () =>
    inject(APP_CONFIG, { optional: true })?.useDemoData === false
      ? new HttpNotificationsApi()
      : new DemoNotificationsApi(),
})
export abstract class NotificationsApi {
  /**
   * `true` : les notifications sont **créées par le serveur** (effet d'une action) ; le front ne fait que les lire.
   * `false` (démo) : le front les fabrique et les garde dans le navigateur.
   */
  abstract readonly remote: boolean;
  /** Les 50 dernières, la plus récente d'abord. */
  abstract list(): Observable<readonly NotificationDto[]>;
  /**
   * Flux temps réel des nouvelles notifications (SSE, `GET /notifications/flux`). Le serveur le ferme au bout de quelques
   * minutes : l'observable se **termine** alors, à l'appelant de se reconnecter (avec un jeton à jour).
   */
  abstract stream(): Observable<NotificationDto>;
  abstract markRead(id: string): Observable<void>;
  abstract markAllRead(): Observable<void>;
}

/** `GET /notifications`, `POST /notifications/{id}/lue`, `POST /notifications/lues`. */
export class HttpNotificationsApi extends NotificationsApi {
  readonly remote = true;
  private readonly http = inject(HttpClient);

  list(): Observable<readonly NotificationDto[]> {
    return this.http.get<readonly NotificationDto[]>('/notifications');
  }

  stream(): Observable<NotificationDto> {
    // Le flux passe par HttpClient (jeton, renouvellement sur 401, adresse de l'API) : le texte reçu arrive par morceaux.
    return this.http
      .get('/notifications/flux', {
        responseType: 'text',
        observe: 'events',
        reportProgress: true,
        headers: { Accept: 'text/event-stream' },
      })
      .pipe(
        filter((event) => event.type === HttpEventType.DownloadProgress),
        map((event) => (event as { partialText?: string }).partialText ?? ''),
        parseNotifications(),
      );
  }

  markRead(id: string): Observable<void> {
    return this.http.post<void>(`/notifications/${encodeURIComponent(id)}/lue`, {});
  }

  markAllRead(): Observable<void> {
    return this.http.post<void>('/notifications/lues', {});
  }
}

/**
 * Texte SSE cumulé → notifications. Seules les trames complètes (finies par une ligne vide) sont lues ; les commentaires
 * (battement de cœur) et les événements d'un autre nom sont ignorés.
 */
export function parseNotifications(): OperatorFunction<string, NotificationDto> {
  return (source) =>
    new Observable<NotificationDto>((subscriber) => {
      let offset = 0;
      return source.subscribe({
        next: (text) => {
          const normalized = text.replace(/\r\n/g, '\n');
          const end = normalized.lastIndexOf('\n\n');
          if (end < offset) {
            return;
          }
          const frames = normalized.slice(offset, end).split('\n\n');
          offset = end + 2;
          for (const frame of frames) {
            let event = 'message';
            const data: string[] = [];
            for (const line of frame.split('\n')) {
              if (line.startsWith('event:')) {
                event = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                data.push(line.slice(5).trimStart());
              }
            }
            if (event === 'notification' && data.length > 0) {
              try {
                subscriber.next(JSON.parse(data.join('\n')) as NotificationDto);
              } catch {
                // Trame illisible : ignorée.
              }
            }
          }
        },
        error: (e: unknown) => subscriber.error(e),
        complete: () => subscriber.complete(),
      });
    });
}

/** Démo : rien à lire ni à marquer côté serveur ; le service garde tout dans le navigateur. */
export class DemoNotificationsApi extends NotificationsApi {
  readonly remote = false;

  list(): Observable<readonly NotificationDto[]> {
    return of([]);
  }

  stream(): Observable<NotificationDto> {
    return EMPTY;
  }

  markRead(): Observable<void> {
    return of(undefined);
  }

  markAllRead(): Observable<void> {
    return of(undefined);
  }
}
