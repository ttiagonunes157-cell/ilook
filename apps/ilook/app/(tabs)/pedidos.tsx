import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatarReais, INFO_STATUS, statusFinal } from '@ilook/shared';
import type { StatusPedido } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { listarPedidos } from '../../src/api';
import type { Pedido } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { Foto } from '../../src/componentes/Foto';
import { ListaEsqueleto, Surgir, Tocavel } from '../../src/animacao';
import { useSessao } from '../../src/estado/sessao';
import { usarDados } from '../../src/usarDados';
import { diaMes, horaCurta } from '../../src/util';

type Filtro = 'TODOS' | 'ANDAMENTO' | 'CONCLUIDOS';

export default function Pedidos() {
  const { usuario, carregando } = useSessao();
  if (carregando) return <Carregando />;
  if (!usuario) return <View style={estilos.vazio}><View style={estilos.vazioIcone}><Ionicons name="person-outline" size={30} color={cores.azulEletrico} /></View><Text style={estilos.tituloVazio}>Entre para ver suas compras</Text><Botao titulo="Entrar" aoTocar={() => router.push({ pathname: '/entrar', params: { voltar: '/pedidos' } })} estilo={{ alignSelf: 'stretch' }} /></View>;
  return <ListaDePedidos />;
}

function ListaDePedidos() {
  const [filtro, setFiltro] = useState<Filtro>('TODOS');
  const { dados: pedidos, erro, carregando, recarregar } = usarDados(listarPedidos, [], 8000);
  if (carregando && !pedidos) return <ListaEsqueleto comFoto />;
  if (erro && !pedidos) return <ErroCarregar mensagem={erro} tentar={recarregar} />;
  const todos = pedidos ?? [];
  const filtrados = todos.filter((p) => filtro === 'TODOS' || (filtro === 'CONCLUIDOS' ? statusFinal(p.status) : !statusFinal(p.status)));
  const filtros: [Filtro, string, number][] = [
    ['TODOS', 'Todos', todos.length],
    ['ANDAMENTO', 'Em andamento', todos.filter((p) => !statusFinal(p.status)).length],
    ['CONCLUIDOS', 'Concluídos', todos.filter((p) => statusFinal(p.status)).length],
  ];

  return <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo} showsVerticalScrollIndicator={false}>
    <Stack.Screen options={{ title: 'Minhas compras' }} />
    <Text style={estilos.titulo}>Minhas compras</Text>
    <Text style={estilos.subtitulo}>Acompanhe o status e o histórico dos seus pedidos.</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.filtros}>
      {filtros.map(([id, texto, quantidade]) => <Tocavel key={id} accessibilityRole="button" accessibilityState={{ selected: filtro === id }} onPress={() => setFiltro(id)} estilo={[estilos.filtro, filtro === id && estilos.filtroAtivo]}><Text style={[estilos.filtroTexto, filtro === id && estilos.filtroTextoAtivo]}>{texto}</Text><Text style={[estilos.contagem, filtro === id && estilos.contagemAtiva]}>{quantidade}</Text></Tocavel>)}
    </ScrollView>
    {!!erro && <Text style={estilos.erroAtualizacao}>Não foi possível atualizar agora. Os dados exibidos podem estar desatualizados.</Text>}
    {!filtrados.length ? <View style={estilos.vazioLista}><View style={estilos.vazioIcone}><Ionicons name={filtro === 'ANDAMENTO' ? 'time-outline' : 'bag-outline'} size={29} color={cores.azulEletrico} /></View><Text style={estilos.tituloVazio}>{todos.length ? 'Nenhum pedido neste filtro' : 'Você ainda não fez pedidos'}</Text><Text style={estilos.textoVazio}>{todos.length ? 'Escolha outro filtro para consultar seu histórico.' : 'Seus pedidos aparecerão aqui depois que você comprar em uma loja.'}</Text>{!todos.length && <Botao titulo="Explorar lojas" aoTocar={() => router.navigate('/')} estilo={{ alignSelf: 'stretch', marginTop: 8 }} />}</View> : filtrados.map((pedido, i) => <Surgir key={pedido.id} ordem={i}><CartaoPedido pedido={pedido} /></Surgir>)}
  </ScrollView>;
}

