import {
  DemoClock,
  EventRows,
  answered,
  categoryRows,
  demoId,
  expenseRows,
  giftRows,
  group,
  individual,
  invitationRows,
  noted,
  person,
  photoRows,
  taskRows,
} from './demo-seed-builder';
import { HELPER_ID, PROFILE, TEAM_ID, memberRows } from './demo-seed-team';
import { DEMO_USER_ID } from './identity';

/** Invitación que abre "Ver como invitado". */
export const DEMO_GUEST_CODE = 'MDZ4QRK7HT';

const EVENT_ID = demoId('event', 1);
const SECOND_BATCH_ID = demoId('batch', 1);

const CATEGORY = { venue: 1, decoration: 2, food: 3, cake: 4, favors: 5, fun: 6 } as const;
const TASK = { venue: 1, cake: 7, drinks: 9 } as const;

function invitations({ at }: DemoClock): Pick<EventRows, 'invitations' | 'guests' | 'rsvp_log'> {
  /** La primera tanda no tiene fila propia: su fecha límite es la del evento. */
  const first = {
    batch_id: null,
    created_at: at(-30, '10:15'),
    whatsapp_sent_at: at(-28, '09:40'),
    reminder_sent_at: null,
  };
  const second = {
    batch_id: SECOND_BATCH_ID,
    created_at: at(-8, '19:20'),
    whatsapp_sent_at: at(-7, '10:05'),
    reminder_sent_at: null,
  };
  const unsent = { whatsapp_sent_at: null };

  return invitationRows(EVENT_ID, [
    group(
      1,
      { ...first, group_name: 'Familia Castro', phone: '+573000000001', code: 'K7MCXR2HPA' },
      person('Jorge Castro', answered('accepted', at(-27, '19:42'))),
      person('Lucía Castro', answered('accepted', at(-27, '19:42'))),
      person('Tomás Castro', answered('accepted', at(-27, '19:43'))),
      person('Elena Castro', answered('accepted', at(-27, '19:43')))
    ),
    individual(
      2,
      { ...first, group_name: 'Andrés Gómez', phone: '+573000000002', code: 'P4WZB9TNEC' },
      answered('accepted', at(-26, '12:08'))
    ),
    individual(3, {
      ...first,
      group_name: 'Camila Díaz',
      phone: '+573000000003',
      code: 'H8QVD3YJLS',
    }),
    group(
      4,
      { ...first, group_name: 'Familia Herrera', phone: '+573000000004', code: 'T5RKN6GXWB' },
      person('Pablo Herrera', answered('declined', at(-20, '20:31'))),
      person('Natalia Herrera', answered('declined', at(-20, '20:31'))),
      person('Sofía Herrera', answered('declined', at(-20, '20:32')))
    ),
    group(
      5,
      { ...first, group_name: 'Familia Salazar', phone: '+573000000005', code: 'C9FJU4MZQE' },
      person('Diego Salazar', answered('accepted', at(-22, '07:55'))),
      person('Marcela Salazar', answered('accepted', at(-22, '07:55'))),
      person('Samuel Salazar', answered('accepted', at(-22, '07:56'))),
      person('Valeria Salazar', answered('declined', at(-22, '07:57')))
    ),
    individual(
      6,
      { ...first, group_name: 'Beatriz Moreno', phone: '+573000000006', code: 'X3LHS7VRKD' },
      answered('declined', at(-18, '16:20'))
    ),
    group(
      7,
      { ...first, group_name: 'Familia Ortiz', phone: '+573000000007', code: 'N6YTG2PCWM' },
      person('Ramiro Ortiz'),
      person('Cecilia Ortiz')
    ),
    group(
      8,
      { ...first, group_name: 'Primos Vargas', phone: '+573000000008', code: 'B2EUA8KJHF' },
      person(
        'Felipe Vargas',
        answered('accepted', at(-19, '21:12')),
        noted('declined', at(-2, '18:05'), DEMO_USER_ID)
      ),
      person('Daniela Vargas', answered('accepted', at(-19, '21:12'))),
      person('Esteban Vargas', answered('accepted', at(-19, '21:13')))
    ),
    group(
      9,
      {
        ...first,
        ...unsent,
        group_name: 'Compañeros de la oficina',
        phone: null,
        code: 'V7DQM5XSLR',
      },
      person('Ángela Pineda', noted('accepted', at(-15, '13:10'), DEMO_USER_ID)),
      person('Héctor Bernal', noted('accepted', at(-15, '13:10'), DEMO_USER_ID)),
      person('Liliana Duarte', noted('accepted', at(-15, '13:11'), DEMO_USER_ID))
    ),
    group(
      10,
      { ...second, group_name: 'Familia Mendoza', phone: '+573000000010', code: DEMO_GUEST_CODE },
      person('Ricardo Mendoza', answered('accepted', at(-6, '20:14'))),
      person(
        'Paola Mendoza',
        answered('declined', at(-6, '20:15')),
        answered('accepted', at(-4, '08:26'))
      ),
      person('Isabela Mendoza'),
      person('Nicolás Mendoza', answered('declined', at(-6, '20:16')))
    ),
    individual(
      11,
      { ...second, group_name: 'Carolina Suárez', phone: '+573000000011', code: 'G4JPW9BHTZ' },
      answered('accepted', at(-5, '17:48'))
    ),
    group(
      12,
      { ...second, group_name: 'Familia Peña', phone: '+573000000012', code: 'Q8SXC3NUFY' },
      person('Álvaro Peña'),
      person('Mónica Peña'),
      person('Juliana Peña')
    ),
    individual(13, {
      ...second,
      ...unsent,
      group_name: 'Óscar Lozano',
      phone: '+573000000013',
      code: 'E5ZRL7DKVG',
    }),
    group(
      14,
      {
        ...second,
        ...unsent,
        group_name: 'Familia Cárdenas',
        phone: '+573000000014',
        code: 'M3HWT6QACJ',
      },
      person('Fernando Cárdenas'),
      person('Claudia Cárdenas'),
      person('Mariana Cárdenas')
    ),
    individual(
      15,
      {
        ...second,
        ...unsent,
        group_name: 'Gloria Ramírez',
        phone: '+573000000015',
        code: 'R9BNE4FYXP',
      },
      noted('declined', at(-4, '11:30'), HELPER_ID)
    ),
    group(
      16,
      {
        ...second,
        ...unsent,
        group_name: 'Vecinos del conjunto',
        phone: '+573000000016',
        code: 'W6KVJ2ZGMS',
      },
      person('Rocío Niño', noted('accepted', at(-3, '18:40'), HELPER_ID)),
      person('Germán Niño')
    ),
    group(
      17,
      { ...second, group_name: 'Familia Quintero', phone: '+573000000017', code: 'D2XAF8LTRN' },
      person('Iván Quintero', answered('accepted', at(-2, '21:03'))),
      person('Teresa Quintero', answered('accepted', at(-2, '21:03')))
    ),
    group(
      18,
      {
        ...second,
        ...unsent,
        group_name: 'Familia Acosta',
        phone: '+573000000018',
        code: 'Y7CGQ5WEBK',
      },
      person('Leonardo Acosta', noted('declined', at(-5, '09:15'), DEMO_USER_ID)),
      person('Pilar Acosta', noted('declined', at(-5, '09:15'), DEMO_USER_ID))
    ),
    individual(
      19,
      {
        ...second,
        ...unsent,
        group_name: 'Hernán Pardo',
        phone: '+573000000019',
        code: 'J4USM9PZHX',
      },
      noted('accepted', at(-1, '12:25'), DEMO_USER_ID)
    ),
  ]);
}

