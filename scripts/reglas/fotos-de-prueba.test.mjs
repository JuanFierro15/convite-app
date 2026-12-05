import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { removeTestPhotoFiles } from './helpers.mjs';

const EVENT_ID = 'evento-ejemplo';

function nombres(cantidad) {
  return Array.from({ length: cantidad }, (_, i) => `foto-${i}.jpg`);
}

// Pagina sobre el estado actual, como Storage: lo borrado desplaza al resto.
function crearClienteFalso(
  entradas,
  { fallarList, lanzarList, fallarRemove, lanzarRemove } = {}
) {
  const archivos = entradas.map((entrada) =>
    typeof entrada === 'string' ? { name: entrada } : entrada
  );
  const llamadas = [];
  let listados = 0;
  let borrados = 0;

  const bucket = {
    async list(prefijo, { limit, offset }) {
      listados += 1;
      llamadas.push({ tipo: 'list', prefijo, limit, offset });
      if (listados === lanzarList) {
        throw new TypeError('fetch failed');
      }
      if (listados === fallarList) {
        return { data: null, error: { message: 'fallo de listado' } };
      }
      return { data: archivos.slice(offset, offset + limit), error: null };
    },
    async remove(paths) {
      borrados += 1;
      llamadas.push({ tipo: 'remove', paths: [...paths] });
      if (borrados === lanzarRemove) {
        throw new TypeError('fetch failed');
      }
      if (borrados === fallarRemove) {
        return { data: null, error: { message: 'fallo de borrado' } };
      }
      for (const path of paths) {
        const indice = archivos.findIndex(
          (archivo) => `${EVENT_ID}/${archivo.name}` === path
        );
        if (indice !== -1) {
          archivos.splice(indice, 1);
        }
      }
      return { data: [], error: null };
    },
  };

  return {
    cliente: {
      storage: {
        from(nombre) {
          assert.equal(nombre, 'event-photos');
          return bucket;
        },
      },
    },
    archivos,
    llamadas,
    borrados: () => llamadas.filter((llamada) => llamada.tipo === 'remove'),
    listados: () => llamadas.filter((llamada) => llamada.tipo === 'list'),
  };
}

describe('removeTestPhotoFiles', () => {
  for (const cantidad of [1, 99, 100, 101, 200, 250]) {
    it(`removeTestPhotoFiles deja vacía una carpeta con ${cantidad} archivos`, async () => {
      const falso = crearClienteFalso(nombres(cantidad));

      const resultado = await removeTestPhotoFiles(falso.cliente, EVENT_ID);

      assert.equal(resultado, undefined);
      assert.deepEqual(falso.archivos, []);
      assert.deepEqual(
        falso.borrados().flatMap((llamada) => llamada.paths),
        nombres(cantidad).map((nombre) => `${EVENT_ID}/${nombre}`)
      );
    });
  }

  it('removeTestPhotoFiles no llama a remove con la carpeta vacía', async () => {
    const falso = crearClienteFalso([]);

    await removeTestPhotoFiles(falso.cliente, EVENT_ID);

    assert.equal(falso.borrados().length, 0);
  });

  it('removeTestPhotoFiles lista todo antes de borrar en lotes de 100', async () => {
    const falso = crearClienteFalso(nombres(250));

    await removeTestPhotoFiles(falso.cliente, EVENT_ID);

    assert.deepEqual(
      falso.llamadas.map((llamada) => llamada.tipo),
      ['list', 'list', 'list', 'remove', 'remove', 'remove']
    );
    assert.deepEqual(
      falso.listados().map(({ prefijo, limit, offset }) => [prefijo, limit, offset]),
      [
        [EVENT_ID, 100, 0],
        [EVENT_ID, 100, 100],
        [EVENT_ID, 100, 200],
      ]
    );
    assert.deepEqual(
      falso.borrados().map((llamada) => llamada.paths.length),
      [100, 100, 50]
    );
  });

  it('removeTestPhotoFiles ignora el marcador de carpeta y las entradas sin nombre', async () => {
    const especiales = [
      { name: '.emptyFolderPlaceholder' },
      { name: '' },
      { name: null },
      {},
    ];
    const falso = crearClienteFalso([
      ...especiales,
      ...nombres(120),
      ...especiales,
    ]);

    await removeTestPhotoFiles(falso.cliente, EVENT_ID);

    assert.deepEqual(
      falso.borrados().flatMap((llamada) => llamada.paths),
      nombres(120).map((nombre) => `${EVENT_ID}/${nombre}`)
    );
  });

  it('removeTestPhotoFiles no llama a remove si solo hay entradas ignoradas', async () => {
    const falso = crearClienteFalso(['.emptyFolderPlaceholder', '']);

    await removeTestPhotoFiles(falso.cliente, EVENT_ID);

    assert.equal(falso.borrados().length, 0);
  });

  for (const pagina of [1, 2, 3]) {
    for (const opcion of ['fallarList', 'lanzarList']) {
      it(`removeTestPhotoFiles no borra nada con ${opcion} en la página ${pagina}`, async () => {
        const falso = crearClienteFalso(nombres(250), { [opcion]: pagina });

        await removeTestPhotoFiles(falso.cliente, EVENT_ID);

        assert.equal(falso.listados().length, pagina);
        assert.equal(falso.borrados().length, 0);
        assert.equal(falso.archivos.length, 250);
      });
    }
  }

  for (const opcion of ['fallarRemove', 'lanzarRemove']) {
    for (const lote of [1, 2, 3]) {
      it(`removeTestPhotoFiles sigue con los demás lotes con ${opcion} en el lote ${lote}`, async () => {
        const falso = crearClienteFalso(nombres(250), { [opcion]: lote });

        await removeTestPhotoFiles(falso.cliente, EVENT_ID);

        assert.equal(falso.borrados().length, 3);
        assert.deepEqual(
          falso.archivos.map((archivo) => archivo.name),
          nombres(250).slice((lote - 1) * 100, lote * 100)
        );
      });
    }
  }

  it('removeTestPhotoFiles se puede repetir sin volver a borrar', async () => {
    const falso = crearClienteFalso(nombres(101));

    await removeTestPhotoFiles(falso.cliente, EVENT_ID);
    await removeTestPhotoFiles(falso.cliente, EVENT_ID);

    assert.deepEqual(falso.archivos, []);
    assert.equal(falso.borrados().length, 2);
  });

  it('removeTestPhotoFiles no hace nada sin adminClient o sin eventId', async () => {
    const falso = crearClienteFalso(nombres(2));

    for (const vacio of [undefined, null, '']) {
      await removeTestPhotoFiles(falso.cliente, vacio);
      await removeTestPhotoFiles(vacio, EVENT_ID);
    }

    assert.deepEqual(falso.llamadas, []);
    assert.equal(falso.archivos.length, 2);
  });
});
