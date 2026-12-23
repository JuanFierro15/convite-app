import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { ArrivalsRepository } from '../app/core/arrivals/arrivals.repository';
import { AuthService } from '../app/core/auth/auth.service';
import { BudgetRepository } from '../app/core/data/budget.repository';
import { EventsRepository } from '../app/core/data/events.repository';
import { GiftsRepository } from '../app/core/data/gifts.repository';
import { GuestApiService } from '../app/core/data/guest-api.service';
import { InvitationBatchesRepository } from '../app/core/data/invitation-batches.repository';
import { InvitationsRepository } from '../app/core/data/invitations.repository';
import { RsvpLogRepository } from '../app/core/data/rsvp-log.repository';
import { TasksRepository } from '../app/core/data/tasks.repository';
import { TeamProfilesRepository } from '../app/core/data/team-profiles.repository';
import { EventContextService } from '../app/core/events/event-context.service';
import { SupabasePhotoStorageTransport } from '../app/core/photos/photo-storage.transport';
import { PhotosRepository } from '../app/core/photos/photos.repository';
import { RealtimeService } from '../app/core/realtime/realtime.service';
import { DEMO_CREDENTIALS, DEMO_USER_ID, DemoState } from './index';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import {
  DemoSetup,
  NOW_TEXT,
  TODAY_IN_BOGOTA,
  provideDemo,
  setUpDemo,
  signInDemo,
} from './testing/demo-client';

const NEW_ID = '00000000-0000-4000-8099-000000000001';

type Reason = 'privado' | 'sin acceso a datos' | 'no existe en la web';

/** Todas las clases de src/app que usan supabase.client. */
const CLASSES: Record<string, Type<unknown>> = {
  ArrivalsRepository,
  AuthService,
  BudgetRepository,
  EventContextService,
  EventsRepository,
  GiftsRepository,
  GuestApiService,
  InvitationBatchesRepository,
  InvitationsRepository,
  PhotosRepository,
  RealtimeService,
  RsvpLogRepository,
  SupabasePhotoStorageTransport,
  TasksRepository,
  TeamProfilesRepository,
};

/** Métodos sin prueba aquí. */
const EXCEPTIONS: Record<string, Reason> = {
  'AuthService.lastKnownUser': 'sin acceso a datos',
  'AuthService.saveLastUser': 'privado',
  'EventContextService.applyEmpty': 'privado',
  'EventContextService.clear': 'sin acceso a datos',
  'EventContextService.failLoad': 'privado',
  'EventContextService.runLoad': 'privado',
  'EventContextService.setBatches': 'sin acceso a datos',
  'EventContextService.waitForReplacement': 'privado',
  'GuestApiService.normalizeGiftsResponse': 'privado',
  'InvitationsRepository.clearSentTimestamp': 'privado',
  'InvitationsRepository.guestLink': 'sin acceso a datos',
  'InvitationsRepository.markSentTimestamp': 'privado',
  'PhotosRepository.insert': 'no existe en la web',
  'PhotosRepository.untypedClient': 'privado',
  // Solo abre un canal de avisos: la demo usa onChange en su lugar.
  'RealtimeService.watch': 'sin acceso a datos',
  'SupabasePhotoStorageTransport.upload': 'no existe en la web',
};

/** Lo que se usa de node:fs. Los tipos de Node no están en el tsconfig de las pruebas. */
interface FileSystem {
  readFileSync(path: string, encoding: 'utf8'): string;
  readdirSync(path: string, options: { recursive: true; encoding: 'utf8' }): string[];
}

const { process } = globalThis as unknown as {
  process: { getBuiltinModule(name: 'node:fs'): FileSystem };
};

let setup: DemoSetup;

function saved(): DemoState {
  return setup.storage.state;
}

function find<Row extends { id: string }>(rows: Row[], id: string): Row | undefined {
  return rows.find((row) => row.id === id);
}

function inject<T>(type: Type<T>): T {
  return TestBed.inject(type);
}

const giftInput = {
  name: ' Regalo Nuevo ',
  description: 'Descripción de ejemplo',
  category: null,
  kind: 'repeatable' as const,
  max_reservations: 2,
};

const eventInput = {
  name: ' Bautizo de ejemplo ',
  event_type: 'baptism' as const,
  honoree_name: ' Festejado Ejemplo ',
  theme_id: 'honey-bee',
  starts_at: '2027-03-10T15:00:00-05:00',
  venue_name: 'Casa de ejemplo',
  venue_address: null,
  city: null,
  map_url: null,
  welcome_message: null,
  rsvp_deadline: '2027-03-01T23:59:59-05:00',
};

