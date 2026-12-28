import { useCallback, useEffect, useState } from 'react';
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
import { api } from '../api';
import { AvisoDev, Campo, Cartao } from '../componentes';
import { MODO_DESENVOLVIMENTO, usePainel, type PedidoLoja } from '../dados';

const SELO_SIM = 'SIMULAÇÃO — SEM VALOR BANCÁRIO';
const STATUS_SAQUE_LOJA: Record<string, string> = {
  SOLICITADO: 'Solicitado',
  ENVIANDO: 'Enviando',
  ENVIADO: 'Em processamento',
  EM_CONCILIACAO: 'Em conciliação',
  PAGO: 'Concluído',
  FALHOU: 'Falhou (saldo restaurado)',
  DEVOLVIDO: 'Devolvido pelo banco',
  CANCELADO: 'Cancelado',
};
const STATUS_REPASSE: Record<string, string> = {
  A_PAGAR: 'A liberar / disponível',
  ENVIANDO: 'Iniciando Pix',
  ENVIADO: 'Em processamento',
  BLOQUEADO: 'Bloqueado',
  FALHOU: 'Falha no repasse',
  PAGO: 'Pago',
  CANCELADO: 'Cancelado',
};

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
  if (!MODO_DESENVOLVIMENTO) return <FinanceiroServidorV7 />;
  return <FinanceiroOffline />;
}

