import { useCallback, useEffect, useState } from 'react';
import { formatarReais, lerReais, mascararDinheiro } from '@ilook/shared';
import { api, baixarTextoAutenticado } from '../api';

type ModalidadeSaque = 'MENSALIDADE' | 'COMISSAO' | 'CONJUNTO';
type AbaInterna = 'saque' | 'faturas' | 'extrato' | 'historico' | 'conta' | 'conciliacao';

const SELO_SIM = 'SIMULAÇÃO — SEM VALOR BANCÁRIO';

const STATUS_SAQUE: Record<string, string> = {
  SOLICITADO: 'Solicitado',
  ENVIANDO: 'Enviando',
  ENVIADO: 'Em processamento',
  EM_CONCILIACAO: 'Em conciliação',
  PAGO: 'Concluído',
  FALHOU: 'Falhou (devolvido)',
  DEVOLVIDO: 'Devolvido pelo banco',
  CANCELADO: 'Cancelado',
};

const SITUACAO_FATURA: Record<string, string> = {
  PENDENTE: 'Pendente',
  APROVADA_A_LIBERAR: 'A liberar',
  LIBERADA: 'Liberada',
  BLOQUEADA: 'Bloqueada',
  ESTORNADA_PARCIAL: 'Estornada parcial',
  ESTORNADA_TOTAL: 'Estornada total',
  CONTESTADA: 'Contestada',
  DIVERGENCIA: 'Retida (divergência)',
};

const dataHora = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('pt-BR') : '—');

