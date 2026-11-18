import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Subject, of } from 'rxjs';
import { describe, expect, it, beforeEach } from 'vitest';

import { AuthService } from '@core/auth/auth.service';
import { CurrentUser } from '@core/auth/current-user';

import { NotificationService } from './notification.service';
import { DemoNotificationsApi, NotificationsApi, type NotificationDto } from './notifications.api';

describe('NotificationService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        { provide: CurrentUser, useValue: { user: () => ({ email: 'a@sysde.ci' }) } },
        { provide: NotificationsApi, useValue: new DemoNotificationsApi() },
      ],
    });
  });

  it('ne montre que les notifications du destinataire et compte les non lues', () => {
    const service = TestBed.inject(NotificationService);
    service.notify('a@sysde.ci', 'Planning validé', 'Message', 'success');
    service.notify('b@sysde.ci', 'Autre', 'Message');
    expect(service.mine().length).toBe(1);
    expect(service.unread()).toBe(1);
    service.markAllRead();
    expect(service.unread()).toBe(0);
  });
});

describe('NotificationService avec le back', () => {
  const dto = (over: Partial<NotificationDto> = {}): NotificationDto => ({
    id: 'n1',
    title: 'Planning validé',
    message: 'Votre planning 2026 a été validé.',
    tone: 'success',
    createdAt: '2026-11-18T09:00:00Z',
    read: false,
    ...over,
  });

  function setup(list: NotificationDto[]) {
    const calls: string[] = [];
    const session = signal<object | null>({ token: 't' });
    const live = new Subject<NotificationDto>();
    const api = {
      remote: true,
      list: () => of(list),
      stream: () => live,
      markRead: (id: string) => {
        calls.push(`lue:${id}`);
        return of(undefined);
      },
      markAllRead: () => {
        calls.push('lues');
        return of(undefined);
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: CurrentUser, useValue: { user: () => ({ email: '' }) } },
        { provide: AuthService, useValue: { session } },
        { provide: NotificationsApi, useValue: api },
      ],
    });
    return { service: TestBed.inject(NotificationService), calls, session, live };
  }

  it('lit les notifications du serveur, même sans e-mail, et ne fabrique rien en local', () => {
    const { service } = setup([dto(), dto({ id: 'n2', read: true })]);
    TestBed.tick();
    expect(service.mine().map((n) => n.id)).toEqual(['n1', 'n2']);
    expect(service.unread()).toBe(1);
    service.notify('a@sysde.ci', 'Local', 'ne doit rien créer');
    expect(service.mine().length).toBe(2);
  });

  it('marque comme lue côté serveur, une ou toutes', () => {
    const { service, calls } = setup([dto(), dto({ id: 'n2' })]);
    TestBed.tick();
    service.markRead('n1');
    expect(service.unread()).toBe(1);
    service.markAllRead();
    expect(service.unread()).toBe(0);
    expect(calls).toEqual(['lue:n1', 'lues']);
  });

  it('vide la liste à la déconnexion', () => {
    const { service, session } = setup([dto()]);
    TestBed.tick();
    expect(service.mine().length).toBe(1);
    session.set(null);
    TestBed.tick();
    expect(service.mine()).toEqual([]);
  });

  it('ajoute une notification poussée par le flux, une seule fois', () => {
    const { service, live } = setup([dto()]);
    TestBed.tick();
    live.next(dto({ id: 'n9', title: 'Activité rejetée', createdAt: '2026-11-18T10:00:00Z' }));
    live.next(dto({ id: 'n9', title: 'Activité rejetée', createdAt: '2026-11-18T10:00:00Z' }));
    expect(service.mine().map((n) => n.id)).toEqual(['n9', 'n1']);
    expect(service.unread()).toBe(2);
  });

  it('coupe le flux à la déconnexion', () => {
    const { session, live } = setup([dto()]);
    TestBed.tick();
    expect(live.observed).toBe(true);
    session.set(null);
    TestBed.tick();
    expect(live.observed).toBe(false);
  });
});