function gifts({ at }: DemoClock): Pick<EventRows, 'gifts' | 'gift_reservations'> {
  return giftRows(EVENT_ID, at(-32, '20:00'), [
    {
      number: 1,
      name: 'Pañales etapa 1',
      kind: 'repeatable',
      max_reservations: 3,
      description: 'Paquete de 50, de cualquier marca.',
      category: 'Aseo',
      reservedBy: [
        [1, at(-27, '19:50')],
        [2, at(-26, '12:12')],
        [5, at(-22, '08:02')],
      ],
    },
    {
      number: 2,
      name: 'Pañales etapa 2',
      kind: 'repeatable',
      max_reservations: 4,
      description: 'Paquete de 50, de cualquier marca.',
      category: 'Aseo',
      reservedBy: [
        [8, at(-19, '21:20')],
        [11, at(-5, '17:55')],
        [17, at(-2, '21:09')],
      ],
    },
    {
      number: 3,
      name: 'Pañitos húmedos',
      kind: 'repeatable',
      max_reservations: 5,
      category: 'Aseo',
      reservedBy: [[2, at(-26, '12:14')]],
    },
    {
      number: 4,
      name: 'Regalo libre',
      kind: 'free',
      description: 'Lo que quieran traer.',
      reservedBy: [[5, at(-22, '08:05')]],
    },
    {
      number: 5,
      name: 'Coche para bebé',
      kind: 'unique',
      description: 'Plegable y liviano, para el carro.',
      category: 'Paseo',
      reservedBy: [[1, at(-27, '19:48')]],
    },
    {
      number: 6,
      name: 'Bañera con soporte',
      kind: 'unique',
      category: 'Baño',
      reservedBy: [[10, at(-6, '20:22')]],
    },
    {
      number: 7,
      name: 'Móvil musical para la cuna',
      kind: 'unique',
      category: 'Descanso',
      reservedBy: [[11, at(-5, '17:52')]],
    },
    {
      number: 8,
      name: 'Corral portátil',
      kind: 'unique',
      description: 'Con colchoneta.',
      category: 'Descanso',
    },
    { number: 9, name: 'Monitor para bebé', kind: 'unique', category: 'Descanso' },
    {
      number: 10,
      name: 'Pañalera con cambiador',
      kind: 'unique',
      description: 'En tonos rosados o beige.',
      category: 'Paseo',
    },
    { number: 11, name: 'Silla mecedora para bebé', kind: 'unique', category: 'Descanso' },
    {
      number: 12,
      name: 'Ropa de 3 a 6 meses',
      kind: 'suggestion',
      description: 'De algodón, porque en Neiva hace calor.',
      category: 'Ropa',
    },
    { number: 13, name: 'Cobijas livianas', kind: 'suggestion', category: 'Descanso' },
    { number: 14, name: 'Lluvia de sobres', kind: 'envelope' },
  ]);
}

