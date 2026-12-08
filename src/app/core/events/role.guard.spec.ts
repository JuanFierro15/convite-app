import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { EventRow } from '../models/events';
import { EventContextService } from './event-context.service';
import { roleGuard } from './role.guard';

function makeEvent(id: string): EventRow {
  return {
    id,
    name: `Evento ${id}`,
    event_type: 'other',
    honoree_name: null,
    theme_id: 'baby-shower',
    starts_at: '2026-11-29T15:00:00-05:00',
    rsvp_deadline: '2026-11-15T23:59:59-05:00',
    venue_name: 'Salón Ejemplo',
    venue_address: 'Calle 1 # 2-3',
    city: 'Neiva',
    map_url: null,
    welcome_message: null,
    team_id: 'team-1',
    created_by: 'user-1',
    created_at: '2026-10-01T10:00:00Z',
    updated_at: '2026-10-01T10:00:00Z',
  };
}

function makeRoute(id: string | null): ActivatedRouteSnapshot {
  return {
    paramMap: convertToParamMap(id === null ? {} : { id }),
  } as unknown as ActivatedRouteSnapshot;
}

describe('roleGuard', () => {
  let sessionSignal: ReturnType<typeof signal<{ user: { id: string } } | null>>;
  let readySignal: ReturnType<typeof signal<boolean>>;
  let eventSignal: ReturnType<typeof signal<EventRow | null>>;
  let roleSignal: ReturnType<typeof signal<'owner' | 'helper' | null>>;
  let loadMock: ReturnType<typeof vi.fn>;
  let router: Router;

  beforeEach(() => {
    sessionSignal = signal<{ user: { id: string } } | null>({
      user: { id: 'user-1' },
    });
    readySignal = signal(true);
    eventSignal = signal<EventRow | null>(null);
    roleSignal = signal<'owner' | 'helper' | null>(null);
    loadMock = vi.fn().mockResolvedValue(undefined);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            session: sessionSignal.asReadonly(),
            ready: readySignal.asReadonly(),
          },
        },
        {
          provide: EventContextService,
          useValue: {
            event: eventSignal.asReadonly(),
            role: roleSignal.asReadonly(),
            load: loadMock,
          },
        },
      ],
    });

    router = TestBed.inject(Router);
  });

  async function runGuard(id: string | null): Promise<boolean | UrlTree> {
    return (await TestBed.runInInjectionContext(() =>
      roleGuard(makeRoute(id), {} as RouterStateSnapshot),
    )) as boolean | UrlTree;
  }

  it('con el evento A cargado como propietario deja pasar', async () => {
    eventSignal.set(makeEvent('evt-a'));
    roleSignal.set('owner');

    const result = await runGuard('evt-a');

    expect(result).toBe(true);
    expect(loadMock).toHaveBeenCalledWith('evt-a');
  });

  it('como ayudante redirige al panel del evento', async () => {
    eventSignal.set(makeEvent('evt-a'));
    roleSignal.set('helper');

    const result = await runGuard('evt-a');

    expect(result instanceof UrlTree).toBe(true);
    expect((result as UrlTree).toString()).toBe('/eventos/evt-a/panel');
  });

  it('sin evento en el contexto redirige a la lista de eventos', async () => {
    roleSignal.set('owner');

    const result = await runGuard('evt-a');

    expect(result instanceof UrlTree).toBe(true);
    expect((result as UrlTree).toString()).toBe('/eventos');
  });

  it('sin rol en el contexto redirige a la lista de eventos aunque el evento sea A', async () => {
    eventSignal.set(makeEvent('evt-a'));

    const result = await runGuard('evt-a');

    expect(result instanceof UrlTree).toBe(true);
    expect((result as UrlTree).toString()).toBe('/eventos');
  });

  it('si al terminar load("A") el contexto tiene el evento B, redirige a la lista de eventos', async () => {
    loadMock.mockImplementation(async () => {
      eventSignal.set(makeEvent('evt-b'));
      roleSignal.set('owner');
    });

    const result = await runGuard('evt-a');

    expect(loadMock).toHaveBeenCalledWith('evt-a');
    expect(result).not.toBe(true);
    expect(result instanceof UrlTree).toBe(true);
    expect((result as UrlTree).toString()).toBe('/eventos');
  });

  it('sin sesión redirige a /login y no carga el evento', async () => {
    sessionSignal.set(null);

    const result = await runGuard('evt-a');

    expect(result instanceof UrlTree).toBe(true);
    expect((result as UrlTree).toString()).toBe('/login');
    expect(loadMock).not.toHaveBeenCalled();
  });

  it('sin id en la ruta redirige a la lista de eventos sin cargar', async () => {
    const result = await runGuard(null);

    expect(result instanceof UrlTree).toBe(true);
    expect((result as UrlTree).toString()).toBe('/eventos');
    expect(loadMock).not.toHaveBeenCalled();
  });

  it('si el id del contexto cambia a B antes de resolver del todo, no autoriza la ruta de A', async () => {
    eventSignal.set(makeEvent('evt-a'));
    roleSignal.set('owner');
    loadMock.mockImplementation(async () => {
      eventSignal.set(makeEvent('evt-b'));
    });

    const result = await runGuard('evt-a');

    expect(result).not.toBe(true);
    expect(result instanceof UrlTree).toBe(true);
    expect((result as UrlTree).toString()).toBe('/eventos');
    expect(router.url).toBe('/');
  });
});
