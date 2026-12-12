import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acoesDisponiveis,
  calcularDivisao,
  calcularTaxaPagamentoOnlineCentavos,
  calcularTaxaEntrega,
  codigoConfere,
  efeitoFinanceiro,
  estimarAntecipacao,
  formatarPercentual,
  formatarReais,
  gerarCodigoEntrega,
  INFO_STATUS,
  lerReais,
  LINHA_DO_TEMPO,
  mascararCEP,
  mascararCNPJ,
  mascararCPF,
  mascararData,
  mascararDinheiro,
  mascararDocumento,
  mascararPlaca,
  mascararTelefone,
  planoDoChamado,
  podeMudar,
  rodada,
  TRANSICOES,
} from '../src/index';

test('máscaras', () => {
  assert.equal(mascararCPF('52998224725'), '529.982.247-25');
  assert.equal(mascararCPF('529'), '529');
  assert.equal(mascararCPF('5299'), '529.9');
  assert.equal(mascararCNPJ('12abc34501de35'), '12.ABC.345/01DE-35');
  assert.equal(mascararDocumento('5299822472'), '529.982.247-2');
  assert.equal(mascararDocumento('12ABC'), '12.ABC');
  assert.equal(mascararDocumento('529982247251'), '52.998.224/7251');
  assert.equal(mascararCEP('35500001'), '35500-001');
  assert.equal(mascararTelefone('37999991234'), '(37) 99999-1234');
  assert.equal(mascararTelefone('3732221234'), '(37) 3222-1234');
  assert.equal(mascararTelefone('5537999991234'), '(37) 99999-1234');
  assert.equal(mascararData('07122008'), '07/12/2008');
  assert.equal(mascararPlaca('abc-1d23'), 'ABC1D23');
  assert.equal(mascararDinheiro('1234'), '12,34');
  assert.equal(mascararDinheiro('5'), '0,05');
  assert.equal(mascararDinheiro('123456'), '1.234,56');
  assert.equal(mascararDinheiro(''), '');
});

test('dinheiro em centavos', () => {
  assert.equal(formatarReais(123456), 'R$ 1.234,56');
  assert.equal(formatarReais(5), 'R$ 0,05');
  assert.equal(formatarReais(-1050), '-R$ 10,50');
  assert.equal(lerReais('1.234,56'), 123456);
  assert.equal(lerReais('R$ 12'), 1200);
  assert.equal(lerReais('abc'), null);
  assert.equal(formatarPercentual(500), '5%');
  assert.equal(formatarPercentual(125), '1,25%');
  assert.equal(formatarPercentual(150), '1,5%');
  assert.equal(formatarPercentual(1000), '10%');
});

test('máquina de estados do pedido', () => {
  assert.equal(Object.keys(INFO_STATUS).length, 17);
  for (const t of TRANSICOES) {
    assert.ok(INFO_STATUS[t.de], `status ${t.de}`);
    assert.ok(INFO_STATUS[t.para], `status ${t.para}`);
  }
  for (const s of LINHA_DO_TEMPO) assert.ok(INFO_STATUS[s]);

  assert.equal(podeMudar('PAGO', 'ACEITO', 'LOJA').ok, true);
  assert.equal(podeMudar('PAGO', 'ACEITO', 'CLIENTE').ok, false);
  assert.equal(podeMudar('AGUARDANDO_PAGAMENTO', 'PAGO', 'LOJA').ok, false, 'só o webhook confirma pagamento');
  assert.equal(podeMudar('AGUARDANDO_PAGAMENTO', 'PAGO', 'SISTEMA').ok, true);
  assert.equal(podeMudar('EM_PREPARO', 'ENTREGUE', 'LOJA').ok, false, 'não pula etapas');
  assert.equal(podeMudar('ENTREGUE', 'CANCELADO', 'ADMIN').ok, false, 'pedido encerrado');
  assert.equal(podeMudar('EM_ROTA', 'CANCELADO', 'ADMIN').ok, true);
  assert.equal(podeMudar('EM_ROTA', 'CANCELADO', 'LOJA').ok, false);

  assert.deepEqual(
    acoesDisponiveis('PAGO', 'LOJA').map((a) => a.para),
    ['ACEITO', 'RECUSADO'],
  );
  assert.deepEqual(acoesDisponiveis('EM_ROTA', 'LOJA'), []);
});

