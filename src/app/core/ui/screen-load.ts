import { WritableSignal, signal } from '@angular/core';

const GENERIC_LOAD_ERROR = 'No pudimos cargar la información.';

export type ScreenLoadOutcome = 'applied' | 'stale' | 'failed';

export interface ScreenLoadRun<T> {
  fetch: () => Promise<T>;
  apply: (value: T) => void;
  errorMessage: (err: unknown) => string;
  onReloadError: (message: string, err: unknown) => void | Promise<void>;
}

export class ScreenLoad {
  readonly loading: WritableSignal<boolean> = signal(true);
  readonly error: WritableSignal<string | null> = signal<string | null>(null);

  private counter = 0;
  private loadedOnce = false;
  private inFlight = false;

  get hasLoadedOnce(): boolean {
    return this.loadedOnce;
  }

  get busy(): boolean {
    return this.inFlight;
  }

  reset(): void {
    this.counter += 1;
    this.loadedOnce = false;
    this.inFlight = false;
    this.loading.set(true);
    this.error.set(null);
  }

  async run<T>(options: ScreenLoadRun<T>): Promise<ScreenLoadOutcome> {
    this.counter += 1;
    const ticket = this.counter;
    this.inFlight = true;

    if (!this.loadedOnce) {
      this.loading.set(true);
      this.error.set(null);
    }

    let outcome: ScreenLoadOutcome;
    try {
      const value = await options.fetch();
      if (ticket !== this.counter) {
        return 'stale';
      }
      options.apply(value);
      this.loadedOnce = true;
      this.error.set(null);
      outcome = 'applied';
    } catch (err) {
      if (ticket !== this.counter) {
        return 'stale';
      }
      outcome = 'failed';
      let message: string;
      try {
        message = options.errorMessage(err);
      } catch {
        // Sin mensaje propio, la primera carga fallida no puede quedar sin datos y sin error.
        message = GENERIC_LOAD_ERROR;
      }
      if (!this.loadedOnce) {
        this.error.set(message);
      } else {
        this.error.set(null);
        try {
          await options.onReloadError(message, err);
        } catch {
          // run nunca lanza: si el aviso falla, la pantalla conserva sus datos.
        }
      }
    }

    if (ticket === this.counter) {
      this.loading.set(false);
      this.inFlight = false;
    }
    return outcome;
  }
}
