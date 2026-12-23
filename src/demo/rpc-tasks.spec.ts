import { TestBed } from '@angular/core/testing';
import { toUserError } from '../app/core/data/errors';
import { TasksRepository } from '../app/core/data/tasks.repository';
import { TeamProfilesRepository } from '../app/core/data/team-profiles.repository';
import { TaskExpenseAction, TaskInput, TaskRow } from '../app/core/models/tasks';
import { Database } from '../app/core/supabase/database.types';
import { DEMO_USER_ID, DemoState } from './index';
import { MINIMAL_IDS as IDS } from './minimal-seed';
import { DemoSetup, NOW, provideDemo, setUpDemo, signInDemo } from './testing/demo-client';

type SaveArgs = Database['public']['Functions']['save_task']['Args'];

const NEW_TASK = '00000000-0000-4000-8099-000000000001';
const NEW_EXPENSE = '00000000-0000-4000-8099-000000000002';
const MISSING = '00000000-0000-4000-8099-000000000009';
const EMOJI = '😀';
const LATER = '2026-12-25T08:00:00+00:00';

const NOT_SAVED = 'No pudimos guardar el cambio. Inténtalo de nuevo.';
const PROFILE_UNAVAILABLE = 'Ese perfil no está disponible para este evento.';
const PROFILE_ARCHIVED = 'Ese perfil está archivado. Elige otro.';
const ALREADY_LINKED = 'Ese gasto ya está vinculado a otra tarea.';
// La app usa el mismo texto para todo lo que nombra esta llave.
const CATEGORY = 'Esta categoría tiene gastos. Muévelos a otra categoría antes de borrarla.';

let setup: DemoSetup;
let now: Date;

function saved(): DemoState {
  return setup.storage.state;
}

function changeNames(): string[] {
  return setup.changes.map(({ type, table, id, eventId }) => [type, table, id, eventId].join(' '));
}

/** Tarea de cada gasto, en el orden guardado: primero el que tiene abonos. */
function links(): (string | null)[] {
  return saved().expenses.map((expense) => expense.task_id);
}

function save(
  taskId: string,
  expense: TaskExpenseAction,
  input: Partial<TaskInput> = {},
): Promise<TaskRow> {
  return TestBed.inject(TasksRepository).save(
    taskId,
    IDS.event,
    {
      title: 'Tarea de ejemplo',
      note: null,
      assignee_profile_id: null,
      due_date: '2027-01-05',
      ...input,
    },
    expense,
  );
}

function newExpense(
  values: Partial<Extract<TaskExpenseAction, { action: 'new' }>['expense']> = {},
): TaskExpenseAction {
  return {
    action: 'new',
    expense: {
      id: NEW_EXPENSE,
      category_id: IDS.category.food,
      description: 'Flores',
      amount_cop: 80_000,
      ...values,
    },
  };
}

/** Llama la RPC sin el repositorio, que solo muestra el mensaje para la persona. */
function callSave(values: Partial<SaveArgs>) {
  return setup.client.rpc('save_task', {
    p_task_id: NEW_TASK,
    p_event_id: IDS.event,
    p_title: 'Tarea de ejemplo',
    p_note: null as unknown as string,
    p_assignee_profile_id: null as unknown as string,
    p_due_date: '2027-01-05',
    p_expense_action: 'keep',
    p_expense: null,
    ...values,
  });
}

beforeEach(async () => {
  now = NOW;
  setup = setUpDemo({ now: () => now });
  provideDemo(setup);
  await signInDemo(setup.client);
});

describe('save_task: la tarea', () => {
  it('editarla conserva su creación, su estado y su gasto', async () => {
    now = new Date(LATER);
    const row = await save(
      IDS.task.done,
      { action: 'keep' },
      { title: 'Salón reservado', assignee_profile_id: IDS.profile.free },
    );
    expect(row).toEqual({
      id: IDS.task.done,
      event_id: IDS.event,
      title: 'Salón reservado',
      note: null,
      assignee_profile_id: IDS.profile.free,
      due_date: '2027-01-05',
      done_at: '2026-12-20T02:00:00+00:00',
      done_by: DEMO_USER_ID,
      created_at: '2026-12-16T02:00:00+00:00',
      updated_at: LATER,
    });
    await save(IDS.task.withExpense, { action: 'keep' });
    expect(saved().tasks).toHaveLength(2);
    expect(links()).toEqual([IDS.task.withExpense, null]);
    expect(changeNames()).toEqual([
      `UPDATE tasks ${IDS.task.done} ${IDS.event}`,
      `UPDATE tasks ${IDS.task.withExpense} ${IDS.event}`,
    ]);
  });

  it('quita los espacios del título y la nota, y una nota vacía queda nula', async () => {
    const { data } = await callSave({ p_title: '  Tarea  ', p_note: '  Nota  ' });
    expect(data).toMatchObject({ title: 'Tarea', note: 'Nota' });
    expect((await callSave({ p_note: '   ' })).data).toMatchObject({ note: null });
  });

  it('acepta el largo máximo, y un emoji cuenta como uno', async () => {
    const title = EMOJI.repeat(120);
    const note = EMOJI.repeat(500);
    await expect(save(NEW_TASK, { action: 'keep' }, { title, note })).resolves.toMatchObject({
      title,
      note,
    });
  });

  it('una tarea con un perfil ya archivado se puede seguir editando', async () => {
    await TestBed.inject(TeamProfilesRepository).setArchived(IDS.profile.assignee, true);
    const input = { title: 'Otro título', assignee_profile_id: IDS.profile.assignee };
    await expect(save(IDS.task.withExpense, { action: 'keep' }, input)).resolves.toMatchObject(input);
  });
});

