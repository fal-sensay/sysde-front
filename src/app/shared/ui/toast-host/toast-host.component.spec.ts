import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastService } from '@core/notifications/toast.service';

import { ToastHostComponent } from './toast-host.component';

describe('ToastHostComponent : au-dessus des panneaux et des fenêtres', () => {
  let show: ReturnType<typeof vi.fn>;
  let hide: ReturnType<typeof vi.fn>;
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;

  beforeEach(() => {
    show = vi.fn();
    hide = vi.fn();
    proto['showPopover'] = show;
    proto['hidePopover'] = hide;
  });

  afterEach(() => {
    delete proto['showPopover'];
    delete proto['hidePopover'];
    document.querySelector('.cdk-overlay-container')?.remove();
  });

  function create() {
    const fixture = TestBed.createComponent(ToastHostComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('est un popover manuel, replacé au sommet de la couche supérieure dès l’affichage', async () => {
    const fixture = create();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).getAttribute('popover')).toBe('manual');
    expect(show).toHaveBeenCalled();
  });

  it('repasse au-dessus quand un nouveau message arrive pendant qu’un panneau est ouvert', async () => {
    const fixture = create();
    await fixture.whenStable();
    const before = show.mock.calls.length;
    TestBed.inject(ToastService).show('Compte créé.', 'success');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(show.mock.calls.length).toBeGreaterThan(before);
  });

  it('repasse au-dessus quand un overlay s’ouvre après lui', async () => {
    const container = document.createElement('div');
    container.className = 'cdk-overlay-container';
    document.body.appendChild(container);
    const fixture = create();
    await fixture.whenStable();
    const before = show.mock.calls.length;
    container.appendChild(document.createElement('div'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(show.mock.calls.length).toBeGreaterThan(before);
  });

  it('repère aussi un conteneur d’overlays créé plus tard', async () => {
    const fixture = create();
    await fixture.whenStable();
    const before = show.mock.calls.length;
    const container = document.createElement('div');
    container.className = 'cdk-overlay-container';
    document.body.appendChild(container);
    // Le premier overlay est déjà dans le conteneur au moment où celui-ci apparaît : on repasse au-dessus aussitôt.
    container.appendChild(document.createElement('div'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(show.mock.calls.length).toBeGreaterThan(before);
    const apres = show.mock.calls.length;
    container.appendChild(document.createElement('div'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(show.mock.calls.length).toBeGreaterThan(apres);
  });
});
