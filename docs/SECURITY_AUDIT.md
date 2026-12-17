# Auditoria inicial de segurança — Brisa do Sol

Data da revisão: 17/12/2026  
Base: branch `main` do repositório `brisa-do-sol-upgrade-v23`.

## Escopo

Revisão estática dos arquivos `supabase/schema.sql`, `supabase/finance_upgrade.sql`, `js/cloud-config.js`, `js/storage.js`, `js/lojista.js`, `server.js`, `index.html`, `lojista.html` e `README.md`. Não foram executados testes contra o projeto Supabase nem testes de integração no navegador.

## Achados prioritários

### Crítico — contas e pedidos podem ser consultados/alterados usando apenas o telefone

As RPCs `brisa_get_account(p_phone)`, `brisa_register_account(...)` e `brisa_update_favorites(p_phone,...)` são concedidas a `anon` e `authenticated`. A consulta de conta retorna dados pessoais e todo o histórico de pedidos; o cadastro/atualização aceita o telefone como identificador sem prova de posse. Como consequência, um terceiro que conheça ou adivinhe um telefone pode consultar dados e sobrescrever dados da conta. O mesmo modelo de confiança aparece no fluxo de sessão do cliente em `js/storage.js`.

**Correção necessária:** introduzir autenticação verificável (preferencialmente Supabase Auth com OTP por telefone) e vincular cada conta/pedido a um UUID de usuário. Aplicar RLS por identidade. Não basta esconder os botões ou filtrar pelo telefone no JavaScript.

### Crítico — funções administrativas expostas a chamadas públicas e tentativa de PIN

As RPCs administrativas de pedidos e finanças são concedidas a `anon` e `authenticated`, recebendo o PIN em cada chamada. Isso permite tentativas automatizadas contra o PIN no endpoint público; o PIN padrão `1234` também é inserido pelo SQL quando a configuração é criada. As operações de overview, atualização/exclusão de pedidos e finanças dependem desse segredo compartilhado.

**Correção necessária:** remover o PIN como mecanismo primário de autorização e exigir identidade autenticada com papel administrativo verificado no servidor/banco. Adicionar limitação de tentativas, trilha de auditoria e procedimento de troca de credenciais. Antes de habilitar esse fluxo, substituir o PIN padrão.

### Alto — funções SECURITY DEFINER usam search_path = public

As funções privilegiadas do SQL usam `SECURITY DEFINER SET search_path = public`. A documentação atual do Supabase recomenda fixar `search_path = ''` e qualificar explicitamente os objetos por schema em funções SECURITY DEFINER. A correção deve ser feita com cuidado em todas as funções e acompanhada de testes, pois mudar o search_path sem qualificar referências pode quebrar as RPCs.

**Correção necessária:** revisar cada função SECURITY DEFINER, qualificar tabelas, sequências e funções, fixar search_path vazio e conceder EXECUTE apenas aos papéis estritamente necessários.

### Alto — servidor Node local possui rotas sem autenticação

Em `server.js`, rotas de leitura de conta, alteração de favoritos, criação de pedido e PATCH/DELETE de pedido não exigem autenticação. O servidor atualmente faz bind em `127.0.0.1`, limitando a exposição normal à própria máquina; não deve ser publicado em rede ou proxy reverso antes de implementar autenticação e autorização nessas rotas.

### Médio — tópico de notificações ntfy fica exposto no código-fonte

O nome do tópico está no arquivo público `js/cloud-config.js`. Tópicos ntfy não devem ser tratados como canal privado apenas por serem difíceis de adivinhar. Não enviar dados pessoais ou detalhes de pedidos em notificações públicas. Migrar para autenticação/ACL ou um canal de notificação protegido e rotacionar o tópico atual se ele já recebeu mensagens sensíveis.

## Plano de execução recomendado

