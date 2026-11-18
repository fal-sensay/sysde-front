import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { of, type Observable } from 'rxjs';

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

  markRead(id: string): Observable<void> {
    return this.http.post<void>(`/notifications/${encodeURIComponent(id)}/lue`, {});
  }

  markAllRead(): Observable<void> {
    return this.http.post<void>('/notifications/lues', {});
  }
}

/** Démo : rien à lire ni à marquer côté serveur ; le service garde tout dans le navigateur. */
export class DemoNotificationsApi extends NotificationsApi {
  readonly remote = false;

  list(): Observable<readonly NotificationDto[]> {
    return of([]);
  }

  markRead(): Observable<void> {
    return of(undefined);
  }

  markAllRead(): Observable<void> {
    return of(undefined);
  }
}
