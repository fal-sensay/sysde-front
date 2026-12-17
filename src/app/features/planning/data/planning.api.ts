import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { delay, forkJoin, map, of, switchMap, throwError, type Observable } from 'rxjs';

import { PLANNING_POSTES } from '@core/auth/access';
import { APP_CONFIG } from '@core/config/app-config';
import { CurrentUser } from '@core/auth/current-user';
import { ApiError } from '@core/http/api-error';
import { todayIso } from '@shared/util/dates';
import { uniqueId } from '@shared/util/ids';

import { DEMO_ACTIVITIES, DEMO_USERS } from '../../settings/data/settings.demo';
import { DEMO_PLANS } from './planning.demo';
import {
  backActivityId,
  toPlan,
  toChecks,
  toPlans,
  type AnnualPlanDto,
  type FrequencyCheckDto,
  type PlanLineInputDto,
} from './planning.mapper';
import { resolvePlace, type LotRef, type SectionRef } from './planning.places';
import type { AnnualPlan, PlanDecision, PlanLineInput } from './planning.models';
import {
  checkFrequency,
  type FrequencyCheck,
  isActivityLocked,
  sortLines,
  submissionOf,
  validateLine,
  withSubmission,
} from './planning.rules';

/**
 * Contrat d'accès aux plannings annuels. Le back décide de l'état à la soumission : le planning
 * d'un chef secteur n'a pas de validateur et passe directement à « validé ».
 */
@Injectable({
  providedIn: 'root',
  useFactory: () =>
    inject(APP_CONFIG).useDemoData ? inject(DemoPlanningApi) : inject(HttpPlanningApi),
})
export abstract class PlanningApi {
  /**
   * Planning de l'utilisateur connecté pour une année (créé vide s'il n'existe pas). La secrétaire
   * passe `userId` pour lire, saisir et soumettre le planning d'un collaborateur de son secteur.
   */
  abstract mine(year: number, userId?: string): Observable<AnnualPlan>;
  /** Remplace toutes les lignes d'un planning en brouillon. */
  abstract saveLines(
    year: number,
    lines: readonly PlanLineInput[],
    userId?: string,
  ): Observable<AnnualPlan>;
  abstract submit(year: number, userId?: string): Observable<AnnualPlan>;
  /**
   * Rouvre un planning validé pour le modifier : il repasse en brouillon (à soumettre de nouveau, sauf pour le chef secteur,
   * validé d'office). Ses lignes sont conservées. Refusé si le planning n'est pas validé.
   */
  abstract reopen(year: number, userId?: string): Observable<AnnualPlan>;
  /**
   * Soumet une seule activité au chef secteur : ses dates sont verrouillées jusqu'à sa décision.
   * Refusée si l'activité n'a aucune date ou si ses dates ne sont pas cohérentes avec sa fréquence.
   */
  abstract submitActivity(year: number, activityId: string): Observable<AnnualPlan>;
  /** Plannings des collaborateurs du chef secteur connecté. */
  abstract toReview(year: number): Observable<readonly AnnualPlan[]>;
  /** Plannings de l'équipe du secteur, en lecture seule (chef secteur et secrétaire). */
  abstract team(year: number): Observable<readonly AnnualPlan[]>;
  /**
   * Contrôle des dates du brouillon (pas encore enregistrées) face aux fréquences du poste de l'utilisateur connecté : un
   * résultat par activité, indexé par identifiant d'activité du front. C'est le back qui applique les règles.
   */
  abstract checkDraft(
    year: number,
    lines: readonly PlanLineInput[],
  ): Observable<ReadonlyMap<string, FrequencyCheck>>;
  /** Contrôle d'un planning enregistré (celui d'un collaborateur, par le chef secteur), même résultat que `checkDraft`. */
  abstract checkPlan(plan: AnnualPlan): Observable<ReadonlyMap<string, FrequencyCheck>>;
  abstract decide(planId: string, decision: PlanDecision): Observable<AnnualPlan>;
  /** Valide ou rejette (avec motif) une activité soumise seule. */
  abstract decideActivity(
    planId: string,
    activityId: string,
    decision: PlanDecision,
  ): Observable<AnnualPlan>;
}

/** Appelle la passerelle Spring Boot : `{apiBaseUrl}/plannings/…`. */
@Injectable({ providedIn: 'root' })
export class HttpPlanningApi extends PlanningApi {
  private readonly http = inject(HttpClient);
  private readonly currentUser = inject(CurrentUser);

