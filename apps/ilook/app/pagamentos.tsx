import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { Botao } from '../src/componentes/Botao';

export default function Pagamentos() {
  return <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo}>
    <View style={estilos.hero}><View style={estilos.heroIcone}><Ionicons name="shield-checkmark-outline" size={27} color={cores.branco} /></View><Text style={estilos.titulo}>Pagamento protegido</Text><Text style={estilos.subtitulo}>Escolha a forma de pagamento ao finalizar seu pedido.</Text></View>
    <View style={estilos.card}>
      <Linha icone="flash-outline" titulo="Pix" texto="Pague pelo aplicativo do seu banco usando o código ou QR Code mostrado após o pedido." />
      <Linha icone="card-outline" titulo="Cartão de crédito" texto="O pagamento é processado na página segura do Mercado Pago. O iLook não recebe os dados do cartão." ultimo />
    </View>
    <Text style={estilos.nota}>No momento, o app não salva cartões na conta. A forma disponível aparece no checkout do pedido.</Text>
    <Botao titulo="Ir para o carrinho" aoTocar={() => router.navigate('/carrinho')} estilo={{ marginTop: 20 }} />
  </ScrollView>;
}

function Linha({ icone, titulo, texto, ultimo }: { icone: keyof typeof Ionicons.glyphMap; titulo: string; texto: string; ultimo?: boolean }) {
  return <View style={[estilos.linha, !ultimo && estilos.divisor]}><View style={estilos.icone}><Ionicons name={icone} size={20} color={cores.azulEletrico} /></View><View style={{ flex: 1 }}><Text style={estilos.nome}>{titulo}</Text><Text style={estilos.texto}>{texto}</Text></View></View>;
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, paddingBottom: 32 },
  hero: { alignItems: 'center', padding: 22, backgroundColor: cores.azul, borderRadius: raio.lg },
  heroIcone: { width: 56, height: 56, borderRadius: 28, backgroundColor: cores.azulMedio, alignItems: 'center', justifyContent: 'center' },
  titulo: { color: cores.branco, fontSize: fonte.titulo, fontWeight: '900', marginTop: 10 },
  subtitulo: { color: cores.azulTextoClaro, fontSize: fonte.normal, textAlign: 'center', marginTop: 4 },
  card: { marginTop: 14, backgroundColor: cores.branco, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 14 },
  linha: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, paddingVertical: 15 },
  divisor: { borderBottomWidth: 1, borderBottomColor: cores.borda },
  icone: { width: 42, height: 42, borderRadius: raio.sm, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  nome: { color: cores.texto, fontWeight: '800', fontSize: fonte.normal },
  texto: { color: cores.textoSuave, fontSize: fonte.pequena + 1, lineHeight: 19, marginTop: 4 },
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1, lineHeight: 20, marginTop: 14, paddingHorizontal: 3 },
});