test('o dinheiro fica em garantia até a entrega', () => {
  assert.equal(efeitoFinanceiro('AGUARDANDO_PAGAMENTO', 'PAGO'), 'RETER_EM_GARANTIA');
  assert.equal(efeitoFinanceiro('ENTREGADOR_NO_DESTINO', 'ENTREGUE'), 'LIBERAR_GARANTIA');
  assert.equal(efeitoFinanceiro('EM_ROTA', 'CANCELADO'), 'ESTORNAR');
  assert.equal(efeitoFinanceiro('PAGO', 'RECUSADO'), 'ESTORNAR');
  assert.equal(efeitoFinanceiro('AGUARDANDO_PAGAMENTO', 'CANCELADO'), null, 'nada a estornar');
  assert.equal(efeitoFinanceiro('ACEITO', 'EM_PREPARO'), null);
});

test('código de entrega', () => {
  assert.equal(gerarCodigoEntrega(() => 0.0042), '0042');
  assert.equal(gerarCodigoEntrega(() => 0.99999), '9999');
  assert.equal(codigoConfere('0042', '0042'), true);
  assert.equal(codigoConfere('42', '0042'), false);
  assert.equal(codigoConfere('0043', '0042'), false);
});

test('chamado com sinal maior a cada rodada', () => {
  assert.deepEqual(rodada(800, 1), { numero: 1, valorCentavos: 800, acrescimoCentavos: 0, raioMetros: 3000, segundos: 30 });
  assert.equal(rodada(800, 3).valorCentavos, 1200);
  assert.equal(rodada(800, 3).raioMetros, 6000);
  assert.equal(rodada(800, 10).acrescimoCentavos, 1000, 'acréscimo tem teto');
  assert.equal(rodada(800, 10).raioMetros, 8000, 'raio tem teto');
  const plano = planoDoChamado(800);
  assert.equal(plano.length, 6);
  assert.ok(plano.every((r, i) => i === 0 || r.valorCentavos >= plano[i - 1].valorCentavos));
});

test('taxa de entrega', () => {
  assert.equal(calcularTaxaEntrega(1500), 600);
  assert.equal(calcularTaxaEntrega(5000), 1050);
  assert.equal(calcularTaxaEntrega(5300), 1100);
});

test('divisão do pagamento soma o total', () => {
  assert.equal(calcularTaxaPagamentoOnlineCentavos(10000, 0), 0, 'zero pontos-base não adiciona taxa comercial');
  const d = calcularDivisao({ subtotalCentavos: 10000, taxaEntregaCentavos: 800, acrescimoEntregadorCentavos: 200, comissaoBps: 500, taxaPagamentoOnlineBps: 0 });
  assert.deepEqual(d, { totalCentavos: 10800, lojaCentavos: 9300, entregadorCentavos: 1000, plataformaCentavos: 500 });
  assert.equal(d.lojaCentavos + d.entregadorCentavos + d.plataformaCentavos, d.totalCentavos);
  assert.throws(() => calcularDivisao({ subtotalCentavos: 100, taxaEntregaCentavos: 800, acrescimoEntregadorCentavos: 200, comissaoBps: 500 }));
});

test('estimativa de antecipação', () => {
  assert.deepEqual(estimarAntecipacao(100000, 30, 125), { custoCentavos: 1250, liquidoCentavos: 98750 });
  assert.deepEqual(estimarAntecipacao(100000, 0, 125), { custoCentavos: 0, liquidoCentavos: 100000 });
});
