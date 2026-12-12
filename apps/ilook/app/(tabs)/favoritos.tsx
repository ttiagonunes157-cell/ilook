import { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, Stack, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { alternarFavorito, mensagemDeErro, meusFavoritos, obterProduto } from '../../src/api';
import { Botao } from '../../src/componentes/Botao';
import { Foto } from '../../src/componentes/Foto';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { Surgir, Tocavel } from '../../src/animacao';
import { useCarrinho } from '../../src/estado/carrinho';
import { useSessao } from '../../src/estado/sessao';
import type { ItemCarrinho } from '../../src/api/tipos';

type Favorito = { tipo: 'LOJA' | 'PRODUTO'; id: string; nome: string; disponivel: boolean; precoCentavos: number | null; fotoUrl: string | null; logoUrl: string | null };
type Filtro = 'TODOS' | 'PRODUTOS' | 'LOJAS';

export default function Favoritos() {
  const { usuario, carregando } = useSessao();
  const carrinho = useCarrinho();
  const [lista, setLista] = useState<Favorito[] | null>(null);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('TODOS');
  const [processando, setProcessando] = useState<string | null>(null);
  const [pendente, setPendente] = useState<{ item: ItemCarrinho; lojaNome: string } | null>(null);

  const recarregar = useCallback(() => meusFavoritos().then((d) => { setLista(d); setErro(''); }).catch((e) => setErro(mensagemDeErro(e))), []);
  useFocusEffect(useCallback(() => { if (usuario) recarregar(); }, [recarregar, usuario?.id]));
  const filtrados = useMemo(() => (lista ?? []).filter((f) => filtro === 'TODOS' || f.tipo === (filtro === 'LOJAS' ? 'LOJA' : 'PRODUTO')), [lista, filtro]);

  if (carregando) return <Carregando />;
  if (!usuario) return <Redirect href="/entrar" />;

  async function remover(f: Favorito) {
    setErro('');
    try { await alternarFavorito(f.tipo, f.id); await recarregar(); }
    catch (e) { setErro(mensagemDeErro(e)); }
  }

  async function adicionar(f: Favorito) {
    if (f.tipo !== 'PRODUTO') return;
    setProcessando(f.id);
    try {
      const { produto, loja } = await obterProduto(f.id);
      if (produto.variacoes?.length) { router.push(`/produto/${produto.id}`); return; }
      if (!produto.disponivel || !loja.aberta) { Alert.alert('Indisponível agora', 'Este produto ou loja não está aceitando pedidos no momento.'); return; }
      const item: ItemCarrinho = { produto, quantidade: 1 };
      if (carrinho.adicionar(item, loja.nome) === 'OUTRA_LOJA') setPendente({ item, lojaNome: loja.nome });
      else Alert.alert('Adicionado ao carrinho', produto.nome);
    } catch (e) { setErro(mensagemDeErro(e)); }
    finally { setProcessando(null); }
  }

  const filtros: [Filtro, string][] = [['TODOS', 'Todos'], ['PRODUTOS', 'Produtos'], ['LOJAS', 'Lojas']];
  return (
    <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo} showsVerticalScrollIndicator={false}>
      <Stack.Screen options={{ title: 'Favoritos' }} />
      <Text style={estilos.titulo}>Seus favoritos</Text>
      <Text style={estilos.subtitulo}>Lojas e produtos salvos para encontrar depois.</Text>
      <View style={estilos.filtros}>
        {filtros.map(([id, texto]) => <Tocavel key={id} accessibilityRole="button" accessibilityState={{ selected: filtro === id }} onPress={() => setFiltro(id)} estilo={[estilos.filtro, filtro === id && estilos.filtroAtivo]}><Text style={[estilos.filtroTexto, filtro === id && estilos.filtroTextoAtivo]}>{texto}</Text></Tocavel>)}
      </View>
      {!!erro && <View style={estilos.erroBox}><Ionicons name="alert-circle-outline" size={18} color={cores.erro} /><Text style={estilos.erro}>{erro}</Text></View>}
      {!lista ? <Carregando /> : !filtrados.length ? (
        <View style={estilos.vazio}>
          <View style={estilos.vazioIcone}><Ionicons name="heart-outline" size={30} color={cores.azulEletrico} /></View>
          <Text style={estilos.vazioTitulo}>{lista.length ? 'Nada salvo neste filtro' : 'Sua lista está vazia'}</Text>
          <Text style={estilos.vazioTexto}>{lista.length ? 'Escolha outro filtro para ver seus favoritos.' : 'Toque no coração de um produto ou loja para guardar aqui.'}</Text>
          {!lista.length && <Botao titulo="Explorar lojas" aoTocar={() => router.navigate('/')} estilo={{ alignSelf: 'stretch', marginTop: 8 }} />}
        </View>
      ) : filtrados.map((f, i) => <Surgir key={`${f.tipo}-${f.id}`} ordem={i} estilo={estilos.card}>
        <Tocavel accessibilityRole="button" onPress={() => router.push(f.tipo === 'LOJA' ? `/loja/${f.id}` : `/produto/${f.id}`)} estilo={estilos.item}>
          <Foto caminho={f.tipo === 'LOJA' ? f.logoUrl : f.fotoUrl} rotulo={f.nome} estilo={estilos.foto} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={estilos.nome}>{f.nome}</Text>
            <Text style={estilos.tipo}>{f.tipo === 'LOJA' ? 'Loja salva' : f.disponivel ? 'Produto disponível' : 'Indisponível'}</Text>
            {f.precoCentavos != null && <Text style={estilos.preco}>{formatarReais(f.precoCentavos)}</Text>}
          </View>
          <Ionicons name="chevron-forward" size={18} color={cores.textoSuave} />
        </Tocavel>
        <View style={estilos.acoes}>
          {f.tipo === 'PRODUTO' && <Botao titulo={processando === f.id ? 'Carregando…' : 'Adicionar ao carrinho'} variante="secundario" desativado={!f.disponivel || processando === f.id} aoTocar={() => adicionar(f)} estilo={{ flex: 1 }} />}
          <Tocavel accessibilityRole="button" accessibilityLabel={`Remover ${f.nome} dos favoritos`} onPress={() => remover(f)} estilo={estilos.remover}><Ionicons name="heart-dislike-outline" size={20} color={cores.erro} /></Tocavel>
        </View>
      </Surgir>)}
      <Confirmacao visivel={!!pendente} titulo="Seu carrinho tem itens de outra loja" mensagem={`Cada pedido é feito em uma loja por vez. Esvaziar o carrinho e adicionar de ${pendente?.lojaNome ?? 'esta loja'}?`} confirmar="Esvaziar e adicionar" perigo aoCancelar={() => setPendente(null)} aoConfirmar={() => { if (pendente) carrinho.recomecarCom(pendente.item, pendente.lojaNome); setPendente(null); }} />
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, paddingBottom: 30 },
  titulo: { fontSize: fonte.titulo + 2, fontWeight: '900', color: cores.texto },
  subtitulo: { fontSize: fonte.normal, color: cores.textoSuave, marginTop: 4 },
  filtros: { flexDirection: 'row', gap: 8, marginTop: 18, marginBottom: 14 },
  filtro: { borderRadius: raio.pilula, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 15, paddingVertical: 9, backgroundColor: cores.branco },
  filtroAtivo: { backgroundColor: cores.azul, borderColor: cores.azul },
  filtroTexto: { color: cores.texto, fontWeight: '700' },
  filtroTextoAtivo: { color: cores.branco },
  card: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 12, borderWidth: 1, borderColor: cores.borda, marginBottom: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  foto: { width: 70, height: 76, borderRadius: raio.md },
  nome: { fontSize: fonte.normal + 1, fontWeight: '800', color: cores.texto },
  tipo: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 3 },
  preco: { color: cores.azul, fontSize: fonte.normal, fontWeight: '900', marginTop: 5 },
  acoes: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  remover: { width: 48, minHeight: 48, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center' },
  erroBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: raio.md, backgroundColor: cores.erroClaro, marginBottom: 10 },
  erro: { flex: 1, color: cores.erro },
  vazio: { alignItems: 'center', backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: 24, marginTop: 2 },
  vazioIcone: { width: 62, height: 62, borderRadius: 31, backgroundColor: cores.azulClaro, justifyContent: 'center', alignItems: 'center' },
  vazioTitulo: { color: cores.texto, fontSize: fonte.media, fontWeight: '800', marginTop: 12 },
  vazioTexto: { color: cores.textoSuave, textAlign: 'center', lineHeight: 21, marginTop: 4 },
});
