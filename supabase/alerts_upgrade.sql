-- ============================================================================
-- Brisa do Sol Açaí — Alertas Instantâneos no Celular (Telegram Bot + ntfy)
-- Disparo 100% SERVER-SIDE direto do banco de dados Supabase via pg_net!
--
-- Benefícios:
--   1. Funciona com a TELA BLOQUEADA e navegador fechado (Android & iPhone)
--   2. Suporta Bot do Telegram (toque alto / sirene exclusiva, nunca bloqueado por bateria)
--   3. Também dispara ntfy com Prioridade 5 (Urgente) direto do servidor Supabase
--   4. Token do Bot fica 100% SECRETO no banco (RLS ativado — nunca vai para o GitHub!)
--
-- Como aplicar:
--   Cole todo este arquivo no "SQL Editor" do Supabase e clique em "Run".
--   É 100% seguro rodar mais de uma vez (não apaga pedidos nem clientes).
-- ============================================================================

-- 1. Habilitar extensão HTTP assíncrona do Supabase
create extension if not exists pg_net with schema extensions;

-- 2. Adicionar colunas seguras de configuração de alertas em store_settings (RLS já ativo!)
alter table public.store_settings
  add column if not exists telegram_bot_token text not null default '',
  add column if not exists telegram_chat_id text not null default '',
  add column if not exists ntfy_topic text not null default '',
  add column if not exists panel_url text not null default '';

-- 3. Helper para formatar moeda BRL (R$ 12,34)
create or replace function public._brisa_fmt_brl(val numeric)
returns text
language sql
immutable
as $$
  select 'R$ ' || replace(to_char(coalesce(val, 0), 'FM999999990.00'), '.', ',');
$$;

