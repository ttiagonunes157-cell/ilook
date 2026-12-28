import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { atualizarProduto, mensagemDeErro, meusProdutos, registrarVendaBalcao } from '../../src/api';
import { tocarSom } from '../../src/sons';
import type { Produto } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { Foto } from '../../src/componentes/Foto';
import { vidro } from '../../src/componentes/Vidro';

type FiltroEstoque = 'TODOS' | 'POUCO' | 'PAUSADOS';

const ORDEM_TAMANHOS: Record<string, number> = {
  RN: 1, PP: 2, P: 3, M: 4, G: 5, GG: 6, XG: 7, XGG: 8, EG: 9, EGG: 10, G1: 11, G2: 12, G3: 13, U: 14, UNICO: 14,
};

function ordenarVariacoes(entradas: [string, number][]): [string, number][] {
  return [...entradas].sort(([a], [b]) => {
    const ka = a.trim().toUpperCase();
    const kb = b.trim().toUpperCase();
    const oa = ORDEM_TAMANHOS[ka];
    const ob = ORDEM_TAMANHOS[kb];
    if (oa !== undefined && ob !== undefined) return oa - ob;
    if (oa !== undefined) return -1;
    if (ob !== undefined) return 1;
    const na = Number(ka);
    const nb = Number(kb);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
    return ka.localeCompare(kb, 'pt-BR');
  });
}

function totalEstoqueProduto(p: Produto): number | null {
  if (!p.estoqueControlado) return null;
  if (p.estoqueVariacoes && Object.keys(p.estoqueVariacoes).length > 0) {
    return Object.values(p.estoqueVariacoes).reduce((s, n) => s + Math.max(0, Number(n) || 0), 0);
  }
  return p.estoque == null ? 0 : Math.max(0, Number(p.estoque));
}