describe('save_task: el gasto', () => {
  it('new crea el gasto vinculado, y repetir la llamada no lo duplica', async () => {
    await save(NEW_TASK, newExpense({ description: ' Flores ' }));
    expect(saved().expenses[2]).toEqual({
      id: NEW_EXPENSE,
      event_id: IDS.event,
      category_id: IDS.category.food,
      task_id: NEW_TASK,
      description: 'Flores',
      amount_cop: 80_000,
      note: null,
      created_at: '2026-12-23T02:00:00+00:00',
      updated_at: '2026-12-23T02:00:00+00:00',
    });
    expect(changeNames()).toEqual([
      `INSERT tasks ${NEW_TASK} ${IDS.event}`,
      `INSERT expenses ${NEW_EXPENSE} ${IDS.event}`,
    ]);
    const before = setup.storage.text;
    await save(NEW_TASK, newExpense({ amount_cop: 1 }));
    expect(setup.storage.text).toBe(before);
    expect(setup.changes).toHaveLength(2);
  });

  it('new quita los espacios de la descripción aunque la app no lo haga', async () => {
    const { error } = await callSave({
      p_expense_action: 'new',
      p_expense: {
        id: NEW_EXPENSE,
        category_id: IDS.category.food,
        description: '  Flores  ',
        amount_cop: 1,
      },
    });
    expect(error).toBeNull();
    expect(saved().expenses[2].description).toBe('Flores');
  });

  it('new reemplaza el gasto anterior, que queda sin tarea', async () => {
    now = new Date(LATER);
    await save(IDS.task.withExpense, newExpense());
    expect(links()).toEqual([null, null, IDS.task.withExpense]);
    expect(saved().expenses[0].updated_at).toBe(LATER);
    expect(saved().expense_payments).toHaveLength(2);
    expect(changeNames()).toEqual([
      `UPDATE tasks ${IDS.task.withExpense} ${IDS.event}`,
      `UPDATE expenses ${IDS.expense.paid} ${IDS.event}`,
      `INSERT expenses ${NEW_EXPENSE} ${IDS.event}`,
    ]);
  });

  it('link vincula un gasto libre, suelta el anterior y se puede repetir', async () => {
    const link: TaskExpenseAction = { action: 'link', expense_id: IDS.expense.unpaid };
    await save(IDS.task.withExpense, link);
    expect(links()).toEqual([null, IDS.task.withExpense]);
    await save(IDS.task.withExpense, link);
    expect(links()).toEqual([null, IDS.task.withExpense]);
  });

  it('unlink suelta el gasto de esa tarea y no el de otra', async () => {
    await save(IDS.task.done, { action: 'unlink' });
    expect(links()).toEqual([IDS.task.withExpense, null]);
    await save(IDS.task.withExpense, { action: 'unlink' });
    expect(links()).toEqual([null, null]);
    expect(saved().expenses).toHaveLength(2);
  });
});

interface Expected {
  status: number;
  code: string;
  name: string;
  shown?: string;
}

function raised(name: string, shown?: string): Expected {
  return { status: 400, code: 'P0001', name, shown };
}

function check(name: string): Expected {
  return { status: 400, code: '23514', name: `violates check constraint "${name}"` };
}

function missing(table: string, name: string, shown?: string): Expected {
  return {
    status: 409,
    code: '23503',
    name: `insert or update on table "${table}" violates foreign key constraint "${name}"`,
    shown,
  };
}

function withNew(values: Record<string, unknown>): Partial<SaveArgs> {
  return {
    p_expense_action: 'new',
    p_expense: {
      id: NEW_EXPENSE,
      category_id: IDS.category.food,
      description: 'Flores',
      amount_cop: 80_000,
      ...values,
    } as SaveArgs['p_expense'],
  };
}