function budget(clock: DemoClock): Pick<EventRows, 'expenses' | 'expense_payments'> {
  const { at } = clock;
  return expenseRows(EVENT_ID, clock, [
    {
      number: 1,
      category: CATEGORY.venue,
      description: 'Alquiler del salón',
      amount_cop: 800_000,
      created_at: at(-38, '10:30'),
      task: TASK.venue,
      note: 'Incluye mesas, sillas y dos horas para decorar.',
      payments: [
        { amount_cop: 400_000, by: PROFILE.laura, daysAgo: 37 },
        { amount_cop: 400_000, by: PROFILE.mateo, daysAgo: 10 },
      ],
    },
    {
      number: 2,
      category: CATEGORY.cake,
      description: 'Torta y cupcakes',
      amount_cop: 280_000,
      created_at: at(-12, '16:10'),
      task: TASK.cake,
      note: 'Torta de vainilla para 40 porciones.',
      payments: [{ amount_cop: 140_000, by: PROFILE.rosa, daysAgo: 11 }],
    },
    {
      number: 3,
      category: CATEGORY.food,
      description: 'Pasabocas',
      amount_cop: 650_000,
      created_at: at(-25, '18:00'),
      payments: [{ amount_cop: 300_000, by: PROFILE.mateo, daysAgo: 14 }],
    },
    {
      number: 4,
      category: CATEGORY.food,
      description: 'Bebidas y hielo',
      amount_cop: 180_000,
      created_at: at(-9, '08:45'),
      task: TASK.drinks,
    },
    {
      number: 5,
      category: CATEGORY.decoration,
      description: 'Arco de globos',
      amount_cop: 320_000,
      created_at: at(-24, '11:20'),
      payments: [
        { amount_cop: 160_000, by: PROFILE.patricia, daysAgo: 23 },
        { amount_cop: 160_000, by: PROFILE.patricia, daysAgo: 6 },
      ],
    },
    {
      number: 6,
      category: CATEGORY.decoration,
      description: 'Centros de mesa',
      amount_cop: 150_000,
      created_at: at(-24, '11:35'),
    },
    {
      number: 7,
      category: CATEGORY.favors,
      description: 'Recordatorios para los invitados',
      amount_cop: 210_000,
      created_at: at(-21, '19:00'),
      payments: [{ amount_cop: 210_000, by: PROFILE.laura, daysAgo: 20 }],
    },
    {
      number: 8,
      category: CATEGORY.fun,
      description: 'Fotografía',
      amount_cop: 450_000,
      created_at: at(-16, '15:30'),
      payments: [{ amount_cop: 150_000, by: PROFILE.mateo, daysAgo: 15 }],
    },
    {
      number: 9,
      category: CATEGORY.fun,
      description: 'Sonido y micrófono',
      amount_cop: 200_000,
      created_at: at(-5, '20:20'),
    },
    {
      number: 10,
      category: CATEGORY.fun,
      description: 'Premios para los juegos',
      amount_cop: 90_000,
      created_at: at(-4, '17:15'),
      payments: [{ amount_cop: 90_000, by: PROFILE.rosa, daysAgo: 3 }],
    },
  ]);
}

