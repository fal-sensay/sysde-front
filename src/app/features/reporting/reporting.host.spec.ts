import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CurrentUser } from '@core/auth/current-user';

import { DepartmentReportingPage } from './department-reporting.page';
import { NationalReportingPage } from './national-reporting.page';
import { ReportingHost } from './reporting.host';
import { SectorReportingPage } from './sector-reporting.page';

@Component({ selector: 'sysde-sector-reporting-page', template: 'secteur' })
class SectorStub {}
@Component({ selector: 'sysde-department-reporting-page', template: 'département' })
class DepartmentStub {}
@Component({ selector: 'sysde-national-reporting-page', template: 'national' })
class NationalStub {}

function render(flags: {
  sector?: boolean;
  secretary?: boolean;
  tapping?: boolean;
  ordinary?: boolean;
  department?: boolean;
  global?: boolean;
}): string {
  const on = (v?: boolean): ReturnType<typeof signal<boolean>> => signal(v === true);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CurrentUser,
        useValue: {
          isSectorHead: on(flags.sector),
          isSecretary: on(flags.secretary),
          isTappingController: on(flags.tapping),
          isOrdinaryController: on(flags.ordinary),
          isDepartmentHead: on(flags.department),
          hasGlobalView: on(flags.global),
        },
      },
    ],
  });
  TestBed.overrideComponent(ReportingHost, {
    remove: { imports: [DepartmentReportingPage, NationalReportingPage, SectorReportingPage] },
    add: { imports: [DepartmentStub, NationalStub, SectorStub] },
  });
  const fixture = TestBed.createComponent(ReportingHost);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent?.trim() ?? '';
}

describe('ReportingHost', () => {
  it('ouvre la page de son profil', () => {
    expect(render({ sector: true })).toBe('secteur');
  });

  it('secrétaire : la page du secteur', () => {
    expect(render({ secretary: true })).toBe('secteur');
  });

  it('contrôleur de saignée : la page du secteur', () => {
    expect(render({ tapping: true })).toBe('secteur');
  });

  it('contrôleur ordinaire : la page du secteur', () => {
    expect(render({ ordinary: true })).toBe('secteur');
  });

  it('chef de département : sa page', () => {
    expect(render({ department: true })).toBe('département');
  });

  it('administrateur et superviseur : la vue nationale', () => {
    expect(render({ global: true })).toBe('national');
  });

  it('sans profil reconnu (déconnexion en cours) : aucune page, donc aucun appel refusé', () => {
    expect(render({})).toBe('');
  });
});
