import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanupPreviousRuns, selectCleanupTargets } from './helpers.mjs';

const REAL = 'persona@ejemplo.test';

function usuario(id, email = `${id}@convite.test`) {
  return { id, email };
}

// Cliente falso que imita lo que usa cleanupPreviousRuns: filtra, pagina y proyecta
// columnas como PostgREST, y falla si se intenta borrar filas sin filtro.
function crearClienteFalso(
  { users = [], teams = [], events = [], teamMembers = [], eventMembers = [] },
  { fallos = [] } = {}
) {
  const tablas = {
    teams: teams.map((fila) => ({ ...fila })),
    events: events.map((fila) => ({ ...fila })),
    team_members: teamMembers.map((fila) => ({ ...fila })),
    event_members: eventMembers.map((fila) => ({ ...fila })),
  };
  const llamadas = [];
  const fallan = new Set(fallos);

  function tabla(nombre) {
    assert.ok(tablas[nombre], `Tabla inesperada: ${nombre}`);
    const estado = {
      op: null,
      columnas: null,
      filtros: [],
      orden: [],
      rango: null,
    };

    async function ejecutar() {
      if (fallan.has(`${nombre}:${estado.op}`)) {
        return { data: null, error: { message: 'fallo simulado' } };
      }
      let filas = tablas[nombre].filter((fila) =>
        estado.filtros.every((filtro) => filtro(fila))
      );
      if (estado.op === 'delete') {
        assert.ok(estado.filtros.length > 0, `delete sin filtro en ${nombre}`);
        llamadas.push({
          tipo: 'delete',
          tabla: nombre,
          ids: filas.map((fila) => fila.id),
        });
        tablas[nombre] = tablas[nombre].filter((fila) => !filas.includes(fila));
        return { data: null, error: null };
      }
      if (estado.orden.length > 0) {
        filas = [...filas].sort((a, b) => {
          for (const columna of estado.orden) {
            const diferencia = String(a[columna]).localeCompare(String(b[columna]));
            if (diferencia !== 0) {
              return diferencia;
            }
          }
          return 0;
        });
      }
      if (estado.rango) {
        filas = filas.slice(estado.rango[0], estado.rango[1] + 1);
      }
      llamadas.push({ tipo: 'select', tabla: nombre });
      return {
        data: filas.map((fila) =>
          Object.fromEntries(estado.columnas.map((col) => [col, fila[col]]))
        ),
        error: null,
      };
    }

    const constructor = {
      select(columnas) {
        estado.op = 'select';
        estado.columnas = columnas.split(',').map((col) => col.trim());
        return constructor;
      },
      delete() {
        estado.op = 'delete';
        return constructor;
      },
      like(columna, patron) {
        assert.ok(patron.endsWith('%'), 'El falso solo entiende prefijos');
        const prefijo = patron.slice(0, -1);
        estado.filtros.push((fila) => String(fila[columna] ?? '').startsWith(prefijo));
        return constructor;
      },
      in(columna, valores) {
        estado.filtros.push((fila) => valores.includes(fila[columna]));
        return constructor;
      },
      order(columna) {
        estado.orden.push(columna);
        return constructor;
      },
      range(desde, hasta) {
        estado.rango = [desde, hasta];
        return constructor;
      },
      then(resolver, rechazar) {
        return ejecutar().then(resolver, rechazar);
      },
    };
    return constructor;
  }

  const cliente = {
    from: tabla,
    auth: {
      admin: {
        async listUsers({ page, perPage }) {
          llamadas.push({ tipo: 'listUsers', page, perPage });
          if (fallan.has('users')) {
            return { data: null, error: { message: 'fallo simulado' } };
          }
          const desde = (page - 1) * perPage;
          return {
            data: { users: users.slice(desde, desde + perPage) },
            error: null,
          };
        },
        async deleteUser(id) {
          llamadas.push({ tipo: 'deleteUser', id });
          if (fallan.has('deleteUser')) {
            return { data: null, error: { message: 'fallo simulado' } };
          }
          return { data: null, error: null };
        },
      },
    },
    storage: {
      from(nombre) {
        assert.equal(nombre, 'event-photos');
        return {
          async list(prefijo, { offset }) {
            if (offset === 0) {
              llamadas.push({ tipo: 'fotos', eventId: prefijo });
            }
            return { data: offset === 0 ? [{ name: 'foto.jpg' }] : [], error: null };
          },
          async remove(paths) {
            llamadas.push({ tipo: 'fotos-remove', paths: [...paths] });
            return { data: [], error: null };
          },
        };
      },
    },
  };

  return {
    cliente,
    llamadas,
    tablas,
    borrados: (nombre) =>
      llamadas
        .filter((llamada) => llamada.tipo === 'delete' && llamada.tabla === nombre)
        .flatMap((llamada) => llamada.ids),
    usuariosBorrados: () =>
      llamadas.filter((llamada) => llamada.tipo === 'deleteUser').map((llamada) => llamada.id),
    haBorrado: () =>
      llamadas.some(
        (llamada) =>
          llamada.tipo === 'delete' ||
          llamada.tipo === 'deleteUser' ||
          llamada.tipo === 'fotos' ||
          llamada.tipo === 'fotos-remove'
      ),
  };
}

