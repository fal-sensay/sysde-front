import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { catchError, concat, defer, forkJoin, map, of, switchMap, toArray } from 'rxjs';

import { CurrentUser } from '@core/auth/current-user';
import { toApiError } from '@core/http/api-error';
import { NotificationService } from '@core/notifications/notification.service';
import { ToastService } from '@core/notifications/toast.service';

import type { User } from '../../settings/data/settings.models';
import { SettingsStore } from '../../settings/state/settings.store';
import { PendingReviewService, countToDo } from './pending-review.service';
import { PlanningApi } from '../data/planning.api';
import { ownerOf } from '../data/plan-owner';
import type { ActivitySubmission, AnnualPlan, PlanDecision } from '../data/planning.models';
import {
  checkFrequency,
  isActivityLocked,
  sortLines,
  validateLine,
  type FrequencyCheck,
  type TeamImportPerson,
  type TeamMember,
} from '../data/planning.rules';
import { PlanningStore, type PlanLoadStatus } from './planning.store';

const ORDER = { SOUMIS: 0, BROUILLON: 1, VALIDE: 2 } as const;
const ACTIVITY_ORDER = { SOUMIS: 0, REJETE: 1, VALIDE: 2 } as const;

/** Une activité soumise seule par un collaborateur. */
export interface ActivityReviewRow {
  /** Identifiant de ligne du tableau : planning et activité. */
  readonly id: string;
  readonly plan: AnnualPlan;
  readonly activityId: string;
  readonly submission: ActivitySubmission;
}

/** Ce que le chef secteur doit décider : un planning complet ou une activité soumise seule. */
export interface ReviewItem {
  readonly id: string;
  readonly kind: 'PLAN' | 'ACTIVITY';
  readonly plan: AnnualPlan;
  /** Renseignée pour une activité soumise seule. */
  readonly activityId?: string;
}

/** Contrôle d'une activité face à sa fréquence. */
export interface ActivityAssessment {
  readonly activityId: string;
  readonly label: string;
  readonly lines: AnnualPlan['lines'];
  readonly ok: boolean;
  readonly issues: readonly string[];
  /** À noter sans bloquer (mois sans séance d'une fréquence mensuelle). */
  readonly warnings: readonly string[];
  readonly expected: number | null;
}

/** Résultat du contrôle automatique d'un élément : « prêt » s'il n'a aucune anomalie. */
/** Résultat de l'import d'un planning de l'équipe. */
export interface ImportOutcome {
  readonly userId: string;
  readonly status: 'ok' | 'skipped' | 'failed';
  readonly message?: string;
  readonly plan?: AnnualPlan;
}

export interface ItemAssessment {
  readonly activities: readonly ActivityAssessment[];
  readonly ready: boolean;
}

/** Plannings des collaborateurs d'un chef secteur, à valider ou à rejeter. */
@Injectable()
export class ReviewStore {
  private readonly api = inject(PlanningApi);
  private readonly toast = inject(ToastService);
  private readonly notifications = inject(NotificationService);
  private readonly mine = inject(PlanningStore);
  private readonly currentUser = inject(CurrentUser);
  private readonly settings = inject(SettingsStore);
  private readonly badge = inject(PendingReviewService);

  constructor() {
    // Garde la pastille du menu à jour après chaque décision (année en cours seulement).
    effect(() => {
      if (
        this.status() === 'ready' &&
        this.currentUser.isSectorHead() &&
        this.mine.year() === new Date().getFullYear()
      ) {
        this.badge.count.set(this.pendingTotal());
      }
      // Secrétaire : la pastille compte les plannings à saisir, compléter ou corriger.
      if (
        this.status() === 'ready' &&
        this.currentUser.isSecretary() &&
        this.mine.year() === new Date().getFullYear()
      ) {
        this.badge.count.set(countToDo(this.plans()));
      }
    });
  }

  readonly plans = signal<readonly AnnualPlan[]>([]);
  readonly status = signal<PlanLoadStatus>('loading');
  readonly error = signal('');
  readonly deciding = signal(false);

  /** Les plannings à valider passent en premier. */
  readonly sorted = computed(() =>
    [...this.plans()].sort((a, b) => ORDER[a.status] - ORDER[b.status]),
  );
  readonly pending = computed(() => this.plans().filter((p) => p.status === 'SOUMIS').length);

