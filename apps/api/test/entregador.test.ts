import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cnhValida, aceitesAtuais } from '@ilook/shared';
import { LOJISTA, admin, cliente, cpf, letras, lojaAberta, pedidoPago, subirApi, type Api } from './ajuda';

import { dadosEntregador, entregadorPronto, LOJA_LAT, LOJA_LNG } from './entregador-fixture';

async function codigoRetiradaDaLoja(api: Api, tokenLoja: string, pedidoId: string) {
  const lista = await api.chamar('GET','/minha-loja/pedidos',tokenLoja);
  const pedido = lista.json.find((p: any) => p.id === pedidoId);
  assert.match(pedido?.codigoRetirada ?? '', /^\d{4}$/, 'a loja recebe o PIN de retirada');
  return pedido.codigoRetirada as string;
}

/** Pedido pago, aceito e pronto, com a loja chamando entregador. */
async function pedidoChamandoEntregador(api: Api) {
  const { chamar, banco } = api;
  const tokenAdmin = await admin(api);
  const loja = await lojaAberta(api, tokenAdmin);
  await banco.query('update lojas set lat = $2, lng = $3 where id = $1', [loja.lojaId, LOJA_LAT, LOJA_LNG]);
  assert.equal((await chamar('PATCH', '/minha-loja', loja.tokenLoja, { acrescimoMaximoEntregadorCentavos: 400 })).json.acrescimoMaximoEntregadorCentavos, 400);
  const tokenCliente = (await chamar('POST', '/contas/cliente', undefined, cliente(20))).json.token;
  const pedido = await pedidoPago(api, tokenCliente, loja.lojaId, loja.produtoId);
  for (const para of ['ACEITO', 'EM_PREPARO', 'PRONTO', 'BUSCANDO_ENTREGADOR']) {
    assert.equal((await chamar('POST', `/minha-loja/pedidos/${pedido.id}/status`, loja.tokenLoja, { para })).status, 200);
  }
  const atualizado=await chamar('GET',`/pedidos/${pedido.id}`,tokenCliente);
  return { tokenAdmin, loja, tokenCliente, pedido:{...pedido,codigoEntrega:atualizado.json.codigoEntrega} };
}

