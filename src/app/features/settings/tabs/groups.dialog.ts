import { DIALOG_DATA } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';

import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';
import { FieldComponent } from '@shared/ui/field/field.component';

import type { Group, GroupInput } from '../data/settings.models';
import { findGroupNameConflict } from '../data/settings.rules';
import { EntityDialog } from '../shell/entity-dialog';

const MAX_NAME_LENGTH = 50;

/** Données de la fenêtre : le groupe à modifier (ou `null`) et la section où il se trouve. */
export interface GroupDialogData {
  readonly item: Group | null;
  readonly sectionId: string;
}

/**
 * Groupe de vulgarisation, créé depuis une section : la section (donc le lot) et le moniteur sont imposés, le village se
 * choisit parmi ceux de la section.
 */
@Component({
  selector: 'sysde-group-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, DialogShellComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell
      [title]="editing ? 'Modifier le groupe' : 'Nouveau groupe de vulgarisation'"
      [subtitle]="subtitle()"
    >
      <form
        id="group-form"
        class="ui-form outlined"
        [formGroup]="form"
        (ngSubmit)="submit()"
        novalidate
      >
        <ui-field
          class="span-2"
          label="Nom du groupe"
          [control]="form.controls.name"
          hint="Unique dans la section."
        >
          <input class="ui-input" formControlName="name" autocomplete="off" [maxlength]="maxName" />
        </ui-field>
        <ui-field
          class="span-2"
          label="Village (facultatif)"
          [control]="form.controls.village"
          [hint]="
            villages().length === 0
              ? 'Ajoutez d’abord des villages à la section pour pouvoir en choisir un.'
              : 'Uniquement les villages de la section.'
          "
        >
          <select class="ui-input" formControlName="village">
            <option value="">Aucun</option>
            @for (v of villages(); track v) {
              <option [value]="v">{{ v }}</option>
            }
          </select>
        </ui-field>
        <ui-field
          class="span-2"
          label="Délégué du groupe (facultatif)"
          [control]="form.controls.delegate"
        >
          <input class="ui-input" formControlName="delegate" autocomplete="off" />
        </ui-field>
        <ui-field
          class="span-2"
          label="Moniteur"
          [control]="form.controls.monitor"
          hint="Le moniteur d’un groupe est celui de sa section."
        >
          <input class="ui-input" formControlName="monitor" />
        </ui-field>
        @if (formError(); as message) {
          <p class="ui-form__error span-2" role="alert">{{ message }}</p>
        }
      </form>
      <div dialogActions>
        <button ui-button variant="secondary" type="button" (click)="cancel()">Annuler</button>
        <button ui-button variant="primary" type="submit" form="group-form" [loading]="saving()">
          Enregistrer
        </button>
      </div>
    </ui-dialog-shell>
  `,
})
export class GroupDialog extends EntityDialog<Group, GroupInput> {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly sectionId = inject<GroupDialogData>(DIALOG_DATA).sectionId;

  protected readonly maxName = MAX_NAME_LENGTH;
  protected readonly state = this.store.groups;
  protected readonly successMessage = this.editing ? 'Groupe modifié.' : 'Groupe créé.';

  private readonly section = computed(() =>
    this.store.sections.items().find((s) => s.id === this.sectionId),
  );
  protected readonly villages = computed(() => {
    const list = this.section()?.villages ?? [];
    const current = this.item?.village;
    return current && !list.includes(current) ? [...list, current] : list;
  });
  protected readonly subtitle = computed(
    () => `Dans la section ${this.section()?.name ?? '—'}, animé par ${this.monitorLabel()}.`,
  );

  private monitorLabel(): string {
    const id = this.section()?.monitorId;
    return id ? this.store.userName(id) : 'aucun moniteur';
  }

  protected readonly form = this.fb.group(
    {
      name: [this.item?.name ?? '', [Validators.required, Validators.maxLength(MAX_NAME_LENGTH)]],
      village: [this.item?.village ?? ''],
      delegate: [this.item?.delegate ?? '', Validators.maxLength(80)],
      monitor: [{ value: this.monitorLabel(), disabled: true }],
    },
    { validators: [(group: AbstractControl) => this.unique(group)] },
  );

  private unique(group: AbstractControl): ValidationErrors | null {
    const v = (group as typeof this.form).getRawValue();
    if (!v.name.trim()) {
      return null;
    }
    if (!this.section()?.monitorId) {
      return {
        monitor: 'Cette section n’a pas de moniteur : désignez-en un avant d’y créer un groupe.',
      };
    }
    return findGroupNameConflict(
      { sectionId: this.sectionId, name: v.name },
      this.store.groups.items(),
      this.item?.id,
    )
      ? { duplicate: `Un groupe « ${v.name.trim()} » existe déjà dans cette section.` }
      : null;
  }

  protected toInput(): GroupInput {
    const v = this.form.getRawValue();
    const section = this.section()!;
    return {
      lotId: section.lotId,
      sectionId: section.id,
      name: v.name.trim().replace(/\s+/g, ' '),
      village: v.village,
      delegate: v.delegate.trim(),
      ...(section.monitorId ? { monitorId: section.monitorId } : {}),
    };
  }
}
