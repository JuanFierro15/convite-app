import { DEMO_ORIGIN } from '../identity';

export const environment = {
  production: true,
  supabaseUrl: DEMO_ORIGIN,
  supabasePublishableKey: 'clave-de-mentira-de-la-demo',
  // Los enlaces de invitado abren esta misma demo, en la dirección donde esté publicada.
  guestBaseUrl: location.origin,
  guestLinkNote: 'En la demo, este enlace solo abre en este navegador.',
};
