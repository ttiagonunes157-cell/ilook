import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, marca, raio } from '@ilook/ui';
import { LogoMarca } from '../src/componentes/LogoMarca';
import { Botao } from '../src/componentes/Botao';

export default function Sobre() {
  return <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo}>
    <View style={estilos.marca}><LogoMarca slogan /></View>
    <View style={estilos.card}><Text style={estilos.titulo}>Moda local ao seu alcance</Text><Text style={estilos.texto}>O iLook conecta pessoas às lojas da cidade. Você pode conhecer produtos, consultar opções de entrega ou retirada e acompanhar seus pedidos pelo aplicativo.</Text></View>
    <View style={estilos.card}><Linha icone="storefront-outline" texto="Descubra lojas e produtos disponíveis no seu catálogo local."/><Linha icone="bag-check-outline" texto="Faça pedidos e acompanhe as atualizações registradas."/><Linha icone="shield-checkmark-outline" texto="Pague com as opções exibidas no checkout." ultimo/></View>
    <Botao titulo="Termos de Uso" variante="secundario" aoTocar={() => router.push({ pathname: '/termos', params: { doc: 'TERMOS_USO' } })} />
    <Botao titulo="Política de Privacidade" variante="secundario" aoTocar={() => router.push({ pathname: '/termos', params: { doc: 'PRIVACIDADE' } })} />
    <Text style={estilos.versao}>{marca.nome} · Moda ao seu alcance</Text>
  </ScrollView>;
}

function Linha({ icone, texto, ultimo }: { icone: keyof typeof Ionicons.glyphMap; texto: string; ultimo?: boolean }) { return <View style={[estilos.linha, !ultimo && estilos.divisor]}><Ionicons name={icone} size={20} color={cores.azulEletrico} /><Text style={estilos.textoLinha}>{texto}</Text></View>; }

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, gap: 13 },
  marca: { alignItems: 'center', paddingVertical: 24, backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda },
  card: { padding: 16, backgroundColor: cores.branco, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda },
  titulo: { color: cores.texto, fontSize: fonte.media + 1, fontWeight: '900' },
  texto: { color: cores.textoSuave, fontSize: fonte.normal, lineHeight: 22, marginTop: 7 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12 },
  divisor: { borderBottomWidth: 1, borderBottomColor: cores.borda },
  textoLinha: { flex: 1, color: cores.texto, fontSize: fonte.normal, lineHeight: 20 },
  versao: { textAlign: 'center', color: cores.textoSuave, fontSize: fonte.pequena, marginTop: 4 },
});