  /** Une ligne par collaborateur et activité soumise ; celles à décider passent en premier. */
  readonly activityRows = computed<readonly ActivityReviewRow[]>(() =>
    this.plans()
      .flatMap((plan) =>
        (plan.submissions ?? []).map((submission) => ({
          id: `${plan.id}|${submission.activityId}`,
          plan,
          activityId: submission.activityId,
          submission,
        })),
      )
      .sort((a, b) => ACTIVITY_ORDER[a.submission.status] - ACTIVITY_ORDER[b.submission.status]),
  );
  readonly pendingActivities = computed(
    () => this.activityRows().filter((r) => r.submission.status === 'SOUMIS').length,
  );

  /** Tout ce qui attend une décision : plannings soumis, puis activités soumises seules. */
  readonly items = computed<readonly ReviewItem[]>(() => [
    ...this.plans()
      .filter((p) => p.status === 'SOUMIS')
      .map<ReviewItem>((plan) => ({ id: plan.id, kind: 'PLAN', plan })),
    ...this.activityRows()
      .filter((r) => r.submission.status === 'SOUMIS' && r.plan.status !== 'SOUMIS')
      .map<ReviewItem>((r) => ({
        id: r.id,
        kind: 'ACTIVITY',
        plan: r.plan,
        activityId: r.activityId,
      })),
  ]);
  /** Secrétaire : plannings de l'équipe à saisir, compléter ou corriger. */
  readonly todoTotal = computed(() => countToDo(this.plans()));
  readonly pendingTotal = computed(() => this.items().length);

  /** Contrôles faits par le serveur, par planning (identifiant) puis par activité ; rechargés avec les plannings. */
  private readonly serverChecks = signal<ReadonlyMap<string, ReadonlyMap<string, FrequencyCheck>>>(
    new Map(),
  );

  /** Contrôle automatique de chaque élément, recalculé quand les données changent. */
  readonly assessments = computed<ReadonlyMap<string, ItemAssessment>>(
    () => new Map(this.items().map((item) => [item.id, this.assess(item)])),
  );

  /** Collaborateurs du secteur, avec les activités de leur poste (fichier d'équipe de la secrétaire). */
  readonly members = computed<readonly TeamMember[]>(() =>
    this.plans().flatMap((plan) => {
      const user = this.userOf(plan);
      return user
        ? [
            {
              userId: user.id,
              matricule: user.matricule ?? '',
              name: `${user.lastName} ${user.firstName}`,
              activities: this.settings.activities
                .items()
                .filter((a) => a.active && a.poste === user.poste),
            },
          ]
        : [];
    }),
  );

  userOf(plan: AnnualPlan): User | undefined {
    return ownerOf(plan, this.settings.users.items());
  }

  /** Prévient le collaborateur de la décision du chef secteur. */
  private notifyDecision(
    plan: AnnualPlan,
    activityId: string | null,
    decision: PlanDecision,
  ): void {
    const email = this.userOf(plan)?.email;
    if (!email) {
      return;
    }
    const what = activityId
      ? `Votre activité « ${this.settings.activityLabel(activityId)} »`
      : `Votre planning ${plan.year}`;
    if (decision.approve) {
      this.notifications.notify(
        email,
        activityId ? 'Activité validée' : 'Planning validé',
        `${what} a été validé par votre chef secteur.`,
        'success',
      );
    } else {
      this.notifications.notify(
        email,
        activityId ? 'Activité rejetée' : 'Planning rejeté',
        `${what} a été rejeté. Motif : ${decision.reason}`,
        'error',
      );
    }
  }

  private assess(item: ReviewItem): ItemAssessment {
    const user = this.userOf(item.plan);
    const ids =
      item.kind === 'ACTIVITY'
        ? [item.activityId!]
        : this.settings.activities
            .items()
            .filter((a) => a.active && a.poste === user?.poste)
            .map((a) => a.id);
    const activities = ids.flatMap((id) => {
      const activity = this.settings.activityOf(id);
      if (!activity) {
        return [];
      }
      const lines = item.plan.lines.filter((l) => l.activityId === id);
      // Le contrôle du serveur fait foi quand il est arrivé ; en attendant, les mêmes règles appliquées ici.
      const check =
        this.serverChecks().get(item.plan.id)?.get(id) ?? checkFrequency(activity, lines);
      return [
        {
          activityId: id,
          label: activity.label,
          lines,
          ok: check.ok,
          issues: check.issues,
          warnings: check.warnings ?? [],
          expected: check.expected,
        },
      ];
    });
    return { activities, ready: activities.every((a) => a.ok) };
  }

  load(): void {
    this.status.set('loading');
    // La secrétaire consulte les plannings de l'équipe, sans pouvoir les décider.
    const plans$ =
      this.currentUser.user().poste === 'SE'
        ? this.api.team(this.mine.year())
        : this.api.toReview(this.mine.year());
    plans$.subscribe({
      next: (plans) => {
        this.plans.set(plans);
        this.status.set('ready');
        this.loadChecks();
      },
      error: (error: unknown) => {
        this.error.set(toApiError(error).message);
        this.status.set('error');
      },
    });
  }

