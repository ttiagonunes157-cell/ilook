import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

const paginas = [
  {
    rota: '/retorno/checkout',
    titulo: 'Acompanhe seu pedido',
    mensagem: 'Confira em Minhas compras se o Mercado Pago confirmou o pagamento do seu pedido.',
    destino: 'ilook://pedidos',
    botao: 'Abrir minhas compras',
    ajuda: 'Abra o iLook no celular, toque em <strong>Perfil</strong> e escolha <strong>Minhas compras</strong>.',
    icone: '<path d="M6 9h20l1 19H5L6 9Z"/><path d="M11 12V8a5 5 0 0 1 10 0v4"/>',
  },
  {
    rota: '/retorno/assinatura',
    titulo: 'Confira sua assinatura',
    mensagem: 'O painel da loja mostra se o seu plano está ativo e se há alguma mensalidade pendente.',
    destino: 'ilook://lojista',
    botao: 'Abrir minha loja',
    ajuda: 'Abra o iLook no celular, toque em <strong>Perfil</strong> e depois em <strong>Abrir</strong> ao lado do nome da loja.',
    icone: '<path d="M5 15v13h22V15M13 28v-8h6v8M3 11l3-7h20l3 7v1a4.33 4.33 0 0 1-8.67 0 4.33 4.33 0 0 1-8.66 0A4.33 4.33 0 0 1 3 12Z"/>',
  },
] as const;

const css = `
  * { box-sizing: border-box }
  body {
    margin: 0; min-height: 100vh; min-height: 100svh; display: grid; place-items: center;
    padding: clamp(1rem, 5vw, 3rem); font: 1rem/1.55 system-ui, sans-serif;
    color: #07163d; background: radial-gradient(ellipse at top, #dce8ff, #f6f8ff 70%);
  }
  main {
    width: min(100%, 27rem); padding: clamp(1.25rem, 6vw, 2.5rem);
    background: white; border: 1px solid #dbe4f6; border-radius: 1.5rem;
    box-shadow: 0 1.5rem 4rem #07163d12; text-align: center;
  }
  .marca { font-size: 2rem; font-weight: 900; letter-spacing: -.065em; font-style: italic; line-height: 1 }
  .marca span { color: #155eef }
  svg { display: block; color: #155eef; background: #edf3ff; border-radius: 50%; padding: 1rem; margin: 2rem auto 1rem }
  h1 { font-size: clamp(1.45rem, 6vw, 1.8rem); letter-spacing: -.035em; line-height: 1.2; margin: 0 }
  p { color: #475674; margin: .75rem 0 1.5rem }
  a {
    display: block; padding: .9rem 1rem; border-radius: 1rem; background: #07163d;
    color: white; text-decoration: none; font-weight: 700;
  }
  a:hover { background: #153779 }
  a:focus-visible { outline: 3px solid #155eef; outline-offset: 4px }
  aside { border-top: 1px solid #dbe4f6; margin-top: 1.5rem; padding-top: 1.2rem; font-size: .9rem; text-align: left }
  aside p { margin: .3rem 0 0 }
`;

// Autoriza exclusivamente este CSS estático. A política das demais rotas continua intacta.
const hashEstilo = createHash('sha256').update(css).digest('base64');
const politica = `default-src 'none'; style-src 'sha256-${hashEstilo}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;

/** Estes retornos apenas orientam a navegação. A confirmação financeira é feita pela API do Mercado Pago. */
export function registrarRetornosMercadoPago(app: FastifyInstance) {
  for (const pagina of paginas) {
    // Renderiza antes de receber qualquer requisição. Nenhum dado da URL entra no HTML ou no link do app.
    const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${pagina.titulo} · iLook</title>
  <style>${css}</style>
</head>
<body>
  <main>
    <div class="marca"><span>i</span>Look</div>
    <svg aria-hidden="true" width="68" height="68" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${pagina.icone}</svg>
    <h1>${pagina.titulo}</h1>
    <p>${pagina.mensagem}</p>
    <a href="${pagina.destino}">${pagina.botao} <span aria-hidden="true">→</span></a>
    <aside><strong>O botão não abriu o app?</strong><p>${pagina.ajuda}</p></aside>
  </main>
</body>
</html>`;
    app.get(pagina.rota, async (_req, reply) => reply
      .type('text/html; charset=utf-8')
      .header('content-security-policy', politica)
      .header('x-robots-tag', 'noindex, nofollow')
      .send(html));
  }
}
