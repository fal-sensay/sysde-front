import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  computed,
  inject,
  signal,
} from '@angular/core';

import { CurrentUser } from '@core/auth/current-user';
import { APP_CONFIG } from '@core/config/app-config';
import { ToastService } from '@core/notifications/toast.service';
import { firstValueFrom } from 'rxjs';
import { formatDate } from '@shared/util/format';
import { ButtonComponent } from '@shared/ui/button/button.component';
import { CardComponent } from '@shared/ui/card/card.component';
import { EmptyStateComponent } from '@shared/ui/empty-state/empty-state.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { StatusPillComponent } from '@shared/ui/status-pill/status-pill.component';
import { TABLE_FILE_ERROR, TABLE_FILE_PATTERN } from '@shared/util/table-file';

import { downloadPlanTemplate, readPlanFile } from '../data/planning.files';
import type { PlanLine } from '../data/planning.models';
import { PlantationChoices } from '../data/planning.plantations';
import { splitPlace } from '../data/planning.places';
import type { ImportResult } from '../data/planning.rules';
import { normalizeText, planStatusView } from '../data/planning.rules';
import { parsePlanSheets } from '../data/planning.sheets';
import { SettingsStore } from '../../settings/state/settings.store';
import { PlanningStore } from '../state/planning.store';
import { PlanImportDialog, type ImportChoice } from './import.dialog';
import { PlanObjectives } from '../ui/plan-objectives.component';
import { PlanCheckDialog } from './plan-check.dialog';
import { PlanLineDialog } from './line.dialog';
import { ActivityPlan } from '../ui/activity-plan.component';
import { PlanCalendar } from '../ui/plan-calendar.component';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const DRAWER = {
  panelClass: 'ui-drawer-panel',
  width: 'min(520px, 100vw)',
  height: '100%',
  maxHeight: '100vh',
  backdropClass: 'ui-dialog-backdrop',
} as const;

