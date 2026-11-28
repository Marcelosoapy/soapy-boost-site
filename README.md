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
| Links de pagamento, Discord, suporte, download | `config.js` |
| Textos, planos, FAQ | `index.html` |
| Comportamento (FAQ, contadores, botões) | `assets/site.js` |

O botão **Baixar grátis** sempre aponta para a release mais recente do app:
`https://github.com/Marcelosoapy/soapy-boost/releases/latest/download/SoapyBoost.zip`

## Regra dos planos (igual ao app)

- **Grátis:** 10 otimizações essenciais, limpeza de temporários/lixeira/DNS, monitor, benchmark (últimos 3), 3 sessões de jogo de teste.
- **Pro (Mensal / Anual / Vitalício):** todas as 47 otimizações, perfis, Sessão de jogo ilimitada, ajustes por jogo, Central AMD completa, debloat, limpezas avançadas, histórico e exportar/importar.
