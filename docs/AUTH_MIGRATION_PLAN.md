# Migração de autenticação — plano de implantação seguro

## Estado desta etapa

A fundação aditiva em `supabase/auth_foundation.sql` agora inclui:

- `accounts.auth_user_id` vincula uma conta antiga ao usuário autenticado sem alterar telefone, endereço, favoritos ou pedidos.
- `store_admins` define identidades e papéis de lojista (`owner`, `manager`, `operator`).
- `brisa_claim_customer_account` só permite vincular uma conta quando o JWT Supabase contém telefone verificado correspondente.
- `brisa_get_my_account` consulta a conta pela identidade `auth.uid()`.
- `brisa_register_my_account`, `brisa_update_my_favorites`, `brisa_create_my_order` e `brisa_customer_mark_my_received` usam a conta associada ao usuário autenticado, sem aceitar telefone arbitrário para escolher a conta.
- O frontend do cliente passou a solicitar OTP por SMS, confirmar o código, persistir/renovar a sessão Supabase e chamar as novas RPCs autenticadas para conta, pedidos e favoritos.
- A tela de conta direciona o cadastro e o login em nuvem para o mesmo fluxo de verificação por SMS. Os modos local e offline mantêm o comportamento anterior.
- Nenhuma RPC antiga foi revogada nesta etapa. O frontend do cliente já usa as novas RPCs quando o backend Supabase está configurado; o painel do lojista e as operações administrativas/financeiras/alertas ainda dependem do fluxo legado.

## Importante: o novo login exige migração do banco e configuração SMS

O frontend e as novas RPCs já estão preparados na branch, mas o fluxo só funcionará no projeto Supabase depois de aplicar `auth_foundation.sql` em homologação e habilitar Phone Auth + provedor SMS. Não execute diretamente em produção sem backup e ensaio.

As RPCs legadas `brisa_get_account`, `brisa_register_account`, `brisa_update_favorites`, `brisa_create_order` e `brisa_customer_mark_received` ainda existem com permissões antigas para `anon`. Elas permanecem um risco até o corte coordenado. O painel do lojista e as operações de financeiro/alertas também continuam usando PIN compartilhado e precisam migrar para `brisa_is_store_admin()` antes de revogar as permissões antigas. Portanto, esta etapa melhora o caminho novo do cliente, mas ainda não conclui a segurança de todo o sistema.

## Sequência de implantação prevista

1. Criar projeto/ambiente Supabase de homologação e habilitar Phone Auth + provedor SMS.
2. Aplicar a fundação aditiva e testar o OTP com números controlados.
3. Concluído na branch: migrar o cliente para solicitar OTP, confirmar o código, manter/renovar a sessão Supabase e usar RPCs vinculadas a `auth.uid()`.
4. Aplicar a fundação em homologação e validar vinculação de contas antigas, cadastro novo, pedidos, favoritos e recuperação de sessão.
5. Criar o primeiro usuário administrador por OTP e inserir seu UUID em `store_admins` com papel `owner`.
6. Migrar o painel do lojista e todas as operações administrativas/financeiras/alertas para autorização por papel.
7. Testar ponta a ponta com dados de teste e verificar políticas RLS/permissões.
8. Só então revogar execução das RPCs legadas e liberar a migração para produção.

## Configuração que depende do proprietário do projeto

- Ativar autenticação por telefone no Supabase.
- Configurar um provedor SMS e seus limites/custos.
- Definir o número do primeiro administrador e concluir o primeiro OTP.
- Inserir o UUID desse usuário na tabela `store_admins` como `owner`.

## Regras de preservação

A migração não exclui linhas de `accounts` ou `orders`, não troca chaves primárias e não altera os códigos de pedido. O vínculo `auth_user_id` começa nulo e é preenchido somente após comprovação do telefone. Faça backup e ensaie o processo em homologação antes de qualquer corte de permissões.
