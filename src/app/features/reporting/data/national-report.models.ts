import type { FieldActivity } from './sector-report.models';

export type MonthlyReportStatus = 'transmis' | 'en-cours' | 'en-retard';

export const MONTHLY_REPORT_LABEL: Readonly<Record<MonthlyReportStatus, string>> = {
  transmis: 'Transmis',
  'en-cours': 'En cours',
  'en-retard': 'En retard',
};

export interface ReportOperator {
  readonly id: string;
  readonly acronym: string;
  readonly name: string;
  readonly sectors: number;
  readonly collaborators: number;
  /** Rapport mensuel de l'opérateur ; absent avec le back réel (son origine n'est pas définie). */
  readonly monthlyReport?: MonthlyReportStatus;
  readonly plans: {
    readonly validated: number;
    readonly submitted: number;
    readonly draft: number;
  };
}

export interface NationalReportData {
  readonly today: string;
  readonly operators: readonly ReportOperator[];
  /** Activités remontées ; `userId` y désigne l'opérateur (`ReportOperator.id`). */
  readonly activities: readonly FieldActivity[];
}