-- 4. Helper de escape HTML para mensagens do Telegram
create or replace function public._brisa_tg_escape(str text)
returns text
language sql
immutable
as $$
  select replace(replace(replace(coalesce(str, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
$$;

-- 5. Função interna: envia push no Telegram Bot e/ou ntfy direto do servidor Supabase
create or replace function public._brisa_send_push_payload(
  p_order_id text,
  p_customer_name text,
  p_phone text,
  p_mode text,
  p_address text,
  p_neighborhood text,
  p_payment text,
  p_change_for text,
  p_items jsonb,
  p_subtotal numeric,
  p_only_channel text default 'all'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.store_settings;
  v_total_str text := public._brisa_fmt_brl(p_subtotal);
  v_mode_label text := case when p_mode = 'retirada' then 'RETIRADA NO LOCAL' else 'DELIVERY' end;
  v_items_text text := '';
  v_item jsonb;
  v_tg_text text;
  v_tg_body jsonb;
  v_ntfy_body jsonb;
  v_sent_tg boolean := false;
  v_sent_ntfy boolean := false;
begin
  select * into v_cfg from public.store_settings where id = 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Configurações da loja não encontradas.');
  end if;

  if p_items is not null and jsonb_typeof(p_items) = 'array' then
    for v_item in select * from jsonb_array_elements(p_items)
    loop
      v_items_text := v_items_text
        || '• ' || coalesce(v_item->>'qty', '1') || 'x '
        || coalesce(v_item->>'name', 'Item')
        || ' (' || public._brisa_fmt_brl(coalesce((v_item->>'unitPrice')::numeric, 0) * coalesce((v_item->>'qty')::numeric, 1)) || ')'
        || E'\n';
    end loop;
  end if;

  -- A) Disparo para TELEGRAM BOT (Recomendado p/ tela bloqueada em Android & iPhone)
  if p_only_channel in ('all', 'telegram')
     and btrim(coalesce(v_cfg.telegram_bot_token, '')) <> ''
     and btrim(coalesce(v_cfg.telegram_chat_id, '')) <> '' then
    begin
      v_tg_text := '🚨 <b>NOVO PEDIDO #' || public._brisa_tg_escape(p_order_id) || ' — ' || public._brisa_tg_escape(v_total_str) || '!</b>' || E'\n\n'
        || '👤 <b>Cliente:</b> ' || public._brisa_tg_escape(p_customer_name) || E'\n'
        || '📱 <b>Telefone:</b> ' || public._brisa_tg_escape(p_phone) || E'\n'
        || '📦 <b>Modalidade:</b> ' || v_mode_label
        || case when p_mode <> 'retirada' and btrim(coalesce(p_address, '')) <> ''
                then E'\n📍 <b>Endereço:</b> ' || public._brisa_tg_escape(p_address)
                     || case when btrim(coalesce(p_neighborhood, '')) <> '' then ' — ' || public._brisa_tg_escape(p_neighborhood) else '' end
                else '' end
        || E'\n💳 <b>Pagamento:</b> ' || public._brisa_tg_escape(coalesce(nullif(btrim(p_payment), ''), 'Pix'))
        || case when btrim(coalesce(p_change_for, '')) <> '' then ' (Troco: ' || public._brisa_tg_escape(p_change_for) || ')' else '' end
        || case when v_items_text <> '' then E'\n\n🥣 <b>Itens:</b>\n' || public._brisa_tg_escape(rtrim(v_items_text, E'\n')) else '' end
        || E'\n\n💰 <b>TOTAL: ' || public._brisa_tg_escape(v_total_str) || '</b>';

      v_tg_body := jsonb_build_object(
        'chat_id', btrim(v_cfg.telegram_chat_id),
        'text', v_tg_text,
        'parse_mode', 'HTML',
        'disable_notification', false
      );

      if btrim(coalesce(v_cfg.panel_url, '')) like 'https://%' then
        v_tg_body := v_tg_body || jsonb_build_object(
          'reply_markup', jsonb_build_object(
            'inline_keyboard', jsonb_build_array(
              jsonb_build_array(
                jsonb_build_object('text', '📦 Abrir Painel do Lojista', 'url', btrim(v_cfg.panel_url))
              )
            )
          )
        );
      end if;

      perform net.http_post(
        url := 'https://api.telegram.org/bot' || btrim(v_cfg.telegram_bot_token) || '/sendMessage',
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := v_tg_body,
        timeout_milliseconds := 5000
      );
      v_sent_tg := true;
    exception when others then
      v_sent_tg := false;
    end;
  end if;

  -- B) Disparo para NTFY.SH (Prioridade 5 / Urgente direto do servidor)
  if p_only_channel in ('all', 'ntfy')
     and btrim(coalesce(v_cfg.ntfy_topic, '')) <> '' then
    begin
      v_ntfy_body := jsonb_build_object(
        'topic', btrim(v_cfg.ntfy_topic),
        'title', 'NOVO PEDIDO #' || p_order_id || ' — ' || v_total_str || '!',
        'message', 'Cliente: ' || p_customer_name || ' (' || p_phone || ')' || E'\n'
                   || 'Modalidade: ' || v_mode_label
                   || case when p_mode <> 'retirada' and btrim(coalesce(p_address, '')) <> '' then ' — ' || p_address else '' end || E'\n'
                   || 'Pagamento: ' || coalesce(nullif(btrim(p_payment), ''), 'Pix') || E'\n'
                   || case when v_items_text <> '' then E'Itens:\n' || rtrim(v_items_text, E'\n') || E'\n' else '' end
                   || 'TOTAL: ' || v_total_str,
        'priority', 5,
        'tags', jsonb_build_array('rotating_light', 'icecream', 'moneybag')
      );

      if btrim(coalesce(v_cfg.panel_url, '')) like 'https://%' then
        v_ntfy_body := v_ntfy_body || jsonb_build_object(
          'click', btrim(v_cfg.panel_url),
          'actions', jsonb_build_array(
            jsonb_build_object('action', 'view', 'label', 'Abrir Painel', 'url', btrim(v_cfg.panel_url))
          )
        );
      end if;

      perform net.http_post(
        url := 'https://ntfy.sh/',
        headers := '{"Content-Type": "application/json"}'::jsonb,
        body := v_ntfy_body,
        timeout_milliseconds := 5000
      );
      v_sent_ntfy := true;
    exception when others then
      v_sent_ntfy := false;
    end;
  end if;

  return jsonb_build_object(
    'ok', (v_sent_tg or v_sent_ntfy),
    'telegramSent', v_sent_tg,
    'ntfySent', v_sent_ntfy
  );
end;
$$;

-- 6. Trigger automático: dispara push server-side em TODO novo pedido inserido!
create or replace function public._brisa_trg_notify_new_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._brisa_send_push_payload(
    NEW.id,
    NEW.customer_name,
    NEW.phone,
    NEW.mode,
    NEW.address,
    NEW.neighborhood,
    NEW.payment,
    NEW.change_for,
    NEW.items,
    NEW.subtotal,
    'all'
  );
  return NEW;
exception when others then
  -- Nunca impede a gravação do pedido caso um serviço externo oscile
  return NEW;
end;
$$;

drop trigger if exists trg_brisa_order_push_alert on public.orders;
create trigger trg_brisa_order_push_alert
  after insert on public.orders
  for each row
  execute function public._brisa_trg_notify_new_order();

-- 7. RPC 14 (Lojista): Ler configuração de alertas (validado por PIN)
create or replace function public.brisa_admin_get_alert_config(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.store_settings;
begin
  select * into v_cfg from public.store_settings where id = 1;
  if (auth.uid() is not null and not public.brisa_is_store_admin())
     or (auth.uid() is null and coalesce(p_pin, '') <> coalesce(v_cfg.admin_pin, '1234')) then
    return jsonb_build_object('authorized', false, 'error', 'PIN do lojista incorreto.');
  end if;

  return jsonb_build_object(
    'authorized', true,
    'telegramConfigured', (btrim(coalesce(v_cfg.telegram_bot_token, '')) <> '' and btrim(coalesce(v_cfg.telegram_chat_id, '')) <> ''),
    'telegramChatId', coalesce(v_cfg.telegram_chat_id, ''),
    'telegramTokenHint', case when char_length(coalesce(v_cfg.telegram_bot_token, '')) > 10
                              then left(v_cfg.telegram_bot_token, 6) || '...' || right(v_cfg.telegram_bot_token, 4)
                              else '' end,
    'ntfyTopic', coalesce(v_cfg.ntfy_topic, ''),
    'panelUrl', coalesce(v_cfg.panel_url, '')
  );
end;
$$;

-- 8. RPC 15 (Lojista): Salvar configuração de Telegram / ntfy (validado por PIN)
create or replace function public.brisa_admin_save_alert_config(
  p_pin text,
  p_telegram_token text default null,
  p_telegram_chat_id text default null,
  p_ntfy_topic text default null,
  p_panel_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.store_settings;
begin
  select * into v_cfg from public.store_settings where id = 1;
  if (auth.uid() is not null and not public.brisa_is_store_admin())
     or (auth.uid() is null and coalesce(p_pin, '') <> coalesce(v_cfg.admin_pin, '1234')) then
    return jsonb_build_object('ok', false, 'error', 'PIN do lojista incorreto.');
  end if;

  update public.store_settings
  set
    telegram_bot_token = case when p_telegram_token is not null then btrim(p_telegram_token) else telegram_bot_token end,
    telegram_chat_id   = case when p_telegram_chat_id is not null then btrim(p_telegram_chat_id) else telegram_chat_id end,
    ntfy_topic         = case when p_ntfy_topic is not null then btrim(p_ntfy_topic) else ntfy_topic end,
    panel_url          = case when p_panel_url is not null then btrim(p_panel_url) else panel_url end,
    updated_at         = now()
  where id = 1;

  return public.brisa_admin_get_alert_config(p_pin) || jsonb_build_object('ok', true);
end;
$$;

-- 9. RPC 16 (Lojista): Enviar alerta de teste direto do servidor (suporta atraso p/ testar tela bloqueada!)
create or replace function public.brisa_admin_test_alert(
  p_pin text,
  p_channel text default 'telegram',
  p_delay_sec integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.store_settings;
  v_delay integer := least(greatest(coalesce(p_delay_sec, 0), 0), 15);
  v_res jsonb;
begin
  select * into v_cfg from public.store_settings where id = 1;
  if (auth.uid() is not null and not public.brisa_is_store_admin())
     or (auth.uid() is null and coalesce(p_pin, '') <> coalesce(v_cfg.admin_pin, '1234')) then
    return jsonb_build_object('ok', false, 'error', 'PIN do lojista incorreto.');
  end if;

  if v_delay > 0 then
    perform pg_sleep(v_delay);
  end if;

  v_res := public._brisa_send_push_payload(
    'TESTE',
    'Teste Tela Bloqueada (Brisa do Sol)',
    '(84) 99452-7534',
    'delivery',
    'Seu celular recebeu o alerta com a tela bloqueada!',
    'Centro',
    'Pix',
    '',
    '[{"qty":1,"name":"Ferrero Rocher (Copo Trufado 400 ml)","unitPrice":22},{"qty":1,"name":"Brisa Supremo 300 ml","unitPrice":16}]'::jsonb,
    38.00,
    coalesce(nullif(btrim(p_channel), ''), 'telegram')
  );

  return v_res;
end;
$$;

revoke execute on function public.brisa_admin_get_alert_config(text) from public, anon;
grant execute on function public.brisa_admin_get_alert_config(text) to authenticated;
revoke execute on function public.brisa_admin_save_alert_config(text, text, text, text, text) from public, anon;
grant execute on function public.brisa_admin_save_alert_config(text, text, text, text, text) to authenticated;
revoke execute on function public.brisa_admin_test_alert(text, text, integer) from public, anon;
grant execute on function public.brisa_admin_test_alert(text, text, integer) to authenticated;