// Caso mixto: cada lista deja lo que se debe borrar y lo que no en el primero,
// el segundo y el último lugar.
function escenarioMixto() {
  return {
    users: [
      usuario('t1'),
      usuario('t2'),
      usuario('t3'),
      usuario('t4', 'T4@CONVITE.TEST'),
      usuario('r1', REAL),
    ],
    teams: [
      { id: 'eq-borrar-1', name: 'PRUEBA-a1-EQUIPO' },
      { id: 'eq-vacio', name: 'PRUEBA-a1-VACIO' },
      { id: 'eq-real', name: 'PRUEBA-a1-REAL' },
      { id: 'eq-otro-nombre', name: 'Equipo Ejemplo' },
      { id: 'eq-borrar-ultimo', name: 'PRUEBA-a2-EQUIPO' },
    ],
    teamMembers: [
      { team_id: 'eq-borrar-1', user_id: 't1' },
      { team_id: 'eq-borrar-1', user_id: 't2' },
      { team_id: 'eq-real', user_id: 't1' },
      { team_id: 'eq-real', user_id: 'r1' },
      { team_id: 'eq-otro-nombre', user_id: 't1' },
      { team_id: 'eq-borrar-ultimo', user_id: 't3' },
      { team_id: 'eq-con-real', user_id: 't1' },
      { team_id: 'eq-con-real', user_id: 'r1' },
    ],
    events: [
      { id: 'ev-borrar-1', name: 'PRUEBA-a1-X', created_by: 't1', team_id: 'eq-borrar-1' },
      { id: 'ev-borrar-2', name: 'PRUEBA-a1-Y', created_by: null, team_id: null },
      { id: 'ev-equipo-real', name: 'PRUEBA-a1-Z', created_by: 't1', team_id: 'eq-real' },
      { id: 'ev-miembro-real', name: 'PRUEBA-a1-W', created_by: 't2', team_id: null },
      { id: 'ev-creador-real', name: 'PRUEBA-a1-V', created_by: 'r1', team_id: null },
      { id: 'ev-equipo-con-real', name: 'PRUEBA-a1-U', created_by: null, team_id: 'eq-con-real' },
      { id: 'ev-otro-nombre', name: 'Evento Ejemplo', created_by: 't1', team_id: null },
      { id: 'ev-borrar-ultimo', name: 'PRUEBA-a2-X', created_by: 't2', team_id: null },
    ],
    eventMembers: [
      { event_id: 'ev-borrar-1', user_id: 't1' },
      { event_id: 'ev-borrar-ultimo', user_id: 't2' },
      { event_id: 'ev-miembro-real', user_id: 't2' },
      { event_id: 'ev-miembro-real', user_id: 'r1' },
      { event_id: 'ev-otro-nombre', user_id: 't1' },
    ],
  };
}