const CASES: Record<string, () => Promise<void>> = {
  'ArrivalsRepository.download': async () => {
    const snapshot = await inject(ArrivalsRepository).download(IDS.event, DEMO_USER_ID);
    expect(snapshot.event).toEqual({
      id: IDS.event,
      name: 'Baby shower de ejemplo',
      theme_id: 'honey-bee',
      starts_at: '2027-01-22T02:00:00+00:00',
    });
    expect(snapshot.invitations).toEqual([
      {
        id: IDS.invitation.group,
        code: 'AAAAAAAAA2',
        group_name: 'Familia Ejemplo',
        kind: 'group',
        guests: [
          {
            id: IDS.guest.pending,
            full_name: 'Invitado Uno',
            rsvp: 'pending',
            sort_order: 0,
            arrived_at: null,
            arrived_by: null,
          },
          {
            id: IDS.guest.arrived,
            full_name: 'Invitado Dos',
            rsvp: 'accepted',
            sort_order: 1,
            arrived_at: '2026-12-22T02:00:00+00:00',
            arrived_by: IDS.helper,
          },
        ],
      },
      {
        id: IDS.invitation.individual,
        code: 'BBBBBBBBB2',
        group_name: 'Persona Ejemplo',
        kind: 'individual',
        guests: [
          {
            id: IDS.guest.declined,
            full_name: 'Persona Ejemplo',
            rsvp: 'declined',
            sort_order: 0,
            arrived_at: null,
            arrived_by: null,
          },
        ],
      },
    ]);
  },

  'ArrivalsRepository.record': async () => {
    const results = await inject(ArrivalsRepository).record(IDS.event, [
      { guest_id: IDS.guest.pending, arrived_at: '2026-12-23T01:30:00.000Z' },
      { guest_id: IDS.guest.arrived, arrived_at: '2026-12-23T01:31:00.000Z' },
    ]);
    expect(results).toEqual([
      {
        guest_id: IDS.guest.pending,
        status: 'recorded',
        arrived_at: '2026-12-23T01:30:00+00:00',
        arrived_by: DEMO_USER_ID,
      },
      {
        guest_id: IDS.guest.arrived,
        status: 'already_arrived',
        arrived_at: '2026-12-22T02:00:00+00:00',
        arrived_by: IDS.helper,
      },
    ]);
    expect(find(saved().guests, IDS.guest.pending)?.arrived_at).toBe('2026-12-23T01:30:00+00:00');
  },

  'ArrivalsRepository.undo': async () => {
    await inject(ArrivalsRepository).undo(IDS.guest.arrived);
    expect(find(saved().guests, IDS.guest.arrived)).toMatchObject({
      arrived_at: null,
      arrived_by: null,
      rsvp: 'accepted',
    });
  },

  'AuthService.signIn': async () => {
    const auth = inject(AuthService);
    await auth.signOut();
    expect(auth.session()).toBeNull();
    await auth.signIn(` ${DEMO_CREDENTIALS.email} `, DEMO_CREDENTIALS.password);
    expect(auth.user()?.id).toBe(DEMO_USER_ID);
    expect(auth.displayName()).toBe('Organizador Ejemplo');
  },

  'AuthService.signOut': async () => {
    const auth = inject(AuthService);
    await auth.signIn(DEMO_CREDENTIALS.email, DEMO_CREDENTIALS.password);
    await auth.signOut();
    expect(auth.session()).toBeNull();
    expect((await setup.client.auth.getSession()).data.session).toBeNull();
  },

  'AuthService.tryRestoreSession': async () => {
    await Preferences.set({
      key: 'convite.lastUser',
      value: JSON.stringify({
        id: DEMO_USER_ID,
        email: DEMO_CREDENTIALS.email,
        displayName: 'Organizador Ejemplo',
      }),
    });
    // Recién creado, el servicio todavía no leyó la sesión guardada: hay que renovarla.
    const auth = inject(AuthService);
    expect(auth.session()).toBeNull();
    await expect(auth.tryRestoreSession()).resolves.toBe(true);
    expect(auth.user()?.id).toBe(DEMO_USER_ID);
  },

  'BudgetRepository.listCategories': async () => {
    const rows = await inject(BudgetRepository).listCategories(IDS.event);
    expect(rows.map((row) => row.name)).toEqual(['Decoración', 'Comida y bebidas', 'Otros']);
  },

  'BudgetRepository.createCategory': async () => {
    const repository = inject(BudgetRepository);
    const created = await repository.createCategory(NEW_ID, IDS.event, ' Música ', 3);
    expect(created).toEqual({
      id: NEW_ID,
      event_id: IDS.event,
      name: 'Música',
      sort_order: 3,
      created_at: NOW_TEXT,
    });
    // Repetir la llamada con el mismo id devuelve la que ya existe.
    await expect(repository.createCategory(NEW_ID, IDS.event, 'Música', 3)).resolves.toEqual(created);
    expect(saved().expense_categories.filter((row) => row.id === NEW_ID)).toEqual([created]);
  },

  'BudgetRepository.renameCategory': async () => {
    const row = await inject(BudgetRepository).renameCategory(IDS.category.food, 'Refrigerio');
    expect(row).toMatchObject({ id: IDS.category.food, name: 'Refrigerio', sort_order: 1 });
    expect(find(saved().expense_categories, IDS.category.food)).toEqual(row);
  },

  'BudgetRepository.removeCategory': async () => {
    await inject(BudgetRepository).removeCategory(IDS.category.empty);
    expect(saved().expense_categories.map((row) => row.id)).toEqual([
      IDS.category.food,
      IDS.category.decoration,
      IDS.category.otherEvent,
    ]);
  },

  'BudgetRepository.swapCategoryOrder': async () => {
    const repository = inject(BudgetRepository);
    const [first, second] = await repository.listCategories(IDS.event);
    await repository.swapCategoryOrder(first, second);
    const rows = await repository.listCategories(IDS.event);
    expect(rows.map((row) => row.name)).toEqual(['Comida y bebidas', 'Decoración', 'Otros']);
  },

  'BudgetRepository.addSuggestedCategories': async () => {
    const repository = inject(BudgetRepository);
    // Ya están Decoración, Comida y bebidas y Otros: faltan cuatro de las siete.
    await expect(repository.addSuggestedCategories(IDS.event)).resolves.toBe(4);
    const rows = await repository.listCategories(IDS.event);
    expect(rows.map((row) => [row.name, row.sort_order])).toEqual([
      ['Decoración', 0],
      ['Comida y bebidas', 1],
      ['Otros', 2],
      ['Lugar', 3],
      ['Torta y postres', 4],
      ['Recordatorios', 5],
      ['Entretenimiento', 6],
    ]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(7);
    await expect(repository.addSuggestedCategories(IDS.event)).resolves.toBe(0);
  },

  'BudgetRepository.listExpenses': async () => {
    const rows = await inject(BudgetRepository).listExpenses(IDS.event);
    expect(rows.map((row) => row.id)).toEqual([IDS.expense.unpaid, IDS.expense.paid]);
    expect(rows[0]).toMatchObject({ task: null, payments: [], note: 'Nota de ejemplo' });
    expect(rows[1].payments.map((payment) => payment.id)).toEqual([
      IDS.payment.first,
      IDS.payment.second,
    ]);
    expect(rows[1].task).toEqual({
      id: IDS.task.withExpense,
      title: 'Comprar los globos',
      done_at: null,
    });
    await expect(inject(BudgetRepository).listExpenses(IDS.otherEvent)).resolves.toEqual([]);
  },

  'BudgetRepository.getExpense': async () => {
    const repository = inject(BudgetRepository);
    const expense = await repository.getExpense(IDS.expense.paid);
    expect(expense?.payments.map((payment) => payment.amount_cop)).toEqual([150_000, 50_000]);
    expect(expense?.task?.title).toBe('Comprar los globos');
    await expect(repository.getExpense(NEW_ID)).resolves.toBeNull();
  },

  'BudgetRepository.createExpense': async () => {
    const repository = inject(BudgetRepository);
    const input = {
      category_id: IDS.category.empty,
      description: ' Tarjetas ',
      amount_cop: 40_000,
      note: ' ',
    };
    const created = await repository.createExpense(NEW_ID, IDS.event, input);
    expect(created).toEqual({
      id: NEW_ID,
      event_id: IDS.event,
      category_id: IDS.category.empty,
      task_id: null,
      description: 'Tarjetas',
      amount_cop: 40_000,
      note: null,
      created_at: NOW_TEXT,
      updated_at: NOW_TEXT,
    });
    await expect(repository.createExpense(NEW_ID, IDS.event, input)).resolves.toEqual(created);
    expect(saved().expenses).toHaveLength(3);
  },

  'BudgetRepository.updateExpense': async () => {
    const row = await inject(BudgetRepository).updateExpense(IDS.expense.unpaid, {
      category_id: IDS.category.empty,
      description: 'Pasabocas y bebidas',
      amount_cop: 350_000,
      note: null,
    });
    expect(row).toMatchObject({
      category_id: IDS.category.empty,
      description: 'Pasabocas y bebidas',
      amount_cop: 350_000,
      note: null,
    });
    expect(find(saved().expenses, IDS.expense.unpaid)).toEqual(row);
  },

  'BudgetRepository.removeExpense': async () => {
    await inject(BudgetRepository).removeExpense(IDS.expense.unpaid);
    expect(saved().expenses.map((row) => row.id)).toEqual([IDS.expense.paid]);
    expect(saved().expense_payments).toHaveLength(2);
  },

  'BudgetRepository.committedTotal': async () => {
    await expect(inject(BudgetRepository).committedTotal(IDS.event)).resolves.toBe(800_000);
    await expect(inject(BudgetRepository).committedTotal(IDS.otherEvent)).resolves.toBe(0);
  },

  'BudgetRepository.getBudget': async () => {
    await expect(inject(BudgetRepository).getBudget(IDS.event)).resolves.toBe(2_000_000);
    await expect(inject(BudgetRepository).getBudget(IDS.otherEvent)).resolves.toBeNull();
  },

  'BudgetRepository.setBudget': async () => {
    const repository = inject(BudgetRepository);
    await repository.setBudget(IDS.otherEvent, 100_000);
    await repository.setBudget(IDS.event, 3_000_000);
    expect(saved().event_budgets).toEqual([
      { event_id: IDS.event, budget_cop: 3_000_000 },
      { event_id: IDS.otherEvent, budget_cop: 100_000 },
    ]);
    await repository.setBudget(IDS.event, null);
    expect(saved().event_budgets).toEqual([{ event_id: IDS.otherEvent, budget_cop: 100_000 }]);
  },

  'BudgetRepository.addPayment': async () => {
    const repository = inject(BudgetRepository);
    const input = {
      expense_id: IDS.expense.unpaid,
      amount_cop: 10_000,
      paid_on: TODAY_IN_BOGOTA,
      paid_by_profile_id: IDS.profile.assignee,
    };
    const created = await repository.addPayment(NEW_ID, IDS.event, input);
    expect(created).toEqual({ ...input, id: NEW_ID, event_id: IDS.event, created_at: NOW_TEXT });
    await expect(repository.addPayment(NEW_ID, IDS.event, input)).resolves.toEqual(created);
    expect(saved().expense_payments).toHaveLength(3);
  },

  'BudgetRepository.removePayment': async () => {
    await inject(BudgetRepository).removePayment(IDS.payment.first);
    expect(saved().expense_payments.map((row) => row.id)).toEqual([IDS.payment.second]);
  },

  'BudgetRepository.linksForTasks': async () => {
    await expect(inject(BudgetRepository).linksForTasks(IDS.event)).resolves.toEqual([
      {
        task_id: IDS.task.withExpense,
        expense_id: IDS.expense.paid,
        description: 'Globos de ejemplo',
        amount_cop: 500_000,
        paid_cop: 200_000,
      },
    ]);
  },

  'BudgetRepository.freeExpenses': async () => {
    await expect(inject(BudgetRepository).freeExpenses(IDS.event)).resolves.toEqual([
      { id: IDS.expense.unpaid, description: 'Pasabocas de ejemplo', amount_cop: 300_000 },
    ]);
  },

  'EventContextService.load': async () => {
    const context = inject(EventContextService);
    await context.load(IDS.event);
    expect(context.error()).toBeNull();
    expect(context.event()?.name).toBe('Baby shower de ejemplo');
    expect(context.isOwner()).toBe(true);
    expect(context.batches().map((batch) => batch.name)).toEqual(['Segunda tanda', 'Tercera tanda']);
    await context.load(NEW_ID);
    expect(context.event()).toBeNull();
    expect(context.error()).toBeNull();
  },

  'EventsRepository.listMine': async () => {
    const rows = await inject(EventsRepository).listMine();
    expect(rows.map(({ event, role, counts }) => [event.id, role, counts])).toEqual([
      [IDS.event, 'owner', { accepted: 1, pending: 1, declined: 1, total: 3 }],
      [IDS.otherEvent, 'owner', { accepted: 0, pending: 1, declined: 0, total: 1 }],
    ]);
  },

  'EventsRepository.get': async () => {
    const repository = inject(EventsRepository);
    await expect(repository.get(IDS.otherEvent)).resolves.toMatchObject({
      id: IDS.otherEvent,
      name: 'Cumpleaños de ejemplo',
      city: 'Neiva',
    });
    await expect(repository.get(NEW_ID)).resolves.toBeNull();
  },

  'EventsRepository.create': async () => {
    const { id, ...row } = await inject(EventsRepository).create(eventInput);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row).toEqual({
      name: 'Bautizo de ejemplo',
      event_type: 'baptism',
      honoree_name: 'Festejado Ejemplo',
      theme_id: 'honey-bee',
      starts_at: '2027-03-10T20:00:00+00:00',
      venue_name: 'Casa de ejemplo',
      venue_address: null,
      city: null,
      map_url: null,
      welcome_message: null,
      rsvp_deadline: '2027-03-02T04:59:59+00:00',
      team_id: IDS.team,
      created_by: DEMO_USER_ID,
      created_at: NOW_TEXT,
      updated_at: NOW_TEXT,
    });
    expect(saved().events).toHaveLength(3);
  },

  'EventsRepository.update': async () => {
    const row = await inject(EventsRepository).update(IDS.event, { ...eventInput, city: 'Pitalito' });
    expect(row).toMatchObject({ name: 'Bautizo de ejemplo', city: 'Pitalito', venue_address: null });
    expect(find(saved().events, IDS.event)).toEqual(row);
    expect(find(saved().events, IDS.otherEvent)?.name).toBe('Cumpleaños de ejemplo');
  },

  'EventsRepository.countsFor': async () => {
    await expect(inject(EventsRepository).countsFor(IDS.event)).resolves.toEqual({
      accepted: 1,
      pending: 1,
      declined: 1,
      total: 3,
    });
  },

  'EventsRepository.attendanceFor': async () => {
    const attendance = await inject(EventsRepository).attendanceFor(IDS.event);
    expect(attendance.rsvp.total).toBe(3);
    expect(attendance.arrivals).toMatchObject({ arrivedTotal: 1, arrivedConfirmed: 1 });
  },

  'GiftsRepository.list': async () => {
    const rows = await inject(GiftsRepository).list(IDS.event);
    expect(rows.map((row) => row.name)).toEqual([
      'Regalo Repetible',
      'Regalo Abierto',
      'Regalo Único',
      'Regalo Sugerido',
    ]);
    expect(rows[0]).toMatchObject({ max_reservations: 3, event_id: IDS.event });
    expect(rows[0].reservations).toEqual([
      { id: IDS.reservation.repeatableGroup, created_at: '2026-12-20T02:00:00+00:00' },
      { id: IDS.reservation.repeatableIndividual, created_at: '2026-12-21T02:00:00+00:00' },
    ]);
    expect(rows[1].reservations).toEqual([]);
  },

  'GiftsRepository.create': async () => {
    const repository = inject(GiftsRepository);
    const created = await repository.create(NEW_ID, IDS.event, giftInput);
    expect(created).toEqual({
      ...giftInput,
      name: 'Regalo Nuevo',
      id: NEW_ID,
      event_id: IDS.event,
      sort_order: 0,
      created_at: NOW_TEXT,
    });
    await expect(repository.create(NEW_ID, IDS.event, giftInput)).resolves.toEqual(created);
    expect(saved().gifts).toHaveLength(5);
  },

  'GiftsRepository.update': async () => {
    const row = await inject(GiftsRepository).update(IDS.gift.suggestion, giftInput);
    expect(row).toMatchObject({ name: 'Regalo Nuevo', kind: 'repeatable', max_reservations: 2 });
    expect(find(saved().gifts, IDS.gift.suggestion)).toEqual(row);
  },

  'GiftsRepository.remove': async () => {
    await inject(GiftsRepository).remove(IDS.gift.suggestion);
    expect(find(saved().gifts, IDS.gift.suggestion)).toBeUndefined();
    expect(saved().gifts).toHaveLength(3);
  },

  'GiftsRepository.releaseReservation': async () => {
    await inject(GiftsRepository).releaseReservation(IDS.reservation.repeatableGroup);
    expect(saved().gift_reservations.map((row) => row.id)).toEqual([
      IDS.reservation.unique,
      IDS.reservation.repeatableIndividual,
    ]);
  },

  'GiftsRepository.addSuggested': async () => {
    const repository = inject(GiftsRepository);
    // El evento ya tiene un regalo libre: quedan los otros tres.
    await expect(repository.addSuggested(IDS.event)).resolves.toBe(3);
    const added = saved().gifts.slice(4);
    expect(added.map((row) => [row.name, row.kind, row.sort_order, row.max_reservations])).toEqual([
      ['Lluvia de sobres', 'envelope', 0, null],
      ['Pañales', 'suggestion', 1, null],
      ['Pañitos húmedos', 'suggestion', 2, null],
    ]);
    await expect(repository.addSuggested(IDS.event)).resolves.toBe(0);
  },

  'GuestApiService.getInvitation': async () => {
    const service = inject(GuestApiService);
    await expect(service.getInvitation('AAAAAAAAA2')).resolves.toEqual({
      invitation: {
        id: IDS.invitation.group,
        group_name: 'Familia Ejemplo',
        code: 'AAAAAAAAA2',
        kind: 'group',
      },
      event: {
        name: 'Baby shower de ejemplo',
        theme_id: 'honey-bee',
        event_type: 'baby_shower',
        honoree_name: null,
        starts_at: '2027-01-22T02:00:00+00:00',
        venue_name: 'Salón de ejemplo',
        venue_address: 'Calle 1 # 2-3',
        city: 'Neiva',
        map_url: null,
        welcome_message: null,
        rsvp_deadline: '2027-01-12T02:00:00+00:00',
      },
      guests: [
        { id: IDS.guest.pending, full_name: 'Invitado Uno', rsvp: 'pending' },
        { id: IDS.guest.arrived, full_name: 'Invitado Dos', rsvp: 'accepted' },
      ],
      can_respond: true,
      gifts_open: true,
    });
    await expect(service.getInvitation('ZZZZZZZZZ2')).resolves.toBeNull();
  },

  'GuestApiService.setRsvp': async () => {
    const answer = await inject(GuestApiService).setRsvp('AAAAAAAAA2', IDS.guest.pending, 'accepted');
    expect(answer.guests.map((guest) => guest.rsvp)).toEqual(['accepted', 'accepted']);
    expect(find(saved().guests, IDS.guest.pending)?.rsvp).toBe('accepted');
  },

  'GuestApiService.getGifts': async () => {
    const gifts = await inject(GuestApiService).getGifts('BBBBBBBBB2');
    const base = { description: null, category: null };
    expect(gifts).toEqual([
      {
        ...base,
        id: IDS.gift.repeatable,
        name: 'Regalo Repetible',
        kind: 'repeatable',
        max_reservations: 3,
        reserved_by_me: true,
        taken: false,
        remaining: 1,
        full: false,
      },
      {
        ...base,
        id: IDS.gift.free,
        name: 'Regalo Abierto',
        kind: 'free',
        max_reservations: null,
        reserved_by_me: false,
        taken: false,
        remaining: null,
        full: false,
      },
      {
        ...base,
        id: IDS.gift.unique,
        name: 'Regalo Único',
        kind: 'unique',
        max_reservations: null,
        reserved_by_me: false,
        taken: true,
        remaining: null,
        full: false,
      },
      {
        ...base,
        id: IDS.gift.suggestion,
        name: 'Regalo Sugerido',
        kind: 'suggestion',
        max_reservations: null,
        reserved_by_me: false,
        taken: false,
        remaining: null,
        full: false,
      },
    ]);
  },

  'GuestApiService.reserveGift': async () => {
    const gifts = await inject(GuestApiService).reserveGift('BBBBBBBBB2', IDS.gift.free);
    expect(gifts.filter((gift) => gift.reserved_by_me).map((gift) => gift.id)).toEqual([
      IDS.gift.repeatable,
      IDS.gift.free,
    ]);
    expect(saved().gift_reservations).toHaveLength(4);
  },

  'GuestApiService.releaseGift': async () => {
    const gifts = await inject(GuestApiService).releaseGift('BBBBBBBBB2', IDS.gift.repeatable);
    expect(gifts.some((gift) => gift.reserved_by_me)).toBe(false);
    expect(saved().gift_reservations.map((row) => row.id)).toEqual([
      IDS.reservation.unique,
      IDS.reservation.repeatableGroup,
    ]);
  },

  'InvitationBatchesRepository.list': async () => {
    const rows = await inject(InvitationBatchesRepository).list(IDS.event);
    expect(rows.map((row) => row.id)).toEqual([IDS.batch.used, IDS.batch.empty]);
  },

  'InvitationBatchesRepository.create': async () => {
    const repository = inject(InvitationBatchesRepository);
    const input = { name: ' Cuarta tanda ', rsvp_deadline: '2027-01-10T23:59:59-05:00' };
    const created = await repository.create(IDS.event, NEW_ID, input);
    expect(created).toEqual({
      id: NEW_ID,
      event_id: IDS.event,
      name: 'Cuarta tanda',
      rsvp_deadline: '2027-01-11T04:59:59+00:00',
      created_at: NOW_TEXT,
    });
    await expect(repository.create(IDS.event, NEW_ID, input)).resolves.toEqual(created);
    expect(saved().invitation_batches).toHaveLength(3);
  },

  'InvitationBatchesRepository.update': async () => {
    const row = await inject(InvitationBatchesRepository).update(IDS.batch.empty, {
      name: 'Tanda final',
      rsvp_deadline: '2027-01-12T23:59:59-05:00',
    });
    expect(row).toMatchObject({ name: 'Tanda final', rsvp_deadline: '2027-01-13T04:59:59+00:00' });
    expect(find(saved().invitation_batches, IDS.batch.empty)).toEqual(row);
  },

  'InvitationBatchesRepository.remove': async () => {
    await inject(InvitationBatchesRepository).remove(IDS.batch.empty);
    expect(saved().invitation_batches.map((row) => row.id)).toEqual([IDS.batch.used]);
  },

  'InvitationsRepository.list': async () => {
    const rows = await inject(InvitationsRepository).list(IDS.event);
    expect(rows.map((row) => row.group_name)).toEqual(['Familia Ejemplo', 'Persona Ejemplo']);
    expect(rows[0].guests.map((guest) => guest.full_name)).toEqual(['Invitado Uno', 'Invitado Dos']);
    expect(rows[1]).toMatchObject({ kind: 'individual', batch_id: IDS.batch.used });
  },

  'InvitationsRepository.get': async () => {
    const repository = inject(InvitationsRepository);
    const row = await repository.get(IDS.invitation.individual);
    expect(row).toMatchObject({ code: 'BBBBBBBBB2', phone: '+573000000002' });
    expect(row?.guests.map((guest) => guest.id)).toEqual([IDS.guest.declined]);
    await expect(repository.get(NEW_ID)).resolves.toBeNull();
  },

  'InvitationsRepository.save': async () => {
    const guestId = '00000000-0000-4000-8099-000000000002';
    const row = await inject(InvitationsRepository).save(IDS.event, NEW_ID, {
      kind: 'group',
      group_name: ' Familia Nueva ',
      phone: '300 000 0003',
      guests: [{ id: guestId, full_name: ' Persona Nueva ' }],
      batch_id: IDS.batch.empty,
    });
    const { code, ...others } = row;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
    expect(others).toEqual({
      id: NEW_ID,
      event_id: IDS.event,
      batch_id: IDS.batch.empty,
      group_name: 'Familia Nueva',
      kind: 'group',
      phone: '+573000000003',
      whatsapp_sent_at: null,
      reminder_sent_at: null,
      created_at: NOW_TEXT,
      updated_at: NOW_TEXT,
      guests: [
        {
          id: guestId,
          invitation_id: NEW_ID,
          event_id: IDS.event,
          full_name: 'Persona Nueva',
          rsvp: 'pending',
          rsvp_updated_at: null,
          sort_order: 0,
          arrived_at: null,
          arrived_by: null,
          created_at: NOW_TEXT,
        },
      ],
    });
    const { guests, ...invitation } = row;
    expect(find(saved().invitations, NEW_ID)).toEqual(invitation);
    expect(find(saved().guests, guestId)).toEqual(guests[0]);
  },

  'InvitationsRepository.findPhoneInEvent': async () => {
    const repository = inject(InvitationsRepository);
    // El mismo teléfono también está en el otro evento.
    await expect(repository.findPhoneInEvent(IDS.event, '+573000000001')).resolves.toEqual([
      'Familia Ejemplo',
    ]);
    await expect(repository.findPhoneInEvent(IDS.event, '+573000000099')).resolves.toEqual([]);
  },

  'InvitationsRepository.remove': async () => {
    await inject(InvitationsRepository).remove(IDS.invitation.otherEvent);
    expect(find(saved().invitations, IDS.invitation.otherEvent)).toBeUndefined();
    expect(saved().invitations).toHaveLength(2);
  },

  'InvitationsRepository.setGuestRsvp': async () => {
    await inject(InvitationsRepository).setGuestRsvp(IDS.guest.pending, 'declined');
    expect(find(saved().guests, IDS.guest.pending)?.rsvp).toBe('declined');
    expect(find(saved().guests, IDS.guest.arrived)?.rsvp).toBe('accepted');
  },

  'InvitationsRepository.markWhatsAppSent': async () => {
    const repository = inject(InvitationsRepository);
    setup.storage.editState((state) => {
      state.invitations[0].whatsapp_sent_at = '2026-12-01T00:00:00+00:00';
    });
    // La marca guarda la primera vez: la segunda llamada no la cambia.
    await repository.markWhatsAppSent(IDS.invitation.individual);
    await repository.markWhatsAppSent(IDS.invitation.group);
    const [individual, group] = saved().invitations;
    expect(individual.whatsapp_sent_at).toBe('2026-12-01T00:00:00+00:00');
    expect(group.whatsapp_sent_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*\+00:00$/);
    expect(group.reminder_sent_at).toBeNull();
  },

  'InvitationsRepository.clearWhatsAppSent': async () => {
    setup.storage.editState((state) => {
      state.invitations[1].whatsapp_sent_at = '2026-12-01T00:00:00+00:00';
      state.invitations[1].reminder_sent_at = '2026-12-02T00:00:00+00:00';
    });
    await inject(InvitationsRepository).clearWhatsAppSent(IDS.invitation.group);
    expect(find(saved().invitations, IDS.invitation.group)).toMatchObject({
      whatsapp_sent_at: null,
      reminder_sent_at: '2026-12-02T00:00:00+00:00',
    });
  },

  'InvitationsRepository.markReminderSent': async () => {
    await inject(InvitationsRepository).markReminderSent(IDS.invitation.group);
    const row = find(saved().invitations, IDS.invitation.group);
    expect(row?.reminder_sent_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*\+00:00$/);
    expect(row?.whatsapp_sent_at).toBeNull();
  },

  'InvitationsRepository.clearReminderSent': async () => {
    setup.storage.editState((state) => {
      state.invitations[1].whatsapp_sent_at = '2026-12-01T00:00:00+00:00';
      state.invitations[1].reminder_sent_at = '2026-12-02T00:00:00+00:00';
    });
    await inject(InvitationsRepository).clearReminderSent(IDS.invitation.group);
    expect(find(saved().invitations, IDS.invitation.group)).toMatchObject({
      whatsapp_sent_at: '2026-12-01T00:00:00+00:00',
      reminder_sent_at: null,
    });
  },

  'PhotosRepository.list': async () => {
    const rows = await inject(PhotosRepository).list(IDS.event);
    expect(rows.map((row) => row.id)).toEqual([IDS.photo.newer, IDS.photo.older]);
    expect(rows[1]).toEqual({
      id: IDS.photo.older,
      eventId: IDS.event,
      uploadedBy: DEMO_USER_ID,
      uploaderName: 'Organizador Ejemplo',
      uploaderRole: 'owner',
      createdAt: '2026-12-20T02:00:00+00:00',
      width: 1200,
      height: 800,
      sizeBytes: 90_000,
      photoPath: `${IDS.event}/${IDS.photo.older}.jpg`,
      thumbPath: `${IDS.event}/${IDS.photo.older}_thumb.jpg`,
    });
  },

  'PhotosRepository.delete': async () => {
    const repository = inject(PhotosRepository);
    const [newer] = await repository.list(IDS.event);
    await repository.delete(newer);
    expect(saved().event_photos.map((row) => row.id)).toEqual([IDS.photo.older]);
    expect(Object.keys(saved().photoAssets)).toEqual([
      `${IDS.event}/${IDS.photo.older}.jpg`,
      `${IDS.event}/${IDS.photo.older}_thumb.jpg`,
    ]);
    await expect(repository.delete(newer)).rejects.toThrow(
      'No tienes permiso para borrar esta foto.',
    );
  },

  'RsvpLogRepository.list': async () => {
    const page = await inject(RsvpLogRepository).list(IDS.event, { limit: 10, offset: 0 });
    expect(page).toEqual({
      total: 2,
      items: [
        {
          id: IDS.log.declined,
          invitation_id: IDS.invitation.individual,
          guest_id: IDS.guest.declined,
          guest_name: 'Persona Ejemplo',
          group_name: 'Persona Ejemplo',
          invitation_kind: 'individual',
          previous_rsvp: 'pending',
          rsvp: 'declined',
          source: 'guest',
          actor_name: null,
          created_at: '2026-12-19T02:00:00+00:00',
        },
        {
          id: IDS.log.arrived,
          invitation_id: IDS.invitation.group,
          guest_id: IDS.guest.arrived,
          guest_name: 'Invitado Dos',
          group_name: 'Familia Ejemplo',
          invitation_kind: 'group',
          previous_rsvp: 'pending',
          rsvp: 'accepted',
          source: 'guest',
          actor_name: null,
          created_at: '2026-12-18T02:00:00+00:00',
        },
      ],
    });
  },

  'SupabasePhotoStorageTransport.download': async () => {
    const path = `${IDS.event}/${IDS.photo.newer}_thumb.jpg`;
    const file = await inject(SupabasePhotoStorageTransport).download(path);
    expect(file.type).toBe('image/webp');
    await expect(file.text()).resolves.toBe('imagen /assets/themes/baby-shower/hero-cover.webp');
  },

  'SupabasePhotoStorageTransport.remove': async () => {
    const path = `${IDS.event}/${IDS.photo.newer}.jpg`;
    const transport = inject(SupabasePhotoStorageTransport);
    await transport.remove([path, 'no-existe.jpg']);
    expect(Object.keys(saved().photoAssets)).toHaveLength(3);
    await expect(transport.download(path)).rejects.toThrow('No pudimos descargar la foto.');
  },

  'TasksRepository.list': async () => {
    const rows = await inject(TasksRepository).list(IDS.event);
    expect(rows.map((row) => row.title)).toEqual(['Comprar los globos', 'Reservar el salón']);
    await expect(inject(TasksRepository).list(IDS.otherEvent)).resolves.toEqual([]);
  },

  'TasksRepository.save': async () => {
    const row = await inject(TasksRepository).save(
      NEW_ID,
      IDS.event,
      {
        title: ' Comprar flores ',
        note: ' Blancas ',
        assignee_profile_id: IDS.profile.payer,
        due_date: '2027-01-05',
      },
      { action: 'keep' },
    );
    expect(row).toEqual({
      id: NEW_ID,
      event_id: IDS.event,
      title: 'Comprar flores',
      note: 'Blancas',
      assignee_profile_id: IDS.profile.payer,
      due_date: '2027-01-05',
      done_at: null,
      done_by: null,
      created_at: NOW_TEXT,
      updated_at: NOW_TEXT,
    });
    expect(find(saved().tasks, NEW_ID)).toEqual(row);
  },

  'TasksRepository.setDone': async () => {
    await expect(inject(TasksRepository).setDone(IDS.task.withExpense, true)).resolves.toEqual({
      id: IDS.task.withExpense,
      done_at: NOW_TEXT,
      done_by: DEMO_USER_ID,
    });
    expect(find(saved().tasks, IDS.task.withExpense)?.done_at).toBe(NOW_TEXT);
  },

  'TasksRepository.remove': async () => {
    await expect(inject(TasksRepository).remove(IDS.task.done, true)).resolves.toEqual({
      deleted_expense: false,
    });
    expect(saved().tasks.map((row) => row.id)).toEqual([IDS.task.withExpense]);
  },

  'TeamProfilesRepository.canManage': async () => {
    const repository = inject(TeamProfilesRepository);
    await expect(repository.canManage(IDS.otherEvent)).resolves.toBe(true);
    await expect(repository.canManage(NEW_ID)).resolves.toBe(false);
  },

  'TeamProfilesRepository.list': async () => {
    const rows = await inject(TeamProfilesRepository).list(IDS.team);
    expect(rows.map((row) => row.name)).toEqual([
      'Perfil Uno',
      'Perfil Dos',
      'Perfil Libre',
      'Perfil Archivado',
    ]);
  },

  'TeamProfilesRepository.create': async () => {
    const repository = inject(TeamProfilesRepository);
    const created = await repository.create(NEW_ID, IDS.team, ' Perfil Nuevo ', 4);
    expect(created).toEqual({
      id: NEW_ID,
      team_id: IDS.team,
      name: 'Perfil Nuevo',
      sort_order: 4,
      archived_at: null,
      created_at: NOW_TEXT,
    });
    await expect(repository.create(NEW_ID, IDS.team, 'Perfil Nuevo', 4)).resolves.toEqual(created);
    expect(saved().team_profiles).toHaveLength(6);
  },

  'TeamProfilesRepository.rename': async () => {
    const row = await inject(TeamProfilesRepository).rename(IDS.profile.free, 'Perfil Cambiado');
    expect(row.name).toBe('Perfil Cambiado');
    expect(find(saved().team_profiles, IDS.profile.free)).toEqual(row);
  },

  'TeamProfilesRepository.setArchived': async () => {
    const repository = inject(TeamProfilesRepository);
    const archived = await repository.setArchived(IDS.profile.free, true);
    expect(archived.archived_at).toMatch(/\+00:00$/);
    const active = await repository.setArchived(IDS.profile.archived, false);
    expect(active.archived_at).toBeNull();
  },

  'TeamProfilesRepository.remove': async () => {
    await inject(TeamProfilesRepository).remove(IDS.profile.free);
    expect(find(saved().team_profiles, IDS.profile.free)).toBeUndefined();
    expect(saved().team_profiles).toHaveLength(4);
  },

  'TeamProfilesRepository.swapOrder': async () => {
    const repository = inject(TeamProfilesRepository);
    const rows = await repository.list(IDS.team);
    await repository.swapOrder(rows[1], rows[2]);
    const names = (await repository.list(IDS.team)).map((row) => row.name);
    expect(names).toEqual(['Perfil Uno', 'Perfil Libre', 'Perfil Dos', 'Perfil Archivado']);
  },
};

