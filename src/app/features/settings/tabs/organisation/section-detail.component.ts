import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';

import { ButtonComponent } from '@shared/ui/button/button.component';
import { IconComponent } from '@shared/ui/icon/icon.component';
import { formatDecimal } from '@shared/util/format';

import type { Plantation } from '../../../plantations/data/plantations.models';
import { assignablePlantations, plantationsOfSection } from '../../data/organisation.rules';
import type { SectionView } from '../../data/organisation.rules';
import type { Group } from '../../data/settings.models';
import { hasVillage, normalizeLabel } from '../../data/settings.rules';

export type DetailTab = 'villages' | 'groups' | 'plantations';

/**
 * Détail d'une section : son moniteur, ses villages, ses groupes de vulgarisation et ses plantations (affectation en
 * masse). Ne parle pas au serveur : il émet des demandes que l'écran « Sections » exécute.
 */
@Component({
  selector: 'sysde-section-detail',
  imports: [ButtonComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <div>
        <h3>{{ section().name }}</h3>
        <div class="meta">
          <span class="pill green">Lot {{ section().lotNumber }}</span>
          @if (section().monitorName) {
            <span class="mon"
              ><span class="av">{{ initials(section().monitorName) }}</span
              ><b>{{ section().monitorName }}</b> · moniteur</span
            >
          } @else {
            <span class="pill red">Sans moniteur</span>
          }
          @if (section().description) {
            <span class="desc">{{ section().description }}</span>
          }
        </div>
      </div>
      <button ui-button variant="secondary" type="button" (click)="edit.emit()">
        <ui-icon name="edit" /> Modifier
      </button>
    </div>

    @if (!section().monitorId) {
      <p class="alert" role="alert">
        <ui-icon name="alert" />
        <span
          >Cette section n’a pas de moniteur : ses groupes et ses visites ne peuvent pas être
          suivis.
          <button type="button" class="linklike" (click)="edit.emit()">Choisir un moniteur</button>
        </span>
      </p>
    }

    <div class="tabs" role="tablist" aria-label="Contenu de la section">
      @for (t of tabs(); track t.id) {
        <button
          type="button"
          role="tab"
          class="tab"
          [class.on]="tab() === t.id"
          [attr.aria-selected]="tab() === t.id"
          (click)="tab.set(t.id)"
        >
          {{ t.label }} <em>{{ t.count }}</em>
        </button>
      }
    </div>

    <div class="pane">
      @switch (tab()) {
        @case ('villages') {
          <p class="hint">
            Les villages de cette section. Un groupe de vulgarisation choisit son village parmi
            cette liste.
          </p>
          <ul class="vil">
            @for (v of section().villages; track v) {
              <li class="vp">
                {{ v }}
                @if (villageUsed(v)) {
                  <small>· utilisé</small>
                }
                <button type="button" [attr.aria-label]="'Retirer ' + v" (click)="removeVillage(v)">
                  ×
                </button>
              </li>
            } @empty {
              <li class="hint">Aucun village pour l’instant.</li>
            }
          </ul>
          <div class="add">
            <input
              class="ui-input"
              autocomplete="off"
              maxlength="80"
              placeholder="Ajouter un village…"
              aria-label="Nouveau village"
              [value]="draft()"
              (input)="draft.set($any($event.target).value); localError.set('')"
              (keydown.enter)="addVillage()"
            />
            <button ui-button variant="primary" type="button" (click)="addVillage()">
              Ajouter
            </button>
          </div>
          @if (villageError()) {
            <p class="err" role="alert">{{ villageError() }}</p>
          }
          @if (suggestions().length > 0) {
            <p class="sug">
              Villages des plantations du lot {{ section().lotNumber }} :
              @for (v of suggestions(); track v) {
                <button type="button" (click)="suggest(v)">+ {{ v }}</button>
              }
            </p>
          }
        }
        @case ('groups') {
          <div class="toolbar">
            <p class="hint">
              Groupes que {{ section().monitorName ?? 'le moniteur' }} visite pour expliquer les
              techniques agricoles.
            </p>
            <button
              ui-button
              variant="primary"
              type="button"
              [disabled]="!section().monitorId"
              (click)="newGroup.emit()"
            >
              <ui-icon name="plus" /> Nouveau groupe
            </button>
          </div>
          @if (section().groups.length === 0) {
            <p class="empty">Aucun groupe dans cette section.</p>
          } @else {
            <table>
              <caption class="sr-only">
                Groupes de vulgarisation de la section
                {{
                  section().name
                }}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Groupe</th>
                  <th scope="col">Village</th>
                  <th scope="col">Délégué</th>
                  <th scope="col">Moniteur</th>
                  <th scope="col"><span class="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                @for (g of section().groups; track g.id) {
                  <tr>
                    <td>
                      <b>{{ g.name }}</b>
                    </td>
                    <td>{{ g.village || '—' }}</td>
                    <td>{{ g.delegate || '—' }}</td>
                    <td>
                      <span class="lock"
                        ><ui-icon name="lock" /> {{ section().monitorName ?? '—' }}</span
                      >
                    </td>
                    <td class="act">
                      <button ui-button variant="ghost" type="button" (click)="editGroup.emit(g)">
                        Modifier
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          }
        }
        @case ('plantations') {
          <div class="two">
            <div class="col">
              <div class="col-h">
                Affectées à cette section
                <small>{{ mine().length }} · {{ ha(mineHectares()) }} ha</small>
              </div>
              <div class="rows">
                @for (p of mine(); track p.id) {
                  <div class="pr">
                    <div class="t">
                      <b>{{ p.name || p.code }}</b>
                      <small>{{ p.code }} · {{ p.village || 'village inconnu' }}</small>
                    </div>
                    <span class="ha">{{ ha(p.hectares) }} ha</span>
                    <button type="button" class="x" (click)="unassign.emit(p)">Retirer</button>
                  </div>
                } @empty {
                  <p class="empty">Aucune plantation affectée.</p>
                }
              </div>
            </div>
            <div class="col">
              <div class="col-h">
                Non affectées du lot {{ section().lotNumber }} <small>{{ free().length }}</small>
              </div>
              @if (freeVillages().length > 1) {
                <div class="col-f">
                  <button
                    type="button"
                    class="f"
                    [class.on]="!villageFilter()"
                    (click)="villageFilter.set('')"
                  >
                    Tous
                  </button>
                  @for (v of freeVillages(); track v) {
                    <button
                      type="button"
                      class="f"
                      [class.on]="villageFilter() === v"
                      (click)="villageFilter.set(v)"
                    >
                      {{ v }}
                    </button>
                  }
                </div>
              }
              <div class="rows">
                @for (p of shownFree(); track p.id) {
                  <label class="pr" [class.match]="inSectionVillage(p)">
                    <input
                      type="checkbox"
                      [checked]="selectable().has(p.id)"
                      (change)="toggle(p.id)"
                      [attr.aria-label]="'Choisir ' + (p.name || p.code)"
                    />
                    <span class="t">
                      <b>{{ p.name || p.code }}</b>
                      <small>{{ p.code }} · {{ p.village || 'village inconnu' }}</small>
                    </span>
                    <span class="ha">{{ ha(p.hectares) }} ha</span>
                  </label>
                } @empty {
                  <p class="empty">Toutes les plantations du lot sont affectées.</p>
                }
              </div>
              <div class="col-a">
                <button
                  ui-button
                  variant="secondary"
                  type="button"
                  [disabled]="matching().length === 0"
                  (click)="pickMatching()"
                >
                  Cocher ceux de ses villages ({{ matching().length }})
                </button>
                <button
                  ui-button
                  variant="primary"
                  type="button"
                  [disabled]="selectable().size === 0 || assigning()"
                  [loading]="assigning()"
                  (click)="assignPicked()"
                >
                  Affecter {{ selectable().size || '' }}
                </button>
              </div>
            </div>
          </div>
          <p class="hint">
            Une plantation n’appartient qu’à une section à la fois. Les lignes sur fond vert sont
            dans un village de cette section.
          </p>
        }
      }
    </div>
  `,
  styleUrl: './section-detail.component.scss',
})
export class SectionDetailComponent {
  readonly section = input.required<SectionView>();
  readonly plantations = input.required<readonly Plantation[]>();
  readonly sectorCode = input.required<string>();
  readonly assigning = input(false);

  readonly edit = output<void>();
  readonly newGroup = output<void>();
  readonly editGroup = output<Group>();
  /** Nouvelle liste complète des villages (remplacement en bloc). */
  readonly villagesChange = output<readonly string[]>();
  readonly assign = output<readonly Plantation[]>();
  readonly unassign = output<Plantation>();
  /** Erreur de saisie à afficher sous le champ (renvoyée par l'écran quand le serveur refuse). */
  readonly villageRefusal = input('');

  protected readonly tab = signal<DetailTab>('villages');
  /** Une autre section : saisie, erreur, filtre et sélection repartent à zéro (l'onglet reste). */
  private readonly sectionId = computed(() => this.section().id);
  protected readonly draft = linkedSignal({ source: this.sectionId, computation: () => '' });
  protected readonly localError = linkedSignal({ source: this.sectionId, computation: () => '' });
  protected readonly villageError = computed(() => this.localError() || this.villageRefusal());
  protected readonly villageFilter = linkedSignal({
    source: this.sectionId,
    computation: () => '',
  });
  protected readonly picked = linkedSignal<string, ReadonlySet<string>>({
    source: this.sectionId,
    computation: () => new Set(),
  });

  protected readonly mine = computed(() =>
    plantationsOfSection(this.plantations(), this.section().id),
  );
  protected readonly mineHectares = computed(() => this.mine().reduce((s, p) => s + p.hectares, 0));
  protected readonly free = computed(() =>
    [
      ...assignablePlantations(this.plantations(), this.section().lotNumber, this.sectorCode()),
    ].sort(
      (a, b) =>
        Number(this.inSectionVillage(b)) - Number(this.inSectionVillage(a)) ||
        (a.village ?? '').localeCompare(b.village ?? '', 'fr'),
    ),
  );
  protected readonly freeVillages = computed(() => [
    ...new Set(
      this.free()
        .map((p) => p.village)
        .filter((v): v is string => !!v),
    ),
  ]);
  protected readonly shownFree = computed(() =>
    this.villageFilter()
      ? this.free().filter((p) => p.village === this.villageFilter())
      : this.free(),
  );
  protected readonly matching = computed(() => this.free().filter((p) => this.inSectionVillage(p)));
  protected readonly suggestions = computed(() =>
    this.freeVillages()
      .concat(
        this.mine()
          .map((p) => p.village)
          .filter((v): v is string => !!v),
      )
      .filter((v, i, all) => all.indexOf(v) === i && !hasVillage(this.section().villages, v))
      .slice(0, 8),
  );
  protected readonly tabs = computed(() => [
    { id: 'villages' as const, label: 'Villages', count: this.section().villages.length },
    { id: 'groups' as const, label: 'Groupes', count: this.section().groups.length },
    { id: 'plantations' as const, label: 'Plantations', count: this.section().plantations },
  ]);

  /** Les plantations affectées quittent la sélection : on ne garde que celles encore proposées. */
  protected readonly selectable = computed(() => {
    const ids = new Set(this.free().map((p) => p.id));
    return new Set([...this.picked()].filter((id) => ids.has(id)));
  });

  protected initials(name: string | null): string {
    return (name ?? '?')
      .split(' ')
      .map((w) => w[0] ?? '')
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }

  protected ha(value: number): string {
    return formatDecimal(value);
  }

  protected inSectionVillage(p: Plantation): boolean {
    return !!p.village && hasVillage(this.section().villages, p.village);
  }

  /** Un village est « utilisé » par un groupe ou une plantation de la section : le serveur refusera de le retirer. */
  protected villageUsed(village: string): boolean {
    const wanted = normalizeLabel(village);
    return (
      this.section().groups.some((g) => normalizeLabel(g.village) === wanted) ||
      this.mine().some((p) => normalizeLabel(p.village ?? '') === wanted)
    );
  }

  protected addVillage(): void {
    const value = this.draft().trim().replace(/\s+/g, ' ');
    if (!value) {
      return;
    }
    if (hasVillage(this.section().villages, value)) {
      this.localError.set(`« ${value} » existe déjà dans cette section.`);
      return;
    }
    this.draft.set('');
    this.villagesChange.emit([...this.section().villages, value]);
  }

  protected suggest(village: string): void {
    this.villagesChange.emit([...this.section().villages, village]);
  }

  protected removeVillage(village: string): void {
    this.localError.set('');
    this.villagesChange.emit(this.section().villages.filter((v) => v !== village));
  }

  protected toggle(id: string): void {
    this.picked.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }

  protected pickMatching(): void {
    this.picked.update((current) => new Set([...current, ...this.matching().map((p) => p.id)]));
  }

  protected assignPicked(): void {
    const chosen = this.free().filter((p) => this.selectable().has(p.id));
    if (chosen.length > 0) {
      this.assign.emit(chosen);
    }
  }
}
