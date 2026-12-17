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
  planterText,
  positionText,
  visaText,
} from '../data/realisation.detail';
import type {
  Criterion,
  RealisationDetail,
  TrackedActivity,
  VisitReport,
} from '../data/realisation.models';
import {
  ANOMALY_EXPLANATION,
  STATE_VIEW,
  anomalyView,
  dateText,
  placeText,
} from '../data/realisation.rules';
import { formatDate } from '@shared/util/format';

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
        <section class="figures" aria-label="Chiffres clés">
          <div class="figure">
            <span class="label">Début</span>
            <strong class="num">{{ dateTime(d.startedAt) }}</strong>
          </div>
          <div class="figure">
            <span class="label">Fin</span>
            <strong class="num">{{ d.endedAt ? dateTime(d.endedAt) : '—' }}</strong>
          </div>
        </section>

        <section class="block" aria-label="Informations">
          <h3>Informations</h3>
          <dl>
            <div>
              <dt>Lieu</dt>
              <dd>{{ place }}</dd>
            </div>
            @if (data.activity.plantationName) {
              <div>
                <dt>Plantation</dt>
                <dd>{{ data.activity.plantationName }}</dd>
              </div>
            }
            <div>
              <dt>Durée</dt>
              <dd class="num">{{ duration() }}</dd>
            </div>
            <div>
              <dt>Position</dt>
              <dd class="num">{{ position() }}</dd>
            </div>
            <div>
              <dt>Reçue le</dt>
              <dd class="num">{{ dateTime(d.receivedAt) }}</dd>
            </div>
          </dl>
        </section>

        @if (data.activity.reportStatus; as status) {
          <section class="block" aria-label="Rapport de visite">
            <h3>Rapport de visite</h3>
            @if (status === 'AUCUN') {
              <p class="muted">Aucun rapport reçu pour cette visite.</p>
            } @else if (reportError()) {
              <p class="muted" role="alert">{{ reportError() }}</p>
            } @else if (report(); as r) {
              <dl>
                <div>
                  <dt>Numéro</dt>
                  <dd class="num">
                    {{ r.number }}{{ r.version > 1 ? ' · version ' + r.version : '' }}
                  </dd>
                </div>
                <div>
                  <dt>Établi le</dt>
                  <dd class="num">{{ dateTime(r.establishedAt) }}</dd>
                </div>
                <div>
                  <dt>Planteur</dt>
                  <dd>{{ planter(r) }}</dd>
                </div>
                <div>
                  <dt>Visa du contrôleur</dt>
                  <dd>
                    @if (r.controllerSigned) {
                      {{ visa(r) }}
                    } @else {
                      <ui-status-pill tone="amber">{{ visa(r) }}</ui-status-pill>
                    }
                  </dd>
                </div>
                @if (r.content.nextVisitOn; as next) {
                  <div>
                    <dt>Prochaine visite</dt>
                    <dd class="num">{{ date(next) }}</dd>
                  </div>
                }
              </dl>
              @if (!r.hasPdf) {
                <p class="muted">Le PDF n’est pas encore arrivé de la tablette.</p>
              } @else if (pdfError()) {
                <p class="muted" role="alert">{{ pdfError() }}</p>
              } @else if (pdfUrl()) {
                <div class="actions">
                  <a ui-button variant="primary" [href]="pdfUrl()" target="_blank" rel="noopener">
                    Voir le rapport
                  </a>
                  <a ui-button [href]="pdfUrl()" [download]="r.number + '-v' + r.version + '.pdf'">
                    Télécharger
                  </a>
                </div>
              } @else {
                <p class="muted" aria-busy="true">Chargement du PDF…</p>
              }
            } @else {
              <p class="muted" aria-busy="true">Chargement du rapport…</p>
            }
          </section>
        }

        <section class="block" aria-label="Observations">
          <h3>Observations</h3>
          <p class="text">{{ d.observations || 'Aucune observation.' }}</p>
          @if (d.report) {
            <h4>Rapport</h4>
            <p class="text">{{ d.report }}</p>
          }
        </section>

        @if (participants().length) {
          <section class="block" aria-label="Participants">
            <h3>Participants ({{ participants().length }})</h3>
            <ul class="people">
              @for (p of participants(); track p.id) {
                <li>
                  <div class="line head">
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
          </section>
        }

        <section class="block" aria-label="Photos">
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
        </section>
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
    .pills {
      margin-bottom: 4px;
    }
    .num {
      font-variant-numeric: tabular-nums;
    }
    .label {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ink-500);
    }
    .figures {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px 16px;
      margin: 16px 0;
      padding: 14px 18px;
      border: 1px solid var(--green-100);
      border-radius: var(--radius-xl);
      background: var(--green-50);
    }
    .figure {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .figure strong {
      font-size: 14px;
      font-weight: 700;
      white-space: nowrap;
    }
    .block {
      margin-bottom: 16px;
      padding: 16px 18px;
      border: 1px solid var(--line);
      border-radius: var(--radius-xl);
      background: var(--paper);
    }
    h3 {
      margin: 0 0 10px;
      font-size: 14px;
      font-weight: 700;
    }
    h4 {
      margin: 14px 0 6px;
      font-size: 13px;
      font-weight: 600;
    }
    dl {
      margin: 0;
    }
    dl > div {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      padding: 9px 0;
      border-bottom: 1px solid var(--neutral-100);
      font-size: 13px;
    }
    dl > div:last-child {
      border-bottom: 0;
    }
    dt {
      flex: none;
      color: var(--ink-500);
    }
    dd {
      margin: 0;
      font-weight: 600;
      text-align: right;
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 14px;
    }
    .text {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      white-space: pre-line;
    }
    .head {
      justify-content: space-between;
    }
    .muted {
      margin: 0;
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
      border-bottom: 1px solid var(--neutral-100);
    }
    .people li:first-child {
      padding-top: 0;
    }
    .people li:last-child {
      padding-bottom: 0;
      border-bottom: 0;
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
  protected readonly date = formatDate;
  protected readonly planter = planterText;
  protected readonly visa = visaText;

  protected readonly detail = signal<RealisationDetail | null>(null);
  private readonly criteria = signal<readonly Criterion[]>([]);
  protected readonly error = signal('');
  protected readonly photos = signal<readonly PhotoView[]>([]);
  protected readonly photosLoaded = signal(false);
  protected readonly photosError = signal('');
  protected readonly enlarged = signal('');
  protected readonly report = signal<VisitReport | null>(null);
  protected readonly reportError = signal('');
  protected readonly pdfUrl = signal('');
  protected readonly pdfError = signal('');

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
          this.loadReport(id);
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

  private loadReport(id: string): void {
    const status = this.data.activity.reportStatus;
    if (!status || status === 'AUCUN') {
      return;
    }
    this.reportError.set('');
    this.api
      .report(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (report) => {
          this.report.set(report);
          if (report.hasPdf) {
            this.loadPdf(id, report.version);
          }
        },
        error: (e: unknown) => this.reportError.set(toApiError(e).message),
      });
  }

  /** Chargé d'avance (2 Mio au plus) : les deux liens agissent alors au premier clic. */
  private loadPdf(id: string, version: number): void {
    this.pdfError.set('');
    this.api
      .reportPdf(id, version)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          // Type imposé : quoi que contienne le fichier, il n'est jamais lu comme une page.
          const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
          this.urls.push(url);
          this.pdfUrl.set(url);
        },
        error: (e: unknown) => this.pdfError.set(toApiError(e).message),
      });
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
