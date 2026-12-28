import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { CATALOGO_SONS, ESTUDIO_SONS_ATIVO, pararSomAtual, tocarSom, type IdSom, type PerfilSom } from '../src/sons';

const SECOES: { perfil: PerfilSom; titulo: string; subtitulo: string }[] = [
  {
    perfil: 'proposta',
    titulo: '12 Propostas de assinatura sonora',
    subtitulo: 'Compare Grupos A (Divertida), B (Premium — ativa provisoriamente), C (Energética) e Especiais (Editorial, Local e Flash).',
  },
  { perfil: 'cliente', titulo: 'Aplicativo do cliente (15 eventos)', subtitulo: 'Microinterações, Pix, cupom, busca por foto, confirmações, entrega, reservas e Rewards.' },
  { perfil: 'lojista', titulo: 'Painel do lojista (9 eventos)', subtitulo: 'Assinatura principal de novo pedido, lembretes de SLA, balcão, estoque e repasse.' },
  { perfil: 'entregador', titulo: 'iLook Entregador (9 eventos)', subtitulo: 'Toque exclusivo de corrida, modo online, PIN, coleta, entrega e ganhos.' },
  { perfil: 'admin', titulo: 'Central de Emergência / Admin (1 evento)', subtitulo: 'Alerta sóbrio para incidentes operacionais críticos.' },
];

type Filtro = 'todos' | PerfilSom;

/** Página interna de demonstração sonora — disponível em DEV e APKs preview; estritamente bloqueada em produção. */
export default function EstudioSonsDev() {
  const [tocando, setTocando] = useState<IdSom | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('proposta');

  if (!ESTUDIO_SONS_ATIVO) return <Redirect href="/" />;

  const todos = Object.values(CATALOGO_SONS);
  const secoesVisiveis = filtro === 'todos' ? SECOES : SECOES.filter((s) => s.perfil === filtro);

  async function ouvir(id: IdSom) {
    setTocando(id);
    await tocarSom(id, { forcar: true });
    setTimeout(() => setTocando((atual) => (atual === id ? null : atual)), CATALOGO_SONS[id].duracaoMs + 180);
  }

  const abas: { id: Filtro; rotulo: string }[] = [
    { id: 'proposta', rotulo: '12 Propostas' },
    { id: 'cliente', rotulo: 'Cliente (15)' },
    { id: 'lojista', rotulo: 'Lojista (9)' },
    { id: 'entregador', rotulo: 'Entregador (9)' },
    { id: 'admin', rotulo: 'Admin (1)' },
    { id: 'todos', rotulo: 'Todos (46)' },
  ];

  return (
    <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo}>
      <Stack.Screen options={{ title: 'Estúdio Sonoro (Homologação)' }} />
      <View style={estilos.avisoDev}>
        <Ionicons name="musical-notes" size={20} color={cores.branco} />
        <View style={{ flex: 1 }}>
          <Text style={estilos.avisoTitulo}>iLook Sound Studio · Homologação</Text>
          <Text style={estilos.avisoTexto}>
            46 faixas originais em Ré Maior (12 propostas + 34 eventos). Ativa provisoriamente: 04 · Versão B Premium. Oculto em produção.
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Parar som"
          onPress={() => {
            pararSomAtual();
            setTocando(null);
          }}
          style={estilos.botaoParar}
        >
          <Ionicons name="stop" size={16} color={cores.branco} />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.abas}>
        {abas.map((a) => {
          const ativa = filtro === a.id;
          return (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              onPress={() => setFiltro(a.id)}
              style={[estilos.aba, ativa && estilos.abaAtiva]}
            >
              <Text style={[estilos.abaTexto, ativa && estilos.abaTextoAtivo]}>{a.rotulo}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {secoesVisiveis.map((sec) => {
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
                    style={[estilos.card, item.adotada && estilos.cardAdotada, ativo && estilos.cardAtivo]}
                  >
                    <View style={[estilos.playBtn, ativo && estilos.playBtnAtivo]}>
                      <Ionicons name={ativo ? 'volume-high' : 'play'} size={18} color={ativo ? cores.branco : cores.azulEletrico} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      {(item.grupo || item.nota) && (
                        <View style={estilos.metaLinha}>
                          {!!item.grupo && <Text style={estilos.grupo}>{item.grupo}</Text>}
                          {!!item.nota && <Text style={estilos.nota}>{item.nota}</Text>}
                        </View>
                      )}
                      <Text style={estilos.itemTitulo}>{item.titulo}</Text>
                      <Text style={estilos.itemDesc}>{item.descricao}</Text>
                      {!!item.avaliacao && <Text style={estilos.avaliacao}>{item.avaliacao}</Text>}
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
  conteudo: { padding: 16, gap: 14, paddingBottom: 44 },
  avisoDev: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.azul, borderRadius: raio.lg, padding: 14 },
  avisoTitulo: { color: cores.branco, fontWeight: '800', fontSize: fonte.normal },
  avisoTexto: { color: cores.azulClaro, fontSize: fonte.pequena, marginTop: 2, lineHeight: 17 },
  botaoParar: { width: 36, height: 36, borderRadius: 18, backgroundColor: cores.azulMedio, alignItems: 'center', justifyContent: 'center' },
  abas: { gap: 8, paddingVertical: 2 },
  aba: { backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  abaAtiva: { backgroundColor: cores.azulEletrico, borderColor: cores.azulEletrico },
  abaTexto: { fontWeight: '700', fontSize: fonte.pequena + 1, color: cores.azul },
  abaTextoAtivo: { color: cores.branco },
  secao: { gap: 6 },
  secaoTitulo: { fontSize: fonte.media + 1, fontWeight: '900', color: cores.azul },
  secaoSub: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginBottom: 4 },
  lista: { gap: 8 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.branco, borderRadius: raio.md, padding: 12, borderWidth: 1, borderColor: cores.borda },
  cardAdotada: { borderColor: cores.azulEletrico, borderWidth: 2 },
  cardAtivo: { borderColor: cores.sucesso, backgroundColor: cores.sucessoClaro },
  playBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  playBtnAtivo: { backgroundColor: cores.sucesso },
  metaLinha: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  grupo: { fontSize: 10, fontWeight: '800', color: cores.azulEletrico, textTransform: 'uppercase' },
  nota: { fontSize: 10, fontWeight: '800', color: cores.azul, backgroundColor: cores.azulClaro, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  itemTitulo: { fontWeight: '800', color: cores.texto, fontSize: fonte.normal },
  itemDesc: { color: cores.textoSuave, fontSize: fonte.pequena, lineHeight: 17 },
  avaliacao: { color: cores.azulEscuro, fontSize: fonte.pequena, marginTop: 2, lineHeight: 16 },
  duracao: { fontWeight: '800', color: cores.azul, fontSize: fonte.pequena },
});
