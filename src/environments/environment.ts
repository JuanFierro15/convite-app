export const environment = {
  production: false,
  supabaseUrl: 'https://qyxcmmqzrdpwtcqdbnka.supabase.co',
  // La clave publishable es pública por diseño; la seguridad la imponen las políticas RLS.
  supabasePublishableKey: 'sb_publishable_0qgcAgslDIWDvQl6FMpobQ_JeK6YVI7',
  guestBaseUrl: 'http://localhost:8100',
  // Aclaración junto al código y el enlace del invitado. Nulo: no se muestra nada.
  guestLinkNote: null as string | null,
};
