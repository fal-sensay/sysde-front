import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { of, switchMap } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { APP_CONFIG } from '@core/config/app-config';
import { isValidIso, todayIso } from '@shared/util/dates';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';
import { FieldComponent } from '@shared/ui/field/field.component';

import { ACTIVITY_CATEGORIES } from '../../settings/data/settings.constants';
import { SettingsStore } from '../../settings/state/settings.store';
import type { Invitee, PlanLine } from '../data/planning.models';
import { placeLabel } from '../data/planning.mapper';
import { placeModeOf, splitPlace } from '../data/planning.places';
import { PlantationChoices } from '../data/planning.plantations';
import { MAX_PLACE_LENGTH, endFor, spanDays } from '../data/planning.rules';
import { PlanningStore } from '../state/planning.store';
import { InviteesPickerComponent } from '../ui/invitees-picker.component';

export interface LineDialogData {
  /** Ligne à modifier ; `null` pour une nouvelle ligne. */
  readonly item: PlanLine | null;
  /** Date proposée pour une nouvelle ligne (jour choisi dans le calendrier). */
  readonly date?: string;
  /** Activité imposée pour une nouvelle ligne (ajout depuis le détail d'une activité). */
  readonly activityId?: string;
}

/** Ajout, modification et suppression d'une ligne du brouillon. */

