alter table public.invitations
  add column reminder_sent_at timestamptz;

comment on column public.invitations.reminder_sent_at is
  'Primera vez que se abrió el chat de WhatsApp con el recordatorio del evento desde la app.';
