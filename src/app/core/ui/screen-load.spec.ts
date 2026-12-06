import { ScreenLoad, ScreenLoadOutcome, ScreenLoadRun } from './screen-load';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('ScreenLoad', () => {
  let load: ScreenLoad;
  let applied: string[];
  let reloadErrors: { message: string; err: unknown }[];

  function options(fetch: () => Promise<string>): ScreenLoadRun<string> {
    return {
      fetch,
      apply: (value) => applied.push(value),
      errorMessage: (err) => `Mensaje: ${(err as Error).message}`,
      onReloadError: (message, err) => {
        reloadErrors.push({ message, err });
      },
    };
  }

  async function firstGoodLoad(): Promise<void> {
    const outcome = await load.run(options(() => Promise.resolve('inicial')));
    expect(outcome).toBe('applied');
    applied.length = 0;
  }

  beforeEach(() => {
    load = new ScreenLoad();
    applied = [];
    reloadErrors = [];
  });

  it('starts with loading true, error null, no first load and busy false', () => {
    expect(load.loading()).toBe(true);
    expect(load.error()).toBeNull();
    expect(load.hasLoadedOnce).toBe(false);
    expect(load.busy).toBe(false);
  });

  it('C1: applies only the second run when the responses arrive in reverse order', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const outcome1 = load.run(options(() => first.promise));
    const outcome2 = load.run(options(() => second.promise));

    second.resolve('segundo');
    expect(await outcome2).toBe('applied');
    first.resolve('primero');
    expect(await outcome1).toBe('stale');

    expect(applied).toEqual(['segundo']);
  });

  it('C2: a stale run that fails does not set error nor call onReloadError', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const outcome1 = load.run(options(() => first.promise));
    const outcome2 = load.run(options(() => second.promise));

    second.resolve('segundo');
    await outcome2;
    first.reject(new Error('viejo'));

    expect(await outcome1).toBe('stale');
    expect(load.error()).toBeNull();
    expect(reloadErrors).toEqual([]);
    expect(applied).toEqual(['segundo']);
  });

  it('C2: a stale run that fails before the newest one resolves does not touch error or loading', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const outcome1 = load.run(options(() => first.promise));
    const outcome2 = load.run(options(() => second.promise));

    first.reject(new Error('viejo'));
    expect(await outcome1).toBe('stale');
    expect(load.error()).toBeNull();
    expect(load.loading()).toBe(true);
    expect(reloadErrors).toEqual([]);

    second.resolve('segundo');
    expect(await outcome2).toBe('applied');
    expect(load.loading()).toBe(false);
  });

  it('C3: a failed first load sets the exact error message and returns failed', async () => {
    const outcome = await load.run(options(() => Promise.reject(new Error('sin red'))));

    expect(outcome).toBe('failed');
    expect(load.error()).toBe('Mensaje: sin red');
    expect(load.loading()).toBe(false);
    expect(load.hasLoadedOnce).toBe(false);
    expect(reloadErrors).toEqual([]);
    expect(applied).toEqual([]);
  });

  it('C3: a failed reload calls onReloadError once, keeps error null and does not apply', async () => {
    await firstGoodLoad();
    const original = new Error('sin red');

    const outcome = await load.run(options(() => Promise.reject(original)));

    expect(outcome).toBe('failed');
    expect(reloadErrors).toHaveLength(1);
    expect(reloadErrors[0].message).toBe('Mensaje: sin red');
    expect(reloadErrors[0].err).toBe(original);
    expect(load.error()).toBeNull();
    expect(applied).toEqual([]);
    expect(load.hasLoadedOnce).toBe(true);
    expect(load.loading()).toBe(false);
  });

  it('C3: when apply throws on the first load, it fails with the error on screen', async () => {
    const outcome = await load.run({
      ...options(() => Promise.resolve('dato')),
      apply: () => {
        throw new Error('apply roto');
      },
    });

    expect(outcome).toBe('failed');
    expect(load.error()).toBe('Mensaje: apply roto');
    expect(load.hasLoadedOnce).toBe(false);
    expect(load.loading()).toBe(false);
  });

  it('C3: when apply throws on a reload, it fails through onReloadError', async () => {
    await firstGoodLoad();
    const boom = new Error('apply roto');

    const outcome = await load.run({
      ...options(() => Promise.resolve('dato')),
      apply: () => {
        throw boom;
      },
    });

    expect(outcome).toBe('failed');
    expect(reloadErrors).toHaveLength(1);
    expect(reloadErrors[0].message).toBe('Mensaje: apply roto');
    expect(reloadErrors[0].err).toBe(boom);
    expect(load.error()).toBeNull();
    expect(load.hasLoadedOnce).toBe(true);
  });

  it('C3: a successful load clears a previous error and marks the first load', async () => {
    await load.run(options(() => Promise.reject(new Error('sin red'))));
    expect(load.error()).toBe('Mensaje: sin red');

    const pending = deferred<string>();
    const outcome = load.run(options(() => pending.promise));
    expect(load.error()).toBeNull();
    expect(load.loading()).toBe(true);

    pending.resolve('ok');
    expect(await outcome).toBe('applied');
    expect(load.error()).toBeNull();
    expect(load.hasLoadedOnce).toBe(true);
    expect(applied).toEqual(['ok']);
  });

  it('C3: run never throws even when errorMessage or onReloadError throw', async () => {
    const outcome1 = await load.run({
      ...options(() => Promise.reject(new Error('x'))),
      errorMessage: () => {
        throw new Error('mensaje roto');
      },
    });
    expect(outcome1).toBe('failed');
    expect(load.error()).toBe('No pudimos cargar la información.');
    expect(load.loading()).toBe(false);

    await firstGoodLoad();
    const outcome2 = await load.run({
      ...options(() => Promise.reject(new Error('x'))),
      onReloadError: () => Promise.reject(new Error('aviso roto')),
    });
    expect(outcome2).toBe('failed');
    expect(load.error()).toBeNull();
    expect(load.loading()).toBe(false);
  });

  it('C3: waits for the onReloadError promise before resolving', async () => {
    await firstGoodLoad();
    const notice = deferred<void>();
    let settled = false;

    const outcome = load
      .run({
        ...options(() => Promise.reject(new Error('x'))),
        onReloadError: () => notice.promise,
      })
      .then((value) => {
        settled = true;
        return value;
      });

    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);

    notice.resolve();
    expect(await outcome).toBe('failed');
  });

  it('C4: loading stays true until the newest run finishes', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const outcome1 = load.run(options(() => first.promise));
    const outcome2 = load.run(options(() => second.promise));

    first.resolve('primero');
    await outcome1;
    expect(load.loading()).toBe(true);

    second.resolve('segundo');
    await outcome2;
    expect(load.loading()).toBe(false);
  });

  it('C4: reloads after a good load never set loading to true', async () => {
    await firstGoodLoad();
    expect(load.loading()).toBe(false);

    const reload = deferred<string>();
    const outcome = load.run(options(() => reload.promise));
    expect(load.loading()).toBe(false);

    reload.resolve('nuevo');
    await outcome;
    expect(load.loading()).toBe(false);

    const failing = deferred<string>();
    const failed = load.run(options(() => failing.promise));
    expect(load.loading()).toBe(false);
    failing.reject(new Error('x'));
    await failed;
    expect(load.loading()).toBe(false);
  });

  it('C5: reset makes the in-flight run stale and restarts the screen state', async () => {
    const pending = deferred<string>();
    const outcome = load.run(options(() => pending.promise));

    load.reset();
    expect(load.loading()).toBe(true);
    expect(load.error()).toBeNull();

    pending.resolve('viejo');
    expect(await outcome).toBe('stale');
    expect(applied).toEqual([]);
    expect(load.loading()).toBe(true);
    expect(load.error()).toBeNull();
  });

  it('C5: after reset a failing run shows the error on screen because the first load was forgotten', async () => {
    await firstGoodLoad();
    expect(load.hasLoadedOnce).toBe(true);

    load.reset();
    expect(load.hasLoadedOnce).toBe(false);

    const outcome = await load.run(options(() => Promise.reject(new Error('otro evento'))));

    expect(outcome).toBe('failed');
    expect(load.error()).toBe('Mensaje: otro evento');
    expect(reloadErrors).toEqual([]);
  });

  it('C5: reset also silences a failing in-flight run', async () => {
    await firstGoodLoad();
    const pending = deferred<string>();
    const outcome = load.run(options(() => pending.promise));

    load.reset();
    pending.reject(new Error('viejo'));

    expect(await outcome).toBe('stale');
    expect(reloadErrors).toEqual([]);
    expect(load.error()).toBeNull();
    expect(load.loading()).toBe(true);
  });

  it('C6: three runs answering 3, 1, 2 apply only the third', async () => {
    const d = [deferred<string>(), deferred<string>(), deferred<string>()];
    const outcomes: Promise<ScreenLoadOutcome>[] = d.map((item) =>
      load.run(options(() => item.promise)),
    );

    d[2].resolve('tercero');
    d[0].resolve('primero');
    d[1].resolve('segundo');

    expect(await Promise.all(outcomes)).toEqual(['stale', 'stale', 'applied']);
    expect(applied).toEqual(['tercero']);
  });

  it('C6: three runs answering 1, 2, 3 apply only the third', async () => {
    const d = [deferred<string>(), deferred<string>(), deferred<string>()];
    const outcomes: Promise<ScreenLoadOutcome>[] = d.map((item) =>
      load.run(options(() => item.promise)),
    );

    d[0].resolve('primero');
    d[1].resolve('segundo');
    d[2].resolve('tercero');

    expect(await Promise.all(outcomes)).toEqual(['stale', 'stale', 'applied']);
    expect(applied).toEqual(['tercero']);
  });

  it('C6: a stale run does not mark the first load', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const outcome1 = load.run(options(() => first.promise));
    const outcome2 = load.run(options(() => second.promise));

    first.resolve('primero');
    await outcome1;
    expect(load.hasLoadedOnce).toBe(false);

    second.resolve('segundo');
    await outcome2;
    expect(load.hasLoadedOnce).toBe(true);
  });

  describe('busy', () => {
    it('is true while a run is pending and returns to false on applied or failed', async () => {
      expect(load.busy).toBe(false);

      const first = deferred<string>();
      const outcome1 = load.run(options(() => first.promise));
      expect(load.busy).toBe(true);

      first.resolve('ok');
      expect(await outcome1).toBe('applied');
      expect(load.busy).toBe(false);

      const second = deferred<string>();
      const outcome2 = load.run(options(() => second.promise));
      expect(load.busy).toBe(true);

      second.reject(new Error('fallo en recarga'));
      expect(await outcome2).toBe('failed');
      expect(load.busy).toBe(false);
    });

    it('stays true when an older run finishes stale and returns to false when the newest finishes', async () => {
      const first = deferred<string>();
      const second = deferred<string>();
      const outcome1 = load.run(options(() => first.promise));
      const outcome2 = load.run(options(() => second.promise));
      expect(load.busy).toBe(true);

      first.resolve('viejo');
      expect(await outcome1).toBe('stale');
      expect(load.busy).toBe(true);

      second.resolve('nuevo');
      expect(await outcome2).toBe('applied');
      expect(load.busy).toBe(false);
    });

    it('returns to false when reset() is called and stays false if the stale run settles later', async () => {
      const pending = deferred<string>();
      const outcome = load.run(options(() => pending.promise));
      expect(load.busy).toBe(true);

      load.reset();
      expect(load.busy).toBe(false);

      pending.resolve('viejo');
      expect(await outcome).toBe('stale');
      expect(load.busy).toBe(false);
    });
  });
});
