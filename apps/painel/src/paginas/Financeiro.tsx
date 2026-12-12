import { useState } from 'react';
import {
  calcularDivisao,
  estimarAntecipacao,
  formatarPercentual,
  formatarReais,
  lerReais,
  mascararDinheiro,
  planoPorId,
  STATUS_COM_DINHEIRO_RETIDO,
  type DivisaoPagamento,
} from '@ilook/shared';
import { AvisoDev, Campo, Cartao } from '../componentes';
import { usePainel, type PedidoLoja } from '../dados';

/** Cartão de crédito à vista cai em 32 dias no gateway; Pix fica disponível ao liberar a garantia. */
const DIAS_CARTAO = 32;
const somarDias = (iso: string, dias: number) => new Date(new Date(iso).getTime() + dias * 86400000);
const data = (d: Date) => d.toLocaleDateString('pt-BR');

function situacaoDoDinheiro(p: PedidoLoja): { texto: string; classe: string } {
  if (STATUS_COM_DINHEIRO_RETIDO.includes(p.status)) return { texto: 'Em garantia', classe: 'amarela' };
  if (p.status === 'ENTREGUE') return { texto: 'Liberado', classe: 'verde' };
  return { texto: 'Estornado ao cliente', classe: 'vermelha' };
}

export function Financeiro() {
  const painel = usePainel();
  const plano = planoPorId(painel.loja!.plano);
  const vendas = painel.pedidos.filter((p) => !p.avulsa);
  const avulsas = painel.pedidos.filter((p) => p.avulsa && p.status === 'ENTREGUE');

  const divisao = (p: PedidoLoja): DivisaoPagamento =>
    calcularDivisao({
      subtotalCentavos: p.subtotalCentavos,
      taxaEntregaCentavos: p.taxaEntregaCentavos,
      acrescimoEntregadorCentavos: p.acrescimoCentavos,
      comissaoBps: plano.comissaoBps,
    });

  const soma = (lista: PedidoLoja[], f: (d: DivisaoPagamento) => number) => lista.reduce((s, p) => s + f(divisao(p)), 0);
  const emGarantia = vendas.filter((p) => STATUS_COM_DINHEIRO_RETIDO.includes(p.status));
  const liberados = vendas.filter((p) => p.status === 'ENTREGUE');
  const cartaoAReceber = liberados.filter((p) => p.pagamento === 'CARTAO' && somarDias(p.pagoEm, DIAS_CARTAO) > new Date());

  const [valorAntecipar, setValorAntecipar] = useState('');
  const [dias, setDias] = useState('30');
  const [taxa, setTaxa] = useState('1,25');
  const valorCentavos = lerReais(valorAntecipar) ?? 0;
  const taxaBps = Math.round(Number(taxa.replace(',', '.')) * 100);
  const diasN = Number(dias);
  const simulacaoValida = valorCentavos > 0 && diasN > 0 && diasN <= DIAS_CARTAO && taxaBps > 0 && taxaBps < 1000;
  const simulacao = simulacaoValida ? estimarAntecipacao(valorCentavos, diasN, taxaBps) : null;

  return (
    <>
      <div className="topo-pagina">
        <div>
          <h1>Financeiro</h1>
          <p>
            Plano {plano.nome}: {formatarReais(plano.mensalidadeCentavos)}/mês + {formatarPercentual(plano.comissaoBps)} por pedido.
          </p>
        </div>
      </div>
      <AvisoDev>Modo desenvolvimento: valores calculados sobre os pedidos fictícios desta tela. Nenhum dinheiro real.</AvisoDev>

      <div className="info">
        <strong>Como o dinheiro anda (igual ao iFood):</strong> o cliente paga no app e o valor fica <strong>em garantia</strong>.
        Quando o cliente confirma a entrega com o código, a garantia é encerrada e o valor é <strong>liberado</strong>: a sua
        parte vai para a conta da loja e a do entregador vai para ele. Se o pedido for cancelado ou recusado, o cliente
        recebe o valor de volta.
      </div>

      <div className="numeros">
        <div className="numero destaque">
          <span>Em garantia</span>
          <strong>{formatarReais(soma(emGarantia, (d) => d.lojaCentavos))}</strong>
          <small>{emGarantia.length} {emGarantia.length === 1 ? 'pedido aguardando' : 'pedidos aguardando'} entrega</small>
        </div>
        <div className="numero">
          <span>Liberado</span>
          <strong>{formatarReais(soma(liberados, (d) => d.lojaCentavos))}</strong>
          <small>{liberados.length} {liberados.length === 1 ? 'pedido entregue' : 'pedidos entregues'}</small>
        </div>
        <div className="numero">
          <span>Cartão a receber</span>
          <strong>{formatarReais(soma(cartaoAReceber, (d) => d.lojaCentavos))}</strong>
          <small>cai {DIAS_CARTAO} dias após o pagamento</small>
        </div>
        <div className="numero">
          <span>Comissões do Ilook</span>
          <strong>{formatarReais(soma(liberados, (d) => d.plataformaCentavos))}</strong>
          <small>sobre pedidos entregues</small>
        </div>
      </div>

      <Cartao titulo="Pedidos e divisão do pagamento">
        {vendas.length === 0 ? (
          <p className="suave">Nenhuma venda ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nº</th>
                <th>Dinheiro</th>
                <th className="num">Cliente pagou</th>
                <th className="num">Comissão</th>
                <th className="num">Entregador</th>
                <th className="num">Você recebe</th>
                <th>Previsão</th>
              </tr>
            </thead>
            <tbody>
              {vendas.map((p) => {
                const d = divisao(p);
                const s = situacaoDoDinheiro(p);
                const estornado = s.texto.startsWith('Estornado');
                return (
                  <tr key={p.id}>
                    <td>{p.numero}</td>
                    <td>
                      <span className={`etiqueta ${s.classe}`}>{s.texto}</span>
                    </td>
                    <td className="num">{formatarReais(d.totalCentavos)}</td>
                    <td className="num">{estornado ? '—' : formatarReais(d.plataformaCentavos)}</td>
                    <td className="num">{estornado ? '—' : formatarReais(d.entregadorCentavos)}</td>
                    <td className="num">
                      <strong>{estornado ? '—' : formatarReais(d.lojaCentavos)}</strong>
                    </td>
                    <td className="pequeno">
                      {estornado
                        ? '—'
                        : p.status !== 'ENTREGUE'
                          ? 'após a entrega'
                          : p.pagamento === 'PIX'
                            ? 'disponível (Pix)'
                            : `${data(somarDias(p.pagoEm, DIAS_CARTAO))} (cartão)`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {avulsas.length > 0 && (
          <p className="pequeno suave" style={{ marginTop: 12 }}>
            Entregas avulsas concluídas: {avulsas.length}, custo de{' '}
            {formatarReais(avulsas.reduce((s, p) => s + p.taxaEntregaCentavos + p.acrescimoCentavos, 0))} (cobrança da loja entra
            na fase do backend).
          </p>
        )}
      </Cartao>

      <Cartao titulo="Simular antecipação">
        <p className="suave pequeno" style={{ marginTop: 0 }}>
          Vendas no cartão caem em {DIAS_CARTAO} dias. Antecipar traz o dinheiro antes, com uma taxa do gateway de pagamento.
          Isto é só uma simulação: a antecipação de verdade entra na fase do backend.
        </p>
        <div className="grade">
          <Campo rotulo="Valor (R$)" valor={valorAntecipar} aoMudar={setValorAntecipar} mascara={mascararDinheiro} numerico largura="terco" placeholder="0,00" />
          <Campo rotulo="Dias antecipados" valor={dias} aoMudar={(v) => setDias(v.replace(/\D/g, '').slice(0, 2))} numerico largura="terco" dica={`De 1 a ${DIAS_CARTAO}.`} />
          <Campo
            rotulo="Taxa ao mês (%)"
            valor={taxa}
            aoMudar={(v) => setTaxa(v.replace(/[^0-9,]/g, '').slice(0, 5))}
            numerico
            largura="terco"
            dica="Valor de referência. Confira a taxa da sua conta."
          />
        </div>
        {simulacao ? (
          <p style={{ margin: 0 }}>
            Custo estimado: <strong>{formatarReais(simulacao.custoCentavos)}</strong> · você recebe{' '}
            <strong>{formatarReais(simulacao.liquidoCentavos)}</strong>
          </p>
        ) : (
          <p className="suave" style={{ margin: 0 }}>
            Preencha valor, dias (até {DIAS_CARTAO}) e taxa para ver o custo.
          </p>
        )}
      </Cartao>
    </>
  );
}
