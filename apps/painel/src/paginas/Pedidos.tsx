import { useEffect, useState } from 'react';
import {
  acoesDisponiveis,
  DESPACHO_PADRAO,
  formatarDistancia,
  formatarReais,
  INFO_STATUS,
  planoDoChamado,
  planoPorId,
  type StatusPedido,
} from '@ilook/shared';
import { AvisoDev } from '../componentes';
import { MODO_DESENVOLVIMENTO, rodadaAtual, usePainel, type PedidoLoja } from '../dados';

const COLUNAS: { titulo: string; status: StatusPedido[] }[] = [
  { titulo: 'Novos', status: ['PAGO'] },
  { titulo: 'Em separação', status: ['ACEITO', 'EM_PREPARO', 'PRONTO'] },
  { titulo: 'Entregador', status: ['BUSCANDO_ENTREGADOR', 'ENTREGADOR_A_CAMINHO', 'ENTREGADOR_NA_LOJA'] },
  { titulo: 'Em rota', status: ['EM_ROTA', 'ENTREGADOR_NO_DESTINO', 'PROBLEMA_NA_ENTREGA'] },
];

const ACOES_QUE_PEDEM_CONFIRMACAO: StatusPedido[] = ['RECUSADO', 'CANCELADO'];

const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function Pedidos() {
  const painel = usePainel();
  const loja = painel.loja!;
  const [, setTique] = useState(0);

  // Atualiza a cada segundo para o contador das rodadas do chamado.
  useEffect(() => {
    const t = setInterval(() => setTique((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const encerrados = painel.pedidos.filter((p) => ['ENTREGUE', 'CANCELADO', 'RECUSADO'].includes(p.status));
  const [erroLoja, setErroLoja] = useState('');
  const executarNaLoja = async (acao: () => Promise<{ ok: boolean; erro?: string }>) => {
    setErroLoja('');
    const r = await acao();
    if (!r.ok) setErroLoja(r.erro ?? 'Não deu certo.');
  };

  return (
    <>
      <div className="topo-pagina">
        <div>
          <h1>Pedidos</h1>
          <p>Só aparecem aqui os pedidos com pagamento confirmado. O valor fica em garantia até a entrega.</p>
        </div>
        <div className="acoes">
          <span className={`etiqueta ${loja.aberta ? 'verde' : 'vermelha'}`}>{loja.aberta ? 'Loja aberta' : 'Loja fechada'}</span>
          <button className="botao secundario" type="button" onClick={() => executarNaLoja(painel.alternarAberta)}>
            {loja.aberta ? 'Fechar loja' : 'Abrir loja'}
          </button>
          {!MODO_DESENVOLVIMENTO && !loja.ativada && (
            <button className="botao" type="button" onClick={() => executarNaLoja(painel.fazerPedidoTeste)}>
              Fazer pedido teste
            </button>
          )}
          {MODO_DESENVOLVIMENTO && (
            <button className="botao dev" type="button" onClick={painel.simularPedidoDeTeste}>
              Simular pedido pago (teste)
            </button>
          )}
        </div>
      </div>
      <AvisoDev />
      {painel.aviso && <p className="aviso-conexao" role="status">{painel.aviso}</p>}
      {erroLoja && <p className="erro-geral" role="alert">{erroLoja}</p>}
      {!MODO_DESENVOLVIMENTO && loja.ativada && !!loja.assinaturaStatus && !['ATIVA', 'EM_TOLERANCIA'].includes(loja.assinaturaStatus) && (
        <Mensalidade />
      )}
      {!MODO_DESENVOLVIMENTO && !loja.ativada && (
        <p className="pequeno suave">
          Antes de abrir: faça o pedido teste e leve ele até “Chamar entregador”. Assim você conhece o caminho do pedido e a loja é ativada.
        </p>
      )}

      <div className="colunas">
        {COLUNAS.map((c) => {
          const lista = painel.pedidos.filter((p) => c.status.includes(p.status));
          return (
            <section key={c.titulo} className="coluna" aria-label={c.titulo}>
              <h3>
                {c.titulo} <span>{lista.length}</span>
              </h3>
              {lista.length === 0 && <p className="pequeno suave" style={{ padding: '0 6px' }}>Nenhum pedido.</p>}
              {lista.map((p) => (
                <CartaoPedido key={p.id} pedido={p} />
              ))}
            </section>
          );
        })}
      </div>

      {encerrados.length > 0 && (
        <section className="cartao" style={{ marginTop: 16 }}>
          <h2 style={{ marginBottom: 10 }}>Encerrados</h2>
          <table>
            <thead>
              <tr>
                <th>Nº</th>
                <th>Cliente</th>
                <th>Situação</th>
                <th className="num">Valor</th>
              </tr>
            </thead>
            <tbody>
              {encerrados.map((p) => (
                <tr key={p.id}>
                  <td>{p.numero}</td>
                  <td>
                    {p.cliente} · {p.bairro}
                  </td>
                  <td>
                    <span className={`etiqueta ${p.status === 'ENTREGUE' ? 'verde' : 'vermelha'}`}>{INFO_STATUS[p.status].rotulo}</span>
                  </td>
                  <td className="num">{formatarReais(p.avulsa ? p.taxaEntregaCentavos + p.acrescimoCentavos : p.subtotalCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

function CartaoPedido({ pedido: p }: { pedido: PedidoLoja }) {
  const painel = usePainel();
  const [confirmar, setConfirmar] = useState<{ para: StatusPedido; acao: string } | null>(null);
  const [erro, setErro] = useState('');
  const acoes = p.avulsa ? [] : acoesDisponiveis(p.status, 'LOJA');

  const [enviando, setEnviando] = useState(false);

  async function executar(para: StatusPedido) {
    setErro('');
    setConfirmar(null);
    setEnviando(true);
    const r = await painel.mudarStatus(p.id, para);
    setEnviando(false);
    if (!r.ok) setErro(r.erro);
  }

  const etapasDoEntregador: StatusPedido[] = ['BUSCANDO_ENTREGADOR', 'ENTREGADOR_A_CAMINHO', 'ENTREGADOR_NA_LOJA', 'EM_ROTA', 'ENTREGADOR_NO_DESTINO'];

  return (
    <article className={`pedido ${p.status === 'PAGO' ? 'novo' : ''}`}>
      <div className="pedido-topo">
        <span>
          nº {p.numero} {p.avulsa && <span className="etiqueta amarela">Avulsa</span>}
        </span>
        <span className="suave pequeno">{hora(p.criadoEm)}</span>
      </div>
      <div className="pequeno suave">
        {p.cliente} · {p.bairro}
        {p.distanciaMetros > 0 ? ` · ${formatarDistancia(p.distanciaMetros)}` : ''}
      </div>
      {p.itens.length > 0 && (
        <ul>
          {p.itens.map((i, n) => (
            <li key={n}>
              {i.quantidade}× {i.nome}
              {i.variacao ? ` (${i.variacao})` : ''}
            </li>
          ))}
        </ul>
      )}
      {p.avulsa?.observacao && <p className="pequeno">Obs.: {p.avulsa.observacao}</p>}
      <div className="acoes" style={{ justifyContent: 'space-between', margin: '6px 0' }}>
        <span className="etiqueta">{INFO_STATUS[p.status].rotulo}</span>
        {!p.avulsa && (
          <strong>
            {formatarReais(p.subtotalCentavos)} <span className="pequeno suave">{p.pagamento === 'PIX' ? 'Pix' : 'cartão'}</span>
          </strong>
        )}
      </div>

      {p.status === 'BUSCANDO_ENTREGADOR' && <Chamado pedido={p} />}

      {erro && <div className="erro-geral pequeno">{erro}</div>}

      {confirmar ? (
        <div className="chamado">
          <p style={{ margin: '0 0 8px' }}>
            {confirmar.acao}? {p.status !== 'AGUARDANDO_PAGAMENTO' && 'O valor pago volta para o cliente.'}
          </p>
          <div className="acoes">
            <button className="botao perigo pequeno" type="button" onClick={() => executar(confirmar.para)}>
              Sim, {confirmar.acao.toLowerCase()}
            </button>
            <button className="botao texto pequeno" type="button" onClick={() => setConfirmar(null)}>
              Voltar
            </button>
          </div>
        </div>
      ) : (
        <div className="acoes">
          {acoes.map((a) =>
            ACOES_QUE_PEDEM_CONFIRMACAO.includes(a.para) ? (
              <button key={a.para} className="botao texto pequeno" type="button" onClick={() => setConfirmar({ para: a.para, acao: a.acao })}>
                {a.acao}
              </button>
            ) : (
              <button key={a.para} className="botao pequeno" type="button" onClick={() => executar(a.para)}>
                {a.acao}
              </button>
            ),
          )}
          {MODO_DESENVOLVIMENTO && etapasDoEntregador.includes(p.status) && (
            <button className="botao dev pequeno" type="button" onClick={() => painel.avancarEntregaDeTeste(p.id)}>
              {p.status === 'BUSCANDO_ENTREGADOR' ? 'Simular aceite do entregador (teste)' : 'Avançar entrega (teste)'}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

/** Mostra o chamado no estilo Uber: a oferta sobe a cada rodada sem aceite. */
function Chamado({ pedido }: { pedido: PedidoLoja }) {
  const r = rodadaAtual(pedido);
  const plano = planoDoChamado(pedido.taxaEntregaCentavos);
  const maximo = plano[plano.length - 1];
  const decorrido = pedido.chamadoDesde ? (Date.now() - pedido.chamadoDesde) / 1000 : 0;
  const naRodada = decorrido % DESPACHO_PADRAO.segundosPorRodada;
  const ultima = r.numero === DESPACHO_PADRAO.rodadasMaximas;

  return (
    <div className="chamado">
      <strong>
        Rodada {r.numero} de {DESPACHO_PADRAO.rodadasMaximas}: oferta {formatarReais(r.valorCentavos)}
      </strong>
      <div>Entregadores num raio de {formatarDistancia(r.raioMetros)}</div>
      {r.acrescimoCentavos > 0 && <div>Sinal maior: +{formatarReais(r.acrescimoCentavos)} (pago pela loja)</div>}
      <div className="barra" aria-hidden>
        <div style={{ width: `${ultima ? 100 : (naRodada / DESPACHO_PADRAO.segundosPorRodada) * 100}%` }} />
      </div>
      <div className="suave" style={{ marginTop: 6 }}>
        {ultima
          ? 'Oferta no valor máximo. O suporte é avisado se ninguém aceitar.'
          : `Sem aceite em ${Math.ceil(DESPACHO_PADRAO.segundosPorRodada - naRodada)} s, a oferta sobe. Máximo: ${formatarReais(maximo.valorCentavos)}.`}
      </div>
    </div>
  );
}

/** Mensalidade do plano: sem ela ativa a loja não abre. Pagamento na página segura do Mercado Pago. */
function Mensalidade() {
  const painel = usePainel();
  const loja = painel.loja!;
  const [url, setUrl] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null);
  const plano = planoPorId(loja.plano);
  const status = loja.assinaturaStatus;

  const fazer = async (acao: () => Promise<{ ok: boolean; erro?: string; url?: string }>, depois?: (r: { url?: string }) => void) => {
    setOcupado(true);
    setMensagem(null);
    const r = await acao();
    setOcupado(false);
    if (!r.ok) return setMensagem({ ok: false, texto: r.erro ?? 'Não deu certo.' });
    depois?.(r);
  };

  return (
    <section className="cartao" aria-label="Mensalidade do plano">
      <h2>Mensalidade do plano</h2>
      <p>
        {status === 'SUSPENSA'
          ? 'A mensalidade está em atraso e a loja foi pausada. Regularize no Mercado Pago para abrir de novo.'
          : status === 'CANCELADA'
            ? 'A mensalidade foi cancelada. Assine de novo para abrir a loja.'
            : `Falta ativar a mensalidade para abrir a loja: plano ${plano.nome}, ${formatarReais(plano.mensalidadeCentavos)} por mês, no cartão, com cobrança automática pelo Mercado Pago.`}
      </p>
      <div className="acoes" style={{ marginTop: 12 }}>
        {!url && (
          <button
            className="botao"
            type="button"
            disabled={ocupado}
            onClick={() =>
              fazer(painel.assinarMensalidade, (r) => {
                if (r.url) setUrl(r.url);
                else setMensagem({ ok: true, texto: 'Pedido de assinatura registrado.' });
              })
            }
          >
            Assinar mensalidade
          </button>
        )}
        {url && (
          <a className="botao" href={url} target="_blank" rel="noopener noreferrer">
            Abrir o pagamento no Mercado Pago ↗
          </a>
        )}
        <button
          className="botao secundario"
          type="button"
          disabled={ocupado}
          onClick={() =>
            fazer(painel.conferirMensalidade, () =>
              setMensagem({ ok: true, texto: 'Conferido com o Mercado Pago. Se você acabou de pagar, pode levar até 2 minutos.' }),
            )
          }
        >
          Já paguei, conferir agora
        </button>
        {painel.simularMensalidadeDeTeste && (
          <button className="botao dev" type="button" disabled={ocupado} onClick={() => fazer(painel.simularMensalidadeDeTeste!)}>
            Simular mensalidade paga (teste)
          </button>
        )}
      </div>
      {mensagem && (
        <p className={mensagem.ok ? 'pequeno suave' : 'erro-geral'} role="status" style={{ marginTop: 10 }}>
          {mensagem.texto}
        </p>
      )}
    </section>
  );
}
