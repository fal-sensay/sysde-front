import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, of } from 'rxjs';

import { toApiError } from '@core/http/api-error';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';

import { RealisationApi } from '../data/realisation.api';
import {
  durationText,
  formatDateTime,
  participantViews,
  positionText,
} from '../data/realisation.detail';
import type { Criterion, RealisationDetail, TrackedActivity } from '../data/realisation.models';
import {
  ANOMALY_EXPLANATION,
  STATE_VIEW,
  anomalyView,
  dateText,
  placeText,
} from '../data/realisation.rules';

export interface RealisationDialogData {
  readonly activity: TrackedActivity;
  /** Nom du technicien. */
  readonly who: string;
}

interface PhotoView {
  readonly id: string;
  /** URL locale de l'image ; vide tant qu'elle charge. */
  readonly url: string;
  readonly failed: boolean;
}

/** Fiche d'une réalisation : ce que le mobile a envoyé, en consultation seule. */
@Component({
  selector: 'sysde-realisation-dialog',
  imports: [ButtonComponent, DialogShellComponent, StatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell [title]="data.activity.activity" [subtitle]="subtitle">
      <div class="pills">
        <ui-status-pill [tone]="state.tone">{{ state.label }}</ui-status-pill>
        @if (data.activity.anomaly) {
          <ui-status-pill tone="amber">{{ anomaly.label }}</ui-status-pill>
        }
      </div>
      @if (data.activity.anomaly; as code) {
        <p class="notice" role="status">{{ explanations[code] }}</p>
      }

      @if (error()) {
        <div class="failure" role="alert">
          <p>{{ error() }}</p>
          <button ui-button type="button" (click)="load()">Réessayer</button>
        </div>
      } @else if (detail(); as d) {
        <dl>
          <dt>Lieu</dt>
          <dd>{{ place }}</dd>
          @if (data.activity.plantationName) {
            <dt>Plantation</dt>
            <dd>{{ data.activity.plantationName }}</dd>
          }
          <dt>Début</dt>
          <dd>{{ dateTime(d.startedAt) }}</dd>
          <dt>Fin</dt>
          <dd>{{ d.endedAt ? dateTime(d.endedAt) : '—' }}</dd>
          <dt>Durée</dt>
          <dd>{{ duration() }}</dd>
          <dt>Position</dt>
          <dd>{{ position() }}</dd>
          <dt>Reçue le</dt>
          <dd>{{ dateTime(d.receivedAt) }}</dd>
        </dl>

        <h3>Observations</h3>
        <p class="text">{{ d.observations || 'Aucune observation.' }}</p>
        @if (d.report) {
          <h3>Rapport</h3>
          <p class="text">{{ d.report }}</p>
        }

        @if (participants().length) {
          <h3>Participants ({{ participants().length }})</h3>
          <ul class="people">
            @for (p of participants(); track p.id) {
              <li>
                <div class="line">
                  <strong>{{ p.name }}</strong>
                  <span class="muted">{{ p.village }}</span>
                </div>
                <div class="line">
                  @if (p.presence) {
                    <ui-status-pill [tone]="p.absent ? 'red' : 'green'">{{
                      p.presence
                    }}</ui-status-pill>
                  }
                  @if (p.verdict) {
                    <ui-status-pill [tone]="p.nonCompliant ? 'amber' : 'green'">{{
                      p.verdict
                    }}</ui-status-pill>
                  }
                </div>
                @if (p.grades.length) {
                  <p class="muted">
                    @for (g of p.grades; track g.criterion; let last = $last) {
                      {{ g.criterion }} : {{ g.level }}{{ last ? '' : ' · ' }}
                    }
                  </p>
                }
                @if (p.comment) {
                  <p class="text">{{ p.comment }}</p>
                }
              </li>
            }
          </ul>
        }

        <h3>Photos</h3>
        @if (photosError()) {
          <p class="muted">{{ photosError() }}</p>
        } @else if (!photosLoaded()) {
          <p class="muted" aria-busy="true">Chargement des photos…</p>
        } @else if (!photos().length) {
          <p class="muted">Aucune photo reçue.</p>
        } @else {
          <ul class="photos">
            @for (photo of photos(); track photo.id; let i = $index) {
              <li [class.large]="enlarged() === photo.id">
                @if (photo.url) {
                  <button
                    type="button"
                    [attr.aria-pressed]="enlarged() === photo.id"
                    [attr.aria-label]="'Agrandir ou réduire la photo ' + (i + 1)"
                    (click)="toggle(photo.id)"
                  >
                    <img [src]="photo.url" [alt]="'Photo ' + (i + 1) + ' de l’activité'" />
                  </button>
                } @else {
                  <span class="muted">{{
                    photo.failed ? 'Photo indisponible' : 'Chargement…'
                  }}</span>
                }
              </li>
            }
          </ul>
        }
      } @else {
        <p class="muted" aria-busy="true">Chargement de la fiche…</p>
      }
      <div dialogActions>
        <button ui-button type="button" (click)="close()">Fermer</button>
      </div>
    </ui-dialog-shell>
  `,
  styles: `
    .pills,
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .notice {
      margin-top: 12px;
      padding: 12px 14px;
      border-radius: var(--radius-md);
      background: var(--amber-100);
      color: var(--amber-700);
      font-size: 13px;
    }
    .failure {
      margin-top: 16px;
      color: var(--red-700);
    }
    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 8px 20px;
      margin: 16px 0 0;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }
    dt {
      color: var(--ink-500);
    }
    dd {
      margin: 0;
    }
    h3 {
      margin: 22px 0 8px;
      font-size: 14px;
      font-weight: 600;
    }
    .text {
      font-size: 13px;
      white-space: pre-line;
    }
    .muted {
      font-size: 13px;
      color: var(--ink-500);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .people strong {
      font-size: 14px;
      font-weight: 600;
    }
    .people li {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px 0;
      border-bottom: 1px solid var(--line);
    }
    .photos {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 10px;
    }
    .photos li.large {
      grid-column: 1 / -1;
    }
    .photos button {
      display: block;
      width: 100%;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      background: none;
      overflow: hidden;
      cursor: zoom-in;
    }
    .photos .large button {
      cursor: zoom-out;
    }
    .photos button:focus-visible {
      outline: 2px solid var(--spark-green);
      outline-offset: 2px;
    }
    img {
      display: block;
      width: 100%;
      height: 120px;
      object-fit: cover;
    }
    .large img {
      height: auto;
    }
  `,
})
export class RealisationDialog {
  protected readonly data = inject<RealisationDialogData>(DIALOG_DATA);
  private readonly api = inject(RealisationApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ref = inject(DialogRef, { optional: true });
  private readonly urls: string[] = [];

  protected readonly subtitle = [this.data.who, dateText(this.data.activity)]
    .filter(Boolean)
    .join(' · ');
  protected readonly state = STATE_VIEW[this.data.activity.state];
  protected readonly anomaly = anomalyView(this.data.activity);
  protected readonly explanations = ANOMALY_EXPLANATION;
  protected readonly place = placeText(this.data.activity);
  protected readonly dateTime = formatDateTime;

  protected readonly detail = signal<RealisationDetail | null>(null);
  private readonly criteria = signal<readonly Criterion[]>([]);
  protected readonly error = signal('');
  protected readonly photos = signal<readonly PhotoView[]>([]);
  protected readonly photosLoaded = signal(false);
  protected readonly photosError = signal('');
  protected readonly enlarged = signal('');

  protected readonly participants = computed(() => {
    const detail = this.detail();
    return detail ? participantViews(detail, this.criteria()) : [];
  });
  protected readonly duration = computed(() => {
    const d = this.detail();
    return d ? durationText(d.startedAt, d.endedAt) : '';
  });
  protected readonly position = computed(() => {
    const d = this.detail();
    return d ? positionText(d) : '';
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.urls.forEach((url) => URL.revokeObjectURL(url)));
    this.load();
  }

  protected load(): void {
    const id = this.data.activity.realisationId;
    if (!id) {
      this.error.set("Rien n'a encore été reçu pour cette activité.");
      return;
    }
    this.error.set('');
    forkJoin({
      detail: this.api.detail(id),
      // Sans les libellés, les codes des critères restent lisibles.
      criteria: this.api.criteria().pipe(catchError(() => of<readonly Criterion[]>([]))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ detail, criteria }) => {
          this.criteria.set(criteria);
          this.detail.set(detail);
          this.loadPhotos(id);
        },
        error: (e: unknown) => this.error.set(toApiError(e).message),
      });
  }

  protected close(): void {
    this.ref?.close();
  }

  protected toggle(photoId: string): void {
    this.enlarged.update((current) => (current === photoId ? '' : photoId));
  }

  private loadPhotos(id: string): void {
    this.photosError.set('');
    this.api
      .photos(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (photos) => {
          this.photos.set(photos.map((p) => ({ id: p.id, url: '', failed: false })));
          this.photosLoaded.set(true);
          photos.forEach((p) => this.loadPhoto(id, p.id));
        },
        error: (e: unknown) => this.photosError.set(toApiError(e).message),
      });
  }

  private loadPhoto(id: string, photoId: string): void {
    const patch = (change: Partial<PhotoView>): void =>
      this.photos.update((all) => all.map((p) => (p.id === photoId ? { ...p, ...change } : p)));
    this.api
      .photo(id, photoId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          this.urls.push(url);
          patch({ url });
        },
        error: () => patch({ failed: true }),
      });
  }
}