/** Élaboration du planning annuel : saisie ligne par ligne ou import d'un fichier Excel (ou CSV). */
@Component({
  selector: 'sysde-elaborer-tab',
  imports: [
    ActivityPlan,
    ButtonComponent,
    CardComponent,
    EmptyStateComponent,
    IconComponent,
    PlanCalendar,
    StatusPillComponent,
    PlanObjectives,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.status() === 'error' || settings.status() === 'error') {
      <ui-card>
        <ui-empty-state
          icon="alert"
          tone="red"
          title="Chargement impossible"
          [description]="store.status() === 'error' ? store.error() : settings.error()"
        >
          <button ui-button variant="primary" type="button" (click)="reload()">Réessayer</button>
        </ui-empty-state>
      </ui-card>
    } @else {
      <ui-card [heading]="'Planning ' + store.year()" [subheading]="subheading()">
        <div cardActions class="bar">
          @let view = statusView();
          <ui-status-pill [tone]="view.tone">{{ view.label }}</ui-status-pill>
          @if (store.canReopen()) {
            <button
              ui-button
              variant="secondary"
              type="button"
              [disabled]="store.saving()"
              (click)="reopening.set(true)"
            >
              Modifier le planning
            </button>
          }
          @if (store.editable()) {
            @if (store.dirty()) {
              <button
                ui-button
                variant="ghost"
                type="button"
                [disabled]="store.saving()"
                (click)="store.discard()"
              >
                Annuler
              </button>
              <button
                ui-button
                variant="secondary"
                type="button"
                [loading]="store.saving()"
                (click)="store.save()"
              >
                Enregistrer
              </button>
            }
            <button
              ui-button
              variant="primary"
              type="button"
              [disabled]="store.summary().count === 0 || store.saving()"
              (click)="confirming.set(true)"
            >
              {{ submitLabel() }}
            </button>
          }
        </div>

        @if (reopening()) {
          <div class="notice" data-tone="amber" role="alert">
            <p>
              <strong>Modifier le planning ?</strong> Il repasse en brouillon
              @if (isSectorHead()) {
                et sera validé d'office dès que vous l'aurez soumis de nouveau.
              } @else {
                : {{ store.proxy() ? 'son' : 'votre' }} chef secteur devra le valider de nouveau.
              }
              Les dates déjà réalisées sur le terrain ne peuvent pas être supprimées ni déplacées.
            </p>
            <div class="bar">
              <button ui-button variant="secondary" type="button" (click)="reopening.set(false)">
                Retour
              </button>
              <button
                ui-button
                variant="primary"
                type="button"
                [loading]="store.saving()"
                (click)="reopen()"
              >
                Rouvrir le planning
              </button>
            </div>
          </div>
        }

        @if (confirming()) {
          <div class="notice" data-tone="amber" role="alert">
            <p>
              <strong>{{ submitLabel() }} ?</strong>
              @if (isSectorHead()) {
                Le planning sera validé d'office. Vous pourrez le rouvrir pour le modifier.
              } @else {
                Le planning ne sera plus modifiable tant que {{ store.proxy() ? 'son' : 'votre' }}
                chef secteur ne l'a pas décidé ; une fois validé, vous pourrez le rouvrir.
              }
            </p>
            @if (store.notes().length > 0) {
              <p>
                <strong>À noter, sans empêcher la validation :</strong>
                @for (item of store.notes(); track item.label; let last = $last) {
                  {{ item.label }} ({{ item.first
                  }}{{ item.count > 1 ? ' et ' + (item.count - 1) + ' autre(s)' : '' }}){{
                    last ? '.' : ' ;'
                  }}
                }
              </p>
            }
            @if (store.anomalies().length > 0) {
              <p>
                <strong
                  >{{ store.anomalies().length }} activité{{
                    store.anomalies().length > 1 ? 's ne respectent' : ' ne respecte'
                  }}
                  pas la fréquence :</strong
                >
                @for (item of store.anomalies(); track item.label; let last = $last) {
                  {{ item.label }} ({{ item.issue }}){{ last ? '.' : ' ;' }}
                }
                Vous pouvez soumettre quand même, mais
                {{
                  isSectorHead()
                    ? 'pensez à les corriger.'
                    : 'le chef secteur ne pourra pas valider tant que ces dates ne sont pas corrigées.'
                }}
              </p>
            }
            <div class="bar">
              <button ui-button variant="secondary" type="button" (click)="confirming.set(false)">
                Retour
              </button>
              <button
                ui-button
                variant="primary"
                type="button"
                [loading]="store.saving()"
                (click)="submit()"
              >
                Confirmer
              </button>
            </div>
          </div>
        }

        @if (settings.status() === 'ready' && store.activities().length === 0) {
          <div class="notice" data-tone="amber" role="status">
            <p>
              Aucune activité n'est configurée pour {{ store.proxy() ? 'son' : 'votre' }} poste : le
              planning ne peut pas encore être élaboré. Demandez à un administrateur d'en ajouter
              dans Paramètres, onglet Activités.
            </p>
          </div>
        }

        @if (store.plan(); as plan) {
          @if (plan.rejection && plan.status === 'BROUILLON') {
            <div class="notice" data-tone="red" role="status">
              <p>
                <strong>Planning rejeté le {{ formatDate(plan.rejection.date) }}.</strong>
                {{ plan.rejection.reason }} Corrigez-le puis soumettez-le à nouveau.
              </p>
            </div>
          } @else if (plan.status === 'SOUMIS') {
            <div class="notice" data-tone="amber" role="status">
              <p>
                Planning soumis : il attend la validation
                {{ store.proxy() ? 'du' : 'de votre' }} chef secteur et n'est plus modifiable.
              </p>
            </div>
          } @else if (plan.status === 'VALIDE') {
            <div class="notice" data-tone="green" role="status">
              <p>
                @if (isSectorHead()) {
                  Planning validé d'office : le planning d'un chef secteur n'a pas de validateur.
                } @else {
                  Planning validé par {{ store.proxy() ? 'le' : 'votre' }} chef secteur.
                }
                Vous pouvez le modifier à tout moment avec « Modifier le planning ».
              </p>
            </div>
          } @else {
            <div class="notice" data-tone="neutral">
              <p>
                @if (store.proxy()) {
                  Ajoutez les activités une à une, ou importez un fichier Excel pour cette personne
                  (le modèle est téléchargeable ci-dessous).
                } @else {
                  Ajoutez vos activités une à une, ou importez un fichier Excel (le modèle est
                  téléchargeable ci-dessous).
                }
                @if (isSectorHead()) {
                  {{ store.proxy() ? 'Ce planning' : 'Votre planning' }} sera validé d'office.
                } @else {
                  Soumettez-le ensuite {{ store.proxy() ? 'au' : 'à votre' }} chef secteur.
                }
              </p>
            </div>
          }
        }

        <div class="toolbar">
          <div class="seg" role="group" aria-label="Affichage du planning">
            <button
              type="button"
              [attr.aria-pressed]="display() === 'activities'"
              (click)="display.set('activities')"
            >
              Activités
            </button>
            <button
              type="button"
              [attr.aria-pressed]="display() === 'calendar'"
              (click)="display.set('calendar')"
            >
              Calendrier
            </button>
          </div>
          <div class="bar">
            <button
              ui-button
              variant="secondary"
              type="button"
              [loading]="downloading()"
              (click)="downloadTemplate()"
            >
              <ui-icon name="download" /> Modèle Excel
            </button>
            <button
              ui-button
              variant="secondary"
              type="button"
              [disabled]="store.activities().length === 0"
              (click)="verifyPlan()"
            >
              <ui-icon name="check" />
              {{ store.proxy() ? 'Vérifier ce planning' : 'Vérifier mon planning' }}
            </button>
            <button
              ui-button
              variant="primary"
              type="button"
              [disabled]="!store.editable() || store.activities().length === 0"
              [attr.title]="store.editable() ? null : 'Le planning n’est plus modifiable.'"
              (click)="file.click()"
            >
              <ui-icon name="upload" />
              {{ store.proxy() ? 'Importer un planning' : 'Importer mon planning' }}
            </button>
          </div>
        </div>

        @if (store.overview().length > 0 && display() !== 'activities') {
          <sysde-plan-objectives [objectives]="store.overview()" />
        }

        @if (display() === 'activities') {
          <sysde-activity-plan />
        } @else {
          <sysde-plan-calendar
            [year]="store.year()"
            [lines]="store.draft()"
            [pinDetail]="true"
            [categoryOf]="categoryOf"
            [labelOf]="labelOf"
            [editable]="store.editable()"
            (lineEdit)="openLine($event)"
            (dayAdd)="openLine(null, $event)"
          />
        }
        <input
          #file
          type="file"
          class="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-label="Choisir un fichier de planning (Excel ou CSV)"
          tabindex="-1"
          (change)="onFile($event)"
        />
      </ui-card>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    /* Apparition douce au chargement (comme le Reporting) : la carte, puis la barre d'outils. */
    ui-card {
      animation: rise-in 0.5s var(--ease) backwards;
    }
    .toolbar,
    .notice {
      animation: rise-in 0.5s var(--ease) 120ms backwards;
    }
    @keyframes rise-in {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      ui-card,
      .toolbar,
      .notice {
        animation: none;
      }
    }
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .notice {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin: 16px 0 4px;
      padding: 12px 14px;
      border-radius: var(--radius-md);
      background: var(--green-50);
      color: var(--ink-700);
      font-size: 13px;
      line-height: 1.5;
    }
    .notice[data-tone='amber'] {
      background: var(--amber-100);
      color: var(--amber-700);
    }
    .notice[data-tone='red'] {
      background: var(--red-100);
      color: var(--red-700);
    }
    .notice[data-tone='green'] {
      background: var(--ok-100);
      color: var(--ok-700);
    }
    .notice[data-tone='neutral'] {
      background: var(--neutral-100);
      color: var(--neutral-700);
    }
    .file {
      display: none;
    }
    sysde-plan-objectives {
      margin-top: 16px;
    }
    sysde-plan-objectives {
      margin-bottom: 12px;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin: 16px 0 12px;
    }
    .seg {
      display: inline-flex;
      padding: 3px;
      border: 1px solid var(--line);
      border-radius: var(--radius-md);
      background: var(--neutral-100);
    }
    .seg button {
      height: 32px;
      padding: 0 14px;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--ink-700);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .seg button[aria-pressed='true'] {
      background: var(--paper);
      color: var(--green-800);
      box-shadow: var(--shadow-sm);
    }
    .seg button:focus-visible {
      outline: 2px solid var(--spark-green);
      outline-offset: 1px;
    }
  `,
})
export class ElaborerTab {
  protected readonly store = inject(PlanningStore);
  protected readonly settings = inject(SettingsStore);
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly toast = inject(ToastService);
  private readonly currentUser = inject(CurrentUser);
  private readonly demo = inject(APP_CONFIG).useDemoData;
  private readonly plantations = inject(PlantationChoices);
  /** Le titulaire du planning affiché est chef secteur (soi-même ou, pour la secrétaire, lui). */
  protected readonly isSectorHead = this.store.ownerIsSectorHead;
  protected readonly formatDate = formatDate;
  protected readonly display = signal<'activities' | 'calendar'>('activities');
  protected readonly confirming = signal(false);
  protected readonly reopening = signal(false);
  protected readonly downloading = signal(false);

  protected readonly statusView = computed(() => {
    const plan = this.store.plan();
    return planStatusView(plan ?? { status: 'BROUILLON' });
  });
  protected readonly submitLabel = computed(() => {
    if (this.store.proxy()) {
      return this.isSectorHead() ? 'Valider le planning' : 'Soumettre au chef secteur';
    }
    return this.isSectorHead() ? 'Valider mon planning' : 'Soumettre';
  });
  protected readonly subheading = computed(() => {
    const { count, days } = this.store.summary();
    if (count === 0) {
      return 'Aucune activité prévue.';
    }
    const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
    return `${plural(count, 'activité')} · ${plural(days, 'jour')}`;
  });

  protected readonly categoryOf = (id: string) => this.store.categoryOf(id);
  protected readonly labelOf = (id: string) => this.store.activityLabel(id);

  /** Ouvre la fenêtre d'une ligne ; `date` propose le jour choisi dans le calendrier. */
  protected verifyPlan(): void {
    this.dialog.open(PlanCheckDialog, {
      panelClass: 'ui-dialog-panel',
      width: 'min(560px, calc(100vw - 32px))',
      backdropClass: 'ui-dialog-backdrop',
      injector: this.injector,
    });
  }

  protected openLine(line: PlanLine | null, date?: string): void {
    this.dialog.open(PlanLineDialog, {
      ...DRAWER,
      data: { item: line, date },
      injector: this.injector,
    });
  }

  protected reload(): void {
    if (this.settings.status() === 'error') {
      this.settings.load();
    }
    this.store.load();
  }

  protected submit(): void {
    this.confirming.set(false);
    this.store.submit();
  }

  protected reopen(): void {
    this.store.reopen(() => this.reopening.set(false));
  }

  protected async downloadTemplate(): Promise<void> {
    this.downloading.set(true);
    try {
      downloadPlanTemplate(this.store.year(), this.store.activities());
    } catch {
      this.toast.show("Le modèle n'a pas pu être généré. Réessayez.", 'error');
    } finally {
      this.downloading.set(false);
    }
  }

  /**
   * Back réel : une visite cite l'identifiant de la plantation, pas son nom. On retrouve chaque plantation du fichier
   * dans la liste de son lot (numéro de lot du lieu, ou lot du titulaire) ; celles qu'on ne retrouve pas sont des erreurs.
   * Démonstration : le nom en texte libre suffit.
   */
  private async withPlantationIds(result: ImportResult): Promise<ImportResult> {
    if (this.demo || result.errors.length > 0 || !result.lines.some((l) => l.plantation)) {
      return result;
    }
    const ownLot = this.store.proxy() ? undefined : this.currentUser.user().lot?.number;
    const byLot = new Map<number, readonly { id: string; name: string; label: string }[]>();
    const errors = [...result.errors];
    const lines = [];
    for (const [index, line] of result.lines.entries()) {
      const source = result.sources?.[index];
      const at = { row: source?.row ?? 0 };
      const where = source ? `Feuille « ${source.sheet} » : ` : '';
      if (!line.plantation) {
        lines.push(line);
        continue;
      }
      const lot = splitPlace(line.place).lotNumber ?? ownLot;
      if (lot === undefined) {
        errors.push({
          ...at,
          message: `${where}indiquez le lot (« Lot 3 ») pour retrouver la plantation « ${line.plantation} ».`,
        });
        continue;
      }
      if (!byLot.has(lot)) {
        byLot.set(lot, await firstValueFrom(this.plantations.forLot(lot)));
      }
      const wanted = normalizeText(line.plantation);
      const found = byLot
        .get(lot)!
        .find(
          (c) =>
            normalizeText(c.name) === wanted ||
            normalizeText(c.label.split(' · ')[0] ?? '') === wanted,
        );
      if (found) {
        lines.push({ ...line, plantation: found.name, plantationId: found.id });
      } else {
        errors.push({
          ...at,
          message: `${where}la plantation « ${line.plantation} » n'existe pas dans le lot ${lot}.`,
        });
      }
    }
    return { lines, errors, sources: result.sources };
  }

  protected async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    if (!TABLE_FILE_PATTERN.test(file.name)) {
      this.toast.show(TABLE_FILE_ERROR, 'error');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      this.toast.show('Le fichier dépasse 5 Mo.', 'error');
      return;
    }
    try {
      const sheets = await readPlanFile(file);
      const result = await this.withPlantationIds(
        parsePlanSheets(sheets, this.store.year(), this.store.activities()),
      );
      this.dialog
        .open<ImportChoice>(PlanImportDialog, {
          ...DRAWER,
          data: { fileName: file.name, result, existing: this.store.draft().length },
          injector: this.injector,
        })
        .closed.subscribe((choice) => {
          if (choice) {
            const message = this.store.importLines(result.lines, choice);
            this.toast.show(
              message ?? 'Les activités ont été ajoutées. Pensez à enregistrer.',
              message ? 'error' : 'success',
            );
          }
        });
    } catch {
      this.toast.show("Ce fichier n'a pas pu être lu. Utilisez le modèle Excel.", 'error');
    }
  }
}
