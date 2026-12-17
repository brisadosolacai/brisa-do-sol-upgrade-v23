# Migração de autenticação — plano de implantação seguro

## Estado desta etapa

Foi adicionada a fundação aditiva em `supabase/auth_foundation.sql`:

- `accounts.auth_user_id` vincula uma conta antiga ao usuário autenticado sem alterar telefone, endereço, favoritos ou pedidos.
- `store_admins` define identidades e papéis de lojista (`owner`, `manager`, `operator`).
- `brisa_claim_customer_account` só permite vincular uma conta quando o JWT Supabase contém telefone verificado correspondente.
- `brisa_get_my_account` consulta a conta pela identidade `auth.uid()`.
- Nenhuma RPC antiga foi revogada nesta etapa. O app existente continua usando o fluxo legado até a migração coordenada do frontend e das demais RPCs.

## Importante: ainda não é a ativação do novo login

Não execute esta migração diretamente no projeto de produção como se concluísse a segurança. Ela é a base para a próxima entrega. As RPCs antigas `brisa_get_account`, `brisa_register_account`, `brisa_update_favorites`, `brisa_create_order` e as RPCs administrativas ainda precisam ser substituídas por versões que validem `auth.uid()` ou `brisa_is_store_admin()`. As permissões públicas antigas também precisam ser revogadas somente no mesmo corte em que o frontend novo estiver publicado.

## Sequência de implantação prevista

1. Criar projeto/ambiente Supabase de homologação e habilitar Phone Auth + provedor SMS.
2. Aplicar a fundação aditiva e testar o OTP com números controlados.
3. Migrar o cliente para solicitar OTP, confirmar o código, manter/renovar a sessão Supabase e usar RPCs vinculadas a `auth.uid()`.
4. Atualizar o cadastro para associar a conta antiga somente após telefone verificado; manter pedidos históricos ligados ao mesmo telefone.
5. Criar o primeiro usuário administrador por OTP e inserir seu UUID em `store_admins` com papel `owner`.
6. Migrar o painel do lojista para autenticação Supabase e proteger cada operação administrativa por papel.
7. Testar pedidos, histórico, favoritos, financeiro, alertas, atualização de status e recuperação de sessão.
8. Só então revogar execução das RPCs legadas e liberar a migração para produção.

## Configuração que depende do proprietário do projeto

- Ativar autenticação por telefone no Supabase.
- Configurar um provedor SMS e seus limites/custos.
- Definir o número do primeiro administrador e concluir o primeiro OTP.
- Inserir o UUID desse usuário na tabela `store_admins` como `owner`.

## Regras de preservação

A migração não exclui linhas de `accounts` ou `orders`, não troca chaves primárias e não altera os códigos de pedido. O vínculo `auth_user_id` começa nulo e é preenchido somente após comprovação do telefone. Faça backup e ensaie o processo em homologação antes de qualquer corte de permissões.
