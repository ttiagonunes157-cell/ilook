import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatarPercentual, formatarReais, planoPorId } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { financeiro } from '../../src/api';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { usarDados } from '../../src/usarDados';

const STATUS = { A_PAGAR: 'A receber', ENVIANDO: 'Iniciando Pix', ENVIADO: 'Pix em processamento', BLOQUEADO: 'Bloqueado para análise', FALHOU: 'Falha no repasse', PAGO: 'Pago', CANCELADO: 'Cancelado' } as const;
const dataBR = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

export default function Financeiro() {
  const { dados: f, erro, carregando, recarregar } = usarDados(financeiro, []);
  if (carregando && !f) return <Carregando />;
  if (!f) return <ErroCarregar mensagem={erro} tentar={recarregar} />;
  const plano = planoPorId(f.plano);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundo }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={estilos.info}>
        <Text style={estilos.infoTexto}>
          Como no iFood: o cliente paga ao Ilook e o valor fica guardado. Quando o cliente recebe o pedido, a sua parte
              (o valor dos produtos menos {formatarPercentual(plano.comissaoBps)} do plano {plano.nome} e a tarifa online configurada) entra em “A receber” após confirmar a entrega e é enviada por Pix quando o saldo estiver disponível.
        </Text>
      </View>
      <View style={estilos.grade}>
        <Numero rotulo="Em garantia" valor={f.emGarantiaCentavos} detalhe={`${f.pedidosEmGarantia} pedido(s) a entregar`} destaque />
        <Numero rotulo="A receber" valor={f.aReceberCentavos} detalhe="pedidos entregues" />
        <Numero rotulo="Recebido" valor={f.recebidoCentavos} detalhe="já repassado" />
      </View>
      <Text style={estilos.secao}>Repasses</Text>
      {f.repasses.length === 0 && <Text style={estilos.suave}>Nenhum repasse ainda. Eles aparecem quando os pedidos são entregues.</Text>}
      {f.repasses.map((r) => (
        <View key={r.id} style={estilos.cartao}>
          <View style={{ flex: 1 }}>
            <Text style={estilos.titulo}>Pedido nº {r.pedidoNumero}</Text>
            <Text style={estilos.suave}>
              {r.status === 'PAGO' && r.pagoEm ? `Pago em ${dataBR(r.pagoEm)}` : `Previsto para ${dataBR(r.previstoPara)}`} · comissão {formatarReais(r.comissaoCentavos)} · tarifa online {formatarReais(r.taxaPagamentoOnlineCentavos)}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={estilos.valor}>{formatarReais(r.valorCentavos)}</Text>
            <Text style={[estilos.suave, r.status === 'PAGO' && { color: cores.sucesso, fontWeight: '700' }]}>{STATUS[r.status]}</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

function Numero({ rotulo, valor, detalhe, destaque }: { rotulo: string; valor: number; detalhe: string; destaque?: boolean }) {
  return (
    <View style={[estilos.numero, destaque && estilos.destaque]}>
      <Text style={[estilos.numeroRotulo, destaque && { color: cores.azulClaro }]}>{rotulo}</Text>
      <Text style={[estilos.numeroValor, destaque && { color: cores.branco }]}>{formatarReais(valor)}</Text>
      <Text style={[estilos.suave, destaque && { color: cores.azulClaro }]}>{detalhe}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  info: { backgroundColor: cores.azulClaro, borderRadius: raio.md, padding: 12 },
  infoTexto: { color: cores.azulEscuro, lineHeight: 20 },
  grade: { gap: 10 },
  numero: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, borderWidth: 1, borderColor: cores.borda },
  destaque: { backgroundColor: cores.azul, borderColor: cores.azul },
  numeroRotulo: { color: cores.textoSuave, fontWeight: '700' },
  numeroValor: { fontSize: fonte.titulo + 2, fontWeight: '800', color: cores.texto, marginVertical: 2 },
  secao: { fontSize: fonte.media, fontWeight: '800', color: cores.texto, marginTop: 6 },
  cartao: { flexDirection: 'row', gap: 12, backgroundColor: cores.branco, borderRadius: raio.md, padding: 14, borderWidth: 1, borderColor: cores.borda },
  titulo: { fontWeight: '700', color: cores.texto },
  valor: { fontWeight: '800', color: cores.texto, fontSize: fonte.media },
  suave: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
});
