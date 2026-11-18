import type { DestroyRef } from '@angular/core';
import { signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, switchMap, tap } from 'rxjs';

import { toApiError } from '@core/http/api-error';
import type { ToastService } from '@core/notifications/toast.service';

import type { UsersResource } from '../data/settings.api';
import type { User, UserQuery } from '../data/settings.models';

/**
 * Une page de comptes pour un tableau piloté par le serveur : lignes, total, et rechargement de la dernière demande.
 * Une demande plus récente annule la précédente (on frappe plus vite que le serveur ne répond). Les comptes lus sont aussi
 * remis à `onLoaded` (le store les garde pour retrouver un nom, contrôler un doublon…).
 * À construire dans un contexte d'injection (le `ToastService` et le `DestroyRef` y sont passés par l'appelant).
 */
export class UsersListing {
  private readonly _rows = signal<readonly User[]>([]);
  private readonly _total = signal(0);
  private readonly _initialLoading = signal(true);
  private readonly requests = new Subject<UserQuery>();
  private last: UserQuery | null = null;

  readonly rows = this._rows.asReadonly();
  readonly total = this._total.asReadonly();
  /** Vrai jusqu'à la première réponse : ensuite le tableau reste affiché pendant les rechargements. */
  readonly initialLoading = this._initialLoading.asReadonly();

  constructor(
    private readonly api: UsersResource,
    private readonly toast: ToastService,
    destroyRef: DestroyRef,
    private readonly onLoaded: (users: readonly User[]) => void = () => undefined,
  ) {
    this.requests
      .pipe(
        switchMap((query) =>
          this.api.search(query).pipe(
            tap((page) => {
              this._rows.set(page.items);
              this._total.set(page.total);
              this._initialLoading.set(false);
              this.onLoaded(page.items);
            }),
            catchError((error: unknown) => {
              this._initialLoading.set(false);
              this.toast.show(toApiError(error).message, 'error');
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe();
  }

  load(query: UserQuery): void {
    this.last = query;
    this.requests.next(query);
  }

  /** Relit la page affichée (après une création ou une modification). */
  reload(): void {
    if (this.last) {
      this.requests.next(this.last);
    }
  }
}
