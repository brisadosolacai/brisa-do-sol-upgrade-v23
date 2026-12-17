-- Brisa do Sol Açaí — Sessões seguras do painel do lojista
-- Aplicar DEPOIS de schema.sql e finance_upgrade.sql.
-- Não altera contas, pedidos, despesas ou custos existentes.
-- A autenticação do cliente permanece por telefone/WhatsApp, conforme a decisão do projeto.
-- O PIN do lojista é migrado para hash bcrypt; o valor em texto é apagado.

begin;

create extension if not exists pgcrypto with schema extensions;

alter table public.store_settings
  add column if not exists admin_pin_hash text,
  alter column admin_pin set default '';

update public.store_settings
set admin_pin_hash = extensions.crypt(admin_pin, extensions.gen_salt('bf', 12)),
    admin_pin = '',
    updated_at = now()
where id = 1
  and coalesce(admin_pin_hash, '') = '';

create table if not exists public.brisa_admin_sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
alter table public.brisa_admin_sessions enable row level security;
revoke all on public.brisa_admin_sessions from public, anon, authenticated;

create table if not exists public.brisa_admin_login_limits (
  client_key text primary key,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.brisa_admin_login_limits enable row level security;
revoke all on public.brisa_admin_login_limits from public, anon, authenticated;

create or replace function public._brisa_admin_session_valid(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.brisa_admin_sessions s
    where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
      and s.revoked_at is null
      and s.expires_at > now()
  );
$$;
revoke all on function public._brisa_admin_session_valid(text) from public, anon, authenticated;

create or replace function public.brisa_admin_login(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_headers jsonb;
  v_client text;
  v_attempts integer;
  v_locked_until timestamptz;
  v_token text;
begin
  v_headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_client := left(coalesce(nullif(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1), ''), 'unknown'), 64);

  insert into public.brisa_admin_login_limits (client_key)
  values (v_client)
  on conflict (client_key) do nothing;

  select failed_attempts, locked_until
    into v_attempts, v_locked_until
  from public.brisa_admin_login_limits
  where client_key = v_client
  for update;

  if v_locked_until is not null and v_locked_until > now() then
    return jsonb_build_object('authorized', false, 'error', 'Muitas tentativas. Aguarde 15 minutos.');
  end if;

  select admin_pin_hash into v_hash
  from public.store_settings
  where id = 1;

  if coalesce(v_hash, '') = ''
     or extensions.crypt(coalesce(p_pin, ''), v_hash) <> v_hash then
    update public.brisa_admin_login_limits
    set failed_attempts = case when locked_until is not null and locked_until <= now() then 1 else failed_attempts + 1 end,
        locked_until = case
          when (case when locked_until is not null and locked_until <= now() then 1 else failed_attempts + 1 end) >= 5
            then now() + interval '15 minutes'
          else null
        end,
        updated_at = now()
    where client_key = v_client;
    return jsonb_build_object('authorized', false, 'error', 'PIN do lojista incorreto.');
  end if;

  update public.brisa_admin_login_limits
  set failed_attempts = 0, locked_until = null, updated_at = now()
  where client_key = v_client;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.brisa_admin_sessions (token_hash, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + interval '8 hours');

  return jsonb_build_object('authorized', true, 'token', v_token, 'expiresIn', 28800);
end;
$$;

create or replace function public.brisa_admin_logout(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.brisa_admin_sessions
  set revoked_at = now()
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and revoked_at is null;
  return jsonb_build_object('ok', true);
end;
$$;

drop function if exists public.brisa_admin_overview(text);
create function public.brisa_admin_overview(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_orders jsonb;
  v_accounts jsonb;
begin
  if not public._brisa_admin_session_valid(p_token) then
    return jsonb_build_object('authorized', false, 'error', 'Sessão do lojista expirada. Entre novamente.');
  end if;
  select coalesce(jsonb_agg(public._brisa_order_json(o) order by o.created_at desc), '[]'::jsonb)
    into v_orders from public.orders o;
  select coalesce(jsonb_agg(public._brisa_account_json(a) order by a.created_at desc), '[]'::jsonb)
    into v_accounts from public.accounts a;
  update public.brisa_admin_sessions
    set expires_at = now() + interval '8 hours'
    where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
      and revoked_at is null;
  return jsonb_build_object('authorized', true, 'orders', v_orders, 'accounts', v_accounts);
end;
$$;

drop function if exists public.brisa_admin_update_order_status(text, text, text);
create function public.brisa_admin_update_order_status(p_token text, p_order_id text, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_order public.orders;
begin
  if not public._brisa_admin_session_valid(p_token) then
    return jsonb_build_object('ok', false, 'error', 'Sessão do lojista expirada.');
  end if;
  if p_status not in ('enviado', 'preparando', 'saiu', 'concluido', 'cancelado') then
    return jsonb_build_object('ok', false, 'error', 'Status inválido.');
  end if;
  update public.orders set status = p_status, updated_at = now()
  where id = p_order_id returning * into v_order;
  if not found then return jsonb_build_object('ok', false, 'error', 'Pedido não encontrado.'); end if;
  return jsonb_build_object('ok', true, 'order', public._brisa_order_json(v_order));
end;
$$;

drop function if exists public.brisa_admin_delete_order(text, text);
create function public.brisa_admin_delete_order(p_token text, p_order_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public._brisa_admin_session_valid(p_token) then
    return jsonb_build_object('ok', false, 'error', 'Sessão do lojista expirada.');
  end if;
  delete from public.orders where id = p_order_id;
  return jsonb_build_object('ok', true, 'id', p_order_id);
end;
$$;

drop function if exists public.brisa_admin_change_pin(text, text);
create function public.brisa_admin_change_pin(p_token text, p_current_pin text, p_new_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_hash text; v_next text := btrim(coalesce(p_new_pin, ''));
begin
  if not public._brisa_admin_session_valid(p_token) then
    return jsonb_build_object('ok', false, 'error', 'Sessão do lojista expirada.');
  end if;
  if v_next !~ '^[0-9]{6,12}$' then
    return jsonb_build_object('ok', false, 'error', 'Use um PIN numérico de 6 a 12 dígitos.');
  end if;
  select admin_pin_hash into v_hash from public.store_settings where id = 1;
  if coalesce(v_hash, '') = '' or extensions.crypt(coalesce(p_current_pin, ''), v_hash) <> v_hash then
    return jsonb_build_object('ok', false, 'error', 'PIN atual incorreto.');
  end if;
  update public.store_settings
    set admin_pin_hash = extensions.crypt(v_next, extensions.gen_salt('bf', 12)),
        admin_pin = '',
        updated_at = now()
    where id = 1;
  update public.brisa_admin_sessions
    set revoked_at = now()
    where revoked_at is null
      and token_hash <> encode(extensions.digest(p_token, 'sha256'), 'hex');
  return jsonb_build_object('ok', true);
end;
$$;

drop function if exists public.brisa_admin_get_finance(text);
create function public.brisa_admin_get_finance(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_expenses jsonb; v_costs jsonb;
begin
  if not public._brisa_admin_session_valid(p_token) then
    return jsonb_build_object('authorized', false, 'error', 'Sessão do lojista expirada.');
  end if;
  select coalesce(jsonb_agg(public._brisa_expense_json(e) order by e.expense_date desc, e.created_at desc), '[]'::jsonb)
    into v_expenses from public.supply_expenses e;
  select coalesce(costs, '{}'::jsonb) into v_costs from public.supply_catalog_costs where id = 1;
  return jsonb_build_object('authorized', true, 'expenses', v_expenses, 'supplyCosts', coalesce(v_costs, '{}'::jsonb));
end;
$$;

drop function if exists public.brisa_admin_save_expense(text, jsonb);
create function public.brisa_admin_save_expense(p_token text, p_expense jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_id text; v_row public.supply_expenses;
begin
  if not public._brisa_admin_session_valid(p_token) then
    return jsonb_build_object('ok', false, 'error', 'Sessão do lojista expirada.');
  end if;
  v_id := coalesce(nullif(btrim(p_expense->>'id'), ''), 'EXP-' || extract(epoch from now())::bigint::text);
  insert into public.supply_expenses (
    id, expense_date, category, supply_id, item_name, qty, unit,
    unit_price, total_cost, supplier, payment, notes, created_at, updated_at
  ) values (
    v_id,
    coalesce(nullif(btrim(p_expense->>'date'), '')::date, current_date),
    coalesce(nullif(btrim(p_expense->>'category'), ''), 'operacional'),
    coalesce(btrim(p_expense->>'supplyId'), ''),
    btrim(coalesce(p_expense->>'itemName', '')),
    greatest(0.01, coalesce((p_expense->>'qty')::numeric, 1)),
    coalesce(nullif(btrim(p_expense->>'unit'), ''), 'un'),
    coalesce((p_expense->>'unitPrice')::numeric, 0),
    coalesce((p_expense->>'totalCost')::numeric, 0),
    coalesce(btrim(p_expense->>'supplier'), ''),
    coalesce(nullif(btrim(p_expense->>'payment'), ''), 'Pix'),
    coalesce(btrim(p_expense->>'notes'), ''),
    now(), now()
  )
  on conflict (id) do update set
    expense_date = excluded.expense_date, category = excluded.category,
    supply_id = excluded.supply_id, item_name = excluded.item_name,
    qty = excluded.qty, unit = excluded.unit, unit_price = excluded.unit_price,
    total_cost = excluded.total_cost, supplier = excluded.supplier,
    payment = excluded.payment, notes = excluded.notes, updated_at = now()
  returning * into v_row;
  return jsonb_build_object('ok', true, 'expense', public._brisa_expense_json(v_row));
end;
$$;

drop function if exists public.brisa_admin_delete_expense(text, text);
create function public.brisa_admin_delete_expense(p_token text, p_expense_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public._brisa_admin_session_valid(p_token) then
    return jsonb_build_object('ok', false, 'error', 'Sessão do lojista expirada.');
  end if;
  delete from public.supply_expenses where id = p_expense_id;
  return jsonb_build_object('ok', true, 'id', p_expense_id);
end;
$$;

drop function if exists public.brisa_admin_save_supply_costs(text, jsonb);
create function public.brisa_admin_save_supply_costs(p_token text, p_costs jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public._brisa_admin_session_valid(p_token) then
    return jsonb_build_object('ok', false, 'error', 'Sessão do lojista expirada.');
  end if;
  insert into public.supply_catalog_costs (id, costs, updated_at)
  values (1, coalesce(p_costs, '{}'::jsonb), now())
  on conflict (id) do update set costs = excluded.costs, updated_at = now();
  return jsonb_build_object('ok', true, 'supplyCosts', coalesce(p_costs, '{}'::jsonb));
end;
$$;

-- Funções administrativas só podem ser chamadas com sessão opaca válida.
revoke all on function public.brisa_admin_login(text) from public;
grant execute on function public.brisa_admin_login(text) to anon, authenticated;
revoke all on function public.brisa_admin_logout(text) from public;
grant execute on function public.brisa_admin_logout(text) to anon, authenticated;

revoke all on function public.brisa_admin_overview(text) from public;
grant execute on function public.brisa_admin_overview(text) to anon, authenticated;
revoke all on function public.brisa_admin_update_order_status(text, text, text) from public;
grant execute on function public.brisa_admin_update_order_status(text, text, text) to anon, authenticated;
revoke all on function public.brisa_admin_delete_order(text, text) from public;
grant execute on function public.brisa_admin_delete_order(text, text) to anon, authenticated;
revoke all on function public.brisa_admin_change_pin(text, text, text) from public;
grant execute on function public.brisa_admin_change_pin(text, text, text) to anon, authenticated;
revoke all on function public.brisa_admin_get_finance(text) from public;
grant execute on function public.brisa_admin_get_finance(text) to anon, authenticated;
revoke all on function public.brisa_admin_save_expense(text, jsonb) from public;
grant execute on function public.brisa_admin_save_expense(text, jsonb) to anon, authenticated;
revoke all on function public.brisa_admin_delete_expense(text, text) from public;
grant execute on function public.brisa_admin_delete_expense(text, text) to anon, authenticated;
revoke all on function public.brisa_admin_save_supply_costs(text, jsonb) from public;
grant execute on function public.brisa_admin_save_supply_costs(text, jsonb) to anon, authenticated;

-- Verificação pós-aplicação:
-- select proname, pg_get_function_identity_arguments(oid), prosecdef from pg_proc
-- where pronamespace = 'public'::regnamespace and proname like 'brisa_admin_%';
-- Não deve existir nenhuma função administrativa que receba p_pin como credencial.

commit;