  /** Demande au serveur le contrôle des plannings qui attendent une décision (un appel par planning). */
  private loadChecks(): void {
    const plans = [...new Map(this.items().map((i) => [i.plan.id, i.plan])).values()].filter(
      (p) => p.id !== '',
    );
    if (plans.length === 0) {
      this.serverChecks.set(new Map());
      return;
    }
    forkJoin(
      plans.map((plan) =>
        this.api.checkPlan(plan).pipe(
          map((checks) => [plan.id, checks] as const),
          // Un contrôle qui échoue laisse le contrôle local de ce planning, sans bruit.
          catchError(() => of(null)),
        ),
      ),
    ).subscribe((results) =>
      this.serverChecks.set(new Map(results.filter((r): r is NonNullable<typeof r> => r !== null))),
    );
  }

  /**
   * Raison pour laquelle un planning (ou une activité soumise seule) ne peut pas être validé : une activité dont les dates
   * ne respectent pas la fréquence. `null` si rien ne s'y oppose. Le chef secteur rejette alors avec un motif.
   */
  approvalBlocker(plan: AnnualPlan, activityId: string | null): string | null {
    const item: ReviewItem = activityId
      ? { id: `${plan.id}|${activityId}`, kind: 'ACTIVITY', plan, activityId }
      : { id: plan.id, kind: 'PLAN', plan };
    const failed = this.assess(item).activities.filter((a) => !a.ok);
    const first = failed[0];
    if (!first) {
      return null;
    }
    const more = failed.length - 1;
    return (
      `Validation impossible : « ${first.label} » ne respecte pas la fréquence (${first.issues[0] ?? 'dates incohérentes'})` +
      (more > 0
        ? `, ainsi que ${more} autre${more > 1 ? 's' : ''} activité${more > 1 ? 's' : ''}`
        : '') +
      '. Rejetez avec un motif pour que le collaborateur corrige.'
    );
  }

  /** Valide ou rejette ; `onDone` est appelé en cas de succès (fermeture du panneau). */
  decide(plan: AnnualPlan, decision: PlanDecision, onDone: () => void): void {
    if (this.deciding()) {
      return;
    }
    const blocker = decision.approve ? this.approvalBlocker(plan, null) : null;
    if (blocker) {
      this.toast.show(blocker, 'warning', 8000);
      return;
    }
    this.deciding.set(true);
    this.api.decide(plan.id, decision).subscribe({
      next: (updated) => {
        this.plans.update((list) => list.map((p) => (p.id === updated.id ? updated : p)));
        this.deciding.set(false);
        this.notifyDecision(plan, null, decision);
        this.toast.show(
          decision.approve ? 'Le planning a été validé.' : 'Le planning a été rejeté.',
          'success',
        );
        onDone();
      },
      error: (error: unknown) => {
        this.deciding.set(false);
        this.toast.show(toApiError(error).message, 'error');
      },
    });
  }

  /** Valide ou rejette une activité soumise seule ; `onDone` est appelé en cas de succès. */
  decideActivity(
    plan: AnnualPlan,
    activityId: string,
    decision: PlanDecision,
    onDone: () => void,
  ): void {
    if (this.deciding()) {
      return;
    }
    const blocker = decision.approve ? this.approvalBlocker(plan, activityId) : null;
    if (blocker) {
      this.toast.show(blocker, 'warning', 8000);
      return;
    }
    this.deciding.set(true);
    this.api.decideActivity(plan.id, activityId, decision).subscribe({
      next: (updated) => {
        this.plans.update((list) => list.map((p) => (p.id === updated.id ? updated : p)));
        this.deciding.set(false);
        this.notifyDecision(plan, activityId, decision);
        this.toast.show(
          decision.approve ? "L'activité a été validée." : "L'activité a été rejetée.",
          'success',
        );
        onDone();
      },
      error: (error: unknown) => {
        this.deciding.set(false);
        this.toast.show(toApiError(error).message, 'error');
      },
    });
  }