const EVENTOS_A_BORRAR = ['ev-borrar-1', 'ev-borrar-2', 'ev-borrar-ultimo'];
const EQUIPOS_A_BORRAR = ['eq-borrar-1', 'eq-vacio', 'eq-borrar-ultimo'];

describe('cleanupPreviousRuns con eventos de otro nombre en un equipo PRUEBA-', () => {
  it('lee los eventos del equipo, deja el equipo y no borra el evento de otro nombre', async () => {
    const falso = crearClienteFalso({
      users: [usuario('t1')],
      teams: [
        { id: 'eq-libre', name: 'PRUEBA-a1-LIBRE' },
        { id: 'eq-con-evento-real', name: 'PRUEBA-a1-CON-EVENTO' },
      ],
      teamMembers: [
        { team_id: 'eq-libre', user_id: 't1' },
        { team_id: 'eq-con-evento-real', user_id: 't1' },
      ],
      events: [
        { id: 'ev-real', name: 'Evento Ejemplo', created_by: 't1', team_id: 'eq-con-evento-real' },
      ],
    });

    await cleanupPreviousRuns(falso.cliente);

    assert.deepEqual(falso.borrados('events'), []);
    assert.deepEqual(falso.borrados('teams'), ['eq-libre']);
    assert.deepEqual(
      falso.tablas.events.map((evento) => evento.id),
      ['ev-real']
    );
  });
});

