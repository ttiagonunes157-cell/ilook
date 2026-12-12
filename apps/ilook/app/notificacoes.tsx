import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { INFO_STATUS, statusFinal } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { listarPedidos } from '../src/api';
import { Botao } from '../src/componentes/Botao';
import { Carregando, ErroCarregar } from '../src/componentes/Carregando';
import { ListaEsqueleto, Surgir, Tocavel } from '../src/animacao';
import { usarDados } from '../src/usarDados';
import { diaMes, horaCurta } from '../src/util';
import { useSessao } from '../src/estado/sessao';

export default function Notificacoes() {
  const { usuario, carregando: carregandoSessao } = useSessao();
  if (carregandoSessao) return <Carregando />;
  if (!usuario) return <View style={estilos.vazio}><View style={estilos.iconeVazio}><Ionicons name="person-outline" size={29} color={cores.azulEletrico} /></View><Text style={estilos.vazioTitulo}>Entre para ver atualizações</Text><Text style={estilos.vazioTexto}>As notificações são baseadas nos seus pedidos.</Text><Botao titulo="Entrar" aoTocar={() => router.push({ pathname: '/entrar', params: { voltar: '/notificacoes' } })} estilo={{ alignSelf: 'stretch', marginTop: 12 }} /></View>;
  return <ListaNotificacoes />;
}

function ListaNotificacoes() {
  const { dados: pedidos, erro, carregando, recarregar } = usarDados(listarPedidos, [], 15000);
  if (carregando && !pedidos) return <ListaEsqueleto comFoto={false} />;
  if (erro && !pedidos) return <ErroCarregar mensagem={erro} tentar={recarregar} />;
  const ordenados = [...(pedidos ?? [])].sort((a, b) => new Date(b.historico.at(-1)?.em ?? b.criadoEm).getTime() - new Date(a.historico.at(-1)?.em ?? a.criadoEm).getTime());

  return <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo} showsVerticalScrollIndicator={false}>
    <Text style={estilos.titulo}>Notificações</Text>
    <Text style={estilos.subtitulo}>Atualizações registradas dos seus pedidos.</Text>
    {!ordenados.length ? <View style={estilos.vazio}>
      <View style={estilos.iconeVazio}><Ionicons name="notifications-outline" size={30} color={cores.azulEletrico} /></View>
      <Text style={estilos.vazioTitulo}>Tudo tranquilo por aqui</Text>
      <Text style={estilos.vazioTexto}>Quando você fizer um pedido, as atualizações de status aparecerão nesta tela.</Text>
      <Tocavel accessibilityRole="button" onPress={() => router.navigate('/')} estilo={estilos.acao}><Text style={estilos.acaoTexto}>Explorar lojas</Text></Tocavel>
    </View> : ordenados.map((p, i) => {
      const ultimo = p.historico.at(-1);
      const status = ultimo?.status ?? p.status;
      return <Surgir key={p.id} ordem={i}><Tocavel accessibilityRole="button" onPress={() => router.push(`/pedido/${p.id}`)} estilo={estilos.card}>
        <View style={[estilos.icone, statusFinal(status) && estilos.iconeFinal]}><Ionicons name={statusFinal(status) ? 'checkmark-circle-outline' : 'bicycle-outline'} size={22} color={statusFinal(status) ? cores.sucesso : cores.azulEletrico} /></View>
        <View style={{ flex: 1 }}>
          <View style={estilos.linha}><Text style={estilos.pedido}>Pedido #{p.numero}</Text><Text style={estilos.tempo}>{ultimo ? `${diaMes(ultimo.em)} · ${horaCurta(ultimo.em)}` : diaMes(p.criadoEm)}</Text></View>
          <Text style={estilos.loja}>{p.lojaNome}</Text>
          <Text style={estilos.status}>{INFO_STATUS[status].paraCliente}</Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={cores.textoSuave} />
      </Tocavel></Surgir>;
    })}
  </ScrollView>;
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, paddingBottom: 30 },
  titulo: { color: cores.texto, fontSize: fonte.titulo + 2, fontWeight: '900' },
  subtitulo: { color: cores.textoSuave, fontSize: fonte.normal, marginTop: 4, marginBottom: 16 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: cores.branco, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, padding: 13, marginBottom: 9 },
  icone: { width: 44, height: 44, borderRadius: 22, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  iconeFinal: { backgroundColor: cores.sucessoClaro },
  linha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pedido: { color: cores.texto, fontWeight: '800', fontSize: fonte.normal },
  tempo: { color: cores.textoSuave, fontSize: 10 },
  loja: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 3 },
  status: { color: cores.azulEletrico, fontSize: fonte.pequena + 1, fontWeight: '700', marginTop: 4 },
  vazio: { alignItems: 'center', backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: 23, marginTop: 12 },
  iconeVazio: { width: 62, height: 62, borderRadius: 31, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  vazioTitulo: { color: cores.texto, fontSize: fonte.media, fontWeight: '800', marginTop: 12 },
  vazioTexto: { color: cores.textoSuave, textAlign: 'center', lineHeight: 21, marginTop: 4 },
  acao: { marginTop: 14, paddingHorizontal: 16, paddingVertical: 10, borderRadius: raio.pilula, backgroundColor: cores.azulClaro },
  acaoTexto: { color: cores.azulEletrico, fontWeight: '800' },
});
