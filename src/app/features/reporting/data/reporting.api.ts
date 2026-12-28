import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { delay, forkJoin, map, of, type Observable } from 'rxjs';

import { APP_CONFIG } from '@core/config/app-config';
import { todayIso } from '@shared/util/dates';

import { bySector } from './department-report.calculations';
import type { AnalysisCell, DepartmentAnalysis } from './department-analysis.models';
import { DEMO_DEPARTMENT_REPORT } from './department-report.demo';
import type { ReportSector } from './department-report.models';
import { byOperator } from './national-report.calculations';
import type { NationalAnalysis, OperatorCell } from './national-analysis';
import { DEMO_NATIONAL_REPORT } from './national-report.demo';
import type { ReportOperator } from './national-report.models';
import { inMonth } from './sector-report.calculations';
import { DEMO_SECTOR_REPORT } from './sector-report.demo';
import type {
  ActivityCategory,
  Anomaly,
  Collaborator,
  DeviceSync,
  FieldActivity,
  SectorReportData,
} from './sector-report.models';
import type { DepartmentReport, MonthlySynthesis, NationalReport, SynthesisRow } from './synthesis';

/** Accès au reporting : chaque niveau est réservé à son profil (chef secteur, chef de département, administrateur ou superviseur). */
@Injectable({ providedIn: 'root', useFactory: () => reportingApiFactory() })
export abstract class ReportingApi {
  /** Activités des collaborateurs du secteur, de janvier au mois en cours, avec l'état de synchronisation des appareils. */
  abstract sector(): Observable<SectorReportData>;
  /** Secteurs de l'opérateur et leurs chiffres, mois par mois. */
  abstract department(): Observable<DepartmentReport>;
  /** Opérateurs et leurs chiffres, mois par mois. */
  abstract national(): Observable<NationalReport>;
  /** Activités d'un secteur du chef de département pour un mois (AAAA-MM), ou de ce mois à `to` inclus, par lot, poste et famille d'activité. */
  abstract departmentAnalysis(
    sectorId: string,
    month: string,
    to?: string,
  ): Observable<DepartmentAnalysis>;
  /** Activités de tous les opérateurs techniques d'un mois (AAAA-MM), ou de ce mois à `to` inclus, par opérateur, poste et famille. */
  abstract nationalAnalysis(month: string, to?: string): Observable<NationalAnalysis>;
}

interface AnalysisDto {
  readonly sectorId: string;
  readonly lots: readonly number[];
  readonly cells: readonly (Omit<AnalysisCell, 'lot'> & { readonly lot?: number })[];
}

// ------------------------------------------------------------------ formats du back

interface CollaboratorDto {
  readonly id: string;
  readonly name: string;
  readonly profile: string;
}

interface ReportActivityDto {
  readonly spontaneous: boolean;
  readonly accountId: string;
  readonly lineId?: string;
  readonly category: 'VISITE' | 'FORMATION' | 'RENCONTRE';
  readonly plannedOn?: string;
  readonly doneOn?: string;
  readonly anomaly?: 'SANS_GEO' | 'HORS_SECTEUR' | 'DOUBLON' | 'COURTE';
}

interface DeviceSyncDto {
  readonly accountId: string;
  readonly name: string;
  readonly devices: number;
  readonly lastSyncAt?: string;
}

interface ReportRowDto {
  readonly id: string;
  readonly planned: number;
  readonly done: number;
  readonly late: number;
  readonly toVerify: number;
}

interface SynthesisDto {
  readonly today: string;
  readonly rows: readonly ReportRowDto[];
}

interface ReportSectorDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly chiefName?: string;
  readonly collaborators: number;
  readonly plans: ReportSector['plans'];
}

interface ReportOperatorDto {
  readonly id: string;
  readonly acronym: string;
  readonly name: string;
  readonly sectors: number;
  readonly collaborators: number;
  readonly plans: ReportOperator['plans'];
}

const CATEGORY: Readonly<Record<ReportActivityDto['category'], ActivityCategory>> = {
  VISITE: 'visite',
  FORMATION: 'formation',
  RENCONTRE: 'rencontre',
};

const ANOMALY: Readonly<Record<NonNullable<ReportActivityDto['anomaly']>, Anomaly>> = {
  SANS_GEO: 'sans-geo',
  HORS_SECTEUR: 'hors-secteur',
  DOUBLON: 'doublon',
  COURTE: 'courte',
};

/** Au-delà de ce nombre de jours sans synchronisation, un appareil est signalé. */
export const STALE_AFTER_DAYS = 2;
const DAY_MS = 86_400_000;

/**
 * Activités **prévues** : la liste du back contient aussi les activités spontanées (sans ligne de planning), comptées à part
 * par le back et hors du taux de réalisation : elles ne sont pas affichées ici.
 */
