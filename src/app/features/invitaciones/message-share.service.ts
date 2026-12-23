import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { NoticeService, userMessage, whatsappUrl } from '../../core';

@Injectable({ providedIn: 'root' })
export class MessageShareService {
  private readonly notice = inject(NoticeService);

  /** Abre WhatsApp o el menú de compartir. Devuelve `false` si se canceló o si solo se copió el texto. */
  async deliver(
    phone: string | null,
    title: string,
    text: string,
    toastAnchor?: string,
  ): Promise<boolean> {
    const url = whatsappUrl(phone, text);
    if (url) {
      window.open(url, '_blank');
      return true;
    }

    if (Capacitor.isNativePlatform()) {
      try {
        await Share.share({ title, text });
        return true;
      } catch {
        // El usuario puede cerrar la hoja de compartir sin elegir una app.
        return false;
      }
    }

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text });
        return true;
      } catch {
        // El navegador lanza AbortError si el usuario cancela el menú de compartir.
        return false;
      }
    }

    const options = { positionAnchor: toastAnchor };
    try {
      await navigator.clipboard.writeText(text);
      await this.notice.show('Copiamos el mensaje para que lo compartas.', 'primary', options);
    } catch (err) {
      const message = userMessage(err, 'No pudimos completar la acción. Inténtalo de nuevo.');
      await this.notice.show(message, 'danger', options);
    }
    return false;
  }
}