1. **Fechar a arquitetura de identidade:** Supabase Auth por OTP de telefone; mapear contas existentes para UUIDs sem perder pedidos.
2. **Proteger dados:** políticas RLS por usuário; papel administrativo verificado no banco; negar acesso anônimo às tabelas e RPCs sensíveis.
3. **Proteger RPCs:** remover PIN em texto como autorização, fixar search_path vazio em SECURITY DEFINER, qualificar objetos e restringir EXECUTE.
4. **Proteger o servidor Node:** autenticação, autorização por recurso, validação de entrada, rate limiting e headers de segurança antes de qualquer exposição externa.
5. **Testar:** testes negativos e positivos para anon, usuário A, usuário B e administrador; verificar que usuário A nunca lê/edita dados de B.
6. **Depois da segurança:** aprimorar UX, desempenho, acessibilidade, fluxo de pedido e PWA com testes de regressão.

## Critérios mínimos de aceite

- Cliente não consegue abrir conta, histórico, endereço ou favoritos de outra pessoa apenas informando o telefone.
- Cliente não consegue alterar status nem excluir pedido de terceiros.
- Usuário sem papel administrativo não consegue ler pedidos de toda a loja nem acessar dados financeiros.
- RPCs administrativas não aceitam PIN padrão e têm proteção contra abuso.
- Todas as tabelas expostas têm RLS e grants mínimos; testes verificam também operações negadas.
- Nenhuma chave secreta/service_role fica no frontend.

## Referências técnicas

- Supabase — Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase — Database Functions e search_path: https://supabase.com/docs/guides/database/functions
- Supabase — Securing your data: https://supabase.com/docs/guides/database/secure-data

## Nota de segurança sobre a chave do frontend

A chave `sb_publishable_...` encontrada em `js/cloud-config.js` é uma chave publicável, não uma chave secreta. Ela pode existir no cliente desde que RLS, grants e autorização das funções estejam corretamente configurados. Nunca inserir uma chave `service_role` ou `sb_secret_...` nesse arquivo.


## Implementações já realizadas nesta branch

- Servidor Node local: login administrativo dedicado, sessões aleatórias temporárias com expiração deslizante de 8 horas, limitação de cinco tentativas por IP com bloqueio temporário de 15 minutos e comparação de PIN em tempo constante.
- PIN local: migração automática do PIN legado para hash scrypt na primeira autenticação correta; troca de PIN atualiza o hash.
- Rotas locais administrativas: overview, finanças, despesas, custos, alteração de PIN, alteração de status e exclusão de pedidos exigem sessão.
- Confirmação do cliente no servidor local: só permite marcar como concluído um pedido cujo telefone coincide com o telefone enviado na confirmação.
- SQL: scripts consolidados e incrementais agora fixam `search_path` vazio nas funções SECURITY DEFINER; incluído script para aplicar a configuração em bancos já instalados.
- Painel: ajustes de responsividade, alvos de toque e foco por teclado; cache PWA atualizado para v25.

## Limitações ainda abertas

- A branch agora contém OTP para clientes e painel do lojista, RPCs de cliente vinculadas a `auth.uid()`, verificação de `store_admins` nas operações administrativas e revogação dos grants públicos antigos na migração `auth_foundation.sql`. **Essas mudanças ainda não estão ativas no banco Supabase** até a migração ser aplicada e testada.
- Os papéis `owner`, `manager` e `operator` são armazenados, mas ainda não têm permissões granulares diferentes; todo administrador ativo recebe o mesmo acesso.
- A migração de autenticação ainda não foi executada no projeto Supabase e o fluxo OTP não foi validado com SMS real; não considerar produção pronta até passar pelos testes de homologação.
- O servidor Node local continua destinado apenas ao uso local (bind em 127.0.0.1); não o publique em rede antes de proteger também cadastro, consulta e favoritos do cliente.
- Não foi possível executar migrações no projeto Supabase nem validar notificações/SMS reais sem acesso ao ambiente de homologação/produção.
