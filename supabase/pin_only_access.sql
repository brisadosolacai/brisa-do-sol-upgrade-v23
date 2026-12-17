-- Brisa do Sol — fluxo sem SMS: clientes por WhatsApp e lojista por PIN
-- Execute DEPOIS de schema.sql e dos upgrades financeiros/alertas aplicáveis.
-- Não execute auth_foundation.sql neste fluxo. Execute admin_pin_sessions.sql por último.
-- Não remove contas, pedidos ou dados financeiros.
begin;

-- O schema legado consulta esta função mesmo no fluxo PIN-only.
-- Se auth_foundation.sql já foi aplicado, preserva a validação existente.
-- Em instalações novas, cria um fallback que não autoriza usuários por JWT.
do $$
begin
  if to_regprocedure('public.brisa_is_store_admin()') is null then
    execute $fn$
      create function public.brisa_is_store_admin()
      returns boolean
      language sql
      stable
      security definer
      set search_path = ''
      as $body$ select false $body$;
    $fn$;
  end if;
end;
$$;

-- PIN inicial novo. Só substitui o antigo padrão 1234; PINs já personalizados são preservados.
alter table public.store_settings
  alter column admin_pin set default '142230';

update public.store_settings
   set admin_pin = '142230', updated_at = now()
 where id = 1 and admin_pin = '1234';

-- PIN numérico de 6 a 12 dígitos, alterável pelo próprio lojista.
create or replace function public.brisa_admin_change_pin(p_current_pin text, p_new_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pin text;
  v_next text := btrim(coalesce(p_new_pin, ''));
begin
  select admin_pin into v_pin
    from public.store_settings
   where id = 1
   for update;

  if coalesce(p_current_pin, '') <> coalesce(v_pin, '142230') then
    return jsonb_build_object('ok', false, 'error', 'PIN atual incorreto.');
  end if;

  if v_next !~ '^[0-9]{6,12}$' then
    return jsonb_build_object('ok', false, 'error', 'Use um PIN numérico de 6 a 12 dígitos.');
  end if;

  update public.store_settings
     set admin_pin = v_next, updated_at = now()
   where id = 1;

  return jsonb_build_object('ok', true);
end;
$$;

-- Clientes: cadastro, consulta por telefone/WhatsApp e pedidos sem autenticação SMS.
-- Atenção: telefone não comprova titularidade; quem souber um número poderá consultar
-- os dados e pedidos associados a esse número. Não use isso como autenticação forte.
grant execute on function public.brisa_register_account(text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.brisa_get_account(text) to anon, authenticated;
grant execute on function public.brisa_update_favorites(text, jsonb) to anon, authenticated;
grant execute on function public.brisa_create_order(text, text, text, text, text, text, text, text, text, boolean, jsonb, numeric) to anon, authenticated;
grant execute on function public.brisa_customer_mark_received(text, text) to anon, authenticated;

-- Painel: todas as operações continuam validando o PIN dentro das funções SQL.
grant execute on function public.brisa_admin_overview(text) to anon, authenticated;
grant execute on function public.brisa_admin_update_order_status(text, text, text) to anon, authenticated;
grant execute on function public.brisa_admin_delete_order(text, text) to anon, authenticated;
grant execute on function public.brisa_admin_change_pin(text, text) to anon, authenticated;

-- Módulo financeiro.
grant execute on function public.brisa_admin_get_finance(text) to anon, authenticated;
grant execute on function public.brisa_admin_save_expense(text, jsonb) to anon, authenticated;
grant execute on function public.brisa_admin_delete_expense(text, text) to anon, authenticated;
grant execute on function public.brisa_admin_save_supply_costs(text, jsonb) to anon, authenticated;

-- Alertas Telegram / ntfy.
grant execute on function public.brisa_admin_get_alert_config(text) to anon, authenticated;
grant execute on function public.brisa_admin_save_alert_config(text, text, text, text, text) to anon, authenticated;
grant execute on function public.brisa_admin_test_alert(text, text, integer) to anon, authenticated;

commit;
