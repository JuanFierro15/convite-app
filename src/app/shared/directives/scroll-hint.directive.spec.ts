import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ScrollHintDirective } from './scroll-hint.directive';

@Component({
  standalone: true,
  imports: [ScrollHintDirective],
  template: '<div appScrollHint><span>uno</span></div>',
})
class HostComponent {}

describe('ScrollHintDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let element: HTMLElement;
  let resizeCallbacks: (() => void)[];
  let disconnectResize: ReturnType<typeof vi.fn>;

  function measure(scrollLeft: number, clientWidth = 200, scrollWidth = 300): void {
    Object.defineProperty(element, 'scrollLeft', { configurable: true, value: scrollLeft });
    Object.defineProperty(element, 'clientWidth', { configurable: true, value: clientWidth });
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: scrollWidth });
  }

  function hints(): { start: boolean; end: boolean } {
    return {
      start: element.classList.contains('scroll-hint--start'),
      end: element.classList.contains('scroll-hint--end'),
    };
  }

  function scroll(): void {
    element.dispatchEvent(new Event('scroll'));
  }

  beforeEach(async () => {
    resizeCallbacks = [];
    disconnectResize = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resizeCallbacks.push(callback);
        }
        observe(): void {}
        unobserve(): void {}
        disconnect = disconnectResize;
      },
    );
    fixture = TestBed.createComponent(HostComponent);
    element = (fixture.nativeElement as HTMLElement).querySelector('div')!;
    measure(0);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('marca solo el final al iniciar', () => {
    expect(hints()).toEqual({ start: false, end: true });
  });

  it.each([
    [1, false, true],
    [2, true, true],
    [50, true, true],
    [99, true, true],
    [100, true, false],
  ])('con scrollLeft %i marca inicio=%s y final=%s', (scrollLeft, start, end) => {
    measure(scrollLeft);
    scroll();

    expect(hints()).toEqual({ start, end });
  });

  it('quita las dos clases cuando todo cabe', () => {
    measure(50);
    scroll();
    measure(0, 300, 300);
    scroll();

    expect(hints()).toEqual({ start: false, end: false });
  });

  it('recalcula cuando cambia el tamaño', () => {
    measure(0, 300, 300);
    resizeCallbacks.forEach((callback) => callback());

    expect(hints()).toEqual({ start: false, end: false });
  });

  it.each([
    ['se agrega un hijo', (host: HTMLElement) => host.appendChild(document.createElement('span'))],
    [
      'cambia un texto interno',
      (host: HTMLElement) => ((host.querySelector('span')!.firstChild as Text).data = 'dos'),
    ],
  ])('recalcula cuando %s', async (_caso, mutate) => {
    measure(50);
    mutate(element);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(hints()).toEqual({ start: true, end: true });
  });

  it('al destruirse deja de escuchar y desconecta los observadores', async () => {
    const disconnectMutation = vi.spyOn(MutationObserver.prototype, 'disconnect');
    fixture.destroy();
    measure(50);
    scroll();
    element.appendChild(document.createElement('span'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(hints()).toEqual({ start: false, end: true });
    expect(disconnectResize).toHaveBeenCalled();
    expect(disconnectMutation).toHaveBeenCalled();
    disconnectMutation.mockRestore();
  });
});