@Component({
  selector: 'sysde-plan-line-dialog',
  imports: [
    ReactiveFormsModule,
    ButtonComponent,
    DialogShellComponent,
    FieldComponent,
    InviteesPickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell
      [title]="editing ? 'Modifier l’activité' : locked ? 'Nouvelle date' : 'Nouvelle activité'"
      [subtitle]="'Planning ' + store.year()"
    >
      <form
        id="line-form"
        class="ui-form outlined"
        [formGroup]="form"
        (ngSubmit)="submit()"
        novalidate
      >
        <ui-field label="Date de début" [control]="form.controls.date">
          <input
            class="ui-input"
            type="date"
            formControlName="date"
            [min]="store.year() + '-01-01'"
            [max]="store.year() + '-12-31'"
          />
        </ui-field>
        <ui-field label="Date de fin" [control]="form.controls.endDate">
          <input
            class="ui-input"
            type="date"
            formControlName="endDate"
            [min]="form.controls.date.value"
            [max]="store.year() + '-12-31'"
          />
        </ui-field>
        <ui-field
          class="span-2"
          label="Activité"
          [control]="form.controls.activityId"
          [hint]="span()"
        >
          <select class="ui-input" formControlName="activityId">
            <option value="">Choisir…</option>
            @for (group of groups(); track group.label) {
              <optgroup [label]="group.label">
                @for (a of group.items; track a.id) {
                  <option [value]="a.id">{{ a.label }}</option>
                }
              </optgroup>
            }
          </select>
        </ui-field>
        @switch (mode()) {
          @case ('lot') {
            <ui-field
              class="span-2"
              label="Lot"
              [control]="form.controls.lot"
              [hint]="
                lotOptions().length > 0
                  ? 'Lots attribués à votre opérateur.'
                  : 'Aucun lot attribué à votre opérateur.'
              "
            >
              <select class="ui-input" formControlName="lot">
                <option value="">Choisir…</option>
                @for (lot of lotOptions(); track lot.id) {
                  <option [value]="lot.id">Lot {{ lot.number }}</option>
                }
              </select>
            </ui-field>
          }
          @case ('section') {
            <ui-field
              class="span-2"
              label="Section"
              [control]="form.controls.section"
              [hint]="
                sectionOptions().length > 0
                  ? 'Les sections que vous gérez.'
                  : 'Aucune section ne vous est affectée : contactez votre chef secteur.'
              "
            >
              <select class="ui-input" formControlName="section">
                <option value="">Choisir…</option>
                @for (s of sectionOptions(); track s.id) {
                  <option [value]="s.id">{{ s.label }}</option>
                }
              </select>
            </ui-field>
          }
          @case ('lot-section') {
            <ui-field
              label="Lot"
              [control]="form.controls.lot"
              [hint]="
                lotOptions().length > 0
                  ? 'Lots attribués à votre opérateur.'
                  : 'Aucun lot attribué à votre opérateur.'
              "
            >
              <select class="ui-input" formControlName="lot">
                <option value="">Choisir…</option>
                @for (lot of lotOptions(); track lot.id) {
                  <option [value]="lot.id">Lot {{ lot.number }}</option>
                }
              </select>
            </ui-field>
            <ui-field
              label="Section"
              [control]="form.controls.section"
              hint="Facultatif : sans section, la visite concerne tout le lot."
            >
              <select class="ui-input" formControlName="section">
                <option value="">Aucune</option>
                @for (s of sectionOptions(); track s.id) {
                  <option [value]="s.id">{{ s.label }}</option>
                }
              </select>
            </ui-field>
          }
          @default {
            <ui-field
              class="span-2"
              label="Lot / section"
              [control]="form.controls.place"
              hint="Choisissez un lot de votre secteur ou saisissez une section."
            >
              <input
                class="ui-input"
                formControlName="place"
                list="plan-places"
                autocomplete="off"
                [maxlength]="maxPlace"
              />
              <datalist id="plan-places">
                @for (place of places(); track place) {
                  <option [value]="place"></option>
                }
              </datalist>
            </ui-field>
          }
        }
        @if (isVisit()) {
          @if (demo) {
            <ui-field
              class="span-2"
              label="Plantation"
              [control]="form.controls.plantation"
              hint="Nom de la plantation visitée."
            >
              <input
                class="ui-input"
                formControlName="plantation"
                autocomplete="off"
                [maxlength]="maxPlace"
              />
            </ui-field>
          } @else {
            <ui-field
              class="span-2"
              label="Plantation"
              [control]="form.controls.plantation"
              [hint]="
                !plantationLot()
                  ? 'Choisissez d’abord le lot ou la section.'
                  : plantationOptions().length > 0
                    ? 'Plantations du lot ' +
                      plantationLot() +
                      ' (les plantations détruites ne sont pas proposées).'
                    : 'Aucune plantation dans le lot ' +
                      plantationLot() +
                      ' : ajoutez-la dans le menu Plantations.'
              "
            >
              <select class="ui-input" formControlName="plantation">
                <option value="">Choisir…</option>
                @for (o of plantationOptions(); track o.id) {
                  <option [value]="o.id">{{ o.label }}</option>
                }
              </select>
            </ui-field>
          }
        }
        <sysde-invitees-picker class="span-2" [(invitees)]="invitees" [locked]="itemLocked" />
        @if (error()) {
          <p class="ui-form__error span-2" role="alert">{{ error() }}</p>
        }
      </form>
      <div dialogActions>
        @if (editing) {
          <button ui-button variant="ghost" type="button" class="remove" (click)="remove()">
            Supprimer
          </button>
        }
        <button ui-button variant="secondary" type="button" (click)="ref.close()">Annuler</button>
        <button ui-button variant="primary" type="submit" form="line-form">Enregistrer</button>
      </div>
    </ui-dialog-shell>
  `,
  styles: `
    .remove {
      margin-right: auto;
      color: var(--red-700);
    }
  `,
})
export class PlanLineDialog {
  protected readonly store = inject(PlanningStore);
  private readonly settings = inject(SettingsStore);
  private readonly currentUser = inject(CurrentUser);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly data = inject<LineDialogData>(DIALOG_DATA);
  private readonly item = this.data.item;
  private readonly fb = inject(NonNullableFormBuilder);
  /** Démonstration : la plantation se saisit en texte libre ; back réel : elle se choisit dans la liste des plantations du lot. */
  protected readonly demo = inject(APP_CONFIG).useDemoData;
  private readonly choices = inject(PlantationChoices);

  protected readonly editing = this.item !== null;
  /** Activité figée : on ajoute une date depuis le détail d'une activité. */
  protected readonly locked = this.item === null && !!this.data.activityId;
  /** Activités du poste, regroupées par catégorie (celles sans activité n'apparaissent pas). */
  protected readonly groups = computed(() =>
    ACTIVITY_CATEGORIES.map((category) => ({
      label: category.label,
      items: this.store
        .activities()
        .filter(
          (a) =>
            a.category === category.code &&
            (!this.store.isLocked(a.id) || a.id === this.item?.activityId),
        ),
    })).filter((group) => group.items.length > 0),
  );
  protected readonly maxPlace = MAX_PLACE_LENGTH;
  protected readonly error = signal('');

  /** Participants invités à cette activité (repris de la ligne modifiée). */
  protected readonly invitees = signal<readonly Invitee[]>(this.item?.invitees ?? []);
  /** Activité soumise ou validée : ses invités ne bougent plus. */
  protected readonly itemLocked = this.item !== null && this.store.isLocked(this.item.activityId);

  /**
   * Lots du secteur de l'utilisateur confiés à son opérateur (attributions), par numéro : un secteur partagé entre
   * deux opérateurs ne propose à chacun que ses propres lots.
   */
  protected readonly lotOptions = computed(() => {
    const user = this.currentUser.user();
    const sector = this.settings.sectors().find((s) => s.code === user.sector?.code);
    if (!sector) {
      return [];
    }
    const operator = this.settings.operatorByAcronym(user.operator.acronym);
    return [...this.settings.lotsOfOperator(sector.id, operator?.id)].sort(
      (a, b) => a.number - b.number,
    );
  });

  /** Lots du secteur, proposés comme suggestions pour le lieu en texte libre. */
  protected readonly places = computed(() => this.lotOptions().map((lot) => `Lot ${lot.number}`));

  /**
   * Sections proposées : celles que le serveur donne à ce compte (un contrôleur ordinaire ne reçoit que les siennes, un
   * moniteur que la sienne), dans les lots du secteur. Moniteur : seulement celles du lot choisi.
   */
  protected readonly sectionOptions = computed(() => {
    const lots = new Map(this.lotOptions().map((lot) => [lot.id, lot]));
    const chosen = this.lotId();
    const byLot = this.mode() === 'lot-section';
    return this.settings.sections
      .items()
      .filter((s) => lots.has(s.lotId) && (!byLot || s.lotId === chosen))
      .map((s) => ({
        id: s.id,
        lotNumber: lots.get(s.lotId)!.number,
        label: byLot ? s.name : `Lot ${lots.get(s.lotId)!.number} · ${s.name}`,
      }))
      .sort((a, b) => a.lotNumber - b.lotNumber || a.label.localeCompare(b.label, 'fr'));
  });

  protected readonly form = this.fb.group({
    date: [this.item?.date ?? this.defaultDate(), Validators.required],
    endDate: [this.item?.endDate ?? this.defaultEnd(), Validators.required],
    activityId: [
      { value: this.item?.activityId ?? this.data.activityId ?? '', disabled: this.locked },
      Validators.required,
    ],
    // Back réel : l'identifiant de la plantation choisie dans la liste ; démonstration : son nom, en texte libre.
    plantation: [
      (this.demo ? this.item?.plantation : (this.item?.plantationId ?? this.item?.plantation)) ??
        '',
      Validators.maxLength(MAX_PLACE_LENGTH),
    ],
    place: [this.item?.place ?? '', [Validators.required, Validators.maxLength(MAX_PLACE_LENGTH)]],
    // Lot et section choisis dans une liste (visites) ; relus depuis le lieu de la ligne modifiée.
    lot: [this.initialLot()],
    section: [this.initialSection()],
  });

  private readonly activityId = signal(this.form.controls.activityId.value);
  /** L'activité choisie est une visite : la plantation devient obligatoire. */
  protected readonly isVisit = computed(
    () => this.settings.activityOf(this.activityId())?.category === 'VISITE',
  );

  /** Champs de lieu : listes pour une visite (chef secteur, contrôleur ordinaire, moniteur), texte libre sinon. */
  protected readonly mode = computed(() => placeModeOf(this.store.ownerPoste(), this.isVisit()));
  private readonly lotId = signal(this.form.controls.lot.value);
  private readonly sectionId = signal(this.form.controls.section.value);

  /** Numéro du lot où se fait la visite : celui du lot choisi, ou le lot de la section choisie. */
  protected readonly plantationLot = computed(() => {
    const lots = this.lotOptions();
    const lot =
      this.mode() === 'section'
        ? this.settings.sections.items().find((s) => s.id === this.sectionId())?.lotId
        : this.lotId();
    return lots.find((l) => l.id === lot)?.number ?? null;
  });

  /** Plantations du lot (back réel) ; la plantation déjà citée reste proposée même si le lot a changé de liste. */
  private readonly loaded = toSignal(
    toObservable(this.plantationLot).pipe(
      switchMap((n) => (n === null || this.demo ? of([]) : this.choices.forLot(n))),
    ),
    { initialValue: [] },
  );
  protected readonly plantationOptions = computed(() => {
    const options = this.loaded();
    const current = this.item;
    return current?.plantationId && !options.some((o) => o.id === current.plantationId)
      ? [
          ...options,
          {
            id: current.plantationId,
            name: current.plantation ?? '',
            label: current.plantation ?? '',
          },
        ]
      : options;
  });

  /** Durée de la période choisie, affichée sous l'activité. */
  protected readonly span = signal('');

  constructor() {
    const refresh = () => {
      const { date, endDate } = this.form.getRawValue();
      this.span.set(
        isValidIso(date) && isValidIso(endDate) && endDate >= date
          ? `Période de ${spanDays({ date, endDate })} jour(s).`
          : '',
      );
    };
    /** Propose la fin d'après la durée de l'activité, tant que l'utilisateur n'a pas fixé la fin. */
    const propose = () => {
      const { date, activityId } = this.form.getRawValue();
      if (isValidIso(date) && activityId) {
        this.form.controls.endDate.setValue(endFor(date, this.store.durationOf(activityId)));
      }
    };
    this.form.controls.section.valueChanges.subscribe((id) => this.sectionId.set(id));
    this.form.controls.lot.valueChanges.subscribe((id) => {
      this.lotId.set(id);
      // Moniteur : la section doit être celle du lot choisi.
      const section = this.form.controls.section.value;
      if (section && !this.sectionOptions().some((s) => s.id === section)) {
        this.form.controls.section.setValue('');
      }
    });
    this.form.controls.activityId.valueChanges.subscribe((id) => {
      this.activityId.set(id);
      this.syncPlantation();
      this.syncPlace();
      if (!this.endTouched) {
        propose();
      }
    });
    this.form.controls.date.valueChanges.subscribe(() => {
      if (!this.endTouched) {
        propose();
      } else if (this.form.controls.endDate.value < this.form.controls.date.value) {
        this.form.controls.endDate.setValue(this.form.controls.date.value);
      }
    });
    this.form.controls.endDate.valueChanges.subscribe(() => {
      if (this.form.controls.endDate.dirty) {
        this.endTouched = true;
      }
    });
    this.form.valueChanges.subscribe(refresh);
    refresh();
    this.syncPlantation();
    this.syncPlace();
  }

  /** Les champs de lieu obligatoires dépendent du mode : texte libre, lot, ou section. */
  private syncPlace(): void {
    const { place, lot, section } = this.form.controls;
    const mode = this.mode();
    place.setValidators(
      mode === 'free' ? [Validators.required, Validators.maxLength(MAX_PLACE_LENGTH)] : [],
    );
    lot.setValidators(mode === 'lot' || mode === 'lot-section' ? [Validators.required] : []);
    section.setValidators(mode === 'section' ? [Validators.required] : []);
    for (const control of [place, lot, section]) {
      control.updateValueAndValidity({ emitEvent: false });
    }
  }

  /** Lot de la ligne modifiée : son identifiant (back réel) ou son numéro lu dans le lieu (démonstration). */
  private initialLot(): string {
    const item = this.item;
    if (!item) {
      return '';
    }
    const lots = this.lotOptions();
    const fromId = lots.find((l) => l.id === item.lotId);
    if (fromId) {
      return fromId.id;
    }
    const number = splitPlace(item.place).lotNumber;
    return lots.find((l) => l.number === number)?.id ?? this.sectionLot(this.initialSection());
  }

  private initialSection(): string {
    const item = this.item;
    if (!item) {
      return '';
    }
    const sections = this.settings.sections.items();
    const fromId = sections.find((s) => s.id === item.sectionId);
    if (fromId) {
      return fromId.id;
    }
    const { lotNumber, sectionName } = splitPlace(item.place);
    if (sectionName === '') {
      return '';
    }
    const lots = this.lotOptions();
    const wanted = sectionName.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return (
      sections.find(
        (s) =>
          s.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() === wanted &&
          (lotNumber === undefined || lots.find((l) => l.id === s.lotId)?.number === lotNumber),
      )?.id ?? ''
    );
  }

  private sectionLot(sectionId: string): string {
    return this.settings.sections.items().find((s) => s.id === sectionId)?.lotId ?? '';
  }

  private syncPlantation(): void {
    const control = this.form.controls.plantation;
    control.setValidators(
      this.isVisit() ? [Validators.required, Validators.maxLength(MAX_PLACE_LENGTH)] : [],
    );
    control.updateValueAndValidity();
  }

  /** Vrai dès que l'utilisateur a saisi lui-même la date de fin (ou en modification). */
  private endTouched = this.item !== null;

  private defaultEnd(): string {
    const { activityId } = this.data;
    return activityId
      ? endFor(this.defaultDate(), this.store.durationOf(activityId))
      : this.defaultDate();
  }

  private defaultDate(): string {
    if (this.data.date?.startsWith(`${this.store.year()}-`)) {
      return this.data.date;
    }
    const today = todayIso(new Date());
    return today.startsWith(`${this.store.year()}-`) ? today : `${this.store.year()}-01-01`;
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }
    const v = this.form.getRawValue();
    const message = this.store.upsertLine(this.item?.id ?? null, {
      date: v.date,
      endDate: v.endDate,
      activityId: v.activityId,
      place: this.placeText(v),
      ...(this.isVisit() ? this.plantationInput(v.plantation) : {}),
      ...(this.invitees().length > 0 ? { invitees: this.invitees() } : {}),
    });
    if (message) {
      this.error.set(message);
      return;
    }
    this.ref.close();
  }

  /** La plantation de la visite : son nom en démonstration, son identifiant (et son nom) avec le back réel. */
  private plantationInput(value: string): { plantation: string; plantationId?: string } {
    if (this.demo) {
      return { plantation: value };
    }
    const option = this.plantationOptions().find((o) => o.id === value);
    return { plantation: option?.name ?? '', plantationId: value };
  }

  /** Lieu de la ligne en texte du front (« Lot 3 », « Lot 3 · B ») : celui des listes, ou le texte libre. */
  private placeText(v: { place: string; lot: string; section: string }): string {
    const mode = this.mode();
    if (mode === 'free') {
      return v.place;
    }
    const section = this.settings.sections.items().find((s) => s.id === v.section);
    const lotId = mode === 'section' ? section?.lotId : v.lot;
    const lot = this.lotOptions().find((l) => l.id === lotId);
    return placeLabel(lot?.number, mode === 'lot' ? undefined : section?.name);
  }

  protected remove(): void {
    const message = this.item ? this.store.removeLine(this.item.id) : null;
    if (message) {
      this.error.set(message);
      return;
    }
    this.ref.close();
  }
}
