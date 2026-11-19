import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastService } from './toast.service';

describe('ToastService', () => {
  let toast: ToastService;

  beforeEach(() => {
    vi.useFakeTimers();
    toast = TestBed.inject(ToastService);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('garde un message 10 secondes avant de le faire disparaître, quel que soit son type', () => {
    for (const tone of ['info', 'success', 'warning', 'error'] as const) {
      toast.show(`message ${tone}`, tone);
    }
    vi.advanceTimersByTime(9_999);
    expect(toast.toasts().length).toBe(4);
    vi.advanceTimersByTime(1);
    expect(toast.toasts().length).toBe(0);
  });

  it('respecte une durée demandée explicitement', () => {
    toast.show('court', 'info', 2_000);
    vi.advanceTimersByTime(2_000);
    expect(toast.toasts().length).toBe(0);
  });

  it('se ferme à la demande avant l’échéance', () => {
    const id = toast.show('à fermer');
    toast.dismiss(id);
    expect(toast.toasts().length).toBe(0);
  });
});
