import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { EventInput } from '../models/events';
import { SupabaseService } from '../supabase/supabase.service';
import { EventsRepository } from './events.repository';

describe('EventsRepository: escritura de eventos sin presupuesto', () => {
  let repository: EventsRepository;
  let from: ReturnType<typeof vi.fn>;

  const input: EventInput = {
    name: '  Evento Ejemplo  ',
    event_type: 'other',
    honoree_name: null,
    theme_id: 'baby-shower',
    starts_at: '2026-11-29T20:00:00.000Z',
    venue_name: null,
    venue_address: null,
    city: null,
    map_url: null,
    welcome_message: null,
    rsvp_deadline: '2026-11-21T04:59:59.000Z',
  };

  beforeEach(() => {
    from = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: SupabaseService, useValue: { client: { from } } },
        { provide: AuthService, useValue: {} },
      ],
    });
    repository = TestBed.inject(EventsRepository);
  });

  it('create envía a insert solo las columnas de events', async () => {
    const single = vi.fn().mockResolvedValue({ data: { id: 'event-1' }, error: null });
    const insert = vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ single }) });
    from.mockReturnValue({ insert });

    await repository.create(input);

    expect(from).toHaveBeenCalledWith('events');
    expect(insert.mock.calls[0][0]).toStrictEqual({ ...input, name: 'Evento Ejemplo' });
    expect(insert.mock.calls[0][0]).not.toHaveProperty('budget_cop');
  });

  it('update envía a update solo las columnas de events', async () => {
    const single = vi.fn().mockResolvedValue({ data: { id: 'event-1' }, error: null });
    const eq = vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ single }) });
    const update = vi.fn().mockReturnValue({ eq });
    from.mockReturnValue({ update });

    await repository.update('event-1', input);

    expect(from).toHaveBeenCalledWith('events');
    expect(eq).toHaveBeenCalledWith('id', 'event-1');
    expect(update.mock.calls[0][0]).toStrictEqual({ ...input, name: 'Evento Ejemplo' });
    expect(update.mock.calls[0][0]).not.toHaveProperty('budget_cop');
  });
});