  /** Planning de l'utilisateur connecté, ou celui d'un collaborateur (compte) quand `userId` est donné. */
  private base(userId?: string): string {
    return userId ? `/plannings/collaborateurs/${userId}` : '/plannings/mon-planning';
  }

  mine(year: number, userId?: string): Observable<AnnualPlan> {
    return this.http
      .get<AnnualPlanDto>(this.base(userId), { params: { annee: year } })
      .pipe(map(toPlan));
  }

  saveLines(
    year: number,
    lines: readonly PlanLineInput[],
    userId?: string,
  ): Observable<AnnualPlan> {
    return this.inputs(lines).pipe(
      switchMap((body) =>
        this.http.put<AnnualPlanDto>(`${this.base(userId)}/lignes`, body, {
          params: { annee: year },
        }),
      ),
      map(toPlan),
    );
  }

  submit(year: number, userId?: string): Observable<AnnualPlan> {
    return this.http
      .post<AnnualPlanDto>(`${this.base(userId)}/soumission`, {}, { params: { annee: year } })
      .pipe(map(toPlan));
  }

  reopen(year: number, userId?: string): Observable<AnnualPlan> {
    return this.http
      .post<AnnualPlanDto>(`${this.base(userId)}/reouverture`, {}, { params: { annee: year } })
      .pipe(map(toPlan));
  }

  submitActivity(year: number, activityId: string): Observable<AnnualPlan> {
    return this.http
      .post<AnnualPlanDto>(
        `/plannings/mon-planning/activites/${backActivityId(activityId)}/soumission`,
        {},
        { params: { annee: year } },
      )
      .pipe(map(toPlan));
  }

  /** Le back n'a plus de « à valider » : l'équipe du secteur contient déjà tous les plannings, le tri se fait ici. */
  toReview(year: number): Observable<readonly AnnualPlan[]> {
    return this.team(year);
  }

  team(year: number): Observable<readonly AnnualPlan[]> {
    return this.http
      .get<readonly AnnualPlanDto[]>('/plannings/equipe', { params: { annee: year } })
      .pipe(map(toPlans));
  }

  checkDraft(
    year: number,
    lines: readonly PlanLineInput[],
  ): Observable<ReadonlyMap<string, FrequencyCheck>> {
    const profile = this.currentUser.user().poste ?? '';
    return this.inputs(lines).pipe(
      switchMap((body) =>
        this.http.post<readonly FrequencyCheckDto[]>('/plannings/mon-planning/controle', body, {
          params: { annee: year },
        }),
      ),
      map((dtos) => toChecks(dtos, profile)),
    );
  }

  checkPlan(plan: AnnualPlan): Observable<ReadonlyMap<string, FrequencyCheck>> {
    const profile = plan.owner?.poste ?? '';
    return this.http
      .get<readonly FrequencyCheckDto[]>(`/plannings/${plan.id}/controle`)
      .pipe(map((dtos) => toChecks(dtos, profile)));
  }

  decide(planId: string, decision: PlanDecision): Observable<AnnualPlan> {
    return (
      decision.approve
        ? this.http.post<AnnualPlanDto>(`/plannings/${planId}/validation`, {})
        : this.http.post<AnnualPlanDto>(`/plannings/${planId}/rejet`, { reason: decision.reason })
    ).pipe(map(toPlan));
  }

  decideActivity(
    planId: string,
    activityId: string,
    decision: PlanDecision,
  ): Observable<AnnualPlan> {
    const base = `/plannings/${planId}/activites/${backActivityId(activityId)}`;
    return (
      decision.approve
        ? this.http.post<AnnualPlanDto>(`${base}/validation`, {})
        : this.http.post<AnnualPlanDto>(`${base}/rejet`, { reason: decision.reason })
    ).pipe(map(toPlan));
  }

  /** Lignes du front → corps du back : activité sans le profil, lieu résolu en lot et section, plantation en référence. */
  private inputs(lines: readonly PlanLineInput[]): Observable<readonly PlanLineInputDto[]> {
    if (lines.length === 0) {
      return of([]);
    }
    return this.places().pipe(
      switchMap(({ lots, sections }) => {
        const body: PlanLineInputDto[] = [];
        for (const [index, line] of lines.entries()) {
          const result = resolvePlace(line.place, lots, sections);
          if (!result.ok) {
            return throwError(() => new ApiError(400, `Ligne ${index + 1} : ${result.message}`));
          }
          body.push({
            date: line.date,
            endDate: line.endDate,
            activityId: backActivityId(line.activityId),
            lotId: result.place.lotId,
            ...(result.place.sectionId ? { sectionId: result.place.sectionId } : {}),
            ...(line.plantationId ? { plantationRef: line.plantationId } : {}),
            ...(line.groupId ? { groupId: line.groupId } : {}),
            // Toujours envoyés : le back remplace les lignes en bloc, des invités absents seraient perdus.
            ...(line.invitees && line.invitees.length > 0
              ? { inviteeIds: line.invitees.map((i) => i.id) }
              : {}),
          });
        }
        return of(body);
      }),
    );
  }

