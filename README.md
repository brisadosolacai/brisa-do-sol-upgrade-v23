# Brisa do Sol Açaí — Aplicativo Web (PWA) + Painel do Lojista + Nuvem Supabase

> **Seu açaí, do seu jeito!**

Aplicativo web completo (**SPA + PWA instalável no celular**) para pedidos de delivery e retirada, com **conta rápida por nome e WhatsApp, sem SMS**, **histórico de pedidos**, **Painel do Lojista completo** e sincronização em tempo real com **banco em nuvem gratuito (Supabase)** — pronto para hospedar gratuitamente no **GitHub Pages**.

---

## Cardápio Oficial

| Produto | Tamanho | Valor | Composição Inclusa |
| --- | --- | --- | --- |
| **Brisa Supremo** | 200 ml | R$ 10,00 | 2 Cremes + 3 Acompanhamentos + 1 Recheio/Calda + 1 Fruta |
| **Brisa Supremo** | 300 ml | R$ 16,00 | 2 Cremes + 3 Acompanhamentos + 1 Recheio/Calda + 1 Fruta |
| **Brisa Supremo** | 500 ml | R$ 21,00 | 2 Cremes + 3 Acompanhamentos + 1 Recheio/Calda + 1 Fruta |
| **Açaí na Garrafa** | 400 ml | R$ 13,00 | Até 2 Cremes à escolha + Leite em pó + Leite condensado |
| **Açaí na Garrafa** | 500 ml | R$ 16,00 | Até 2 Cremes à escolha + Leite em pó + Leite condensado |
| **Copo Trufado (Linha Premium)** | 400 ml | R$ 22,00 | Trufado (recheio) + 2 Cremes + 1 Fruta + 1 Acompanhamento |
| **Milk-Shake** | 400 ml (tampa bolha) | R$ 17,00 | Todos os 10 cremes disponíveis + Morango, Chocolate e Maltine — acompanha Chantilly |

- **Acréscimo de qualquer ingrediente adicional:** R$ 2,00
- **Pix e WhatsApp:** `(84) 99452-7534`
- **Instagram:** `@brisadosolacai`

---

## Funcionalidades Incluídas

### App do Cliente (`index.html`)
- **Monte seu Brisa Supremo** em 4 passos (10 cremes, 8 recheios/caldas, 15 acompanhamentos e 3 frutas).
- **Linha Premium — Copo Trufado 400 ml** (Ferrero Rocher, Supremo Maracujá, Leitinho Gold, Delícia de Abacaxi e Tentação de Pistache).
- **Milk-Shake 400 ml** no copo com tampa bolha + Chantilly.
- **Botão "Baixar App" (PWA):** instalação nativa no Android (Chrome) com ícones `192×192` e `512×512`, e guia rápido para iPhone (Safari) e PC.
- **Conta rápida (Nome + WhatsApp):** salva endereço padrão, favoritos e histórico de pedidos com repetição em 1 clique.
- **Carrinho com Pix copiável** (`(84) 99452-7534`) e envio formatado para o WhatsApp da loja.

### Painel do Lojista (`lojista.html`)
- **Acesso protegido por PIN** (PIN inicial: `142230`, alterável pelo botão **🔑 PIN**).
- **Gestão de pedidos em tempo real** com atualização de status e botão **Avisar no WhatsApp Business**.
- **Alertas chamativos de novo pedido** no celular (sirene, vibração, tela piscante e push com tela bloqueada via **Telegram Bot** e **ntfy**).
- **Relatórios de vendas** (Diário, Semanal e Mensal) com exportação CSV.
- **Controle financeiro completo:** registro de despesas de compra dos **48 insumos** do cardápio (baldes 5 L, embalagens, garrafas, frutas, recheios, etc.) + cálculo automático de CMV e margem das **11 fichas técnicas**.

---

## Banco em Nuvem Gratuito (Supabase)

Os scripts SQL completos estão na pasta `supabase/`:

