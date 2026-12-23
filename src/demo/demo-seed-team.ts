import { DemoClock, demoId } from './demo-seed-builder';
import { DEMO_USER_ID, DEMO_USER_NAME } from './identity';
import type { DemoRows, DemoState, DemoTables } from './state';

export const TEAM_ID = demoId('team', 1);
export const HELPER_ID = demoId('user', 1);

/** Números de los perfiles, para asignar tareas y abonos. */
export const PROFILE = { laura: 1, mateo: 2, rosa: 3, patricia: 4, julian: 5 } as const;

export function demoTeam(): DemoState['team'] {
  return {
    id: TEAM_ID,
    members: [
      { user_id: DEMO_USER_ID, role: 'owner' },
      { user_id: HELPER_ID, role: 'helper' },
    ],
  };
}

export function memberRows(event_id: string): Pick<DemoRows, 'event_members'> {
  return {
    event_members: [
      { event_id, user_id: DEMO_USER_ID, role: 'owner', display_name: DEMO_USER_NAME },
      { event_id, user_id: HELPER_ID, role: 'helper', display_name: 'Valentina Ruiz' },
    ],
  };
}

export function profileRows({ at }: DemoClock): DemoTables['team_profiles'][] {
  const profile = (
    number: number,
    name: string,
    archived_at: string | null = null
  ): DemoTables['team_profiles'] => ({
    id: demoId('profile', number),
    team_id: TEAM_ID,
    name,
    sort_order: number - 1,
    archived_at,
    created_at: at(-45, '09:00'),
  });
  return [
    profile(PROFILE.laura, 'Laura'),
    profile(PROFILE.mateo, 'Mateo'),
    profile(PROFILE.rosa, 'Abuela Rosa'),
    profile(PROFILE.patricia, 'Tía Patricia'),
    profile(PROFILE.julian, 'Primo Julián', at(-20, '11:00')),
  ];
}
