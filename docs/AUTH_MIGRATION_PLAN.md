# Migração de autenticação — plano de implantação seguro

## Estado desta etapa

A fundação aditiva em `supabase/auth_foundation.sql` agora inclui:

- `accounts.auth_user_id` vincula uma conta antiga ao usuário autenticado sem alterar telefone, endereço, favoritos ou pedidos.
- `store_admins` define identidades e papéis de lojista (`owner`, `manager`, `operator`).
- `brisa_claim_customer_account` só permite vincular uma conta quando o JWT Supabase contém telefone verificado correspondente.
- `brisa_get_my_account` consulta a conta pela identidade `auth.uid()`.
- `brisa_register_my_account`, `brisa_update_my_favorites`, `brisa_create_my_order` e `brisa_customer_mark_my_received` usam a conta associada ao usuário autenticado, sem aceitar telefone arbitrário para escolher a conta.
- O frontend do cliente passou a solicitar OTP por SMS, confirmar o código, persistir/renovar a sessão Supabase e chamar as novas RPCs autenticadas para conta, pedidos e favoritos.
- O painel do lojista no modo Supabase também passou a exigir OTP e a validar o usuário em `store_admins`. As RPCs de pedidos, financeiro e alertas verificam o papel do administrador.
- A tela de conta direciona o cadastro e o login em nuvem para o mesmo fluxo de verificação por SMS. Os modos local e offline mantêm o comportamento anterior.
- Nenhuma RPC antiga foi revogada nesta etapa. O frontend do cliente já usa as novas RPCs quando o backend Supabase está configurado; o painel do lojista e as operações administrativas/financeiras/alertas ainda dependem do fluxo legado.

## Importante: o novo login exige migração do banco e configuração SMS

O frontend e as novas RPCs já estão preparados na branch, mas o fluxo só funcionará no projeto Supabase depois de aplicar `auth_foundation.sql` em homologação e habilitar Phone Auth + provedor SMS. Não execute diretamente em produção sem backup e ensaio.

A migração `auth_foundation.sql` agora revoga a execução pública das RPCs legadas de cliente e bloqueia o acesso anônimo às RPCs administrativas; as operações administrativas passam a exigir usuário autenticado presente em `store_admins`. O PIN legado deixa de ser aceito por essas funções após a migração. Isso só deve ser aplicado depois que o frontend atualizado e a tabela de administradores estiverem prontos.

## Sequência de implantação prevista

1. Criar projeto/ambiente Supabase de homologação e habilitar Phone Auth + provedor SMS.
2. Aplicar `schema.sql` (e, para instalações existentes, as atualizações de financeiro/alertas que ainda faltarem).
3. Aplicar `auth_foundation.sql` por último, pois ela depende das tabelas e funções base. Testar OTP com números controlados.
4. Concluído na branch: cliente e painel do lojista solicitam OTP e usam as RPCs protegidas por identidade.
5. Aplicar a fundação em homologação e validar cadastro novo, vinculação de contas antigas, pedidos, favoritos, financeiro, alertas e recuperação de sessão.
6. Criar o primeiro administrador: solicitar OTP no painel para criar o usuário Supabase; copiar o UUID em Authentication > Users; inserir esse UUID em `store_admins` como `owner`; então repetir o login SMS.
7. Testar ponta a ponta com dados de teste e verificar políticas RLS/permissões.
8. Só então aplicar em produção com backup e janela de implantação.

## Configuração que depende do proprietário do projeto

- Ativar autenticação por telefone no Supabase.
- Configurar um provedor SMS e seus limites/custos.
- Definir o número do primeiro administrador e concluir o primeiro OTP.
- Inserir o UUID desse usuário na tabela `store_admins` como `owner`.

## Regras de preservação

A migração não exclui linhas de `accounts` ou `orders`, não troca chaves primárias e não altera os códigos de pedido. O vínculo `auth_user_id` começa nulo e é preenchido somente após comprovação do telefone. Faça backup e ensaie o processo em homologação antes de qualquer corte de permissões.
