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

commit;

-- Bootstrap do primeiro administrador (rode manualmente após o primeiro login OTP):
-- substitua o UUID pelo id do usuário em Authentication > Users.
-- insert into public.store_admins (user_id, role, active)
-- values ('UUID-DO-USUARIO', 'owner', true)
-- on conflict (user_id) do update
-- set role = excluded.role, active = true, updated_at = now();

-- Verificação:
-- select user_id, role, active from public.store_admins;
-- select public.brisa_is_store_admin();