export function toFieldActivities(rows: readonly ReportActivityDto[]): readonly FieldActivity[] {
  return rows
    .filter((r) => !r.spontaneous && r.plannedOn !== undefined)
    .map((r, i) => ({
      id: r.lineId ?? `ligne-${i}`,
      userId: r.accountId,
      category: CATEGORY[r.category],
      plannedOn: r.plannedOn!,
      ...(r.doneOn ? { doneOn: r.doneOn } : {}),
      ...(r.anomaly ? { anomaly: ANOMALY[r.anomaly] } : {}),
    }));
}

/** Appareils signalés par le back → bandeau de synchronisation (les collaborateurs sans appareil n'y figurent pas). */
export function toDeviceSync(rows: readonly DeviceSyncDto[], now: Date): DeviceSync {
  const equipped = rows.filter((r) => r.devices > 0);
  const age = (r: DeviceSyncDto): number =>
    r.lastSyncAt ? Math.floor((now.getTime() - Date.parse(r.lastSyncAt)) / DAY_MS) : Infinity;
  const stale = equipped
    .filter((r) => age(r) > STALE_AFTER_DAYS)
    .map((r) => ({ name: r.name, days: Number.isFinite(age(r)) ? age(r) : 0 }));
  const last = equipped
    .map((r) => r.lastSyncAt)
    .filter((d): d is string => d !== undefined)
    .sort()
    .at(-1);
  return {
    lastSync: last ? lastSyncLabel(last, now) : 'aucune',
    total: equipped.length,
    upToDate: equipped.length - stale.length,
    stale,
  };
}

function lastSyncLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return todayIso(date) === todayIso(now)
    ? `aujourd'hui ${time}`
    : `${todayIso(date).split('-').reverse().join('/')} ${time}`;
}