  /** Lots (de mon secteur) et sections du référentiel, pour résoudre les lieux saisis. */
  private places(): Observable<{ lots: readonly LotRef[]; sections: readonly SectionRef[] }> {
    const code = this.currentUser.user().sector?.code;
    return forkJoin({
      sectors: this.http.get<readonly { id: string; code: string }[]>('/secteurs'),
      lots: this.http.get<readonly LotRef[]>('/lots'),
      sections: this.http.get<readonly SectionRef[]>('/sections'),
    }).pipe(
      map(({ sectors, lots, sections }) => {
        const own = new Set(sectors.filter((s) => s.code === code).map((s) => s.id));
        const mine = lots.filter((l) => own.has(l.sectorId));
        const ids = new Set(mine.map((l) => l.id));
        return { lots: mine, sections: sections.filter((s) => ids.has(s.lotId)) };
      }),
    );
  }
}

const LATENCY_MS = 250;

/** Plannings en mémoire, pour le mode démonstration. */
@Injectable({ providedIn: 'root' })
export class DemoPlanningApi extends PlanningApi {
  private readonly currentUser = inject(CurrentUser);
  private readonly plans = new Map<string, AnnualPlan>(
    DEMO_PLANS.map((plan) => [key(plan.userId, plan.year), plan]),
  );

  private me() {
    const email = this.currentUser.user().email.toLowerCase();
    return DEMO_USERS.find((u) => u.email === email);
  }

  /**
   * Le titulaire du planning : soi-même, ou — pour la secrétaire — un collaborateur de son
   * secteur (chef secteur compris). `null` si l'accès n'est pas permis.
   */
  private owner(userId?: string) {
    const me = this.me();
    if (!userId || userId === me?.id) {
      return me ?? null;
    }
    const target = DEMO_USERS.find((u) => u.id === userId);
    const allowed =
      me?.poste === 'SE' &&
      !!target &&
      target.active &&
      target.poste !== 'SE' &&
      PLANNING_POSTES.includes(target.poste) &&
      target.operatorId === me.operatorId &&
      target.sectorId === me.sectorId;
    return allowed ? target : null;
  }

  private stamp(plan: AnnualPlan, userId?: string): AnnualPlan {
    const me = this.me();
    return {
      ...plan,
      editedBy: userId && userId !== me?.id ? 'SECRETARY' : 'SELF',
      editedAt: new Date().toISOString(),
    };
  }

  private plan(userId: string, year: number): AnnualPlan {
    const found = this.plans.get(key(userId, year));
    if (found) {
      return found;
    }
    const created: AnnualPlan = {
      id: `plan-${userId}-${year}`,
      userId,
      year,
      status: 'BROUILLON',
      lines: [],
    };
    this.plans.set(key(userId, year), created);
    return created;
  }

  private store(plan: AnnualPlan): AnnualPlan {
    this.plans.set(key(plan.userId, plan.year), plan);
    return plan;
  }

  mine(year: number, userId?: string): Observable<AnnualPlan> {
    const me = this.owner(userId);
    return me
      ? of(this.plan(me.id, year)).pipe(delay(LATENCY_MS))
      : throwError(() => new ApiError(403, "Vous n'avez pas accès à cette ressource."));
  }

