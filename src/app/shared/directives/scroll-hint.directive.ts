import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';

/** Marca con una clase los bordes de un contenedor horizontal que tienen más contenido. */
@Directive({
  selector: '[appScrollHint]',
  standalone: true,
})
export class ScrollHintDirective {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);

    const update = (): void => {
      const { scrollLeft, clientWidth, scrollWidth } = element;
      // El píxel de holgura absorbe las posiciones fraccionarias en pantallas densas.
      element.classList.toggle('scroll-hint--end', scrollLeft + clientWidth <= scrollWidth - 1);
      element.classList.toggle('scroll-hint--start', scrollLeft > 1);
    };

    element.addEventListener('scroll', update, { passive: true });

    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    resizeObserver?.observe(element);

    const mutationObserver = new MutationObserver(update);
    mutationObserver.observe(element, { childList: true, subtree: true, characterData: true });

    afterNextRender(update);

    destroyRef.onDestroy(() => {
      element.removeEventListener('scroll', update);
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
    });
  }
}
