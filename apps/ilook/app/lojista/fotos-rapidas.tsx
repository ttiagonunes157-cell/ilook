import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { enviarFotoProduto, mensagemDeErro, meusProdutos } from '../../src/api';
import type { Produto } from '../../src/api/tipos';
import { BarraProgresso, Confirmado, ListaEsqueleto, Surgir } from '../../src/animacao';
import { Botao } from '../../src/componentes/Botao';
import { escolherFoto, FORMATOS, SemPermissao, temCamera } from '../../src/fotos';

/**
 * FOTO RÁPIDA, para lojas com muitas peças: mostra um produto sem foto por vez, com o nome e o código
 * bem grandes. A pessoa fotografa, a foto é enviada e o app já passa para o próximo, sem trocar de tela.
 */
export default function FotosRapidas() {
  const [fila, setFila] = useState<Produto[] | null>(null);
  const [posicao, setPosicao] = useState(0);
  const [feitas, setFeitas] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [ultima, setUltima] = useState<string | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    meusProdutos().then(
      (lista) => setFila(lista.filter((p) => !p.fotoUrl)),
      (e) => setErro(mensagemDeErro(e)),
    );
  }, []);

  // A miniatura de confirmação some sozinha.
  useEffect(() => {
    if (!ultima) return;
    const t = setTimeout(() => setUltima(null), 1400);
    return () => clearTimeout(t);
  }, [ultima]);

  if (!fila) return erro ? <Text style={[estilos.erro, { padding: 20 }]}>{erro}</Text> : <ListaEsqueleto quantidade={1} />;

  const total = fila.length;
  const atual = fila[posicao];

  if (!atual) {
    return (
      <View style={estilos.centro}>
        <Confirmado tamanho={80}>
          <Ionicons name="checkmark" size={46} color={cores.branco} />
        </Confirmado>
        <Text style={estilos.titulo}>{total === 0 ? 'Todos os produtos já têm foto!' : 'Pronto!'}</Text>
        {total > 0 && <Text style={estilos.texto}>{feitas} foto(s) enviada(s) nesta rodada.</Text>}
        <Botao titulo="Voltar aos produtos" aoTocar={() => router.back()} estilo={{ alignSelf: 'stretch' }} />
      </View>
    );
  }

  async function fotografar(origem: 'camera' | 'galeria') {
    setErro('');
    try {
      const foto = await escolherFoto(origem, FORMATOS.produto);
      if (!foto) return;
      setEnviando(true);
      await enviarFotoProduto(atual.id, foto.base64);
      setUltima(foto.uri);
      setFeitas((n) => n + 1);
      setPosicao((p) => p + 1);
    } catch (e) {
      setErro(e instanceof SemPermissao ? e.message : mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
      <View style={estilos.topo}>
        <Text style={estilos.contagem}>
          {posicao + 1} de {total} sem foto
        </Text>
        <BarraProgresso valor={posicao / total} />
      </View>

      <Surgir key={atual.id} deslocamento={24} estilo={estilos.cartao}>
        {!!atual.codigo && <Text style={estilos.codigo}>{atual.codigo}</Text>}
        <Text style={estilos.nome}>{atual.nome}</Text>
        <Text style={estilos.texto}>
          {formatarReais(atual.precoCentavos)}
          {atual.variacoes.length ? ` · ${atual.variacoes.join(', ')}` : ''}
        </Text>
        {atual.variacoes.length > 1 && <Text style={estilos.dica}>Uma foto vale para todos os tamanhos e cores desta peça.</Text>}
        <Text style={estilos.dica}>Dica: fundo liso, boa luz e a peça inteira no quadrado.</Text>
      </Surgir>

      {!!erro && <Text style={estilos.erro}>{erro}</Text>}

      <View style={estilos.botoes}>
        {temCamera && <Botao titulo="Tirar foto" aoTocar={() => fotografar('camera')} carregando={enviando} />}
        <Botao titulo="Escolher da galeria" variante={temCamera ? 'secundario' : 'primario'} aoTocar={() => fotografar('galeria')} carregando={enviando && !temCamera} />
        <Botao titulo="Pular este" variante="texto" aoTocar={() => setPosicao((p) => p + 1)} desativado={enviando} />
      </View>

      {!!ultima && (
        <Surgir estilo={estilos.miniatura}>
          <Image source={{ uri: ultima }} style={{ width: 56, height: 56, borderRadius: raio.sm }} accessibilityLabel="Foto enviada" />
          <Text style={estilos.miniaturaTexto}>Foto enviada ✓</Text>
        </Surgir>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  centro: { flex: 1, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: cores.branco },
  topo: { padding: 16, gap: 8, backgroundColor: cores.branco, borderBottomWidth: 1, borderBottomColor: cores.borda },
  contagem: { fontWeight: '700', color: cores.azulEscuro },
  cartao: { margin: 16, padding: 24, borderRadius: raio.lg, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, gap: 8, alignItems: 'center' },
  codigo: { fontSize: fonte.media, fontWeight: '800', color: cores.azul, letterSpacing: 1 },
  nome: { fontSize: fonte.titulo + 2, fontWeight: '800', color: cores.texto, textAlign: 'center' },
  titulo: { fontSize: fonte.titulo, fontWeight: '800', color: cores.texto, textAlign: 'center' },
  texto: { color: cores.texto, fontSize: fonte.normal, textAlign: 'center' },
  dica: { color: cores.textoSuave, fontSize: fonte.pequena + 1, textAlign: 'center' },
  erro: { color: cores.erro, textAlign: 'center', marginHorizontal: 16 },
  botoes: { padding: 16, gap: 10, marginTop: 'auto' },
  miniatura: { position: 'absolute', top: 70, right: 16, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: cores.branco, padding: 6, paddingRight: 12, borderRadius: raio.md, borderWidth: 1, borderColor: cores.sucesso },
  miniaturaTexto: { color: cores.sucesso, fontWeight: '700' },
});
