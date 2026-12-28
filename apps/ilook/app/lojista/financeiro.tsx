import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatarPercentual, formatarReais, planoPorId } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { atualizarChavePixLoja, financeiroLojaV7, mensagemDeErro, solicitarSaqueLoja } from '../../src/api';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { usarDados } from '../../src/usarDados';

const SELO_SIM = 'SIMULAÇÃO — SEM VALOR BANCÁRIO';
const STATUS: Record<string, string> = {
  A_PAGAR: 'Disponível / A liberar',
  ENVIANDO: 'Iniciando Pix',
  ENVIADO: 'Em processamento',
  EM_CONCILIACAO: 'Em conciliação',
  BLOQUEADO: 'Bloqueado',
  FALHOU: 'Falha no repasse',
  PAGO: 'Pago',
  DEVOLVIDO: 'Devolvido',
  CANCELADO: 'Cancelado',
};

const dataBR = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const centavosDe = (valor: string) => Number(valor.replace(/\D/g, '') || 0);
const mascararValor = (valor: string) => {
  const dig = valor.replace(/\D/g, '').slice(0, 10);
  if (!dig) return '';
  const c = Number(dig);
  return `${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}`;
};

export default function Financeiro() {
  const [periodo, setPeriodo] = useState<'todos' | '7d' | '30d'>('todos');
  const de =
    periodo === 'todos'
      ? undefined
      : new Date(Date.now() - (periodo === '7d' ? 7 : 30) * 86400000).toISOString().slice(0, 10);

  const { dados: f, erro, carregando, recarregar } = usarDados(() => financeiroLojaV7(de ? { de } : undefined), [de], 20000);
  const [valorSaque, setValorSaque] = useState('');
  const [confirmarModo, setConfirmarModo] = useState<null | 'parcial' | 'tudo'>(null);
  const [mostrarChave, setMostrarChave] = useState(false);
  const [novaChave, setNovaChave] = useState('');
  const [erroAcao, setErroAcao] = useState('');
  const [avisoAcao, setAvisoAcao] = useState('');
  const [ocupado, setOcupado] = useState(false);

  if (carregando && !f) return <Carregando />;
  if (!f) return <ErroCarregar mensagem={erro || 'Acesso financeiro exclusivo do proprietário da loja.'} tentar={recarregar} />;

  const plano = planoPorId(f.plano);
  const usarSimulacao = !f.saquesReaisHabilitados && !!f.simulacaoDisponivel;
  const valorCentavos = centavosDe(valorSaque);
  const maxDia = Math.max(1, ...(f.graficoPeriodo ?? []).map((g: any) => Number(g.liquidoCentavos)));
  const podeSacar = (f.saquesReaisHabilitados || usarSimulacao) && f.chavePix?.validada && f.disponivelCentavos > 0;

  async function executarSaque(sacarTudo: boolean) {
    setErroAcao('');
    setAvisoAcao('');
    setOcupado(true);
    try {
      const r = await solicitarSaqueLoja({
        valorCentavos: sacarTudo ? undefined : valorCentavos,
        sacarTudo,
        simulado: usarSimulacao,
      });
      setConfirmarModo(null);
      setValorSaque('');
      setAvisoAcao(
        r.simulado
          ? `Saque simulado de ${formatarReais(r.valorCentavos)} registrado (${SELO_SIM}).`
          : `Saque via Pix de ${formatarReais(r.valorCentavos)} solicitado.`,
      );
      await recarregar();
    } catch (e) {
      setErroAcao(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function salvarChave() {
    setErroAcao('');
    setAvisoAcao('');
    setOcupado(true);
    try {
      await atualizarChavePixLoja(novaChave);
      setNovaChave('');
      setMostrarChave(false);
      setAvisoAcao('Chave Pix atualizada. Aguarde a conferência de titularidade para liberar novos saques.');
      await recarregar();
    } catch (e) {
      setErroAcao(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundo }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
      <View style={estilos.info}>
        <Text style={estilos.infoTexto}>
          Plano {plano.nome} ({formatarPercentual(plano.comissaoBps)} por venda). Acesso exclusivo do proprietário da loja.
        </Text>
      </View>

      {usarSimulacao && (
        <View style={estilos.alertaSim}>
          <Text style={estilos.alertaSimTexto}>
            Saques Pix reais estão desligados neste ambiente. O botão abaixo executa uma simulação ({SELO_SIM}).
          </Text>
        </View>
      )}

      <View style={estilos.grade}>
        <Numero rotulo="Disponível para saque" valor={f.disponivelCentavos} detalhe="Pronto para Pix" destaque />
        <View style={estilos.dupla}>
          <Numero rotulo="Em garantia" valor={f.emGarantiaCentavos} detalhe={`${f.pedidosEmGarantia} pedido(s)`} compacto />
          <Numero rotulo="A liberar" valor={f.aLiberarCentavos} detalhe="No prazo do meio" compacto />
        </View>
        <View style={estilos.dupla}>
          <Numero rotulo="Reservado" valor={f.reservadoCentavos} detalhe="Pix em andamento" compacto />
          <Numero rotulo="Bloqueado" valor={f.bloqueadoCentavos} detalhe="Análise / disputa" compacto />
        </View>
        <Numero rotulo="Recebido" valor={f.recebidoCentavos} detalhe="Total já transferido à loja" />
      </View>

      {/* Bloco de saque parcial ou integral */}
      <View style={estilos.cartaoCol}>
        <Text style={estilos.titulo}>{usarSimulacao ? 'Simular saque Pix' : 'Sacar via Pix'}</Text>
        <Text style={estilos.suave}>
          Chave Pix: {f.chavePix?.cadastrada ? `${f.chavePix.mascarada} · ${f.chavePix.validada ? 'Validada' : 'Aguardando validação'}` : 'Não cadastrada'}
        </Text>
        {f.motivosIndisponibilidade?.map((m: string, i: number) => (
          <Text key={i} style={estilos.avisoMotivo}>• {m}</Text>
        ))}
        <Campo
          rotulo="Valor do saque (R$)"
          valor={valorSaque}
          aoMudar={(v) => setValorSaque(mascararValor(v))}
          teclado="decimal-pad"
          placeholder="0,00"
          dica={`Disponível: ${formatarReais(f.disponivelCentavos)}`}
        />
        <View style={estilos.dupla}>
          <View style={{ flex: 1 }}>
            <Botao
              titulo={usarSimulacao ? 'Simular saque Pix' : 'Sacar via Pix'}
              aoTocar={() => setConfirmarModo('parcial')}
              carregando={ocupado}
              desativado={!podeSacar || valorCentavos <= 0 || valorCentavos > f.disponivelCentavos}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Botao
              titulo="Sacar tudo"
              variante="secundario"
              aoTocar={() => setConfirmarModo('tudo')}
              carregando={ocupado}
              desativado={!podeSacar}
            />
          </View>
        </View>
        <Botao
          titulo={mostrarChave ? 'Fechar gestão de chave Pix' : 'Gerenciar chave Pix da loja'}
          variante="texto"
          aoTocar={() => setMostrarChave((v) => !v)}
        />
        {mostrarChave && (
          <View style={{ gap: 8, marginTop: 4 }}>
            <Campo
              rotulo="Nova chave Pix (CPF/CNPJ titular)"
              valor={novaChave}
              aoMudar={setNovaChave}
              dica="A chave precisa pertencer ao CPF/CNPJ titular da loja; novos saques aguardam nova validação."
            />
            <Botao titulo="Salvar chave Pix" carregando={ocupado} desativado={novaChave.trim().length < 5} aoTocar={() => void salvarChave()} />
          </View>
        )}
      </View>

      {!!erroAcao && <Text accessibilityRole="alert" style={estilos.erro}>{erroAcao}</Text>}
      {!!avisoAcao && <Text style={estilos.sucesso}>{avisoAcao}</Text>}
      {!!erro && <Text accessibilityRole="alert" style={estilos.erro}>Falha na última atualização.</Text>}

      {/* Filtro e gráfico por período */}
      <View style={estilos.cartaoCol}>
        <View style={estilos.linhaEntre}>
          <Text style={estilos.titulo}>Desempenho por período</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {([['todos', 'Tudo'], ['7d', '7d'], ['30d', '30d']] as const).map(([id, rot]) => (
              <Pressable key={id} onPress={() => setPeriodo(id)} style={[estilos.tag, periodo === id && estilos.tagAtiva]}>
                <Text style={periodo === id ? estilos.tagTxtAtiva : estilos.tagTxt}>{rot}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        {(f.graficoPeriodo ?? []).length === 0 ? (
          <Text style={estilos.suave}>Sem recebíveis no período selecionado.</Text>
        ) : (
          (f.graficoPeriodo ?? []).map((g: any) => (
            <View key={g.dia} style={{ gap: 4 }}>
              <View style={estilos.linhaEntre}>
                <Text style={estilos.suave}>{dataBR(g.dia)}</Text>
                <Text style={estilos.suave}>{formatarReais(g.liquidoCentavos)} ({g.pedidos})</Text>
              </View>
              <View style={estilos.barraFundo}>
                <View style={[estilos.barraPreenchida, { width: `${Math.max(5, Math.round((Number(g.liquidoCentavos) / maxDia) * 100))}%` }]} />
              </View>
            </View>
          ))
        )}
      </View>

      <Text style={estilos.secao}>Extrato de vendas ({f.repasses.length})</Text>
      {f.repasses.length === 0 && <Text style={estilos.suave}>Nenhum repasse ainda.</Text>}
      {f.repasses.map((r: any) => (
        <View key={r.id} style={estilos.cartao}>
          <View style={{ flex: 1 }}>
            <Text style={estilos.titulo}>Pedido nº {r.pedidoNumero}</Text>
            <Text style={estilos.suave}>
              Disponível no pedido: {formatarReais(r.disponivelNoRepasseCentavos)} · já sacado: {formatarReais(r.alocadoSaqueCentavos)}
            </Text>
            <Text style={estilos.suave}>
              {r.status === 'PAGO' && r.pagoEm ? `Pago em ${dataBR(r.pagoEm)}` : `Previsto ${dataBR(r.previstoPara)}`} · comissão {formatarReais(r.comissaoCentavos)}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={estilos.valor}>{formatarReais(r.valorCentavos)}</Text>
            <Text style={[estilos.suave, r.status === 'PAGO' && { color: cores.sucesso, fontWeight: '700' }]}>{STATUS[r.status] ?? r.status}</Text>
          </View>
        </View>
      ))}

      <Text style={estilos.secao}>Histórico de saques e comprovantes ({f.saques.length})</Text>
      {f.saques.length === 0 && <Text style={estilos.suave}>Nenhum saque solicitado ainda.</Text>}
      {f.saques.map((x: any) => (
        <View key={x.id} style={estilos.cartaoCol}>
          <View style={estilos.linhaEntre}>
            <Text style={estilos.titulo}>{formatarReais(x.valorCentavos)}</Text>
            <Text style={[estilos.suave, x.status === 'PAGO' && { color: cores.sucesso, fontWeight: '700' }]}>{STATUS[x.status] ?? x.status}</Text>
          </View>
          <Text style={estilos.suave}>Chave {x.chaveMascarada} · {dataBR(x.pagoEm ?? x.criadoEm)}</Text>
          {x.simulado && <Text style={estilos.seloSim}>{SELO_SIM}</Text>}
          {x.comprovante && <Text selectable style={estilos.suave}>Comprovante: {x.comprovante}</Text>}
          {x.erro && <Text style={estilos.erro}>{x.erro}</Text>}
        </View>
      ))}

      <Confirmacao
        visivel={confirmarModo !== null}
        titulo={usarSimulacao ? 'Confirmar simulação de saque Pix?' : 'Confirmar saque via Pix?'}
        mensagem={
          confirmarModo === 'tudo'
            ? `Transferir ${formatarReais(f.disponivelCentavos)} para a chave ${f.chavePix?.mascarada ?? ''}.${usarSimulacao ? ` (${SELO_SIM})` : ''}`
            : `Transferir ${formatarReais(valorCentavos)} para a chave ${f.chavePix?.mascarada ?? ''}.${usarSimulacao ? ` (${SELO_SIM})` : ''}`
        }
        confirmar={usarSimulacao ? 'Simular agora' : 'Confirmar saque'}
        aoConfirmar={() => void executarSaque(confirmarModo === 'tudo')}
        aoCancelar={() => setConfirmarModo(null)}
      />
    </ScrollView>
  );
}

function Numero({ rotulo, valor, detalhe, destaque, compacto }: { rotulo: string; valor: number; detalhe: string; destaque?: boolean; compacto?: boolean }) {
  return (
    <View style={[estilos.numero, destaque && estilos.destaque, compacto && { flex: 1 }]}>
      <Text style={[estilos.numeroRotulo, destaque && { color: cores.azulClaro }]}>{rotulo}</Text>
      <Text style={[estilos.numeroValor, destaque && { color: cores.branco }, compacto && { fontSize: fonte.media + 2 }]}>{formatarReais(valor)}</Text>
      <Text style={[estilos.suave, destaque && { color: cores.azulClaro }]}>{detalhe}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  info: { backgroundColor: cores.azulClaro, borderRadius: raio.md, padding: 12 },
  infoTexto: { color: cores.azulEscuro, lineHeight: 20 },
  alertaSim: { backgroundColor: cores.alertaClaro, borderRadius: raio.md, padding: 12, borderWidth: 1, borderColor: cores.alerta },
  alertaSimTexto: { color: '#7a5200', fontSize: fonte.pequena + 1, fontWeight: '600' },
  grade: { gap: 10 },
  dupla: { flexDirection: 'row', gap: 10 },
  numero: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, borderWidth: 1, borderColor: cores.borda },
  destaque: { backgroundColor: cores.azul, borderColor: cores.azul },
  numeroRotulo: { color: cores.textoSuave, fontWeight: '700' },
  numeroValor: { fontSize: fonte.titulo + 2, fontWeight: '800', color: cores.texto, marginVertical: 2 },
  secao: { fontSize: fonte.media, fontWeight: '800', color: cores.texto, marginTop: 6 },
  cartao: { flexDirection: 'row', gap: 12, backgroundColor: cores.branco, borderRadius: raio.md, padding: 14, borderWidth: 1, borderColor: cores.borda },
  cartaoCol: { gap: 8, backgroundColor: cores.branco, borderRadius: raio.md, padding: 14, borderWidth: 1, borderColor: cores.borda },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titulo: { fontWeight: '700', color: cores.texto },
  valor: { fontWeight: '800', color: cores.texto, fontSize: fonte.media },
  suave: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  avisoMotivo: { color: '#7a5200', fontSize: fonte.pequena + 1 },
  erro: { color: cores.erro, fontWeight: '600' },
  sucesso: { color: cores.sucesso, fontWeight: '700', backgroundColor: cores.sucessoClaro, padding: 10, borderRadius: raio.md },
  seloSim: { alignSelf: 'flex-start', backgroundColor: cores.alertaClaro, color: '#7a5200', fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  tag: { borderWidth: 1, borderColor: cores.borda, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagAtiva: { backgroundColor: cores.azul, borderColor: cores.azul },
  tagTxt: { color: cores.texto, fontSize: 12, fontWeight: '600' },
  tagTxtAtiva: { color: cores.branco, fontSize: 12, fontWeight: '700' },
  barraFundo: { height: 7, backgroundColor: cores.borda, borderRadius: 4, overflow: 'hidden' },
  barraPreenchida: { height: 7, backgroundColor: cores.azulEletrico },
});
