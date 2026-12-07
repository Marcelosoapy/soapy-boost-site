# Site do Soapy Boost

Site estático (HTML + CSS + JS puro), pronto para o **Cloudflare Pages**.

## Publicar no Cloudflare Pages

1. Cloudflare → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Escolha o repositório `soapy-boost-site`, branch `main`.
3. Build settings:
   - **Framework preset:** None
   - **Build command:** *(vazio)*
   - **Build output directory:** `/`
4. **Save and Deploy.** Cada `git push` na `main` publica sozinho.
5. Domínio próprio (opcional): *Custom domains → Set up a domain*.

## Onde mexer

| O quê | Arquivo |
|---|---|
| Links de pagamento, Discord, suporte, download, Supabase | `config.js` |
| Página de conta (cadastro, login, download, assinar) | `conta.html` + `assets/conta.js` |
| Textos, planos, FAQ | `index.html` |
| Comportamento (FAQ, contadores, botões) | `assets/site.js` |

Todos os botões de download e de assinatura levam para `conta.html`: o cliente cria a conta (grátis) e baixa por lá.
Enquanto `supabaseUrl`/`supabaseKey` estiverem vazios em `config.js`, a página de conta oferece o download direto.

## Ligar as contas (Supabase)

1. Crie um projeto no Supabase (região São Paulo, `sa-east-1`).
2. Rode `supabase/schema.sql` no SQL Editor (cria `profiles`, `downloads`, regras de acesso e o gatilho de cadastro).
3. Em *Authentication › URL Configuration*: Site URL = `https://soapy-boost-site.pages.dev` e adicione `https://soapy-boost-site.pages.dev/conta.html` em Redirect URLs.
4. Copie a URL do projeto e a chave **publishable** para `config.js` (`supabaseUrl`, `supabaseKey`).

O plano do cliente (`profiles.plan`) só pode ser alterado pelo servidor — nunca pelo navegador.

**Situação atual:** projeto `soapy-boost` (São Paulo, organização "Soapy Boost") ligado. A confirmação de e-mail está **desligada**
porque o envio de e-mails padrão do Supabase só entrega para membros da equipe. Para ligar confirmação e "Esqueci a senha"
para clientes, configure um SMTP próprio (ex.: Brevo, grátis) em *Authentication › Emails › SMTP Settings*.

## Regra dos planos (igual ao app)

- **Preços:** Mensal R$ 24,90 · Anual R$ 179,90 (40% off frente a 12× o mensal) · Vitalício R$ 269,90.
- **Grátis:** 10 otimizações essenciais, limpeza de temporários/lixeira/DNS, monitor, benchmark (últimos 3), 3 sessões de jogo de teste.
- **Pro (Mensal / Anual / Vitalício):** todas as 47 otimizações, perfis, Sessão de jogo ilimitada, ajustes por jogo, Central AMD completa, debloat, limpezas avançadas, histórico e exportar/importar.
