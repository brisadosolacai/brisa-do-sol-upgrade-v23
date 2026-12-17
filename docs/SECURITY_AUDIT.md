# Auditoria de segurança — Brisa do Sol

Data da revisão: 17/12/2026  
Base: branch de melhorias `codex/security-and-quality-upgrade`.

## Decisões funcionais respeitadas

- **Clientes sem SMS/OTP:** cadastro e acesso continuam usando nome, WhatsApp e endereço, como solicitado. Não foi adicionado provedor de SMS nem fluxo OTP.
- **Lojista por PIN:** PIN inicial `142230`, alterável no painel. No modo Supabase, a nova migração transforma o PIN em hash bcrypt e cria sessões temporárias.
- **Isolamento:** as alterações permanecem na branch secundária; não foram mescladas nem implantadas no app original.

## Achados e tratamento

### Alto — telefone do cliente não comprova titularidade

As RPCs de cliente identificam a conta pelo telefone/WhatsApp. Sem OTP ou outro segredo individual, alguém que conheça um número poderá consultar e atualizar os dados e pedidos associados a ele.

**Situação:** risco conhecido e aceito no fluxo simplificado solicitado. Não declarar a autenticação do cliente como forte. A correção completa exigiria uma etapa de comprovação de posse do número ou outro fator privado, o que não foi incluído por decisão do produto.

### Alto — PIN administrativo era enviado em cada chamada RPC

O fluxo anterior enviava o PIN em cada operação administrativa, permitindo tentativas repetidas contra o endpoint público.

**Correção preparada:** `supabase/admin_pin_sessions.sql`:
- migra o PIN atual para hash bcrypt e limpa o valor em texto;
- cria tokens aleatórios, armazenando apenas o hash do token;
- sessões expiram em 8 horas e podem ser revogadas ao bloquear o painel;
- limita cinco falhas de PIN por IP em uma janela de 15 minutos;
- substitui as RPCs administrativas de pedidos e finanças para exigir token válido;
- remove as antigas assinaturas administrativas que recebiam PIN em cada chamada.

O painel foi atualizado para obter o token no login e reutilizá-lo nas operações, sem persistir o PIN em sessão. Os endpoints locais Node continuam usando sessão bearer temporária.

**Dependência:** a migração ainda precisa ser aplicada e testada no Supabase de homologação antes de considerar o fluxo em nuvem ativo. A ordem está documentada no README; `admin_pin_sessions.sql` deve ser executado por último.

### Alto — funções SECURITY DEFINER

Os scripts da branch fixam `search_path = ''` e qualificam os objetos por schema. Bancos existentes podem usar `supabase/security_hardening.sql`.

### Médio — servidor Node local

O servidor local usa sessão temporária e vincula a confirmação do pedido ao telefone informado. Continua fazendo bind em `127.0.0.1`; não deve ser exposto em rede ou por proxy reverso antes de uma revisão adicional das rotas de clientes.

### Médio — notificações ntfy

O nome do tópico ntfy não deve ser tratado como segredo. Evite incluir dados pessoais ou detalhes sensíveis de pedidos em tópicos públicos; use ACL/autenticação e rotacione tópicos já expostos, se necessário.

## Verificações realizadas

- Auditoria somente de leitura no projeto Supabase conectado: foram encontrados registros existentes em contas, pedidos, despesas e configurações. Nenhuma migração foi executada nesse projeto.
- Documentação atual do Supabase consultada para o fluxo de autenticação; OTP não foi adotado por decisão explícita do usuário.
- CI da primeira etapa executou `node --check`; os novos arquivos e alterações desta etapa ainda precisam passar pela validação automatizada antes da conclusão.
- Não foram executados testes end-to-end em navegador nem testes SQL de integração na base secundária.

## Próximos critérios de aceite

1. Aplicar os scripts somente em projeto Supabase secundário de homologação, após backup.
2. Confirmar login com PIN correto, rejeição de PIN incorreto, bloqueio após cinco falhas, expiração e logout.
3. Confirmar que chamadas administrativas sem token ou com token expirado são negadas.
4. Confirmar que pedido, status, relatórios, despesas, custos e alertas continuam funcionando com token.
5. Confirmar que nenhum registro anterior foi removido ou alterado pela migração.
6. Manter documentada a limitação do cadastro de cliente sem OTP.

## Segredos e chaves

A chave `anon`/publishable é própria para uso no frontend, desde que as funções e políticas estejam corretas. Nunca inserir `service_role` ou uma chave `sb_secret_...` no cliente.
