-- Brisa do Sol — fundação aditiva para autenticação Supabase
-- Etapa preparatória: não revoga RPCs antigas e não muda o fluxo atual do app.
-- Execute somente em ambiente de homologação primeiro.
-- Não apaga nem reescreve contas, pedidos, favoritos ou dados financeiros.

begin;

-- Vincula uma conta existente ao usuário Supabase após OTP verificado.
alter table public.accounts
  add column if not exists auth_user_id uuid references auth.users(id) on delete set null;

create unique index if not exists accounts_auth_user_id_unique
  on public.accounts(auth_user_id)
  where auth_user_id is not null;

-- Administradores são identidades Supabase explicitamente autorizadas.
create table if not exists public.store_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'manager'
    check (role in ('owner', 'manager', 'operator')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.store_admins enable row level security;

-- Nenhuma política de leitura/escrita direta é criada para anon/authenticated.
-- A verificação de administrador é feita por função SECURITY DEFINER.
create or replace function public.brisa_is_store_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.store_admins a
    where a.user_id = auth.uid()
      and a.active = true
  );
$$;

revoke all on function public.brisa_is_store_admin() from public;
grant execute on function public.brisa_is_store_admin() to authenticated;

-- O usuário só pode reivindicar a conta cujo telefone foi verificado pelo OTP.
create or replace function public.brisa_claim_customer_account(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_jwt_phone text := right(regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '\D', '', 'g'), 11);
  v_phone text := left(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 11);
  v_acc public.accounts;
  v_orders jsonb;
begin
  if v_uid is null then
    raise exception 'Autenticação necessária.';
  end if;

  if coalesce((auth.jwt() ->> 'phone_verified')::boolean, false) is not true
     or v_jwt_phone <> v_phone then
    raise exception 'O telefone precisa ser verificado e corresponder à conta.';
  end if;

  update public.accounts
     set auth_user_id = v_uid,
         updated_at = now()
   where phone = v_phone
     and (auth_user_id is null or auth_user_id = v_uid)
   returning * into v_acc;

  if not found then
    raise exception 'Conta não encontrada ou já vinculada a outro usuário.';
  end if;

  select coalesce(
    jsonb_agg(public._brisa_order_json(o) order by o.created_at desc),
    '[]'::jsonb
  )
  into v_orders
  from public.orders o
  where o.phone = v_phone;

  return jsonb_build_object(
    'ok', true,
    'account', public._brisa_account_json(v_acc),
    'orders', v_orders
  );
end;
$$;

revoke all on function public.brisa_claim_customer_account(text) from public;
grant execute on function public.brisa_claim_customer_account(text) to authenticated;

-- Consulta da própria conta: a identidade vem do JWT, não de um telefone informado.
create or replace function public.brisa_get_my_account()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_acc public.accounts;
  v_orders jsonb;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária.';
  end if;

  select * into v_acc
    from public.accounts
   where auth_user_id = auth.uid();

  if not found then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(
    jsonb_agg(public._brisa_order_json(o) order by o.created_at desc),
    '[]'::jsonb
  )
  into v_orders
  from public.orders o
  where o.phone = v_acc.phone;

  return jsonb_build_object(
    'found', true,
    'account', public._brisa_account_json(v_acc),
    'orders', v_orders
  );
end;
$$;

revoke all on function public.brisa_get_my_account() from public;
grant execute on function public.brisa_get_my_account() to authenticated;


-- Bootstrap do primeiro administrador (rode manualmente após o primeiro login OTP):
-- substitua o UUID pelo id do usuário em Authentication > Users.
-- insert into public.store_admins (user_id, role, active)
-- values ('UUID-DO-USUARIO', 'owner', true)
-- on conflict (user_id) do update
-- set role = excluded.role, active = true, updated_at = now();

-- Verificação:
-- select user_id, role, active from public.store_admins;
-- select public.brisa_is_store_admin();


-- ============================================================================
-- RPCs do cliente autenticado: substituem o acesso por telefone informado.
-- O frontend só deve chamar estas funções depois de confirmar o OTP por SMS.
-- ============================================================================

create or replace function public.brisa_register_my_account(
  p_name text,
  p_address text default null,
  p_neighborhood text default null,
  p_reference text default null,
  p_favorites jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text := right(regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '\D', '', 'g'), 11);
  v_name text := btrim(coalesce(p_name, ''));
  v_acc public.accounts;
  v_orders jsonb;
  v_existing boolean := false;
