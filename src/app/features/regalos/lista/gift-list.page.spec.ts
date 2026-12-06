import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import {
  ActionSheetController,
  AlertController,
  ModalController,
  ToastController,
} from '@ionic/angular';
import {
  EventContextService,
  EventRole,
  EventRow,
  GiftWithReservations,
  GiftsRepository,
  RealtimeService,
} from '../../../core';
import { GiftFormComponent } from '../formulario/gift-form.component';
import { GIFTS_PAGE_SIZE, GiftListPage } from './gift-list.page';
import { ScrollHintDirective } from '../../../shared/directives/scroll-hint.directive';

describe('GiftListPage', () => {
  beforeAll(() => {
    if (!Element.prototype.scrollTo) {
      Element.prototype.scrollTo = vi.fn();
    }
  });

  let fixture: ComponentFixture<GiftListPage>;
  let component: GiftListPage;
  let mockModalCtrl: { create: ReturnType<typeof vi.fn> };
  let mockModal: {
    present: ReturnType<typeof vi.fn>;
    onWillDismiss: ReturnType<typeof vi.fn>;
    onDidDismiss: ReturnType<typeof vi.fn>;
  };
  let mockEventContext: {
    event: ReturnType<typeof signal<EventRow | null>>;
    role: ReturnType<typeof signal<EventRole | null>>;
    isOwner: ReturnType<typeof signal<boolean>>;
    error: ReturnType<typeof signal<string | null>>;
    loading: ReturnType<typeof signal<boolean>>;
    load: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
  let mockGiftsRepo: {
    list: ReturnType<typeof vi.fn>;
    addSuggested: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
    releaseReservation: ReturnType<typeof vi.fn>;
  };
  let mockRealtime: {
    watch: ReturnType<typeof vi.fn>;
  };
  let mockAlertCtrl: { create: ReturnType<typeof vi.fn> };
  let mockActionSheetCtrl: { create: ReturnType<typeof vi.fn> };
  let mockToastCtrl: { create: ReturnType<typeof vi.fn> };

  const mockRepeatable: GiftWithReservations = {
    id: 'gift-rep',
    event_id: 'evt-123',
    name: 'Pañales',
    description: 'Etapa 1',
    category: 'Higiene',
    kind: 'repeatable',
    max_reservations: 5,
    sort_order: 1,
    created_at: '2026-10-25T00:00:00Z',
    reservations: [
      { id: 'res-1', created_at: '2026-10-25T01:00:00Z' },
      { id: 'res-2', created_at: '2026-10-25T02:00:00Z' },
    ],
  };

  const mockFree: GiftWithReservations = {
    id: 'gift-free',
    event_id: 'evt-123',
    name: 'Regalo libre',
    description: 'A elección',
    category: null,
    kind: 'free',
    max_reservations: null,
    sort_order: 2,
    created_at: '2026-10-25T00:00:00Z',
    reservations: [{ id: 'res-free-1', created_at: '2026-10-25T02:30:00Z' }],
  };

  const mockUnique: GiftWithReservations = {
    id: 'gift-uniq',
    event_id: 'evt-123',
    name: 'Coche paseador',
    description: 'Color gris',
    category: 'Paseo',
    kind: 'unique',
    max_reservations: null,
    sort_order: 3,
    created_at: '2026-10-25T00:00:00Z',
    reservations: [{ id: 'res-3', created_at: '2026-10-25T03:00:00Z' }],
  };

  const mockSuggestion: GiftWithReservations = {
    id: 'gift-sug',
    event_id: 'evt-123',
    name: 'Pañales',
    description: 'Talla recién nacido',
    category: null,
    kind: 'suggestion',
    max_reservations: null,
    sort_order: 4,
    created_at: '2026-10-25T00:00:00Z',
    reservations: [],
  };

  const mockEnvelope: GiftWithReservations = {
    id: 'gift-env',
    event_id: 'evt-123',
    name: 'Lluvia de sobres',
    description: 'Para ahorrar para el bebé',
    category: null,
    kind: 'envelope',
    max_reservations: null,
    sort_order: 5,
    created_at: '2026-10-25T00:00:00Z',
    reservations: [],
  };

  function createUniqueGift(index: number): GiftWithReservations {
    return {
      id: `gift-uniq-${index}`,
      event_id: 'evt-123',
      name: `Regalo único ${index}`,
      description: `Descripción ${index}`,
      category: 'General',
      kind: 'unique',
      max_reservations: null,
      sort_order: index,
      created_at: '2026-10-25T00:00:00Z',
      reservations: [],
    };
  }

  beforeEach(async () => {
    mockModal = {
      present: vi.fn().mockResolvedValue(undefined),
      onWillDismiss: vi.fn().mockResolvedValue({ role: 'backdrop' }),
      onDidDismiss: vi.fn().mockResolvedValue({ role: 'backdrop' }),
    };
    mockModalCtrl = {
      create: vi.fn().mockResolvedValue(mockModal),
    };
    mockEventContext = {
      event: signal(null),
      role: signal('owner'),
      isOwner: signal(true),
      error: signal(null),
      loading: signal(false),
      load: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn(),
    };
    mockGiftsRepo = {
      list: vi.fn().mockResolvedValue([]),
      addSuggested: vi.fn().mockResolvedValue(0),
      remove: vi.fn().mockResolvedValue(undefined),
      releaseReservation: vi.fn().mockResolvedValue(undefined),
    };
    mockRealtime = {
      watch: vi.fn().mockReturnValue(() => {}),
    };
    mockAlertCtrl = {
      create: vi.fn(),
    };
    mockActionSheetCtrl = {
      create: vi.fn(),
    };
    mockToastCtrl = {
      create: vi.fn().mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
      }),
    };

    await TestBed.configureTestingModule({
      imports: [GiftListPage],
      providers: [
        provideRouter([]),
        { provide: ModalController, useValue: mockModalCtrl },
        { provide: EventContextService, useValue: mockEventContext },
        { provide: GiftsRepository, useValue: mockGiftsRepo },
        { provide: RealtimeService, useValue: mockRealtime },
        { provide: AlertController, useValue: mockAlertCtrl },
        { provide: ActionSheetController, useValue: mockActionSheetCtrl },
        { provide: ToastController, useValue: mockToastCtrl },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(GiftListPage);
    fixture.componentRef.setInput('id', 'evt-123');
    component = fixture.componentInstance;
  });

  it('configures openForm sheet with expandToScroll: false', async () => {
    await component.openForm();

    expect(mockModalCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        component: GiftFormComponent,
        componentProps: {
          eventId: 'evt-123',
          gift: null,
          hasFreeGift: false,
          hasEnvelopeGift: false,
        },
        breakpoints: [0, 0.9, 1],
        initialBreakpoint: 0.9,
        expandToScroll: false,
      }),
    );
  });

  it('renders "Nuevo regalo" button and clicking it calls ModalController.create with GiftFormComponent', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    const buttons = fixture.debugElement.queryAll(By.css('ion-button'));
    const newGiftBtn = buttons.find((btn) =>
      btn.nativeElement.textContent?.includes('Nuevo regalo'),
    );
    expect(newGiftBtn).toBeTruthy();

    newGiftBtn?.nativeElement.click();

    expect(mockModalCtrl.create).toHaveBeenCalledWith(
      expect.objectContaining({
        component: GiftFormComponent,
        expandToScroll: false,
      }),
    );
  });

  describe('familyCountLabel', () => {
    it('formats count without max limit', () => {
      expect(component.familyCountLabel(0, null)).toBe('Ninguna familia todavía');
      expect(component.familyCountLabel(1, null)).toBe('1 familia');
      expect(component.familyCountLabel(3, null)).toBe('3 familias');
    });

    it('formats count with max limit including 6 de 10 familias and 0 de 1 familia', () => {
      expect(component.familyCountLabel(6, 10)).toBe('6 de 10 familias');
      expect(component.familyCountLabel(0, 1)).toBe('0 de 1 familia');
      expect(component.familyCountLabel(1, 1)).toBe('1 de 1 familia');
    });
  });

  describe('anonymity in list', () => {
    beforeEach(async () => {
      mockGiftsRepo.list.mockResolvedValue([mockRepeatable, mockUnique]);
      await component.ionViewWillEnter();
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('renders anonymity note in top bar', () => {
      const note = fixture.debugElement.query(By.css('.anonymity-note'));
      expect(note).toBeTruthy();
      expect(note.nativeElement.textContent).toContain(
        'Las reservas son anónimas: aquí solo ves cuántas familias eligieron cada regalo.',
      );
    });

    it('does not contain family names or "Ver familias" in component text', () => {
      const text = fixture.nativeElement.textContent;
      expect(text).not.toContain('Familia');
      expect(text).not.toContain('Ver familias');
    });

    it('does not render any ion-accordion element', () => {
      const accordion = fixture.debugElement.query(By.css('ion-accordion'));
      const accordionGroup = fixture.debugElement.query(By.css('ion-accordion-group'));
      expect(accordion).toBeNull();
      expect(accordionGroup).toBeNull();
    });

    it('displays "Apartado" on reserved unique gift badge', () => {
      const badge = fixture.debugElement.query(By.css('.unique-status-row .badge-soft-success'));
      expect(badge).toBeTruthy();
      expect(badge.nativeElement.textContent.trim()).toBe('Apartado');
    });

    it('opens confirmation alert with new message on confirmRelease', async () => {
      mockAlertCtrl.create.mockResolvedValue({
        present: vi.fn().mockResolvedValue(undefined),
      });

      await component.confirmRelease(mockUnique, mockUnique.reservations[0]);

      expect(mockAlertCtrl.create).toHaveBeenCalledWith(
        expect.objectContaining({
          header: 'Liberar reserva',
          message: '¿Liberar Coche paseador? Volverá a quedar disponible en la lista.',
        }),
      );
    });
  });

  describe('sections and filters', () => {
    beforeEach(async () => {
      mockGiftsRepo.list.mockResolvedValue([
        mockRepeatable,
        mockFree,
        mockUnique,
        mockSuggestion,
        mockEnvelope,
      ]);
      await component.ionViewWillEnter();
      fixture.detectChanges();
      await fixture.whenStable();
    });

    it('"Todos" muestra las cinco secciones en el orden indicado: Repetibles, Libre, Únicos, Sugerencias, Lluvia de sobres', () => {
      component.filter.set('all');
      fixture.detectChanges();

      const headings = fixture.debugElement
        .queryAll(By.css('.section-heading'))
        .map((h) => h.nativeElement.textContent.trim());

      expect(headings).toEqual([
        'Regalos repetibles',
        'Regalo libre',
        'Regalos únicos',
        'Sugerencias',
        'Lluvia de sobres',
      ]);
    });

    it('con el filtro Sugerencias se ven las sugerencias y después la sección "Lluvia de sobres", sin conteo de familias', () => {
      component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'suggestion' } }));
      fixture.detectChanges();

      const headings = fixture.debugElement
        .queryAll(By.css('.section-heading'))
        .map((h) => h.nativeElement.textContent.trim());

      expect(headings).toEqual(['Sugerencias', 'Lluvia de sobres']);

      const cards = fixture.debugElement.queryAll(By.css('.gift-card'));
      expect(cards.length).toBe(2);

      expect(cards[0].nativeElement.textContent).toContain('Sugerencia');
      expect(cards[0].nativeElement.textContent).toContain(
        'Los invitados la ven como idea; no se reserva.',
      );
      expect(cards[0].nativeElement.textContent).not.toContain('familias');
      expect(cards[0].nativeElement.textContent).not.toContain('familia');

      expect(cards[1].nativeElement.textContent).toContain('Lluvia de sobres');
      expect(cards[1].nativeElement.textContent).toContain(
        'Los invitados la ven en su propia card; no se reserva.',
      );
      expect(cards[1].nativeElement.textContent).not.toContain('familias');
      expect(cards[1].nativeElement.textContent).not.toContain('familia');
    });

    it('en Únicos y Repetibles no sale la lluvia de sobres', () => {
      component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'unique' } }));
      fixture.detectChanges();

      let headings = fixture.debugElement
        .queryAll(By.css('.section-heading'))
        .map((h) => h.nativeElement.textContent.trim());
      expect(headings).toEqual(['Regalos únicos']);
      expect(fixture.nativeElement.textContent).not.toContain('Lluvia de sobres');

      component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'repeatable' } }));
      fixture.detectChanges();

      headings = fixture.debugElement
        .queryAll(By.css('.section-heading'))
        .map((h) => h.nativeElement.textContent.trim());
      expect(headings).toEqual(['Regalos repetibles', 'Regalo libre']);
      expect(fixture.nativeElement.textContent).not.toContain('Lluvia de sobres');
    });

    it('openForm pasa hasEnvelopeGift correcto según los regalos del evento', async () => {
      component.gifts.set([mockRepeatable]);
      await component.openForm();
      expect(mockModalCtrl.create).toHaveBeenCalledWith(
        expect.objectContaining({
          componentProps: expect.objectContaining({
            hasEnvelopeGift: false,
          }),
        }),
      );

      component.gifts.set([mockRepeatable, mockEnvelope]);
      await component.openForm();
      expect(mockModalCtrl.create).toHaveBeenCalledWith(
        expect.objectContaining({
          componentProps: expect.objectContaining({
            hasEnvelopeGift: true,
          }),
        }),
      );

      await component.openForm(mockEnvelope);
      expect(mockModalCtrl.create).toHaveBeenCalledWith(
        expect.objectContaining({
          componentProps: expect.objectContaining({
            hasEnvelopeGift: false,
          }),
        }),
      );
    });

    it('el filtro Repetibles muestra repetibles y libre', () => {
      component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'repeatable' } }));
      fixture.detectChanges();

      const headings = fixture.debugElement
        .queryAll(By.css('.section-heading'))
        .map((h) => h.nativeElement.textContent.trim());

      expect(headings).toEqual(['Regalos repetibles', 'Regalo libre']);
    });

    it('onFilterChange actualiza el filtro a valores válidos y reinicia a la página 1', () => {
      component.currentPage.set(2);

      component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'suggestion' } }));
      expect(component.filter()).toBe('suggestion');
      expect(component.currentPage()).toBe(1);

      component.currentPage.set(3);
      component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'repeatable' } }));
      expect(component.filter()).toBe('repeatable');
      expect(component.currentPage()).toBe(1);

      component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'unique' } }));
      expect(component.filter()).toBe('unique');
      expect(component.currentPage()).toBe(1);

      component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'all' } }));
      expect(component.filter()).toBe('all');
      expect(component.currentPage()).toBe(1);
    });
  });

  describe('paginación', () => {
    it('GIFTS_PAGE_SIZE es 6', () => {
      expect(GIFTS_PAGE_SIZE).toBe(6);
    });

    it('con 8 regalos en "Todos" hay "Página 1 de 2", 6 cards en la página 1 y 2 en la 2', async () => {
      const eightGifts: GiftWithReservations[] = Array.from({ length: 8 }, (_, i) =>
        createUniqueGift(i + 1),
      );

      mockGiftsRepo.list.mockResolvedValue(eightGifts);
      await component.ionViewWillEnter();
      fixture.detectChanges();

      const pagination = fixture.debugElement.query(By.css('.pagination'));
      expect(pagination).not.toBeNull();

      const statusEl = fixture.debugElement.query(By.css('.pagination__status'));
      expect(statusEl.nativeElement.textContent.trim()).toBe('Página 1 de 2');

      let cards = fixture.debugElement.queryAll(By.css('.gift-card'));
      expect(cards.length).toBe(6);

      component.goToNextPage();
      fixture.detectChanges();

      expect(statusEl.nativeElement.textContent.trim()).toBe('Página 2 de 2');
      cards = fixture.debugElement.queryAll(By.css('.gift-card'));
      expect(cards.length).toBe(2);
    });

    it('con 6 o menos no hay controles', async () => {
      const sixGifts: GiftWithReservations[] = Array.from({ length: 6 }, (_, i) =>
        createUniqueGift(i + 1),
      );

      mockGiftsRepo.list.mockResolvedValue(sixGifts);
      await component.ionViewWillEnter();
      fixture.detectChanges();

      const pagination = fixture.debugElement.query(By.css('.pagination'));
      expect(pagination).toBeNull();
    });

    it('la primera card de cada página lleva el título de su grupo, y un cambio de grupo dentro de la página también lo lleva', async () => {
      const fourRepeatables: GiftWithReservations[] = Array.from({ length: 4 }, (_, i) => ({
        id: `rep-${i + 1}`,
        event_id: 'evt-123',
        name: `Pañales ${i + 1}`,
        description: null,
        category: 'Higiene',
        kind: 'repeatable' as const,
        max_reservations: 5,
        sort_order: i + 1,
        created_at: '2026-10-25T00:00:00Z',
        reservations: [],
      }));

      const fourUniques: GiftWithReservations[] = Array.from({ length: 4 }, (_, i) => ({
        id: `uniq-${i + 1}`,
        event_id: 'evt-123',
        name: `Coche ${i + 1}`,
        description: null,
        category: 'Paseo',
        kind: 'unique' as const,
        max_reservations: null,
        sort_order: i + 5,
        created_at: '2026-10-25T00:00:00Z',
        reservations: [],
      }));

      mockGiftsRepo.list.mockResolvedValue([...fourRepeatables, ...fourUniques]);
      await component.ionViewWillEnter();
      fixture.detectChanges();

      const page1Headings = fixture.debugElement
        .queryAll(By.css('.section-heading'))
        .map((h) => h.nativeElement.textContent.trim());
      expect(page1Headings).toEqual(['Regalos repetibles', 'Regalos únicos']);

      component.goToNextPage();
      fixture.detectChanges();

      const page2Headings = fixture.debugElement
        .queryAll(By.css('.section-heading'))
        .map((h) => h.nativeElement.textContent.trim());
      expect(page2Headings).toEqual(['Regalos únicos']);
    });

    it('cambiar de filtro vuelve a la página 1', async () => {
      const eightGifts: GiftWithReservations[] = Array.from({ length: 8 }, (_, i) =>
        createUniqueGift(i + 1),
      );

      mockGiftsRepo.list.mockResolvedValue(eightGifts);
      await component.ionViewWillEnter();
      fixture.detectChanges();

      component.goToNextPage();
      fixture.detectChanges();
      expect(component.currentPage()).toBe(2);

      component.onFilterChange(new CustomEvent('ionChange', { detail: { value: 'unique' } }));
      fixture.detectChanges();
      expect(component.currentPage()).toBe(1);
    });

    it('si se borra el único regalo de la última página, la página retrocede', async () => {
      const sevenGifts: GiftWithReservations[] = Array.from({ length: 7 }, (_, i) =>
        createUniqueGift(i + 1),
      );

      mockGiftsRepo.list.mockResolvedValue(sevenGifts);
      await component.ionViewWillEnter();
      fixture.detectChanges();

      component.goToNextPage();
      fixture.detectChanges();
      expect(component.currentPage()).toBe(2);
      expect(component.pagedGifts().page).toBe(2);
      expect(component.pagedGifts().items.length).toBe(1);

      const sixRemaining = sevenGifts.slice(0, 6);
      mockGiftsRepo.list.mockResolvedValue(sixRemaining);

      let deleteHandler: (() => Promise<void>) | undefined;
      mockAlertCtrl.create.mockImplementation(
        async (options: {
          buttons?: Array<{ text: string; role?: string; handler?: () => Promise<void> }>;
        }) => {
          const deleteBtn = options.buttons?.find((b) => b.role === 'destructive');
          deleteHandler = deleteBtn?.handler;
          return { present: vi.fn().mockResolvedValue(undefined) };
        },
      );

      await component.confirmDelete(sevenGifts[6]);
      expect(deleteHandler).toBeDefined();
      await deleteHandler!();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.currentPage()).toBe(1);
      expect(component.pagedGifts().page).toBe(1);
      expect(component.pagedGifts().items.length).toBe(6);
    });

    it('las cards conservan sus detalles (conteo de familias en repetibles, "Liberar" en únicos apartados, "Sugerencia" en sugerencias)', async () => {
      mockGiftsRepo.list.mockResolvedValue([
        mockRepeatable,
        mockFree,
        mockUnique,
        mockSuggestion,
        mockEnvelope,
      ]);
      await component.ionViewWillEnter();
      fixture.detectChanges();

      const cards = fixture.debugElement.queryAll(By.css('.gift-card'));
      expect(cards.length).toBe(5);

      expect(cards[0].nativeElement.textContent).toContain('2 de 5 familias');

      expect(cards[1].nativeElement.textContent).toContain(
        'Familias que llevarán un regalo a su elección',
      );
      expect(cards[1].nativeElement.textContent).toContain('1 familia');

      expect(cards[2].nativeElement.textContent).toContain('Apartado');
      const releaseBtn = cards[2].query(By.css('ion-button[color="danger"]'));
      expect(releaseBtn).not.toBeNull();
      expect(releaseBtn.nativeElement.textContent).toContain('Liberar');

      expect(cards[3].nativeElement.textContent).toContain('Sugerencia');
      expect(cards[3].nativeElement.textContent).toContain(
        'Los invitados la ven como idea; no se reserva.',
      );

      expect(cards[4].nativeElement.textContent).toContain('Lluvia de sobres');
      expect(cards[4].nativeElement.textContent).toContain(
        'Los invitados la ven en su propia card; no se reserva.',
      );
      expect(cards[4].nativeElement.textContent).not.toContain('familias');
      expect(cards[4].nativeElement.textContent).not.toContain('familia');
    });

    it('habilita y deshabilita los botones de navegación en los extremos y permite retroceder', async () => {
      const eightGifts: GiftWithReservations[] = Array.from({ length: 8 }, (_, i) =>
        createUniqueGift(i + 1),
      );

      mockGiftsRepo.list.mockResolvedValue(eightGifts);
      await component.ionViewWillEnter();
      fixture.detectChanges();

      const prevBtn = fixture.nativeElement.querySelector(
        'ion-button[aria-label="Página anterior"]',
      );
      const nextBtn = fixture.nativeElement.querySelector(
        'ion-button[aria-label="Página siguiente"]',
      );
      expect(prevBtn).not.toBeNull();
      expect(nextBtn).not.toBeNull();

      expect(prevBtn?.disabled ?? prevBtn?.hasAttribute('disabled')).toBe(true);
      expect(nextBtn?.disabled ?? nextBtn?.hasAttribute('disabled')).toBe(false);

      nextBtn?.click();
      fixture.detectChanges();

      expect(component.currentPage()).toBe(2);
      expect(prevBtn?.disabled ?? prevBtn?.hasAttribute('disabled')).toBe(false);
      expect(nextBtn?.disabled ?? nextBtn?.hasAttribute('disabled')).toBe(true);

      prevBtn?.click();
      fixture.detectChanges();

      expect(component.currentPage()).toBe(1);
      expect(prevBtn?.disabled ?? prevBtn?.hasAttribute('disabled')).toBe(true);
      expect(nextBtn?.disabled ?? nextBtn?.hasAttribute('disabled')).toBe(false);
    });
  });

  it('el filtro por tipo lleva la pista de desplazamiento', () => {
    fixture.detectChanges();
    const segment = fixture.debugElement.query(By.directive(ScrollHintDirective));

    expect(segment.nativeElement.tagName).toBe('ION-SEGMENT');
  });

  describe('carga ordenada, errores y borrados de Realtime', () => {
    function createDeferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (err: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    it('C7: dos cargas (entrada y Realtime) en orden inverso dejan los datos de la más nueva', async () => {
      const oldList: GiftWithReservations[] = [
        createUniqueGift(1),
        createUniqueGift(2),
        createUniqueGift(3),
      ];
      const newList: GiftWithReservations[] = [
        { ...createUniqueGift(1), name: 'Regalo nuevo 1' },
        { ...createUniqueGift(2), name: 'Regalo nuevo 2' },
        { ...createUniqueGift(3), name: 'Regalo nuevo 3' },
      ];

      const firstLoad = createDeferred<GiftWithReservations[]>();
      const secondLoad = createDeferred<GiftWithReservations[]>();
      mockGiftsRepo.list
        .mockReturnValueOnce(firstLoad.promise)
        .mockReturnValueOnce(secondLoad.promise);

      const enterPromise = component.ionViewWillEnter();
      await Promise.resolve();
      await Promise.resolve();

      expect(mockRealtime.watch).toHaveBeenCalledTimes(1);
      const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      realtimeCallback();

      secondLoad.resolve(newList);
      await Promise.resolve();
      await Promise.resolve();

      firstLoad.resolve(oldList);
      await enterPromise;
      await fixture.whenStable();

      expect(component.gifts().map((g) => g.name)).toEqual([
        'Regalo nuevo 1',
        'Regalo nuevo 2',
        'Regalo nuevo 3',
      ]);
      expect(component.gifts()[1].name).toBe('Regalo nuevo 2');
      expect(component.gifts()[2].name).toBe('Regalo nuevo 3');
      expect(component.loading()).toBe(false);
      expect(component.error()).toBeNull();
    });

    it('C3: primera carga fallida muestra error a pantalla completa y recarga fallida conserva datos y muestra aviso', async () => {
      mockGiftsRepo.list.mockRejectedValueOnce(new Error('Sin conexión al servidor'));
      await component.ionViewWillEnter();
      fixture.detectChanges();

      expect(component.error()).toBe('Sin conexión al servidor');
      expect(fixture.nativeElement.textContent).toContain('Sin conexión al servidor');
      expect(mockToastCtrl.create).not.toHaveBeenCalled();

      const loadedGifts = [createUniqueGift(1), createUniqueGift(2), createUniqueGift(3)];
      mockGiftsRepo.list.mockResolvedValueOnce(loadedGifts);
      component.retryLoad();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.error()).toBeNull();
      expect(component.gifts()).toHaveLength(3);

      mockGiftsRepo.list.mockRejectedValueOnce(new Error('Error temporal'));
      const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      realtimeCallback();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.error()).toBeNull();
      expect(component.gifts()[1].id).toBe('gift-uniq-2');
      expect(component.gifts()[2].id).toBe('gift-uniq-3');
      expect(mockToastCtrl.create).toHaveBeenCalledWith({
        message: 'Error temporal',
        color: 'danger',
        duration: 3000,
        position: 'bottom',
      });
    });

    it('C3: fallo de EventContextService.load al recargar (deja event y role en null) conserva datos y avisa', async () => {
      const loadedGifts = [createUniqueGift(1), createUniqueGift(2), createUniqueGift(3)];
      mockGiftsRepo.list.mockResolvedValueOnce(loadedGifts);
      await component.ionViewWillEnter();
      expect(component.gifts()).toHaveLength(3);

      mockEventContext.load.mockImplementationOnce(async () => {
        mockEventContext.event.set(null);
        mockEventContext.role.set(null);
        mockEventContext.isOwner.set(false);
        mockEventContext.error.set('No pudimos cargar el evento.');
      });

      await component.ionViewWillEnter();
      fixture.detectChanges();

      expect(component.error()).toBeNull();
      expect(component.gifts()[1].id).toBe('gift-uniq-2');
      expect(component.gifts()[2].id).toBe('gift-uniq-3');
      expect(mockToastCtrl.create).toHaveBeenCalledWith({
        message: 'No pudimos cargar el evento.',
        color: 'danger',
        duration: 3000,
        position: 'bottom',
      });
    });

    it('C10: isRelevantDelete filtra gifts y gift_reservations cargados y devuelve true para otras tablas', async () => {
      mockGiftsRepo.list.mockResolvedValueOnce([mockRepeatable, mockFree, mockUnique]);
      await component.ionViewWillEnter();

      const watchOptions = mockRealtime.watch.mock.calls[0][4] as {
        isRelevantDelete?: (table: string, id: string) => boolean;
      };
      expect(watchOptions?.isRelevantDelete).toBeTypeOf('function');

      const isRelevant = watchOptions.isRelevantDelete!;
      expect(isRelevant('gifts', mockFree.id)).toBe(true);
      expect(isRelevant('gifts', mockUnique.id)).toBe(true);
      expect(isRelevant('gifts', 'gift-ajeno')).toBe(false);

      expect(isRelevant('gift_reservations', 'res-2')).toBe(true);
      expect(isRelevant('gift_reservations', 'res-3')).toBe(true);
      expect(isRelevant('gift_reservations', 'res-ajena')).toBe(false);

      expect(isRelevant('tasks', 'task-1')).toBe(true);
    });

    it('C4: isRelevantDelete devuelve true para gifts y gift_reservations mientras la primera carga está pendiente o falló', async () => {
      const pendingLoad = createDeferred<GiftWithReservations[]>();
      mockGiftsRepo.list.mockReturnValueOnce(pendingLoad.promise);

      const enterPromise = component.ionViewWillEnter();
      await Promise.resolve();
      await Promise.resolve();

      const watchOptions = mockRealtime.watch.mock.calls[0][4] as {
        isRelevantDelete?: (table: string, id: string) => boolean;
      };
      const isRelevant = watchOptions.isRelevantDelete!;

      expect(isRelevant('gifts', 'cualquiera')).toBe(true);
      expect(isRelevant('gift_reservations', 'cualquiera')).toBe(true);

      pendingLoad.reject(new Error('Sin red'));
      await enterPromise;

      expect(isRelevant('gifts', 'cualquiera')).toBe(true);
      expect(isRelevant('gift_reservations', 'cualquiera')).toBe(true);
    });

    it('C2: isRelevantDelete devuelve true para gifts y gift_reservations ajenos durante una recarga en curso y false al terminar', async () => {
      const reloadLoad = createDeferred<GiftWithReservations[]>();
      mockGiftsRepo.list
        .mockResolvedValueOnce([mockRepeatable, mockFree, mockUnique])
        .mockReturnValueOnce(reloadLoad.promise);

      await component.ionViewWillEnter();

      const watchOptions = mockRealtime.watch.mock.calls[0][4] as {
        isRelevantDelete?: (table: string, id: string) => boolean;
      };
      const isRelevant = watchOptions.isRelevantDelete!;
      expect(isRelevant('gifts', 'gift-ajeno')).toBe(false);
      expect(isRelevant('gift_reservations', 'res-ajena')).toBe(false);

      const realtimeCallback = mockRealtime.watch.mock.calls[0][2] as () => void;
      realtimeCallback();

      expect(isRelevant('gifts', 'gift-ajeno')).toBe(true);
      expect(isRelevant('gift_reservations', 'res-ajena')).toBe(true);

      reloadLoad.resolve([mockRepeatable, mockFree, mockUnique]);
      await Promise.resolve();
      await Promise.resolve();
      await fixture.whenStable();

      expect(isRelevant('gifts', 'gift-ajeno')).toBe(false);
      expect(isRelevant('gift_reservations', 'res-ajena')).toBe(false);
    });
  });
});