function CartaoPedido({ pedido }: { pedido: Pedido }) {
  const status = pedido.status as StatusPedido;
  const ultimo = pedido.historico.at(-1);
  const primeiro = pedido.itens[0];
  return <Tocavel accessibilityRole="button" accessibilityLabel={`Pedido ${pedido.numero}: ${INFO_STATUS[status].paraCliente}`} onPress={() => router.push(`/pedido/${pedido.id}`)} estilo={estilos.card}>
    <View style={estilos.cabecalhoCard}>
      <View style={estilos.lojaIcone}><Ionicons name="storefront-outline" size={19} color={cores.azulEletrico} /></View>
      <View style={{ flex: 1 }}><Text numberOfLines={1} style={estilos.loja}>{pedido.lojaNome}</Text><Text style={estilos.data}>Pedido #{pedido.numero} · {diaMes(pedido.criadoEm)} às {horaCurta(pedido.criadoEm)}</Text></View>
      <Ionicons name="chevron-forward" size={18} color={cores.textoSuave} />
    </View>
    <View style={estilos.divisor} />
    <View style={estilos.produto}>
      <Foto caminho={primeiro?.fotoUrl} rotulo={primeiro?.nome ?? 'Pedido'} estilo={estilos.foto} />
      <View style={{ flex: 1 }}><Text numberOfLines={1} style={estilos.nomeProduto}>{primeiro?.nome ?? 'Pedido'}</Text><Text style={estilos.detalhe}>{pedido.itens.length > 1 ? `+ ${pedido.itens.length - 1} ${pedido.itens.length === 2 ? 'item' : 'itens'}` : `${primeiro?.quantidade ?? 1} ${primeiro?.quantidade === 1 ? 'unidade' : 'unidades'}`}</Text>{primeiro?.variacao && <Text style={estilos.detalhe}>Opção: {primeiro.variacao}</Text>}</View>
      <Text style={estilos.total}>{formatarReais(pedido.totalCentavos)}</Text>
    </View>
    <View style={estilos.rodapeCard}><View style={[estilos.ponto, statusFinal(status) ? estilos.pontoFinal : null]} /><View style={{ flex: 1 }}><Text style={[estilos.status, statusFinal(status) ? estilos.statusFinal : null]}>{INFO_STATUS[status].paraCliente}</Text>{ultimo && <Text style={estilos.atualizacao}>Atualizado {diaMes(ultimo.em)} às {horaCurta(ultimo.em)}</Text>}</View><Text style={estilos.acompanhar}>Acompanhar</Text></View>
  </Tocavel>;
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, paddingBottom: 30 },
  titulo: { color: cores.texto, fontSize: fonte.titulo + 2, fontWeight: '900' },
  subtitulo: { color: cores.textoSuave, marginTop: 4, marginBottom: 14 },
  filtros: { gap: 8, paddingBottom: 14 },
  filtro: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 38, borderRadius: raio.pilula, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 13 },
  filtroAtivo: { backgroundColor: cores.azul, borderColor: cores.azul },
  filtroTexto: { color: cores.texto, fontSize: fonte.pequena + 1, fontWeight: '700' },
  filtroTextoAtivo: { color: cores.branco },
  contagem: { fontSize: fonte.pequena, color: cores.textoSuave, fontWeight: '700' },
  contagemAtiva: { color: '#D5E3FF' },
  card: { backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: 13, marginBottom: 10 },
  cabecalhoCard: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lojaIcone: { width: 39, height: 39, borderRadius: raio.sm, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  loja: { color: cores.texto, fontSize: fonte.normal, fontWeight: '800' },
  data: { color: cores.textoSuave, fontSize: fonte.pequena, marginTop: 3 },
  divisor: { height: 1, backgroundColor: cores.borda, marginVertical: 11 },
  produto: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  foto: { width: 58, height: 64, borderRadius: raio.sm },
  nomeProduto: { color: cores.texto, fontWeight: '700', fontSize: fonte.normal },
  detalhe: { color: cores.textoSuave, fontSize: fonte.pequena, marginTop: 2 },
  total: { color: cores.azul, fontWeight: '900', fontSize: fonte.normal },
  rodapeCard: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 12, paddingTop: 11, borderTopWidth: 1, borderTopColor: cores.borda },
  ponto: { width: 8, height: 8, borderRadius: 4, backgroundColor: cores.azulEletrico },
  pontoFinal: { backgroundColor: cores.sucesso },
  status: { color: cores.azulEletrico, fontWeight: '800', fontSize: fonte.pequena + 1 },
  statusFinal: { color: cores.sucesso },
  atualizacao: { color: cores.textoSuave, fontSize: 10, marginTop: 2 },
  acompanhar: { color: cores.azulEletrico, fontWeight: '700', fontSize: fonte.pequena },
  erroAtualizacao: { color: cores.alerta, fontSize: fonte.pequena + 1, marginBottom: 10, lineHeight: 18 },
  vazio: { flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: cores.fundo, gap: 12 },
  vazioLista: { padding: 23, justifyContent: 'center', alignItems: 'center', backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, gap: 8 },
  vazioIcone: { width: 62, height: 62, borderRadius: 31, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  tituloVazio: { fontSize: fonte.media, fontWeight: '800', color: cores.texto, textAlign: 'center' },
  textoVazio: { color: cores.textoSuave, textAlign: 'center', lineHeight: 21 },
});