/** Catálogo e estoque inteligente da loja (balcão × app), alinhado à tela 12 do kit visual. */
export default function ProdutosDaLoja() {
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [erro, setErro] = useState('');
  const [avisoInline, setAvisoInline] = useState<{ produtoId: string; texto: string } | null>(null);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroEstoque>('TODOS');
  const [expandidoId, setExpandidoId] = useState<string | null>(null);
  const [variacaoSelecionada, setVariacaoSelecionada] = useState<Record<string, string>>({});
  const [ocupadoId, setOcupadoId] = useState<string | null>(null);

  const carregar = useCallback(() => {
    meusProdutos().then(
      (p) => {
        setProdutos(p);
        setErro('');
      },
      (e) => setErro(mensagemDeErro(e)),
    );
  }, []);
  useFocusEffect(carregar);

  const filtrados = useMemo(() => {
    if (!produtos) return [];
    const termo = busca.trim().toLowerCase();
    return produtos.filter((p) => {
      if (termo && !p.nome.toLowerCase().includes(termo) && !(p.codigo ?? '').toLowerCase().includes(termo)) return false;
      if (filtro === 'PAUSADOS') return !p.disponivel;
      if (filtro === 'POUCO') {
        const total = totalEstoqueProduto(p);
        return total !== null && total <= 5;
      }
      return true;
    });
  }, [produtos, busca, filtro]);

  if (!produtos) return erro ? <ErroCarregar mensagem={erro} tentar={carregar} /> : <Carregando />;

  async function alternar(p: Produto, disponivel: boolean) {
    setAvisoInline(null);
    setProdutos((lista) => lista!.map((x) => (x.id === p.id ? { ...x, disponivel } : x)));
    try {
      await atualizarProduto(p.id, { disponivel });
    } catch (e) {
      setErro(mensagemDeErro(e));
      carregar();
    }
  }

  async function baixarBalcao(p: Produto) {
    setErro('');
    setAvisoInline(null);
    const entradas = p.estoqueVariacoes ? ordenarVariacoes(Object.entries(p.estoqueVariacoes)) : [];
    const variacao = entradas.length > 0 ? (variacaoSelecionada[p.id] ?? entradas.find(([, q]) => Number(q) > 0)?.[0] ?? entradas[0][0]) : null;
    setOcupadoId(p.id);
    try {
      const res = await registrarVendaBalcao(p.id, { variacao, quantidade: 1 });
      void tocarSom(res.saldoRestante <= 2 ? 'loja_estoque_baixo' : 'loja_venda_concluida');
      const resto = res.saldoRestante === 1 ? 'resta 1 un.' : `restam ${res.saldoRestante} un.`;
      setAvisoInline({
        produtoId: p.id,
        texto: variacao
          ? `Baixa no balcão registrada (${variacao}) — ${resto}`
          : `Baixa no balcão registrada — ${resto}`,
      });
      carregar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupadoId(null);
    }
  }

  const semFotoQtd = produtos.filter((p) => !p.fotoUrl).length;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundoSecundario }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 100 }}>
      <View style={estilos.topo}>
        <View style={{ flex: 1 }}>
          <Text style={estilos.selo}>CATÁLOGO E ESTOQUE</Text>
          <Text style={estilos.tituloPagina}>Produtos</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Adicionar produto" onPress={() => router.push('/lojista/produto')} style={estilos.botaoMais}>
          <Ionicons name="add" size={24} color={cores.azul} />
        </Pressable>
      </View>

      <View style={estilos.buscaBox}>
        <Ionicons name="search-outline" size={19} color={cores.textoSuave} />
        <TextInput
          value={busca}
          onChangeText={setBusca}
          placeholder="Buscar no catálogo"
          placeholderTextColor={cores.textoSuave}
          style={estilos.buscaInput}
        />
        {!!busca && (
          <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setBusca('')}>
            <Ionicons name="close-circle" size={18} color={cores.textoSuave} />
          </Pressable>
        )}
      </View>

      <View style={estilos.filtros}>
        {(
          [
            ['TODOS', 'Todos'],
            ['POUCO', 'Pouco estoque'],
            ['PAUSADOS', 'Pausados'],
          ] as const
        ).map(([id, rotulo]) => {
          const ativo = filtro === id;
          return (
            <Pressable key={id} accessibilityRole="button" onPress={() => setFiltro(id)} style={[estilos.pilula, ativo && estilos.pilulaAtiva]}>
              <Text style={[estilos.pilulaTexto, ativo && estilos.pilulaTextoAtivo]}>{rotulo}</Text>
            </Pressable>
          );
        })}
      </View>

      {semFotoQtd > 0 && (
        <View style={estilos.destaque}>
          <Text style={estilos.destaqueTitulo}>{semFotoQtd === 1 ? '1 produto sem foto' : `${semFotoQtd} produtos sem foto`}</Text>
          <Text style={estilos.suave}>Na Foto rápida o app mostra um produto por vez: você fotografa e ele já passa para o próximo.</Text>
          <Botao titulo="Foto rápida" aoTocar={() => router.push('/lojista/fotos-rapidas')} />
        </View>
      )}

      {!!erro && <Text style={estilos.erro}>{erro}</Text>}

      {filtrados.length === 0 && <Text style={estilos.vazio}>Nenhum produto encontrado neste filtro.</Text>}

      {filtrados.map((p) => {
        const total = totalEstoqueProduto(p);
        const entradasVar = p.estoqueVariacoes ? ordenarVariacoes(Object.entries(p.estoqueVariacoes)) : [];
        const selecionado = variacaoSelecionada[p.id] ?? entradasVar.find(([, q]) => Number(q) > 0)?.[0] ?? entradasVar[0]?.[0];
        const aberto = expandidoId === p.id || (p.estoqueControlado && filtrados.length <= 3);

        return (
          <View key={p.id} style={[estilos.cartao, !p.disponivel && { opacity: 0.72 }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setExpandidoId(expandidoId === p.id ? null : p.id)}
              style={estilos.cabecalhoItem}
            >
              <Foto caminho={p.fotoUrl} rotulo={p.nome} estilo={estilos.foto} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={estilos.nome}>{p.nome}</Text>
                <Text style={estilos.preco}>{formatarReais(p.precoCentavos)}</Text>
                {total !== null ? (
                  <Text style={[estilos.estoqueResumo, total <= 3 && { color: cores.alerta }]}>
                    {total === 0 ? 'Sem peças disponíveis' : `${total} ${total === 1 ? 'peça disponível' : 'peças disponíveis'}`}
                  </Text>
                ) : (
                  <Text style={estilos.suave}>{p.variacoes.length ? `Opções: ${p.variacoes.join(', ')}` : 'Estoque livre'}</Text>
                )}
              </View>
              <View style={{ alignItems: 'center', gap: 4 }}>
                <Switch
                  value={p.disponivel}
                  onValueChange={(v) => alternar(p, v)}
                  trackColor={{ false: cores.borda, true: cores.azulEletrico }}
                  thumbColor={cores.branco}
                  accessibilityLabel={`${p.nome} ativo`}
                />
                <Text style={estilos.suave}>{p.disponivel ? 'Ativo' : 'Pausado'}</Text>
              </View>
            </Pressable>

            {p.estoqueControlado && aberto && (
              <View style={estilos.blocoBalcao}>
                {entradasVar.length > 0 && (
                  <>
                    <View style={estilos.linhaEntre}>
                      <Text style={estilos.rotuloGrade}>Grade de estoque</Text>
                      <Text style={estilos.suave}>Toque para escolher</Text>
                    </View>
                    <View style={estilos.gradeChips}>
                      {entradasVar.map(([tam, qtd]) => {
                        const ativoChip = selecionado === tam;
                        const zerado = Number(qtd) <= 0;
                        return (
                          <Pressable
                            key={tam}
                            accessibilityRole="button"
                            onPress={() => setVariacaoSelecionada((prev) => ({ ...prev, [p.id]: tam }))}
                            style={[estilos.chipTam, ativoChip && estilos.chipTamAtivo, zerado && estilos.chipTamZerado]}
                          >
                            <Text style={[estilos.chipTamTitulo, ativoChip && { color: cores.azulEletrico }]}>{tam}</Text>
                            <Text style={estilos.chipTamQtd}>{Number(qtd)} un.</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </>
                )}

                <Pressable
                  accessibilityRole="button"
                  disabled={ocupadoId === p.id || total === 0}
                  onPress={() => void baixarBalcao(p)}
                  style={[estilos.botaoBalcao, (ocupadoId === p.id || total === 0) && { opacity: 0.5 }]}
                >
                  <Ionicons name="storefront-outline" size={18} color={cores.branco} />
                  <Text style={estilos.botaoBalcaoTexto}>
                    {ocupadoId === p.id
                      ? 'Registrando baixa…'
                      : selecionado
                        ? `Registrar venda no balcão (${selecionado})`
                        : 'Registrar venda no balcão'}
                  </Text>
                </Pressable>
                {avisoInline?.produtoId === p.id && (
                  <View style={estilos.avisoOk}>
                    <Ionicons name="checkmark-circle" size={18} color={cores.sucesso} />
                    <Text style={estilos.avisoOkTexto}>{avisoInline.texto}</Text>
                  </View>
                )}
              </View>
            )}

            <View style={estilos.rodapeItem}>
              {!!p.codigo && <Text style={estilos.suave}>Cód. {p.codigo}</Text>}
              <View style={{ flex: 1 }} />
              {p.estoqueControlado && !aberto && (
                <Pressable accessibilityRole="button" onPress={() => setExpandidoId(p.id)} style={estilos.linkAcao}>
                  <Ionicons name="storefront-outline" size={15} color={cores.azul} />
                  <Text style={estilos.linkAcaoTexto}>Baixa no balcão</Text>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/lojista/produto', params: { id: p.id } })} style={estilos.linkAcao}>
                <Ionicons name="create-outline" size={15} color={cores.azulEletrico} />
                <Text style={[estilos.linkAcaoTexto, { color: cores.azulEletrico }]}>Editar</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  topo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  selo: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: cores.azulEletrico },
  tituloPagina: { fontSize: fonte.grande, fontWeight: '900', color: cores.azul, marginTop: 2 },
  botaoMais: { ...vidro.claro, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  buscaBox: { ...vidro.busca, flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14 },
  buscaInput: { flex: 1, fontSize: fonte.normal, color: cores.texto },
  filtros: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  pilula: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: raio.pilula, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda },
  pilulaAtiva: { backgroundColor: cores.azulEletrico, borderColor: cores.azulEletrico },
  pilulaTexto: { fontWeight: '700', fontSize: fonte.pequena + 1, color: cores.texto },
  pilulaTextoAtivo: { color: cores.branco },
  destaque: { backgroundColor: cores.azulClaro, borderRadius: raio.lg, padding: 14, gap: 8 },
  destaqueTitulo: { fontSize: fonte.media, fontWeight: '800', color: cores.azulEscuro },
  avisoOk: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: cores.sucessoClaro, padding: 12, borderRadius: raio.md },
  avisoOkTexto: { flex: 1, color: cores.sucesso, fontWeight: '700', fontSize: fonte.pequena + 1 },
  erro: { color: cores.erro, fontWeight: '600' },
  vazio: { color: cores.textoSuave, textAlign: 'center', marginTop: 18 },
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, gap: 12, borderWidth: 1, borderColor: cores.borda },
  cabecalhoItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  foto: { width: 68, height: 68, borderRadius: raio.md },
  nome: { fontSize: fonte.normal + 1, fontWeight: '800', color: cores.texto },
  preco: { fontSize: fonte.normal, fontWeight: '700', color: cores.textoSuave },
  estoqueResumo: { fontSize: fonte.pequena + 1, fontWeight: '800', color: cores.azul },
  suave: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  blocoBalcao: { backgroundColor: cores.fundoSecundario, borderRadius: raio.md, padding: 12, gap: 10 },
  linhaEntre: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rotuloGrade: { fontWeight: '800', color: cores.azul, fontSize: fonte.normal },
  gradeChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipTam: { minWidth: 68, paddingVertical: 8, paddingHorizontal: 10, borderRadius: raio.md, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, alignItems: 'center' },
  chipTamAtivo: { borderColor: cores.azulEletrico, borderWidth: 2, backgroundColor: cores.azulClaro },
  chipTamZerado: { opacity: 0.45 },
  chipTamTitulo: { fontWeight: '900', color: cores.azul, fontSize: fonte.normal },
  chipTamQtd: { color: cores.textoSuave, fontSize: fonte.pequena, marginTop: 2 },
  botaoBalcao: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: cores.azul, borderRadius: raio.pilula, paddingVertical: 12, paddingHorizontal: 16 },
  botaoBalcaoTexto: { color: cores.branco, fontWeight: '800', fontSize: fonte.normal },
  rodapeItem: { flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderTopColor: cores.borda, paddingTop: 10 },
  linkAcao: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  linkAcaoTexto: { fontWeight: '700', fontSize: fonte.pequena + 1, color: cores.azul },
});
