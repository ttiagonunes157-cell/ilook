import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanciaMetros, type Coordenada, type FormEndereco } from '@ilook/shared';
import type { ServicoMapas } from '../src/mapas';
import { ENDERECO, admin, cliente, lojaAberta, subirApi } from './ajuda';

const LOJA = { lat: -20.1446, lng: -44.8912 };
/** ~3,1 km ao norte da loja. */
const CASA = { lat: -20.1167, lng: -44.8912 };

/** Mapas de mentira: endereço com bairro "Centro" fica na CASA; conta quantas vezes consultou. */
class MapasDeTeste implements ServicoMapas {
  readonly nome = 'TESTE' as const;
  consultas = 0;
  async geocodificar(e: Partial<FormEndereco>): Promise<Coordenada | null> {
    this.consultas++;
    return e.bairro === 'Centro' ? CASA : null;
  }
  async distancia(a: Coordenada, b: Coordenada) {
    return { metros: distanciaMetros(a, b), estimada: false };
  }
}

const pedir = (api: any, token: string, lojaId: string, produtoId: string, extra: object = {}) =>
  api.chamar('POST', '/pedidos', token, { lojaId, pagamento: 'PIX', itens: [{ produtoId, quantidade: 1 }], endereco: ENDERECO, ...extra });

test('frete: taxa fixa por padrão; por distância com a tabela da loja; fora do raio é recusado; o app não muda o valor', async (t) => {
  const mapas = new MapasDeTeste();
  const api = await subirApi({ mapas });
  t.after(api.fechar);
  const { chamar, banco } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(40))).json.token;
  const cotar = () => chamar('POST', `/lojas/${loja.lojaId}/frete`, tokenCliente, { endereco: ENDERECO });

  // Fixa: R$ 6,00 em qualquer endereço.
  assert.deepEqual((await cotar()).json, { modo: 'FIXA', taxaCentavos: 600, distanciaMetros: null, estimada: false });

  // Por distância: base R$ 6,00 com 2 km incluídos + R$ 1,50 por km. 3,1 km → R$ 7,65 → arredonda para R$ 8,00.
  const r = await chamar('PATCH', '/minha-loja', loja.tokenLoja, {
    modoTaxa: 'DISTANCIA', freteBaseCentavos: 600, freteKmIncluidos: 2, fretePorKmCentavos: 150, raioEntregaKm: 8, localizacao: LOJA,
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.frete.modo, 'DISTANCIA');
  assert.equal(r.json.localizacaoDefinida, true);
  assert.equal(r.json.mapasLigados, true, 'a loja vê que o servidor mede distâncias');
  const publica = (await chamar('GET', `/lojas/${loja.lojaId}`)).json.loja;
  assert.equal(publica.taxaEntregaAPartirDe, true);
  assert.equal(publica.taxaEntregaCentavos, 600);
  const cotacao = (await cotar()).json;
  assert.equal(cotacao.taxaCentavos, 800);
  assert.ok(cotacao.distanciaMetros > 3000 && cotacao.distanciaMetros < 3200);

  // O pedido usa o mesmo cálculo; taxa mandada pelo app é ignorada.
  const p = await pedir(api, tokenCliente, loja.lojaId, loja.produtoId, { taxaEntregaCentavos: 0, frete: 0 });
  assert.equal(p.status, 201, JSON.stringify(p.json));
  assert.equal(p.json.taxaEntregaCentavos, 800);
  assert.equal(p.json.totalCentavos, 3990 + 800);
  const [salvo] = await banco.query('select distancia_metros, endereco from pedidos where id = $1', [p.json.id]);
  assert.ok(salvo.distancia_metros > 3000);
  assert.ok(!JSON.stringify(salvo.endereco).includes('-20.11'), 'o ponto do cliente fica cifrado');
  assert.equal(mapas.consultas, 1, 'o mesmo endereço é consultado uma vez só (cache)');

  // Fora do raio.
  await chamar('PATCH', '/minha-loja', loja.tokenLoja, { raioEntregaKm: 2 });
  assert.equal((await cotar()).status, 409);
  assert.match((await pedir(api, tokenCliente, loja.lojaId, loja.produtoId)).json.erro, /fora da área de entrega/);
});

test('frete: sem serviço de mapas usa a linha reta com o ponto do celular, ou a taxa fixa se não der para medir', async (t) => {
  const api = await subirApi(); // sem mapas
  t.after(api.fechar);
  const { chamar } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(41))).json.token;
  assert.equal((await chamar('GET', '/minha-loja', loja.tokenLoja)).json.mapasLigados, false, 'a loja vê que ainda não dá para medir');
  await chamar('PATCH', '/minha-loja', loja.tokenLoja, { modoTaxa: 'DISTANCIA', localizacao: LOJA, raioEntregaKm: 10 });
  const semPonto = (await chamar('POST', `/lojas/${loja.lojaId}/frete`, tokenCliente, { endereco: ENDERECO })).json;
  assert.deepEqual([semPonto.taxaCentavos, semPonto.estimada], [600, true], 'sem medir, cobra a taxa fixa');
  const comPonto = (await chamar('POST', `/lojas/${loja.lojaId}/frete`, tokenCliente, { endereco: ENDERECO, ponto: CASA })).json;
  assert.equal(comPonto.estimada, true);
  assert.ok(comPonto.distanciaMetros > 3900 && comPonto.distanciaMetros < 4200, 'linha reta × 1,3');
  assert.equal(comPonto.taxaCentavos, 950, '4,03 km: R$ 6,00 + 2,03 × R$ 1,50 = R$ 9,05 → R$ 9,50');
});

test('frete: configurações inválidas e quem não é dono são recusados; cotação exige login', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(42))).json.token;
  for (const corpo of [
    { modoTaxa: 'GRATIS' },
    { freteBaseCentavos: -1 },
    { freteBaseCentavos: 1.5 },
    { fretePorKmCentavos: 99999 },
    { raioEntregaKm: 0 },
    { raioEntregaKm: '10' },
    { localizacao: { lat: 999, lng: 0 } },
    { localizacao: 'aqui' },
  ]) {
    assert.equal((await chamar('PATCH', '/minha-loja', loja.tokenLoja, corpo)).status, 400, JSON.stringify(corpo));
  }
  assert.equal((await chamar('PATCH', '/minha-loja', tokenCliente, { modoTaxa: 'DISTANCIA' })).status, 403);
  assert.equal((await chamar('POST', `/lojas/${loja.lojaId}/frete`, undefined, { endereco: ENDERECO })).status, 401);
  assert.equal((await chamar('POST', `/lojas/${loja.lojaId}/frete`, tokenCliente, { endereco: { cep: 'x' } })).status, 400);
});
