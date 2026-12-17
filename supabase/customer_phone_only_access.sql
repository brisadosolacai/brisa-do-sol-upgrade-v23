-- Brisa do Sol — acesso simplificado de clientes sem OTP/SMS
-- Aplicar DEPOIS de schema.sql, security_hardening.sql e auth_foundation.sql.
--
-- O cliente entra usando apenas o número de WhatsApp cadastrado.
-- IMPORTANTE: telefone informado não comprova posse do número. Qualquer pessoa
-- que conheça um telefone pode consultar a conta e os pedidos associados.
-- Este modo atende à decisão do produto de não exigir SMS, mas não oferece
-- autenticação forte nem deve ser usado para dados altamente sensíveis.

begin;

-- auth_foundation.sql revoga as RPCs legadas e introduz versões dependentes
-- de auth.uid()/phone_verified. O fluxo simplificado volta a usar as RPCs
-- legadas por telefone, exclusivamente para as operações do cliente.
revoke execute on function public.brisa_register_account(text, text, text, text, text, jsonb) from public;
revoke execute on function public.brisa_get_account(text) from public;
revoke execute on function public.brisa_update_favorites(text, jsonb) from public;
revoke execute on function public.brisa_create_order(text, text, text, text, text, text, text, text, text, boolean, jsonb, numeric) from public;
revoke execute on function public.brisa_customer_mark_received(text, text) from public;

grant execute on function public.brisa_register_account(text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.brisa_get_account(text) to anon, authenticated;
grant execute on function public.brisa_update_favorites(text, jsonb) to anon, authenticated;
grant execute on function public.brisa_create_order(text, text, text, text, text, text, text, text, text, boolean, jsonb, numeric) to anon, authenticated;
grant execute on function public.brisa_customer_mark_received(text, text) to anon, authenticated;

-- As RPCs administrativas não são alteradas por esta migração.
notify pgrst, 'reload schema';

commit;
