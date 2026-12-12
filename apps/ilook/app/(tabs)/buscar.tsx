import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CATEGORIAS_LOJA, formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { buscar, mensagemDeErro } from '../../src/api';
import type { Loja, Produto } from '../../src/api/tipos';
import { CartaoLoja } from '../../src/componentes/CartaoLoja';
import { Foto } from '../../src/componentes/Foto';
import { Surgir, Tocavel } from '../../src/animacao';
import { useLocalizacao } from '../../src/estado/localizacao';
import { router } from 'expo-router';

type Resultado = { lojas: Loja[]; produtos: (Produto & { lojaNome: string; lojaCidade: string; lojaUf: string; entregaNaCidade: boolean | null })[] };

const ICONES: Record<string, keyof typeof Ionicons.glyphMap> = {
  Moda: 'shirt-outline', Calçados: 'footsteps-outline', Pet: 'paw-outline', Ótica: 'eye-outline',
  Presentes: 'gift-outline', Eletrônicos: 'phone-portrait-outline', Casa: 'home-outline', Beleza: 'sparkles-outline',
};
const PECAS = ['Camisetas', 'Calças', 'Shorts', 'Moletons', 'Tênis', 'Bonés', 'Acessórios', 'Jaquetas', 'Bermudas'];
const ICONES_PECA: Record<string, keyof typeof Ionicons.glyphMap> = {
  Camisetas: 'shirt-outline', Calças: 'body-outline', Shorts: 'body-outline', Moletons: 'shirt-outline',
  Tênis: 'footsteps-outline', Bonés: 'baseball-outline', Acessórios: 'sparkles-outline', Jaquetas: 'shirt-outline', Bermudas: 'body-outline',
};