function tasks(clock: DemoClock): Pick<EventRows, 'tasks'> {
  const { at } = clock;
  return taskRows(EVENT_ID, clock, [
    {
      number: TASK.venue,
      title: 'Reservar el salón',
      dueIn: -36,
      created_at: at(-39, '09:30'),
      done_at: at(-37, '18:40'),
      assignee: PROFILE.laura,
    },
    {
      number: 2,
      title: 'Hacer la lista de invitados',
      dueIn: -31,
      created_at: at(-39, '09:35'),
      done_at: at(-31, '21:00'),
      assignee: PROFILE.mateo,
    },
    {
      number: 3,
      title: 'Comprar los premios de los juegos',
      dueIn: -2,
      created_at: at(-14, '10:00'),
      done_at: at(-3, '18:35'),
      assignee: PROFILE.rosa,
    },
    {
      number: 4,
      title: 'Llamar a quienes no han respondido',
      dueIn: -2,
      created_at: at(-10, '08:20'),
      assignee: PROFILE.laura,
      note: 'Faltan Camila Díaz y la familia Ortiz.',
    },
    {
      number: 5,
      title: 'Separar el sonido',
      dueIn: -1,
      created_at: at(-5, '20:25'),
      assignee: PROFILE.mateo,
    },
    {
      number: 6,
      title: 'Enviar las invitaciones que faltan de la segunda tanda',
      dueIn: 1,
      created_at: at(-7, '10:30'),
      assignee: PROFILE.laura,
    },
    {
      number: TASK.cake,
      title: 'Confirmar el pedido de la torta',
      dueIn: 5,
      created_at: at(-12, '16:05'),
      assignee: PROFILE.rosa,
      note: 'Preguntar si la entregan en el salón.',
    },
    {
      number: 8,
      title: 'Preparar la lista de canciones',
      dueIn: 12,
      created_at: at(-6, '19:10'),
    },
    {
      number: TASK.drinks,
      title: 'Comprar las bebidas y el hielo',
      dueIn: 20,
      created_at: at(-9, '08:40'),
      assignee: PROFILE.patricia,
    },
    {
      number: 10,
      title: 'Decorar el salón',
      dueIn: 21,
      created_at: at(-9, '08:50'),
      assignee: PROFILE.patricia,
      note: 'Llegar a la 1:00 p. m. con el arco de globos.',
    },
  ]);
}

