import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
  type AbstractControl,
  type ValidationErrors,
} from '@angular/forms';
import { catchError, of, tap, type Observable } from 'rxjs';

import { toApiError } from '@core/http/api-error';

import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';
import { FieldComponent } from '@shared/ui/field/field.component';

import { OperatorLogoApi } from '../data/operator-logo.api';
import { OPERATOR_TYPE_LABEL } from '../data/settings.constants';
import type { Operator, OperatorInput, OperatorType } from '../data/settings.models';
import { findOperatorAcronymConflict } from '../data/settings.rules';
import { EntityDialog } from '../shell/entity-dialog';
import { OperatorLogoField, type LogoChange } from './operator-logo.field';

const PHONE = /^[0-9 +().-]{8,20}$/;

@Component({
  selector: 'sysde-operator-dialog',
  imports: [
    ReactiveFormsModule,
    ButtonComponent,
    DialogShellComponent,
    FieldComponent,
    OperatorLogoField,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell
      [title]="editing ? 'Modifier l’opérateur' : 'Nouvel opérateur'"
      subtitle="Organisme administrateur ou opérateur d’encadrement technique."
    >
      <form
        id="operator-form"
        class="ui-form outlined"
        [formGroup]="form"
        (ngSubmit)="submit()"
        novalidate
      >
        <ui-field label="Acronyme" [control]="form.controls.acronym" hint="Ex. SAPH, SOGB">
          <input
            class="ui-input"
            formControlName="acronym"
            autocomplete="off"
            (input)="toUpper($event)"
          />
        </ui-field>
        <ui-field label="Type" [control]="form.controls.type">
          <select class="ui-input" formControlName="type">
            @for (type of types; track type.value) {
              <option [value]="type.value">{{ type.label }}</option>
            }
          </select>
        </ui-field>
        <ui-field class="span-2" label="Dénomination" [control]="form.controls.name">
          <input class="ui-input" formControlName="name" autocomplete="off" />
        </ui-field>
        <ui-field label="E-mail" [control]="form.controls.email">
          <input class="ui-input" type="email" formControlName="email" autocomplete="off" />
        </ui-field>
        <ui-field label="Téléphone" [control]="form.controls.phone">
          <input class="ui-input" type="tel" formControlName="phone" autocomplete="off" />
        </ui-field>
        <label class="ui-check span-2">
          <input type="checkbox" formControlName="active" />
          Opérateur actif
        </label>
        <sysde-operator-logo-field class="span-2" [operator]="item" (changed)="logo = $event" />
      </form>
      <div dialogActions>
        <button ui-button variant="secondary" type="button" (click)="cancel()">Annuler</button>
        <button ui-button variant="primary" type="submit" form="operator-form" [loading]="saving()">
          Enregistrer
        </button>
      </div>
    </ui-dialog-shell>
  `,
})
export class OperatorDialog extends EntityDialog<Operator, OperatorInput> {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly logos = inject(OperatorLogoApi);
  protected logo: LogoChange = null;

  protected readonly state = this.store.operators;
  protected readonly successMessage = this.editing ? 'Opérateur modifié.' : 'Opérateur créé.';
  protected readonly types = (Object.keys(OPERATOR_TYPE_LABEL) as OperatorType[]).map((value) => ({
    value,
    label: OPERATOR_TYPE_LABEL[value],
  }));

  protected readonly form = this.fb.group({
    acronym: [
      this.item?.acronym ?? '',
      [Validators.required, Validators.maxLength(12), (c: AbstractControl) => this.acronymTaken(c)],
    ],
    name: [this.item?.name ?? '', [Validators.required, Validators.maxLength(150)]],
    type: [this.item?.type ?? ('TECHNIQUE' as OperatorType), Validators.required],
    email: [this.item?.email ?? '', [Validators.email, Validators.maxLength(150)]],
    phone: [this.item?.phone ?? '', Validators.pattern(PHONE)],
    active: [this.item?.active ?? true],
  });

  /** Met en majuscules ce qui est saisi en gardant la position du curseur. */
  protected toUpper(event: Event): void {
    const input = event.target as HTMLInputElement;
    const { selectionStart, selectionEnd } = input;
    const upper = input.value.toUpperCase();
    if (upper !== input.value) {
      input.value = upper;
      input.setSelectionRange(selectionStart, selectionEnd);
      // Le formulaire a déjà lu l'ancienne casse : on relance l'événement pour qu'il lise la nouvelle.
      input.dispatchEvent(new Event('input'));
    }
  }

  private acronymTaken(control: AbstractControl): ValidationErrors | null {
    const value = String(control.value ?? '').trim();
    return value && findOperatorAcronymConflict(value, this.store.operators.items(), this.item?.id)
      ? { taken: 'Cet acronyme est déjà utilisé par un autre opérateur.' }
      : null;
  }

  /** Le logo part après la fiche : à la création, l'opérateur n'a pas d'identifiant avant. */
  protected override afterSave(saved: Operator): Observable<Operator> {
    if (!this.logo) {
      return of(saved);
    }
    const request =
      this.logo === 'remove' ? this.logos.remove(saved) : this.logos.upload(saved, this.logo);
    return request.pipe(
      tap((operator) => this.store.operators.merge([operator])),
      // La fiche est déjà enregistrée : on le dit, sans laisser croire qu'il faut la recréer.
      catchError((error: unknown) => {
        this.toast.show(
          `Opérateur enregistré, mais pas son logo : ${toApiError(error).message}`,
          'error',
        );
        return of(saved);
      }),
    );
  }

  protected toInput(): OperatorInput {
    const v = this.form.getRawValue();
    return {
      acronym: v.acronym.trim().toUpperCase(),
      name: v.name.trim(),
      type: v.type,
      email: v.email.trim(),
      phone: v.phone.trim(),
      active: v.active,
    };
  }
}
