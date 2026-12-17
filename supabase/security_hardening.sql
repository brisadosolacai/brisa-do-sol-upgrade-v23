-- Brisa do Sol — endurecimento das funções privilegiadas já instaladas
-- Execute no SQL Editor do Supabase. Não altera pedidos nem clientes.
-- Funções opcionais (financeiro/alertas) são ignoradas se ainda não instaladas.
--
-- IMPORTANTE: isto NÃO substitui autenticação de clientes nem corrige o modelo
-- de identidade baseado apenas em telefone. As RPCs administrativas continuam
-- usando PIN compartilhado até a migração de autenticação administrativa.

do $$
declare
  v_signature text;
  v_proc regprocedure;
  v_signatures text[] := array[
    'public.brisa_register_account(text,text,text,text,text,jsonb)',
    'public.brisa_get_account(text)',
    'public.brisa_update_favorites(text,jsonb)',
    'public.brisa_create_order(text,text,text,text,text,text,text,text,text,boolean,jsonb,numeric)',
    'public.brisa_customer_mark_received(text,text)',
    'public.brisa_admin_overview(text)',
    'public.brisa_admin_update_order_status(text,text,text)',
    'public.brisa_admin_delete_order(text,text)',
    'public.brisa_admin_change_pin(text,text)',
    'public.brisa_admin_get_finance(text)',
    'public.brisa_admin_save_expense(text,jsonb)',
    'public.brisa_admin_delete_expense(text,text)',
    'public.brisa_admin_save_supply_costs(text,jsonb)',
    'public._brisa_send_push_payload(text,text,text,text,text,text,text,text,jsonb,numeric,text)',
    'public._brisa_trg_notify_new_order()',
    'public.brisa_admin_get_alert_config(text)',
    'public.brisa_admin_save_alert_config(text,text,text,text,text)',
    'public.brisa_admin_test_alert(text,text,integer)'
  ];
begin
  foreach v_signature in array v_signatures loop
    v_proc := to_regprocedure(v_signature);
    if v_proc is not null then
      execute format('alter function %s set search_path = %L', v_proc, '');
    end if;
  end loop;
end;
$$;

-- Atualiza a política de PIN em instalações que já possuem esta RPC.
do $$
begin
  if to_regprocedure('public.brisa_admin_change_pin(text,text)') is not null then
    execute $ddl$
      create or replace function public.brisa_admin_change_pin(p_current_pin text, p_new_pin text)
      returns jsonb
      language plpgsql
      security definer
      set search_path = ''
      as $fn$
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
      $fn$;
    $ddl$;
  end if;
end;
$$;

-- Verificação: confira que proconfig contém search_path="" para funções SECURITY DEFINER.
select
  p.oid::regprocedure as function_name,
  p.proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosecdef
  and p.proname like 'brisa_%'
order by p.proname;