  saveLines(
    year: number,
    lines: readonly PlanLineInput[],
    userId?: string,
  ): Observable<AnnualPlan> {
    const me = this.owner(userId);
    if (!me) {
      return throwError(() => new ApiError(403, "Vous n'avez pas accès à cette ressource."));
    }
    const current = this.plan(me.id, year);
    if (current.status !== 'BROUILLON') {
      return throwError(() => new ApiError(409, "Ce planning n'est plus modifiable."));
    }
    const signature = (items: readonly PlanLineInput[], activityId: string) =>
      items
        .filter((l) => l.activityId === activityId)
        .map((l) => `${l.date}~${l.endDate}~${l.place}~${l.plantationId ?? l.plantation ?? ''}`)
        .sort()
        .join('|');
    const lockedChanged = (current.submissions ?? [])
      .filter((s) => isActivityLocked(current, s.activityId))
      .some((s) => signature(lines, s.activityId) !== signature(current.lines, s.activityId));
    if (lockedChanged) {
      return throwError(
        () => new ApiError(409, "Les dates d'une activité soumise ne sont plus modifiables."),
      );
    }
    const saved = lines.map((line) => ({ ...line, id: uniqueId('ligne') }));
    const invalid = saved
      .map((line) => validateLine(line, year, saved, line.id))
      .find((message) => message !== null);
    if (invalid) {
      return throwError(() => new ApiError(400, invalid));
    }
    return of(this.store(this.stamp({ ...current, lines: sortLines(saved) }, userId))).pipe(
      delay(LATENCY_MS),
    );
  }

  submit(year: number, userId?: string): Observable<AnnualPlan> {
    const me = this.owner(userId);
    if (!me) {
      return throwError(() => new ApiError(403, "Vous n'avez pas accès à cette ressource."));
    }
    const current = this.plan(me.id, year);
    if (current.status !== 'BROUILLON') {
      return throwError(() => new ApiError(409, 'Ce planning a déjà été soumis.'));
    }
    if (current.lines.length === 0) {
      return throwError(
        () => new ApiError(400, 'Ajoutez au moins une activité avant de soumettre.'),
      );
    }
    // Le chef secteur n'a pas de validateur : son planning est validé d'office.
    const status = me.poste === 'CS' ? 'VALIDE' : 'SOUMIS';
    const kept = (current.submissions ?? []).filter((s) => s.status === 'VALIDE');
    const submitted: AnnualPlan = { ...current, status, submissions: kept };
    delete (submitted as { rejection?: unknown }).rejection;
    return of(this.store(submitted)).pipe(delay(LATENCY_MS));
  }

  reopen(year: number, userId?: string): Observable<AnnualPlan> {
    const me = this.owner(userId);
    if (!me) {
      return throwError(() => new ApiError(403, "Vous n'avez pas accès à cette ressource."));
    }
    const current = this.plan(me.id, year);
    if (current.status !== 'VALIDE') {
      return throwError(
        () =>
          new ApiError(
            409,
            current.status === 'SOUMIS'
              ? 'Le planning est soumis : il attend la décision du chef secteur.'
              : 'Le planning est déjà modifiable.',
          ),
      );
    }
    // Brouillon : les lignes restent, les soumissions par activité sont levées.
    const reopened: AnnualPlan = { ...current, status: 'BROUILLON', submissions: [] };
    delete (reopened as { rejection?: unknown }).rejection;
    return of(this.store(reopened)).pipe(delay(LATENCY_MS));
  }

  submitActivity(year: number, activityId: string): Observable<AnnualPlan> {
    const me = this.me();
    if (!me) {
      return throwError(() => new ApiError(403, "Vous n'avez pas accès à cette ressource."));
    }
    const current = this.plan(me.id, year);
    if (me.poste === 'CS') {
      return throwError(
        () => new ApiError(409, "Le planning du chef secteur est validé d'office."),
      );
    }
    if (current.status !== 'BROUILLON') {
      return throwError(() => new ApiError(409, 'Ce planning a déjà été soumis.'));
    }
    const activity = DEMO_ACTIVITIES.find(
      (a) => a.id === activityId && a.poste === me.poste && a.active,
    );
    if (!activity) {
      return throwError(
        () => new ApiError(400, "Cette activité n'est pas proposée à votre poste."),
      );
    }
    if (isActivityLocked(current, activityId)) {
      return throwError(() => new ApiError(409, 'Cette activité a déjà été soumise.'));
    }
    const lines = current.lines.filter((l) => l.activityId === activityId);
    if (lines.length === 0) {
      return throwError(
        () => new ApiError(400, 'Ajoutez au moins une date avant de soumettre cette activité.'),
      );
    }
    const check = checkFrequency(activity, lines);
    if (!check.ok) {
      return throwError(
        () =>
          new ApiError(
            400,
            `Les dates de « ${activity.label} » ne sont pas cohérentes : ${check.issues[0]}`,
          ),
      );
    }
    const next: AnnualPlan = {
      ...current,
      submissions: withSubmission(current, activityId, { activityId, status: 'SOUMIS' }),
    };
    return of(this.store(next)).pipe(delay(LATENCY_MS));
  }

