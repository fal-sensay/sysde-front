import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { DemoParticipantsApi, ParticipantsApi } from '../data/participants.api';
import type { Invitee } from '../data/planning.models';
import { InviteesPickerComponent } from './invitees-picker.component';

const KOUAME: Invitee = { id: 'dp-01', lastName: 'KOUAME', firstName: 'Jean', village: 'Siporex' };
const TRAORE: Invitee = { id: 'dp-02', lastName: 'TRAORE', firstName: 'Issa', village: 'Bonoua' };

function setup(invitees: readonly Invitee[] = [], locked = false) {
  TestBed.configureTestingModule({
    providers: [
      DemoParticipantsApi,
      { provide: ParticipantsApi, useExisting: DemoParticipantsApi },
    ],
  });
  const fixture = TestBed.createComponent(InviteesPickerComponent);
  fixture.componentRef.setInput('invitees', invitees);
  fixture.componentRef.setInput('locked', locked);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const text = () => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return { fixture, el, text };
}

describe('InviteesPickerComponent', () => {
  it('annonce l’absence d’invités, puis leur nombre', async () => {
    const empty = setup();
    expect(empty.text()).toContain('Aucun invité');
    TestBed.resetTestingModule();

    const two = setup([KOUAME, TRAORE]);
    expect(two.text()).toContain('2 invités');
    expect(two.text()).toContain('KOUAME Jean');
    expect(two.text()).toContain('Siporex');
  });

  it('retire un invité de la liste', () => {
    const { fixture, el } = setup([KOUAME, TRAORE]);
    (el.querySelector('[aria-label="Retirer KOUAME Jean"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.invitees().map((i) => i.id)).toEqual(['dp-02']);
  });

  it('en lecture seule : ni ajout ni retrait, avec la raison', () => {
    const { el, text } = setup([KOUAME], true);
    expect(text()).toContain('soumise ou validée');
    expect(el.querySelector('[aria-label="Retirer KOUAME Jean"]')).toBeNull();
    expect(text()).not.toContain('Ajouter des invités');
  });

  it('cherche un participant et l’invite, sans doublon', async () => {
    vi.useFakeTimers();
    try {
      const { fixture, el, text } = setup();
      const open = Array.from(el.querySelectorAll('button')).find((b) =>
        (b.textContent ?? '').includes('Ajouter des invités'),
      )!;
      open.click();
      fixture.detectChanges();

      const input = el.querySelector('input[type="search"]') as HTMLInputElement;
      input.value = 'kouame';
      input.dispatchEvent(new Event('input'));
      await vi.advanceTimersByTimeAsync(600);
      fixture.detectChanges();

      expect(text()).toContain('KOUAME Jean');
      const invite = Array.from(el.querySelectorAll('li button')).find((b) =>
        (b.textContent ?? '').includes('Inviter'),
      ) as HTMLButtonElement;
      invite.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.invitees().map((i) => i.lastName)).toEqual(['KOUAME']);
      expect(text()).toContain('1 invité :');
      // La personne invitée n'offre plus le bouton « Inviter ».
      expect(
        Array.from(el.querySelectorAll('li button')).some((b) =>
          (b.textContent ?? '').includes('Inviter'),
        ),
      ).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