const REJECTED: Record<string, [values: Partial<SaveArgs>, expected: Expected]> = {
  'una acción que no existe': [{ p_expense_action: 'otra' }, raised('invalid_expense_action')],
  'una tarea de otro evento': [
    { p_task_id: IDS.task.done, p_event_id: IDS.otherEvent },
    raised('event_id_immutable'),
  ],
  'un evento que no existe': [{ p_event_id: MISSING }, missing('tasks', 'tasks_event_id_fkey')],
  'un título de solo espacios': [{ p_title: '   ' }, check('tasks_title_length')],
  'un título de 121 caracteres': [{ p_title: 'a'.repeat(121) }, check('tasks_title_length')],
  'una nota de 501 caracteres': [{ p_note: 'a'.repeat(501) }, check('tasks_note_length')],
  'una fecha que no existe': [
    { p_due_date: '2027-02-30' },
    { status: 400, code: '22008', name: '2027-02-30' },
  ],
  'un perfil archivado': [
    { p_assignee_profile_id: IDS.profile.archived },
    raised('profile_archived', PROFILE_ARCHIVED),
  ],
  'un perfil de otro equipo': [
    { p_assignee_profile_id: IDS.profile.foreign },
    raised('profile_wrong_team', PROFILE_UNAVAILABLE),
  ],
  'un perfil que no existe': [
    { p_assignee_profile_id: MISSING },
    raised('profile_not_found', PROFILE_UNAVAILABLE),
  ],
  'cambiar una tarea a un perfil archivado': [
    { p_task_id: IDS.task.withExpense, p_assignee_profile_id: IDS.profile.archived },
    raised('profile_archived', PROFILE_ARCHIVED),
  ],
  'un gasto nuevo con categoría de otro evento': [
    withNew({ category_id: IDS.category.otherEvent }),
    missing('expenses', 'expenses_category_same_event', CATEGORY),
  ],
  'un gasto nuevo con una categoría que no existe': [
    withNew({ category_id: MISSING }),
    missing('expenses', 'expenses_category_same_event', CATEGORY),
  ],
  'un gasto nuevo sin descripción': [
    withNew({ description: '  ' }),
    check('expenses_description_length'),
  ],
  'un gasto nuevo con descripción de 121 caracteres': [
    withNew({ description: 'a'.repeat(121) }),
    check('expenses_description_length'),
  ],
  'un gasto nuevo de cero pesos': [withNew({ amount_cop: 0 }), check('expenses_amount_range')],
  'un gasto nuevo de mil millones': [
    withNew({ amount_cop: 1_000_000_000 }),
    check('expenses_amount_range'),
  ],
  'un gasto nuevo con el id de uno vinculado a otra tarea': [
    withNew({ id: IDS.expense.paid }),
    raised('expense_already_linked', ALREADY_LINKED),
  ],
  'un gasto nuevo con el id de uno libre': [
    withNew({ id: IDS.expense.unpaid }),
    raised('expense_already_linked', ALREADY_LINKED),
  ],
  // La base valida la fila antes de ver que el id ya existe.
  'un gasto nuevo inválido con un id que ya existe': [
    withNew({ id: IDS.expense.unpaid, description: '' }),
    check('expenses_description_length'),
  ],
  'vincular un gasto de otra tarea': [
    { p_expense_action: 'link', p_expense: { id: IDS.expense.paid } },
    raised('expense_already_linked', ALREADY_LINKED),
  ],
  'vincular un gasto que no existe': [
    {
      p_task_id: IDS.task.withExpense,
      p_expense_action: 'link',
      p_expense: { id: MISSING },
    },
    raised('expense_already_linked', ALREADY_LINKED),
  ],
  'vincular un gasto de otro evento': [
    { p_event_id: IDS.otherEvent, p_expense_action: 'link', p_expense: { id: IDS.expense.unpaid } },
    missing('expenses', 'expenses_task_same_event'),
  ],
};

describe('save_task: rechaza sin cambiar nada', () => {
  for (const [name, [values, expected]] of Object.entries(REJECTED)) {
    it(name, async () => {
      const before = setup.storage.text;
      const { error, status } = await callSave(values);
      expect([status, error?.code]).toEqual([expected.status, expected.code]);
      expect(error?.message).toContain(expected.name);
      expect(toUserError(error).message).toBe(expected.shown ?? NOT_SAVED);
      expect(setup.storage.text).toBe(before);
      expect(setup.changes).toEqual([]);
      expect(setup.unhandled).toEqual([]);
    });
  }

  it('la descripción del gasto llega a 120 caracteres', async () => {
    await save(NEW_TASK, newExpense({ description: EMOJI.repeat(120) }));
    expect(saved().expenses[2].description).toBe(EMOJI.repeat(120));
  });
});