describe('selectCleanupTargets', () => {
  it('no borra un equipo PRUEBA- de solo usuarios de prueba si tiene un evento que se queda', () => {
    const resultado = selectCleanupTargets({
      users: [usuario('t1'), usuario('t2'), usuario('r1', REAL)],
      teams: [
        { id: 'eq-libre', name: 'PRUEBA-a1-LIBRE' },
        { id: 'eq-con-evento-real', name: 'PRUEBA-a1-CON-EVENTO' },
        { id: 'eq-real-en-medio', name: 'PRUEBA-a1-MEDIO' },
        { id: 'eq-con-evento-prueba', name: 'PRUEBA-a1-CON-PRUEBA' },
      ],
      teamMembers: [
        { team_id: 'eq-libre', user_id: 't1' },
        { team_id: 'eq-con-evento-real', user_id: 't1' },
        { team_id: 'eq-real-en-medio', user_id: 't1' },
        { team_id: 'eq-real-en-medio', user_id: 'r1' },
        { team_id: 'eq-real-en-medio', user_id: 't2' },
        { team_id: 'eq-con-evento-prueba', user_id: 't2' },
      ],
      events: [
        { id: 'ev-prueba', name: 'PRUEBA-a1-X', created_by: 't2', team_id: 'eq-con-evento-prueba' },
      ],
      teamEvents: [
        { id: 'ev-real', team_id: 'eq-con-evento-real' },
        { id: 'ev-prueba', team_id: 'eq-con-evento-prueba' },
      ],
    });

    assert.deepEqual(resultado.eventIds, ['ev-prueba']);
    assert.deepEqual(resultado.teamIds, ['eq-libre', 'eq-con-evento-prueba']);
  });

  it('no borra un equipo cuyo evento se queda aunque ese evento solo venga en events', () => {
    const resultado = selectCleanupTargets({
      users: [usuario('t1'), usuario('r1', REAL)],
      teams: [{ id: 'eq-1', name: 'PRUEBA-a1-EQUIPO' }],
      teamMembers: [{ team_id: 'eq-1', user_id: 't1' }],
      events: [
        { id: 'ev-1', name: 'PRUEBA-a1-X', created_by: 't1', team_id: 'eq-1' },
      ],
      eventMembers: [{ event_id: 'ev-1', user_id: 'r1' }],
    });

    assert.deepEqual(resultado.eventIds, []);
    assert.deepEqual(resultado.teamIds, []);
  });

  it('borra solo equipos y eventos PRUEBA- sin personas reales y deja el resto', () => {
    const resultado = selectCleanupTargets(escenarioMixto());

    assert.deepEqual(resultado.eventIds, EVENTOS_A_BORRAR);
    assert.deepEqual(resultado.teamIds, EQUIPOS_A_BORRAR);
    assert.deepEqual(resultado.userIds, ['t1', 't2', 't3', 't4']);
  });

  it('un correo con otro dominio o con el sufijo en medio no es de prueba', () => {
    const resultado = selectCleanupTargets({
      users: [
        usuario('a', 'persona@convite.test.ejemplo.test'),
        usuario('b', 'persona@convite.testing'),
        usuario('c', null),
        usuario('d', 'persona@CONVITE.test'),
      ],
      events: [
        { id: 'e-a', name: 'PRUEBA-1', created_by: 'a', team_id: null },
        { id: 'e-b', name: 'PRUEBA-2', created_by: 'b', team_id: null },
        { id: 'e-c', name: 'PRUEBA-3', created_by: 'c', team_id: null },
        { id: 'e-d', name: 'PRUEBA-4', created_by: 'd', team_id: null },
      ],
    });

    assert.deepEqual(resultado.eventIds, ['e-d']);
    assert.deepEqual(resultado.userIds, ['d']);
  });

  it('el prefijo PRUEBA- distingue mayúsculas y exige el guion', () => {
    const resultado = selectCleanupTargets({
      users: [usuario('t1')],
      teams: [
        { id: 'q1', name: 'prueba-minuscula' },
        { id: 'q2', name: 'PRUEBA sin guion' },
        { id: 'q3', name: 'Mi PRUEBA-equipo' },
        { id: 'q4', name: 'PRUEBA-' },
      ],
      events: [
        { id: 'v1', name: 'prueba-minuscula', created_by: null, team_id: null },
        { id: 'v2', name: 'PRUEBA sin guion', created_by: null, team_id: null },
        { id: 'v3', name: null, created_by: null, team_id: null },
        { id: 'v4', name: 'PRUEBA-', created_by: null, team_id: null },
      ],
    });

    assert.deepEqual(resultado.teamIds, ['q4']);
    assert.deepEqual(resultado.eventIds, ['v4']);
  });

  it('un creador desconocido cuenta como persona real', () => {
    const resultado = selectCleanupTargets({
      users: [usuario('t1')],
      events: [
        { id: 'e1', name: 'PRUEBA-1', created_by: 'no-existe', team_id: null },
      ],
    });

    assert.deepEqual(resultado.eventIds, []);
  });

  it('sin datos no devuelve nada', () => {
    assert.deepEqual(selectCleanupTargets({}), {
      eventIds: [],
      teamIds: [],
      userIds: [],
    });
  });
});

