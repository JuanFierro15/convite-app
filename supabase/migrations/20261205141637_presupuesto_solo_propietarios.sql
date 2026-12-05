-- El presupuesto total sale de events. Propietarios y ayudantes usan el mismo
-- rol de base de datos y la lectura de events es por fila, así que un ayudante
-- podía leer budget_cop por la API y en el aviso de Realtime de events.
-- event_budgets no se publica en Realtime, como las demás tablas de dinero.

create table public.event_budgets (
  event_id uuid primary key references public.events (id) on delete cascade,
  budget_cop bigint not null,
  constraint event_budgets_budget_cop_non_negative check (budget_cop >= 0)
);

alter table public.event_budgets enable row level security;

create policy "Owners can view event budgets"
  on public.event_budgets for select
  to authenticated
  using (private.is_event_member(event_id, array['owner']));

create policy "Owners can create event budgets"
  on public.event_budgets for insert
  to authenticated
  with check (private.is_event_member(event_id, array['owner']));

create policy "Owners can update event budgets"
  on public.event_budgets for update
  to authenticated
  using (private.is_event_member(event_id, array['owner']))
  with check (private.is_event_member(event_id, array['owner']));

create policy "Owners can delete event budgets"
  on public.event_budgets for delete
  to authenticated
  using (private.is_event_member(event_id, array['owner']));

create trigger event_budgets_prevent_event_change
  before update of event_id on public.event_budgets
  for each row
  when (old.event_id is distinct from new.event_id)
  execute function private.prevent_event_id_change();

revoke all on table public.event_budgets from anon, authenticated;
grant select, insert, delete on table public.event_budgets to authenticated;
-- El upsert de PostgREST vuelve a escribir event_id en el "on conflict do update".
grant update (event_id, budget_cop) on public.event_budgets to authenticated;

insert into public.event_budgets (event_id, budget_cop)
select id, budget_cop
from public.events
where budget_cop is not null;

alter table public.events drop column budget_cop;
