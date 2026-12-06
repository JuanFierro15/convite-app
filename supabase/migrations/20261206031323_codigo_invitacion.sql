-- El código de invitación tiene el formato de private.generate_invitation_code()
-- (10 caracteres sin I, O, 0 ni 1) y no cambia después de creado: get_invitation
-- y set_rsvp solo encuentran códigos con ese formato, y el enlace y el QR que ya
-- se enviaron llevan el código original.

alter table public.invitations
  add constraint invitations_code_format check (code ~ '^[A-HJ-NP-Z2-9]{10}$');

create or replace function private.prevent_invitation_code_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'invitation_code_immutable';
end;
$$;

create trigger invitations_prevent_code_change
  before update of code on public.invitations
  for each row
  when (old.code is distinct from new.code)
  execute function private.prevent_invitation_code_change();

revoke execute on function private.prevent_invitation_code_change() from public;
