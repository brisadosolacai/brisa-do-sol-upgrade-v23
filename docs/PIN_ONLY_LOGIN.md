# Acesso sem SMS — Brisa do Sol

## Fluxo definido

- Painel do lojista: PIN inicial `142230`; o lojista pode alterá-lo no botão **PIN**.
- Clientes: cadastro com nome, WhatsApp e endereço; login/recuperação do cadastro pelo número informado.
- Não há envio nem confirmação de código SMS. Não é necessário contratar Twilio ou habilitar Phone Auth no Supabase.

## Atualização do Supabase

Para bancos já existentes, execute no SQL Editor, nesta ordem:

1. Os scripts base/atualizações que ainda faltarem: `schema.sql`, `finance_upgrade.sql` e `alerts_upgrade.sql`.
2. Se `auth_foundation.sql` já foi aplicado em uma migração anterior, pode permanecer instalado; o script PIN-only reabre as permissões necessárias. Em instalações novas, ele não é obrigatório.
3. **Por último**, execute `pin_only_access.sql`, que restaura as permissões necessárias para o fluxo sem SMS e define o PIN inicial `142230` apenas quando o PIN atual ainda for o padrão antigo `1234`. PINs personalizados são preservados.

Em um projeto novo, execute `schema.sql`, os upgrades necessários e `pin_only_access.sql` por último.

## Segurança e limitações

O número do WhatsApp é um identificador, não uma prova de titularidade. Sem SMS ou senha do cliente, qualquer pessoa que saiba o número poderá consultar/alterar o cadastro e consultar os pedidos vinculados a ele. O PIN do lojista também é um segredo compartilhado; altere o PIN padrão no primeiro acesso, não o compartilhe e restrinja quem conhece o endereço do painel.

A validação do PIN ocorre nas funções SQL do Supabase, mas a solução ainda não possui bloqueio robusto de tentativas por IP/dispositivo nem autenticação individual do lojista. Não exponha a chave `service_role` no frontend.
