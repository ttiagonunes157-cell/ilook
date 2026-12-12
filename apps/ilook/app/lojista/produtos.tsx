import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { atualizarProduto, mensagemDeErro, meusProdutos } from '../../src/api';
import type { Produto } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { Foto } from '../../src/componentes/Foto';

/** Cardápio/estoque da loja: ativar ou pausar itens, como no gestor do iFood. */
export default function ProdutosDaLoja() {
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [erro, setErro] = useState('');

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

  if (!produtos) return erro ? <ErroCarregar mensagem={erro} tentar={carregar} /> : <Carregando />;

  async function alternar(p: Produto, disponivel: boolean) {
    setProdutos((lista) => lista!.map((x) => (x.id === p.id ? { ...x, disponivel } : x)));
    try {
      await atualizarProduto(p.id, { disponivel });
    } catch (e) {
      setErro(mensagemDeErro(e));
      carregar();
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundo }} contentContainerStyle={{ padding: 16, gap: 10 }}>
      <Botao titulo="Adicionar produto" aoTocar={() => router.push('/lojista/produto')} />
      {produtos.some((p) => !p.fotoUrl) && (
        <View style={estilos.destaque}>
          <Text style={estilos.destaqueTitulo}>{produtos.filter((p) => !p.fotoUrl).length} produto(s) sem foto</Text>
          <Text style={estilos.suave}>Na Foto rápida o app mostra um produto por vez: você fotografa e ele já passa para o próximo.</Text>
          <Botao titulo="Foto rápida" aoTocar={() => router.push('/lojista/fotos-rapidas')} />
        </View>
      )}
      <Text style={estilos.nota}>
        Muitos produtos? No computador, entre no painel da loja e use “Importar produtos”: cole a planilha do seu sistema e mande as fotos
        em lote.
      </Text>
      <Text style={estilos.nota}>Produto pausado não aparece para o cliente. Deixe ativos os mais procurados.</Text>
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
      {produtos.length === 0 && <Text style={estilos.vazio}>Nenhum produto ainda.</Text>}
      {produtos.map((p) => (
        <View key={p.id} style={[estilos.cartao, !p.disponivel && { opacity: 0.7 }]}>
          <Foto caminho={p.fotoUrl} rotulo={p.nome} estilo={estilos.foto} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={estilos.nome}>{p.nome}</Text>
            {!!p.codigo && <Text style={estilos.suave}>Cód. {p.codigo}</Text>}
            <Text style={estilos.preco}>{formatarReais(p.precoCentavos)}</Text>
            {!!p.variacoes.length && <Text style={estilos.suave}>Opções: {p.variacoes.join(', ')}</Text>}
            <Botao titulo="Editar" variante="texto" aoTocar={() => router.push({ pathname: '/lojista/produto', params: { id: p.id } })} estilo={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
          </View>
          <View style={{ alignItems: 'center' }}>
            <Switch
              value={p.disponivel}
              onValueChange={(v) => alternar(p, v)}
              trackColor={{ false: cores.borda, true: cores.azulMedio }}
              thumbColor={cores.branco}
              accessibilityLabel={`${p.nome} ativo`}
            />
            <Text style={estilos.suave}>{p.disponivel ? 'Ativo' : 'Pausado'}</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  destaque: { backgroundColor: cores.azulClaro, borderRadius: raio.lg, padding: 14, gap: 8 },
  destaqueTitulo: { fontSize: fonte.media, fontWeight: '800', color: cores.azulEscuro },
  foto: { width: 64, height: 64, borderRadius: raio.sm },
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  erro: { color: cores.erro },
  vazio: { color: cores.textoSuave, textAlign: 'center', marginTop: 12 },
  cartao: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.branco, borderRadius: raio.md, padding: 14, borderWidth: 1, borderColor: cores.borda },
  nome: { fontSize: fonte.normal + 1, fontWeight: '700', color: cores.texto },
  preco: { fontWeight: '700', color: cores.azulEscuro },
  suave: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
});
