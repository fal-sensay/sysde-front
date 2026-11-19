import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from './auth.service';
import { INACTIVITY_LIMIT_MS, markActivity } from './inactivity';
import { InactivityService } from './inactivity.service';

const MINUTE = 60_000;

describe('InactivityService', () => {
  let authenticated: ReturnType<typeof signal<boolean>>;
  const expire = vi.fn();

  function start(): void {
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { isAuthenticated: authenticated, expire } }],
    });
    TestBed.inject(InactivityService);
    TestBed.tick();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    expire.mockReset();
    authenticated = signal(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ferme la session après 15 minutes sans action', () => {
    start();
    vi.advanceTimersByTime(INACTIVITY_LIMIT_MS - MINUTE);
    expect(expire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(MINUTE + 100);
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('repart de zéro à chaque action de l’utilisateur', () => {
    start();
    vi.advanceTimersByTime(10 * MINUTE);
    window.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(10 * MINUTE);
    expect(expire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5 * MINUTE + 100);
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('tient compte de l’activité d’un autre onglet', () => {
    start();
    vi.advanceTimersByTime(10 * MINUTE);
    markActivity(Date.now());
    vi.advanceTimersByTime(10 * MINUTE);
    expect(expire).not.toHaveBeenCalled();
  });

  it('ferme tout de suite une session retrouvée après plus de 15 minutes d’absence', () => {
    markActivity(Date.now() - 20 * MINUTE);
    start();
    expect(expire).toHaveBeenCalledTimes(1);
  });

  it('ne surveille rien sans session ouverte', () => {
    authenticated.set(false);
    start();
    vi.advanceTimersByTime(30 * MINUTE);
    expect(expire).not.toHaveBeenCalled();
  });

  it('arrête la surveillance à la fermeture de la session', () => {
    start();
    authenticated.set(false);
    TestBed.tick();
    vi.advanceTimersByTime(30 * MINUTE);
    expect(expire).not.toHaveBeenCalled();
  });
});
