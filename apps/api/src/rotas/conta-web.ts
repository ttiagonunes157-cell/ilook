import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { DOCUMENTOS, AVISO_MODELO } from '@ilook/shared';

const escapar = (s: string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function pagina(reply: FastifyReply, titulo: string, conteudo: string, script = '') {
  const nonce = randomBytes(20).toString('base64');
  const politica = [
    "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'",
    `style-src 'nonce-${nonce}'`, ...(script ? [`script-src 'nonce-${nonce}'`, "connect-src 'self'"] : []),
  ];
  return reply.type('text/html; charset=utf-8').header('Content-Security-Policy', politica.join('; '))
    .header('Cache-Control', 'no-store').send(`<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapar(titulo)} · iLook</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;background:#f2f5fa;color:#253550;font:16px/1.55 system-ui,sans-serif}
header{background:#07163d;color:white}header div,main{width:min(100%,710px);margin:auto;padding:20px clamp(18px,5vw,40px)}
header div{display:flex;align-items:center;gap:20px;font-size:14px}header b{font-size:28px;letter-spacing:-1.4px}
main{background:white;border-radius:20px;margin:26px auto;box-shadow:0 4px 15px #10193609;overflow-wrap:anywhere}
h1,h2{line-height:1.17;color:#07163d;letter-spacing:-.03em}h1{font-size:clamp(28px,5vw,37px);margin:10px 0 18px}
h2{font-size:20px;margin-top:25px}a{color:#134dc0;text-underline-offset:3px}
form{border-top:1px solid #dce2ed;margin-top:22px;padding-top:6px}label{display:block;font-weight:600;margin-top:14px}
input,button{font:inherit;border:1px solid #8594ac;border-radius:10px;padding:12px;width:100%;margin-top:6px}
label.conf{display:flex;gap:12px;align-items:start;font-weight:400}input[type=checkbox]{width:21px;height:21px;flex:none;margin:2px 0;accent-color:#07163d}
button{background:#9e2340;color:white;font-weight:700;cursor:pointer;border:0;margin-top:20px}button:disabled{opacity:.65}
:focus-visible{outline:3px solid #1a73e8;outline-offset:3px}
aside,#estado:not(:empty){border-left:4px solid #b84229;background:#fff3ed;padding:14px;border-radius:5px}
#estado.ok:not(:empty){border-color:#19734d;background:#edf9f4}footer{font-size:14px;padding:10px 0}
@media(max-width:710px){main{margin:0 auto;border-radius:0}}
</style></head><body><header><div><b>iLook</b>Conta e privacidade</div></header>
<main><h1>${escapar(titulo)}</h1>${conteudo}</main>
${script ? `<script nonce="${nonce}">${script}</script>` : ''}
</body></html>`);
}

const formulario = `
<p>A conta é a mesma no <strong>iLook</strong> e no <strong>iLook Entregador</strong>. Você pode excluí-la aqui, sem instalar os aplicativos.</p>
<h2>O que acontece com seus dados?</h2>
<p>Você perde o acesso nos dois apps. O iLook encerra as sessões, remove o vínculo com o Google e os dados de identificação do perfil. Sua Conta Google continua ativa.</p>
<p>Se você é titular de uma loja, a loja fecha e a assinatura é cancelada. O histórico de pedidos e pagamentos permanece registrado. Dados operacionais de lojas e entregadores também podem permanecer.</p>
<p>Conclua os pedidos, visitas e entregas em andamento. Confira o saldo da carteira, os saques e os repasses antes de continuar.</p>
<noscript>Ative o JavaScript para usar este formulário ou solicite a exclusão pelo perfil no aplicativo.</noscript>
<form id="formulario" method="post" hidden>
<label for="email">E-mail da conta iLook</label><input id="email" autocomplete="username" type="email" maxlength="254" required>
<label for="senha">Senha do iLook</label><input id="senha" autocomplete="current-password" type="password" maxlength="128" required>
<label class="conf"><input type="checkbox" id="confirmar" required>Entendo que a exclusão é permanente e vale para todos os meus perfis do iLook.</label>
<button type="submit">Excluir minha conta</button></form>
<p id="estado" role="status" tabindex="-1" aria-live="polite"></p>
<footer><a href="/privacidade">Consultar a Política de Privacidade</a></footer>`;

const envio = `
const campo = id => document.getElementById(id);
const form = campo('formulario'), estado = campo('estado'), botao = form.querySelector('button');
form.hidden = false;
form.addEventListener('submit', async evento => {
  evento.preventDefault();
  if (botao.disabled || !campo('confirmar').checked ||
      !window.confirm('Excluir definitivamente sua conta no iLook e no iLook Entregador?')) return;
  botao.disabled = true;
  estado.textContent = 'Verificando sua solicitação…';
  try {
    const corpo = JSON.stringify({email:campo('email').value.trim(),senha:campo('senha').value,confirmar:true});
    campo('senha').value = '';
    campo('confirmar').checked = false;
    const r = await fetch('/excluir-conta', {
      method:'POST', credentials:'omit', redirect:'error', cache:'no-store',
      headers:{'Content-Type':'application/json'}, body:corpo
    });
    if (r.status === 204) {
      form.reset(); form.hidden = true; estado.className = 'ok';
      estado.textContent = 'Conta excluída. Suas sessões foram encerradas nos dois aplicativos.';
    } else {
      const dados = await r.json();
      estado.textContent = r.status === 401 ? 'Confira o e-mail e a senha do iLook.' :
        (dados.erro || 'Não foi possível concluir a exclusão.');
    }
  } catch {
    estado.textContent = 'Não foi possível confirmar o resultado. Verifique sua conexão e o acesso à conta antes de tentar novamente.';
  } finally { botao.disabled = false; estado.focus(); }
});`;

export function registrarPaginasConta(app: FastifyInstance) {
  app.get('/excluir-conta', async (_req,reply) => pagina(reply,'Excluir minha conta',formulario,envio));
  app.get('/privacidade', async (_req,reply) => {
    const doc = DOCUMENTOS.PRIVACIDADE;
    const secoes = doc.secoes.map(secao => `<h2>${escapar(secao.titulo)}</h2>${
      secao.paragrafos.map(p => `<p>${escapar(p)}</p>`).join('')
    }`).join('');
    return pagina(reply,doc.titulo,`<p>iLook e iLook Entregador · Versão ${escapar(doc.versao)}</p>
      ${AVISO_MODELO ? `<aside>${escapar(AVISO_MODELO)}</aside>` : ''}
      <p><a href="/excluir-conta">Excluir minha conta pela internet</a></p>${secoes}
      <footer><a href="/excluir-conta">Excluir minha conta pela internet</a></footer>`);
  });
}
