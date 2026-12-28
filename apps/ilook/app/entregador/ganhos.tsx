import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import {
  atualizarChavePixEntregador,
  carteiraEntregador,
  mensagemDeErro,
  simularSaqueEntregador,
  solicitarSaqueEntregador,
} from '../../src/api';
import { ListaEsqueleto, Surgir } from '../../src/animacao';
import { Botao } from '../../src/componentes/Botao';
import { ErroCarregar } from '../../src/componentes/Carregando';
import { Campo } from '../../src/componentes/Campo';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { usarDados } from '../../src/usarDados';

const SELO_SIM = 'SIMULAÇÃO — SEM VALOR BANCÁRIO';
const STATUS: Record<string, string> = {
  SOLICITADO: 'Saque solicitado',
  ENVIANDO: 'Preparando transferência',
  ENVIADO: 'Transferência em processamento',
  EM_CONCILIACAO: 'Em conciliação com provedor',
  PAGO: 'Pix concluído',
  FALHOU: 'Falha no saque; valor devolvido à carteira',
  DEVOLVIDO: 'Devolvido pelo banco',
  CANCELADO: 'Cancelado',
  CREDITO_ENTREGA: 'Entrega confirmada',
  RESERVA_SAQUE: 'Valor reservado para saque',
  ESTORNO_SAQUE: 'Valor devolvido à carteira',
  AJUSTE_ADMIN: 'Ajuste de suporte',
};
const dataHoraBr = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const dia = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${dia} às ${hora}`;
};
const centavosDe = (valor: string) => Number(valor.replace(/\D/g, '') || 0);
const textoDeCentavos = (centavos: number) => `${Math.floor(centavos / 100)},${String(centavos % 100).padStart(2, '0')}`;
const mascararValor = (valor: string) => {
  const digitos = valor.replace(/\D/g, '').slice(0, 10);
  return digitos ? textoDeCentavos(Number(digitos)) : '';
};

/** Carteira do entregador (compartilhada entre iLook e iLook Entregador, alinhada à V7). */
export default function Ganhos() {
  const [periodo, setPeriodo] = useState<'todos' | '7d' | '30d'>('todos');
  const de =
    periodo === 'todos'
      ? undefined
      : new Date(Date.now() - (periodo === '7d' ? 7 : 30) * 86400000).toISOString().slice(0, 10);

  const { dados, erro, carregando, recarregar } = usarDados(() => carteiraEntregador(de ? { de } : undefined), [de], 15000);
  const [erroAcao, setErroAcao] = useState('');
  const [avisoAcao, setAvisoAcao] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [valorSaque, setValorSaque] = useState('');
  const [confirmarModo, setConfirmarModo] = useState<null | 'parcial' | 'tudo'>(null);
  const [ocultarSaldo, setOcultarSaldo] = useState(false);
  const [mostrarChave, setMostrarChave] = useState(false);
  const [novaChave, setNovaChave] = useState('');

  if (carregando && !dados) return <ListaEsqueleto comFoto={false} />;
  if (!dados) return <ErroCarregar mensagem={erro || 'Não deu para carregar.'} tentar={recarregar} />;

  const usarSimulacao = !dados.saquesHabilitados && !!dados.simulacaoDisponivel;
  const valorCentavos = centavosDe(valorSaque);
  const valorAcimaDoSaldo = valorCentavos > dados.disponivelCentavos;
  const podeSacar = (!!dados.saquesHabilitados || usarSimulacao) && dados.chavePixValidada && dados.disponivelCentavos >= 100;

  async function sacar(sacarTudo: boolean) {
    if (!dados) return;
    const alvo = sacarTudo ? dados.disponivelCentavos : valorCentavos;
    if (alvo < 100 || alvo > dados.disponivelCentavos) return;
    setErroAcao('');
    setAvisoAcao('');
    setOcupado(true);
    try {
      if (usarSimulacao) {
        const r = await simularSaqueEntregador({ valorCentavos: sacarTudo ? undefined : alvo, sacarTudo });
        setAvisoAcao(`Saque simulado de ${formatarReais(r.valorCentavos)} registrado (${SELO_SIM}).`);
      } else {
        await solicitarSaqueEntregador(alvo);
        setAvisoAcao(`Saque de ${formatarReais(alvo)} solicitado via Pix.`);
      }
      setConfirmarModo(null);
      setValorSaque('');
      await recarregar();
    } catch (e) {
      setErroAcao(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function salvarChavePix() {
    setErroAcao('');
    setAvisoAcao('');
    setOcupado(true);
    try {
      const r = await atualizarChavePixEntregador(novaChave);
      setNovaChave('');
      setMostrarChave(false);
      setAvisoAcao(`Chave ${r.chaveMascarada} salva. Aguarde conferência de titularidade para liberar novos saques.`);
      await recarregar();
    } catch (e) {
      setErroAcao(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundoSecundario }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}>
      <View style={s.topo}>
        <View style={{ flex: 1 }}>
          <Text style={s.selo}>ILOOK ENTREGADOR</Text>
          <Text style={s.tituloPagina}>Meus ganhos</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {([['todos', 'Tudo'], ['7d', '7d'], ['30d', '30d']] as const).map(([id, rot]) => (
            <Pressable key={id} onPress={() => setPeriodo(id)} style={[s.tag, periodo === id && s.tagAtiva]}>
              <Text style={periodo === id ? s.tagTxtAtiva : s.tagTxt}>{rot}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Surgir estilo={[s.saldo, vidro.escuro]}>
        <View style={s.linhaEntre}>
          <Text style={s.rotulo}>Saldo disponível na carteira</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={ocultarSaldo ? 'Mostrar saldo' : 'Ocultar saldo'} onPress={() => setOcultarSaldo((v) => !v)}>
            <Ionicons name={ocultarSaldo ? 'eye-off-outline' : 'eye-outline'} size={20} color={cores.azulClaro} />
          </Pressable>
        </View>
        <Text style={s.total}>{ocultarSaldo ? 'R$ •••••' : formatarReais(dados.disponivelCentavos)}</Text>
        <View style={s.seloSeguranca}>
          <Ionicons name="shield-checkmark-outline" size={16} color={cores.azulClaro} />
          <Text style={s.sub}>
            Chave Pix: {dados.chavePixMascarada ? `${dados.chavePixMascarada} (${dados.chavePixValidada ? 'validada' : 'em conferência'})` : 'não cadastrada'}
          </Text>
        </View>

        <View style={{ backgroundColor: cores.branco, borderRadius: raio.md, paddingHorizontal: 12, paddingTop: 12, marginTop: 8 }}>
          <Campo
            rotulo="Valor do saque (mín. R$ 1,00)"
            valor={valorSaque}
            aoMudar={(v) => setValorSaque(mascararValor(v))}
            teclado="decimal-pad"
            placeholder="0,00"
            dica={`Você pode sacar parcial ou integral até ${formatarReais(dados.disponivelCentavos)}.`}
            erro={valorAcimaDoSaldo ? 'O valor supera o saldo disponível.' : undefined}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <View style={{ flex: 1 }}>
            <Botao
              titulo={usarSimulacao ? 'Simular saque Pix' : 'Sacar via Pix'}
              aoTocar={() => setConfirmarModo('parcial')}
              carregando={ocupado}
              desativado={!podeSacar || valorCentavos < 100 || valorAcimaDoSaldo}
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
      </Surgir>

      <View style={s.resumo}>
        <View style={{ flex: 1 }}>
          <Text style={s.nota}>Ganhos acumulados</Text>
          <Text style={s.valor}>{ocultarSaldo ? '••••' : formatarReais(dados.ganhosAcumuladosCentavos)}</Text>
        </View>
        <View style={s.divisor} />
        <View style={{ flex: 1, paddingLeft: 12 }}>
          <Text style={s.nota}>Em processamento</Text>
          <Text style={s.valor}>{ocultarSaldo ? '••••' : formatarReais(dados.pendenteCentavos)}</Text>
        </View>
      </View>

      {usarSimulacao && (
        <View style={s.alertaSim}>
          <Text style={s.alertaSimTxt}>
            Ambiente de homologação: saques Pix reais estão desligados. O botão acima executa uma simulação ({SELO_SIM}).
          </Text>
        </View>
      )}
      {!dados.saquesHabilitados && !usarSimulacao && (
        <View style={s.avisoInfo}>
          <Ionicons name="information-circle-outline" size={20} color={cores.azulEletrico} />
          <Text style={s.avisoInfoTexto}>
            Saques via Pix reais aguardam habilitação do provedor. Seu saldo continua protegido na carteira.
          </Text>
        </View>
      )}
      {!dados.chavePixCadastrada && <Text style={s.alerta}>Cadastre sua chave Pix abaixo (titular do seu CPF) para receber saques.</Text>}
      {dados.chavePixCadastrada && !dados.chavePixValidada && (
        <Text style={s.alerta}>Sua chave Pix está em conferência de titularidade pela equipe antes de liberar novos saques.</Text>
      )}
      {dados.disponivelCentavos < 100 && <Text style={s.nota}>O valor mínimo para solicitar saque é R$ 1,00.</Text>}

      {/* Gestão de chave Pix */}
      <View style={s.blocoChave}>
        <Botao
          titulo={mostrarChave ? 'Ocultar gestão de chave Pix' : 'Gerenciar chave Pix'}
          variante="secundario"
          aoTocar={() => setMostrarChave((v) => !v)}
        />
        {mostrarChave && (
          <View style={{ gap: 8, marginTop: 10 }}>
            <Campo
              rotulo="Nova chave Pix (mesmo CPF do cadastro)"
              valor={novaChave}
              aoMudar={setNovaChave}
              dica="Por segurança, ao alterar a chave Pix novos saques ficam suspensos até conferência de titularidade."
            />
            <Botao titulo="Salvar chave Pix" carregando={ocupado} desativado={novaChave.trim().length < 5} aoTocar={() => void salvarChavePix()} />
          </View>
        )}
      </View>

      {!!erroAcao && <Text style={s.erro}>{erroAcao}</Text>}
      {!!avisoAcao && <Text style={s.sucesso}>{avisoAcao}</Text>}

      <Text style={s.titulo}>Movimentações</Text>
      {dados.lancamentos.length === 0 && <Text style={s.nota}>As entregas concluídas no período aparecerão aqui.</Text>}
      {dados.lancamentos.map((l, i) => {
        const positivo = l.valorCentavos >= 0;
        return (
          <Surgir key={`${l.tipo}-${l.em}-${i}`} ordem={i} estilo={s.linha}>
            <View style={[s.iconeMov, { backgroundColor: positivo ? cores.sucessoClaro : cores.erroClaro }]}>
              <Ionicons name={positivo ? 'cube-outline' : 'arrow-up-outline'} size={20} color={positivo ? cores.sucesso : cores.erro} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.item}>{l.pedidoNumero ? `Entrega #${l.pedidoNumero}` : STATUS[l.tipo] ?? l.tipo}</Text>
              <Text style={s.nota} numberOfLines={1}>{STATUS[l.tipo] ?? l.tipo} · {dataHoraBr(l.em)}</Text>
            </View>
            <Text style={[s.valorMov, { color: positivo ? cores.sucesso : cores.erro }]}>
              {ocultarSaldo ? (positivo ? '+ ••••' : '••••') : positivo ? `+ ${formatarReais(l.valorCentavos)}` : formatarReais(l.valorCentavos)}
            </Text>
          </Surgir>
        );
      })}

      {dados.saques.length > 0 && (
        <>
          <Text style={s.titulo}>Histórico de saques Pix</Text>
          {dados.saques.map((x) => (
            <View key={x.id} style={s.linhaCol}>
              <View style={s.linhaEntre}>
                <Text style={s.item}>{formatarReais(x.valorCentavos)} · {STATUS[x.status] ?? x.status}</Text>
                <Text style={s.nota}>{dataHoraBr(x.pagoEm ?? x.criadoEm)}</Text>
              </View>
              {x.simulado && <Text style={s.seloSim}>{SELO_SIM}</Text>}
              {x.comprovante && <Text selectable style={s.nota}>Comprovante: {x.comprovante}</Text>}
              {x.erro && <Text style={s.erro}>{x.erro}</Text>}
            </View>
          ))}
        </>
      )}

      {!!erro && <Text style={s.erro}>{erro}</Text>}
      <Confirmacao
        visivel={confirmarModo !== null}
        titulo={usarSimulacao ? 'Confirmar simulação de saque?' : 'Confirmar saque via Pix?'}
        mensagem={
          confirmarModo === 'tudo'
            ? `Solicitar ${formatarReais(dados.disponivelCentavos)} para sua chave Pix validada (${dados.chavePixMascarada ?? ''}).${usarSimulacao ? ` (${SELO_SIM})` : ''}`
            : `Solicitar ${formatarReais(valorCentavos)} para sua chave Pix validada (${dados.chavePixMascarada ?? ''}).${usarSimulacao ? ` (${SELO_SIM})` : ''}`
        }
        confirmar={usarSimulacao ? 'Simular saque' : 'Confirmar saque'}
        aoConfirmar={() => void sacar(confirmarModo === 'tudo')}
        aoCancelar={() => setConfirmarModo(null)}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  topo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  selo: { fontSize: 11, fontWeight: '800', letterSpacing: 0.9, color: cores.azulEletrico },
  tituloPagina: { fontSize: fonte.grande, fontWeight: '900', color: cores.azul, marginTop: 2 },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  saldo: { borderRadius: raio.lg, padding: 20, gap: 6 },
  rotulo: { color: cores.azulTextoClaro, fontWeight: '600', fontSize: fonte.normal },
  total: { color: cores.branco, fontSize: 34, fontWeight: '900' },
  seloSeguranca: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  sub: { color: cores.azulClaro, fontSize: fonte.pequena + 1, flex: 1 },
  resumo: { flexDirection: 'row', alignItems: 'center', backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, borderWidth: 1, borderColor: cores.borda },
  divisor: { width: 1, height: 38, backgroundColor: cores.borda },
  avisoInfo: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EDF2FB', padding: 14, borderRadius: raio.lg },
  avisoInfoTexto: { flex: 1, color: cores.azul, fontSize: fonte.pequena + 1, fontWeight: '600' },
  alertaSim: { backgroundColor: cores.alertaClaro, borderWidth: 1, borderColor: cores.alerta, padding: 12, borderRadius: raio.md },
  alertaSimTxt: { color: '#7a5200', fontSize: fonte.pequena + 1, fontWeight: '600' },
  blocoChave: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, borderWidth: 1, borderColor: cores.borda },
  titulo: { color: cores.azul, fontSize: fonte.media + 2, fontWeight: '900', marginTop: 4 },
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  valor: { color: cores.azul, fontSize: fonte.titulo - 2, fontWeight: '900', marginTop: 2 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, borderWidth: 1, borderColor: cores.borda },
  linhaCol: { gap: 6, backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, borderWidth: 1, borderColor: cores.borda },
  iconeMov: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  item: { color: cores.texto, fontWeight: '800', fontSize: fonte.normal },
  valorMov: { fontWeight: '900', fontSize: fonte.normal },
  erro: { color: cores.erro, fontWeight: '600' },
  sucesso: { color: cores.sucesso, fontWeight: '700', backgroundColor: cores.sucessoClaro, padding: 10, borderRadius: raio.md },
  alerta: { color: cores.alerta, backgroundColor: cores.alertaClaro, padding: 12, borderRadius: raio.md },
  seloSim: { alignSelf: 'flex-start', backgroundColor: cores.alertaClaro, color: '#7a5200', fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  tag: { borderWidth: 1, borderColor: cores.borda, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: cores.branco },
  tagAtiva: { backgroundColor: cores.azul, borderColor: cores.azul },
  tagTxt: { color: cores.texto, fontSize: 12, fontWeight: '700' },
  tagTxtAtiva: { color: cores.branco, fontSize: 12, fontWeight: '700' },
});