1. **`supabase/schema.sql`** — estrutura inicial, tabelas, RPCs e políticas.
2. **`supabase/finance_upgrade.sql`** — atualização financeira para bancos existentes (se ainda não tiver as tabelas financeiras).
3. **`supabase/security_hardening.sql`** — corrige o `search_path` das funções privilegiadas em bancos existentes.
4. **`supabase/alerts_upgrade.sql`** — instala/atualiza alertas Telegram e ntfy; executar se usar esse módulo.
5. **`supabase/pin_only_access.sql`** — mantém o cadastro simplificado por WhatsApp, sem SMS, e define o PIN inicial `142230` quando o banco ainda usa o padrão antigo `1234`.
6. **`supabase/admin_pin_sessions.sql`** — executar **por último**. Migra o PIN atual para hash bcrypt, cria sessões temporárias de 8 horas, limita tentativas de login e substitui as RPCs administrativas para aceitar token de sessão em vez de reenviar o PIN em cada operação. Não apaga clientes, pedidos, despesas ou custos.

**Não execute `supabase/auth_foundation.sql` neste fluxo:** ele pertence à alternativa com autenticação OTP, que foi deixada de fora. Não é necessário ativar Phone Auth nem contratar provedor de SMS.

A conexão pública com o Supabase fica configurada em **`js/cloud-config.js`**. Nunca coloque a chave `service_role` ou uma chave secreta nesse arquivo.

---

## Publicação no GitHub Pages & Uso Local

- **GitHub Pages (estático):** envie todo o conteúdo desta pasta para o repositório e ative **Settings → Pages → Deploy from a branch (`main` / `root`)**. O arquivo `.nojekyll` garante que todos os arquivos estáticos sejam publicados diretamente.
- **Servidor Local (opcional):** execute `node server.js` para rodar localmente em `http://127.0.0.1:4180` (App) e `http://127.0.0.1:4180/lojista.html` (Painel), salvando em `data/db.json`.
- **Modo Dispositivo (`localStorage`):** funciona também abrindo `index.html` diretamente sem servidor.


---

## Refinamento de experiência (dez/2026)

- Melhorias de acessibilidade por teclado: link para pular ao conteúdo e foco visível.
- Respeito à preferência do sistema por movimento reduzido.
- Ajustes para áreas seguras de celulares com recorte/notch e navegação inferior.
- Refinamento de microinterações em cards e botões, sem alterar preços ou regras do cardápio.
- Metadados para compartilhamento do app e atualização do cache PWA para a versão v23.

### Melhorias nesta branch de atualização

- O servidor Node local agora usa sessões administrativas temporárias, limite de tentativas de PIN e PIN armazenado com hash após a primeira autenticação bem-sucedida.
- As operações administrativas do servidor local exigem token de sessão; a confirmação do pedido pelo cliente só permite marcar como concluído o pedido vinculado ao telefone informado.
- As funções `SECURITY DEFINER` dos scripts SQL usam `search_path` vazio; bancos já instalados podem aplicar `supabase/security_hardening.sql`.
- O cache PWA foi atualizado para v24 e o painel recebeu ajustes de leitura e toque em telas pequenas.

### Atenção antes de publicar

O cadastro de clientes continua sem SMS/OTP, conforme o fluxo definido: nome, WhatsApp e endereço. Isso significa que o número não comprova a titularidade; qualquer pessoa que conheça um telefone poderá consultar os dados e pedidos vinculados a ele. Essa limitação é intencional no fluxo simplificado e não deve ser confundida com autenticação forte.

No painel em nuvem, depois de aplicar `supabase/admin_pin_sessions.sql`, o PIN não é mais enviado em cada chamada: ele é validado no login, armazenado como hash bcrypt e trocado por um token temporário revogável. O PIN inicial é `142230`; altere-o no primeiro acesso. O bloqueio por tentativas é por IP (cinco falhas em 15 minutos). A chave `anon`/publishable é pública por definição, mas nunca coloque `service_role` ou uma chave secreta no frontend.

**Homologação:** esta branch está configurada para o projeto Supabase secundário `BrisadoSolLoja` (`ixiyqdhneannsjojepsv`), isolado do banco original. As migrações de PIN-only e sessões administrativas já foram aplicadas nesse projeto. O fluxo ainda precisa de teste ponta a ponta no navegador antes de qualquer publicação; não publique nem conecte esta branch ao banco original sem revisão.

## Notificações de novos pedidos no celular

O painel possui um botão **Ativar notificações** para solicitar a permissão nativa do navegador e exibir alertas quando detectar novos pedidos. Para alertas com o painel fechado, consulte também a configuração do ntfy.

Guia completo: [`docs/NOTIFICACOES_PEDIDOS.md`](docs/NOTIFICACOES_PEDIDOS.md).
