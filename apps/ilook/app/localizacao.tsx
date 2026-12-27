import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../src/componentes/Vidro';
import { buscarMunicipios, listarEstados, mensagemDeErro } from '../src/api';
import type { Estado, Municipio } from '../src/api/tipos';
import { Tocavel } from '../src/animacao';
import { Botao } from '../src/componentes/Botao';
import { useLocalizacao } from '../src/estado/localizacao';

const chaveTexto = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]/g, '');

export default function Localizacao() {
  const { preferencia, escolherCidade } = useLocalizacao();
  const [estados, setEstados] = useState<Estado[]>([]);
  const [uf, setUf] = useState('');
  const [termo, setTermo] = useState('');
  const [resultados, setResultados] = useState<Municipio[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [detectandoGPS, setDetectandoGPS] = useState(false);
  const [erroGPS, setErroGPS] = useState('');
  const [sugestaoGPS, setSugestaoGPS] = useState<Municipio | null>(null);

  useEffect(() => { listarEstados().then(setEstados).catch((e) => setErro(mensagemDeErro(e))).finally(() => setCarregando(false)); }, []);
  useEffect(() => {
    if (termo.trim().length < 2) { setResultados([]); return; }
    let ativo = true;
    const timer = setTimeout(() => buscarMunicipios(termo.trim(), uf || undefined).then((r) => { if (ativo) { setResultados(r); setErro(''); } }).catch((e) => { if (ativo) setErro(mensagemDeErro(e)); }), 220);
    return () => { ativo = false; clearTimeout(timer); };
  }, [termo, uf]);

  async function escolher(m: Municipio) {
    setSalvando(true); setErro('');
    try { await escolherCidade(m); router.back(); }
    catch (e) { setErro(`${mensagemDeErro(e)} A cidade ficou salva neste aparelho e será sincronizada quando possível.`); router.back(); }
    finally { setSalvando(false); }
  }

  async function detectarCidade() {
    setDetectandoGPS(true); setErroGPS(''); setSugestaoGPS(null);
    try {
      const permissao = await Location.requestForegroundPermissionsAsync();
      if (permissao.status !== 'granted') throw new Error('Permita o acesso à localização durante o uso para detectar sua cidade.');
      if (!(await Location.hasServicesEnabledAsync())) throw new Error('Ative a localização/GPS do aparelho e tente novamente.');
      const posicao = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const [endereco] = await Location.reverseGeocodeAsync({ latitude: posicao.coords.latitude, longitude: posicao.coords.longitude });
      if (endereco?.isoCountryCode && endereco.isoCountryCode.toUpperCase() !== 'BR') {
        throw new Error('A detecção automática está disponível para municípios do Brasil. Escolha a cidade manualmente.');
      }
      const nome = endereco?.city || endereco?.subregion || endereco?.district;
      if (!nome) throw new Error('Não consegui identificar a cidade pela localização. Pesquise o município manualmente.');
      const ufDetectada = estados.find((e) => chaveTexto(e.sigla) === chaveTexto(endereco?.region ?? '') || chaveTexto(e.nome) === chaveTexto(endereco?.region ?? ''))?.sigla;
      const municipios = await buscarMunicipios(nome, ufDetectada);
      const exatos = municipios.filter((m) => chaveTexto(m.nome) === chaveTexto(nome) && (!ufDetectada || m.uf === ufDetectada));
      if (exatos.length === 1) setSugestaoGPS(exatos[0]);
      else if (municipios.length) { setUf(ufDetectada ?? ''); setTermo(nome); setResultados(municipios); }
      else throw new Error('Não encontrei esse município na base oficial. Pesquise a cidade manualmente.');
    } catch (e) {
      setErroGPS(mensagemDeErro(e));
    } finally {
      setDetectandoGPS(false);
    }
  }

  return <ScrollView style={s.tela} contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">
    <Stack.Screen options={{ title: 'Sua localização' }} />
    <View style={s.cabecalho}><View style={s.icone}><Ionicons name="location-outline" size={26} color={cores.azulEletrico} /></View><Text style={s.titulo}>Onde você quer comprar?</Text><Text style={s.sub}>Escolha sua cidade para destacar lojas locais. Você pode alterar isso quando quiser.</Text></View>
    {Platform.OS !== 'web' && <Botao titulo="Detectar minha cidade pelo GPS" variante="secundario" carregando={detectandoGPS} aoTocar={() => void detectarCidade()} estilo={{ marginBottom: 18 }} />}
    {!!erroGPS && <Text style={s.erro}>{erroGPS}</Text>}
    {sugestaoGPS && <View style={s.sugestao}><Text style={s.sugestaoTexto}>Encontramos {sugestaoGPS.nome}, {sugestaoGPS.uf}. Confirme para usar esta cidade.</Text><Botao titulo={`Usar ${sugestaoGPS.nome}`} carregando={salvando} aoTocar={() => void escolher(sugestaoGPS)} /></View>}
    {preferencia && <View style={s.atual}><Text style={s.rotulo}>LOCAL ATUAL</Text><Text style={s.nomeAtual}>{preferencia.municipio.nome}, {preferencia.municipio.uf}</Text></View>}
    <Text style={s.rotulo}>ESTADO (OPCIONAL)</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.ufs}>
      <Tocavel accessibilityRole="button" accessibilityState={{ selected: !uf }} onPress={() => setUf('')} estilo={[s.chipUf, !uf && s.chipAtivo]}><Text style={[s.chipTexto, !uf && s.chipTextoAtivo]}>Todos</Text></Tocavel>
      {estados.map((e) => <Tocavel key={e.codigo} accessibilityRole="button" accessibilityState={{ selected: uf === e.sigla }} onPress={() => setUf(uf === e.sigla ? '' : e.sigla)} estilo={[s.chipUf, uf === e.sigla && s.chipAtivo]}><Text style={[s.chipTexto, uf === e.sigla && s.chipTextoAtivo]}>{e.sigla}</Text></Tocavel>)}
    </ScrollView>
    <Text style={s.rotulo}>CIDADE</Text>
    <View style={s.busca}><Ionicons name="search-outline" size={20} color={cores.azul} /><TextInput value={termo} onChangeText={setTermo} placeholder="Digite o nome do município" placeholderTextColor={cores.textoSuave} accessibilityLabel="Pesquisar município" style={s.entrada} /></View>
    {!!erro && <Text style={s.erro}>{erro}</Text>}
    {carregando && <ActivityIndicator color={cores.azulEletrico} style={{ margin: 18 }} />}
    {termo.trim().length < 2 && <Text style={s.dica}>Digite pelo menos 2 letras. A lista inclui municípios de todas as regiões do Brasil.</Text>}
    {termo.trim().length >= 2 && !resultados.length && !erro && <Text style={s.dica}>Nenhuma cidade encontrada. Confira o nome ou escolha outra UF.</Text>}
    <View style={s.lista}>{resultados.map((m) => <Tocavel key={m.codigo} accessibilityRole="button" disabled={salvando} onPress={() => escolher(m)} estilo={s.item}><View style={{ flex: 1 }}><Text style={s.nomeCidade}>{m.nome}</Text><Text style={s.regiao}>{m.uf} · {m.regiao}</Text></View><Ionicons name="chevron-forward" size={18} color={cores.textoSuave} /></Tocavel>)}</View>
    {salvando && <ActivityIndicator color={cores.azulEletrico} style={{ margin: 12 }} />}
    <Text style={s.fonte}>Base geográfica oficial: IBGE. A seleção de cidade não ativa frete interestadual.</Text>
  </ScrollView>;
}

