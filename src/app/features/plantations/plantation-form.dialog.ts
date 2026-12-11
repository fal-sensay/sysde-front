import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { CurrentUser } from '@core/auth/current-user';
import { toApiError } from '@core/http/api-error';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';
import { FieldComponent } from '@shared/ui/field/field.component';

import { ownLots } from '../settings/tabs/sections.section';
import { SettingsStore } from '../settings/state/settings.store';
import {
  ID_CARD_LABEL,
  type GeoGeometry,
  type IdCardType,
  type Plantation,
  type PlantationInput,
} from './data/plantations.models';
import { checkYears, geometryFromGeoJson } from './data/plantations.rules';
import { PlantationsStore } from './state/plantations.store';

export interface PlantationFormData {
  /** Plantation à modifier ; `null` pour une création. */
  readonly item: Plantation | null;
}

const MAX_GEOJSON_BYTES = 5 * 1024 * 1024;

function toNumber(value: string): number | null {
  const text = value.trim().replace(',', '.');
  if (text === '') {
    return null;
  }
  const n = Number(text);
  return Number.isFinite(n) ? n : Number.NaN;
}

function text(value: string): string | undefined {
  const t = value.trim();
  return t === '' ? undefined : t;
}

/** Création et modification d'une plantation (administrateurs et chefs secteur dans leurs lots). */
@Component({
  selector: 'sysde-plantation-form-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, DialogShellComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell
      [title]="item ? 'Modifier la plantation' : 'Nouvelle plantation'"
      subtitle="Les champs marqués * sont obligatoires."
    >
      @if (loading()) {
        <p class="state" role="status">Chargement de la fiche…</p>
      } @else {
        <form
          id="plantation-form"
          class="ui-form outlined"
          [formGroup]="form"
          (ngSubmit)="submit()"
          novalidate
        >
          <h3 class="part span-2">Identification</h3>
          <ui-field class="span-2" label="Nom de la plantation" [control]="form.controls.name">
            <input class="ui-input" formControlName="name" maxlength="200" autocomplete="off" />
          </ui-field>
          <ui-field label="N° national de la plantation" hint="Numéro attribué au niveau national.">
            <input
              class="ui-input"
              formControlName="nationalNumber"
              maxlength="50"
              autocomplete="off"
            />
          </ui-field>
          <ui-field label="Code chez l’opérateur" hint="Unique chez cet opérateur.">
            <input class="ui-input" formControlName="code" maxlength="50" autocomplete="off" />
          </ui-field>

          <h3 class="part span-2">Planteur</h3>
          <ui-field label="N° national du planteur">
            <input
              class="ui-input"
              formControlName="planterNationalNumber"
              maxlength="50"
              autocomplete="off"
            />
          </ui-field>
          <ui-field label="Code chez l’opérateur">
            <input
              class="ui-input"
              formControlName="planterCode"
              maxlength="50"
              autocomplete="off"
            />
          </ui-field>
          <ui-field class="span-2" label="Nom du planteur">
            <input
              class="ui-input"
              formControlName="planterName"
              maxlength="200"
              autocomplete="off"
            />
          </ui-field>
          <ui-field label="Contact" hint="Visible seulement dans cette fiche.">
            <input
              class="ui-input"
              formControlName="planterContact"
              maxlength="50"
              autocomplete="off"
            />
          </ui-field>
          <ui-field label="Type de pièce">
            <select class="ui-input" formControlName="idCardType">
              <option value="">Non renseigné</option>
              @for (t of idCardTypes; track t.value) {
                <option [value]="t.value">{{ t.label }}</option>
              }
            </select>
          </ui-field>
          <ui-field
            class="span-2"
            label="N° de pièce"
            [hint]="
              maskedCard()
                ? 'Actuellement ' +
                  maskedCard() +
                  ' : saisir pour le remplacer, laisser vide pour le garder.'
                : 'Jamais affiché en entier après l’enregistrement.'
            "
          >
            <input
              class="ui-input"
              formControlName="idCardNumber"
              maxlength="50"
              autocomplete="off"
            />
          </ui-field>

          <h3 class="part span-2">Rattachement</h3>
          <ui-field
            class="span-2"
            label="Lot"
            [control]="form.controls.lotId"
            [hint]="
              lots().length > 0
                ? 'Seuls les lots que vous gérez. L’opérateur est celui qui détient le lot.'
                : 'Aucun lot attribué à un opérateur.'
            "
          >
            <select class="ui-input" formControlName="lotId">
              <option value="">Choisir…</option>
              @for (lot of lots(); track lot.id) {
                <option [value]="lot.id">{{ lot.label }}</option>
              }
            </select>
          </ui-field>
          @if (item) {
            <p class="ui-form__note span-2">
              Section : {{ item.sectionName ?? 'non affectée' }}. Elle est affectée par le chef
              secteur ; changer de lot la retire.
            </p>
          }

          <h3 class="part span-2">Culture</h3>
          <ui-field label="Village">
            <input class="ui-input" formControlName="village" maxlength="150" autocomplete="off" />
          </ui-field>
          <ui-field label="Clone">
            <input class="ui-input" formControlName="cloneName" maxlength="50" autocomplete="off" />
          </ui-field>
          <ui-field label="Année de plantation">
            <input
              class="ui-input"
              formControlName="plantedYear"
              inputmode="numeric"
              maxlength="4"
              autocomplete="off"
            />
          </ui-field>
          <ui-field label="Année de saignée" hint="Postérieure à l’année de plantation.">
            <input
              class="ui-input"
              formControlName="tappingYear"
              inputmode="numeric"
              maxlength="4"
              autocomplete="off"
            />
          </ui-field>
          <ui-field
            class="span-2"
            label="Année de destruction"
            hint="Refusée si des visites sont encore planifiées à partir de cette année."
          >
            <input
              class="ui-input"
              formControlName="destroyedYear"
              inputmode="numeric"
              maxlength="4"
              autocomplete="off"
            />
          </ui-field>

          <h3 class="part span-2">Géographie</h3>
          <ui-field
            label="Code de géoréférencement"
            hint="Unique ; rempli quand le contour existe."
          >
            <input class="ui-input" formControlName="geoCode" maxlength="50" autocomplete="off" />
          </ui-field>
          <ui-field
            label="Superficie déclarée (ha)"
            hint="Remplacée par la surface du contour s’il y en a un."
          >
            <input
              class="ui-input"
              formControlName="declaredHectares"
              inputmode="decimal"
              autocomplete="off"
            />
          </ui-field>
          <div class="contour span-2">
            <p class="ui-form__note">{{ contourLabel() }}</p>
            <button ui-button variant="secondary" type="button" (click)="geojson.click()">
              Importer un GeoJSON
            </button>
            <input
              #geojson
              type="file"
              class="file"
              accept=".geojson,.json,application/geo+json,application/json"
              aria-label="Choisir un contour GeoJSON"
              tabindex="-1"
              (change)="onGeoJson($event)"
            />
          </div>

          @if (error()) {
            <p class="ui-form__error span-2" role="alert">{{ error() }}</p>
          }
        </form>
      }
      <div dialogActions>
        <button ui-button variant="secondary" type="button" (click)="ref.close()">Annuler</button>
        <button
          ui-button
          variant="primary"
          type="submit"
          form="plantation-form"
          [loading]="store.saving()"
          [disabled]="loading()"
        >
          Enregistrer
        </button>
      </div>
    </ui-dialog-shell>
  `,
  styles: `
    .state {
      padding: 24px 0;
      color: var(--ink-500);
    }
    .part {
      margin-top: 8px;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--green-ink);
    }
    .part:first-child {
      margin-top: 0;
    }
    .contour {
      display: grid;
      gap: 8px;
      justify-items: start;
    }
    .contour .ui-form__note {
      justify-self: stretch;
    }
    .file {
      display: none;
    }
  `,
})
export class PlantationFormDialog {
  private readonly data = inject<PlantationFormData>(DIALOG_DATA);
  protected readonly ref = inject(DialogRef);
  protected readonly store = inject(PlantationsStore);
  private readonly settings = inject(SettingsStore);
  private readonly currentUser = inject(CurrentUser);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly item = this.data.item;
  protected readonly idCardTypes = (Object.keys(ID_CARD_LABEL) as IdCardType[]).map((value) => ({
    value,
    label: ID_CARD_LABEL[value],
  }));

  /** Lots proposés : ceux que l'utilisateur gère (les siens pour un chef secteur, tous pour l'administrateur). */
  protected readonly lots = computed(() => {
    const sectors = new Map(this.settings.sectors().map((s) => [s.id, s.code]));
    const admin = this.currentUser.isAdministrator();
    return ownLots(this.settings, this.currentUser)
      .map((l) => ({
        id: l.id,
        number: l.number,
        sector: sectors.get(l.sectorId) ?? '',
        label: admin ? `${sectors.get(l.sectorId) ?? ''} · Lot ${l.number}` : `Lot ${l.number}`,
      }))
      .sort((a, b) => a.sector.localeCompare(b.sector) || a.number - b.number);
  });

  protected readonly loading = signal(this.item !== null);
  protected readonly error = signal('');
  protected readonly maskedCard = signal('');
  private readonly geometry = signal<GeoGeometry | null>(null);
  private readonly geometryFile = signal('');
  private version: number | undefined;

  protected readonly contourLabel = computed(() => {
    if (this.geometryFile()) {
      return `Contour importé : ${this.geometryFile()}.`;
    }
    return this.item?.geolocated
      ? 'Un contour existe : il est gardé tant que vous n’en importez pas un autre.'
      : 'Aucun contour : la plantation sera « non géoréférencée » jusqu’à ce qu’un contour soit ajouté.';
  });

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
    nationalNumber: [''],
    code: [''],
    planterNationalNumber: [''],
    planterCode: [''],
    planterName: [''],
    planterContact: [''],
    idCardType: [''],
    idCardNumber: [''],
    lotId: ['', Validators.required],
    village: [''],
    cloneName: [''],
    plantedYear: [''],
    tappingYear: [''],
    destroyedYear: [''],
    geoCode: [''],
    declaredHectares: [''],
  });

  constructor() {
    this.settings.load();
    // Modification : le lot de la plantation est choisi dès que les lots sont chargés.
    effect(() => {
      if (this.item && !this.lotApplied && this.lots().length > 0) {
        const id = this.initialLot();
        if (id) {
          this.form.controls.lotId.setValue(id);
          this.lotApplied = true;
        }
      }
    });
    const item = this.item;
    if (item) {
      this.form.patchValue({
        name: item.name,
        nationalNumber: item.nationalNumber ?? '',
        code: item.code === item.name ? '' : item.code,
        planterNationalNumber:
          item.planter.nationalNumber === '—' ? '' : item.planter.nationalNumber,
        planterCode: item.planter.code ?? '',
        planterName: item.planter.name,
        village: item.village === '—' ? '' : item.village,
        cloneName: item.clone === '—' ? '' : item.clone,
        plantedYear: item.plantedYear ? String(item.plantedYear) : '',
        tappingYear: item.tappingYear ? String(item.tappingYear) : '',
        destroyedYear: item.destroyedYear ? String(item.destroyedYear) : '',
        geoCode: item.geoCode ?? '',
      });
      // Contact, pièce, version et superficie déclarée : lus dans le détail (le serveur ne les donne qu'à qui gère le lot).
      this.store
        .detail(item.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (d) => {
            this.version = d.version;
            this.maskedCard.set(d.idCardNumberMasked ?? '');
            this.form.patchValue({
              planterContact: d.contact ?? '',
              idCardType: d.idCardType ?? '',
              declaredHectares:
                d.declaredHectares !== null && d.declaredHectares !== undefined
                  ? String(d.declaredHectares)
                  : '',
            });
            this.loading.set(false);
          },
          error: (e: unknown) => {
            this.error.set(toApiError(e).message);
            this.loading.set(false);
          },
        });
    }
  }

  /** Le lot de la plantation modifiée : le seul de son secteur portant son numéro. */
  private readonly initialLot = computed(() => {
    const item = this.item;
    if (!item) {
      return '';
    }
    const sector = this.settings.sectors().find((s) => s.code === item.sectorCode);
    return (
      this.lots().find((l) => l.sector === item.sectorCode && l.number === item.lot)?.id ??
      this.settings.lots.items().find((l) => l.sectorId === sector?.id && l.number === item.lot)
        ?.id ??
      ''
    );
  });

  private lotApplied = false;

  protected async onGeoJson(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    if (file.size > MAX_GEOJSON_BYTES) {
      this.error.set('Le fichier dépasse 5 Mo.');
      return;
    }
    try {
      this.geometry.set(geometryFromGeoJson(await file.text()));
      this.geometryFile.set(file.name);
      this.error.set('');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Ce fichier n’a pas pu être lu.');
    }
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }
    const v = this.form.getRawValue();
    const planted = toNumber(v.plantedYear);
    const tapping = toNumber(v.tappingYear);
    const destroyed = toNumber(v.destroyedYear);
    const hectares = toNumber(v.declaredHectares);
    if ([planted, tapping, destroyed, hectares].some((n) => n !== null && Number.isNaN(n))) {
      this.error.set('Une année ou une superficie n’est pas un nombre valide.');
      return;
    }
    const yearsError = checkYears(planted, tapping, destroyed);
    if (yearsError) {
      this.error.set(yearsError);
      return;
    }
    this.error.set('');
    const geometry = this.geometry();
    const input: PlantationInput = {
      name: v.name.trim(),
      lotId: v.lotId,
      ...pick('nationalNumber', text(v.nationalNumber)),
      ...pick('code', text(v.code)),
      ...pick('planterNationalNumber', text(v.planterNationalNumber)),
      ...pick('planterCode', text(v.planterCode)),
      ...pick('planterName', text(v.planterName)),
      ...pick('planterContact', text(v.planterContact)),
      ...pick('idCardNumber', text(v.idCardNumber)),
      ...(v.idCardType ? { idCardType: v.idCardType as IdCardType } : {}),
      ...pick('geoCode', text(v.geoCode)),
      ...(geometry ? { geometry } : {}),
      ...(hectares !== null ? { declaredHectares: hectares } : {}),
      ...pick('village', text(v.village)),
      ...pick('clone', text(v.cloneName)),
      ...(planted !== null ? { plantedYear: planted } : {}),
      ...(tapping !== null ? { tappingYear: tapping } : {}),
      ...(destroyed !== null ? { destroyedYear: destroyed } : {}),
      ...(this.version !== undefined ? { expectedVersion: this.version } : {}),
    };
    const done = () => this.ref.close();
    const fail = (message: string) => this.error.set(message);
    if (this.item) {
      this.store.update(this.item.id, input, done, fail);
    } else {
      this.store.create(input, done, fail);
    }
  }
}

function pick<K extends keyof PlantationInput>(
  key: K,
  value: string | undefined,
): Partial<Record<K, string>> {
  return value === undefined ? {} : ({ [key]: value } as Partial<Record<K, string>>);
}
