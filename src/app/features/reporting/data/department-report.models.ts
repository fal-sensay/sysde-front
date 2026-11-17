import type { FieldActivity } from './sector-report.models';

export interface ReportSector {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly chiefName: string;
  readonly collaborators: number;
  readonly plans: {
    readonly validated: number;
    readonly submitted: number;
    readonly draft: number;
  };
}

export interface DepartmentReportData {
  readonly today: string;
  readonly sectors: readonly ReportSector[];
  /** Activités des collaborateurs ; `userId` y désigne le secteur (`ReportSector.id`). */
  readonly activities: readonly FieldActivity[];
}