const s = StyleSheet.create({ tela: { flex: 1, backgroundColor: cores.fundoSecundario }, conteudo: { padding: 18, paddingBottom: 36 }, cabecalho: { marginBottom: 20 }, icone: { width: 52, height: 52, borderRadius: 18, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }, titulo: { fontSize: fonte.titulo + 1, fontWeight: '900', color: cores.texto }, sub: { color: cores.textoSuave, lineHeight: 21, marginTop: 5 }, sugestao: { gap: 10, padding: 13, backgroundColor: cores.branco, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, marginBottom: 16 }, sugestaoTexto: { color: cores.texto, lineHeight: 20, fontWeight: '600' }, atual: { padding: 13, backgroundColor: cores.branco, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, marginBottom: 18 }, rotulo: { fontSize: 11, color: cores.textoSuave, fontWeight: '800', letterSpacing: 0.7, marginBottom: 7 }, nomeAtual: { color: cores.texto, fontWeight: '800', fontSize: fonte.normal + 1 }, ufs: { gap: 7, paddingBottom: 16 }, chipUf: { ...vidro.claro, paddingHorizontal: 13, paddingVertical: 8, borderRadius: raio.pilula }, chipAtivo: vidro.escuro, chipTexto: { fontWeight: '700', color: cores.texto }, chipTextoAtivo: { color: cores.branco }, busca: { ...vidro.busca, minHeight: 50, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 }, entrada: { flex: 1, color: cores.texto, fontSize: fonte.normal, paddingVertical: 10 }, dica: { color: cores.textoSuave, marginTop: 5, lineHeight: 20 }, erro: { color: cores.erro, marginVertical: 8, lineHeight: 20 }, lista: { marginTop: 8, backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, overflow: 'hidden' }, item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: cores.borda }, nomeCidade: { color: cores.texto, fontWeight: '700' }, regiao: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 3 }, fonte: { color: cores.textoSuave, fontSize: fonte.pequena, textAlign: 'center', marginTop: 18, lineHeight: 18 } });
