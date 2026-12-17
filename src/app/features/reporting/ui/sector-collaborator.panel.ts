import { Dialog, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';

import { IconComponent } from '@shared/ui/icon/icon.component';
import { formatDate } from '@shared/util/format';

import {
  RealisationDialog,
  type RealisationDialogData,
} from '../../planning/tabs/realisation.dialog';
import type { TrackedActivity } from '../../planning/data/realisation.models';
import { placeText } from '../../planning/data/realisation.rules';
import { lateText, tabsOf, type Follow } from '../data/sector-realisation';

export interface SectorCollaboratorPanelData {
  /** Les collaborateurs dans l'ordre du tableau, pour passer au précédent ou au suivant. */
  readonly follows: readonly Follow[];
  readonly index: number;
  /** Date du jour (aaaa-mm-jj). */
  readonly today: string;
  /** Libellé du poste d'un code (« MO » devient « Moniteur »). */
  readonly posteLabel: (code: string) => string;
}

type View = 'done' | 'late';

const MONTHS = [
  'JANV',
  'FÉVR',
  'MARS',
  'AVR',
  'MAI',
  'JUIN',
  'JUIL',
  'AOÛT',
  'SEPT',
  'OCT',
  'NOV',
  'DÉC',
];

/**
 * Détail d'un collaborateur : une activité par onglet (PIS, Visite, GV…) et, dans chacun, les lignes déjà réalisées
 * ou, au choix, celles pour lesquelles il est en retard.
 */
@Component({
  selector: 'sysde-sector-collaborator-panel',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="head">
      <span class="avatar" aria-hidden="true">{{ initials() }}</span>
      <div class="who">
        <h2>{{ name() }}</h2>
        <p>{{ poste() }}{{ matricule() ? ' · ' + matricule() : '' }}</p>
      </div>
      <div class="step">
        <button
          type="button"
          class="ib"
          aria-label="Collaborateur précédent"
          [disabled]="index() === 0"
          (click)="move(-1)"
        >
          <ui-icon name="chevronLeft" />
        </button>
        <button
          type="button"
          class="ib"
          aria-label="Collaborateur suivant"
          [disabled]="index() === data.follows.length - 1"
          (click)="move(1)"
        >
          <ui-icon name="chevronRight" />
        </button>
        <button type="button" class="ib" aria-label="Fermer" (click)="close()">
          <ui-icon name="close" />
        </button>
      </div>
    </header>

    <div class="body">
      <p class="intro">Détails des activités transmises</p>
      <section class="grp" aria-label="Activités">
        <div class="grp-head">
          <h3>Activités</h3>

          <div class="seg" role="group" aria-label="Afficher">
            <button type="button" [class.on]="view() === 'done'" (click)="setView('done')">
              Réalisées · {{ totals().done }}
            </button>
            <button
              type="button"
              class="late"
              [class.on]="view() === 'late'"
              (click)="setView('late')"
            >
              En retard · {{ totals().late }}
            </button>
          </div>
        </div>

        @if (tabs().length) {
          <div class="tabs" role="tablist">
            @for (t of tabs(); track t.label; let i = $index) {
              <button
                type="button"
                role="tab"
                [title]="t.label"
                [attr.aria-selected]="i === current()"
                [class.on]="i === current()"
                [class.off]="view() === 'late' && !t.late.length"
                (click)="tab.set(i)"
              >
                {{ t.short }}
                <span class="c" [class.r]="view() === 'late'">
                  {{ view() === 'late' ? t.late.length : t.done.length }}
                </span>
              </button>
            }
          </div>
          @if (lines().length) {
            <ul class="lines">
              @for (a of lines(); track $index) {
                <li class="rl">
                  <span class="dt" [class.r]="view() === 'late'">
                    {{ day(a) }}<small>{{ month(a) }}</small>
                  </span>
                  <div class="tx">
                    <b>{{ title(a) }}</b>
                    <small>{{ sub(a) }}</small>
                  </div>
                  @if (view() === 'late') {
                    <span class="ret">{{ late(a) }}</span>
                  } @else if (a.realisationId) {
                    <button type="button" class="see" (click)="open(a)">Voir</button>
                  }
                </li>
              }
            </ul>
          } @else {
            <p class="empty">
              {{
                view() === 'late'
                  ? 'Aucune activité en retard.'
                  : 'Aucune activité réalisée pour le moment.'
              }}
            </p>
          }
        } @else {
          <p class="empty">Aucune activité au planning.</p>
        }
      </section>
    </div>
  `,
  styleUrl: './sector-collaborator.panel.scss',
})
export class SectorCollaboratorPanel {
  protected readonly data = inject<SectorCollaboratorPanelData>(DIALOG_DATA);
  private readonly ref = inject(DialogRef, { optional: true });
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  protected readonly index = signal(this.data.index);
  protected readonly view = signal<View>('done');
  /** Onglet choisi par l'utilisateur ; sans choix, le premier qui a des lignes dans la vue. */
  protected readonly tab = signal<number | null>(null);

  private readonly follow = computed(() => this.data.follows[this.index()]!);
  protected readonly name = computed(() =>
    `${this.follow().tech.lastName} ${this.follow().tech.firstName}`.trim(),
  );
  protected readonly poste = computed(() => this.data.posteLabel(this.follow().tech.profile));
  protected readonly matricule = computed(() => this.follow().tech.matricule ?? '');
  protected readonly initials = computed(() =>
    `${this.follow().tech.firstName[0] ?? ''}${this.follow().tech.lastName[0] ?? ''}`.toUpperCase(),
  );

  protected readonly tabs = computed(() => tabsOf(this.follow().activities));
  protected readonly totals = computed(() => ({
    done: this.tabs().reduce((n, t) => n + t.done.length, 0),
    late: this.tabs().reduce((n, t) => n + t.late.length, 0),
  }));
  protected readonly current = computed(() => {
    const tabs = this.tabs();
    const chosen = this.tab();
    if (chosen !== null && chosen < tabs.length) {
      return chosen;
    }
    const field = this.view() === 'late' ? 'late' : 'done';
    return Math.max(
      tabs.findIndex((t) => t[field].length > 0),
      0,
    );
  });
  protected readonly lines = computed(() => {
    const t = this.tabs()[this.current()];
    return (this.view() === 'late' ? t?.late : t?.done) ?? [];
  });

  protected setView(view: View): void {
    this.view.set(view);
    this.tab.set(null);
  }

  protected move(step: number): void {
    this.index.update((i) => i + step);
    this.tab.set(null);
  }

  protected day(a: TrackedActivity): string {
    return (this.dateOf(a) || '--').slice(8, 10);
  }

  protected month(a: TrackedActivity): string {
    return MONTHS[Number(this.dateOf(a).slice(5, 7)) - 1] ?? '';
  }

  /** Date de la réalisation ; pour un retard, la date prévue. */
  private dateOf(a: TrackedActivity): string {
    return (this.view() === 'late' ? a.plannedOn : (a.doneOn ?? a.plannedOn)) ?? '';
  }

  protected title(a: TrackedActivity): string {
    return a.plantationName ? `${a.activity} · ${a.plantationName}` : a.activity;
  }

  protected sub(a: TrackedActivity): string {
    const place = placeText(a);
    const where = place === '—' ? '' : place;
    const date = this.dateOf(a) ? formatDate(this.dateOf(a)) : '';
    return [where, this.view() === 'late' ? `Prévue le ${date}` : 'Rapport transmis']
      .filter(Boolean)
      .join(' · ');
  }

  protected late(a: TrackedActivity): string {
    return lateText(a, this.data.today);
  }

  protected open(activity: TrackedActivity): void {
    this.dialog.open<unknown, RealisationDialogData>(RealisationDialog, {
      data: { activity, who: this.name() },
      injector: this.injector,
      panelClass: 'ui-drawer-panel',
      width: 'min(520px, 100vw)',
      height: '100%',
      maxHeight: '100vh',
      backdropClass: 'ui-dialog-backdrop',
    });
  }

  protected close(): void {
    this.ref?.close();
  }
}