describe('delete_task', () => {
  function remove(taskId: string, deleteExpense: boolean) {
    return TestBed.inject(TasksRepository).remove(taskId, deleteExpense);
  }

  it('con abonos, el gasto queda sin tarea aunque se pida borrarlo', async () => {
    now = new Date(LATER);
    await expect(remove(IDS.task.withExpense, true)).resolves.toEqual({ deleted_expense: false });
    const { tasks, expenses, expense_payments } = saved();
    expect(tasks.map((task) => task.id)).toEqual([IDS.task.done]);
    expect(expenses).toHaveLength(2);
    expect(expenses[0]).toMatchObject({ task_id: null, updated_at: LATER });
    expect(expense_payments).toHaveLength(2);
    expect(changeNames()).toEqual([
      `DELETE tasks ${IDS.task.withExpense} ${IDS.event}`,
      `UPDATE expenses ${IDS.expense.paid} ${IDS.event}`,
    ]);
  });

  it('sin abonos, borra solo el gasto de esa tarea si se pide', async () => {
    await save(IDS.task.done, { action: 'link', expense_id: IDS.expense.unpaid });
    setup.changes.length = 0;
    await expect(remove(IDS.task.done, true)).resolves.toEqual({ deleted_expense: true });
    expect(saved().expenses.map((expense) => expense.id)).toEqual([IDS.expense.paid]);
    expect(links()).toEqual([IDS.task.withExpense]);
    expect(changeNames()).toEqual([
      `DELETE expenses ${IDS.expense.unpaid} ${IDS.event}`,
      `DELETE tasks ${IDS.task.done} ${IDS.event}`,
    ]);
  });

  it('sin abonos, conserva el gasto si no se pide borrarlo', async () => {
    await save(IDS.task.done, { action: 'link', expense_id: IDS.expense.unpaid });
    await expect(remove(IDS.task.done, false)).resolves.toEqual({ deleted_expense: false });
    expect(links()).toEqual([IDS.task.withExpense, null]);
  });

  it('borrarla dos veces es un error y no cambia nada', async () => {
    await remove(IDS.task.done, false);
    const before = setup.storage.text;
    setup.changes.length = 0;
    await expect(remove(IDS.task.done, false)).rejects.toThrow('Esta tarea ya no existe.');
    expect(setup.storage.text).toBe(before);
    expect(setup.changes).toEqual([]);
  });
});

describe('set_task_done', () => {
  function setDone(taskId: string, done: boolean) {
    return TestBed.inject(TasksRepository).setDone(taskId, done);
  }

  it('marcarla dos veces conserva la primera hora y no avisa otra vez', async () => {
    const first = await setDone(IDS.task.withExpense, true);
    expect(changeNames()).toEqual([`UPDATE tasks ${IDS.task.withExpense} ${IDS.event}`]);
    const before = setup.storage.text;
    now = new Date(LATER);
    await expect(setDone(IDS.task.withExpense, true)).resolves.toEqual(first);
    expect(setup.storage.text).toBe(before);
    expect(setup.changes).toHaveLength(1);
  });

  it('no toca otra tarea que también está pendiente', async () => {
    await save(NEW_TASK, { action: 'keep' });
    await setDone(IDS.task.withExpense, true);
    expect(saved().tasks.map((task) => [task.id, task.done_at])).toEqual([
      [IDS.task.withExpense, '2026-12-23T02:00:00+00:00'],
      [IDS.task.done, '2026-12-20T02:00:00+00:00'],
      [NEW_TASK, null],
    ]);
  });

  it('desmarcarla borra la hora y la persona, y repetirlo no cambia nada', async () => {
    now = new Date(LATER);
    const pending = { id: IDS.task.done, done_at: null, done_by: null };
    await expect(setDone(IDS.task.done, false)).resolves.toEqual(pending);
    expect(saved().tasks[1]).toMatchObject({ ...pending, updated_at: LATER });
    expect(saved().tasks[0].done_at).toBeNull();
    const before = setup.storage.text;
    await expect(setDone(IDS.task.done, false)).resolves.toEqual(pending);
    expect(setup.storage.text).toBe(before);
    expect(setup.changes).toHaveLength(1);
  });

  it('una tarea que no existe es un error', async () => {
    const before = setup.storage.text;
    await expect(setDone(MISSING, true)).rejects.toThrow('Esta tarea ya no existe.');
    expect(setup.storage.text).toBe(before);
  });
});

describe('can_manage_profiles', () => {
  it('un evento sin equipo no deja manejar perfiles', async () => {
    setup.storage.editState((state) => {
      state.events[0].team_id = null;
    });
    const repository = TestBed.inject(TeamProfilesRepository);
    await expect(repository.canManage(IDS.otherEvent)).resolves.toBe(false);
    await expect(repository.canManage(IDS.event)).resolves.toBe(true);
  });
});