function photos({ at }: DemoClock): Pick<EventRows, 'event_photos' | 'photoAssets'> {
  return photoRows(EVENT_ID, [
    {
      number: 1,
      asset: '/assets/themes/baby-shower/hero-cover.webp',
      width: 1200,
      height: 900,
      size_bytes: 98_586,
      uploaded_by: DEMO_USER_ID,
      created_at: at(-24, '12:00'),
    },
    {
      number: 2,
      asset: '/assets/themes/baby-shower/gift-reserved.webp',
      width: 760,
      height: 570,
      size_bytes: 42_786,
      uploaded_by: HELPER_ID,
      created_at: at(-13, '17:25'),
    },
    {
      number: 3,
      asset: '/assets/themes/baby-shower/countdown.webp',
      width: 656,
      height: 492,
      size_bytes: 51_086,
      uploaded_by: DEMO_USER_ID,
      created_at: at(-9, '20:10'),
    },
    {
      number: 4,
      asset: '/assets/themes/baby-shower/rsvp-sent.webp',
      width: 712,
      height: 534,
      size_bytes: 29_916,
      uploaded_by: HELPER_ID,
      created_at: at(-4, '15:45'),
    },
    {
      number: 5,
      asset: '/assets/themes/baby-shower/empty-state.webp',
      width: 768,
      height: 576,
      size_bytes: 36_950,
      uploaded_by: DEMO_USER_ID,
      created_at: at(-1, '18:30'),
    },
  ]);
}

export function babyShowerRows(clock: DemoClock): EventRows {
  const { at, endOf } = clock;
  return {
    events: [
      {
        id: EVENT_ID,
        name: 'Baby shower de Martina',
        event_type: 'baby_shower',
        honoree_name: 'Martina',
        theme_id: 'baby-shower',
        starts_at: at(21, '15:00'),
        venue_name: 'Salón El Colibrí de Papel',
        venue_address: 'Carrera 200 # 300-40',
        city: 'Neiva',
        map_url: 'https://www.google.com/maps/search/?api=1&query=Neiva%2C%20Huila',
        welcome_message:
          'Martina viene en camino y queremos celebrar su llegada con las personas que más queremos.',
        rsvp_deadline: endOf(-3),
        team_id: TEAM_ID,
        created_by: DEMO_USER_ID,
        created_at: at(-40, '19:00'),
        updated_at: at(-40, '19:00'),
      },
    ],
    ...memberRows(EVENT_ID),
    invitation_batches: [
      {
        id: SECOND_BATCH_ID,
        event_id: EVENT_ID,
        name: 'Segunda tanda',
        rsvp_deadline: endOf(10),
        created_at: at(-9, '19:00'),
      },
    ],
    ...invitations(clock),
    ...gifts(clock),
    event_budgets: [{ event_id: EVENT_ID, budget_cop: 3_500_000 }],
    ...categoryRows(EVENT_ID, at(-39, '09:00'), [
      { number: CATEGORY.venue, name: 'Lugar' },
      { number: CATEGORY.decoration, name: 'Decoración' },
      { number: CATEGORY.food, name: 'Comida y bebidas' },
      { number: CATEGORY.cake, name: 'Torta y postres' },
      { number: CATEGORY.favors, name: 'Recordatorios' },
      { number: CATEGORY.fun, name: 'Entretenimiento' },
      { number: 7, name: 'Otros' },
    ]),
    ...budget(clock),
    ...tasks(clock),
    ...photos(clock),
  };
}
