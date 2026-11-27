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

import { ButtonComponent } from '@shared/ui/button/button.component';
import { DialogShellComponent } from '@shared/ui/dialog-shell/dialog-shell.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';
import { formatInteger } from '@shared/util/format';

import {
  ID_CARD_LABEL,
  STAGE_LABEL,
  type Plantation,
  type PlantationDetail,
} from './data/plantations.models';
import { PlantationsStore } from './state/plantations.store';

/** Fiche d'une plantation : lecture, et affectation à une section pour le chef secteur. */
@Component({
  selector: 'sysde-plantation-dialog',
  imports: [ButtonComponent, DialogShellComponent, StatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell
      [title]="p.code"
      [subtitle]="p.operator + ' · ' + p.sectorCode + ' ' + p.sectorName"
    >
      <div class="pills">
        <ui-status-pill [tone]="stageTone">{{ stageLabel }}</ui-status-pill>
        <ui-status-pill [tone]="p.geolocated ? 'green' : 'neutral'">{{
          p.geolocated ? 'Géolocalisée' : 'Non géolocalisée'
        }}</ui-status-pill>
      </div>
      <dl>
        <div>
          <dt>Nom</dt>
          <dd>{{ p.name }}</dd>
        </div>
        <div>
          <dt>N° national</dt>
          <dd>{{ p.nationalNumber ?? '—' }}</dd>
        </div>
        <div>
          <dt>Planteur</dt>
          <dd>{{ p.planter.name || '—' }}</dd>
        </div>
        <div>
          <dt>N° national du planteur</dt>
          <dd>{{ p.planter.nationalNumber }}</dd>
        </div>
        @if (detail(); as d) {
          @if (d.contact || d.idCardNumberMasked) {
            <div>
              <dt>Contact</dt>
              <dd>{{ d.contact ?? '—' }}</dd>
            </div>
            <div>
              <dt>Pièce</dt>
              <dd>{{ cardLabel(d) }}</dd>
            </div>
          }
        }
        <div>
          <dt>Village</dt>
          <dd>{{ p.village }}</dd>
        </div>
        <div>
          <dt>Lot</dt>
          <dd>Lot {{ p.lot }}</dd>
        </div>
        <div>
          <dt>Section</dt>
          <dd>{{ p.sectionName ?? 'Non affectée' }}</dd>
        </div>
        <div>
          <dt>Superficie</dt>
          <dd>{{ hectares }} ha</dd>
        </div>
        <div>
          <dt>Année de plantation</dt>
          <dd>{{ p.plantedYear || '—' }}</dd>
        </div>
        <div>
          <dt>Année de saignée</dt>
          <dd>{{ p.tappingYear ?? '—' }}</dd>
        </div>
        @if (p.destroyedYear) {
          <div>
            <dt>Année de destruction</dt>
            <dd>{{ p.destroyedYear }}</dd>
          </div>
        }
        <div>
          <dt>Clone</dt>
          <dd>{{ p.clone }}</dd>
        </div>
        @if (p.geoCode) {
          <div>
            <dt>Code de géoréférencement</dt>
            <dd>{{ p.geoCode }}</dd>
          </div>
        }
      </dl>
      @if (store.canAssign()) {
        <section class="assign" aria-label="Affectation à une section">
          <label for="assign-section">Affecter à une section</label>
          <select
            id="assign-section"
            class="ui-input"
            [value]="choice()"
            (change)="choice.set($any($event.target).value)"
          >
            <option value="">Non affectée</option>
            @for (s of sections(); track s.id) {
              <option [value]="s.id">{{ s.name }}</option>
            }
          </select>
          @if (sections().length === 0) {
            <small>Aucune section dans le lot {{ p.lot }} : créez-en une dans Paramètres.</small>
          }
          <button
            ui-button
            variant="primary"
            type="button"
            [disabled]="choice() === (p.sectionId ?? '')"
            [loading]="store.saving()"
            (click)="save()"
          >
            Enregistrer
          </button>
        </section>
      }
    </ui-dialog-shell>
  `,
  styles: `
    .pills {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 20px;
    }
    dl {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px 20px;
    }
    dt {
      font-size: 12px;
      font-weight: 500;
      color: var(--ink-500);
    }
    dd {
      margin-top: 2px;
      font-size: 14px;
      font-weight: 600;
    }
    .assign {
      display: grid;
      gap: 8px;
      margin-top: 24px;
      padding: 16px;
      border-radius: var(--radius-md);
      background: var(--neutral-100);
    }
    .assign label {
      font-size: 13.5px;
      font-weight: 700;
    }
    .assign small {
      color: var(--ink-500);
      font-size: 12px;
    }
    .assign button {
      justify-self: start;
    }
  `,
})
export class PlantationDialog {
  protected readonly p = inject<Plantation>(DIALOG_DATA);
  protected readonly store = inject(PlantationsStore);
  private readonly ref = inject(DialogRef);
  protected readonly sections = computed(() => this.store.sectionsOf(this.p));
  protected readonly choice = signal(this.p.sectionId ?? '');
  private readonly destroyRef = inject(DestroyRef);
  protected readonly stageLabel = STAGE_LABEL[this.p.stage];
  protected readonly stageTone =
    this.p.stage === 'SAIGNEE' ? 'green' : this.p.stage === 'DETRUITE' ? 'neutral' : 'amber';
  protected readonly hectares = formatInteger(this.p.hectares);
  /** Contact et pièce du planteur : le serveur ne les donne qu'à qui gère le lot de la plantation. */
  protected readonly detail = signal<PlantationDetail | null>(null);

  constructor() {
    if (this.store.canManage()) {
      this.store
        .detail(this.p.id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (d) => this.detail.set(d), error: () => undefined });
    }
  }

  protected cardLabel(d: PlantationDetail): string {
    const type = d.idCardType ? ID_CARD_LABEL[d.idCardType] : '';
    return [type, d.idCardNumberMasked].filter(Boolean).join(' · ') || '—';
  }

  protected save(): void {
    this.store.assign(this.p, this.choice() || null, () => this.ref.close());
  }
}