test('entregador: cadastro, aprovação, oferta em rodadas, coleta, entrega com código, ganhos e repasse', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const { tokenAdmin, loja, tokenCliente, pedido } = await pedidoChamandoEntregador(api);
  const ana = await entregadorPronto(api, tokenAdmin, 1);
  const beto = await entregadorPronto(api, tokenAdmin, 2);

  // Dados do entregador cifrados no banco.
  const [e] = await banco.query("select placa, cnh, chave_pix from entregadores e join usuarios u on u.id = e.usuario_id where u.email = 'entregador1@teste.com'");
  for (const campo of ['placa', 'cnh', 'chave_pix']) assert.match(e[campo], /^v1\./, `${campo} cifrado`);

  // Rodada 1: sem acréscimo, e só o bairro do destino.
  let ofertas = (await chamar('GET', '/entregador/ofertas', ana)).json;
  assert.equal(ofertas.length, 1);
  assert.equal(ofertas[0].pedidoId, pedido.id);
  assert.equal(ofertas[0].valorCentavos, 600);
  assert.equal(ofertas[0].destino.bairro, 'Centro');
  assert.equal(ofertas[0].destino.logradouro, undefined, 'antes de aceitar, nada de endereço completo');
  assert.ok(ofertas[0].distanciaColetaMetros > 400 && ofertas[0].distanciaColetaMetros < 700);

  // Ninguém aceitou em 70 s: rodada 3, acréscimo de R$ 4,00 (o máximo que a loja autorizou).
  await banco.query(`update pedidos set chamado_em = now() - interval '70 seconds' where id = $1`, [pedido.id]);
  ofertas = (await chamar('GET', '/entregador/ofertas', ana)).json;
  assert.equal(ofertas[0].rodada, 3);
  assert.equal(ofertas[0].valorCentavos, 1000);

  // Ana e Beto aceitam ao mesmo tempo: só um leva.
  const [ra, rb] = await Promise.all([
    chamar('POST', `/entregador/ofertas/${pedido.id}/aceitar`, ana),
    chamar('POST', `/entregador/ofertas/${pedido.id}/aceitar`, beto),
  ]);
  assert.deepEqual([ra.status, rb.status].sort(), [200, 409]);
  const [quem, outro] = ra.status === 200 ? [ana, beto] : [beto, ana];
  let corrida = (ra.status === 200 ? ra : rb).json;
  assert.equal(corrida.status, 'ENTREGADOR_A_CAMINHO');
  const tentativaSaida = await chamar('POST', '/sessoes/encerrar-todas', quem, { senha: dadosEntregador(quem === ana ? 1 : 2).senha });
  assert.equal(tentativaSaida.status, 409, 'não interrompe uma entrega com logout global');
  assert.equal((await chamar('GET','/eu',quem)).status,200);
  assert.equal(corrida.destino.logradouro, undefined);
  assert.equal((await chamar('GET', '/entregador/ofertas', outro)).json.length, 0, 'a corrida sumiu para o outro');

  // Rastreio: a loja vê o entregador vindo; o cliente ainda não vê a posição.
  assert.ok((await chamar('GET', `/minha-loja/pedidos/${pedido.id}/rastreio`, loja.tokenLoja)).json.posicao);
  const rCliente = (await chamar('GET', `/pedidos/${pedido.id}/rastreio`, tokenCliente)).json;
  assert.equal(rCliente.posicao, null);
  assert.match(rCliente.entregador.nome, /^Entregador$/);

  // Outro entregador não mexe na corrida.
  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/status`, outro, { para: 'ENTREGADOR_NA_LOJA' })).status, 404);
  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/finalizar`, outro, { codigo: pedido.codigoEntrega })).status, 404);

  corrida = (await chamar('POST', `/entregador/corrida/${pedido.id}/status`, quem, { para: 'ENTREGADOR_NA_LOJA' })).json.corrida;
  assert.equal(corrida.status, 'ENTREGADOR_NA_LOJA');
  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/status`, quem, { para: 'ENTREGUE' })).status, 400, 'entregue só com o código');
  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/status`, quem, { para: 'EM_ROTA' })).status,409,'não ignora PIN de coleta');
  const retirada = await codigoRetiradaDaLoja(api,loja.tokenLoja,pedido.id);
  assert.equal((await chamar('POST',`/entregador/corrida/${pedido.id}/coleta`,quem,{codigo:retirada==='9999'?'0000':'9999'})).status,409,'PIN incorreto não inicia a corrida');
  corrida = (await chamar('POST', `/entregador/corrida/${pedido.id}/coleta`, quem, { codigo: retirada })).json.corrida;
  assert.equal(corrida.destino.logradouro, 'Rua Goiás', 'depois da coleta, endereço completo');
  assert.equal(corrida.destino.clienteNome, 'Cliente');
  assert.equal(corrida.codigoEntrega, undefined, 'o código nunca aparece para o entregador');
  assert.ok((await chamar('GET', `/pedidos/${pedido.id}/rastreio`, tokenCliente)).json.posicao, 'agora o cliente vê o entregador');
  assert.equal((await chamar('GET', `/minha-loja/pedidos/${pedido.id}/rastreio`, loja.tokenLoja)).json.posicao, null);

  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/finalizar`, quem, { codigo: pedido.codigoEntrega })).status, 409, 'precisa chegar antes');
  await chamar('POST', `/entregador/corrida/${pedido.id}/status`, quem, { para: 'ENTREGADOR_NO_DESTINO' });
  const errado = pedido.codigoEntrega === '1234' ? '4321' : '1234';
  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/finalizar`, quem, { codigo: errado })).status, 400);
  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/finalizar`, quem, { codigo: pedido.codigoEntrega })).json.status, 'ENTREGUE');
  assert.equal((await chamar('GET', `/pedidos/${pedido.id}`, tokenCliente)).json.status, 'ENTREGUE');

  // Dinheiro: entregador recebe taxa + acréscimo; o acréscimo sai da parte da loja.
  const ganhos = (await chamar('GET', '/entregador/ganhos', quem)).json;
  assert.equal(ganhos.aReceberCentavos, 1000);
  assert.equal(ganhos.entregas[0].status,'CARTEIRA');
  assert.equal((await chamar('GET','/entregador/carteira',quem)).json.disponivelCentavos,1000);
  const [rep] = await banco.query('select valor_centavos, comissao_centavos from repasses where pedido_id = $1', [pedido.id]);
  assert.equal(rep.valor_centavos, 3990 - rep.comissao_centavos - 400);
  const lista = (await chamar('GET', '/admin/ganhos-entregadores?status=CARTEIRA', tokenAdmin)).json;
  assert.equal(lista.length, 1);
  assert.equal(lista[0].chavePix, dadosEntregador(quem === ana ? 1 : 2).cpf);
  assert.equal((await chamar('POST', `/admin/ganhos-entregadores/${pedido.id}/pago`, tokenAdmin, { comprovante: 'E2E123456' })).status, 409,'saldo da carteira não pode ser marcado pago por rota de legado');
  assert.equal((await chamar('GET', '/admin/ganhos-entregadores', quem)).status, 403, 'entregador não vê o admin');
  void loja;
});

test('operação local: bloqueia despacho sem cidade operacional e exige revisão jurídica externa registrada',async(t)=>{
  const api=await subirApi();t.after(api.fechar);
  const {chamar,banco}=api;const tokenAdmin=await admin(api);const loja=await lojaAberta(api,tokenAdmin);
  const [cidade]=await banco.query<{municipio_ibge:string}>('select municipio_ibge from lojas where id=$1',[loja.lojaId]);
  await banco.query('update lojas set lat=$2,lng=$3 where id=$1',[loja.lojaId,LOJA_LAT,LOJA_LNG]);
  await banco.query('update operacao_cidades set ativo=false,revisao_juridica_externa=false,responsavel_revisao=null where municipio_ibge=$1',[cidade.municipio_ibge]);
  const tokenCliente=(await chamar('POST','/contas/cliente',undefined,cliente(77))).json.token;
  const pedido=await pedidoPago(api,tokenCliente,loja.lojaId,loja.produtoId);
  for(const para of ['ACEITO','EM_PREPARO','PRONTO'])assert.equal((await chamar('POST',`/minha-loja/pedidos/${pedido.id}/status`,loja.tokenLoja,{para})).status,200);
  const semOperacao=await chamar('POST',`/minha-loja/pedidos/${pedido.id}/status`,loja.tokenLoja,{para:'BUSCANDO_ENTREGADOR'});
  assert.equal(semOperacao.status,409);assert.match(semOperacao.json.erro,/operação logística ativa|revisão jurídica externa/i);
  const horarios=Object.fromEntries(['seg','ter','qua','qui','sex','sab','dom'].map((d)=>[d,{abre:'00:00',fecha:'00:00'}]));
  const dados={municipioIbge:cidade.municipio_ibge,ativo:true,centro:{lat:-20.15,lng:-44.89},raioCoberturaKm:20,modalidades:['BICICLETA','MOTO'],maxEntregadores:20,maxPedidosAbertos:50,fusoHorario:'America/Sao_Paulo',horarios,revisaoJuridicaExterna:false,responsavelRevisao:'',referenciaRevisao:''};
  const negada=await chamar('PUT','/admin/operacoes/cidades',tokenAdmin,dados);
  assert.equal(negada.status,400,'não ativa cidade só por marcar o código');
  dados.revisaoJuridicaExterna=true;dados.responsavelRevisao='Responsável externo';
  assert.equal((await chamar('PUT','/admin/operacoes/cidades',tokenAdmin,dados)).status,200);
  const despachar=await chamar('POST',`/minha-loja/pedidos/${pedido.id}/status`,loja.tokenLoja,{para:'BUSCANDO_ENTREGADOR'});
  assert.equal(despachar.status,200,JSON.stringify(despachar.json));
});

test('OTP pode ser renovado somente pelo cliente ou loja e cada PIN antigo perde validade',async(t)=>{
  const api=await subirApi();t.after(api.fechar);
  const {chamar,banco}=api;const {tokenAdmin,loja,tokenCliente,pedido}=await pedidoChamandoEntregador(api);
  const entregador=await entregadorPronto(api,tokenAdmin,71);
  assert.equal((await chamar('POST',`/entregador/ofertas/${pedido.id}/aceitar`,entregador)).status,200);
  assert.equal((await chamar('POST',`/entregador/corrida/${pedido.id}/status`,entregador,{para:'ENTREGADOR_NA_LOJA'})).status,200);
  const pinOriginal=(await chamar('GET','/minha-loja/pedidos',loja.tokenLoja)).json.find((p:any)=>p.id===pedido.id).codigoRetirada;
  await banco.query("update pedidos set codigo_retirada_gerado_em=now()-interval '10 minutes' where id=$1",[pedido.id]);
  assert.equal((await chamar('POST',`/minha-loja/pedidos/${pedido.id}/codigo-retirada/renovar`,loja.tokenLoja,{})).status,200);
  const pinRenovado=(await chamar('GET','/minha-loja/pedidos',loja.tokenLoja)).json.find((p:any)=>p.id===pedido.id).codigoRetirada;
  assert.equal((await chamar('POST',`/entregador/corrida/${pedido.id}/coleta`,entregador,{codigo:pinOriginal})).status,409,'PIN de retirada anterior é inválido');
  assert.equal((await chamar('POST',`/entregador/corrida/${pedido.id}/coleta`,entregador,{codigo:pinRenovado})).status,200);
  assert.equal((await chamar('POST','/entregador/localizacao/consentimento',entregador,{aceito:false})).status,200,'o entregador pode parar de compartilhar mesmo durante uma corrida');
  const cadastroRevogado = (await chamar('GET','/entregador/eu',entregador)).json;
  assert.equal(cadastroRevogado.localizacaoConsentida, false);
  assert.equal(cadastroRevogado.temPosicao, false);
  assert.equal((await chamar('PUT','/entregador/posicao',entregador,{lat:LOJA_LAT,lng:LOJA_LNG})).status,409,'pontos seguintes deixam de ser aceitos após revogação');
  assert.equal((await chamar('POST',`/entregador/corrida/${pedido.id}/status`,entregador,{para:'ENTREGADOR_NO_DESTINO'})).status,200);
  await banco.query("update pedidos set codigo_entrega_gerado_em=now()-interval '10 minutes' where id=$1",[pedido.id]);
  assert.equal((await chamar('POST',`/pedidos/${pedido.id}/codigo-entrega/renovar`,tokenCliente,{})).status,200);
  const codigoNovo=(await chamar('GET',`/pedidos/${pedido.id}`,tokenCliente)).json.codigoEntrega;
  assert.equal((await chamar('POST',`/entregador/corrida/${pedido.id}/finalizar`,entregador,{codigo:pedido.codigoEntrega})).status,400,'PIN de entrega anterior é inválido');
  assert.equal((await chamar('POST',`/entregador/corrida/${pedido.id}/finalizar`,entregador,{codigo:codigoNovo})).status,200);
  const consentimento=(await banco.query('select encerrado_em,revogado_em from consentimento_localizacao_entregador where usuario_id=(select usuario_id from entregadores where id=(select entregador_id from pedidos where id=$1)) order by id desc limit 1',[pedido.id]))[0];
  assert.ok(consentimento.encerrado_em||consentimento.revogado_em,'consentimento foi encerrado ou revogado');
});

test('exceção de entrega exige admin, justificativa e registro de auditoria',async(t)=>{
  const api=await subirApi();t.after(api.fechar);
  const {chamar,banco}=api;const {tokenAdmin,loja,pedido}=await pedidoChamandoEntregador(api);
  const entregador=await entregadorPronto(api,tokenAdmin,72);
  await chamar('POST',`/entregador/ofertas/${pedido.id}/aceitar`,entregador);
  await chamar('POST',`/entregador/corrida/${pedido.id}/status`,entregador,{para:'ENTREGADOR_NA_LOJA'});
  const pin=(await chamar('GET','/minha-loja/pedidos',loja.tokenLoja)).json.find((p:any)=>p.id===pedido.id).codigoRetirada;
  await chamar('POST',`/entregador/corrida/${pedido.id}/coleta`,entregador,{codigo:pin});
  await chamar('POST',`/entregador/corrida/${pedido.id}/status`,entregador,{para:'PROBLEMA_NA_ENTREGA'});
  assert.equal((await chamar('GET','/admin/entregas-revisao',tokenAdmin)).json[0].id,pedido.id);
  assert.equal((await chamar('POST',`/admin/pedidos/${pedido.id}/confirmar-entrega-revisada`,entregador,{motivo:'Entrega confirmada'})).status,403);
  assert.equal((await chamar('POST',`/admin/pedidos/${pedido.id}/confirmar-entrega-revisada`,tokenAdmin,{motivo:'curto'})).status,400);
  assert.equal((await chamar('POST',`/admin/pedidos/${pedido.id}/confirmar-entrega-revisada`,tokenAdmin,{motivo:'Cliente confirmou pelo suporte e comprovante verificado'})).json.status,'ENTREGUE');
  const [audit]=await banco.query('select admin_id,motivo from auditoria_entrega_revisada where pedido_id=$1',[pedido.id]);
  assert.match(audit.motivo,/comprovante verificado/);
  assert.equal((await chamar('GET','/admin/entregas-revisao',tokenAdmin)).json.length,0);
});

test('entregador: longe não recebe a oferta; desistir devolve a corrida; um por vez; regras de acesso', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar, banco } = api;
  const { tokenAdmin, pedido, tokenCliente } = await pedidoChamandoEntregador(api);
  const longe = await entregadorPronto(api, tokenAdmin, 3, { lat: LOJA_LAT + 0.5, lng: LOJA_LNG }); // ~55 km
  assert.equal((await chamar('GET', '/entregador/ofertas', longe)).json.length, 0);
  assert.equal((await chamar('POST', `/entregador/ofertas/${pedido.id}/aceitar`, longe)).status, 409, 'aceitar pelo id não fura o raio');

  const perto = await entregadorPronto(api, tokenAdmin, 4);
  await banco.query(`update pedidos set chamado_em = now() - interval '70 seconds' where id = $1`, [pedido.id]);
  assert.equal((await chamar('POST', `/entregador/ofertas/${pedido.id}/aceitar`, perto)).status, 200);
  const [comAcrescimo] = await banco.query('select acrescimo_entregador_centavos from pedidos where id = $1', [pedido.id]);
  assert.equal(comAcrescimo.acrescimo_entregador_centavos, 400);
  // Desistir: volta a buscar, sem entregador e sem acréscimo.
  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/status`, perto, { para: 'BUSCANDO_ENTREGADOR' })).status, 200);
  const [p] = await banco.query('select status, entregador_id, acrescimo_entregador_centavos from pedidos where id = $1', [pedido.id]);
  assert.deepEqual(p, { status: 'BUSCANDO_ENTREGADOR', entregador_id: null, acrescimo_entregador_centavos: 0 });
  assert.equal((await chamar('GET', '/entregador/ofertas', perto)).json.length, 1, 'oferta volta');

  // Um por vez: com uma corrida em andamento, não aceita outra (nem vê ofertas).
  assert.equal((await chamar('POST', `/entregador/ofertas/${pedido.id}/aceitar`, perto)).status, 200);
  assert.deepEqual((await chamar('GET', '/entregador/ofertas', perto)).json, []);

  // Acessos: cliente não é entregador; posição inválida; posição demais.
  assert.equal((await chamar('GET', '/entregador/eu', tokenCliente)).status, 403);
  assert.equal((await chamar('GET', '/entregador/ofertas', tokenCliente)).status, 403);
  for (const pos of [{ lat: 200, lng: 0 }, { lat: '1', lng: '2' }, { lat: 0, lng: 0 }, {}]) {
    assert.equal((await chamar('PUT', '/entregador/posicao', perto, pos)).status, 400, JSON.stringify(pos));
  }
  let barrado = false;
  for (let i = 0; i < 70; i++) {
    if ((await chamar('PUT', '/entregador/posicao', perto, { lat: LOJA_LAT, lng: LOJA_LNG })).status === 429) barrado = true;
  }
  assert.ok(barrado, 'mais de 60 posições por minuto é barrado');
  // A loja simulando entregador (só desenvolvimento) não mexe em pedido com entregador de verdade.
  const lojaToken = (await chamar('POST', '/sessoes', undefined, { email: LOJISTA.respEmail, senha: LOJISTA.senha })).json.token;
  assert.equal((await chamar('POST', `/dev/entregador/${pedido.id}`, lojaToken)).status, 409);
});

