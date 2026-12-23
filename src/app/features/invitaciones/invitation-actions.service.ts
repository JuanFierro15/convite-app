import { Injectable, inject } from '@angular/core';
import { AlertController } from '@ionic/angular';
import {
  EventContextService,
  EventRow,
  InvitationRow,
  InvitationsRepository,
  NoticeService,
  effectiveDeadline,
  invitationMessage,
  reminderMessage,
  toInvitationKind,
  userMessage,
} from '../../core';
import { MessageShareService } from './message-share.service';

type ReminderEventFields = Pick<
  EventRow,
  'name' | 'starts_at' | 'venue_name' | 'venue_address' | 'city' | 'map_url'
>;

@Injectable({ providedIn: 'root' })
export class InvitationActionsService {
  private readonly eventContext = inject(EventContextService);
  private readonly invitationsRepository = inject(InvitationsRepository);
  private readonly alertController = inject(AlertController);
  private readonly notice = inject(NoticeService);
  private readonly messageShare = inject(MessageShareService);

  whatsAppMessage(
    invitation: Pick<InvitationRow, 'group_name' | 'code' | 'kind' | 'batch_id'>,
    event: Pick<EventRow, 'name' | 'starts_at' | 'rsvp_deadline'>,
  ): string {
    return invitationMessage({
      kind: toInvitationKind(invitation.kind),
      groupName: invitation.group_name,
      eventName: event.name,
      startsAt: event.starts_at,
      rsvpDeadline: effectiveDeadline(
        invitation.batch_id,
        this.eventContext.batches(),
        event.rsvp_deadline,
      ),
      link: this.invitationsRepository.guestLink(invitation.code),
    });
  }

  reminderMessage(
    invitation: Pick<InvitationRow, 'group_name' | 'code' | 'kind'>,
    event: ReminderEventFields,
    now = new Date(),
  ): string {
    return reminderMessage({
      kind: toInvitationKind(invitation.kind),
      groupName: invitation.group_name,
      eventName: event.name,
      startsAt: event.starts_at,
      venueName: event.venue_name,
      venueAddress: event.venue_address,
      city: event.city,
      mapUrl: event.map_url,
      link: this.invitationsRepository.guestLink(invitation.code),
      now,
    });
  }

  async shareWhatsApp(
    invitation: Pick<InvitationRow, 'id' | 'group_name' | 'phone' | 'code' | 'kind' | 'batch_id'>,
    event: Pick<EventRow, 'name' | 'starts_at' | 'rsvp_deadline'>,
    options: { notifyMarkFailure?: boolean; toastAnchor?: string } = {},
  ): Promise<{ opened: boolean; marked: boolean }> {
    const message = this.whatsAppMessage(invitation, event);
    return this.shareMessage(
      invitation.phone,
      event.name,
      message,
      () => this.markSent(invitation.id),
      'Se abrió WhatsApp, pero no pudimos marcar la invitación como enviada.',
      options,
    );
  }

  async shareReminder(
    invitation: Pick<InvitationRow, 'id' | 'group_name' | 'phone' | 'code' | 'kind'>,
    event: ReminderEventFields,
    options: { notifyMarkFailure?: boolean; toastAnchor?: string } = {},
  ): Promise<{ opened: boolean; marked: boolean }> {
    const message = this.reminderMessage(invitation, event);
    return this.shareMessage(
      invitation.phone,
      event.name,
      message,
      () => this.markReminderSent(invitation.id),
      'Se abrió WhatsApp, pero no pudimos marcar el recordatorio como enviado.',
      options,
    );
  }

  private async shareMessage(
    phone: string | null,
    eventName: string,
    message: string,
    markFn: () => Promise<boolean>,
    markFailureMessage: string,
    options: { notifyMarkFailure?: boolean; toastAnchor?: string } = {},
  ): Promise<{ opened: boolean; marked: boolean }> {
    const notifyMarkFailure = options.notifyMarkFailure ?? true;
    const toastAnchor = options.toastAnchor;

    if (!(await this.messageShare.deliver(phone, eventName, message, toastAnchor))) {
      return { opened: false, marked: false };
    }

    const marked = await markFn();
    if (!marked && notifyMarkFailure) {
      await this.showToast(markFailureMessage, 'warning', toastAnchor);
    }
    return { opened: true, marked };
  }

  async markSent(invitationId: string): Promise<boolean> {
    try {
      await this.invitationsRepository.markWhatsAppSent(invitationId);
      return true;
    } catch {
      return false;
    }
  }

  async markReminderSent(invitationId: string): Promise<boolean> {
    try {
      await this.invitationsRepository.markReminderSent(invitationId);
      return true;
    } catch {
      return false;
    }
  }

  async confirmDelete(
    invitation: Pick<InvitationRow, 'id' | 'group_name'>,
    onDeleting?: () => void,
  ): Promise<boolean> {
    const alert = await this.alertController.create({
      header: 'Borrar invitación',
      message: `¿Borrar la invitación de ${invitation.group_name}? Esta acción no se puede deshacer.`,
      buttons: [
        {
          text: 'Cancelar',
          role: 'cancel',
        },
        {
          text: 'Borrar',
          role: 'destructive',
        },
      ],
    });

    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'destructive') {
      return false;
    }

    onDeleting?.();
    try {
      await this.invitationsRepository.remove(invitation.id);
      return true;
    } catch (err) {
      await this.showError(err);
      return false;
    }
  }

  async showError(err: unknown, positionAnchor?: string): Promise<void> {
    const message = userMessage(err, 'No pudimos completar la acción. Inténtalo de nuevo.');
    await this.showToast(message, 'danger', positionAnchor);
  }

  async showToast(
    message: string,
    color: 'primary' | 'success' | 'warning' | 'danger' = 'primary',
    positionAnchor?: string,
  ): Promise<void> {
    await this.notice.show(message, color, positionAnchor ? { positionAnchor } : undefined);
  }
}