export default function Buscar() {
  const { preferencia, mudarModo } = useLocalizacao();
  const modoBusca = preferencia?.modoBusca ?? 'LOCAL';
  const [termo, setTermo] = useState('');
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (termo.trim().length < 2) { setResultado(null); setErro(''); setBuscando(false); return; }
    let ativo = true;
    setBuscando(true);
    const espera = setTimeout(() => {
      buscar(termo.trim(), { municipioIbge: preferencia?.municipio.codigo, modoBusca })
        .then((r) => { if (ativo) { setResultado(r); setErro(''); } })
        .catch((e) => { if (ativo) setErro(mensagemDeErro(e)); })
        .finally(() => { if (ativo) setBuscando(false); });
    }, 300);
    return () => { ativo = false; clearTimeout(espera); };
  }, [termo, preferencia?.municipio.codigo, modoBusca]);

  const nada = resultado && resultado.lojas.length === 0 && resultado.produtos.length === 0;

  return (
    <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Text style={estilos.titulo}>Categorias</Text>
      <Text style={estilos.subtitulo}>Explore as lojas locais ou busque um produto.</Text>
      <View style={estilos.localidade}><View style={{ flex: 1 }}><Text style={estilos.localRotulo}>BUSCA {modoBusca === 'LOCAL' ? 'LOCAL' : 'NACIONAL'}</Text><Text style={estilos.localTexto}>{preferencia ? `${preferencia.municipio.nome}, ${preferencia.municipio.uf}` : 'Escolha uma cidade para ver disponibilidade'}</Text></View><Tocavel accessibilityRole="button" onPress={() => router.push('/localizacao')} estilo={estilos.escolher}><Text style={estilos.escolherTexto}>Alterar</Text></Tocavel></View>
      <View style={estilos.modos}>{(['LOCAL', 'NACIONAL'] as const).map((modo) => <Tocavel key={modo} accessibilityRole="button" disabled={!preferencia} accessibilityState={{ selected: modoBusca === modo, disabled: !preferencia }} onPress={() => { void mudarModo(modo); }} estilo={[estilos.modo, modoBusca === modo && estilos.modoAtivo, !preferencia && { opacity: 0.6 }]}><Text style={[estilos.modoTexto, modoBusca === modo && estilos.modoTextoAtivo]}>{modo === 'LOCAL' ? 'Minha cidade' : 'Brasil inteiro'}</Text></Tocavel>)}</View>
      <View style={estilos.busca}>
        <Ionicons name="search-outline" size={20} color={cores.azul} />
        <TextInput value={termo} onChangeText={setTermo} placeholder="Ex.: tênis, camiseta, loja" placeholderTextColor={cores.textoSuave} accessibilityLabel="Buscar lojas e produtos" returnKeyType="search" style={estilos.entrada} />
        {!!termo && <Tocavel accessibilityRole="button" accessibilityLabel="Limpar busca" onPress={() => setTermo('')} estilo={estilos.limpar}><Ionicons name="close-circle" size={20} color={cores.textoSuave} /></Tocavel>}
      </View>

      <Text style={estilos.secao}>Pesquisar por tipo de produto</Text>
      <View style={estilos.grade}>
        {PECAS.map((nome) => <Tocavel key={nome} accessibilityRole="button" onPress={() => setTermo(nome)} estilo={estilos.cardCategoria}>
          <View style={estilos.icone}><Ionicons name={ICONES_PECA[nome]} size={24} color={cores.azulEletrico} /></View>
          <Text style={estilos.nomeCategoria}>{nome}</Text>
          <Ionicons name="chevron-forward" size={16} color={cores.textoSuave} />
        </Tocavel>)}
      </View>

      <Text style={estilos.secao}>{termo.trim().length >= 2 ? 'Tipos de loja' : 'Explore por tipo de loja'}</Text>
      <View style={estilos.grade}>
        {CATEGORIAS_LOJA.map((nome) => (
          <Tocavel key={nome} accessibilityRole="button" onPress={() => setTermo(nome)} estilo={estilos.cardCategoria}>
            <View style={estilos.icone}><Ionicons name={ICONES[nome] ?? 'grid-outline'} size={24} color={cores.azulEletrico} /></View>
            <Text style={estilos.nomeCategoria}>{nome}</Text>
            <Ionicons name="chevron-forward" size={16} color={cores.textoSuave} />
          </Tocavel>
        ))}
      </View>

      {buscando && <ActivityIndicator color={cores.azulEletrico} style={{ marginVertical: 16 }} />}
      {!!erro && <View style={estilos.aviso}><Ionicons name="cloud-offline-outline" size={19} color={cores.erro} /><Text style={estilos.erro}>{erro}</Text></View>}
      {!resultado && !buscando && !erro && <Text style={estilos.dica}>Digite pelo menos 2 letras para pesquisar.</Text>}
      {nada && <View style={estilos.vazio}><Ionicons name="search-outline" size={28} color={cores.textoSuave} /><Text style={estilos.dica}>Nada encontrado para “{termo}”. Tente outro nome.</Text></View>}

      {resultado && resultado.lojas.length > 0 && <>
        <Text style={estilos.secao}>Lojas</Text>
        {resultado.lojas.map((loja, i) => <Surgir key={loja.id} ordem={i}><CartaoLoja loja={loja} /></Surgir>)}
      </>}
      {resultado && resultado.produtos.length > 0 && <>
        <Text style={estilos.secao}>Produtos</Text>
        {resultado.produtos.map((p, i) => <Surgir key={p.id} ordem={i}>
          <Tocavel accessibilityRole="button" onPress={() => router.push(`/produto/${p.id}`)} estilo={estilos.produto}>
            <Foto caminho={p.fotoUrl} rotulo={p.nome} estilo={estilos.foto} />
            <View style={{ flex: 1 }}><Text style={estilos.nome}>{p.nome}</Text><Text style={estilos.loja}>{p.lojaNome} · {p.lojaCidade}/{p.lojaUf}</Text><Text style={[estilos.entrega, p.entregaNaCidade === false && estilos.entregaIndisponivel]}>{p.entregaNaCidade === false ? 'Envio para sua cidade ainda não disponível' : p.entregaNaCidade ? 'Disponível na sua cidade' : 'Escolha a cidade para consultar entrega'}</Text></View>
            <Text style={estilos.preco}>{formatarReais(p.precoCentavos)}</Text>
          </Tocavel>
        </Surgir>)}
      </>}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { paddingTop: 22, paddingBottom: 32 },
  titulo: { marginHorizontal: 18, color: cores.texto, fontSize: fonte.titulo + 2, fontWeight: '900' },
  subtitulo: { marginHorizontal: 18, color: cores.textoSuave, fontSize: fonte.normal, marginTop: 4, marginBottom: 16 },
  busca: { marginHorizontal: 16, minHeight: 50, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.branco },
  entrada: { flex: 1, color: cores.texto, fontSize: fonte.normal, paddingVertical: 10 },
  localidade: { marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.branco },
  localRotulo: { fontSize: 10, letterSpacing: 0.7, fontWeight: '800', color: cores.textoSuave },
  localTexto: { color: cores.texto, fontWeight: '700', marginTop: 2 },
  escolher: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: raio.pilula, backgroundColor: cores.azulClaro },
  escolherTexto: { color: cores.azulEletrico, fontWeight: '800' },
  modos: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 3 },
  modo: { borderRadius: raio.pilula, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda },
  modoAtivo: { backgroundColor: cores.azul, borderColor: cores.azul },
  modoTexto: { color: cores.textoSuave, fontWeight: '700' },
  modoTextoAtivo: { color: cores.branco },
  limpar: { padding: 4 },
  secao: { color: cores.texto, fontSize: fonte.media, fontWeight: '800', marginHorizontal: 18, marginTop: 24, marginBottom: 10 },
  grade: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, paddingHorizontal: 16 },
  cardCategoria: { width: '48%', minHeight: 66, flexGrow: 1, flexBasis: '45%', flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: 11, paddingVertical: 10 },
  icone: { width: 42, height: 42, borderRadius: raio.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.azulClaro },
  nomeCategoria: { flex: 1, color: cores.texto, fontWeight: '700', fontSize: fonte.pequena + 1 },
  dica: { color: cores.textoSuave, marginHorizontal: 18, marginTop: 6, lineHeight: 20 },
  vazio: { alignItems: 'center', marginHorizontal: 16, padding: 18, gap: 8, backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda },
  aviso: { flexDirection: 'row', gap: 8, alignItems: 'center', marginHorizontal: 16, padding: 12, borderRadius: raio.md, backgroundColor: cores.erroClaro },
  erro: { flex: 1, color: cores.erro },
  foto: { width: 60, height: 60, borderRadius: raio.sm },
  produto: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.branco, marginHorizontal: 16, marginBottom: 9, padding: 12, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda },
  nome: { fontSize: fonte.normal, fontWeight: '700', color: cores.texto },
  loja: { fontSize: fonte.pequena + 1, color: cores.textoSuave, marginTop: 3 },
  entrega: { fontSize: fonte.pequena, color: cores.sucesso, fontWeight: '700', marginTop: 3 },
  entregaIndisponivel: { color: cores.textoSuave },
  preco: { fontSize: fonte.normal, fontWeight: '800', color: cores.azul },
});