test('entregador: cadastro recusa dados errados, CPF repetido e chave Pix de outra pessoa', async (t) => {
  const api = await subirApi();
  t.after(api.fechar);
  const { chamar } = api;
  const base = dadosEntregador(5);
  for (const [campo, valor] of [
    ['placa', 'XX'],
    ['cnh', base.cnh.slice(0, 10) + String((Number(base.cnh[10]) + 1) % 10)],
    ['categoriaCnh', 'B'],
    ['nascimento', '10/10/2008'],
    ['primeiraHabilitacao', '01/01/2026'],
    ['chavePix', cpf(999)],
    ['veiculo', 'AVIAO'],
    ['declaracao', false],
  ] as const) {
    // Cada tentativa de um IP diferente (o limite de cadastros por IP é testado em seguranca.test.ts).
    const r = await api.app.inject({ method: 'POST', url: '/contas/entregador', payload: { ...base, [campo]: valor }, remoteAddress: `10.9.0.${campo.length}` });
    assert.equal(r.statusCode, 400, `${campo}=${valor} deveria ser recusado`);
  }
  const bike = await chamar('POST', '/contas/entregador', undefined, { ...base, veiculo: 'BICICLETA', placa: '', cnh: '', categoriaCnh: '', primeiraHabilitacao: '' });
  assert.equal(bike.status, 201, 'bicicleta não precisa de CNH');
  const repetido = await chamar('POST', '/contas/entregador', undefined, { ...base, email: 'outro@teste.com' });
  assert.equal(repetido.status, 409);
  // Cliente que já tem conta vira entregador sem repetir os dados pessoais.
  const conta = (await chamar('POST', '/contas/cliente', undefined, cliente(30))).json;
  const virou = await chamar('POST', '/contas/entregador', conta.token, { veiculo: 'BICICLETA', chavePix: cliente(30).cpf, declaracao: true, aceites: aceitesAtuais('ENTREGADOR') });
  assert.equal(virou.status, 201, JSON.stringify(virou.json));
  assert.equal(virou.json.token, null);
  assert.equal((await chamar('GET', '/eu', conta.token)).json.entregador.situacao, 'EM_ANALISE');
  assert.equal((await chamar('POST', '/contas/entregador', conta.token, { veiculo: 'BICICLETA', chavePix: cliente(30).cpf, declaracao: true, aceites: aceitesAtuais('ENTREGADOR') })).status, 409);
});

