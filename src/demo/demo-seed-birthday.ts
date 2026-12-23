import {
  DemoClock,
  EventRows,
  answered,
  arrived,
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

const EVENT_ID = demoId('event', 2);

const CATEGORY = { decoration: 21, food: 22, cake: 23 } as const;
const TASK = { cake: 21 } as const;

/** Las llegadas y los recordatorios son de hoy: la ventana se abre la víspera del evento. */
function invitations({
  at,
  earlierToday,
}: DemoClock): Pick<EventRows, 'invitations' | 'guests' | 'rsvp_log'> {
  const base = {
    batch_id: null,
    created_at: at(-25, '14:00'),
    whatsapp_sent_at: at(-24, '10:30'),
    reminder_sent_at: null,
  };
  return invitationRows(EVENT_ID, [
    group(
      21,
      {
        ...base,
        group_name: 'Familia Cortés',
        phone: '+573000000021',
        code: 'A8FTK3WQZD',
        reminder_sent_at: earlierToday(0.2),
      },
      arrived(
        person('Mauricio Cortés', answered('accepted', at(-23, '20:40'))),
        earlierToday(0.6),
        DEMO_USER_ID
      ),
      arrived(
        person('Diana Cortés', answered('accepted', at(-23, '20:40'))),
        earlierToday(0.6),
        DEMO_USER_ID
      ),
      person('Simón Cortés', answered('accepted', at(-23, '20:41'))),
      person('Antonia Cortés', answered('accepted', at(-23, '20:41')))
    ),
    group(
      22,
      { ...base, group_name: 'Familia Guerrero', phone: '+573000000022', code: 'L5PXH9CNVR' },
      person('Rodrigo Guerrero', answered('accepted', at(-21, '13:05'))),
      person('Sandra Guerrero', answered('accepted', at(-21, '13:05'))),
      person('Emmanuel Guerrero', answered('declined', at(-21, '13:06')))
    ),
    individual(
      23,
      { ...base, group_name: 'Lorena Bermúdez', phone: '+573000000023', code: 'S2GMJ7YEUB' },
      answered('accepted', at(-20, '09:12'))
    ),
    group(
      24,
      {
        ...base,
        group_name: 'Familia Navarro',
        phone: '+573000000024',
        code: 'Z6RDV4TLKQ',
        reminder_sent_at: earlierToday(0.25),
      },
      person('Gustavo Navarro', answered('accepted', at(-17, '19:33'))),
      person('Patricia Navarro', answered('accepted', at(-17, '19:33'))),
      arrived(person('Gabriela Navarro'), earlierToday(0.7), HELPER_ID)
    ),
    individual(
      25,
      { ...base, group_name: 'Mauricio Torres', phone: '+573000000025', code: 'F9WBN2SAHM' },
      answered('declined', at(-15, '22:01'))
    ),
    group(
      26,
      { ...base, group_name: 'Familia Delgado', phone: '+573000000026', code: 'U3YKC8XJPG' },
      person('Wilson Delgado'),
      person('Martha Delgado')
    ),
    individual(
      27,
      { ...base, group_name: 'Adriana Vega', phone: '+573000000027', code: 'H7ELQ5RZTW' },
      noted('accepted', at(-6, '17:20'), HELPER_ID)
    ),
    group(
      28,
      { ...base, group_name: 'Familia Montoya', phone: '+573000000028', code: 'T4VAS6DFXC' },
      arrived(
        person('Orlando Montoya', answered('accepted', at(-10, '18:47'))),
        earlierToday(0.8),
        HELPER_ID
      ),
      person('Yolanda Montoya', answered('accepted', at(-10, '18:47'))),
      person('Luciana Montoya', answered('accepted', at(-10, '18:48')))
    ),
  ]);
}

export function birthdayRows(clock: DemoClock): EventRows {
  const { at, endOf } = clock;
  return {
    events: [
      {
        id: EVENT_ID,
        name: 'Cumpleaños de Emilia',
        event_type: 'birthday',
        honoree_name: 'Emilia',
        theme_id: 'honey-bee',
        starts_at: at(1, '16:00'),
        venue_name: 'Kiosco La Abeja Risueña',
        venue_address: 'Calle 300 # 200-10',
        city: 'Neiva',
        map_url: null,
        welcome_message:
          'Emilia cumple 5 años y quiere celebrarlo entre abejas, flores y mucha miel.',
        rsvp_deadline: endOf(-2),
        team_id: TEAM_ID,
        created_by: DEMO_USER_ID,
        created_at: at(-35, '20:00'),
        updated_at: at(-35, '20:00'),
      },
    ],
    ...memberRows(EVENT_ID),
    invitation_batches: [],
    ...invitations(clock),
    ...giftRows(EVENT_ID, at(-26, '19:00'), [
      {
        number: 21,
        name: 'Cuentos ilustrados',
        kind: 'repeatable',
        max_reservations: 4,
        reservedBy: [[22, at(-21, '13:15')]],
      },
      {
        number: 22,
        name: 'Bicicleta con rueditas',
        kind: 'unique',
        reservedBy: [[21, at(-23, '20:50')]],
      },
      { number: 23, name: 'Juego de té de madera', kind: 'unique' },
      { number: 24, name: 'Ropa talla 6', kind: 'suggestion' },
      { number: 25, name: 'Lluvia de sobres', kind: 'envelope' },
    ]),
    event_budgets: [{ event_id: EVENT_ID, budget_cop: 1_200_000 }],
    ...categoryRows(EVENT_ID, at(-34, '09:00'), [
      { number: CATEGORY.decoration, name: 'Decoración' },
      { number: CATEGORY.food, name: 'Comida y bebidas' },
      { number: CATEGORY.cake, name: 'Torta y postres' },
    ]),
    ...expenseRows(EVENT_ID, clock, [
      {
        number: 21,
        category: CATEGORY.cake,
        description: 'Torta de miel',
        amount_cop: 160_000,
        created_at: at(-14, '10:20'),
        task: TASK.cake,
        payments: [{ amount_cop: 160_000, by: PROFILE.rosa, daysAgo: 8 }],
      },
      {
        number: 22,
        category: CATEGORY.decoration,
        description: 'Flores y abejas de papel',
        amount_cop: 220_000,
        created_at: at(-13, '16:00'),
        payments: [{ amount_cop: 120_000, by: PROFILE.patricia, daysAgo: 12 }],
      },
      {
        number: 23,
        category: CATEGORY.food,
        description: 'Refrigerios para los niños',
        amount_cop: 340_000,
        created_at: at(-7, '11:45'),
      },
    ]),
    ...taskRows(EVENT_ID, clock, [
      {
        number: TASK.cake,
        title: 'Recoger la torta',
        dueIn: 1,
        created_at: at(-14, '10:15'),
        assignee: PROFILE.rosa,
      },
      {
        number: 22,
        title: 'Enviar los recordatorios',
        dueIn: 0,
        created_at: at(-5, '08:00'),
        assignee: PROFILE.laura,
      },
      {
        number: 23,
        title: 'Llenar la piñata',
        dueIn: -1,
        created_at: at(-5, '08:05'),
        assignee: PROFILE.mateo,
      },
      {
        number: 24,
        title: 'Comprar las velas',
        dueIn: -3,
        created_at: at(-5, '08:10'),
        done_at: at(-4, '12:30'),
      },
    ]),
    ...photoRows(EVENT_ID, [
      {
        number: 21,
        asset: '/assets/themes/honey-bee/hero-cover.webp',
        width: 1200,
        height: 900,
        size_bytes: 77_734,
        uploaded_by: DEMO_USER_ID,
        created_at: at(-12, '18:40'),
      },
      {
        number: 22,
        asset: '/assets/themes/honey-bee/gift-reserved.webp',
        width: 1200,
        height: 900,
        size_bytes: 82_468,
        uploaded_by: HELPER_ID,
        created_at: at(-8, '19:05'),
      },
      {
        number: 23,
        asset: '/assets/themes/honey-bee/countdown.webp',
        width: 800,
        height: 600,
        size_bytes: 77_660,
        uploaded_by: HELPER_ID,
        created_at: at(-5, '16:15'),
      },
      {
        number: 24,
        asset: '/assets/themes/honey-bee/rsvp-sent.webp',
        width: 800,
        height: 600,
        size_bytes: 44_002,
        uploaded_by: DEMO_USER_ID,
        created_at: at(-3, '09:50'),
      },
      {
        number: 25,
        asset: '/assets/themes/honey-bee/empty-state.webp',
        width: 1200,
        height: 900,
        size_bytes: 95_684,
        uploaded_by: DEMO_USER_ID,
        created_at: at(-1, '20:20'),
      },
    ]),
  };
}
