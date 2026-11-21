import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, finalize, of, switchMap, tap } from 'rxjs';

import { toApiError } from '@core/http/api-error';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { IconComponent } from '@shared/ui/icon/icon.component';

import { ParticipantsApi } from '../data/participants.api';
import type { Invitee } from '../data/planning.models';

/** Nom affiché d'un invité : « KOUAME Jean ». */
export function inviteeName(person: Invitee): string {
  return `${person.lastName} ${person.firstName}`;
}

/**
 * Choix des participants invités à une activité planifiée : les invités retenus (pastilles), une recherche dans les
 * participants de l'opérateur et la création d'une personne qui n'existe pas encore. Le mobile les propose d'emblée dans
 * la liste de présence.
 */
@Component({
  selector: 'sysde-invitees-picker',
  imports: [ButtonComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="picker" aria-labelledby="invitees-title">
      <header class="head">
        <div>
          <h3 id="invitees-title" class="title">Participants invités</h3>
          <p class="sub" aria-live="polite">
            @if (invitees().length === 0) {
              Aucun invité : l’agent les ajoutera sur place.
            } @else {
              {{ invitees().length }} invité{{ invitees().length > 1 ? 's' : '' }} : proposés
              d’emblée dans la liste de présence.
            }
          </p>
        </div>
        @if (!locked()) {
          <button
            ui-button
            variant="secondary"
            type="button"
            [attr.aria-expanded]="open()"
            (click)="toggle()"
          >
            <ui-icon [name]="open() ? 'close' : 'plus'" />
            {{ open() ? 'Fermer' : 'Ajouter des invités' }}
          </button>
        }
      </header>

      @if (invitees().length > 0) {
        <ul class="chips" aria-label="Invités retenus">
          @for (person of invitees(); track person.id) {
            <li class="chip">
              <ui-icon name="user" />
              <span class="chip__name">{{ name(person) }}</span>
              @if (person.village) {
                <span class="chip__meta">{{ person.village }}</span>
              }
              @if (!locked()) {
                <button
                  type="button"
                  class="chip__remove"
                  [attr.aria-label]="'Retirer ' + name(person)"
                  (click)="remove(person)"
                >
                  <ui-icon name="close" />
                </button>
              }
            </li>
          }
        </ul>
      }

      @if (locked()) {
        <p class="locked">
          Cette activité est soumise ou validée : ses invités ne sont plus modifiables.
        </p>
      }

      @if (open() && !locked()) {
        <div class="panel">
          @if (!creating()) {
            <label class="search">
              <ui-icon name="search" />
              <input
                class="search__input"
                type="search"
                autocomplete="off"
                placeholder="Rechercher par nom ou village"
                aria-label="Rechercher un participant"
                [value]="query()"
                (input)="query.set($any($event.target).value)"
              />
            </label>
            @if (error()) {
              <p class="error" role="alert">{{ error() }}</p>
            } @else if (loading()) {
              <p class="state">Recherche en cours…</p>
            } @else if (results().length === 0) {
              <p class="state">
                Aucun participant trouvé.
                <button type="button" class="link" (click)="startCreate()">
                  Créer « {{ query().trim() || 'un participant' }} »
                </button>
              </p>
            } @else {
              <ul class="results" aria-label="Résultats de la recherche">
                @for (person of results(); track person.id) {
                  <li class="row">
                    <span class="row__who">
                      <strong>{{ name(person) }}</strong>
                      <span class="row__meta">
                        {{ meta(person) }}
                      </span>
                    </span>
                    @if (isInvited(person)) {
                      <span class="row__done"><ui-icon name="check" /> Invité</span>
                    } @else {
                      <button ui-button variant="secondary" type="button" (click)="add(person)">
                        Inviter
                      </button>
                    }
                  </li>
                }
              </ul>
              <p class="more">
                <button type="button" class="link" (click)="startCreate()">
                  La personne n’est pas dans la liste ? Créer un participant
                </button>
              </p>
            }
          } @else {
            <form class="create" (submit)="$event.preventDefault(); create()" novalidate>
              <p class="create__title">Nouveau participant</p>
              <div class="create__grid">
                <label class="f">
                  <span>Nom <i aria-hidden="true">*</i></span>
                  <input
                    class="ui-input"
                    autocomplete="off"
                    maxlength="100"
                    [value]="draft().lastName"
                    (input)="patch('lastName', $any($event.target).value)"
                  />
                </label>
                <label class="f">
                  <span>Prénoms <i aria-hidden="true">*</i></span>
                  <input
                    class="ui-input"
                    autocomplete="off"
                    maxlength="150"
                    [value]="draft().firstName"
                    (input)="patch('firstName', $any($event.target).value)"
                  />
                </label>
                <label class="f">
                  <span>Téléphone</span>
                  <input
                    class="ui-input"
                    autocomplete="off"
                    maxlength="30"
                    [value]="draft().phone"
                    (input)="patch('phone', $any($event.target).value)"
                  />
                </label>
                <label class="f">
                  <span>Village</span>
                  <input
                    class="ui-input"
                    autocomplete="off"
                    maxlength="80"
                    [value]="draft().village"
                    (input)="patch('village', $any($event.target).value)"
                  />
                </label>
              </div>
              @if (error()) {
                <p class="error" role="alert">{{ error() }}</p>
              }
              <div class="create__actions">
                <button ui-button variant="ghost" type="button" (click)="cancelCreate()">
                  Retour à la recherche
                </button>
                <button ui-button variant="primary" type="submit" [loading]="creatingBusy()">
                  Créer et inviter
                </button>
              </div>
            </form>
          }
        </div>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .picker {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      background: var(--green-50);
    }
    .head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--ink-900);
    }
    .sub {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--ink-500);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 6px 4px 10px;
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      background: var(--paper);
      font-size: 13px;
      color: var(--ink-900);
    }
    .chip ui-icon {
      width: 14px;
      height: 14px;
      color: var(--green-ink);
    }
    .chip__name {
      font-weight: 600;
    }
    .chip__meta {
      font-size: 12px;
      color: var(--ink-500);
    }
    .chip__remove {
      display: inline-grid;
      place-items: center;
      width: 24px;
      height: 24px;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--ink-500);
      cursor: pointer;
    }
    .chip__remove:hover {
      background: var(--red-100);
      color: var(--red-700);
    }
    .chip__remove:focus-visible,
    .link:focus-visible {
      outline: 2px solid var(--green-600);
      outline-offset: 2px;
    }
    .locked {
      margin: 0;
      font-size: 12px;
      color: var(--amber-700);
    }
    .panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      background: var(--paper);
    }
    .search {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      padding: 0 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      color: var(--ink-500);
    }
    .search:focus-within {
      outline: 2px solid var(--green-600);
      outline-offset: 1px;
    }
    .search__input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: 0;
      background: transparent;
      font: inherit;
      font-size: 14px;
      color: var(--ink-900);
    }
    .results {
      display: flex;
      flex-direction: column;
      max-height: 260px;
      margin: 0;
      padding: 0;
      overflow-y: auto;
      list-style: none;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 4px;
      border-bottom: 1px solid var(--line);
    }
    .row:last-child {
      border-bottom: 0;
    }
    .row__who {
      display: flex;
      flex-direction: column;
      min-width: 0;
      font-size: 14px;
      color: var(--ink-900);
    }
    .row__meta {
      font-size: 12px;
      color: var(--ink-500);
    }
    .row__done {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      font-weight: 600;
      color: var(--green-ink);
    }
    .row__done ui-icon {
      width: 14px;
      height: 14px;
    }
    .state,
    .more {
      margin: 0;
      font-size: 13px;
      color: var(--ink-500);
    }
    .error {
      margin: 0;
      font-size: 12px;
      font-weight: 500;
      color: var(--red-700);
    }
    .link {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-weight: 600;
      color: var(--green-ink);
      text-decoration: underline;
      cursor: pointer;
    }
    .create {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .create__title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    .create__grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .f {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13px;
      font-weight: 600;
      color: var(--ink-700);
    }
    .f i {
      font-style: normal;
      color: var(--red-700);
    }
    .create__actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      flex-wrap: wrap;
    }
    @media (max-width: 640px) {
      .create__grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class InviteesPickerComponent {
  private readonly api = inject(ParticipantsApi);

  /** Invités retenus (liaison bidirectionnelle). */
  readonly invitees = model<readonly Invitee[]>([]);
  /** Activité soumise ou validée : la liste s'affiche mais ne se modifie plus. */
  readonly locked = input(false);

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly creating = signal(false);
  protected readonly creatingBusy = signal(false);
  protected readonly draft = signal({ lastName: '', firstName: '', phone: '', village: '' });

  private readonly invitedIds = computed(() => new Set(this.invitees().map((i) => i.id)));

  /** Résultats : relancés à chaque saisie (après une courte attente), seul le dernier compte. */
  protected readonly results = toSignal(
    toObservable(this.query).pipe(
      debounceTime(250),
      distinctUntilChanged(),
      tap(() => {
        this.loading.set(true);
        this.error.set('');
      }),
      switchMap((q) =>
        this.api.search(q).pipe(
          catchError((e: unknown) => {
            this.error.set(toApiError(e).message);
            return of([] as readonly Invitee[]);
          }),
          finalize(() => this.loading.set(false)),
        ),
      ),
    ),
    { initialValue: [] as readonly Invitee[] },
  );

  protected name(person: Invitee): string {
    return inviteeName(person);
  }

  protected meta(person: Invitee): string {
    return [person.village, person.phone].filter((part) => !!part).join(' · ') || '—';
  }

  protected isInvited(person: Invitee): boolean {
    return this.invitedIds().has(person.id);
  }

  protected toggle(): void {
    this.open.update((v) => !v);
    this.creating.set(false);
    this.error.set('');
  }

  protected add(person: Invitee): void {
    if (!this.isInvited(person)) {
      this.invitees.update((list) => [...list, person]);
    }
  }

  protected remove(person: Invitee): void {
    this.invitees.update((list) => list.filter((i) => i.id !== person.id));
  }

  protected startCreate(): void {
    // Ce que l'agent a tapé dans la recherche sert de point de départ au nom.
    const typed = this.query().trim();
    const [last = '', ...rest] = typed.split(/\s+/);
    this.draft.set({
      lastName: last.toUpperCase(),
      firstName: rest.join(' '),
      phone: '',
      village: '',
    });
    this.error.set('');
    this.creating.set(true);
  }

  protected cancelCreate(): void {
    this.creating.set(false);
    this.error.set('');
  }

  protected patch(field: 'lastName' | 'firstName' | 'phone' | 'village', value: string): void {
    this.draft.update((d) => ({ ...d, [field]: value }));
  }

  protected create(): void {
    const d = this.draft();
    if (!d.lastName.trim() || !d.firstName.trim()) {
      this.error.set('Le nom et les prénoms sont obligatoires.');
      return;
    }
    this.error.set('');
    this.creatingBusy.set(true);
    this.api
      .create({
        lastName: d.lastName,
        firstName: d.firstName,
        phone: d.phone,
        village: d.village,
      })
      .pipe(finalize(() => this.creatingBusy.set(false)))
      .subscribe({
        next: (person) => {
          this.add(person);
          this.creating.set(false);
          this.query.set('');
        },
        error: (e: unknown) => this.error.set(toApiError(e).message),
      });
  }
}
