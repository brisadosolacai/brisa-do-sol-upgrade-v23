-- Brisa do Sol — endurecimento das funções privilegiadas já instaladas
-- Execute no SQL Editor do Supabase. Esta migração não altera pedidos nem clientes.
-- Ela fixa search_path vazio nas funções SECURITY DEFINER para evitar resolução
-- acidental de objetos por schemas controláveis.
--
-- IMPORTANTE: isto NÃO substitui autenticação de clientes nem corrige o modelo
-- de identidade baseado apenas em telefone. As RPCs administrativas continuam
-- usando o PIN legado até a migração de autenticação administrativa.

alter function public.brisa_register_account(text, text, text, text, text, jsonb) set search_path = '';
alter function public.brisa_get_account(text) set search_path = '';
alter function public.brisa_update_favorites(text, jsonb) set search_path = '';
alter function public.brisa_create_order(text, text, text, text, text, text, text, text, text, boolean, jsonb, numeric) set search_path = '';
alter function public.brisa_customer_mark_received(text, text) set search_path = '';
alter function public.brisa_admin_overview(text) set search_path = '';
alter function public.brisa_admin_update_order_status(text, text, text) set search_path = '';
alter function public.brisa_admin_delete_order(text, text) set search_path = '';
alter function public.brisa_admin_change_pin(text, text) set search_path = '';
alter function public.brisa_admin_get_finance(text) set search_path = '';
alter function public.brisa_admin_save_expense(text, jsonb) set search_path = '';
alter function public.brisa_admin_delete_expense(text, text) set search_path = '';
alter function public.brisa_admin_save_supply_costs(text, jsonb) set search_path = '';
alter function public._brisa_send_push_payload(text, text, text, text, text, text, text, text, jsonb, numeric, text) set search_path = '';
alter function public._brisa_trg_notify_new_order() set search_path = '';
alter function public.brisa_admin_get_alert_config(text) set search_path = '';
alter function public.brisa_admin_save_alert_config(text, text, text, text, text) set search_path = '';
alter function public.brisa_admin_test_alert(text, text, integer) set search_path = '';

-- Verificação: a consulta abaixo deve mostrar search_path vazio para as funções acima.
select
  p.oid::regprocedure as function_name,
  p.proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosecdef
  and p.proname like 'brisa_%'
order by p.proname;


-- Atualiza também a regra de força do PIN em bancos já existentes.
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
  select admin_pin into v_pin from public.store_settings where id = 1;
  if coalesce(p_current_pin, '') <> coalesce(v_pin, '1234') then
    return jsonb_build_object('ok', false, 'error', 'PIN atual incorreto.');
  end if;
  if char_length(v_next) < 8 or char_length(v_next) > 64 then
    return jsonb_build_object('ok', false, 'error', 'Use entre 8 e 64 caracteres para o novo PIN.');
  end if;
  update public.store_settings set admin_pin = v_next, updated_at = now() where id = 1;
  return jsonb_build_object('ok', true);
end;
$$;
