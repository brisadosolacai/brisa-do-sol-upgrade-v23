/**
 * Brisa do Sol Açaí — Configuração do Banco em Nuvem Gratuito (Supabase)
 *
 * Como ativar em 3 passos (100% gratuito, funciona no GitHub Pages):
 *   1. Crie um projeto grátis em https://supabase.com
 *   2. No menu "SQL Editor", cole e execute o arquivo `supabase/schema.sql`
 *   3. Em "Project Settings -> API" (ou "Data API"), copie a URL e a chave pública (anon / publishable) abaixo:
 */
window.BRISA_CLOUD_CONFIG = {
  supabaseUrl: "https://hrshklsyrqowdzwocvdy.supabase.co",
  supabaseAnonKey: "sb_publishable_OiRdXvIXdMPzsSN0tGwj6g_xwIooC3X",
  // Canal privado gratuito no app ntfy (Android/iPhone) para receber Push URGENTE mesmo com a tela bloqueada!
  // Instale o app "ntfy", toque em "+" e inscreva-se exatamente neste nome de canal:
  ntfyTopic: "brisadosol-pedidos-8k4m9p2x"
};