  /** Valide plusieurs éléments d'un coup ; `onDone` est appelé quand tous ont répondu. */
  approveMany(requested: readonly ReviewItem[], onDone: () => void): void {
    if (this.deciding() || requested.length === 0) {
      return;
    }
    // Un élément avec anomalie ne se valide pas, même en lot : il est écarté et signalé.
    const items = requested.filter((i) => !this.approvalBlocker(i.plan, i.activityId ?? null));
    if (items.length < requested.length) {
      this.toast.show(
        `${requested.length - items.length} élément${requested.length - items.length > 1 ? 's' : ''} non validé${requested.length - items.length > 1 ? 's' : ''} : anomalie de fréquence.`,
        'warning',
        8000,
      );
    }
    if (items.length === 0) {
      return;
    }
    this.deciding.set(true);
    // Plannings différents en parallèle ; les éléments d'un même planning un par un, pour que
    // deux activités validées ensemble ne s'écrasent pas.
    const perPlan = new Map<string, ReviewItem[]>();
    for (const item of items) {
      perPlan.set(item.plan.id, [...(perPlan.get(item.plan.id) ?? []), item]);
    }
    const groups = [...perPlan.values()].map((group) =>
      concat(
        ...group.map((item) =>
          defer(() =>
            item.kind === 'PLAN'
              ? this.api.decide(item.plan.id, { approve: true })
              : this.api.decideActivity(item.plan.id, item.activityId!, { approve: true }),
          ),
        ),
      ).pipe(toArray()),
    );
    forkJoin(groups)
      .pipe(map((results) => results.flat()))
      .subscribe({
        next: (updated) => {
          // Un planning peut apparaître plusieurs fois : le dernier état reçu l'emporte.
          const byId = new Map(updated.map((p) => [p.id, p]));
          this.plans.update((list) => list.map((p) => byId.get(p.id) ?? p));
          this.deciding.set(false);
          for (const item of items) {
            this.notifyDecision(item.plan, item.kind === 'ACTIVITY' ? item.activityId! : null, {
              approve: true,
            });
          }
          this.toast.show(
            items.length === 1
              ? 'Un élément a été validé.'
              : `${items.length} éléments ont été validés.`,
            'success',
          );
          onDone();
        },
        error: (error: unknown) => {
          this.deciding.set(false);
          this.toast.show(toApiError(error).message, 'error');
        },
      });
  }

  /**
   * Importe les plannings d'un fichier d'équipe : un brouillon par personne, jamais de soumission.
   * Les plannings soumis ou validés sont ignorés ; `mode` règle le cas d'un brouillon existant.
   */
  importMany(
    people: readonly TeamImportPerson[],
    mode: 'append' | 'replace' | 'skip',
    onDone: (results: readonly ImportOutcome[]) => void,
  ): void {
    if (this.deciding() || people.length === 0) {
      return;
    }
    const year = this.mine.year();
    this.deciding.set(true);
    const jobs = people.map((person) => {
      const userId = person.member.userId;
      const allowed = new Set(person.member.activities.map((a) => a.id));
      return this.api.mine(year, userId).pipe(
        switchMap((current) => {
          if (current.status !== 'BROUILLON') {
            return of<ImportOutcome>({
              userId,
              status: 'skipped',
              message: 'Déjà soumis ou validé.',
            });
          }
          if (mode === 'skip' && current.lines.length > 0) {
            return of<ImportOutcome>({ userId, status: 'skipped', message: 'Brouillon conservé.' });
          }
          const base =
            mode === 'replace'
              ? current.lines.filter((l) => isActivityLocked(current, l.activityId))
              : current.lines;
          const merged = [...base];
          for (const input of person.lines) {
            const duplicate = merged.some(
              (l) =>
                l.date === input.date &&
                l.endDate === input.endDate &&
                l.activityId === input.activityId &&
                l.place === input.place,
            );
            if (duplicate) {
              continue;
            }
            const message = validateLine(input, year, merged, undefined, allowed);
            if (message) {
              return of<ImportOutcome>({ userId, status: 'failed', message });
            }
            merged.push({ ...input, id: `import-${merged.length}` });
          }
          return this.api
            .saveLines(
              year,
              sortLines(merged).map(({ id: _id, ...line }) => line),
              userId,
            )
            .pipe(map((plan): ImportOutcome => ({ userId, status: 'ok', plan })));
        }),
        catchError((error: unknown) =>
          of<ImportOutcome>({ userId, status: 'failed', message: toApiError(error).message }),
        ),
      );
    });
    forkJoin(jobs).subscribe((results) => {
      const byId = new Map(results.flatMap((r) => (r.plan ? [[r.plan.id, r.plan] as const] : [])));
      this.plans.update((list) => list.map((p) => byId.get(p.id) ?? p));
      this.deciding.set(false);
      const ok = results.filter((r) => r.status === 'ok').length;
      this.toast.show(
        ok === 0
          ? "Aucun planning n'a été importé."
          : `${ok} planning${ok > 1 ? 's ont été importés' : ' a été importé'} en brouillon.`,
        ok === 0 ? 'warning' : 'success',
      );
      onDone(results);
    });
  }
}
