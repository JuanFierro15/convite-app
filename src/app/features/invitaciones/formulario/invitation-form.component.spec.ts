import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AlertController, IonInput, ModalController } from '@ionic/angular';
import {
  BATCH_GONE_MESSAGE,
  EventContextService,
  EventRow,
  InvitationBatchRow,
  InvitationsRepository,
} from '../../../core';
import { InvitationActionsService } from '../invitation-actions.service';
import { DiscardGuard } from './discard-guard';
import { InvitationFormComponent } from './invitation-form.component';

describe('InvitationFormComponent', () => {
  let fixture: ComponentFixture<InvitationFormComponent>;
  let component: InvitationFormComponent;
  let mockEventContext: {
    event: ReturnType<typeof signal<EventRow | null>>;
    batches: ReturnType<typeof signal<InvitationBatchRow[]>>;
    error: ReturnType<typeof signal<string | null>>;
    load: ReturnType<typeof vi.fn>;
  };
  let mockInvitationsRepo: {
    save: ReturnType<typeof vi.fn>;
    findPhoneInEvent: ReturnType<typeof vi.fn>;
  };
  let mockModalCtrl: { dismiss: ReturnType<typeof vi.fn> };
  let mockAlertCtrl: { create: ReturnType<typeof vi.fn> };
  let mockActionsService: { showError: ReturnType<typeof vi.fn> };

  const sampleEvent = {
    id: 'event-1',
    name: 'Baby Shower Ejemplo',
    starts_at: '2026-11-29T15:00:00-05:00',
    rsvp_deadline: '2026-11-15T23:59:59-05:00',
  } as EventRow;

  const batchSecond: InvitationBatchRow = {
    id: 'batch-2',
    event_id: 'event-1',
    name: 'Segunda tanda',
    rsvp_deadline: '2026-11-20T23:59:59-05:00',
    created_at: '2026-11-01T10:00:00-05:00',
  };

  const batchThird: InvitationBatchRow = {
    id: 'batch-3',
    event_id: 'event-1',
    name: 'Última tanda',
    rsvp_deadline: '2026-11-25T23:59:59-05:00',
    created_at: '2026-11-02T10:00:00-05:00',
  };

  beforeEach(async () => {
    vi.useFakeTimers();

    mockEventContext = {
      event: signal(sampleEvent),
      batches: signal<InvitationBatchRow[]>([]),
      error: signal<string | null>(null),
      load: vi.fn().mockResolvedValue(undefined),
    };
    mockInvitationsRepo = {
      save: vi.fn().mockResolvedValue({
        id: 'inv-1',
        event_id: 'event-1',
        group_name: 'Familia Ejemplo',
        kind: 'group',
        phone: null,
        code: 'CODE123',
        created_at: '2026-10-25T00:00:00Z',
        updated_at: '2026-10-25T00:00:00Z',
        guests: [],
      }),
      findPhoneInEvent: vi.fn().mockResolvedValue([]),
    };
    mockModalCtrl = {
      dismiss: vi.fn().mockResolvedValue(true),
    };
    mockAlertCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
        onDidDismiss: vi.fn().mockResolvedValue({ role: 'confirm' }),
      }),
    };
    mockActionsService = {
      showError: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [InvitationFormComponent],
      providers: [
        { provide: EventContextService, useValue: mockEventContext },
        { provide: InvitationsRepository, useValue: mockInvitationsRepo },
        { provide: ModalController, useValue: mockModalCtrl },
        { provide: AlertController, useValue: mockAlertCtrl },
        { provide: InvitationActionsService, useValue: mockActionsService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InvitationFormComponent);
    component = fixture.componentInstance;
    component.eventId = 'event-1';
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('initializes in group mode by default with one empty guest row', () => {
    component.ngOnInit();
    expect(component.kind()).toBe('group');
    expect(component.form.controls.kind.value).toBe('group');
    expect(component.guestsArray.length).toBe(1);
    expect(component.guestsArray.enabled).toBe(true);
    expect(component.phoneStatus()).toBe('empty');
  });

  it('initializes in individual mode when editing an individual invitation', () => {
    component.invitation = {
      id: 'inv-ind',
      event_id: 'event-1',
      batch_id: null,
      group_name: 'Persona Ejemplo',
      kind: 'individual',
      phone: '+573001234567',
      code: 'IND123',
      created_at: '2026-10-25T00:00:00Z',
      updated_at: '2026-10-25T00:00:00Z',
      whatsapp_sent_at: null,
      reminder_sent_at: null,
      guests: [
        {
          id: 'guest-1',
          invitation_id: 'inv-ind',
          event_id: 'event-1',
          full_name: 'Persona Ejemplo',
          rsvp: 'pending',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 0,
          created_at: '2026-10-25T00:00:00Z',
        },
      ],
    };

    component.ngOnInit();
    expect(component.kind()).toBe('individual');
    expect(component.guestsArray.disabled).toBe(true);
    expect(component.form.controls.phone.value).toBe('+57 300 123 4567');
    expect(component.phoneStatus()).toBe('valid');
  });

  it('copies single guest name to group_name when switching group -> individual if name is empty', () => {
    component.ngOnInit();
    component.form.controls.group_name.setValue('');
    component.guestsArray.at(0).controls.full_name.setValue('Persona Ejemplo');

    component.setKind('individual');

    expect(component.kind()).toBe('individual');
    expect(component.form.controls.group_name.value).toBe('Persona Ejemplo');
    expect(component.guestsArray.disabled).toBe(true);
  });

  it('populates empty guest row with group_name when switching individual -> group', () => {
    component.ngOnInit();
    component.setKind('individual');
    component.form.controls.group_name.setValue('Persona Ejemplo');
    component.guestsArray.at(0).controls.full_name.setValue('');

    component.setKind('group');

    expect(component.kind()).toBe('group');
    expect(component.guestsArray.enabled).toBe(true);
    expect(component.guestsArray.at(0).controls.full_name.value).toBe('Persona Ejemplo');
  });

  it('formats raw phone input live and updates status', async () => {
    component.ngOnInit();
    component.form.controls.group_name.setValue('Familia Ejemplo');
    component.guestsArray.at(0).controls.full_name.setValue('Persona Ejemplo');

    const mockNativeInput = {
      value: '3001234567',
      selectionStart: 10,
      setSelectionRange: vi.fn(),
    } as unknown as HTMLInputElement;

    const mockIonInput = {
      getInputElement: vi.fn().mockResolvedValue(mockNativeInput),
    } as unknown as IonInput;

    await component.onPhoneInput(mockIonInput);

    expect(component.form.controls.phone.value).toBe('+57 300 123 4567');
    expect(component.phoneStatus()).toBe('valid');
    expect(component.isSaveDisabled()).toBe(false);
  });

  it('disables save when phone is invalid', async () => {
    component.ngOnInit();

    const mockNativeInput = {
      value: '2001234567',
      selectionStart: 10,
      setSelectionRange: vi.fn(),
    } as unknown as HTMLInputElement;

    const mockIonInput = {
      getInputElement: vi.fn().mockResolvedValue(mockNativeInput),
    } as unknown as IonInput;

    await component.onPhoneInput(mockIonInput);

    expect(component.phoneStatus()).toBe('not_mobile');
    expect(component.isSaveDisabled()).toBe(true);
    expect(component.showPhoneError()).toBe(true);
    expect(component.phoneErrorText()).toBe('El celular debe empezar por 3.');
  });

  it('checks for duplicate phone with 400ms debounce when valid', async () => {
    component.ngOnInit();
    mockInvitationsRepo.findPhoneInEvent.mockResolvedValue(['Familia Vecina']);

    const mockNativeInput = {
      value: '3001234567',
      selectionStart: 10,
      setSelectionRange: vi.fn(),
    } as unknown as HTMLInputElement;

    const mockIonInput = {
      getInputElement: vi.fn().mockResolvedValue(mockNativeInput),
    } as unknown as IonInput;

    await component.onPhoneInput(mockIonInput);

    expect(mockInvitationsRepo.findPhoneInEvent).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    await Promise.resolve();

    expect(mockInvitationsRepo.findPhoneInEvent).toHaveBeenCalledWith(
      'event-1',
      '+573001234567',
      undefined,
    );
    expect(component.duplicatePhoneWarning()).toBe(
      'Este número ya está en la invitación de Familia Vecina.',
    );
  });

  it('saves individual invitation with stable first guest id and single guest payload', async () => {
    component.ngOnInit();
    component.setKind('individual');
    component.form.controls.group_name.setValue('Persona Ejemplo');

    const firstGuestId = component.guestsArray.at(0).controls.id.value;

    await component.save();

    expect(mockInvitationsRepo.save).toHaveBeenCalledWith(
      'event-1',
      expect.any(String),
      {
        kind: 'individual',
        group_name: 'Persona Ejemplo',
        phone: null,
        guests: [{ id: firstGuestId, full_name: 'Persona Ejemplo' }],
      },
      [],
    );
    expect(mockModalCtrl.dismiss).toHaveBeenCalledWith(expect.anything(), 'saved');
  });

  it('confirms with alert before saving individual invitation if multiple named guests were present', async () => {
    component.ngOnInit();
    component.guestsArray.at(0).controls.full_name.setValue('Persona Uno');
    component.addGuest();
    component.guestsArray.at(1).controls.full_name.setValue('Persona Dos');

    component.setKind('individual');
    component.form.controls.group_name.setValue('Persona Uno');

    await component.save();

    expect(mockAlertCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        header: 'Invitación individual',
        message:
          'Esta invitación tiene 2 personas. Como invitación individual quedará solo Persona Uno. ¿Continuar?',
      }),
    );
    expect(mockInvitationsRepo.save).toHaveBeenCalled();
  });

  it('aborts saving individual invitation when alert is cancelled', async () => {
    mockAlertCtrl.create.mockResolvedValue({
      present: vi.fn().mockResolvedValue(undefined),
      onDidDismiss: vi.fn().mockResolvedValue({ role: 'cancel' }),
    });

    component.ngOnInit();
    component.guestsArray.at(0).controls.full_name.setValue('Persona Uno');
    component.addGuest();
    component.guestsArray.at(1).controls.full_name.setValue('Persona Dos');

    component.setKind('individual');
    component.form.controls.group_name.setValue('Persona Uno');

    await component.save();

    expect(mockAlertCtrl.create).toHaveBeenCalled();
    expect(mockInvitationsRepo.save).not.toHaveBeenCalled();
  });

  it('envía los ids de invitados cargados inicialmente aunque se hayan quitado en el formulario', async () => {
    component.eventId = 'event-1';
    component.invitation = {
      id: 'inv-edit',
      event_id: 'event-1',
      batch_id: null,
      group_name: 'Familia Edit',
      kind: 'group',
      phone: null,
      code: 'EDIT123',
      created_at: '2026-10-25T00:00:00Z',
      updated_at: '2026-10-25T00:00:00Z',
      whatsapp_sent_at: null,
      reminder_sent_at: null,
      guests: [
        {
          id: 'g-1',
          invitation_id: 'inv-edit',
          event_id: 'event-1',
          full_name: 'Persona Uno',
          rsvp: 'pending',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 0,
          created_at: '2026-10-25T00:00:00Z',
        },
        {
          id: 'g-2',
          invitation_id: 'inv-edit',
          event_id: 'event-1',
          full_name: 'Persona Dos',
          rsvp: 'pending',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 1,
          created_at: '2026-10-25T00:00:00Z',
        },
      ],
    };

    component.ngOnInit();
    expect(component.guestsArray.length).toBe(2);

    component.removeGuest(1);
    expect(component.guestsArray.length).toBe(1);

    await component.save();

    expect(mockInvitationsRepo.save).toHaveBeenCalledWith(
      'event-1',
      'inv-edit',
      expect.objectContaining({
        guests: [{ id: 'g-1', full_name: 'Persona Uno' }],
      }),
      ['g-1', 'g-2'],
    );
  });

  it('reintenta el guardado enviando la misma lista de ids conocidos cargados', async () => {
    component.eventId = 'event-1';
    component.invitation = {
      id: 'inv-retry',
      event_id: 'event-1',
      batch_id: null,
      group_name: 'Familia Retry',
      kind: 'group',
      phone: null,
      code: 'RETRY123',
      created_at: '2026-10-25T00:00:00Z',
      updated_at: '2026-10-25T00:00:00Z',
      whatsapp_sent_at: null,
      reminder_sent_at: null,
      guests: [
        {
          id: 'g-x',
          invitation_id: 'inv-retry',
          event_id: 'event-1',
          full_name: 'Persona X',
          rsvp: 'pending',
          rsvp_updated_at: null,
          arrived_at: null,
          arrived_by: null,
          sort_order: 0,
          created_at: '2026-10-25T00:00:00Z',
        },
      ],
    };

    mockInvitationsRepo.save.mockRejectedValueOnce(new Error('Network error'));
    component.ngOnInit();

    await component.save();
    expect(mockActionsService.showError).toHaveBeenCalled();
    expect(mockInvitationsRepo.save).toHaveBeenCalledTimes(1);

    mockInvitationsRepo.save.mockResolvedValueOnce({
      id: 'inv-retry',
      event_id: 'event-1',
      group_name: 'Familia Retry',
      kind: 'group',
      phone: null,
      code: 'RETRY123',
      created_at: '2026-10-25T00:00:00Z',
      updated_at: '2026-10-25T00:00:00Z',
      guests: [],
    });

    await component.save();
    expect(mockInvitationsRepo.save).toHaveBeenCalledTimes(2);
    expect(mockInvitationsRepo.save).toHaveBeenLastCalledWith(
      'event-1',
      'inv-retry',
      expect.anything(),
      ['g-x'],
    );
  });

  describe('hasChanges y guardia de descarte', () => {
    it('sin tocar nada, hasChanges() es falso en nueva y en edición con teléfono formateado', () => {
      component.ngOnInit();
      expect(component.hasChanges()).toBe(false);

      const editFixture = TestBed.createComponent(InvitationFormComponent);
      const editComp = editFixture.componentInstance;
      editComp.eventId = 'event-1';
      editComp.invitation = {
        id: 'inv-guard',
        event_id: 'event-1',
        batch_id: null,
        group_name: 'Familia Guard',
        kind: 'group',
        phone: '+573001234567',
        code: 'GRD123',
        created_at: '2026-10-25T00:00:00Z',
        updated_at: '2026-10-25T00:00:00Z',
        whatsapp_sent_at: null,
        reminder_sent_at: null,
        guests: [
          {
            id: 'g-1',
            invitation_id: 'inv-guard',
            event_id: 'event-1',
            full_name: 'Persona Guard',
            rsvp: 'pending',
            rsvp_updated_at: null,
            arrived_at: null,
            arrived_by: null,
            sort_order: 0,
            created_at: '2026-10-25T00:00:00Z',
          },
        ],
      };

      editComp.ngOnInit();
      expect(editComp.hasChanges()).toBe(false);
    });

    it('escribir un nombre vuelve hasChanges verdadero y volver al inicial lo vuelve falso', () => {
      component.ngOnInit();
      expect(component.hasChanges()).toBe(false);

      component.form.controls.group_name.setValue('Nuevo Nombre');
      expect(component.hasChanges()).toBe(true);

      component.form.controls.group_name.setValue('');
      expect(component.hasChanges()).toBe(false);
    });

    it('cambiar el teléfono vuelve hasChanges verdadero y volver al inicial lo vuelve falso', () => {
      component.ngOnInit();
      expect(component.hasChanges()).toBe(false);

      component.form.controls.phone.setValue('+57 300 999 8888');
      expect(component.hasChanges()).toBe(true);

      component.form.controls.phone.setValue('');
      expect(component.hasChanges()).toBe(false);
    });

    it('cambiar el tipo vuelve hasChanges verdadero y volver al inicial lo vuelve falso', () => {
      component.ngOnInit();
      expect(component.hasChanges()).toBe(false);

      component.setKind('individual');
      expect(component.hasChanges()).toBe(true);

      component.setKind('group');
      expect(component.hasChanges()).toBe(false);
    });

    it('agregar una persona vuelve hasChanges verdadero y quitarla lo vuelve falso', () => {
      component.ngOnInit();
      expect(component.hasChanges()).toBe(false);

      component.addGuest();
      expect(component.hasChanges()).toBe(true);

      component.removeGuest(1);
      expect(component.hasChanges()).toBe(false);
    });

    it('el discardGuard recibido queda con hasChanges del formulario', () => {
      const mockGuard: DiscardGuard = {
        hasChanges: () => false,
        canDismiss: vi.fn().mockResolvedValue(true),
      };
      component.discardGuard = mockGuard;
      component.ngOnInit();

      expect(mockGuard.hasChanges()).toBe(false);

      component.form.controls.group_name.setValue('Nombre de Prueba');
      expect(mockGuard.hasChanges()).toBe(true);

      component.form.controls.group_name.setValue('');
      expect(mockGuard.hasChanges()).toBe(false);
    });
  });

  describe('selector de tanda', () => {
    it('sin tandas oculta el selector y save recibe batch_id undefined sin recargar el contexto', async () => {
      mockEventContext.batches.set([]);
      fixture.detectChanges();

      const select = fixture.nativeElement.querySelector('ion-select.batch-select');
      expect(select).toBeNull();

      component.form.controls.group_name.setValue('Familia Sin Tanda');
      component.guestsArray.at(0).controls.full_name.setValue('Persona Uno');
      await component.save();

      expect(mockInvitationsRepo.save).toHaveBeenCalledTimes(1);
      const savedPayload = mockInvitationsRepo.save.mock.calls[0][2];
      expect(savedPayload.batch_id).toBeUndefined();
      expect(mockEventContext.load).not.toHaveBeenCalled();
    });

    it('con 2 tandas muestra opciones ordenadas y al crear propone la más reciente', async () => {
      mockEventContext.batches.set([batchSecond, batchThird]);
      fixture.detectChanges();

      const select = fixture.nativeElement.querySelector('ion-select.batch-select');
      expect(select).not.toBeNull();
      expect(select.getAttribute('interface')).toBe('popover');
      expect(select.getAttribute('labelPlacement')).toBe('stacked');

      const options = Array.from(
        fixture.nativeElement.querySelectorAll('ion-select.batch-select ion-select-option'),
      ) as HTMLElement[];
      expect(options.map((opt) => opt.textContent?.trim())).toEqual([
        'Primera tanda · 15 de noviembre',
        'Segunda tanda · 20 de noviembre',
        'Última tanda · 25 de noviembre',
      ]);

      expect(component.form.controls.batch_id.value).toBe('batch-3');

      component.form.controls.group_name.setValue('Familia Reciente');
      component.guestsArray.at(0).controls.full_name.setValue('Persona Reciente');
      await component.save();

      expect(mockInvitationsRepo.save.mock.calls[0][2].batch_id).toBe('batch-3');
    });

    it('al editar una invitación de la primera tanda muestra "Primera tanda" y guarda null', async () => {
      mockEventContext.batches.set([batchSecond, batchThird]);
      component.invitation = {
        id: 'inv-first',
        event_id: 'event-1',
        batch_id: null,
        group_name: 'Familia Primera',
        kind: 'group',
        phone: null,
        code: 'PRI123',
        created_at: '2026-10-25T00:00:00Z',
        updated_at: '2026-10-25T00:00:00Z',
        whatsapp_sent_at: null,
        reminder_sent_at: null,
        guests: [
          {
            id: 'g-1',
            invitation_id: 'inv-first',
            event_id: 'event-1',
            full_name: 'Persona Primera',
            rsvp: 'pending',
            rsvp_updated_at: null,
            arrived_at: null,
            arrived_by: null,
            sort_order: 0,
            created_at: '2026-10-25T00:00:00Z',
          },
        ],
      };

      fixture.detectChanges();

      expect(component.form.controls.batch_id.value).toBe('first');
      const firstOption = fixture.nativeElement.querySelector(
        'ion-select.batch-select ion-select-option',
      );
      expect(firstOption?.textContent?.trim()).toContain('Primera tanda');

      await component.save();
      expect(mockInvitationsRepo.save.mock.calls[0][2].batch_id).toBeNull();
    });

    it('permite elegir la segunda tanda y la última y guarda su id', async () => {
      mockEventContext.batches.set([batchSecond, batchThird]);
      fixture.detectChanges();

      component.form.controls.group_name.setValue('Familia Cambio');
      component.guestsArray.at(0).controls.full_name.setValue('Persona Cambio');

      component.form.controls.batch_id.setValue('batch-2');
      await component.save();
      expect(mockInvitationsRepo.save.mock.calls[0][2].batch_id).toBe('batch-2');

      component.form.controls.batch_id.setValue('batch-3');
      await component.save();
      expect(mockInvitationsRepo.save.mock.calls[1][2].batch_id).toBe('batch-3');
    });

    it('si la tanda elegida ya no existe recarga las tandas con force y propone la más reciente', async () => {
      mockEventContext.batches.set([batchSecond, batchThird]);
      fixture.detectChanges();
      component.form.controls.group_name.setValue('Familia Cambio');
      component.guestsArray.at(0).controls.full_name.setValue('Persona Cambio');
      component.form.controls.batch_id.setValue('batch-3');

      const gone = new Error('Esa tanda ya no existe. Elige otra.');
      mockInvitationsRepo.save.mockRejectedValueOnce(gone);
      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.batches.set([batchSecond]);
      });

      await component.save();

      expect(mockActionsService.showError).toHaveBeenCalledWith(gone);
      expect(mockEventContext.load).toHaveBeenCalledWith('event-1', { force: true });
      expect(component.form.controls.batch_id.value).toBe('batch-2');
      expect(component.saving()).toBe(false);
    });

    it('C11: si la recarga tras la tanda borrada falla, elige la primera tanda', async () => {
      mockEventContext.batches.set([batchSecond, batchThird]);
      fixture.detectChanges();
      component.form.controls.group_name.setValue('Familia Cambio');
      component.guestsArray.at(0).controls.full_name.setValue('Persona Cambio');
      component.form.controls.batch_id.setValue('batch-3');

      mockInvitationsRepo.save.mockRejectedValueOnce(new Error(BATCH_GONE_MESSAGE));
      // Contrato nuevo: la recarga fallida conserva las tandas anteriores, incluida la borrada.
      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.error.set('No pudimos cargar la información. Inténtalo de nuevo.');
      });

      await component.save();

      expect(mockEventContext.load).toHaveBeenCalledWith('event-1', { force: true });
      expect(component.form.controls.batch_id.value).toBe('first');
      expect(component.form.controls.batch_id.dirty).toBe(true);
      expect(component.saving()).toBe(false);
    });

    it('C11: si la recarga tras la tanda borrada sale bien, elige la tanda más reciente de la lista nueva', async () => {
      const batchFourth: InvitationBatchRow = {
        id: 'batch-4',
        event_id: 'event-1',
        name: 'Cuarta tanda',
        rsvp_deadline: '2026-11-27T23:59:59-05:00',
        created_at: '2026-11-03T10:00:00-05:00',
      };
      mockEventContext.batches.set([batchSecond, batchThird]);
      fixture.detectChanges();
      component.form.controls.group_name.setValue('Familia Cambio');
      component.guestsArray.at(0).controls.full_name.setValue('Persona Cambio');
      component.form.controls.batch_id.setValue('batch-3');

      mockInvitationsRepo.save.mockRejectedValueOnce(new Error(BATCH_GONE_MESSAGE));
      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.error.set(null);
        mockEventContext.batches.set([batchSecond, batchFourth]);
      });

      await component.save();

      expect(component.form.controls.batch_id.value).toBe('batch-4');
    });

    it('al editar una invitación con un batch_id inexistente muestra "Primera tanda" y no la mueve si no se toca el selector', async () => {
      mockEventContext.batches.set([batchSecond, batchThird]);
      component.invitation = {
        id: 'inv-orphan',
        event_id: 'event-1',
        batch_id: 'batch-deleted',
        group_name: 'Familia Huérfana',
        kind: 'group',
        phone: null,
        code: 'ORP123',
        created_at: '2026-10-25T00:00:00Z',
        updated_at: '2026-10-25T00:00:00Z',
        whatsapp_sent_at: null,
        reminder_sent_at: null,
        guests: [
          {
            id: 'g-o1',
            invitation_id: 'inv-orphan',
            event_id: 'event-1',
            full_name: 'Persona Huérfana',
            rsvp: 'pending',
            rsvp_updated_at: null,
            arrived_at: null,
            arrived_by: null,
            sort_order: 0,
            created_at: '2026-10-25T00:00:00Z',
          },
        ],
      };

      fixture.detectChanges();

      expect(component.form.controls.batch_id.value).toBe('first');

      await component.save();
      expect(mockInvitationsRepo.save.mock.calls[0][2].batch_id).toBeUndefined();

      component.form.controls.batch_id.setValue('first');
      component.form.controls.batch_id.markAsDirty();
      await component.save();
      expect(mockInvitationsRepo.save.mock.calls[1][2].batch_id).toBeNull();
    });

    it('cambiar solo la tanda activa la guardia de descarte y volver a la inicial la desactiva', () => {
      mockEventContext.batches.set([batchSecond, batchThird]);
      const mockGuard: DiscardGuard = {
        hasChanges: () => false,
        canDismiss: vi.fn().mockResolvedValue(true),
      };
      component.discardGuard = mockGuard;

      fixture.detectChanges();

      expect(component.hasChanges()).toBe(false);
      expect(mockGuard.hasChanges()).toBe(false);

      component.form.controls.batch_id.setValue('batch-2');
      expect(component.hasChanges()).toBe(true);
      expect(mockGuard.hasChanges()).toBe(true);

      component.form.controls.batch_id.setValue('batch-3');
      expect(component.hasChanges()).toBe(false);
      expect(mockGuard.hasChanges()).toBe(false);
    });
  });

  describe('misma regla para el botón Guardar', () => {
    function fill(...names: string[]): void {
      component.ngOnInit();
      component.form.controls.group_name.setValue('Familia Ejemplo');
      component.guestsArray.at(0).controls.full_name.setValue(names[0]);
      for (const name of names.slice(1)) {
        component.addGuest();
        component.guestsArray.at(component.guestsArray.length - 1).controls.full_name.setValue(name);
      }
    }

    it('se desactiva con el nombre del grupo vacío o solo con espacios y se reactiva', () => {
      fill('Persona Uno');
      expect(component.isSaveDisabled()).toBe(false);

      component.form.controls.group_name.setValue('');
      expect(component.isSaveDisabled()).toBe(true);
      component.form.controls.group_name.setValue('   ');
      expect(component.isSaveDisabled()).toBe(true);
      component.form.controls.group_name.setValue('Familia Ejemplo');
      expect(component.isSaveDisabled()).toBe(false);
    });

    it.each([1, 2])('se desactiva si la persona en la posición %i no tiene nombre', (index) => {
      fill('Persona Uno', 'Persona Dos', 'Persona Tres');
      expect(component.isSaveDisabled()).toBe(false);

      component.guestsArray.at(index).controls.full_name.setValue('  ');
      expect(component.isSaveDisabled()).toBe(true);
      component.guestsArray.at(index).controls.full_name.setValue('Persona Nueva');
      expect(component.isSaveDisabled()).toBe(false);
    });

    it('se desactiva sin personas y al agregar una vacía', () => {
      fill('Persona Uno');
      component.addGuest();
      expect(component.isSaveDisabled()).toBe(true);
      component.removeGuest(1);
      expect(component.isSaveDisabled()).toBe(false);
      component.removeGuest(0);
      expect(component.isSaveDisabled()).toBe(true);
    });

    it('en individual no cuentan las personas, solo el nombre y el teléfono', () => {
      component.ngOnInit();
      component.setKind('individual');
      expect(component.isSaveDisabled()).toBe(true);

      component.form.controls.group_name.setValue('Persona Ejemplo');
      expect(component.isSaveDisabled()).toBe(false);

      component.form.controls.phone.setValue('+57 200');
      component.phoneStatus.set('not_mobile');
      expect(component.isSaveDisabled()).toBe(true);
    });

    it('en individual sin filas, un guardado fallido deja reintentar', async () => {
      fill('Persona Uno');
      component.removeGuest(0);
      component.setKind('individual');
      mockInvitationsRepo.save.mockRejectedValueOnce(new Error('sin red'));

      await component.save();

      expect(component.guestsArray.disabled).toBe(true);
      expect(component.isSaveDisabled()).toBe(false);
      await component.save();
      expect(mockInvitationsRepo.save).toHaveBeenCalledTimes(2);
    });
  });

  describe('etiquetas numeradas de las personas', () => {
    function inputs(): HTMLElement[] {
      return Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
          '.guest-row-wrapper ion-input',
        ),
      );
    }

    function labels(): (string | null)[] {
      return inputs().map(
        (input) =>
          input.querySelector('input')?.getAttribute('aria-label') ??
          input.getAttribute('aria-label'),
      );
    }

    it('numera según la posición actual y recrea el campo al borrar la primera', () => {
      fixture.detectChanges();
      component.guestsArray.at(0).controls.full_name.setValue('Persona Uno');
      component.addGuest();
      component.guestsArray.at(1).controls.full_name.setValue('Persona Dos');
      fixture.detectChanges();

      expect(labels()).toEqual(['Nombre de la persona 1', 'Nombre de la persona 2']);
      const secondBefore = inputs()[1];

      component.removeGuest(0);
      fixture.detectChanges();

      expect(labels()).toEqual(['Nombre de la persona 1']);
      // Un campo nuevo es lo único que hace que ion-input lea la etiqueta otra vez.
      expect(inputs()[0]).not.toBe(secondBefore);
      expect((inputs()[0] as HTMLElement & { value: string }).value).toBe('Persona Dos');

      component.guestsArray.at(0).controls.full_name.setValue('Persona Cambiada');
      expect((inputs()[0] as HTMLElement & { value: string }).value).toBe('Persona Cambiada');
    });
  });
});