function FinanceiroServidorV7() {
  const [dados, setDados] = useState<any>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [valorTxt, setValorTxt] = useState('');
  const [novaChavePix, setNovaChavePix] = useState('');
  const [mostrarChave, setMostrarChave] = useState(false);

  const carregar = useCallback(async () => {
    setErro('');
    setCarregando(true);
    try {
      const q = new URLSearchParams();
      if (de) q.set('de', de);
      if (ate) q.set('ate', ate);
      const qs = q.toString() ? `?${q.toString()}` : '';
      const r = await api<any>('GET', `/minha-loja/financeiro-v7${qs}`);
      setDados(r);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o financeiro da loja.');
    } finally {
      setCarregando(false);
    }
  }, [de, ate]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const usarSimulacao = Boolean(dados && !dados.saquesReaisHabilitados && dados.simulacaoDisponivel);

  async function sacar(sacarTudo = false) {
    if (!dados) return;
    setErro('');
    setAviso('');
    setOcupado(true);
    try {
      const r = await api<any>('POST', '/minha-loja/saques', {
        valorCentavos: sacarTudo ? undefined : (lerReais(valorTxt) ?? 0),
        sacarTudo,
        simulado: usarSimulacao,
      });
      setValorTxt('');
      setAviso(
        r.simulado
          ? `Saque simulado de ${formatarReais(r.valorCentavos)} registrado (${SELO_SIM}).`
          : `Saque via Pix de ${formatarReais(r.valorCentavos)} solicitado.`,
      );
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível solicitar o saque.');
    } finally {
      setOcupado(false);
    }
  }

  async function salvarChavePix() {
    setErro('');
    setAviso('');
    setOcupado(true);
    try {
      await api('PUT', '/minha-loja/recebimento/pix', { chavePix: novaChavePix });
      setNovaChavePix('');
      setMostrarChave(false);
      setAviso('Chave Pix atualizada. A equipe conferirá a titularidade antes de liberar novos saques.');
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao atualizar chave Pix.');
    } finally {
      setOcupado(false);
    }
  }

  const plano = dados ? planoPorId(dados.plano) : null;
  const maxDia = Math.max(1, ...(dados?.graficoPeriodo ?? []).map((g: any) => Number(g.liquidoCentavos)));

  return (
    <>
      <div className="topo-pagina">
        <div>
          <h1>Minha loja · Financeiro</h1>
          {plano && (
            <p>
              Plano {plano.nome}: {formatarReais(plano.mensalidadeCentavos)}/mês + {formatarPercentual(plano.comissaoBps)} por pedido. Acesso exclusivo do proprietário.
            </p>
          )}
        </div>
        <div className="acoes">
          <button type="button" className="botao secundario" onClick={() => setMostrarChave((v) => !v)}>
            Gestão de chave Pix
          </button>
          <button type="button" className="botao secundario" onClick={() => void carregar()}>
            Atualizar
          </button>
        </div>
      </div>

      {usarSimulacao && (
        <div className="aviso-dev" role="status">
          <strong>Ambiente de homologação:</strong> saques reais estão desligados. O botão abaixo executa <strong>Simular saque Pix</strong> ({SELO_SIM}).
        </div>
      )}
      {erro && <p className="erro-geral" role="alert">{erro}</p>}
      {aviso && <p className="aviso-sucesso" role="status">{aviso}</p>}

      {carregando && !dados ? (
        <div className="cartao">Carregando financeiro da loja…</div>
      ) : !dados ? (
        <div className="cartao"><p className="suave">Somente o proprietário da loja pode consultar dados bancários e movimentar saques.</p></div>
      ) : (
        <>
          <div className="grade-admin" style={{ marginBottom: 16 }}>
            <div className="numero destaque">
              <span>Disponível para saque</span>
              <strong data-testid="loja-disponivel">{formatarReais(dados.disponivelCentavos)}</strong>
              <small>Pronto para saque via Pix</small>
            </div>
            <div className="numero">
              <span>Em garantia</span>
              <strong>{formatarReais(dados.emGarantiaCentavos)}</strong>
              <small>{dados.pedidosEmGarantia} pedido(s) em andamento</small>
            </div>
            <div className="numero">
              <span>A liberar</span>
              <strong>{formatarReais(dados.aLiberarCentavos)}</strong>
              <small>Aguardando prazo de liquidação</small>
            </div>
            <div className="numero">
              <span>Reservado</span>
              <strong>{formatarReais(dados.reservadoCentavos)}</strong>
              <small>Saques Pix em processamento</small>
            </div>
            <div className="numero">
              <span>Bloqueado</span>
              <strong>{formatarReais(dados.bloqueadoCentavos)}</strong>
              <small>Contestações ou análise</small>
            </div>
            <div className="numero">
              <span>Recebido</span>
              <strong data-testid="loja-recebido">{formatarReais(dados.recebidoCentavos)}</strong>
              <small>Já transferido à loja</small>
            </div>
          </div>

          <div className="info">
            <strong>Chave Pix cadastrada:</strong>{' '}
            {dados.chavePix.cadastrada
              ? `${dados.chavePix.mascarada} (${dados.chavePix.tipo ?? 'PIX'}) · ${dados.chavePix.validada ? 'Titularidade validada' : 'Aguardando validação da equipe'}`
              : 'Nenhuma chave cadastrada.'}
            {dados.motivosIndisponibilidade?.length > 0 && (
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                {dados.motivosIndisponibilidade.map((m: string, i: number) => <li key={i}>{m}</li>)}
              </ul>
            )}
          </div>

          {mostrarChave && (
            <Cartao titulo="Atualizar chave Pix da loja">
              <p className="suave pequeno" style={{ marginTop: 0 }}>
                A chave Pix precisa pertencer ao CPF ou CNPJ titular da loja. Após a alteração, novos saques ficam suspensos até conferência de titularidade.
              </p>
              <div className="acoes">
                <input
                  style={{ flex: 1, height: 44, padding: '0 12px', borderRadius: 10, border: '1.5px solid var(--borda)' }}
                  placeholder="Digite a nova chave Pix (CPF/CNPJ, e-mail, telefone ou aleatória)"
                  value={novaChavePix}
                  onChange={(e) => setNovaChavePix(e.target.value)}
                />
                <button type="button" className="botao" disabled={ocupado || novaChavePix.trim().length < 5} onClick={() => void salvarChavePix()}>
                  Salvar chave Pix
                </button>
              </div>
            </Cartao>
          )}

          <Cartao titulo={usarSimulacao ? 'Simular saque Pix (parcial ou integral)' : 'Sacar via Pix (parcial ou integral)'}>
            <div className="grade">
              <label className="campo metade">
                <span className="campo-rotulo">Valor do saque (R$)</span>
                <input
                  aria-label="Valor do saque da loja (R$)"
                  placeholder="0,00"
                  inputMode="numeric"
                  value={valorTxt}
                  onChange={(e) => setValorTxt(mascararDinheiro(e.target.value))}
                />
                <span className="campo-dica">Disponível agora: {formatarReais(dados.disponivelCentavos)}</span>
              </label>
            </div>
            <div className="acoes">
              <button
                type="button"
                className="botao"
                disabled={ocupado || (!dados.saquesReaisHabilitados && !usarSimulacao) || !dados.chavePix.validada || dados.disponivelCentavos <= 0}
                onClick={() => void sacar(false)}
              >
                {usarSimulacao ? 'Simular saque Pix' : 'Sacar via Pix'}
              </button>
              <button
                type="button"
                className="botao secundario"
                disabled={ocupado || (!dados.saquesReaisHabilitados && !usarSimulacao) || !dados.chavePix.validada || dados.disponivelCentavos <= 0}
                onClick={() => void sacar(true)}
              >
                Sacar tudo ({formatarReais(dados.disponivelCentavos)})
              </button>
            </div>
          </Cartao>

          <Cartao titulo="Gráfico e filtro por período">
            <div className="grade">
              <label className="campo terco">
                <span className="campo-rotulo">De</span>
                <input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
              </label>
              <label className="campo terco">
                <span className="campo-rotulo">Até</span>
                <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} />
              </label>
            </div>
            {dados.graficoPeriodo.length === 0 ? (
              <p className="suave">Nenhum repasse no período selecionado.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {dados.graficoPeriodo.map((g: any) => (
                  <div key={g.dia}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <strong>{g.dia}</strong>
                      <span>{formatarReais(g.liquidoCentavos)} ({g.pedidos} pedido(s))</span>
                    </div>
                    <div className="barra">
                      <div style={{ width: `${Math.max(4, Math.round((Number(g.liquidoCentavos) / maxDia) * 100))}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Cartao>

          <Cartao titulo={`Extrato de vendas e recebíveis (${dados.repasses.length})`}>
            {dados.repasses.length === 0 ? (
              <p className="suave">Nenhum recebível registrado ainda.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Pedido</th>
                    <th className="num">Valor loja</th>
                    <th className="num">Já sacado / reservado</th>
                    <th className="num">Disponível no pedido</th>
                    <th className="num">Comissão</th>
                    <th>Situação</th>
                    <th>Previsão</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.repasses.map((r: any) => (
                    <tr key={r.id}>
                      <td>#{r.pedidoNumero}</td>
                      <td className="num">{formatarReais(r.valorCentavos)}</td>
                      <td className="num">{formatarReais(r.alocadoSaqueCentavos)}</td>
                      <td className="num"><strong>{formatarReais(r.disponivelNoRepasseCentavos)}</strong></td>
                      <td className="num">{formatarReais(r.comissaoCentavos)}</td>
                      <td><span className={`etiqueta ${r.status === 'PAGO' ? 'verde' : 'amarela'}`}>{STATUS_REPASSE[r.status] ?? r.status}</span></td>
                      <td className="pequeno">{r.previstoPara}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Cartao>

          <Cartao titulo={`Histórico de saques e comprovantes (${dados.saques.length})`}>
            {dados.saques.length === 0 ? (
              <p className="suave">Nenhum saque realizado ainda.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th className="num">Valor</th>
                    <th>Chave (mascarada)</th>
                    <th>Status</th>
                    <th>Comprovante</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.saques.map((s: any) => (
                    <tr key={s.id}>
                      <td className="pequeno">{new Date(s.pagoEm ?? s.criadoEm).toLocaleString('pt-BR')}</td>
                      <td className="num"><strong>{formatarReais(s.valorCentavos)}</strong></td>
                      <td className="pequeno">{s.chaveMascarada}</td>
                      <td>
                        <span className={`etiqueta ${s.status === 'PAGO' ? 'verde' : 'amarela'}`}>{STATUS_SAQUE_LOJA[s.status] ?? s.status}</span>
                        {s.simulado && <> <span className="etiqueta amarela">{SELO_SIM}</span></>}
                      </td>
                      <td className="pequeno">{s.comprovante ?? s.erro ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Cartao>
        </>
      )}
    </>
  );
}

function FinanceiroOffline() {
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
