import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { carteiraEntregador, mensagemDeErro, solicitarSaqueEntregador } from '../../src/api';
import { ListaEsqueleto, Surgir } from '../../src/animacao';
import { Botao } from '../../src/componentes/Botao';
import { ErroCarregar } from '../../src/componentes/Carregando';
import { Campo } from '../../src/componentes/Campo';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { usarDados } from '../../src/usarDados';

const STATUS: Record<string, string> = {
  SOLICITADO: 'Saque solicitado',
  ENVIANDO: 'Preparando transferência',
  ENVIADO: 'Transferência em processamento',
  PAGO: 'Pix concluído',
  FALHOU: 'Falha no saque; valor devolvido à carteira',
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

/** Carteira do entregador alinhada à tela 16 do kit visual (saldo calculado no servidor). */
export default function Ganhos() {
  const { dados, erro, carregando, recarregar } = usarDados(carteiraEntregador, [], 15000);
  const [erroAcao, setErroAcao] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [valorSaque, setValorSaque] = useState('');
  const [confirmarSaque, setConfirmarSaque] = useState(false);
  const [ocultarSaldo, setOcultarSaldo] = useState(false);

  if (carregando && !dados) return <ListaEsqueleto comFoto={false} />;
  if (!dados) return <ErroCarregar mensagem={erro || 'Não deu para carregar.'} tentar={recarregar} />;

  const valorCentavos = centavosDe(valorSaque);
  const valorAcimaDoSaldo = valorCentavos > dados.disponivelCentavos;

  async function sacar() {
    if (!dados?.saquesHabilitados || valorCentavos < 100 || valorCentavos > dados.disponivelCentavos) return;
    setErroAcao('');
    setOcupado(true);
    try {
      await solicitarSaqueEntregador(valorCentavos);
      setConfirmarSaque(false);
      setValorSaque('');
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
      </View>

      <Surgir estilo={[s.saldo, vidro.escuro]}>
        <View style={s.linhaEntre}>
          <Text style={s.rotulo}>Saldo na carteira</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={ocultarSaldo ? 'Mostrar saldo' : 'Ocultar saldo'} onPress={() => setOcultarSaldo((v) => !v)}>
            <Ionicons name={ocultarSaldo ? 'eye-off-outline' : 'eye-outline'} size={20} color={cores.azulClaro} />
          </Pressable>
        </View>
        <Text style={s.total}>{ocultarSaldo ? 'R$ •••••' : formatarReais(dados.disponivelCentavos)}</Text>
        <View style={s.seloSeguranca}>
          <Ionicons name="shield-checkmark-outline" size={16} color={cores.azulClaro} />
          <Text style={s.sub}>Saldo de entregas concluídas</Text>
        </View>

        {dados.saquesHabilitados && (
          <>
            <View style={{ backgroundColor: cores.branco, borderRadius: raio.md, paddingHorizontal: 12, paddingTop: 12, marginTop: 8 }}>
              <Campo
                rotulo="Valor do saque"
                valor={valorSaque}
                aoMudar={(v) => setValorSaque(mascararValor(v))}
                teclado="decimal-pad"
                placeholder="0,00"
                dica={`Você pode sacar até ${formatarReais(dados.disponivelCentavos)}.`}
                erro={valorAcimaDoSaldo ? 'O valor supera o saldo disponível.' : undefined}
              />
            </View>
            <Botao
              titulo="Solicitar saque via Pix"
              aoTocar={() => setConfirmarSaque(true)}
              carregando={ocupado}
              desativado={valorCentavos < 100 || valorAcimaDoSaldo || !dados.chavePixValidada}
              estilo={{ marginTop: 6 }}
            />
          </>
        )}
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

      {!dados.saquesHabilitados && (
        <View style={s.avisoInfo}>
          <Ionicons name="information-circle-outline" size={20} color={cores.azulEletrico} />
          <Text style={s.avisoInfoTexto}>Saques via Pix indisponíveis no momento. Seu saldo continua seguro na carteira.</Text>
        </View>
      )}
      {!dados.chavePixCadastrada && <Text style={s.alerta}>Cadastre sua chave Pix no perfil do entregador para receber saques.</Text>}
      {dados.chavePixCadastrada && !dados.chavePixValidada && <Text style={s.alerta}>A chave Pix ainda precisa ser conferida pela equipe antes do primeiro saque.</Text>}
      {dados.saquesHabilitados && dados.disponivelCentavos < 100 && <Text style={s.nota}>O valor mínimo para solicitar saque é R$ 1,00.</Text>}
      {!!erroAcao && <Text style={s.erro}>{erroAcao}</Text>}

      <Text style={s.titulo}>Movimentações</Text>
      {dados.lancamentos.length === 0 && <Text style={s.nota}>As entregas concluídas aparecerão aqui.</Text>}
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
          <Text style={s.titulo}>Saques Pix</Text>
          {dados.saques.map((x) => (
            <View key={x.id} style={s.linha}>
              <View style={{ flex: 1 }}>
                <Text style={s.item}>{formatarReais(x.valorCentavos)} · {STATUS[x.status] ?? x.status}</Text>
                <Text style={s.nota}>{dataHoraBr(x.pagoEm ?? x.criadoEm)}{x.erro ? ` · ${x.erro}` : ''}</Text>
              </View>
            </View>
          ))}
        </>
      )}

      {!!erro && <Text style={s.erro}>{erro}</Text>}
      <Confirmacao
        visivel={confirmarSaque}
        titulo="Confirmar saque via Pix?"
        mensagem={`Vamos solicitar ${formatarReais(valorCentavos)} para a chave Pix já validada. O saldo ficará reservado enquanto o provedor processa a transferência.`}
        confirmar="Confirmar saque"
        aoConfirmar={() => void sacar()}
        aoCancelar={() => setConfirmarSaque(false)}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  topo: { flexDirection: 'row', alignItems: 'center' },
  selo: { fontSize: 11, fontWeight: '800', letterSpacing: 0.9, color: cores.azulEletrico },
  tituloPagina: { fontSize: fonte.grande, fontWeight: '900', color: cores.azul, marginTop: 2 },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  saldo: { borderRadius: raio.lg, padding: 20, gap: 6 },
  rotulo: { color: cores.azulTextoClaro, fontWeight: '600', fontSize: fonte.normal },
  total: { color: cores.branco, fontSize: 34, fontWeight: '900' },
  seloSeguranca: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  sub: { color: cores.azulClaro, fontSize: fonte.pequena + 1 },
  resumo: { flexDirection: 'row', alignItems: 'center', backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, borderWidth: 1, borderColor: cores.borda },
  divisor: { width: 1, height: 38, backgroundColor: cores.borda },
  avisoInfo: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EDF2FB', padding: 14, borderRadius: raio.lg },
  avisoInfoTexto: { flex: 1, color: cores.azul, fontSize: fonte.pequena + 1, fontWeight: '600' },
  titulo: { color: cores.azul, fontSize: fonte.media + 2, fontWeight: '900', marginTop: 4 },
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  valor: { color: cores.azul, fontSize: fonte.titulo - 2, fontWeight: '900', marginTop: 2 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, borderWidth: 1, borderColor: cores.borda },
  iconeMov: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  item: { color: cores.texto, fontWeight: '800', fontSize: fonte.normal },
  valorMov: { fontWeight: '900', fontSize: fonte.normal },
  erro: { color: cores.erro, fontWeight: '600' },
  alerta: { color: cores.alerta, backgroundColor: cores.alertaClaro, padding: 12, borderRadius: raio.md },
});
