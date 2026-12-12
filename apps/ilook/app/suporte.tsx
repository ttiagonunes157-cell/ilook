import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { Botao } from '../src/componentes/Botao';

const DUVIDAS = [
  ['Como acompanho meu pedido?', 'Abra Perfil > Minhas compras e selecione o pedido. O status e o histórico mostram as atualizações recebidas pelo iLook.'],
  ['Como funciona a entrega?', 'O valor e a disponibilidade são mostrados pela loja. Se o frete depender da distância, o checkout calcula o preço após você informar o endereço.'],
  ['Quais formas de pagamento posso usar?', 'As opções disponíveis aparecem no checkout. Atualmente, o iLook aceita Pix e cartão processado pelo Mercado Pago.'],
  ['Como aplico um cupom?', 'Abra a página da loja para consultar os cupons que ela disponibiliza. No checkout, informe o código para validar o desconto.'],
];

export default function Suporte() {
  return <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo}>
    <View style={estilos.intro}><View style={estilos.icone}><Ionicons name="help-buoy-outline" size={27} color={cores.azulEletrico} /></View><Text style={estilos.titulo}>Como podemos ajudar?</Text><Text style={estilos.subtitulo}>Respostas rápidas sobre o uso do iLook.</Text></View>
    {DUVIDAS.map(([pergunta, resposta]) => <View key={pergunta} style={estilos.card}><Text style={estilos.pergunta}>{pergunta}</Text><Text style={estilos.resposta}>{resposta}</Text></View>)}
    <Botao titulo="Ver minhas compras" variante="secundario" aoTocar={() => router.navigate('/pedidos')} estilo={{ marginTop: 4 }} />
    <Text style={estilos.nota}>A central de atendimento ainda não está integrada ao app. As informações desta tela refletem os recursos disponíveis hoje.</Text>
  </ScrollView>;
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, gap: 10, paddingBottom: 32 },
  intro: { alignItems: 'center', padding: 20, backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, marginBottom: 4 },
  icone: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.azulClaro, borderRadius: 28 },
  titulo: { color: cores.texto, fontSize: fonte.titulo, fontWeight: '900', marginTop: 10 },
  subtitulo: { color: cores.textoSuave, marginTop: 3 },
  card: { backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, padding: 15 },
  pergunta: { color: cores.texto, fontSize: fonte.normal, fontWeight: '800' },
  resposta: { color: cores.textoSuave, fontSize: fonte.normal, lineHeight: 21, marginTop: 6 },
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1, lineHeight: 19, marginTop: 8 },
});