begin
  if v_uid is null then raise exception 'Autenticação necessária.'; end if;
  if coalesce((auth.jwt() ->> 'phone_verified')::boolean, false) is not true then
    raise exception 'Confirme seu telefone por SMS antes de continuar.';
  end if;
  if char_length(v_phone) < 10 then raise exception 'Telefone verificado inválido.'; end if;
  if char_length(v_name) < 2 then raise exception 'Informe seu nome completo.'; end if;

  select exists(select 1 from public.accounts where phone = v_phone) into v_existing;

  insert into public.accounts (
    phone, name, address, neighborhood, reference, favorites, auth_user_id, created_at, updated_at
  )
  values (
    v_phone, v_name, coalesce(btrim(p_address), ''),
    coalesce(btrim(p_neighborhood), ''), coalesce(btrim(p_reference), ''),
    coalesce(p_favorites, '[]'::jsonb), v_uid, now(), now()
  )
  on conflict (phone) do update set
    auth_user_id = v_uid,
    name = excluded.name,
    address = case when p_address is not null then btrim(p_address) else public.accounts.address end,
    neighborhood = case when p_neighborhood is not null then btrim(p_neighborhood) else public.accounts.neighborhood end,
    reference = case when p_reference is not null then btrim(p_reference) else public.accounts.reference end,
    favorites = case when p_favorites is not null then p_favorites else public.accounts.favorites end,
    updated_at = now()
  where public.accounts.auth_user_id is null
     or public.accounts.auth_user_id = v_uid
  returning * into v_acc;

  if not found then
    raise exception 'Esta conta já está vinculada a outro usuário.';
  end if;

  select coalesce(jsonb_agg(public._brisa_order_json(o) order by o.created_at desc), '[]'::jsonb)
    into v_orders
    from public.orders o
   where o.phone = v_phone;

  return jsonb_build_object(
    'account', public._brisa_account_json(v_acc),
    'orders', v_orders,
    'isExisting', v_existing
  );
end;
$$;