class ForbiddenNetwork {
  constructor() {
    throw new Error('La demo intentó salir a la red');
  }
}

describe('Repositorios de la app contra el servidor simulado', () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.stubGlobal('fetch', () => {
      throw new Error('La demo intentó salir a la red');
    });
    vi.stubGlobal('XMLHttpRequest', ForbiddenNetwork);
    vi.stubGlobal('WebSocket', ForbiddenNetwork);
    vi.stubGlobal('EventSource', ForbiddenNetwork);
    setup = setUpDemo();
    provideDemo(setup);
    await signInDemo(setup.client);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  for (const [name, run] of Object.entries(CASES)) {
    it(name, async () => {
      const [className, method] = name.split('.');
      const spy = vi.spyOn(CLASSES[className].prototype as Record<string, () => unknown>, method);
      await run();
      expect(spy).toHaveBeenCalled();
      expect(setup.unhandled).toEqual([]);
    });
  }
});

describe('Cobertura de los métodos de la app', () => {
  it('cada método está probado o tiene un motivo para no estarlo', () => {
    const methods = Object.entries(CLASSES).flatMap(([className, type]) =>
      Object.getOwnPropertyNames(type.prototype)
        .filter((method) => method !== 'constructor')
        .map((method) => `${className}.${method}`),
    );
    expect([...Object.keys(CASES), ...Object.keys(EXCEPTIONS)].sort()).toEqual(methods.sort());
  });

  /** Clases de un archivo que usan el cliente. Fuera de una clase, da el nombre del archivo. */
  function clientUsers(file: string, source: string): string[] {
    const [outside, ...pieces] = source.split(/\bclass (\w+)[^{;]*\{/);
    const users = pieces.filter((_, index) => index % 2 === 0 && usesClient(pieces[index + 1]));
    return usesClient(outside) ? [file, ...users] : users;
  }

  function usesClient(source: string): boolean {
    return /supabase\s*\.client\b/.test(source);
  }

  it('reconoce una clase que usa el cliente sin importar cómo se escriba', () => {
    const use = '{ load() { return this.supabase.client; } }';
    const sources: [source: string, users: string[]][] = [
      [`@Injectable({ providedIn: 'root' })\nexport class Uno ${use}`, ['Uno']],
      [`@Injectable({\n  providedIn: 'root',\n})\nexport class Uno ${use}`, ['Uno']],
      [`@Component({\n  template: '',\n})\nexport class Uno extends Base ${use}`, ['Uno']],
      [`export abstract class Uno ${use}\nclass Dos {}\nclass Tres ${use}`, ['Uno', 'Tres']],
      ['export const load = () => inject(SupabaseService).supabase.client;', ['x.ts']],
      ['export class Uno {}', []],
    ];
    for (const [source, users] of sources) {
      expect(clientUsers('x.ts', source)).toEqual(users);
    }
  });

  it('están todas las clases de la app que usan el cliente de Supabase', () => {
    const { readFileSync, readdirSync } = process.getBuiltinModule('node:fs');
    const users = readdirSync('src/app', { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .flatMap((file) => clientUsers(file, readFileSync(`src/app/${file}`, 'utf8')));
    expect(users.sort()).toEqual(Object.keys(CLASSES).sort());
  });
});