  toReview(year: number): Observable<readonly AnnualPlan[]> {
    const me = this.me();
    if (!me || me.poste !== 'CS') {
      return throwError(() => new ApiError(403, "Vous n'avez pas accès à cette ressource."));
    }
    const team = DEMO_USERS.filter(
      (u) =>
        u.active &&
        u.poste !== 'CS' &&
        u.poste !== 'SE' &&
        PLANNING_POSTES.includes(u.poste) &&
        u.operatorId === me.operatorId &&
        u.sectorId === me.sectorId,
    );
    return of(team.map((u) => this.plan(u.id, year))).pipe(delay(LATENCY_MS));
  }

  team(year: number): Observable<readonly AnnualPlan[]> {
    const me = this.me();
    if (!me || (me.poste !== 'CS' && me.poste !== 'SE')) {
      return throwError(() => new ApiError(403, "Vous n'avez pas accès à cette ressource."));
    }
    const members = DEMO_USERS.filter(
      (u) =>
        u.active &&
        (u.poste !== 'CS' || me.poste === 'SE') &&
        u.poste !== 'SE' &&
        PLANNING_POSTES.includes(u.poste) &&
        u.operatorId === me.operatorId &&
        u.sectorId === me.sectorId,
    );
    return of(members.map((u) => this.plan(u.id, year))).pipe(delay(LATENCY_MS));
  }

  /** Démo : les mêmes règles que le serveur, appliquées ici aux activités actives du poste de l'utilisateur connecté. */
  checkDraft(
    _year: number,
    lines: readonly PlanLineInput[],
  ): Observable<ReadonlyMap<string, FrequencyCheck>> {
    return of(this.checksOf(this.me()?.poste, lines));
  }

  checkPlan(plan: AnnualPlan): Observable<ReadonlyMap<string, FrequencyCheck>> {
    const owner = DEMO_USERS.find((u) => u.id === plan.userId);
    return of(this.checksOf(owner?.poste, plan.lines));
  }

  private checksOf(
    poste: string | undefined,
    lines: readonly PlanLineInput[],
  ): ReadonlyMap<string, FrequencyCheck> {
    return new Map(
      DEMO_ACTIVITIES.filter((a) => a.poste === poste && a.active).map((a) => [
        a.id,
        checkFrequency(
          a,
          lines.filter((l) => l.activityId === a.id),
        ),
      ]),
    );
  }

  decide(planId: string, decision: PlanDecision): Observable<AnnualPlan> {
    const current = [...this.plans.values()].find((plan) => plan.id === planId);
    if (!current) {
      return throwError(() => new ApiError(404, 'La ressource demandée est introuvable.'));
    }
    if (current.status !== 'SOUMIS') {
      return throwError(() => new ApiError(409, "Ce planning n'est pas en attente de validation."));
    }
    if (!decision.approve && !decision.reason.trim()) {
      return throwError(() => new ApiError(400, 'Le motif du rejet est obligatoire.'));
    }
    const next: AnnualPlan = decision.approve
      ? { ...current, status: 'VALIDE' }
      : {
          ...current,
          status: 'BROUILLON',
          rejection: { reason: decision.reason.trim(), date: todayIso(new Date()) },
        };
    return of(this.store(next)).pipe(delay(LATENCY_MS));
  }

  decideActivity(
    planId: string,
    activityId: string,
    decision: PlanDecision,
  ): Observable<AnnualPlan> {
    const current = [...this.plans.values()].find((plan) => plan.id === planId);
    if (!current) {
      return throwError(() => new ApiError(404, 'La ressource demandée est introuvable.'));
    }
    if (submissionOf(current, activityId)?.status !== 'SOUMIS') {
      return throwError(
        () => new ApiError(409, "Cette activité n'est pas en attente de validation."),
      );
    }
    if (!decision.approve && !decision.reason.trim()) {
      return throwError(() => new ApiError(400, 'Le motif du rejet est obligatoire.'));
    }
    const next: AnnualPlan = {
      ...current,
      submissions: withSubmission(
        current,
        activityId,
        decision.approve
          ? { activityId, status: 'VALIDE' }
          : {
              activityId,
              status: 'REJETE',
              rejection: { reason: decision.reason.trim(), date: todayIso(new Date()) },
            },
      ),
    };
    return of(this.store(next)).pipe(delay(LATENCY_MS));
  }
}

function key(userId: string, year: number): string {
  return `${userId}|${year}`;
}
