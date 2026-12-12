import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { subirApi } from './ajuda';

test('retornos do Mercado Pago orientam a navegação sem aceitar status, identificadores ou destinos da URL', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  for (const [rota, destino, ajuda] of [
    ['/retorno/checkout', 'ilook://pedidos', 'Minhas compras'],
    ['/retorno/assinatura', 'ilook://lojista', 'Abrir'],
  ]) {
    const pagina = await api.app.inject({ method: 'GET', url: rota });
    assert.equal(pagina.statusCode, 200);
    assert.match(String(pagina.headers['content-type']), /^text\/html;\s*charset=utf-8/i);
    assert.equal(pagina.headers['cache-control'], 'no-store');
    assert.equal(pagina.headers['referrer-policy'], 'no-referrer');
    assert.equal(pagina.headers['x-robots-tag'], 'noindex, nofollow');
    assert.equal(pagina.headers.location, undefined);
    assert.deepEqual([...pagina.body.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), [destino]);
    assert.ok(pagina.body.includes('<strong>Perfil</strong>'));
    assert.ok(pagina.body.includes('<strong>' + ajuda + '</strong>'));
    assert.doesNotMatch(pagina.body, /<script|http-equiv|pagamento aprovado|assinatura confirmada/i);
    const estilos = pagina.body.match(/<style>([\s\S]+?)<\/style>/)?.[1];
    assert.ok(estilos);
    const hash = createHash('sha256').update(estilos).digest('base64');
    const politica = String(pagina.headers['content-security-policy']);
    assert.ok(politica.includes("style-src 'sha256-" + hash + "'"));
    assert.match(politica, /default-src 'none'/);
    assert.match(politica, /frame-ancestors 'none'/);
    assert.doesNotMatch(politica, /unsafe-inline/);

    const parametros = new URLSearchParams({
      status: 'approved', collection_status: 'approved', payment_id: 'pagamento-teste',
      preapproval_id: 'assinatura-teste', external_reference: '<script>teste</script>',
      redirect_uri: 'https://externo.invalid', next: 'ilook://outra-rota',
    });
    const retorno = await api.app.inject({ method: 'GET', url: rota + '?' + parametros });
    assert.equal(retorno.statusCode, 200);
    assert.equal(retorno.body, pagina.body);
    assert.equal(retorno.headers.location, undefined);
  }
});