export function ReceitasIlook() {
  const [dados, setDados] = useState<any>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [aba, setAba] = useState<AbaInterna>('saque');

  // Filtros do extrato e faturas
  const [fOrigem, setFOrigem] = useState('');
  const [fDe, setFDe] = useState('');
  const [fAte, setFAte] = useState('');
  const [fPlano, setFPlano] = useState('');
  const [fCompetencia, setFCompetencia] = useState('');
  const [fFaturaId, setFFaturaId] = useState('');
  const [fPedidoNumero, setFPedidoNumero] = useState('');
  const [fSituacao, setFSituacao] = useState('');

  // Fluxo de saque via Pix (3 modalidades explícitas + prévia + confirmação reforçada)
  const [modalidade, setModalidade] = useState<ModalidadeSaque>('MENSALIDADE');
  const [valMensTxt, setValMensTxt] = useState('');
  const [valComTxt, setValComTxt] = useState('');
  const [previa, setPrevia] = useState<any>(null);
  const [senhaReforcada, setSenhaReforcada] = useState('');
  const [ultimoComprovante, setUltimoComprovante] = useState<any>(null);

  // Conta de destino verificada do iLook
  const [destTitular, setDestTitular] = useState('');
  const [destTipoDoc, setDestTipoDoc] = useState<'CNPJ' | 'CPF'>('CNPJ');
  const [destDoc, setDestDoc] = useState('');
  const [destChave, setDestChave] = useState('');
  const [destInstituicao, setDestInstituicao] = useState('');

  // Conciliação de saldo na conta de origem
  const [concSaldoTotal, setConcSaldoTotal] = useState('');
  const [concSaldoDisp, setConcSaldoDisp] = useState('');
  const [concTerceirosExcl, setConcTerceirosExcl] = useState(false);
  const [concReservaRisco, setConcReservaRisco] = useState('0,00');
  const [concDespesas, setConcDespesas] = useState('0,00');

  const queryFiltros = useCallback(() => {
    const q = new URLSearchParams();
    if (fOrigem) q.set('origem', fOrigem);
    if (fDe) q.set('de', fDe);
    if (fAte) q.set('ate', fAte);
    if (fPlano) q.set('plano', fPlano);
    if (fCompetencia) q.set('competencia', fCompetencia);
    if (fFaturaId) q.set('faturaId', fFaturaId);
    if (fPedidoNumero) q.set('pedidoNumero', fPedidoNumero);
    if (fSituacao) q.set('situacao', fSituacao);
    const s = q.toString();
    return s ? `?${s}` : '';
  }, [fOrigem, fDe, fAte, fPlano, fCompetencia, fFaturaId, fPedidoNumero, fSituacao]);

  const carregar = useCallback(async () => {
    setErro('');
    setCarregando(true);
    try {
      const r = await api<any>('GET', `/admin/fundador/receitas${queryFiltros()}`);
      setDados(r);
      if (r?.contaDestino) {
        setDestTitular((prev) => prev || r.contaDestino.titularNome || '');
        setDestTipoDoc(r.contaDestino.tipoDocumento === 'CPF' ? 'CPF' : 'CNPJ');
        setDestInstituicao((prev) => prev || r.contaDestino.instituicao || '');
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar as receitas do iLook.');
    } finally {
      setCarregando(false);
    }
  }, [queryFiltros]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const usarSimulacao = Boolean(dados && !dados.saquesReaisHabilitados && dados.simulacaoDisponivel);

  async function gerarPrevia(sacarTudo = false) {
    setErro('');
    setAviso('');
    setPrevia(null);
    setUltimoComprovante(null);
    setOcupado(true);
    try {
      const corpo: Record<string, unknown> = {
        modalidade,
        sacarTudo,
        simulado: usarSimulacao,
      };
      if (!sacarTudo) {
        if (modalidade === 'MENSALIDADE') corpo.valorMensalidadesCentavos = lerReais(valMensTxt) ?? 0;
        else if (modalidade === 'COMISSAO') corpo.valorComissoesCentavos = lerReais(valComTxt) ?? 0;
        else {
          corpo.valorMensalidadesCentavos = lerReais(valMensTxt) ?? 0;
          corpo.valorComissoesCentavos = lerReais(valComTxt) ?? 0;
        }
      }
      const p = await api<any>('POST', '/admin/fundador/saques/previa', corpo);
      setPrevia(p);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível calcular a prévia do saque.');
    } finally {
      setOcupado(false);
    }
  }

  async function confirmarSaque() {
    if (!previa) return;
    setErro('');
    setAviso('');
    setOcupado(true);
    try {
      const r = await api<any>('POST', '/admin/fundador/saques/confirmar', {
        confirmacaoId: previa.confirmacaoId,
        senha: senhaReforcada,
        simulado: Boolean(previa.simulado),
      });
      setUltimoComprovante(r);
      setPrevia(null);
      setSenhaReforcada('');
      setValMensTxt('');
      setValComTxt('');
      setAviso(
        r.simulado
          ? `Transferência simulada registrada (${SELO_SIM}). Status: ${STATUS_SAQUE[r.status] ?? r.status}.`
          : `Transferência Pix registrada. Status: ${STATUS_SAQUE[r.status] ?? r.status}.`,
      );
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao confirmar saque.');
    } finally {
      setOcupado(false);
    }
  }

  async function conciliarSaque(id: string) {
    setErro('');
    setOcupado(true);
    try {
      const r = await api<any>('POST', `/admin/fundador/saques/${id}/conciliar`);
      setAviso(`Saque conciliado: ${STATUS_SAQUE[r.status] ?? r.status}.`);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao conciliar saque.');
    } finally {
      setOcupado(false);
    }
  }

  async function salvarContaDestino() {
    setErro('');
    setAviso('');
    setOcupado(true);
    try {
      await api('PUT', '/admin/fundador/conta-destino', {
        titularNome: destTitular,
        tipoDocumento: destTipoDoc,
        documento: destDoc,
        chavePix: destChave,
        instituicao: destInstituicao || undefined,
      });
      setDestDoc('');
      setDestChave('');
      setAviso('Conta de destino salva. Novos envios ficam suspensos até a verificação de titularidade.');
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a conta de destino.');
    } finally {
      setOcupado(false);
    }
  }

  async function verificarContaDestino() {
    setErro('');
    setAviso('');
    setOcupado(true);
    try {
      await api('POST', '/admin/fundador/conta-destino/verificar');
      setAviso('Titularidade da conta de destino do iLook verificada com sucesso.');
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao verificar conta de destino.');
    } finally {
      setOcupado(false);
    }
  }

  async function salvarConciliacao() {
    setErro('');
    setAviso('');
    setOcupado(true);
    try {
      await api('POST', '/admin/fundador/conciliacao-origem', {
        saldoTotalCentavos: lerReais(concSaldoTotal) ?? 0,
        saldoDisponivelProvedorCentavos: lerReais(concSaldoDisp) ?? 0,
        terceirosJaExcluidos: concTerceirosExcl,
        reservaRiscoCentavos: lerReais(concReservaRisco) ?? 0,
        despesasPendentesCentavos: lerReais(concDespesas) ?? 0,
        fonteConciliacao: usarSimulacao ? 'SIMULACAO' : 'EXTRATO_PROVEDOR',
      });
      setAviso('Conciliação da conta de origem atualizada.');
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao registrar conciliação.');
    } finally {
      setOcupado(false);
    }
  }

  async function exportarCsv() {
    setErro('');
    try {
      const csv = await baixarTextoAutenticado(`/admin/fundador/receitas/extrato.csv${queryFiltros()}`);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'extrato-receitas-ilook.csv';
      a.click();
      URL.revokeObjectURL(url);
      setAviso('Extrato CSV exportado (sem dados bancários completos).');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao exportar extrato.');
    }
  }

  const cartaoMens = dados?.cartoes?.mensalidades;
  const cartaoCom = dados?.cartoes?.comissoes;

  return (
    <>
      <div className="topo-pagina">
        <div>
          <h1>Financeiro · Receitas do iLook</h1>
          <p>
            Transferência de receitas próprias (mensalidades e comissões) da conta do iLook para conta bancária verificada da própria empresa.
          </p>
        </div>
        <div className="acoes">
          <button type="button" className="botao secundario" onClick={() => void exportarCsv()} disabled={!dados}>
            Exportar extrato CSV
          </button>
          <button type="button" className="botao secundario" onClick={() => void carregar()}>
            Atualizar
          </button>
        </div>
      </div>

      {dados && !dados.saquesReaisHabilitados && (
        <div className="aviso-dev" role="status">
          <strong>Saques Pix reais desligados</strong> ({dados.simulacaoDisponivel ? `modo homologação ativo · ${SELO_SIM}` : 'aguardando homologação do provedor'}).
          Nenhuma transferência bancária real será executada.
        </div>
      )}

      {erro && <p className="erro-geral" role="alert">{erro}</p>}
      {aviso && <p className="aviso-sucesso" role="status">{aviso}</p>}

      {carregando && !dados ? (
        <div className="cartao">Carregando tesouraria do fundador…</div>
      ) : !dados ? (
        <div className="cartao">
          <p className="suave">Esta área exige permissão financeira exclusiva do fundador.</p>
        </div>
      ) : (
        <>
          {/* Destaque principal: Disponível para sacar agora */}
          <div className="numeros">
            <div className="numero destaque">
              <span>Disponível para sacar agora</span>
              <strong data-testid="disponivel-agora">{formatarReais(dados.disponivelParaSacarAgoraCentavos)}</strong>
              <small>
                Teto de caixa livre próprio: {formatarReais(dados.recursosPropriosLivresCentavos)}
              </small>
            </div>
            <div className="numero">
              <span>Mensalidades disponíveis</span>
              <strong data-testid="disponivel-mensalidades">{formatarReais(cartaoMens.disponivelCentavos)}</strong>
              <small>A liberar: {formatarReais(cartaoMens.liquidoALiberarCentavos)}</small>
            </div>
            <div className="numero">
              <span>Comissões disponíveis</span>
              <strong data-testid="disponivel-comissoes">{formatarReais(cartaoCom.disponivelCentavos)}</strong>
              <small>A liberar: {formatarReais(cartaoCom.liquidoALiberarCentavos)}</small>
            </div>
            <div className="numero">
              <span>Terceiros protegidos</span>
              <strong data-testid="terceiros-protegidos">{formatarReais(dados.obrigacoesTerceirosProtegidasCentavos)}</strong>
              <small>
                Lojas {formatarReais(dados.detalheTerceiros.lojasCentavos)} · Entregadores {formatarReais(dados.detalheTerceiros.entregadoresCentavos)}
              </small>
            </div>
          </div>

          <div className="info">
            <strong>Última conciliação:</strong>{' '}
            {dados.ultimaConciliacao
              ? `${dataHora(dados.ultimaConciliacao.conciliadoEm)} · ${dados.ultimaConciliacao.provedor} (${dados.ultimaConciliacao.fonte}) · saldo no provedor: ${formatarReais(dados.ultimaConciliacao.saldoDisponivelProvedorCentavos)}`
              : 'Nenhuma conciliação registrada.'}{' '}
            · <strong>Conta de destino:</strong>{' '}
            {dados.contaDestino
              ? `${dados.contaDestino.titularNome} · ${dados.contaDestino.chaveMascarada} (${dados.contaDestino.verificada ? 'Verificada' : 'Aguardando verificação'})`
              : 'Não cadastrada'}
            {dados.motivosIndisponibilidade?.length > 0 && (
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                {dados.motivosIndisponibilidade.map((m: string, idx: number) => (
                  <li key={idx}>{m}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Dois cartões detalhados: Mensalidades dos lojistas e Comissões das vendas */}
          <div className="grade-admin" style={{ marginBottom: 16 }}>
            {[cartaoMens, cartaoCom].map((c: any) => (
              <section className="cartao" key={c.titulo} style={{ marginBottom: 0 }}>
                <div className="cartao-topo">
                  <h2>{c.titulo}</h2>
                  <span className="etiqueta verde">Disponível: {formatarReais(c.disponivelCentavos)}</span>
                </div>
                <table>
                  <tbody>
                    <tr><td>Valor bruto pago</td><td className="num">{formatarReais(c.brutoPagoCentavos)}</td></tr>
                    <tr><td>Taxas efetivas</td><td className="num">{formatarReais(c.taxasCentavos)}</td></tr>
                    <tr><td>Líquido a liberar</td><td className="num">{formatarReais(c.liquidoALiberarCentavos)}</td></tr>
                    <tr><td>Bloqueios</td><td className="num">{formatarReais(c.bloqueiosCentavos)}</td></tr>
                    <tr><td>Elegível remanescente</td><td className="num"><strong>{formatarReais(c.elegivelRemanescenteCentavos)}</strong></td></tr>
                    <tr><td>Disponível agora (após teto comum)</td><td className="num"><strong>{formatarReais(c.disponivelCentavos)}</strong></td></tr>
                    <tr><td>Reservado em saques em andamento</td><td className="num">{formatarReais(c.reservadoEmAndamentoCentavos)}</td></tr>
                    <tr><td>Saques concluídos</td><td className="num">{formatarReais(c.saquesConcluidosCentavos)}</td></tr>
                    <tr><td>Devoluções / estornos</td><td className="num">{formatarReais(c.devolucoesCentavos)}</td></tr>
                    <tr><td>Ajustes</td><td className="num">{formatarReais(c.ajustesCentavos)}</td></tr>
                  </tbody>
                </table>
              </section>
            ))}
          </div>

          {/* Itens mantidos à parte */}
          <section className="cartao">
            <div className="cartao-topo">
              <h2>Valores mantidos fora do saque de receitas</h2>
              <span className="suave pequeno">Transferência entre contas do iLook não reconhece nova receita nem despesa.</span>
            </div>
            <div className="grade-admin">
              <div className="kpi"><span>Tarifa pagamento online</span><strong>{formatarReais(dados.separadoForaDoSaque.tarifaOnlineCentavos)}</strong></div>
              <div className="kpi"><span>Custo meio de pagamento</span><strong>{formatarReais(dados.separadoForaDoSaque.custoMeioPagamentoPedidosCentavos)}</strong></div>
              <div className="kpi"><span>Tarifas de transferência pagas</span><strong>{formatarReais(dados.separadoForaDoSaque.tarifasTransferenciaPagasCentavos)}</strong></div>
              <div className="kpi"><span>Reserva de risco</span><strong>{formatarReais(dados.separadoForaDoSaque.reservaRiscoCentavos)}</strong></div>
              <div className="kpi"><span>Despesas pendentes</span><strong>{formatarReais(dados.separadoForaDoSaque.despesasPendentesCentavos)}</strong></div>
            </div>
          </section>

          {/* Navegação das subáreas */}
          <div className="acoes" style={{ marginBottom: 14 }}>
            {([
              ['saque', 'Sacar via Pix'],
              ['faturas', `Faturas de mensalidades (${dados.faturasMensalidades.length})`],
              ['extrato', `Extrato (${dados.extrato.length})`],
              ['historico', `Histórico de saques (${dados.historicoSaques.length})`],
              ['conta', 'Conta de destino'],
              ['conciliacao', 'Conciliação de caixa'],
            ] as const).map(([id, rot]) => (
              <button
                key={id}
                type="button"
                className={`botao pequeno ${aba === id ? '' : 'secundario'}`}
                onClick={() => setAba(id)}
              >
                {rot}
              </button>
            ))}
          </div>

          {/* ABA 1: SAQUE VIA PIX (3 AÇÕES EXPLÍCITAS + SACAR TUDO + PRÉVIA + CONFIRMAÇÃO REFORÇADA) */}
          {aba === 'saque' && (
            <section className="cartao">
              <div className="cartao-topo">
                <h2>{usarSimulacao ? 'Simular transferência via Pix (empresa → conta própria)' : 'Transferir via Pix para conta verificada do iLook'}</h2>
                {usarSimulacao && <span className="etiqueta amarela">{SELO_SIM}</span>}
              </div>
              <p className="suave pequeno" style={{ marginTop: 0 }}>
                Escolha a origem da transferência. Retirada pessoal, pró-labore e distribuição de lucro ficam fora deste fluxo.
                Não é permitido digitar chave Pix arbitrária no momento do saque.
              </p>

              <div className="opcoes" role="radiogroup" aria-label="Origem do saque">
                <button
                  type="button"
                  role="radio"
                  aria-checked={modalidade === 'MENSALIDADE'}
                  className="opcao"
                  onClick={() => { setModalidade('MENSALIDADE'); setPrevia(null); setErro(''); }}
                >
                  <strong>Sacar mensalidades via Pix</strong>
                  <span className="suave pequeno">Usa somente o saldo liberado de mensalidades ({formatarReais(cartaoMens.disponivelCentavos)}).</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={modalidade === 'COMISSAO'}
                  className="opcao"
                  onClick={() => { setModalidade('COMISSAO'); setPrevia(null); setErro(''); }}
                >
                  <strong>Sacar comissões via Pix</strong>
                  <span className="suave pequeno">Usa somente o saldo liberado de comissões ({formatarReais(cartaoCom.disponivelCentavos)}).</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={modalidade === 'CONJUNTO'}
                  className="opcao"
                  onClick={() => { setModalidade('CONJUNTO'); setPrevia(null); setErro(''); }}
                >
                  <strong>Sacar as duas receitas via Pix</strong>
                  <span className="suave pequeno">Escolhe quanto retirar de cada origem ou o total disponível ({formatarReais(dados.disponivelParaSacarAgoraCentavos)}).</span>
                </button>
              </div>

              <div className="grade">
                {(modalidade === 'MENSALIDADE' || modalidade === 'CONJUNTO') && (
                  <label className="campo metade">
                    <span className="campo-rotulo">Valor de mensalidades (R$)</span>
                    <input
                      aria-label="Valor de mensalidades (R$)"
                      placeholder="0,00"
                      inputMode="numeric"
                      value={valMensTxt}
                      onChange={(e) => { setValMensTxt(mascararDinheiro(e.target.value)); setPrevia(null); }}
                    />
                    <span className="campo-dica">Disponível em mensalidades: {formatarReais(cartaoMens.disponivelCentavos)}</span>
                  </label>
                )}
                {(modalidade === 'COMISSAO' || modalidade === 'CONJUNTO') && (
                  <label className="campo metade">
                    <span className="campo-rotulo">Valor de comissões (R$)</span>
                    <input
                      aria-label="Valor de comissões (R$)"
                      placeholder="0,00"
                      inputMode="numeric"
                      value={valComTxt}
                      onChange={(e) => { setValComTxt(mascararDinheiro(e.target.value)); setPrevia(null); }}
                    />
                    <span className="campo-dica">Disponível em comissões: {formatarReais(cartaoCom.disponivelCentavos)}</span>
                  </label>
                )}
              </div>

              <div className="acoes">
                <button type="button" className="botao" disabled={ocupado} onClick={() => void gerarPrevia(false)}>
                  Revisar valor escolhido
                </button>
                <button type="button" className="botao secundario" disabled={ocupado} onClick={() => void gerarPrevia(true)}>
                  Sacar tudo ({modalidade === 'MENSALIDADE' ? 'mensalidades' : modalidade === 'COMISSAO' ? 'comissões' : 'ambas as origens'})
                </button>
              </div>

              {/* Prévia recalculada no servidor + autenticação reforçada */}
              {previa && (
                <div className="cartao" style={{ marginTop: 16, background: '#f8fbff', borderColor: '#155eef' }}>
                  <div className="cartao-topo">
                    <h3>Confirmação reforçada da transferência</h3>
                    {previa.simulado && <span className="etiqueta amarela">{SELO_SIM}</span>}
                  </div>
                  <table>
                    <tbody>
                      {previa.valorMensalidadesCentavos > 0 && (
                        <tr><td>Parcela de mensalidades</td><td className="num"><strong>{formatarReais(previa.valorMensalidadesCentavos)}</strong></td></tr>
                      )}
                      {previa.valorComissoesCentavos > 0 && (
                        <tr><td>Parcela de comissões</td><td className="num"><strong>{formatarReais(previa.valorComissoesCentavos)}</strong></td></tr>
                      )}
                      <tr><td>Valor solicitado (soma)</td><td className="num"><strong>{formatarReais(previa.valorSolicitadoCentavos)}</strong></td></tr>
                      <tr><td>Tarifa de transferência</td><td className="num">{formatarReais(previa.tarifaTransferenciaCentavos)}</td></tr>
                      <tr><td>Débito total na origem</td><td className="num"><strong>{formatarReais(previa.debitoTotalCentavos)}</strong></td></tr>
                      <tr><td>Valor líquido previsto no destino</td><td className="num"><strong>{formatarReais(previa.valorLiquidoPrevistoCentavos)}</strong></td></tr>
                      <tr><td>Titular de destino</td><td className="num">{previa.destino.titularNome}</td></tr>
                      <tr><td>Chave Pix (mascarada)</td><td className="num">{previa.destino.chaveMascarada}</td></tr>
                      <tr><td>Instituição</td><td className="num">{previa.destino.instituicao ?? 'Confirmada no cadastro'}</td></tr>
                      <tr><td>Prazo informado pelo provedor</td><td className="num">{previa.prazoEstimado}</td></tr>
                      <tr><td>Saldo restante · Mensalidades</td><td className="num">{formatarReais(previa.saldoRestanteMensalidadesCentavos)}</td></tr>
                      <tr><td>Saldo restante · Comissões</td><td className="num">{formatarReais(previa.saldoRestanteComissoesCentavos)}</td></tr>
                    </tbody>
                  </table>
                  <div className="grade" style={{ marginTop: 12 }}>
                    <label className="campo metade">
                      <span className="campo-rotulo">Senha do fundador (autenticação reforçada)</span>
                      <input
                        type="password"
                        aria-label="Senha do fundador"
                        placeholder="Digite sua senha para confirmar"
                        value={senhaReforcada}
                        onChange={(e) => setSenhaReforcada(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="acoes">
                    <button type="button" className="botao" disabled={ocupado || senhaReforcada.length < 6} onClick={() => void confirmarSaque()}>
                      {previa.simulado ? 'Confirmar saque simulado' : 'Confirmar transferência Pix'}
                    </button>
                    <button type="button" className="botao secundario" onClick={() => { setPrevia(null); setSenhaReforcada(''); }}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {ultimoComprovante && (
                <div className="aviso-sucesso" style={{ marginTop: 14 }}>
                  Comprovante #{ultimoComprovante.id.slice(0, 8)} · {formatarReais(ultimoComprovante.valorSolicitadoCentavos)} ·{' '}
                  {ultimoComprovante.comprovante ?? STATUS_SAQUE[ultimoComprovante.status] ?? ultimoComprovante.status}
                </div>
              )}
            </section>
          )}

          {/* ABA 2: FATURAS DE MENSALIDADES */}
          {aba === 'faturas' && (
            <section className="cartao">
              <div className="cartao-topo"><h2>Faturas de mensalidades dos lojistas</h2></div>
              {dados.faturasMensalidades.length === 0 ? (
                <p className="suave">Nenhuma fatura de mensalidade encontrada com os filtros atuais.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Fatura / Pagamento</th>
                      <th>Loja · Plano</th>
                      <th>Competência</th>
                      <th className="num">Bruto</th>
                      <th className="num">Tarifa</th>
                      <th className="num">Líquido</th>
                      <th className="num">Ajustes</th>
                      <th>Situação</th>
                      <th>Datas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.faturasMensalidades.map((f: any) => (
                      <tr key={f.mpFaturaId}>
                        <td>
                          <strong>{f.mpFaturaId}</strong>
                          <div className="pequeno suave">Assin.: {f.mpAssinaturaId} · Pag.: {f.mpPagamentoId ?? '—'} · {f.contaRecebedora} ({f.moeda})</div>
                        </td>
                        <td>{f.lojaNome ?? '—'} · {f.plano ?? '—'}</td>
                        <td>{f.competencia ?? '—'}</td>
                        <td className="num">{formatarReais(f.brutoCentavos)}</td>
                        <td className="num">{formatarReais(f.tarifaProvedorCentavos)}</td>
                        <td className="num"><strong>{formatarReais(f.liquidoCentavos)}</strong></td>
                        <td className="num">{formatarReais(f.ajusteCentavos)}</td>
                        <td><span className={`etiqueta ${f.situacaoLiquidacao === 'LIBERADA' ? 'verde' : f.situacaoLiquidacao === 'APROVADA_A_LIBERAR' ? 'amarela' : 'vermelha'}`}>{SITUACAO_FATURA[f.situacaoLiquidacao] ?? f.situacaoLiquidacao}</span></td>
                        <td className="pequeno">Cob.: {dataHora(f.cobradaEm)}<br />Lib.: {dataHora(f.liberadaEm)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}

          {/* ABA 3: EXTRATO FILTRÁVEL */}
          {aba === 'extrato' && (
            <section className="cartao">
              <div className="cartao-topo">
                <h2>Extrato de receitas próprias</h2>
                <button type="button" className="botao pequeno secundario" onClick={() => void exportarCsv()}>Exportar CSV</button>
              </div>
              <div className="grade">
                <label className="campo terco">
                  <span className="campo-rotulo">Origem</span>
                  <select value={fOrigem} onChange={(e) => setFOrigem(e.target.value)}>
                    <option value="">Todas</option>
                    <option value="MENSALIDADE">Mensalidades</option>
                    <option value="COMISSAO">Comissões</option>
                  </select>
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">De</span>
                  <input type="date" value={fDe} onChange={(e) => setFDe(e.target.value)} />
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">Até</span>
                  <input type="date" value={fAte} onChange={(e) => setFAte(e.target.value)} />
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">Plano</span>
                  <select value={fPlano} onChange={(e) => setFPlano(e.target.value)}>
                    <option value="">Todos</option>
                    <option value="ESSENCIAL">Essencial</option>
                    <option value="PROFISSIONAL">Profissional</option>
                  </select>
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">Competência (AAAA-MM)</span>
                  <input placeholder="2026-12" value={fCompetencia} onChange={(e) => setFCompetencia(e.target.value)} />
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">Fatura / Nº pedido</span>
                  <div className="acoes">
                    <input style={{ flex: 1 }} placeholder="Fatura ID" value={fFaturaId} onChange={(e) => setFFaturaId(e.target.value)} />
                    <input style={{ width: 96 }} placeholder="Pedido #" value={fPedidoNumero} onChange={(e) => setFPedidoNumero(e.target.value.replace(/\D/g, ''))} />
                  </div>
                </label>
              </div>
              <div className="acoes" style={{ marginBottom: 12 }}>
                <button type="button" className="botao pequeno" onClick={() => void carregar()}>Aplicar filtros</button>
                <button
                  type="button"
                  className="botao pequeno secundario"
                  onClick={() => { setFOrigem(''); setFDe(''); setFAte(''); setFPlano(''); setFCompetencia(''); setFFaturaId(''); setFPedidoNumero(''); setFSituacao(''); }}
                >
                  Limpar
                </button>
              </div>
              {dados.extrato.length === 0 ? (
                <p className="suave">Nenhum lançamento encontrado.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Origem</th>
                      <th>Tipo</th>
                      <th>Referência / Loja</th>
                      <th className="num">Valor</th>
                      <th>Observação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.extrato.map((l: any) => (
                      <tr key={l.id}>
                        <td className="pequeno">{dataHora(l.em)}</td>
                        <td><span className="etiqueta">{l.origem}</span></td>
                        <td className="pequeno">{l.tipo}</td>
                        <td className="pequeno">
                          {l.lojaNome ? `${l.lojaNome} · ` : ''}
                          {l.mpFaturaId ? `Fatura ${l.mpFaturaId}` : l.pedidoNumero ? `Pedido #${l.pedidoNumero}` : l.referencia}
                        </td>
                        <td className="num" style={{ color: l.valorCentavos >= 0 ? 'var(--sucesso)' : 'var(--erro)', fontWeight: 700 }}>
                          {l.valorCentavos >= 0 ? `+ ${formatarReais(l.valorCentavos)}` : formatarReais(l.valorCentavos)}
                        </td>
                        <td className="pequeno">
                          {l.observacao ?? '—'}
                          {l.simulado && <> <span className="etiqueta amarela">{SELO_SIM}</span></>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}

          {/* ABA 4: HISTÓRICO DE SAQUES */}
          {aba === 'historico' && (
            <section className="cartao">
              <div className="cartao-topo"><h2>Histórico de saques do fundador</h2></div>
              {dados.historicoSaques.length === 0 ? (
                <p className="suave">Nenhum saque realizado até o momento.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Modalidade</th>
                      <th className="num">Mensalidades</th>
                      <th className="num">Comissões</th>
                      <th className="num">Tarifa</th>
                      <th className="num">Total líquido</th>
                      <th>Destino (mascarado)</th>
                      <th>Status / Comprovante</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.historicoSaques.map((s: any) => (
                      <tr key={s.id}>
                        <td className="pequeno">{dataHora(s.pagoEm ?? s.criadoEm)}</td>
                        <td><span className="etiqueta">{s.modalidade}</span></td>
                        <td className="num">{formatarReais(s.valorMensalidadesCentavos)}</td>
                        <td className="num">{formatarReais(s.valorComissoesCentavos)}</td>
                        <td className="num">{formatarReais(s.tarifaTransferenciaCentavos)}</td>
                        <td className="num"><strong>{formatarReais(s.valorLiquidoCentavos)}</strong></td>
                        <td className="pequeno">{s.titularNome} · {s.chaveMascarada}</td>
                        <td className="pequeno">
                          <span className={`etiqueta ${s.status === 'PAGO' ? 'verde' : s.status === 'EM_CONCILIACAO' ? 'amarela' : 'vermelha'}`}>
                            {STATUS_SAQUE[s.status] ?? s.status}
                          </span>
                          {s.simulado && <div style={{ marginTop: 4 }}><span className="etiqueta amarela">{SELO_SIM}</span></div>}
                          {s.comprovante && <div className="suave">{s.comprovante}</div>}
                          {s.status === 'EM_CONCILIACAO' && (
                            <button type="button" className="botao pequeno secundario" style={{ marginTop: 6 }} onClick={() => void conciliarSaque(s.id)}>
                              Conciliar com provedor
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}

          {/* ABA 5: CONTA DE DESTINO VERIFICADA */}
          {aba === 'conta' && (
            <section className="cartao">
              <div className="cartao-topo"><h2>Conta bancária / Pix de destino do iLook</h2></div>
              {dados.contaDestino && (
                <div className="info">
                  <strong>Atual:</strong> {dados.contaDestino.titularNome} ({dados.contaDestino.tipoDocumento}) · Chave {dados.contaDestino.chaveMascarada} ({dados.contaDestino.tipoChavePix}) ·{' '}
                  {dados.contaDestino.instituicao ?? 'Instituição não informada'} ·{' '}
                  <strong>{dados.contaDestino.verificada ? `Verificada em ${dataHora(dados.contaDestino.verificadaEm)}` : 'Aguardando verificação'}</strong>
                  {!dados.contaDestino.verificada && (
                    <div style={{ marginTop: 10 }}>
                      <button type="button" className="botao pequeno" disabled={ocupado} onClick={() => void verificarContaDestino()}>
                        Confirmar verificação de titularidade
                      </button>
                    </div>
                  )}
                </div>
              )}
              <p className="suave pequeno">Ao cadastrar ou trocar a chave Pix de destino, novos saques ficam suspensos até nova verificação de titularidade.</p>
              <div className="grade">
                <label className="campo metade">
                  <span className="campo-rotulo">Titular / Razão Social do iLook</span>
                  <input value={destTitular} onChange={(e) => setDestTitular(e.target.value)} />
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">Documento</span>
                  <select value={destTipoDoc} onChange={(e) => setDestTipoDoc(e.target.value as 'CNPJ' | 'CPF')}>
                    <option value="CNPJ">CNPJ</option>
                    <option value="CPF">CPF</option>
                  </select>
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">Número do CPF/CNPJ</span>
                  <input value={destDoc} onChange={(e) => setDestDoc(e.target.value)} placeholder="Somente dígitos ou formatado" />
                </label>
                <label className="campo metade">
                  <span className="campo-rotulo">Chave Pix da mesma titularidade</span>
                  <input value={destChave} onChange={(e) => setDestChave(e.target.value)} placeholder="CNPJ, CPF, e-mail, telefone ou chave aleatória" />
                </label>
                <label className="campo metade">
                  <span className="campo-rotulo">Instituição financeira</span>
                  <input value={destInstituicao} onChange={(e) => setDestInstituicao(e.target.value)} placeholder="Ex.: Banco Inter, Asaas, Efí" />
                </label>
              </div>
              <button type="button" className="botao" disabled={ocupado || !destTitular || !destDoc || !destChave} onClick={() => void salvarContaDestino()}>
                Salvar conta de destino
              </button>
            </section>
          )}

          {/* ABA 6: CONCILIAÇÃO DA CONTA DE ORIGEM */}
          {aba === 'conciliacao' && (
            <section className="cartao">
              <div className="cartao-topo"><h2>Conciliação de caixa na conta de origem ({dados.contaOrigem})</h2></div>
              <p className="suave pequeno" style={{ marginTop: 0 }}>
                Informe o saldo confirmado no extrato do provedor. Quando a conta recebe valores de clientes e mensalidades no mesmo local,
                deixe desmarcada a opção de terceiros excluídos para proteger integralmente R$ de lojistas e entregadores.
              </p>
              <div className="grade">
                <label className="campo terco">
                  <span className="campo-rotulo">Saldo total no provedor (R$)</span>
                  <input value={concSaldoTotal} onChange={(e) => setConcSaldoTotal(mascararDinheiro(e.target.value))} placeholder="0,00" />
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">Saldo disponível no provedor (R$)</span>
                  <input value={concSaldoDisp} onChange={(e) => setConcSaldoDisp(mascararDinheiro(e.target.value))} placeholder="0,00" />
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">Reserva de risco (R$)</span>
                  <input value={concReservaRisco} onChange={(e) => setConcReservaRisco(mascararDinheiro(e.target.value))} placeholder="0,00" />
                </label>
                <label className="campo terco">
                  <span className="campo-rotulo">Despesas pendentes (R$)</span>
                  <input value={concDespesas} onChange={(e) => setConcDespesas(mascararDinheiro(e.target.value))} placeholder="0,00" />
                </label>
              </div>
              <label className="marcar">
                <input type="checkbox" checked={concTerceirosExcl} onChange={(e) => setConcTerceirosExcl(e.target.checked)} />
                <span>O saldo disponível informado acima já exclui obrigações de lojas e entregadores (evita desconto em duplicidade).</span>
              </label>
              <button type="button" className="botao" disabled={ocupado} onClick={() => void salvarConciliacao()}>
                Registrar conciliação de caixa
              </button>
            </section>
          )}
        </>
      )}
    </>
  );
}