describe('cleanupPreviousRuns', () => {
  it('borra lo creado por pruebas y no toca nada que tenga una persona real', async () => {
    const falso = crearClienteFalso(escenarioMixto());

    await cleanupPreviousRuns(falso.cliente);

    assert.deepEqual([...falso.borrados('events')].sort(), EVENTOS_A_BORRAR);
    assert.deepEqual([...falso.borrados('teams')].sort(), [...EQUIPOS_A_BORRAR].sort());
    assert.deepEqual(
      falso.tablas.events.map((fila) => fila.id),
      [
        'ev-equipo-real',
        'ev-miembro-real',
        'ev-creador-real',
        'ev-equipo-con-real',
        'ev-otro-nombre',
      ]
    );
    assert.deepEqual(
      falso.tablas.teams.map((fila) => fila.id),
      ['eq-real', 'eq-otro-nombre']
    );
    assert.deepEqual(falso.usuariosBorrados(), ['t1', 't2', 't3', 't4']);
  });

  it('borra las fotos de cada evento antes de borrar el evento y solo de esos', async () => {
    const falso = crearClienteFalso(escenarioMixto());

    await cleanupPreviousRuns(falso.cliente);

    const fotos = falso.llamadas
      .map((llamada, indice) => ({ llamada, indice }))
      .filter(({ llamada }) => llamada.tipo === 'fotos');
    assert.deepEqual(
      fotos.map(({ llamada }) => llamada.eventId).sort(),
      EVENTOS_A_BORRAR
    );
    for (const eventId of EVENTOS_A_BORRAR) {
      const indiceFotos = fotos.find(({ llamada }) => llamada.eventId === eventId).indice;
      const indiceBorrado = falso.llamadas.findIndex(
        (llamada) =>
          llamada.tipo === 'delete' &&
          llamada.tabla === 'events' &&
          llamada.ids.includes(eventId)
      );
      assert.ok(indiceFotos < indiceBorrado, `Las fotos de ${eventId} van antes de borrar el evento`);
      assert.ok(
        falso.llamadas.some(
          (llamada) =>
            llamada.tipo === 'fotos-remove' &&
            llamada.paths.includes(`${eventId}/foto.jpg`)
        ),
        `Se borró el archivo de ${eventId}`
      );
    }
  });

  it('borra en orden: eventos, equipos y por último los usuarios', async () => {
    const falso = crearClienteFalso(escenarioMixto());

    await cleanupPreviousRuns(falso.cliente);

    const posicion = (predicado, desdeElFinal = false) => {
      const indices = falso.llamadas
        .map((llamada, indice) => (predicado(llamada) ? indice : -1))
        .filter((indice) => indice !== -1);
      return desdeElFinal ? indices.at(-1) : indices[0];
    };
    const ultimoEvento = posicion(
      (llamada) => llamada.tipo === 'delete' && llamada.tabla === 'events',
      true
    );
    const primerEquipo = posicion(
      (llamada) => llamada.tipo === 'delete' && llamada.tabla === 'teams'
    );
    const ultimoEquipo = posicion(
      (llamada) => llamada.tipo === 'delete' && llamada.tabla === 'teams',
      true
    );
    const primerUsuario = posicion((llamada) => llamada.tipo === 'deleteUser');

    assert.ok(ultimoEvento < primerEquipo);
    assert.ok(ultimoEquipo < primerUsuario);
  });

  it('se puede repetir sin borrar de nuevo ni fallar', async () => {
    const falso = crearClienteFalso(escenarioMixto());

    await cleanupPreviousRuns(falso.cliente);
    const borradosPrimero = falso.llamadas.filter((llamada) => llamada.tipo === 'delete').length;
    await cleanupPreviousRuns(falso.cliente);

    assert.deepEqual([...falso.borrados('events')].sort(), EVENTOS_A_BORRAR);
    assert.equal(
      falso.llamadas.filter((llamada) => llamada.tipo === 'delete').length,
      borradosPrimero
    );
  });

  it('no borra nada cuando no hay eventos ni equipos de prueba', async () => {
    const falso = crearClienteFalso({
      users: [usuario('t1')],
      teams: [{ id: 'q1', name: 'Equipo Ejemplo' }],
      events: [{ id: 'e1', name: 'Evento Ejemplo', created_by: 't1', team_id: null }],
    });

    await cleanupPreviousRuns(falso.cliente);

    assert.deepEqual(falso.borrados('events'), []);
    assert.deepEqual(falso.borrados('teams'), []);
    assert.deepEqual(falso.usuariosBorrados(), ['t1']);
  });

  const fallosDeLectura = [
    ['users', /No se pudieron listar usuarios de corridas previas: fallo simulado/],
    ['teams:select', /No se pudieron listar los equipos de corridas previas: fallo simulado/],
    ['events:select', /No se pudieron listar los eventos de corridas previas: fallo simulado/],
    [
      'team_members:select',
      /No se pudieron listar los miembros de equipos de corridas previas: fallo simulado/,
    ],
    [
      'event_members:select',
      /No se pudieron listar los miembros de eventos de corridas previas: fallo simulado/,
    ],
  ];
  for (const [fallo, mensaje] of fallosDeLectura) {
    it(`lanza y no borra nada si falla la lectura (${fallo})`, async () => {
      const falso = crearClienteFalso(escenarioMixto(), { fallos: [fallo] });

      await assert.rejects(cleanupPreviousRuns(falso.cliente), mensaje);

      assert.equal(falso.haBorrado(), false);
    });
  }

  it('si falla el borrado de eventos lanza y no sigue con equipos ni usuarios', async () => {
    const falso = crearClienteFalso(escenarioMixto(), { fallos: ['events:delete'] });

    await assert.rejects(
      cleanupPreviousRuns(falso.cliente),
      /No se pudieron limpiar eventos de corridas previas: fallo simulado/
    );

    assert.deepEqual(falso.borrados('teams'), []);
    assert.deepEqual(falso.usuariosBorrados(), []);
  });

  it('si falla el borrado de equipos lanza y no borra usuarios', async () => {
    const falso = crearClienteFalso(escenarioMixto(), { fallos: ['teams:delete'] });

    await assert.rejects(
      cleanupPreviousRuns(falso.cliente),
      /No se pudieron limpiar equipos de corridas previas: fallo simulado/
    );

    assert.deepEqual(falso.usuariosBorrados(), []);
  });

  it('si falla el borrado de un usuario lanza con su id', async () => {
    const falso = crearClienteFalso(escenarioMixto(), { fallos: ['deleteUser'] });

    await assert.rejects(
      cleanupPreviousRuns(falso.cliente),
      /No se pudo borrar el usuario de prueba previo t1: fallo simulado/
    );
  });

  for (const total of [99, 100, 101, 250]) {
    it(`lee todos los usuarios con ${total} usuarios (paginación de 100)`, async () => {
      const users = Array.from({ length: total }, (_, i) =>
        i % 2 === 0 ? usuario(`t${i}`) : usuario(`r${i}`, `persona${i}@ejemplo.test`)
      );
      users[total - 1] = usuario(`ultimo-${total}`);
      const falso = crearClienteFalso({ users });

      await cleanupPreviousRuns(falso.cliente);

      const esperados = users
        .filter((user) => user.email.endsWith('@convite.test'))
        .map((user) => user.id);
      assert.deepEqual(falso.usuariosBorrados(), esperados);
      assert.ok(falso.usuariosBorrados().includes(`ultimo-${total}`));
      const paginas = falso.llamadas
        .filter((llamada) => llamada.tipo === 'listUsers')
        .map((llamada) => llamada.page);
      assert.deepEqual(
        paginas,
        Array.from({ length: Math.floor(total / 100) + 1 }, (_, i) => i + 1)
      );
    });
  }

  it('con más de 1000 eventos lee todas las páginas y borra los de prueba en lotes', async () => {
    const events = Array.from({ length: 1101 }, (_, i) => ({
      id: `ev-${String(i).padStart(4, '0')}`,
      name: i === 1100 ? 'Evento Ejemplo' : `PRUEBA-masivo-${i}`,
      created_by: i === 1099 ? 'r1' : 't1',
      team_id: null,
    }));
    const falso = crearClienteFalso({
      users: [usuario('t1'), usuario('r1', REAL)],
      events,
    });

    await cleanupPreviousRuns(falso.cliente);

    const borrados = falso.borrados('events');
    assert.equal(borrados.length, 1099);
    assert.ok(borrados.includes('ev-1098'));
    assert.ok(!borrados.includes('ev-1099'));
    assert.ok(!borrados.includes('ev-1100'));
    assert.deepEqual(
      falso.tablas.events.map((fila) => fila.id),
      ['ev-1099', 'ev-1100']
    );
  });
});
