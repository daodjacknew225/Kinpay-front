import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BadgeComponent } from './badge.component';

@Component({
  imports: [BadgeComponent],
  template: `<kp-badge variant="danger">Bloqué</kp-badge><kp-badge>Niveau 0</kp-badge>`,
})
class HostComponent {}

describe('BadgeComponent', () => {
  it('affiche le texte avec la variante demandée (gris par défaut)', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const badges = (fixture.nativeElement as HTMLElement).querySelectorAll('.badge');
    expect(badges[0]!.textContent?.trim()).toBe('Bloqué');
    expect(badges[0]!.classList).toContain('badge--danger');
    expect(badges[1]!.classList).toContain('badge--neutral');
  });
});
