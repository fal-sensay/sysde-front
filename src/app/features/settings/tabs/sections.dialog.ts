import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';

import { CurrentUser } from '@core/auth/current-user';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';
import { FieldComponent } from '@shared/ui/field/field.component';

import type { Section, SectionInput } from '../data/settings.models';
import { findSectionNameConflict, freeMonitors, hasVillage } from '../data/settings.rules';
import { EntityDialog } from '../shell/entity-dialog';
import { ownLots } from './sections.section';

const MAX_NAME_LENGTH = 50;

@Component({
  selector: 'sysde-section-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, DialogShellComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .villages label {
      display: block;
      margin-bottom: 6px;
      font-size: 12.5px;
      font-weight: 600;
    }
    .villages small {
      display: block;
      margin-top: 6px;
      font-size: 12px;
      color: var(--ink-500);
    }
    .village-list {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 0 0 10px;
      padding: 0;
      list-style: none;
    }
    .village-list li {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 6px 4px 12px;
      border: 1px solid var(--green-300);
      border-radius: 999px;
      background: var(--green-50);
      color: var(--green-800);
      font-size: 13px;
      font-weight: 600;
    }
    .village-list button {
      width: 20px;
      height: 20px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: inherit;
      cursor: pointer;
      line-height: 1;
    }
    .village-list button:hover {
      background: var(--red-100);
      color: var(--red-700);
    }
    .village-add {
      display: flex;
      gap: 8px;
    }
    .village-add .ui-input {
      flex: 1;
    }
  `,
  template: `
    <ui-dialog-shell
      [title]="editing ? 'Modifier la section' : 'Nouvelle section'"
      subtitle="Espace de travail d’un moniteur, dans un lot de votre secteur."
    >
      <form
        id="section-form"
        class="ui-form outlined"
        [formGroup]="form"
        (ngSubmit)="submit()"
        novalidate
      >
        <ui-field
          class="span-2"
          label="Lot"
          [control]="form.controls.lotId"
          [hint]="editing ? 'Le lot d’une section ne se modifie pas.' : undefined"
        >
          <select class="ui-input" formControlName="lotId">
            <option value="">Choisir…</option>
            @for (lot of lots(); track lot.id) {
              <option [value]="lot.id">{{ store.lotLabel(lot.id) }}</option>
            }
          </select>
        </ui-field>
        <ui-field
          class="span-2"
          label="Nom de la section"
          [control]="form.controls.name"
          hint="Libre : « A », « Section Nord », « Bloc 3 »…"
        >
          <input class="ui-input" formControlName="name" autocomplete="off" [maxlength]="maxName" />
        </ui-field>
        <ui-field
          class="span-2"
          label="Moniteur responsable"
          [control]="form.controls.monitorId"
          [hint]="
            monitors().length === 0
              ? 'Aucun moniteur libre : un moniteur n’a qu’une section. Créez-en un dans Tâches › Collaborateur.'
              : 'Un moniteur n’a qu’une section ; seuls les moniteurs libres sont proposés.'
          "
        >
          <select class="ui-input" formControlName="monitorId">
            <option value="">Choisir un moniteur…</option>
            @for (m of monitors(); track m.id) {
              <option [value]="m.id">{{ m.lastName }} {{ m.firstName }}</option>
            }
          </select>
        </ui-field>
        <ui-field class="span-2" label="Description" [control]="form.controls.description">
          <input class="ui-input" formControlName="description" autocomplete="off" />
        </ui-field>
        <div class="span-2 villages">
          <label for="new-village">Villages</label>
          @if (villages().length > 0) {
            <ul class="village-list">
              @for (v of villages(); track v) {
                <li>
                  {{ v }}
                  <button
                    type="button"
                    [attr.aria-label]="'Retirer ' + v"
                    (click)="removeVillage(v)"
                  >
                    ×
                  </button>
                </li>
              }
            </ul>
          }
          <div class="village-add">
            <input
              id="new-village"
              class="ui-input"
              autocomplete="off"
              maxlength="80"
              placeholder="Ajouter un village puis Entrée…"
              [value]="draft()"
              (input)="draft.set($any($event.target).value)"
              (keydown.enter)="addVillage($event)"
            />
            <button ui-button variant="secondary" type="button" (click)="addVillage()">
              Ajouter
            </button>
          </div>
          @if (villageError()) {
            <p class="ui-form__error" role="alert">{{ villageError() }}</p>
          } @else {
            <small>Vous pourrez en ajouter d’autres plus tard depuis la section.</small>
          }
        </div>
        @if (formError(); as message) {
          <p class="ui-form__error span-2" role="alert">{{ message }}</p>
        }
      </form>
      <div dialogActions>
        <button ui-button variant="secondary" type="button" (click)="cancel()">Annuler</button>
        <button ui-button variant="primary" type="submit" form="section-form" [loading]="saving()">
          Enregistrer
        </button>
      </div>
    </ui-dialog-shell>
  `,
})
export class SectionDialog extends EntityDialog<Section, SectionInput> {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly currentUser = inject(CurrentUser);

  protected readonly maxName = MAX_NAME_LENGTH;
  protected readonly state = this.store.sections;
  protected readonly successMessage = this.editing ? 'Section modifiée.' : 'Section créée.';

  /** Lots proposés : ceux du secteur du chef secteur, ou tous pour un administrateur. */
  protected readonly lots = computed(() => ownLots(this.store, this.currentUser));

  /** Moniteurs libres de l'opérateur du chef secteur dans son secteur (plus l'actuel de la section modifiée). */
  protected readonly monitors = computed(() => {
    const user = this.currentUser.user();
    const sector = this.store.sectors().find((s) => s.code === user.sector?.code);
    const operator = this.store.operatorByAcronym(user.operator.acronym);
    return sector && operator
      ? freeMonitors(
          this.store.users.items(),
          this.store.sections.items(),
          sector.id,
          operator.id,
          this.item?.id,
        )
      : [];
  });

  protected readonly villages = signal<readonly string[]>(this.item?.villages ?? []);
  protected readonly draft = signal('');
  protected readonly villageError = signal('');

  protected addVillage(event?: Event): void {
    event?.preventDefault();
    const value = this.draft().trim().replace(/\s+/g, ' ');
    if (!value) {
      return;
    }
    if (hasVillage(this.villages(), value)) {
      this.villageError.set(`« ${value} » existe déjà dans cette section.`);
      return;
    }
    this.villageError.set('');
    this.villages.update((list) => [...list, value]);
    this.draft.set('');
  }

  protected removeVillage(village: string): void {
    this.villages.update((list) => list.filter((v) => v !== village));
    this.villageError.set('');
  }

  protected readonly form = this.fb.group(
    {
      lotId: [this.item?.lotId ?? '', Validators.required],
      monitorId: [this.item?.monitorId ?? '', this.item === null ? Validators.required : []],
      name: [this.item?.name ?? '', [Validators.required, Validators.maxLength(MAX_NAME_LENGTH)]],
      description: [this.item?.description ?? '', Validators.maxLength(150)],
    },
    { validators: [(group: AbstractControl) => this.unique(group)] },
  );

  constructor() {
    super();
    if (this.editing) {
      this.form.controls.lotId.disable();
    }
  }

  private unique(group: AbstractControl): ValidationErrors | null {
    const v = (group as typeof this.form).getRawValue();
    if (!v.lotId || !v.name.trim()) {
      return null;
    }
    return findSectionNameConflict(
      { lotId: v.lotId, name: v.name },
      this.store.sections.items(),
      this.item?.id,
    )
      ? { duplicate: `Une section « ${v.name.trim()} » existe déjà dans ce lot.` }
      : null;
  }

  protected toInput(): SectionInput {
    const v = this.form.getRawValue();
    // Un village en cours de saisie n'est pas perdu : il est ajouté à l'enregistrement.
    const pending = this.draft().trim().replace(/\s+/g, ' ');
    const villages =
      pending && !hasVillage(this.villages(), pending)
        ? [...this.villages(), pending]
        : this.villages();
    return {
      lotId: v.lotId,
      name: v.name.trim().replace(/\s+/g, ' '),
      description: v.description.trim(),
      ...(v.monitorId ? { monitorId: v.monitorId } : {}),
      villages,
    };
  }
}
