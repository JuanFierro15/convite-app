import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular';
import { environment } from '../../../../environments/environment';
import { environment as productionEnvironment } from '../../../../environments/environment.prod';
import { InvitationsRepository } from '../../../core';
import { InvitationActionsService } from '../invitation-actions.service';
import { InvitationQrComponent } from './invitation-qr.component';

describe('InvitationQrComponent', () => {
  let fixture: ComponentFixture<InvitationQrComponent>;
  let component: InvitationQrComponent;
  let mockInvitationsRepo: { guestLink: ReturnType<typeof vi.fn> };
  let mockModalCtrl: { dismiss: ReturnType<typeof vi.fn> };
  let mockActionsService: { showError: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    mockInvitationsRepo = {
      guestLink: vi.fn().mockReturnValue('https://convite.test/i/ABC1234'),
    };
    mockModalCtrl = {
      dismiss: vi.fn().mockResolvedValue(true),
    };
    mockActionsService = {
      showError: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InvitationQrComponent],
      providers: [
        { provide: InvitationsRepository, useValue: mockInvitationsRepo },
        { provide: ModalController, useValue: mockModalCtrl },
        { provide: InvitationActionsService, useValue: mockActionsService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InvitationQrComponent);
    component = fixture.componentInstance;
    component.invitation = {
      group_name: 'Familia Ejemplo',
      code: 'ABC1234',
    };
    component.eventName = 'Evento Ejemplo';
  });

  it('initializes invitation link and labels', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.groupName()).toBe('Familia Ejemplo');
    expect(mockInvitationsRepo.guestLink).toHaveBeenCalledWith('ABC1234');
    expect(component.guestUrl()).toBe('https://convite.test/i/ABC1234');
  });

  it('dismisses modal when close is called', async () => {
    await component.close();
    expect(mockModalCtrl.dismiss).toHaveBeenCalled();
  });

  describe('nota del enlace', () => {
    const notes = (): string[] =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('.qr-link-note')].map(
        (note) => note.textContent?.trim() ?? '',
      );

    afterEach(() => {
      environment.guestLinkNote = null;
    });

    it('no aparece en los entornos de la app, que no la traen', () => {
      expect(environment.guestLinkNote).toBeNull();
      expect(productionEnvironment.guestLinkNote).toBeNull();
      fixture.detectChanges();
      expect(notes()).toEqual([]);
    });

    it('se muestra completa cuando el entorno trae una', () => {
      environment.guestLinkNote = 'Nota de prueba.';
      const invitation = component.invitation;
      fixture = TestBed.createComponent(InvitationQrComponent);
      fixture.componentInstance.invitation = invitation;
      fixture.detectChanges();
      expect(notes()).toEqual(['Nota de prueba.']);
    });
  });
});
