import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { CATALOGO_SONS, pararSomAtual, tocarSom, type IdSom, type PerfilSom } from '../src/sons';

const SECOES: { perfil: PerfilSom; titulo: string; subtitulo: string }[] = [
  {
    perfil: 'proposta',
    titulo: 'Propostas de assinatura sonora',
    subtitulo: 'Compare Versão A (Ai-Lúk / I-Lúk), Versão B (Premium — adotada provisoriamente) e Versão C (Energética).',
  },
  { perfil: 'cliente', titulo: 'Aplicativo do cliente (11 eventos)', subtitulo: 'Microinterações, confirmações, entrega, reservas e Rewards.' },
  { perfil: 'lojista', titulo: 'Painel do lojista (6 eventos)', subtitulo: 'Assinatura principal de novo pedido, lembretes de SLA e estoque.' },
  { perfil: 'entregador', titulo: 'iLook Entregador (7 eventos)', subtitulo: 'Toque exclusivo de corrida, coleta, entrega e ganhos na carteira.' },
];

/** Página interna de demonstração sonora — disponível SOMENTE em ambiente de desenvolvimento (__DEV__). */
export default function EstudioSonsDev() {
  const [tocando, setTocando] = useState<IdSom | null>(null);

  if (!__DEV__) return <Redirect href="/" />;

  const todos = Object.values(CATALOGO_SONS);

  async function ouvir(id: IdSom) {
    setTocando(id);
    await tocarSom(id, { forcar: true });
    setTimeout(() => setTocando((atual) => (atual === id ? null : atual)), CATALOGO_SONS[id].duracaoMs + 150);
  }

  return (
    <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo}>
      <Stack.Screen options={{ title: 'Estúdio Sonoro (DEV)' }} />
      <View style={estilos.avisoDev}>
        <Ionicons name="musical-notes" size={20} color={cores.branco} />
        <View style={{ flex: 1 }}>
          <Text style={estilos.avisoTitulo}>Demonstração sonora · Somente DEV</Text>
          <Text style={estilos.avisoTexto}>Tonalidade Ré Maior (Dmaj9) · 28 faixas originais (4 propostas + 24 eventos). Oculta em produção.</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Parar som" onPress={() => { pararSomAtual(); setTocando(null); }} style={estilos.botaoParar}>
          <Ionicons name="stop" size={16} color={cores.branco} />
        </Pressable>
      </View>

      {SECOES.map((sec) => {
        const itens = todos.filter((s) => s.perfil === sec.perfil);
        return (
          <View key={sec.perfil} style={estilos.secao}>
            <Text style={estilos.secaoTitulo}>{sec.titulo}</Text>
            <Text style={estilos.secaoSub}>{sec.subtitulo}</Text>
            <View style={estilos.lista}>
              {itens.map((item) => {
                const ativo = tocando === item.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => void ouvir(item.id)}
                    style={[estilos.card, ativo && estilos.cardAtivo]}
                  >
                    <View style={[estilos.playBtn, ativo && estilos.playBtnAtivo]}>
                      <Ionicons name={ativo ? 'volume-high' : 'play'} size={18} color={ativo ? cores.branco : cores.azulEletrico} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={estilos.itemTitulo}>{item.titulo}</Text>
                      <Text style={estilos.itemDesc}>{item.descricao}</Text>
                    </View>
                    <Text style={estilos.duracao}>{(item.duracaoMs / 1000).toFixed(2)}s</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, gap: 18, paddingBottom: 40 },
  avisoDev: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.azul, borderRadius: raio.lg, padding: 14 },
  avisoTitulo: { color: cores.branco, fontWeight: '800', fontSize: fonte.normal },
  avisoTexto: { color: cores.azulClaro, fontSize: fonte.pequena, marginTop: 2 },
  botaoParar: { width: 36, height: 36, borderRadius: 18, backgroundColor: cores.azulMedio, alignItems: 'center', justifyContent: 'center' },
  secao: { gap: 6 },
  secaoTitulo: { fontSize: fonte.media + 1, fontWeight: '900', color: cores.azul },
  secaoSub: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginBottom: 4 },
  lista: { gap: 8 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.branco, borderRadius: raio.md, padding: 12, borderWidth: 1, borderColor: cores.borda },
  cardAtivo: { borderColor: cores.azulEletrico, backgroundColor: cores.azulClaro },
  playBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  playBtnAtivo: { backgroundColor: cores.azulEletrico },
  itemTitulo: { fontWeight: '800', color: cores.texto, fontSize: fonte.normal },
  itemDesc: { color: cores.textoSuave, fontSize: fonte.pequena, marginTop: 2 },
  duracao: { fontWeight: '800', color: cores.azul, fontSize: fonte.pequena },
});