function toRow(r: ReportRowDto): SynthesisRow {
  return { id: r.id, planned: r.planned, done: r.done, late: r.late, toCheck: r.toVerify };
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** Mois de janvier au mois de `today`, au format AAAA-MM. */
export function monthsUntil(today: string): readonly string[] {
  const year = today.slice(0, 4);
  return Array.from({ length: Number(today.slice(5, 7)) }, (_, i) => `${year}-${pad(i + 1)}`);
}

// ------------------------------------------------------------------ back réel

@Injectable({ providedIn: 'root' })
export class HttpReportingApi extends ReportingApi {
  private readonly http = inject(HttpClient);

  sector(): Observable<SectorReportData> {
    const now = new Date();
    const today = todayIso(now);
    const months = monthsUntil(today);
    const range = { du: months[0]!, au: months.at(-1)! };
    return forkJoin({
      collaborators: this.http.get<readonly CollaboratorDto[]>('/reporting/secteur/collaborateurs'),
      activities: this.http.get<readonly ReportActivityDto[]>('/reporting/secteur/activites', {
        params: range,
      }),
      sync: this.http.get<readonly DeviceSyncDto[]>('/reporting/secteur/synchronisation'),
    }).pipe(
      map(({ collaborators, activities, sync }) => ({
        today,
        collaborators: collaborators.map((c): Collaborator => ({
          id: c.id,
          name: c.name,
          poste: c.profile,
        })),
        activities: toFieldActivities(activities),
        sync: toDeviceSync(sync, now),
      })),
    );
  }

  department(): Observable<DepartmentReport> {
    const today = todayIso(new Date());
    return forkJoin({
      sectors: this.http.get<readonly ReportSectorDto[]>('/reporting/departement/secteurs', {
        params: { annee: today.slice(0, 4) },
      }),
      months: this.months('/reporting/departement/synthese', today),
    }).pipe(
      map(({ sectors, months }) => ({
        today,
        sectors: sectors.map((s): ReportSector => ({ ...s, chiefName: s.chiefName ?? '—' })),
        months,
      })),
    );
  }

  national(): Observable<NationalReport> {
    const today = todayIso(new Date());
    return forkJoin({
      operators: this.http.get<readonly ReportOperatorDto[]>('/reporting/national/operateurs', {
        params: { annee: today.slice(0, 4) },
      }),
      months: this.months('/reporting/national/synthese', today),
    }).pipe(map(({ operators, months }): NationalReport => ({ today, operators, months })));
  }

  departmentAnalysis(
    sectorId: string,
    month: string,
    to: string = month,
  ): Observable<DepartmentAnalysis> {
    return this.http
      .get<AnalysisDto>('/reporting/departement/analyse', {
        params: { secteurId: sectorId, du: month, au: to },
      })
      .pipe(
        map((dto) => ({
          sectorId: dto.sectorId,
          lots: dto.lots,
          cells: dto.cells.map((c): AnalysisCell => ({ ...c, lot: c.lot ?? null })),
        })),
      );
  }

  nationalAnalysis(month: string, to: string = month): Observable<NationalAnalysis> {
    return this.http
      .get<NationalAnalysis>('/reporting/national/analyse', { params: { du: month, au: to } })
      .pipe(map((dto) => ({ cells: dto.cells })));
  }

  /** Une synthèse par mois, de janvier au mois en cours (le back calcule, le front compare). */
  private months(path: string, today: string): Observable<MonthlySynthesis> {
    const months = monthsUntil(today);
    return forkJoin(
      months.map((m) =>
        this.http
          .get<SynthesisDto>(path, { params: { du: m, au: m } })
          .pipe(map((s) => [m, s.rows.map(toRow)] as const)),
      ),
    ).pipe(map((entries) => Object.fromEntries(entries)));
  }
}

// ------------------------------------------------------------------ démonstration

const LATENCY_MS = 250;

/** Analyse de démonstration : trois lots, cinq postes, trois familles, chiffres stables d'un mois à l'autre à un point près. */
export function demoAnalysis(sectorId: string, month: string): DepartmentAnalysis {
  const shift = Number(month.slice(5, 7)) % 3;
  const cells: AnalysisCell[] = [];
  (['CO', 'MO', 'CF', 'FS', 'ES'] as const).forEach((profile, p) => {
    (['VISITE', 'FORMATION', 'RENCONTRE'] as const).forEach((category, f) => {
      [1, 2, 3].forEach((lot) => {
        const planned = 2 + ((lot * 3 + p * 2 + f + shift) % 6);
        const late = (lot + p + f) % 4 === 0 ? 1 : 0;
        const remaining = (lot * 2 + p + f) % 3 === 0 ? 1 : 0;
        const done = Math.max(0, planned - late - remaining);
        cells.push({ lot, profile, category, planned, done, late });
      });
    });
  });
  return { sectorId, lots: [1, 2, 3], cells };
}

/** Données de démonstration : les activités sont agrégées ici comme le fait le back. */
@Injectable({ providedIn: 'root' })
export class DemoReportingApi extends ReportingApi {
  sector(): Observable<SectorReportData> {
    return of(DEMO_SECTOR_REPORT).pipe(delay(LATENCY_MS));
  }

  department(): Observable<DepartmentReport> {
    const data = DEMO_DEPARTMENT_REPORT;
    const months = Object.fromEntries(
      monthsUntil(data.today).map((m) => [
        m,
        bySector(data.sectors, inMonth(data.activities, m), data.today),
      ]),
    );
    return of({ today: data.today, sectors: data.sectors, months }).pipe(delay(LATENCY_MS));
  }

  departmentAnalysis(
    sectorId: string,
    month: string,
    to: string = month,
  ): Observable<DepartmentAnalysis> {
    const first = Number(month.slice(5, 7));
    const last = Number(to.slice(5, 7));
    const cells = Array.from({ length: last - first + 1 }, (_, i) =>
      demoAnalysis(sectorId, `${month.slice(0, 5)}${String(first + i).padStart(2, '0')}`),
    ).flatMap((a) => a.cells);
    return of({ ...demoAnalysis(sectorId, month), cells }).pipe(delay(LATENCY_MS));
  }

  nationalAnalysis(month: string, to: string = month): Observable<NationalAnalysis> {
    const first = Number(month.slice(5, 7));
    const last = Number(to.slice(5, 7));
    const grouped = new Map<string, OperatorCell>();
    for (const operator of DEMO_NATIONAL_REPORT.operators) {
      for (let m = first; m <= last; m++) {
        const label = `${month.slice(0, 5)}${String(m).padStart(2, '0')}`;
        for (const c of demoAnalysis(operator.id, label).cells) {
          const key = `${operator.id}|${c.profile}|${c.category}`;
          const before = grouped.get(key);
          grouped.set(key, {
            operatorId: operator.id,
            profile: c.profile,
            category: c.category,
            planned: (before?.planned ?? 0) + c.planned,
            done: (before?.done ?? 0) + c.done,
            late: (before?.late ?? 0) + c.late,
          });
        }
      }
    }
    return of({ cells: [...grouped.values()] }).pipe(delay(LATENCY_MS));
  }

  national(): Observable<NationalReport> {
    const data = DEMO_NATIONAL_REPORT;
    const months = Object.fromEntries(
      monthsUntil(data.today).map((m) => [
        m,
        byOperator(data.operators, inMonth(data.activities, m), data.today),
      ]),
    );
    return of({ today: data.today, operators: data.operators, months }).pipe(delay(LATENCY_MS));
  }
}

/** Démo ou back réel selon `useDemoData`. */
export const reportingApiFactory = (): ReportingApi =>
  inject(APP_CONFIG).useDemoData ? inject(DemoReportingApi) : inject(HttpReportingApi);
