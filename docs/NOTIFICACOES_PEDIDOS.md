# Notificações de novos pedidos no celular

## Permissão nativa do painel

1. Abra o painel pelo endereço HTTPS no celular da responsável pela loja.
2. Entre no painel do lojista.
3. Toque em **🔔 Ativar notificações** no topo.
4. Quando o Android/Chrome perguntar, escolha **Permitir**.
5. Deixe o painel instalado/aberto no celular e faça um pedido de teste.

Com a permissão concedida, quando o painel detectar um pedido novo, ele usa o Service Worker para exibir uma notificação nativa do aparelho, além do alerta visual e sonoro do painel.

Se a permissão já tiver sido negada, o navegador não mostrará a pergunta novamente. No Android/Chrome, abra as informações do site → Permissões → Notificações → Permitir; depois volte ao painel.

## Quando o painel estiver fechado ou o celular bloqueado

A permissão nativa do navegador, sozinha, não garante notificações quando o site está fechado. O painel atualiza pedidos por consulta periódica enquanto está ativo. Para receber alertas com o painel fechado, o projeto já tem envio remoto pelo ntfy no fluxo de pedidos Supabase:

- Instale o aplicativo **ntfy** no celular da responsável.
- Inscreva-se no canal configurado em `js/cloud-config.js` (campo `ntfyTopic`).
- Permita notificações do aplicativo ntfy nas configurações do Android.
- No painel, abra **Alertas** e use o teste de push, quando disponível.

O ntfy é um aplicativo separado; não é a mesma permissão do Chrome. A entrega em segundo plano depende de internet, permissões do Android e de o pedido ter sido criado pelo fluxo Supabase que dispara o push.

## Requisitos e limitações

- O painel deve ser aberto por HTTPS (ou localhost durante desenvolvimento).
- A responsável precisa permitir notificações no próprio celular; a permissão não pode ser concedida remotamente pelo desenvolvedor.
- O navegador/Android pode limitar som, vibração e exibição em tela cheia conforme modo Não Perturbe, economia de bateria e configurações do aparelho.
- iPhone/iOS tem regras próprias para notificações web; o painel deve ser adicionado à Tela de Início e a versão do iOS deve oferecer suporte a Web Push.
- Para uma solução independente do aplicativo ntfy, com push web garantido mesmo após fechar o PWA, seria necessário implantar e configurar um serviço Web Push próprio com chaves VAPID e armazenamento de assinaturas. Isso não está incluído nesta alteração.
