import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { CardComponent } from './card.component';

@Component({
  imports: [CardComponent],
  template: `<ui-card [heading]="heading" [subheading]="subheading">Contenu</ui-card>`,
})
class Host {
  heading: string | undefined;
  subheading: string | undefined;
}

function render(heading?: string, subheading?: string): HTMLElement {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.heading = heading;
  fixture.componentInstance.subheading = subheading;
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('CardComponent', () => {
  it('affiche le titre et le sous-titre', () => {
    const el = render('Titre', 'Sous-titre');
    expect(el.querySelector('h2')?.textContent).toBe('Titre');
    expect(el.querySelector('.ui-card__subtitle')?.textContent).toBe('Sous-titre');
  });

  it('affiche le sous-titre seul, sans titre', () => {
    const el = render(undefined, 'Sous-titre');
    expect(el.querySelector('h2')).toBeNull();
    expect(el.querySelector('.ui-card__subtitle')?.textContent).toBe('Sous-titre');
  });

  it('n’affiche aucun en-tête sans titre ni sous-titre', () => {
    const el = render();
    expect(el.querySelector('.ui-card__head')).toBeNull();
    expect(el.textContent).toContain('Contenu');
  });
});