/** Mercado Pago Payouts de mentira: guarda as transferências; a primeira chamada pode falhar (erro 500). */
class PayoutsDeTeste {
  resposta: Record<string,unknown> = {};
  transferencias: { repasseId: string; valorCentavos: number; chavePix: string; tipoChave: string; descricao?: string }[] = [];
  falharUmaVez = true;
  async criarTransferenciaPix(e: any) {
    if (this.falharUmaVez) {
      this.falharUmaVez = false;
      const { ErroMercadoPago } = await import('../src/mercadopago/cliente');
      throw new ErroMercadoPago(500, { message: 'instável' });
    }
    this.transferencias.push(e);
    return { payoutId: `PO${this.transferencias.length}`, transacaoId: `TX${this.transferencias.length}` };
  }
  async obterTransacao(payoutId: string, transacaoId: string) {
    const envio = this.transferencias[Number(transacaoId.slice(2))-1];
    return { id: transacaoId, payoutId, status: 'success', detalhe: 'accredited', moeda:'BRL',
      valorCentavos:envio.valorCentavos, referencia:envio.repasseId, ...this.resposta };
  }
}

test('Payouts: repasse da loja e saque Pix do entregador são separados, idempotentes e conciliados', async (t) => {
  const payouts = new PayoutsDeTeste();
  const api = await subirApi({ payouts });
  t.after(api.fechar);
  const { chamar, banco } = api;
  const { tokenAdmin, loja, pedido } = await pedidoChamandoEntregador(api);
  const ent = await entregadorPronto(api, tokenAdmin, 6);
  api.config.repassesAutomaticosHabilitados = true;
  const excluirEntregador = () => chamar('POST','/contas/excluir',ent,{senha:dadosEntregador(6).senha});
  const excluirLoja = () => chamar('POST','/contas/excluir',loja.tokenLoja,{senha:LOJISTA.senha});
  await banco.query(`update pedidos set chamado_em = now() - interval '70 seconds' where id = $1`, [pedido.id]);
  assert.equal((await chamar('POST', `/entregador/ofertas/${pedido.id}/aceitar`, ent)).status, 200);
  for (const para of ['ENTREGADOR_NA_LOJA']) {
    await chamar('POST', `/entregador/corrida/${pedido.id}/status`, ent, { para });
  }
  const retirada = await codigoRetiradaDaLoja(api,loja.tokenLoja,pedido.id);
  await chamar('POST',`/entregador/corrida/${pedido.id}/coleta`,ent,{codigo:retirada});
  for (const para of ['ENTREGADOR_NO_DESTINO']) await chamar('POST', `/entregador/corrida/${pedido.id}/status`, ent, { para });
  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/finalizar`, ent, { codigo: pedido.codigoEntrega })).status, 200);

  // A 1ª transferência falhou (instável): fica para tentar de novo, sem perder a chave de idempotência.
  const estado = async () => ({ loja: (await banco.query('select status, tentativas from repasses where pedido_id = $1', [pedido.id]))[0], entregador: (await banco.query('select status from ganhos_entregador where pedido_id = $1', [pedido.id]))[0] });
  let e = await estado();
  assert.equal(e.loja.status,'A_PAGAR');
  assert.equal(e.entregador.status,'CARTEIRA');
  const financeiro = async () => (await chamar('GET','/minha-loja/financeiro',loja.tokenLoja)).json;
  const inicial = await financeiro();
  assert.equal(inicial.recebidoCentavos,0);
  assert.ok(inicial.aReceberCentavos>0);
  assert.equal((await chamar('POST', '/admin/repasses/'+inicial.repasses[0].id+'/pago',tokenAdmin,
    {comprovante:'nao-duplicar'})).status,409,'tentativa externa pendente impede baixa manual');

  const { processarFilaRepasses } = await import('../src/servicos/repasses');
  const ctx = { banco, payouts: payouts as any, config: api.config, log: { info() {}, warn() {}, error() {} } };
  await banco.query(`update repasses set tentar_depois = now() where pedido_id = $1`, [pedido.id]);
  api.config.repassesAutomaticosHabilitados = false;
  await processarFilaRepasses(ctx);
  assert.equal(payouts.transferencias.length,0,'pausar repasses impede nova tentativa');
  api.config.repassesAutomaticosHabilitados = true;
  await processarFilaRepasses(ctx);
  e = await estado();
  assert.equal((await excluirLoja()).status,409,'um repasse enviado ainda não foi liquidado');
  assert.match((await excluirEntregador()).json.erro,/saldo na carteira/);
  assert.ok(['ENVIADO', 'PAGO'].includes(e.loja.status), JSON.stringify(e));
  assert.equal(e.entregador.status,'CARTEIRA','não envia automaticamente o saldo do entregador');
  assert.equal(payouts.transferencias.length,1,'a fila paga somente o repasse da loja');
  const paraLoja = payouts.transferencias[0];
  assert.equal(paraLoja.descricao, 'Repasse loja Ilook');
  assert.equal(paraLoja.valorCentavos,inicial.aReceberCentavos);
  const callbackLoja=()=>chamar('POST','/webhooks/mercadopago/payouts',undefined,{payout:{id:'PO1'},id:'TX1'});
  for (const resposta of [{status:'processed',detalhe:'approved'}, {detalhe:'in_progress'},
    {valorCentavos:1}, {referencia:'outra-loja'}, {moeda:'USD'}, {id:'outra-transacao'}, {payoutId:'outro-lote'}]) {
    payouts.resposta=resposta;
    await callbackLoja();
    const pendente=await financeiro();
    assert.equal(pendente.recebidoCentavos,0);
    assert.equal(pendente.repasses[0].status,'ENVIADO');
    assert.equal(pendente.repasses[0].pagoEm,null);
  }
  payouts.resposta={};
  api.config.repassesAutomaticosHabilitados = false;
  await banco.query('update repasses set tentar_depois=now() where pedido_id=$1',[pedido.id]);
  await processarFilaRepasses(ctx);
  assert.equal((await estado()).loja.status,'PAGO','conciliação mesmo com novos repasses pausados');
  await callbackLoja();
  await callbackLoja();
  const creditado=await financeiro();
  assert.equal(creditado.recebidoCentavos,paraLoja.valorCentavos);
  assert.equal(creditado.aReceberCentavos,0);
  assert.equal(creditado.repasses[0].confirmacao,'PAYOUTS');
  assert.equal(creditado.repasses[0].transacaoPix,'TX1');
  assert.ok(creditado.repasses[0].pagoEm);

  assert.equal((await chamar('GET','/entregador/carteira',ent)).json.saquesHabilitados,false);
  assert.equal((await chamar('POST','/entregador/saques',ent,{valorCentavos:1000})).status,409);
  assert.equal((await chamar('GET','/entregador/carteira',ent)).json.disponivelCentavos,1000);
  api.config.saquesPixHabilitados=true; // Ativa apenas com o provedor falso desta suíte.
  assert.equal((await chamar('GET','/entregador/carteira',ent)).json.saquesHabilitados,true);
  const solicitado=await chamar('POST','/entregador/saques',ent,{valorCentavos:1000});
  assert.equal(solicitado.status,201,JSON.stringify(solicitado.json));
  assert.match((await excluirEntregador()).json.erro,/saque em andamento/);
  const { processarFila: processarFilaSaques } = await import('../src/servicos/saques');
  const ctxSaque={...ctx,config:api.config};
  // Um pedido de saque aprovado pode perder a validação antes da execução da fila.
  const [titular]=await banco.query('select entregador_id from saques_entregador where id=$1',[solicitado.json.id]);
  await banco.query('update entregadores set chave_pix_validada_em=null where id=$1',[titular.entregador_id]);
  await processarFilaSaques(ctxSaque);
  assert.equal(payouts.transferencias.length,1,'não enviar saque após perda da validação da chave');
  assert.equal((await banco.query('select status from saques_entregador where id=$1',[solicitado.json.id]))[0].status,'SOLICITADO');
  await banco.query('update entregadores set chave_pix_validada_em=now() where id=$1',[titular.entregador_id]);
  await banco.query('update saques_entregador set tentar_depois=now() where id=$1',[solicitado.json.id]);
  await processarFilaSaques(ctxSaque);
  const [{mp_payout_id,mp_transacao_id}] = await banco.query('select mp_payout_id,mp_transacao_id from saques_entregador where id=$1',[solicitado.json.id]);
  assert.equal(payouts.transferencias.length,2,'um Pix solicitado pelo entregador');
  const transferencia=payouts.transferencias.find((x)=>x.repasseId===`saque_${solicitado.json.id}`)!;
  assert.equal(transferencia.valorCentavos,1000);
  assert.equal(transferencia.chavePix,dadosEntregador(6).cpf);
  assert.equal(transferencia.tipoChave,'CPF');
  assert.equal(transferencia.descricao,'Saque iLook Entregador');
  assert.equal((await excluirEntregador()).status,409);
  api.config.saquesPixHabilitados=false;
  await banco.query('update saques_entregador set tentar_depois=now() where id=$1',[solicitado.json.id]);
  await processarFilaSaques(ctxSaque);
  assert.equal((await banco.query('select status from saques_entregador where id=$1',[solicitado.json.id]))[0].status,'PAGO');

  // Callback é conferido por consulta autenticada ao provedor; repetição não duplica transferência.
  const aviso = await chamar('POST', '/webhooks/mercadopago/payouts', undefined, { payout: { id: mp_payout_id }, id: mp_transacao_id });
  assert.equal(aviso.json.resultado, 'processada');
  await banco.query(`update repasses set tentar_depois = now() where pedido_id = $1`, [pedido.id]);
  await processarFilaRepasses(ctx);
  await processarFilaSaques(ctxSaque);
  e = await estado();
  assert.equal(payouts.transferencias.length, 2, 'confirmar não manda dinheiro de novo');
  assert.equal((await banco.query('select status from saques_entregador where id=$1',[solicitado.json.id]))[0].status,'PAGO');
  assert.equal(e.loja.status, 'PAGO');
  payouts.resposta={status:'refunded',detalhe:'refunded'};
  await callbackLoja();
  assert.equal((await financeiro()).recebidoCentavos,0);
  assert.equal((await financeiro()).repasses[0].status,'BLOQUEADO');
  assert.equal((await excluirLoja()).status,409);
  assert.equal((await excluirEntregador()).status,204,'histórico pago com saldo zerado permite exclusão');
  assert.equal((await chamar('GET','/eu',ent)).status,401);
  assert.equal(payouts.transferencias.length,2);
  // Aviso inventado é ignorado (não consulta nada).
  assert.equal((await chamar('POST', '/webhooks/mercadopago/payouts', undefined, { payout: { id: 'PO999' }, id: 'TX999' })).json.resultado, 'ignorada');
});

test('Payouts: entregador bloqueado não consegue sacar o saldo da carteira', async (t) => {
  const payouts = new PayoutsDeTeste();
  payouts.falharUmaVez = false;
  const api = await subirApi({ payouts });
  t.after(api.fechar);
  const { chamar, banco } = api;
  const { tokenAdmin, loja, pedido } = await pedidoChamandoEntregador(api);
  const ent = await entregadorPronto(api, tokenAdmin, 7);
  await chamar('POST', `/entregador/ofertas/${pedido.id}/aceitar`, ent);
  await chamar('POST', `/entregador/corrida/${pedido.id}/status`, ent, { para:'ENTREGADOR_NA_LOJA' });
  const retirada=await codigoRetiradaDaLoja(api,loja.tokenLoja,pedido.id);
  await chamar('POST',`/entregador/corrida/${pedido.id}/coleta`,ent,{codigo:retirada});
  await chamar('POST', `/entregador/corrida/${pedido.id}/status`, ent, { para:'ENTREGADOR_NO_DESTINO' });
  const [{ entregador_id }] = await banco.query('select entregador_id from pedidos where id = $1', [pedido.id]);
  await chamar('POST', `/admin/entregadores/${entregador_id}/decisao`, tokenAdmin, { decisao: 'BLOQUEADO', motivo: 'Teste de bloqueio' });
  // Bloqueado não finaliza (nem recebe).
  assert.equal((await chamar('POST', `/entregador/corrida/${pedido.id}/finalizar`, ent, { codigo: pedido.codigoEntrega })).status, 200, 'entrega em curso pode ser encerrada');
  const [g] = await banco.query('select status from ganhos_entregador where pedido_id = $1', [pedido.id]);
  assert.equal(g.status, 'CARTEIRA','entrega finalizada credita saldo mas não envia Pix');
  assert.equal((await chamar('POST','/entregador/saques',ent,{valorCentavos:1000})).status,409,'conta bloqueada não saca');
  assert.ok(!payouts.transferencias.some((x) => x.repasseId.startsWith('saque_')));
});
