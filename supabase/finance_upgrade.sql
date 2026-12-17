-- ============================================================================
-- Brisa do Sol Açaí — Atualização Financeira (Despesas de Insumos & Custos)
-- Execute este script no "SQL Editor" do seu projeto Supabase para sincronizar
-- todas as despesas de compra de insumos e custos da ficha técnica na nuvem.
-- É 100% seguro rodar mais de uma vez (não apaga pedidos nem clientes).
-- ============================================================================

-- 1. Despesas de compras de insumos e custos operacionais
create table if not exists public.supply_expenses (
  id text primary key,
  expense_date date not null default current_date,
  category text not null default 'operacional',
  supply_id text not null default '',
  item_name text not null,
  qty numeric(10, 2) not null default 1,
  unit text not null default 'un',
  unit_price numeric(10, 2) not null default 0,
  total_cost numeric(10, 2) not null default 0,
  supplier text not null default '',
  payment text not null default 'Pix',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_brisa_expenses_date on public.supply_expenses (expense_date desc, created_at desc);

-- 2. Tabela de custos de referência / rendimento dos 48 insumos do cardápio
create table if not exists public.supply_catalog_costs (
  id integer primary key default 1 check (id = 1),
  costs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.supply_catalog_costs (id, costs)
values (1, '{}'::jsonb)
on conflict (id) do nothing;

alter table public.supply_expenses enable row level security;
alter table public.supply_catalog_costs enable row level security;

create or replace function public._brisa_expense_json(e public.supply_expenses)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'id', e.id,
    'date', to_char(e.expense_date, 'YYYY-MM-DD'),
    'category', e.category,
    'supplyId', e.supply_id,
    'itemName', e.item_name,
    'qty', (e.qty)::float8,
    'unit', e.unit,
    'unitPrice', (e.unit_price)::float8,
    'totalCost', (e.total_cost)::float8,
    'supplier', e.supplier,
    'payment', e.payment,
    'notes', e.notes,
    'createdAt', e.created_at,
    'updatedAt', e.updated_at
  );
$$;

-- RPC 10 (Lojista): Carregar despesas e tabela de custos de insumos
create or replace function public.brisa_admin_get_finance(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pin text;
  v_expenses jsonb;
  v_costs jsonb;
begin
  select admin_pin into v_pin from public.store_settings where id = 1;
  if (auth.uid() is not null and not public.brisa_is_store_admin())
     or (auth.uid() is null and coalesce(p_pin, '') <> coalesce(v_pin, '1234')) then
    return jsonb_build_object('authorized', false, 'error', 'PIN do lojista incorreto.');
  end if;

  select coalesce(jsonb_agg(public._brisa_expense_json(e) order by e.expense_date desc, e.created_at desc), '[]'::jsonb)
  into v_expenses
  from public.supply_expenses e;

  select coalesce(costs, '{}'::jsonb) into v_costs from public.supply_catalog_costs where id = 1;

  return jsonb_build_object(
    'authorized', true,
    'expenses', v_expenses,
    'supplyCosts', coalesce(v_costs, '{}'::jsonb)
  );
end;
$$;

-- RPC 11 (Lojista): Salvar ou atualizar uma despesa de compra de insumo
create or replace function public.brisa_admin_save_expense(p_pin text, p_expense jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pin text;
  v_id text;
  v_row public.supply_expenses;
begin
  select admin_pin into v_pin from public.store_settings where id = 1;
  if (auth.uid() is not null and not public.brisa_is_store_admin())
     or (auth.uid() is null and coalesce(p_pin, '') <> coalesce(v_pin, '1234')) then
    return jsonb_build_object('ok', false, 'error', 'PIN do lojista incorreto.');
  end if;

  v_id := coalesce(nullif(btrim(p_expense->>'id'), ''), 'EXP-' || extract(epoch from now())::bigint::text);

  insert into public.supply_expenses (
    id, expense_date, category, supply_id, item_name, qty, unit,
    unit_price, total_cost, supplier, payment, notes, created_at, updated_at
  )
  values (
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
    now(),
    now()
  )
  on conflict (id) do update set
    expense_date = excluded.expense_date,
    category = excluded.category,
    supply_id = excluded.supply_id,
    item_name = excluded.item_name,
    qty = excluded.qty,
    unit = excluded.unit,
    unit_price = excluded.unit_price,
    total_cost = excluded.total_cost,
    supplier = excluded.supplier,
    payment = excluded.payment,
    notes = excluded.notes,
    updated_at = now()
  returning * into v_row;

  return jsonb_build_object('ok', true, 'expense', public._brisa_expense_json(v_row));
end;
$$;

-- RPC 12 (Lojista): Excluir uma despesa de compra
create or replace function public.brisa_admin_delete_expense(p_pin text, p_expense_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pin text;
begin
  select admin_pin into v_pin from public.store_settings where id = 1;
  if (auth.uid() is not null and not public.brisa_is_store_admin())
     or (auth.uid() is null and coalesce(p_pin, '') <> coalesce(v_pin, '1234')) then
    return jsonb_build_object('ok', false, 'error', 'PIN do lojista incorreto.');
  end if;

  delete from public.supply_expenses where id = p_expense_id;
  return jsonb_build_object('ok', true, 'id', p_expense_id);
end;
$$;

-- RPC 13 (Lojista): Salvar custos e rendimentos personalizados dos 48 insumos
create or replace function public.brisa_admin_save_supply_costs(p_pin text, p_costs jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pin text;
begin
  select admin_pin into v_pin from public.store_settings where id = 1;
  if (auth.uid() is not null and not public.brisa_is_store_admin())
     or (auth.uid() is null and coalesce(p_pin, '') <> coalesce(v_pin, '1234')) then
    return jsonb_build_object('ok', false, 'error', 'PIN do lojista incorreto.');
  end if;

  insert into public.supply_catalog_costs (id, costs, updated_at)
  values (1, coalesce(p_costs, '{}'::jsonb), now())
  on conflict (id) do update set
    costs = excluded.costs,
    updated_at = now();

  return jsonb_build_object('ok', true, 'supplyCosts', coalesce(p_costs, '{}'::jsonb));
end;
$$;

revoke execute on function public.brisa_admin_get_finance(text) from public, anon;
grant execute on function public.brisa_admin_get_finance(text) to authenticated;
revoke execute on function public.brisa_admin_save_expense(text, jsonb) from public, anon;
grant execute on function public.brisa_admin_save_expense(text, jsonb) to authenticated;
revoke execute on function public.brisa_admin_delete_expense(text, text) from public, anon;
grant execute on function public.brisa_admin_delete_expense(text, text) to authenticated;
revoke execute on function public.brisa_admin_save_supply_costs(text, jsonb) from public, anon;
grant execute on function public.brisa_admin_save_supply_costs(text, jsonb) to authenticated;
