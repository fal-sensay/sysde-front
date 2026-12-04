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
import { formatDecimal, formatInteger } from '@shared/util/format';

import {
  ID_CARD_LABEL,
  STAGE_LABEL,
  type Plantation,
  type PlantationDetail,
} from './data/plantations.models';
import { lifeOf } from './data/plantations.rules';
import { PlantationsStore } from './state/plantations.store';

/** Résultat de la fermeture : « edit » quand l'utilisateur demande à modifier la plantation. */
export type PlantationDialogResult = 'edit';

/** Fiche d'une plantation (tiroir) : lecture, affectation à une section pour le chef secteur, accès à la modification. */
@Component({
  selector: 'sysde-plantation-dialog',
  imports: [ButtonComponent, DialogShellComponent, StatusPillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-dialog-shell
      [title]="'Plantation ' + p.code"
      [subtitle]="p.operator + ' · Secteur ' + p.sectorCode + ' ' + p.sectorName"
    >
      <div class="pills">
        <ui-status-pill [tone]="stageTone">{{ stageLabel }}</ui-status-pill>
        <ui-status-pill [tone]="p.geolocated ? 'green' : 'neutral'">{{
          p.geolocated ? 'Géolocalisée' : 'Non géolocalisée'
        }}</ui-status-pill>
        <ui-status-pill tone="neutral">
          Lot {{ p.lot }} · {{ p.sectionName ?? 'Non affectée' }}
        </ui-status-pill>
      </div>

      @if (store.canAssign()) {
        <section
          class="assign"
          [class.assign--todo]="!p.sectionId"
          aria-label="Affectation à une section"
        >
          <div class="assign__head">
            <label for="assign-section">Affectation à une section</label>
            <span class="assign__state">{{ p.sectionName ?? 'Non affectée' }}</span>
          </div>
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

      <section class="figures" aria-label="Chiffres clés">
        <div class="figure">
          <span class="label">Superficie</span>
          <strong class="num">{{ hectares }} ha</strong>
          <small>{{ declared() }}</small>
        </div>
        <div class="figure">
          <span class="label">Âge</span>
          <strong class="num">{{ ageText() }}</strong>
          <small>{{ p.plantedYear ? 'planté en ' + p.plantedYear : 'année inconnue' }}</small>
        </div>
        <div class="figure">
          <span class="label">{{ life().tappingUpcoming ? 'Saignée' : 'En saignée' }}</span>
          <strong class="num">{{ tappingText() }}</strong>
          <small>{{ tappingNote() }}</small>
        </div>
        <div class="figure">
          <span class="label">Clone</span>
          <strong>{{ p.clone || '—' }}</strong>
        </div>
      </section>

      @if (life().timeline; as t) {
        <section class="block" aria-label="Vie de la plantation">
          <h3>Vie de la plantation</h3>
          <div class="life">
            <span class="life__now" [style.left.%]="t.nowPercent">
              <span class="life__tag">Aujourd’hui · {{ year }}</span>
              <span class="life__stem"></span>
            </span>
            <div class="life__bar" role="img" [attr.aria-label]="lifeSummary()">
              <span class="life__young" [style.width.%]="t.youngPercent"></span>
              <span
                class="life__tapped"
                [style.left.%]="t.youngPercent"
                [style.width.%]="t.tappedPercent"
              ></span>
            </div>
            <div class="life__years">
              <span
                ><b class="num">{{ t.start }}</b
                >Plantation</span
              >
              <span
                ><b class="num">{{ p.tappingYear ?? '—' }}</b
                >Saignée</span
              >
              <span
                ><b class="num">{{ p.destroyedYear ?? '—' }}</b
                >Destruction</span
              >
            </div>
          </div>
          <div class="keys">
            <span><i class="sw sw--young"></i>CNER (jeune)</span>
            <span><i class="sw sw--tapped"></i>CER (en saignée)</span>
          </div>
        </section>
      }

      <section class="block" aria-label="Planteur">
        <h3>
          <span class="avatar" aria-hidden="true">{{ initials }}</span>
          Planteur
        </h3>
        <dl>
          <div>
            <dt>Nom</dt>
            <dd>{{ p.planter.name || '—' }}</dd>
          </div>
          <div>
            <dt>N° national</dt>
            <dd class="num">{{ p.planter.nationalNumber || '—' }}</dd>
          </div>
          @if (detail(); as d) {
            @if (d.contact || d.idCardNumberMasked) {
              <div>
                <dt>Contact</dt>
                <dd class="num">{{ d.contact ?? '—' }}</dd>
              </div>
              <div>
                <dt>Pièce</dt>
                <dd class="num">{{ cardLabel(d) }}</dd>
              </div>
            }
          }
        </dl>
        <p class="note">
          {{
            detail()?.contact || detail()?.idCardNumberMasked
              ? 'Contact et pièce visibles seulement par ceux qui gèrent ce lot.'
              : 'Contact et pièce réservés à ceux qui gèrent ce lot.'
          }}
        </p>
      </section>

      <section class="block" aria-label="Localisation">
        <h3>Localisation</h3>
        <dl>
          <div>
            <dt>Village</dt>
            <dd>{{ p.village || '—' }}</dd>
          </div>
          <div>
            <dt>Secteur</dt>
            <dd>{{ p.operator }} · {{ p.sectorCode }} {{ p.sectorName }}</dd>
          </div>
          <div>
            <dt>Lot · Section</dt>
            <dd>Lot {{ p.lot }} · {{ p.sectionName ?? 'non affectée' }}</dd>
          </div>
          <div>
            <dt>Géoréférencement</dt>
            <dd class="num">{{ p.geoCode ?? '—' }}</dd>
          </div>
        </dl>
      </section>

      <section class="block block--slim" aria-label="Identification">
        <dl>
          <div>
            <dt>Nom de la plantation</dt>
            <dd>{{ p.name || '—' }}</dd>
          </div>
          <div>
            <dt>N° national</dt>
            <dd class="num">{{ p.nationalNumber ?? '—' }}</dd>
          </div>
        </dl>
      </section>

      <div dialogActions class="actions">
        @if (detail(); as d) {
          @if (d.version > 0) {
            <span class="version num">Version {{ d.version }}</span>
          }
        }
        <button ui-button variant="secondary" type="button" (click)="ref.close()">Fermer</button>
        @if (store.canManage()) {
          <button ui-button variant="primary" type="button" (click)="ref.close('edit')">
            Modifier
          </button>
        }
      </div>
    </ui-dialog-shell>
  `,
  styles: `
    .pills {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 16px;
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
      gap: 16px 20px;
      margin-bottom: 16px;
      padding: 16px 20px;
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
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .figure small {
      font-size: 12px;
      color: var(--ink-500);
    }

    .block {
      margin-bottom: 16px;
      padding: 16px 18px;
      border: 1px solid var(--line);
      border-radius: var(--radius-xl);
      background: var(--paper);
    }
    .block--slim {
      padding-block: 6px;
    }
    h3 {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 10px;
      font-size: 14px;
      font-weight: 700;
    }
    .avatar {
      display: grid;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: 999px;
      background: var(--green-100);
      color: var(--green-ink);
      font-size: 12px;
      font-weight: 700;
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
      color: var(--ink-500);
    }
    dd {
      margin: 0;
      font-weight: 600;
      text-align: right;
    }
    .note {
      margin: 8px 0 0;
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--ink-500);
    }

    .life {
      position: relative;
      padding-top: 34px;
    }
    .life__now {
      position: absolute;
      top: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      transform: translateX(-50%);
    }
    .life__tag {
      padding: 3px 8px;
      border-radius: 6px;
      background: var(--ink-900);
      color: var(--paper);
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    .life__stem {
      width: 2px;
      height: 12px;
      background: var(--ink-900);
    }
    .life__bar {
      position: relative;
      height: 12px;
      overflow: hidden;
      border-radius: 999px;
      background: var(--neutral-100);
    }
    .life__young,
    .life__tapped {
      position: absolute;
      top: 0;
      bottom: 0;
    }
    .life__young {
      left: 0;
      background: var(--green-300);
    }
    .life__tapped {
      background: var(--chart-green);
    }
    .life__years {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin-top: 10px;
      font-size: 12px;
      color: var(--ink-500);
    }
    .life__years span {
      display: flex;
      flex-direction: column;
    }
    .life__years span:last-child {
      text-align: right;
    }
    .life__years b {
      color: var(--ink-900);
      font-size: 12px;
    }
    .keys {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      margin-top: 12px;
      font-size: 12px;
      color: var(--ink-500);
    }
    .keys span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .sw {
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }
    .sw--young {
      background: var(--green-300);
    }
    .sw--tapped {
      background: var(--chart-green);
    }

    .assign {
      display: grid;
      gap: 12px;
      margin-bottom: 16px;
      padding: 16px 18px;
      border: 1px solid var(--line);
      border-radius: var(--radius-xl);
      background: var(--neutral-100);
    }
    .assign--todo {
      border-color: var(--amber-100);
      background: color-mix(in srgb, var(--amber-100) 45%, var(--paper));
    }
    .assign__head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .assign label {
      font-size: 14px;
      font-weight: 700;
    }
    .assign__state {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-500);
    }
    .assign--todo .assign__state {
      color: var(--amber-700);
    }
    .assign small {
      color: var(--ink-500);
      font-size: 12px;
    }
    .assign button {
      justify-self: start;
    }

    .actions {
      display: flex;
      flex: 1;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;
    }
    .version {
      margin-right: auto;
      font-size: 12px;
      color: var(--ink-500);
    }
  `,
})
export class PlantationDialog {
  protected readonly p = inject<Plantation>(DIALOG_DATA);
  protected readonly store = inject(PlantationsStore);
  protected readonly ref = inject<DialogRef<PlantationDialogResult>>(DialogRef);
  protected readonly sections = computed(() => this.store.sectionsOf(this.p));
  protected readonly choice = signal(this.p.sectionId ?? '');
  private readonly destroyRef = inject(DestroyRef);
  protected readonly stageLabel = STAGE_LABEL[this.p.stage];
  protected readonly stageTone =
    this.p.stage === 'SAIGNEE' ? 'green' : this.p.stage === 'DETRUITE' ? 'neutral' : 'amber';
  protected readonly hectares = formatInteger(this.p.hectares);
  protected readonly year = new Date().getFullYear();
  protected readonly life = computed(() => lifeOf(this.p, this.year));
  protected readonly initials = (this.p.planter.name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
  /** Contact et pièce du planteur : le serveur ne les donne qu'à qui gère le lot de la plantation. */
  protected readonly detail = signal<PlantationDetail | null>(null);

  protected readonly declared = computed(() => {
    const declared = this.detail()?.declaredHectares;
    return declared ? `déclarée : ${formatDecimal(declared)} ha` : '';
  });
  protected readonly ageText = computed(() => {
    const age = this.life().age;
    return age === undefined ? '—' : `${age} an${age > 1 ? 's' : ''}`;
  });
  protected readonly tappingText = computed(() => {
    const life = this.life();
    if (life.tappingUpcoming) {
      return String(this.p.tappingYear);
    }
    const years = life.tappingYears;
    return years === undefined ? '—' : `${years} an${years > 1 ? 's' : ''}`;
  });
  protected readonly tappingNote = computed(() => {
    const life = this.life();
    if (life.tappingUpcoming) {
      return 'début prévu';
    }
    if (life.tappingYears === undefined) {
      return 'pas encore commencée';
    }
    return this.p.destroyedYear
      ? `de ${this.p.tappingYear} à ${this.p.destroyedYear}`
      : `depuis ${this.p.tappingYear}`;
  });
  protected readonly lifeSummary = computed(() => {
    const parts = [`Plantée en ${this.p.plantedYear}`];
    if (this.p.tappingYear) {
      parts.push(`saignée à partir de ${this.p.tappingYear}`);
    }
    if (this.p.destroyedYear) {
      parts.push(`détruite en ${this.p.destroyedYear}`);
    }
    return parts.join(', ');
  });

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
