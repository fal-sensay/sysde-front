import { DIALOG_DATA } from '@angular/cdk/dialog';
import { toSignal } from '@angular/core/rxjs-interop';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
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

import { POSTE_LABEL } from '../../settings/data/settings.constants';
import type { Poste, User, UserInput } from '../../settings/data/settings.models';
import {
  emailTakenMessage,
  findEmailConflict,
  findMatriculeConflict,
  matriculeProblem,
  lotsOfOperatorInSector,
  sectorsOfOperator,
} from '../../settings/data/settings.rules';
import { EntityDialog, type EntityDialogData } from '../../settings/shell/entity-dialog';
import { STAFF_CONFIG, type StaffKind } from './staff.config';
import { createStaffScope } from './staff.scope';

const PHONE = /^[0-9 +().-]{8,20}$/;

/** Création et modification du personnel d'un opérateur technique, selon la catégorie ouverte. */
@Component({
  selector: 'sysde-staff-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, DialogShellComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .sections {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .sections .label {
      font-size: 13px;
      font-weight: 600;
      color: var(--ink-700);
    }
    .sections .note {
      font-size: 12px;
      color: var(--ink-500);
    }
    .picker {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      text-align: left;
      cursor: pointer;
    }
    .options {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 200px;
      overflow-y: auto;
      padding: 10px 12px;
      border: 1px solid var(--line);
      background: var(--paper);
      border-radius: var(--radius-md);
    }
    .options .ui-check {
      min-height: 30px;
    }
    .picker .empty {
      color: var(--ink-500);
    }
    .picker svg {
      flex: none;
      width: 12px;
      height: 12px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      transition: transform var(--duration) var(--ease);
    }
    .picker[aria-expanded='true'] svg {
      transform: rotate(180deg);
    }
  `,

  template: `
    <ui-dialog-shell
      [title]="(editing ? 'Modifier le ' : 'Nouveau ') + config.singular"
      subtitle="Il est rattaché à un opérateur d’encadrement technique."
    >
      <form
        id="staff-form"
        class="ui-form outlined"
        [formGroup]="form"
        (ngSubmit)="submit()"
        novalidate
      >
        @if (config.matriculeField) {
          <ui-field class="span-2" label="Matricule" [control]="form.controls.matricule">
            <input class="ui-input" formControlName="matricule" autocomplete="off" />
          </ui-field>
        }
        <ui-field label="Nom" [control]="form.controls.lastName">
          <input
            class="ui-input"
            formControlName="lastName"
            autocomplete="off"
            (input)="toUpper($event)"
          />
        </ui-field>
        <ui-field label="Prénoms" [control]="form.controls.firstName">
          <input
            class="ui-input"
            formControlName="firstName"
            autocomplete="off"
            (input)="toUpper($event)"
          />
        </ui-field>
        <ui-field label="E-mail" [control]="form.controls.email">
          <input class="ui-input" type="email" formControlName="email" autocomplete="off" />
        </ui-field>
        <ui-field label="Téléphone" [control]="form.controls.phone">
          <input class="ui-input" type="tel" formControlName="phone" autocomplete="off" />
        </ui-field>
        <ui-field
          [class.span-2]="config.postes.length === 1 && config.sector === 'none'"
          label="Opérateur"
          [control]="form.controls.operatorId"
        >
          <select class="ui-input" formControlName="operatorId">
            <option value="">Choisir…</option>
            @for (o of operators(); track o.id) {
              <option [value]="o.id">{{ o.acronym }} · {{ o.name }}</option>
            }
          </select>
        </ui-field>
        @if (config.postes.length > 1) {
          <ui-field label="Poste" [control]="form.controls.poste">
            <select class="ui-input" formControlName="poste">
              <option value="">Choisir…</option>
              @for (p of config.postes; track p) {
                <option [value]="p">{{ p }} · {{ label[p] }}</option>
              }
            </select>
          </ui-field>
        }
        @if (config.sector !== 'none') {
          <ui-field
            [class.span-2]="config.postes.length > 1"
            label="Secteur"
            [control]="form.controls.sectorId"
            [hint]="
              operatorId()
                ? sectors().length
                  ? 'Secteurs attribués à cet opérateur.'
                  : 'Aucun secteur n’est attribué à cet opérateur : voir Paramètres › Attributions.'
                : 'Choisissez d’abord l’opérateur.'
            "
          >
            <select class="ui-input" formControlName="sectorId">
              <option value="">{{ config.sector === 'optional' ? 'Aucun' : 'Choisir…' }}</option>
              @for (s of sectors(); track s.id) {
                <option [value]="s.id">{{ s.code }} · {{ s.name }}</option>
              }
            </select>
          </ui-field>
        }
        @if (config.assignment) {
          <ui-field
            label="Lot"
            [control]="form.controls.lot"
            [hint]="sectorId() ? 'Lots de ce secteur.' : 'Choisissez d’abord le secteur.'"
          >
            <select class="ui-input" formControlName="lot">
              <option value="">Aucun</option>
              @for (l of lots(); track l) {
                <option [value]="l">Lot {{ l }}</option>
              }
            </select>
          </ui-field>
          @if (sectionMode() === 'one') {
            <ui-field
              label="Section"
              [control]="form.controls.section"
              [hint]="
                !form.controls.lot.value
                  ? 'Choisissez d’abord le lot.'
                  : lotSections().length
                    ? 'Une seule section pour un moniteur.'
                    : 'Aucune section dans ce lot : voir Paramètres › Références.'
              "
            >
              <select class="ui-input" formControlName="section">
                <option value="">Aucune</option>
                @for (s of lotSections(); track s.id) {
                  <option [value]="s.name">{{ s.name }}</option>
                }
              </select>
            </ui-field>
          } @else if (sectionMode() === 'many') {
            <div class="sections">
              <span class="label">Sections</span>
              <button
                type="button"
                class="ui-input picker"
                aria-haspopup="listbox"
                [attr.aria-expanded]="open()"
                [disabled]="!lotSections().length"
                (click)="open.set(!open())"
              >
                <span [class.empty]="!picked().length">{{ pickedSummary() }}</span>
                <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" /></svg>
              </button>
              @if (!form.controls.lot.value) {
                <span class="note">Choisissez d’abord le lot.</span>
              } @else if (!lotSections().length) {
                <span class="note">Aucune section dans ce lot : voir Paramètres › Références.</span>
              } @else if (open()) {
                <div class="options" role="listbox" aria-multiselectable="true">
                  @for (s of lotSections(); track s.id) {
                    <label class="ui-check">
                      <input
                        type="checkbox"
                        [checked]="picked().includes(s.name)"
                        (change)="togglePicked(s.name)"
                      />
                      {{ s.name }}
                    </label>
                  }
                </div>
              }
            </div>
          }
        }
        <label class="ui-check span-2">
          <input type="checkbox" formControlName="active" />
          Compte actif
        </label>
      </form>
      <div dialogActions>
        @if (editing && item?.active) {
          <button ui-button variant="secondary" type="button" (click)="resetPassword()">
            Réinitialiser le mot de passe
          </button>
        }
        <button ui-button variant="secondary" type="button" (click)="cancel()">Annuler</button>
        <button ui-button variant="primary" type="submit" form="staff-form" [loading]="saving()">
          Enregistrer
        </button>
      </div>
    </ui-dialog-shell>
  `,
})
export class StaffDialog extends EntityDialog<User, UserInput> {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly kind = inject<EntityDialogData<User> & { kind: StaffKind }>(DIALOG_DATA).kind;

  protected readonly config = STAFF_CONFIG[this.kind];
  protected readonly label = POSTE_LABEL;
  protected readonly state = this.store.users;
  protected readonly successMessage = this.editing ? this.config.updated : this.config.created;

  private readonly scope = createStaffScope();

  protected readonly operators = computed(() =>
    this.store.operators
      .items()
      .filter(
        (o) =>
          o.type === 'TECHNIQUE' &&
          (o.active || o.id === this.item?.operatorId) &&
          (!this.scope.restricted() || o.id === this.scope.operator()?.id),
      ),
  );

  protected readonly form = this.fb.group({
    lastName: [this.item?.lastName ?? '', [Validators.required, Validators.maxLength(80)]],
    firstName: [this.item?.firstName ?? '', [Validators.required, Validators.maxLength(80)]],
    email: [
      this.item?.email ?? '',
      [Validators.required, Validators.email, (c: AbstractControl) => this.emailTaken(c)],
    ],
    phone: [this.item?.phone ?? '', Validators.pattern(PHONE)],
    operatorId: [this.item?.operatorId ?? this.scope.operator()?.id ?? '', Validators.required],
    poste: [
      (this.item?.poste ?? (this.config.postes.length === 1 ? this.config.postes[0] : '')) as
        Poste | '',
      Validators.required,
    ],
    sectorId: [
      this.item?.sectorId ?? this.scope.sector()?.id ?? '',
      this.config.sector === 'required' || this.scope.sector() ? Validators.required : [],
    ],
    matricule: [
      this.item?.matricule ?? '',
      [
        (c: AbstractControl) => this.matriculeForm(c),
        (c: AbstractControl) => this.matriculeTaken(c),
      ],
    ],
    lot: [this.item?.lot === undefined ? '' : String(this.item.lot)],
    section: [this.item?.section && !this.item.section.includes(',') ? this.item.section : ''],
    active: [this.item?.active ?? true],
  });

  protected readonly sectorId = toSignal(this.form.controls.sectorId.valueChanges, {
    initialValue: this.form.controls.sectorId.value,
  });

  protected readonly operatorId = toSignal(this.form.controls.operatorId.valueChanges, {
    initialValue: this.form.controls.operatorId.value,
  });

  protected readonly poste = toSignal(this.form.controls.poste.valueChanges, {
    initialValue: this.form.controls.poste.value,
  });

  protected readonly lot = toSignal(this.form.controls.lot.valueChanges, {
    initialValue: this.form.controls.lot.value,
  });

  /** Sections cochées d'un contrôleur (CO) ; un moniteur (MO) en choisit une seule, dans le formulaire. */
  protected readonly picked = signal<readonly string[]>(
    this.item?.section
      ? this.item.section
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean)
      : [],
  );

  protected readonly open = signal(false);

  protected readonly pickedSummary = computed(() => {
    const names = this.picked();
    return names.length === 0
      ? 'Choisir les sections…'
      : names.length <= 2
        ? names.join(', ')
        : `${names.length} sections choisies`;
  });

  /** Section selon le poste : un moniteur en a une, un contrôleur plusieurs, les autres postes aucune. */
  protected readonly sectionMode = computed<'none' | 'one' | 'many'>(() =>
    this.poste() === 'MO' ? 'one' : this.poste() === 'CO' ? 'many' : 'none',
  );

  /** Sections du lot choisi, dans le secteur choisi ; celles déjà enregistrées restent proposées. */
  protected readonly lotSections = computed(() => {
    const number = Number(this.lot());
    const lot = this.lot()
      ? this.store.lots.items().find((l) => l.sectorId === this.sectorId() && l.number === number)
      : undefined;
    return lot ? this.store.sections.items().filter((s) => s.lotId === lot.id) : [];
  });

  /** Secteurs attribués à l'opérateur choisi ; le secteur déjà enregistré reste proposé. */
  protected readonly sectors = computed(() => {
    const list = sectorsOfOperator(
      this.operatorId(),
      this.store.contracts.items(),
      this.store.attributions.items(),
      this.store.sectors(),
    );
    // Un chef secteur n'affecte du personnel qu'à son propre secteur.
    const own = this.scope.sector();
    if (own) {
      return [own];
    }
    const current = this.item?.sectorId && this.item.operatorId === this.operatorId();
    const kept = current ? this.store.sectorOf(this.item!.sectorId!) : undefined;
    return kept && !list.some((s) => s.id === kept.id) ? [...list, kept] : list;
  });

  /** Lots du secteur choisi attribués à l'opérateur ; le lot déjà enregistré reste proposé. */
  protected readonly lots = computed(() => {
    const list = this.sectorId()
      ? lotsOfOperatorInSector(
          this.operatorId(),
          this.sectorId(),
          this.store.contracts.items(),
          this.store.attributions.items(),
        )
      : [];
    const kept = this.item?.lot;
    return kept !== undefined && this.item?.sectorId === this.sectorId() && !list.includes(kept)
      ? [...list, kept].sort((a, b) => a - b)
      : list;
  });

  constructor() {
    super();
    // L'opérateur (chef département et chef secteur) et le secteur (chef secteur) sont imposés.
    if (this.scope.restricted()) {
      this.form.controls.operatorId.disable();
    }
    if (this.scope.isSectorHead()) {
      this.form.controls.sectorId.disable();
    }
    // Les sections sont celles du lot et du poste : en changer retire ce qui ne convient plus.
    const prune = () => {
      const names = new Set(this.lotSections().map((s) => s.name));
      this.picked.update((p) => p.filter((n) => names.has(n)));
      if (!names.has(this.form.controls.section.value)) {
        this.form.controls.section.setValue('');
      }
    };
    this.form.controls.lot.valueChanges.subscribe(prune);
    this.form.controls.sectorId.valueChanges.subscribe(prune);
    this.form.controls.poste.valueChanges.subscribe(() => {
      this.picked.set([]);
      this.open.set(false);
      this.form.controls.section.setValue('');
    });
    // Un autre secteur peut ne pas avoir le lot choisi.
    this.form.controls.sectorId.valueChanges.subscribe(() => {
      const lot = this.form.controls.lot.value;
      if (lot && !this.lots().includes(Number(lot))) {
        this.form.controls.lot.setValue('');
      }
    });
    // Le matricule porte l'acronyme de l'opérateur et le profil du poste : il se recontrôle quand ils changent.
    this.form.controls.operatorId.valueChanges.subscribe(() =>
      this.form.controls.matricule.updateValueAndValidity(),
    );
    this.form.controls.poste.valueChanges.subscribe(() =>
      this.form.controls.matricule.updateValueAndValidity(),
    );
    // Changer d'opérateur peut rendre le secteur choisi impossible.
    this.form.controls.operatorId.valueChanges.subscribe(() => {
      const sectorId = this.form.controls.sectorId.value;
      if (sectorId && !this.sectors().some((s) => s.id === sectorId)) {
        this.form.controls.sectorId.setValue('');
      }
    });
  }

  /** Met en majuscules ce qui est saisi (nom, prénoms) en gardant la position du curseur. */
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

  protected togglePicked(name: string): void {
    this.picked.update((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]));
  }

  private emailTaken(control: AbstractControl): ValidationErrors | null {
    const value = String(control.value ?? '').trim();
    const owner = value
      ? findEmailConflict(value, this.store.users.items(), this.item?.id)
      : undefined;
    return owner ? { taken: emailTakenMessage(owner) } : null;
  }

  /** Forme du matricule : ACRONYME-PROFIL-NUMÉRO, avec l'acronyme de l'opérateur et le profil du poste choisis. */
  private matriculeForm(control: AbstractControl): ValidationErrors | null {
    const operatorId = control.parent?.get('operatorId')?.value as string | undefined;
    const acronym = this.store.operators.items().find((o) => o.id === operatorId)?.acronym;
    const poste = control.parent?.get('poste')?.value as string | undefined;
    const problem = matriculeProblem(String(control.value ?? ''), acronym, poste);
    return problem ? { format: problem } : null;
  }

  private matriculeTaken(control: AbstractControl): ValidationErrors | null {
    const value = String(control.value ?? '').trim();
    return value && findMatriculeConflict(value, this.store.users.items(), this.item?.id)
      ? { taken: 'Ce matricule est déjà attribué.' }
      : null;
  }

  protected toInput(): UserInput {
    const v = this.form.getRawValue();
    const sections =
      this.sectionMode() === 'one'
        ? v.section
        : this.sectionMode() === 'many'
          ? this.picked().join(', ')
          : '';
    return {
      lastName: v.lastName.trim().toUpperCase(),
      firstName: v.firstName.trim().toUpperCase(),
      email: v.email.trim().toLowerCase(),
      phone: v.phone.trim(),
      operatorId: v.operatorId,
      poste: v.poste as Poste,
      ...(this.config.sector !== 'none' && v.sectorId ? { sectorId: v.sectorId } : {}),
      ...(this.config.matriculeField && v.matricule.trim()
        ? { matricule: v.matricule.trim().toUpperCase() }
        : {}),
      ...(this.config.assignment && v.sectorId && v.lot ? { lot: Number(v.lot) } : {}),
      ...(this.config.assignment && v.sectorId && v.lot && sections ? { section: sections } : {}),
      active: v.active,
    };
  }
}