create or replace function public.brisa_update_my_favorites(p_favorites jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_acc public.accounts;
  v_favorites jsonb := coalesce(p_favorites, '[]'::jsonb);
begin
  if auth.uid() is null then raise exception 'Autenticação necessária.'; end if;
  update public.accounts
     set favorites = v_favorites, updated_at = now()
   where auth_user_id = auth.uid()
   returning * into v_acc;
  if not found then raise exception 'Conta do cliente não encontrada.'; end if;
  return jsonb_build_object('ok', true, 'favorites', v_favorites);
end;
$$;

create or replace function public.brisa_create_my_order(
  p_customer_name text,
  p_mode text,
  p_address text,
  p_neighborhood text,
  p_reference text,
  p_payment text,
  p_change_for text,
  p_notes text,
  p_save_address boolean,
  p_items jsonb,
  p_subtotal numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_acc public.accounts;
  v_order public.orders;
  v_order_id text;
  v_name text := btrim(coalesce(p_customer_name, ''));
  v_mode text := case when p_mode = 'retirada' then 'retirada' else 'delivery' end;
  v_orders jsonb;
begin
  if auth.uid() is null then raise exception 'Autenticação necessária.'; end if;
  select * into v_acc from public.accounts where auth_user_id = auth.uid() for update;
  if not found then raise exception 'Entre na sua conta antes de finalizar o pedido.'; end if;
  if char_length(v_name) < 2 then raise exception 'Informe seu nome para registrar o pedido.'; end if;
  if v_mode = 'delivery' and char_length(btrim(coalesce(p_address, ''))) = 0 then
    raise exception 'Informe o endereço completo para o Delivery.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Seu carrinho está vazio.';
  end if;

  update public.accounts
     set name = v_name,
         address = case when p_save_address and btrim(coalesce(p_address, '')) <> '' then btrim(p_address) else address end,
         neighborhood = case when p_save_address and btrim(coalesce(p_neighborhood, '')) <> '' then btrim(p_neighborhood) else neighborhood end,
         reference = case when p_save_address and btrim(coalesce(p_reference, '')) <> '' then btrim(p_reference) else reference end,
         updated_at = now()
   where auth_user_id = auth.uid()
   returning * into v_acc;

  v_order_id := 'BS-' || nextval('public.brisa_order_seq')::text;
  insert into public.orders (
    id, phone, customer_name, mode, address, neighborhood, reference,
    payment, change_for, notes, items, subtotal, status, created_at, updated_at
  )
  values (
    v_order_id, v_acc.phone, v_name, v_mode,
    btrim(coalesce(p_address, '')), btrim(coalesce(p_neighborhood, '')),
    btrim(coalesce(p_reference, '')), coalesce(nullif(btrim(p_payment), ''), 'Pix'),
    btrim(coalesce(p_change_for, '')), btrim(coalesce(p_notes, '')),
    p_items, greatest(coalesce(p_subtotal, 0), 0), 'enviado', now(), now()
  )
  returning * into v_order;

  select coalesce(jsonb_agg(public._brisa_order_json(o) order by o.created_at desc), '[]'::jsonb)
    into v_orders from public.orders o where o.phone = v_acc.phone;

  return jsonb_build_object(
    'order', public._brisa_order_json(v_order),
    'account', public._brisa_account_json(v_acc),
    'orders', v_orders
  );
end;
$$;

create or replace function public.brisa_customer_mark_my_received(p_order_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_acc public.accounts;
  v_order public.orders;
begin
  if auth.uid() is null then raise exception 'Autenticação necessária.'; end if;
  select * into v_acc from public.accounts where auth_user_id = auth.uid();
  if not found then raise exception 'Conta do cliente não encontrada.'; end if;

  update public.orders
     set status = 'concluido', updated_at = now()
   where id = p_order_id
     and phone = v_acc.phone
     and status <> 'cancelado'
  returning * into v_order;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Pedido não encontrado.');
  end if;
  return jsonb_build_object('ok', true, 'order', public._brisa_order_json(v_order));
end;
$$;

revoke all on function public.brisa_register_my_account(text, text, text, text, jsonb) from public;
revoke all on function public.brisa_update_my_favorites(jsonb) from public;
revoke all on function public.brisa_create_my_order(text, text, text, text, text, text, text, text, boolean, jsonb, numeric) from public;
revoke all on function public.brisa_customer_mark_my_received(text) from public;
grant execute on function public.brisa_register_my_account(text, text, text, text, jsonb) to authenticated;
grant execute on function public.brisa_update_my_favorites(jsonb) to authenticated;
grant execute on function public.brisa_create_my_order(text, text, text, text, text, text, text, text, boolean, jsonb, numeric) to authenticated;
grant execute on function public.brisa_customer_mark_my_received(text) to authenticated;


-- ============================================================================
-- Corte de permissões: bloquear RPCs antigas por telefone/PIN público.
-- Execute após schema.sql e os módulos financeiro/alertas.
-- ============================================================================
revoke execute on function public.brisa_register_account(text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.brisa_get_account(text) from public, anon, authenticated;
revoke execute on function public.brisa_update_favorites(text, jsonb) from public, anon, authenticated;
revoke execute on function public.brisa_create_order(text, text, text, text, text, text, text, text, text, boolean, jsonb, numeric) from public, anon, authenticated;
revoke execute on function public.brisa_customer_mark_received(text, text) from public, anon, authenticated;

revoke execute on function public.brisa_admin_change_pin(text, text) from public, anon, authenticated;
revoke execute on function public.brisa_admin_overview(text) from public, anon;
revoke execute on function public.brisa_admin_update_order_status(text, text, text) from public, anon;
revoke execute on function public.brisa_admin_delete_order(text, text) from public, anon;
revoke execute on function public.brisa_admin_get_finance(text) from public, anon;
revoke execute on function public.brisa_admin_save_expense(text, jsonb) from public, anon;
revoke execute on function public.brisa_admin_delete_expense(text, text) from public, anon;
revoke execute on function public.brisa_admin_save_supply_costs(text, jsonb) from public, anon;
revoke execute on function public.brisa_admin_get_alert_config(text) from public, anon;
revoke execute on function public.brisa_admin_save_alert_config(text, text, text, text, text) from public, anon;
revoke execute on function public.brisa_admin_test_alert(text, text, integer) from public, anon;

grant execute on function public.brisa_admin_overview(text) to authenticated;
grant execute on function public.brisa_admin_update_order_status(text, text, text) to authenticated;
grant execute on function public.brisa_admin_delete_order(text, text) to authenticated;
grant execute on function public.brisa_admin_get_finance(text) to authenticated;
grant execute on function public.brisa_admin_save_expense(text, jsonb) to authenticated;
grant execute on function public.brisa_admin_delete_expense(text, text) to authenticated;
grant execute on function public.brisa_admin_save_supply_costs(text, jsonb) to authenticated;
grant execute on function public.brisa_admin_get_alert_config(text) to authenticated;
grant execute on function public.brisa_admin_save_alert_config(text, text, text, text, text) to authenticated;
grant execute on function public.brisa_admin_test_alert(text, text, integer) to authenticated;

commit;
