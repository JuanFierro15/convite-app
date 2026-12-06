import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { AlertController, ModalController, ScrollCustomEvent, ToastController } from '@ionic/angular';
import {
  AuthService,
  EventContextService,
  EventRole,
  EventRow,
  InvitationBatchRow,
  InvitationWithGuests,
  InvitationsRepository,
  RealtimeService,
  RealtimeTable,
  UserError,
} from '../../../core';
import { InvitationActionsService } from '../invitation-actions.service';
import { InvitationFormComponent } from '../formulario/invitation-form.component';
import { InvitationListPage } from './invitation-list.page';

describe('InvitationListPage', () => {
  beforeAll(() => {
    if (!Element.prototype.scrollTo) {
      Element.prototype.scrollTo = vi.fn();
    }
  });

  let fixture: ComponentFixture<InvitationListPage>;
  let component: InvitationListPage;
  let mockModalCtrl: { create: ReturnType<typeof vi.fn> };
  let mockAlertCtrl: { create: ReturnType<typeof vi.fn> };
  let mockToastCtrl: { create: ReturnType<typeof vi.fn> };
  let mockModal: { present: ReturnType<typeof vi.fn>; onDidDismiss: ReturnType<typeof vi.fn> };
  let mockEventContext: {
    event: ReturnType<typeof signal<EventRow | null>>;
    role: ReturnType<typeof signal<EventRole | null>>;
    isOwner: ReturnType<typeof signal<boolean>>;
    batches: ReturnType<typeof signal<InvitationBatchRow[]>>;
    error: ReturnType<typeof signal<string | null>>;
    loading: ReturnType<typeof signal<boolean>>;
    load: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
  let mockInvitationsRepo: {
    list: ReturnType<typeof vi.fn>;
  };
  let mockAuth: {
    ready: ReturnType<typeof signal<boolean>>;
    session: ReturnType<typeof signal<unknown>>;
  };
  let mockRealtime: {
    watch: ReturnType<typeof vi.fn>;
  };
  let mockInvitationActions: {
    confirmDelete: ReturnType<typeof vi.fn>;
    shareWhatsApp: ReturnType<typeof vi.fn>;
    showError: ReturnType<typeof vi.fn>;
  };

  const invWithoutSend: InvitationWithGuests = {
    id: 'inv-1',
    event_id: 'evt-123',
    batch_id: null,
    group_name: 'Familia Uno',
    kind: 'group',
    phone: '+573001111111',
    code: 'CODE1',
    created_at: '2026-10-01T00:00:00-05:00',
    updated_at: '2026-10-01T00:00:00-05:00',
    whatsapp_sent_at: null,
    reminder_sent_at: null,
    guests: [
      {
        id: 'g-1',
        invitation_id: 'inv-1',
        event_id: 'evt-123',
        full_name: 'Persona Uno',
        rsvp: 'pending',
        rsvp_updated_at: null,
        arrived_at: null,
        arrived_by: null,
        sort_order: 0,
        created_at: '2026-10-01T00:00:00-05:00',
      },
    ],
  };

  const invSent: InvitationWithGuests = {
    id: 'inv-2',
    event_id: 'evt-123',
    batch_id: null,
    group_name: 'Familia Dos',
    kind: 'group',
    phone: '+573002222222',
    code: 'CODE2',
    created_at: '2026-10-01T00:00:00-05:00',
    updated_at: '2026-10-01T00:00:00-05:00',
    whatsapp_sent_at: '2026-10-02T10:00:00-05:00',
    reminder_sent_at: null,
    guests: [
      {
        id: 'g-2',
        invitation_id: 'inv-2',
        event_id: 'evt-123',
        full_name: 'Persona Dos',
        rsvp: 'pending',
        rsvp_updated_at: null,
        arrived_at: null,
        arrived_by: null,
        sort_order: 0,
        created_at: '2026-10-01T00:00:00-05:00',
      },
    ],
  };

  const invNoPhone: InvitationWithGuests = {
    id: 'inv-3',
    event_id: 'evt-123',
    batch_id: null,
    group_name: 'Familia Tres',
    kind: 'group',
    phone: null,
    code: 'CODE3',
    created_at: '2026-10-01T00:00:00-05:00',
    updated_at: '2026-10-01T00:00:00-05:00',
    whatsapp_sent_at: null,
    reminder_sent_at: null,
    guests: [
      {
        id: 'g-3',
        invitation_id: 'inv-3',
        event_id: 'evt-123',
        full_name: 'Persona Tres',
        rsvp: 'pending',
        rsvp_updated_at: null,
        arrived_at: null,
        arrived_by: null,
        sort_order: 0,
        created_at: '2026-10-01T00:00:00-05:00',
      },
    ],
  };

  beforeEach(async () => {
    mockModal = {
      present: vi.fn().mockResolvedValue(undefined),
      onDidDismiss: vi.fn().mockResolvedValue({ role: 'backdrop' }),
    };
    mockModalCtrl = {
      create: vi.fn().mockResolvedValue(mockModal),
    };
    mockAlertCtrl = {
      create: vi.fn(),
    };
    mockToastCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
      }),
    };
    mockEventContext = {
      event: signal(null),
      role: signal('owner'),
      isOwner: signal(true),
      batches: signal<InvitationBatchRow[]>([]),
      error: signal(null),
      loading: signal(false),
      load: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn(),
    };
    mockInvitationsRepo = {
      list: vi.fn().mockResolvedValue([]),
    };
    mockAuth = {
      ready: signal(true),
      session: signal({ user: { id: 'usr-1' } }),
    };
    mockRealtime = {
      watch: vi.fn().mockReturnValue(() => {}),
    };
    mockInvitationActions = {
      confirmDelete: vi.fn().mockResolvedValue(false),
      shareWhatsApp: vi.fn().mockResolvedValue(undefined),
      showError: vi.fn().mockResolvedValue(undefined),
    };

    await TestBed.configureTestingModule({
      imports: [InvitationListPage],
      providers: [
        provideRouter([]),
        { provide: ModalController, useValue: mockModalCtrl },
        { provide: AlertController, useValue: mockAlertCtrl },
        { provide: ToastController, useValue: mockToastCtrl },
        { provide: EventContextService, useValue: mockEventContext },
        { provide: InvitationsRepository, useValue: mockInvitationsRepo },
        { provide: AuthService, useValue: mockAuth },
        { provide: RealtimeService, useValue: mockRealtime },
        { provide: InvitationActionsService, useValue: mockInvitationActions },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InvitationListPage);
    fixture.componentRef.setInput('id', 'evt-123');
    component = fixture.componentInstance;
  });

  it('configures openCreateModal sheet with expandToScroll: false, canDismiss and discardGuard in componentProps', async () => {
    await component.openCreateModal();

    expect(mockModalCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        component: InvitationFormComponent,
        componentProps: expect.objectContaining({
          eventId: 'evt-123',
          discardGuard: expect.any(Object),
        }),
        canDismiss: expect.any(Function),
        breakpoints: [0, 0.9, 1],
        initialBreakpoint: 0.9,
        expandToScroll: false,
      }),
    );
  });

  it('shows pending send count button and proper send state labels for invitations', () => {
    component.invitations.set([invWithoutSend, invSent, invNoPhone]);
    component.loading.set(false);
    fixture.detectChanges();

    const sendQueueBtn = fixture.nativeElement.querySelector('.send-queue-button');
    expect(sendQueueBtn).not.toBeNull();
    expect(sendQueueBtn.textContent).toContain('Enviar por WhatsApp (1 por enviar)');

    const sendStates = fixture.nativeElement.querySelectorAll('.send-state');
    expect(sendStates.length).toBe(3);
    expect(sendStates[0].textContent).toContain('Sin enviar');
    expect(sendStates[1].textContent).toContain('Enviada');
    expect(sendStates[2].textContent).toContain('Sin teléfono');
  });

  it('renders updated filter segment labels and summary text formatting', () => {
    const invMixed: InvitationWithGuests = {
      id: 'inv-mixed',
      event_id: 'evt-123',
      batch_id: null,
      group_name: 'Familia Mixta',
      kind: 'group',
      phone: null,
      code: 'MIX123',
      created_at: '2026-10-01T00:00:00-05:00',
      updated_at: '2026-10-01T00:00:00-05:00',
      whatsapp_sent_at: null,
      reminder_sent_at: null,
      guests: [
        {
          id: 'g-m1',
          invitation_id: 'inv-mixed',
          event_id: 'evt-123',
          full_name: 'Invitado Uno',
          rsvp: 'accepted',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 0,
          created_at: '2026-10-01T00:00:00-05:00',
        },
        {
          id: 'g-m2',
          invitation_id: 'inv-mixed',
          event_id: 'evt-123',
          full_name: 'Invitado Dos',
          rsvp: 'pending',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 1,
          created_at: '2026-10-01T00:00:00-05:00',
        },
        {
          id: 'g-m3',
          invitation_id: 'inv-mixed',
          event_id: 'evt-123',
          full_name: 'Invitado Tres',
          rsvp: 'pending',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 2,
          created_at: '2026-10-01T00:00:00-05:00',
        },
      ],
    };

    const invPlural: InvitationWithGuests = {
      id: 'inv-pl',
      event_id: 'evt-123',
      batch_id: null,
      group_name: 'Familia Plural',
      kind: 'group',
      phone: null,
      code: 'PLU123',
      created_at: '2026-10-01T00:00:00-05:00',
      updated_at: '2026-10-01T00:00:00-05:00',
      whatsapp_sent_at: null,
      reminder_sent_at: null,
      guests: [
        {
          id: 'g-p1',
          invitation_id: 'inv-pl',
          event_id: 'evt-123',
          full_name: 'Invitado P1',
          rsvp: 'accepted',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 0,
          created_at: '2026-10-01T00:00:00-05:00',
        },
        {
          id: 'g-p2',
          invitation_id: 'inv-pl',
          event_id: 'evt-123',
          full_name: 'Invitado P2',
          rsvp: 'accepted',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 1,
          created_at: '2026-10-01T00:00:00-05:00',
        },
        {
          id: 'g-p3',
          invitation_id: 'inv-pl',
          event_id: 'evt-123',
          full_name: 'Invitado P3',
          rsvp: 'declined',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 2,
          created_at: '2026-10-01T00:00:00-05:00',
        },
        {
          id: 'g-p4',
          invitation_id: 'inv-pl',
          event_id: 'evt-123',
          full_name: 'Invitado P4',
          rsvp: 'declined',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 3,
          created_at: '2026-10-01T00:00:00-05:00',
        },
      ],
    };

    component.invitations.set([invMixed, invPlural]);
    component.loading.set(false);
    fixture.detectChanges();

    const segmentButtons = fixture.nativeElement.querySelectorAll('ion-segment-button');
    const buttonLabels = Array.from(segmentButtons).map((btn: any) => btn.textContent?.trim());
    expect(buttonLabels).toContain('Todas (2)');
    expect(buttonLabels).toContain('Sin respuesta (0)');
    expect(buttonLabels).toContain('Parciales (2)');
    expect(buttonLabels).toContain('Confirmadas (0)');
    expect(buttonLabels).toContain('No asistirán (0)');

    const summaries = Array.from(fixture.nativeElement.querySelectorAll('.summary-text')).map(
      (el: any) => el.textContent?.trim(),
    );
    expect(summaries[0]).toBe('3 personas · 1 confirmó, 2 sin respuesta');
    expect(summaries[1]).toBe('4 personas · 2 confirmaron, 2 no asistirán');
  });

  it('hides pending send button when all invitations with phone are sent', () => {
    component.invitations.set([invSent, invNoPhone]);
    component.loading.set(false);
    fixture.detectChanges();

    const sendQueueBtn = fixture.nativeElement.querySelector('.send-queue-button');
    expect(sendQueueBtn).toBeNull();
  });

  it('navigates to send queue on openSendQueue', async () => {
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    await component.openSendQueue();

    expect(navigateSpy).toHaveBeenCalledWith(['/eventos', 'evt-123', 'invitaciones', 'envio']);
  });

  it('reloads invitations if shareWhatsApp returns opened: true, but not if opened: false', async () => {
    mockEventContext.event.set({
      id: 'evt-123',
      name: 'Baby Shower',
      starts_at: '2026-11-29T15:00:00-05:00',
      rsvp_deadline: '2026-11-15T00:00:00-05:00',
    } as unknown as EventRow);

    mockInvitationActions.shareWhatsApp.mockResolvedValue({ opened: true, marked: true });
    mockInvitationsRepo.list.mockClear();

    await component.onShareWhatsApp(new Event('click'), invWithoutSend);
    expect(mockInvitationsRepo.list).toHaveBeenCalledWith('evt-123');

    mockInvitationsRepo.list.mockClear();
    mockInvitationActions.shareWhatsApp.mockResolvedValue({ opened: false, marked: false });

    await component.onShareWhatsApp(new Event('click'), invWithoutSend);
    expect(mockInvitationsRepo.list).not.toHaveBeenCalled();
  });

  describe('paginación', () => {
    function buildFakeInvitations(count: number): InvitationWithGuests[] {
      return Array.from({ length: count }, (_, i) => {
        const index = i + 1;
        const id = `inv-${index}`;
        return {
          id,
          event_id: 'evt-123',
          batch_id: null,
          group_name: `Familia Ejemplo ${index}`,
          kind: 'group',
          phone: `+5730000000${index.toString().padStart(2, '0')}`,
          code: `CODE${index}`,
          created_at: '2026-10-01T00:00:00-05:00',
          updated_at: '2026-10-01T00:00:00-05:00',
          whatsapp_sent_at: null,
          reminder_sent_at: null,
          guests: [
            {
              id: `g-${index}`,
              invitation_id: id,
              event_id: 'evt-123',
              full_name: `Persona Ejemplo ${index}`,
              rsvp: 'pending',
              rsvp_updated_at: null,
              arrived_at: null,
              arrived_by: null,
              sort_order: 0,
              created_at: '2026-10-01T00:00:00-05:00',
            },
          ],
        };
      });
    }

    it('con 25 invitaciones muestra 6 cards, existe paginación con "Página 1 de 5" y botón anterior deshabilitado', () => {
      component.invitations.set(buildFakeInvitations(25));
      component.loading.set(false);
      fixture.detectChanges();

      const cards = fixture.nativeElement.querySelectorAll('ion-card.invitation-card');
      expect(cards.length).toBe(6);

      const pagination = fixture.nativeElement.querySelector('nav.pagination');
      expect(pagination).not.toBeNull();

      const status = fixture.nativeElement.querySelector('.pagination__status');
      expect(status?.textContent?.trim()).toBe('Página 1 de 5');

      const prevButton = fixture.nativeElement.querySelector(
        'ion-button[aria-label="Página anterior"]',
      );
      expect(prevButton?.disabled ?? prevButton?.hasAttribute('disabled')).toBe(true);
    });

    it('goToNextPage muestra las invitaciones 7 a 12 con estado "Página 2 de 5"', () => {
      component.invitations.set(buildFakeInvitations(25));
      component.loading.set(false);
      fixture.detectChanges();

      component.goToNextPage();
      fixture.detectChanges();

      const cards = fixture.nativeElement.querySelectorAll('ion-card.invitation-card');
      expect(cards.length).toBe(6);
      expect(cards[0].querySelector('.invitation-card__open')?.textContent?.trim()).toBe('Familia Ejemplo 7');

      const status = fixture.nativeElement.querySelector('.pagination__status');
      expect(status?.textContent?.trim()).toBe('Página 2 de 5');
    });

    it('en la página 5 se ve 1 card y el botón siguiente está deshabilitado', () => {
      component.invitations.set(buildFakeInvitations(25));
      component.loading.set(false);
      fixture.detectChanges();

      for (let i = 0; i < 4; i++) component.goToNextPage();
      fixture.detectChanges();

      const cards = fixture.nativeElement.querySelectorAll('ion-card.invitation-card');
      expect(cards.length).toBe(1);
      expect(cards[0].querySelector('.invitation-card__open')?.textContent?.trim()).toBe('Familia Ejemplo 25');

      const nextButton = fixture.nativeElement.querySelector(
        'ion-button[aria-label="Página siguiente"]',
      );
      expect(nextButton?.disabled ?? nextButton?.hasAttribute('disabled')).toBe(true);
    });

    it('estando en la página 2, cambiar el filtro o la búsqueda deja currentPage en 1', () => {
      component.invitations.set(buildFakeInvitations(25));
      component.loading.set(false);
      fixture.detectChanges();

      component.goToNextPage();
      expect(component.currentPage()).toBe(2);

      component.onFilterChange({ detail: { value: 'pending' } } as never);
      expect(component.currentPage()).toBe(1);

      component.goToNextPage();
      expect(component.currentPage()).toBe(2);

      component.onSearchInput({ detail: { value: 'Ejemplo' } } as never);
      expect(component.currentPage()).toBe(1);
    });

    it('con 6 invitaciones o menos no existe nav.pagination', () => {
      component.invitations.set(buildFakeInvitations(6));
      component.loading.set(false);
      fixture.detectChanges();

      const pagination = fixture.nativeElement.querySelector('nav.pagination');
      expect(pagination).toBeNull();
    });

    it('si estando en la página 3 la lista baja a 8 invitaciones, se ve la página 2 con 2 cards', () => {
      component.invitations.set(buildFakeInvitations(25));
      component.loading.set(false);
      fixture.detectChanges();

      component.goToNextPage();
      component.goToNextPage();
      expect(component.currentPage()).toBe(3);

      component.invitations.set(buildFakeInvitations(8));
      fixture.detectChanges();

      const cards = fixture.nativeElement.querySelectorAll('ion-card.invitation-card');
      expect(cards.length).toBe(2);
      expect(cards[0].querySelector('.invitation-card__open')?.textContent?.trim()).toBe('Familia Ejemplo 7');

      const status = fixture.nativeElement.querySelector('.pagination__status');
      expect(status?.textContent?.trim()).toBe('Página 2 de 2');
    });

    it('totalsLabel con 25 invitaciones sigue contando las 25', () => {
      component.invitations.set(buildFakeInvitations(25));
      component.loading.set(false);
      fixture.detectChanges();

      expect(component.totalsLabel()).toBe('25 invitaciones · 25 personas');
    });
  });

  describe('filtro por tanda', () => {
    const batchTwo: InvitationBatchRow = {
      id: 'batch-2',
      event_id: 'evt-123',
      name: 'Segunda tanda',
      rsvp_deadline: '2026-11-20T23:59:59-05:00',
      created_at: '2026-11-01T10:00:00-05:00',
    };

    const batchThree: InvitationBatchRow = {
      id: 'batch-3',
      event_id: 'evt-123',
      name: 'Tercera tanda',
      rsvp_deadline: '2026-11-25T23:59:59-05:00',
      created_at: '2026-11-02T10:00:00-05:00',
    };

    function makeInvitation(
      id: string,
      groupName: string,
      batchId: string | null,
      rsvp: 'pending' | 'accepted' | 'declined',
      phone: string | null = '+573000000001',
      sentAt: string | null = null,
    ): InvitationWithGuests {
      return {
        id,
        event_id: 'evt-123',
        batch_id: batchId,
        group_name: groupName,
        kind: 'group',
        phone,
        code: `C-${id}`,
        created_at: '2026-10-01T00:00:00-05:00',
        updated_at: '2026-10-01T00:00:00-05:00',
        whatsapp_sent_at: sentAt,
        reminder_sent_at: null,
        guests: [
          {
            id: `g-${id}`,
            invitation_id: id,
            event_id: 'evt-123',
            full_name: `Integrante ${groupName}`,
            rsvp,
            rsvp_updated_at: null,
            arrived_at: null,
            arrived_by: null,
            sort_order: 0,
            created_at: '2026-10-01T00:00:00-05:00',
          },
        ],
      };
    }

    it('sin tandas no muestra el selector ni etiquetas de tanda en las cards', () => {
      mockEventContext.batches.set([]);
      component.invitations.set([invWithoutSend, invSent]);
      component.loading.set(false);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('ion-select.batch-filter')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('.batch-badge').length).toBe(0);
    });

    it('con 3 invitaciones en primera tanda y 2 en segunda actualiza conteos, totales, badges y mantiene pendingSendCount', () => {
      mockEventContext.batches.set([batchTwo, batchThree]);
      const items: InvitationWithGuests[] = [
        makeInvitation('inv-p1', 'Familia Alfa', null, 'pending', '+573001111111', null),
        makeInvitation('inv-p2', 'Familia Beta', null, 'accepted', '+573002222222', null),
        makeInvitation('inv-p3', 'Familia Gamma', null, 'declined', null, null),
        makeInvitation('inv-s1', 'Familia Delta', 'batch-2', 'pending', '+573003333333', null),
        makeInvitation('inv-s2', 'Familia Epsilon', 'batch-2', 'accepted', null, null),
      ];
      component.invitations.set(items);
      component.loading.set(false);
      fixture.detectChanges();

      const select = fixture.nativeElement.querySelector('ion-select.batch-filter');
      expect(select).not.toBeNull();
      const options = Array.from(
        select.querySelectorAll('ion-select-option'),
      ) as HTMLElement[];
      expect(options.map((opt) => opt.textContent?.trim())).toEqual([
        'Todas las tandas',
        'Primera tanda',
        'Segunda tanda',
        'Tercera tanda',
      ]);

      // En "Todas las tandas" cada card muestra su etiqueta de tanda
      const badges = Array.from(fixture.nativeElement.querySelectorAll('.batch-badge')).map(
        (el: any) => el.textContent?.trim(),
      );
      expect(badges).toEqual([
        'Primera tanda',
        'Primera tanda',
        'Primera tanda',
        'Segunda tanda',
        'Segunda tanda',
      ]);
      expect(component.pendingSendCount()).toBe(3);

      // Filtrar por Primera tanda
      component.onBatchFilterChange({ detail: { value: 'first' } } as never);
      fixture.detectChanges();

      expect(component.filterCounts()).toEqual({
        all: 3,
        pending: 1,
        partial: 0,
        accepted: 1,
        declined: 1,
      });
      expect(component.totalsLabel()).toBe('3 invitaciones · 3 personas');
      expect(component.filteredItems().length).toBe(3);
      expect(fixture.nativeElement.querySelectorAll('.batch-badge').length).toBe(0);
      expect(component.pendingSendCount()).toBe(3);

      // Filtrar por Segunda tanda
      component.onBatchFilterChange({ detail: { value: 'batch-2' } } as never);
      fixture.detectChanges();

      expect(component.filterCounts()).toEqual({
        all: 2,
        pending: 1,
        partial: 0,
        accepted: 1,
        declined: 0,
      });
      expect(component.totalsLabel()).toBe('2 invitaciones · 2 personas');
      expect(component.filteredItems().map((item) => item.invitation.id)).toEqual([
        'inv-s1',
        'inv-s2',
      ]);
      expect(component.pendingSendCount()).toBe(3);
    });

    it('combina filtro de tanda, búsqueda y filtro de estado', () => {
      mockEventContext.batches.set([batchTwo]);
      component.invitations.set([
        makeInvitation('inv-1', 'Familia Castro', null, 'accepted'),
        makeInvitation('inv-2', 'Familia Castro', 'batch-2', 'pending'),
        makeInvitation('inv-3', 'Familia Castro', 'batch-2', 'accepted'),
        makeInvitation('inv-4', 'Familia López', 'batch-2', 'accepted'),
      ]);
      component.loading.set(false);
      fixture.detectChanges();

      component.onBatchFilterChange({ detail: { value: 'batch-2' } } as never);
      component.onSearchInput({ detail: { value: 'Castro' } } as never);
      expect(component.filterCounts()).toEqual({
        all: 2,
        pending: 1,
        partial: 0,
        accepted: 1,
        declined: 0,
      });

      component.onFilterChange({ detail: { value: 'accepted' } } as never);
      fixture.detectChanges();

      expect(component.filteredItems().map((item) => item.invitation.id)).toEqual(['inv-3']);
      expect(component.totalsLabel()).toBe('1 invitación · 1 persona');
    });

    it('cambiar el filtro de tanda estando en la página 2 vuelve a la página 1', () => {
      mockEventContext.batches.set([batchTwo]);
      const manyInvitations = Array.from({ length: 15 }, (_, idx) =>
        makeInvitation(
          `inv-page-${idx + 1}`,
          `Familia Pagina ${idx + 1}`,
          idx >= 8 ? 'batch-2' : null,
          'pending',
        ),
      );
      component.invitations.set(manyInvitations);
      component.loading.set(false);
      fixture.detectChanges();

      component.goToNextPage();
      expect(component.currentPage()).toBe(2);

      component.onBatchFilterChange({ detail: { value: 'batch-2' } } as never);
      expect(component.currentPage()).toBe(1);
    });

    it('si la tanda filtrada desaparece de batches(), el filtro vuelve a "Todas las tandas"', () => {
      mockEventContext.batches.set([batchTwo, batchThree]);
      component.invitations.set([
        makeInvitation('inv-1', 'Familia Uno', null, 'pending'),
        makeInvitation('inv-2', 'Familia Dos', 'batch-2', 'pending'),
        makeInvitation('inv-3', 'Familia Tres', 'batch-3', 'pending'),
      ]);
      component.loading.set(false);
      fixture.detectChanges();

      component.onBatchFilterChange({ detail: { value: 'batch-2' } } as never);
      fixture.detectChanges();
      expect(component.filteredItems().map((item) => item.invitation.id)).toEqual(['inv-2']);

      // Se borra batch-2
      mockEventContext.batches.set([batchThree]);
      fixture.detectChanges();

      expect(component.selectedBatchFilter()).toBe('all');
      expect(component.effectiveBatchFilter()).toBe('all');
      expect(component.filteredItems().length).toBe(3);
    });
  });

  describe('botón de recordatorios', () => {
    const reminderEvent = {
      id: 'evt-123',
      name: 'Baby Shower',
      starts_at: '2026-11-29T15:00:00-05:00',
      rsvp_deadline: '2026-11-15T00:00:00-05:00',
    } as unknown as EventRow;

    function makeReminderInvitation(
      id: string,
      rsvp: 'pending' | 'accepted' | 'declined',
      phone: string | null,
      reminderSentAt: string | null = null,
    ): InvitationWithGuests {
      return {
        ...invWithoutSend,
        id,
        phone,
        reminder_sent_at: reminderSentAt,
        guests: [
          {
            ...invWithoutSend.guests[0],
            id: `g-${id}`,
            invitation_id: id,
            rsvp,
          },
        ],
      };
    }

    it('aparece solo dentro de la ventana y con destinatarios pendientes sin reminder_sent_at, y navega a recordatorios', async () => {
      mockEventContext.event.set(reminderEvent);
      component.invitations.set([
        makeReminderInvitation('r-1', 'accepted', '+573001111111', null),
        makeReminderInvitation('r-2', 'accepted', '+573002222222', '2026-11-28T09:00:00-05:00'),
        makeReminderInvitation('r-3', 'accepted', null, null),
        makeReminderInvitation('r-4', 'pending', '+573003333333', null),
        makeReminderInvitation('r-5', 'declined', '+573004444444', null),
      ]);
      component.loading.set(false);

      component.now.set(new Date('2026-11-27T12:00:00-05:00'));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.send-reminder-button')).toBeNull();

      component.now.set(new Date('2026-11-28T12:00:00-05:00'));
      fixture.detectChanges();

      const btn = fixture.nativeElement.querySelector('.send-reminder-button');
      expect(btn).not.toBeNull();
      expect(btn.textContent).toContain('Recordatorios (1 por enviar)');

      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      await component.openReminderQueue();
      expect(navigateSpy).toHaveBeenCalledWith([
        '/eventos',
        'evt-123',
        'invitaciones',
        'recordatorios',
      ]);

      component.invitations.set([
        makeReminderInvitation('r-1', 'accepted', '+573001111111', '2026-11-28T10:00:00-05:00'),
        makeReminderInvitation('r-3', 'accepted', null, null),
      ]);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.send-reminder-button')).toBeNull();
    });

    it('muestra el botón al cruzar la medianoche de apertura en Bogotá cambiando solo component.now', () => {
      mockEventContext.event.set(reminderEvent);
      component.invitations.set([
        makeReminderInvitation('r-1', 'accepted', '+573001111111', null),
      ]);
      component.loading.set(false);

      component.now.set(new Date('2026-11-27T23:59:00-05:00'));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.send-reminder-button')).toBeNull();

      component.now.set(new Date('2026-11-28T00:00:00-05:00'));
      fixture.detectChanges();

      const btn = fixture.nativeElement.querySelector('.send-reminder-button');
      expect(btn).not.toBeNull();
      expect(btn.textContent).toContain('Recordatorios (1 por enviar)');
    });

    it('oculta el botón al cruzar la medianoche de cierre en Bogotá cambiando solo component.now', () => {
      mockEventContext.event.set(reminderEvent);
      component.invitations.set([
        makeReminderInvitation('r-1', 'accepted', '+573001111111', null),
      ]);
      component.loading.set(false);

      component.now.set(new Date('2026-11-29T23:59:00-05:00'));
      fixture.detectChanges();
      const btn = fixture.nativeElement.querySelector('.send-reminder-button');
      expect(btn).not.toBeNull();
      expect(btn.textContent).toContain('Recordatorios (1 por enviar)');

      component.now.set(new Date('2026-11-30T00:00:00-05:00'));
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.send-reminder-button')).toBeNull();
    });

    it('ionViewWillEnter actualiza now de inmediato a la hora actual del sistema', () => {
      vi.useFakeTimers();
      let localFixture: ComponentFixture<InvitationListPage> | null = null;
      try {
        const constructedAt = new Date('2026-11-27T10:00:00-05:00');
        vi.setSystemTime(constructedAt);

        localFixture = TestBed.createComponent(InvitationListPage);
        localFixture.componentRef.setInput('id', 'evt-123');
        const localComponent = localFixture.componentInstance;
        expect(localComponent.now().getTime()).toBe(constructedAt.getTime());

        const enteredAt = new Date('2026-11-28T00:00:00-05:00');
        vi.setSystemTime(enteredAt);
        expect(localComponent.now().getTime()).toBe(constructedAt.getTime());

        localComponent.ionViewWillEnter();
        expect(localComponent.now().getTime()).toBe(enteredAt.getTime());
      } finally {
        localFixture?.componentInstance.ionViewWillLeave();
        localFixture?.destroy();
        vi.useRealTimers();
      }
    });

    it('el temporizador actualiza now cada 60 s tras ionViewWillEnter y se detiene en ionViewWillLeave', () => {
      vi.useFakeTimers();
      try {
        const start = new Date('2026-11-27T23:59:30-05:00');
        vi.setSystemTime(start);

        component.ionViewWillEnter();
        expect(component.now().getTime()).toBe(start.getTime());

        vi.advanceTimersByTime(60_000);
        expect(component.now().getTime()).toBe(start.getTime() + 60_000);

        const afterTick = component.now().getTime();
        component.ionViewWillLeave();

        vi.advanceTimersByTime(120_000);
        expect(component.now().getTime()).toBe(afterTick);
      } finally {
        component.ionViewWillLeave();
        vi.useRealTimers();
      }
    });

    it('llamar ionViewWillEnter dos veces seguidas y luego ionViewWillLeave una vez no deja intervalos vivos', () => {
      vi.useFakeTimers();
      try {
        const firstEnter = new Date('2026-11-28T10:00:00-05:00');
        vi.setSystemTime(firstEnter);
        component.ionViewWillEnter();

        const secondEnter = new Date('2026-11-28T10:05:00-05:00');
        vi.setSystemTime(secondEnter);
        component.ionViewWillEnter();
        expect(component.now().getTime()).toBe(secondEnter.getTime());

        component.ionViewWillLeave();

        vi.advanceTimersByTime(120_000);
        expect(component.now().getTime()).toBe(secondEnter.getTime());
      } finally {
        component.ionViewWillLeave();
        vi.useRealTimers();
      }
    });

    it('destruir el componente con el intervalo activo detiene el temporizador', () => {
      vi.useFakeTimers();
      try {
        const start = new Date('2026-11-28T11:00:00-05:00');
        vi.setSystemTime(start);
        component.ionViewWillEnter();

        vi.advanceTimersByTime(60_000);
        const beforeDestroy = component.now().getTime();
        expect(beforeDestroy).toBe(start.getTime() + 60_000);

        fixture.destroy();

        vi.advanceTimersByTime(120_000);
        expect(component.now().getTime()).toBe(beforeDestroy);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('tarjeta con enlace estirado', () => {
    async function render(): Promise<HTMLElement> {
      mockInvitationsRepo.list.mockResolvedValue([invWithoutSend, invSent]);
      mockEventContext.event.set({
        id: 'evt-123',
        starts_at: '2026-11-29T15:00:00-05:00',
      } as EventRow);
      component.invitations.set([invWithoutSend, invSent]);
      component.loading.set(false);
      fixture.detectChanges();
      await fixture.whenStable();
      return fixture.nativeElement as HTMLElement;
    }

    it('cada tarjeta tiene un solo botón nativo con el nombre y WhatsApp queda fuera de él', async () => {
      const host = await render();
      const cards = Array.from(host.querySelectorAll('ion-card.invitation-card'));
      const openButtons = Array.from(host.querySelectorAll('button.invitation-card__open'));

      expect(cards.length).toBe(2);
      expect(openButtons.length).toBe(2);
      expect(openButtons.map((button) => button.textContent?.trim())).toEqual([
        'Familia Uno',
        'Familia Dos',
      ]);
      for (const button of openButtons) {
        expect(button.getAttribute('type')).toBe('button');
        expect(button.querySelector('ion-button, button, a')).toBeNull();
      }
      for (const card of cards) {
        expect(card.hasAttribute('button')).toBe(false);
        expect((card as HTMLElement & { button?: boolean }).button).not.toBe(true);
        expect(card.querySelectorAll('button.invitation-card__open').length).toBe(1);
      }
      for (const whatsapp of Array.from(host.querySelectorAll('.whatsapp-button'))) {
        expect(whatsapp.closest('button.invitation-card__open')).toBeNull();
      }
    });

    it('el botón de la segunda tarjeta abre la segunda invitación y tocar la tarjeta sola no navega', async () => {
      const host = await render();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      host.querySelectorAll<HTMLElement>('ion-card.invitation-card')[1].click();
      expect(navigate).not.toHaveBeenCalled();

      host.querySelectorAll<HTMLButtonElement>('button.invitation-card__open')[1].click();
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/eventos', 'evt-123', 'invitaciones', 'inv-2']);
    });

    it('WhatsApp de la última tarjeta comparte esa invitación y no navega', async () => {
      const host = await render();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const share = vi.spyOn(component, 'onShareWhatsApp').mockResolvedValue(undefined);

      const buttons = host.querySelectorAll<HTMLElement>('.whatsapp-button');
      buttons[buttons.length - 1].click();

      expect(share).toHaveBeenCalledTimes(1);
      expect(share).toHaveBeenCalledWith(expect.any(Event), invSent);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('el spinner de carga se anuncia y el filtro lleva la pista de desplazamiento', () => {
      component.loading.set(true);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const spinner = host.querySelector('.loading-container ion-spinner');

      expect(spinner?.getAttribute('aria-label')).toBe('Cargando');
      expect(host.querySelector('ion-segment')?.hasAttribute('appscrollhint')).toBe(true);
    });
  });

  describe('botón flotante al desplazar', () => {
    function scrollTo(scrollTop: number): boolean {
      component.onContentScroll({ detail: { scrollTop } } as ScrollCustomEvent);
      fixture.detectChanges();
      const fab = (fixture.nativeElement as HTMLElement).querySelector('ion-fab');
      return fab!.classList.contains('fab--hidden');
    }

    it('se oculta al bajar y vuelve al subir o al estar arriba', () => {
      expect([0, 100, 105, 200, 150, 40].map(scrollTo)).toEqual([
        false,
        true,
        true,
        true,
        false,
        false,
      ]);
    });

    it('exactamente 8 px no cambian el estado y 9 px sí, en las dos direcciones', () => {
      expect(scrollTo(100)).toBe(true);
      expect(scrollTo(92)).toBe(true);
      expect(scrollTo(91)).toBe(false);
      expect(scrollTo(99)).toBe(false);
      expect(scrollTo(100)).toBe(true);
    });

    it('en scrollTop 56 sigue visible y en 57 se oculta', () => {
      expect(scrollTo(56)).toBe(false);
      expect(scrollTo(65)).toBe(true);
      expect(scrollTo(56)).toBe(false);
      expect(scrollTo(0)).toBe(false);
      expect(scrollTo(57)).toBe(true);
    });

    it('un arrastre lento acumula los pasos pequeños', () => {
      expect([56, 60, 64].map(scrollTo)).toEqual([false, false, false]);
      expect(scrollTo(68)).toBe(true);
      expect([65, 62].map(scrollTo)).toEqual([true, true]);
      expect(scrollTo(59)).toBe(false);
    });

    it('al volver a entrar a la pantalla el botón se ve', () => {
      expect(scrollTo(200)).toBe(true);
      component.ionViewWillEnter();
      fixture.detectChanges();
      expect(component.fabHidden()).toBe(false);
      component.ionViewWillLeave();
    });
  });

  describe('carga segura, errores y borrados de Realtime', () => {
    function deferred<T>(): {
      promise: Promise<T>;
      resolve: (value: T) => void;
      reject: (err: unknown) => void;
    } {
      let resolve!: (value: T) => void;
      let reject!: (err: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    it('C7: initializePage y Realtime que responden en orden inverso dejan la lista más nueva (segunda y última invitación)', async () => {
      const firstLoad = deferred<InvitationWithGuests[]>();
      const realtimeLoad = deferred<InvitationWithGuests[]>();
      mockInvitationsRepo.list
        .mockReturnValueOnce(firstLoad.promise)
        .mockReturnValueOnce(realtimeLoad.promise);

      const oldList: InvitationWithGuests[] = [
        { ...invWithoutSend, id: 'old-1', group_name: 'Vieja 1' },
        { ...invSent, id: 'old-2', group_name: 'Vieja 2' },
        { ...invNoPhone, id: 'old-3', group_name: 'Vieja 3' },
      ];
      const newList: InvitationWithGuests[] = [
        { ...invWithoutSend, id: 'new-1', group_name: 'Nueva 1' },
        { ...invSent, id: 'new-2', group_name: 'Nueva 2' },
        { ...invNoPhone, id: 'new-3', group_name: 'Nueva 3' },
      ];

      component.ionViewWillEnter();
      const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      realtimeCallback();

      realtimeLoad.resolve(newList);
      await Promise.resolve();
      await Promise.resolve();

      firstLoad.resolve(oldList);
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(component.invitations().map((item) => item.id)).toEqual(['new-1', 'new-2', 'new-3']);
      expect(component.invitations()[1].group_name).toBe('Nueva 2');
      expect(component.invitations()[2].group_name).toBe('Nueva 3');
      expect(component.loading()).toBe(false);
    });

    it('C3: la primera carga fallida muestra el error a pantalla completa con Reintentar y al reintentar recupera', async () => {
      mockInvitationsRepo.list.mockRejectedValueOnce(new UserError('Sin permiso para este evento.'));

      component.ionViewWillEnter();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(component.loading()).toBe(false);
      expect(component.error()).toBe('Sin permiso para este evento.');
      expect(mockToastCtrl.create).not.toHaveBeenCalled();

      const emptyState = fixture.nativeElement.querySelector('app-empty-state');
      expect(emptyState?.textContent).toContain('Sin permiso para este evento.');
      expect(emptyState?.textContent).toContain('Reintentar');

      mockInvitationsRepo.list.mockResolvedValueOnce([invWithoutSend, invSent, invNoPhone]);
      await component.retryLoad();
      fixture.detectChanges();

      expect(component.error()).toBeNull();
      expect(component.invitations()[1].id).toBe('inv-2');
      expect(component.invitations()[2].id).toBe('inv-3');
    });

    it('C3: una recarga fallida con datos conserva la lista en pantalla y muestra el aviso en danger', async () => {
      mockInvitationsRepo.list.mockResolvedValueOnce([invWithoutSend, invSent, invNoPhone]);

      component.ionViewWillEnter();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      mockInvitationsRepo.list.mockRejectedValueOnce(new Error('network timeout'));
      const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      realtimeCallback();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(component.error()).toBeNull();
      expect(component.invitations().map((item) => item.id)).toEqual(['inv-1', 'inv-2', 'inv-3']);
      expect(component.invitations()[1].group_name).toBe('Familia Dos');
      expect(component.invitations()[2].group_name).toBe('Familia Tres');
      expect(mockToastCtrl.create).toHaveBeenCalledWith({
        message: 'No pudimos cargar las invitaciones. Inténtalo de nuevo.',
        color: 'danger',
        duration: 3000,
        position: 'bottom',
      });
    });

    it('al cambiar de evento reinicia ScreenLoad y descarta una carga pendiente del evento anterior', async () => {
      const oldEventLoad = deferred<InvitationWithGuests[]>();
      mockInvitationsRepo.list.mockReturnValueOnce(oldEventLoad.promise);

      component.ionViewWillEnter();
      fixture.componentRef.setInput('id', 'evt-456');
      mockInvitationsRepo.list.mockRejectedValueOnce(new Error('fallo en nuevo evento'));

      component.ionViewWillEnter();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      oldEventLoad.resolve([invWithoutSend]);
      await Promise.resolve();
      await Promise.resolve();

      expect(component.invitations()).toEqual([]);
      expect(component.error()).toBe('No pudimos cargar las invitaciones. Inténtalo de nuevo.');
      expect(mockToastCtrl.create).not.toHaveBeenCalled();
    });

    it('C10 y C4: isRelevantDelete filtra por invitaciones y personas cargadas y devuelve true en otra tabla', async () => {
      mockInvitationsRepo.list.mockResolvedValueOnce([invWithoutSend, invSent, invNoPhone]);

      component.ionViewWillEnter();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const options = mockRealtime.watch.mock.calls[0][4] as {
        isRelevantDelete?: (table: RealtimeTable, id: string) => boolean;
      };
      expect(options?.isRelevantDelete).toBeTypeOf('function');

      expect(options.isRelevantDelete!('invitations', 'inv-2')).toBe(true);
      expect(options.isRelevantDelete!('invitations', 'inv-3')).toBe(true);
      expect(options.isRelevantDelete!('invitations', 'inv-ajena')).toBe(false);

      expect(options.isRelevantDelete!('guests', 'g-2')).toBe(true);
      expect(options.isRelevantDelete!('guests', 'g-3')).toBe(true);
      expect(options.isRelevantDelete!('guests', 'g-ajeno')).toBe(false);

      expect(options.isRelevantDelete!('tasks', 'tsk-1')).toBe(true);
    });

    it('C2: isRelevantDelete devuelve true para ids ajenos antes de la primera carga buena y durante una recarga en curso, y false en reposo', async () => {
      const firstLoad = deferred<InvitationWithGuests[]>();
      const reloadLoad = deferred<InvitationWithGuests[]>();
      mockInvitationsRepo.list
        .mockReturnValueOnce(firstLoad.promise)
        .mockReturnValueOnce(reloadLoad.promise);

      component.ionViewWillEnter();

      const options = mockRealtime.watch.mock.calls[0][4] as {
        isRelevantDelete?: (table: RealtimeTable, id: string) => boolean;
      };
      const isRelevant = options.isRelevantDelete!;
      expect(isRelevant('invitations', 'inv-ajena')).toBe(true);
      expect(isRelevant('guests', 'g-ajeno')).toBe(true);

      firstLoad.resolve([invWithoutSend, invSent, invNoPhone]);
      await Promise.resolve();
      await Promise.resolve();
      await fixture.whenStable();

      expect(isRelevant('invitations', 'inv-ajena')).toBe(false);
      expect(isRelevant('guests', 'g-ajeno')).toBe(false);

      const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      realtimeCallback();

      expect(isRelevant('invitations', 'inv-ajena')).toBe(true);
      expect(isRelevant('guests', 'g-ajeno')).toBe(true);

      reloadLoad.resolve([invWithoutSend, invSent, invNoPhone]);
      await Promise.resolve();
      await Promise.resolve();
      await fixture.whenStable();

      expect(isRelevant('invitations', 'inv-ajena')).toBe(false);
      expect(isRelevant('guests', 'g-ajeno')).toBe(false);
    });
  });
});
