import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CATEGORIAS_LOJA } from '@ilook/shared';
import { cores, fonte, marca, raio } from '@ilook/ui';
import { enderecosSalvos, listarLojas } from '../../src/api';
import type { Loja } from '../../src/api/tipos';
import { AvisoDev } from '../../src/componentes/AvisoDev';
import { Botao } from '../../src/componentes/Botao';
import { CardCategoria } from '../../src/componentes/CardCategoria';
import { CartaoLoja } from '../../src/componentes/CartaoLoja';
import { ErroCarregar } from '../../src/componentes/Carregando';
import { LogoMarca } from '../../src/componentes/LogoMarca';
import { Surgir, Tocavel } from '../../src/animacao';
import { usarDados } from '../../src/usarDados';
import { useSessao } from '../../src/estado/sessao';
import { useLocalizacao } from '../../src/estado/localizacao';

type EnderecoSalvo = { apelido: string; endereco: { bairro: string; cidade: string; uf: string }; principal: boolean };

export default function Inicio() {
  const topo = useSafeAreaInsets().top;
  const { usuario } = useSessao();
  const { preferencia, mudarModo } = useLocalizacao();
  const modoBusca = preferencia?.modoBusca ?? 'LOCAL';
  const municipioIbge = preferencia?.municipio.codigo;
  const [categoria, setCategoria] = useState<string | null>(null);
  const [filtros, setFiltros] = useState({ abertas: false, retirada: false, freteGratis: false });
  const [endereco, setEndereco] = useState<EnderecoSalvo | null>(null);
  const { dados: lojas, erro, carregando, recarregar } = usarDados(
    () => listarLojas(categoria ?? undefined, { ...filtros, municipioIbge, modoBusca }),
    [categoria, filtros.abertas, filtros.retirada, filtros.freteGratis, municipioIbge, modoBusca],
  );

  useEffect(() => {
    if (!usuario) { setEndereco(null); return; }
    let ativo = true;
    enderecosSalvos().then((lista) => {
      if (ativo) setEndereco((lista.find((e) => e.principal) ?? lista[0] ?? null) as EnderecoSalvo | null);
    }).catch(() => { if (ativo) setEndereco(null); });
    return () => { ativo = false; };
  }, [usuario?.id]);

  const destinoEndereco = () => router.push('/localizacao');
  const alternar = (chave: keyof typeof filtros) => setFiltros((f) => ({ ...f, [chave]: !f[chave] }));
  const filtrosRapidos: [keyof typeof filtros, string, string][] = [
    ['abertas', 'storefront-outline', 'Abertas agora'],
    ['retirada', 'walk-outline', 'Retirada'],
    ['freteGratis', 'bicycle-outline', 'Frete grátis'],
  ];

  return (
    <View style={estilos.tela}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <View style={[estilos.topo, { paddingTop: topo + 10 }]}>
          <View style={estilos.linhaTopo}>
            <LogoMarca pequena />
            <Tocavel accessibilityRole="button" accessibilityLabel="Ver notificações de pedidos" onPress={() => router.push('/notificacoes')} estilo={estilos.botaoIcone}>
              <Ionicons name="notifications-outline" size={22} color={cores.azul} />
            </Tocavel>
          </View>
          <Tocavel accessibilityRole="button" accessibilityLabel="Escolher cidade e região de entrega" onPress={destinoEndereco} estilo={estilos.localizacao}>
            <Ionicons name="location-outline" size={19} color={cores.azulEletrico} />
            <View style={{ flex: 1 }}>
              <Text style={estilos.rotuloLocal}>SUA CIDADE</Text>
              <Text numberOfLines={1} style={estilos.enderecoTexto}>
                {preferencia ? `${preferencia.municipio.nome}, ${preferencia.municipio.uf}` : endereco ? `${endereco.endereco.cidade}, ${endereco.endereco.uf}` : 'Escolher cidade'}
              </Text>
            </View>
            <Ionicons name="chevron-down" size={17} color={cores.textoSuave} />
          </Tocavel>
          <View style={estilos.modos}>
            {(['LOCAL', 'NACIONAL'] as const).map((modo) => <Tocavel key={modo} accessibilityRole="button" disabled={!preferencia} accessibilityState={{ selected: modoBusca === modo, disabled: !preferencia }} onPress={() => { void mudarModo(modo); }} estilo={[estilos.modo, modoBusca === modo && estilos.modoAtivo, !preferencia && { opacity: 0.6 }]}><Text style={[estilos.modoTexto, modoBusca === modo && estilos.modoTextoAtivo]}>{modo === 'LOCAL' ? 'Minha cidade' : 'Brasil inteiro'}</Text></Tocavel>)}
          </View>
          <Tocavel accessibilityRole="search" onPress={() => router.push('/buscar')} estilo={estilos.busca}>
            <Ionicons name="search-outline" size={20} color={cores.azul} />
            <Text style={estilos.buscaTexto}>Buscar lojas, roupas e mais</Text>
          </Tocavel>
        </View>

        <AvisoDev />

        <Surgir estilo={estilos.banner}>
          <View style={estilos.bannerDecoracao} />
          <Text style={estilos.bannerSelo}>MODA AO SEU ALCANCE</Text>
          <Text style={estilos.bannerTitulo}>Seu próximo look{ '\n' }está mais perto.</Text>
          <Text style={estilos.bannerTexto}>{modoBusca === 'NACIONAL' ? 'Encontre lojas de todo o Brasil. O envio depende da disponibilidade informada para cada loja.' : 'Descubra as lojas da sua cidade e veja o que está disponível por perto.'}</Text>
          <Botao titulo="Explorar lojas" variante="secundario" aoTocar={() => router.push('/buscar')} estilo={estilos.bannerBotao} />
          <Ionicons name="shirt-outline" size={68} color={cores.azulBrilho} style={estilos.bannerIcone} />
        </Surgir>

        <View style={estilos.secaoTopo}>
          <View>
            <Text style={estilos.tituloSecao}>Categorias</Text>
            <Text style={estilos.subtituloSecao}>Encontre lojas pelo que você procura</Text>
          </View>
          <Tocavel accessibilityRole="link" onPress={() => router.push('/buscar')} estilo={estilos.verTudo}>
            <Text style={estilos.verTudoTexto}>Ver todas</Text>
            <Ionicons name="arrow-forward" size={16} color={cores.azulEletrico} />
          </Tocavel>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.categorias}>
          {CATEGORIAS_LOJA.map((nome) => (
            <CardCategoria key={nome} nome={nome} ativa={categoria === nome} aoTocar={() => setCategoria(categoria === nome ? null : nome)} />
          ))}
        </ScrollView>

        <View style={estilos.secaoTopo}>
          <View>
            <Text style={estilos.tituloSecao}>Encontre do seu jeito</Text>
            <Text style={estilos.subtituloSecao}>Filtre a lista de lojas</Text>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.filtros}>
          {filtrosRapidos.map(([chave, icone, titulo]) => {
            const ativo = filtros[chave];
            return (
              <Tocavel key={chave} accessibilityRole="button" accessibilityState={{ selected: ativo }} onPress={() => alternar(chave)} estilo={[estilos.filtro, ativo && estilos.filtroAtivo]}>
                <Ionicons name={icone as keyof typeof Ionicons.glyphMap} size={16} color={ativo ? cores.branco : cores.azul} />
                <Text style={[estilos.filtroTexto, ativo && estilos.filtroTextoAtivo]}>{titulo}</Text>
              </Tocavel>
            );
          })}
        </ScrollView>

        <View style={estilos.secaoTopo}>
          <View>
          <Text style={estilos.tituloSecao}>{categoria ?? 'Lojas para descobrir'}</Text>
            <Text style={estilos.subtituloSecao}>{modoBusca === 'NACIONAL' ? 'Lojas do Brasil; entrega fora da cidade ainda não está habilitada' : 'Veja lojas e opções disponíveis na cidade selecionada'}</Text>
          </View>
          {!!categoria && <Tocavel accessibilityRole="button" onPress={() => setCategoria(null)} estilo={estilos.limpar}><Text style={estilos.limparTexto}>Limpar</Text></Tocavel>}
        </View>

        {carregando && !lojas ? (
          <View style={estilos.carregando}><View style={estilos.esqueleto} /><View style={estilos.esqueleto} /></View>
        ) : erro && !lojas ? (
          <ErroCarregar mensagem={erro} tentar={recarregar} />
        ) : !lojas?.length ? (
          <View style={estilos.vazio}>
            <View style={estilos.vazioIcone}><Ionicons name="storefront-outline" size={28} color={cores.azulEletrico} /></View>
            <Text style={estilos.vazioTitulo}>Nenhuma loja por aqui ainda</Text>
            <Text style={estilos.vazioTexto}>Tente outra categoria ou volte mais tarde.</Text>
            {!!categoria && <Botao titulo="Ver todas as lojas" variante="secundario" aoTocar={() => setCategoria(null)} estilo={{ marginTop: 8 }} />}
          </View>
        ) : (
          lojas.map((loja: Loja, i: number) => <Surgir key={`${categoria ?? 'todas'}-${loja.id}`} ordem={i}><CartaoLoja loja={loja} /></Surgir>)
        )}
      </ScrollView>
    </View>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  topo: { paddingHorizontal: 18, paddingBottom: 16, backgroundColor: cores.branco, borderBottomWidth: 1, borderBottomColor: cores.borda, gap: 12 },
  linhaTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  botaoIcone: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.fundoSecundario },
  localizacao: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  modos: { flexDirection: 'row', alignSelf: 'flex-start', gap: 6 },
  modo: { borderRadius: raio.pilula, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: cores.fundoSecundario, borderWidth: 1, borderColor: cores.borda },
  modoAtivo: { backgroundColor: cores.azulClaro, borderColor: cores.azulEletrico },
  modoTexto: { color: cores.textoSuave, fontSize: fonte.pequena + 1, fontWeight: '700' },
  modoTextoAtivo: { color: cores.azul },
  rotuloLocal: { fontSize: 10, fontWeight: '800', letterSpacing: 0.7, color: cores.textoSuave },
  enderecoTexto: { fontSize: fonte.normal, fontWeight: '700', color: cores.texto, marginTop: 1 },
  busca: { height: 48, borderRadius: raio.md, backgroundColor: cores.fundoSecundario, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  buscaTexto: { fontSize: fonte.normal, color: cores.textoSuave },
  banner: { backgroundColor: cores.azul, borderRadius: raio.lg, marginHorizontal: 16, marginTop: 16, padding: 20, overflow: 'hidden', minHeight: 198, justifyContent: 'center' },
  bannerDecoracao: { position: 'absolute', right: -46, top: -54, width: 180, height: 180, borderRadius: 90, backgroundColor: cores.azulMedio, opacity: 0.85 },
  bannerSelo: { color: cores.azulSeloClaro, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  bannerTitulo: { color: cores.branco, fontSize: 26, lineHeight: 31, fontWeight: '800', marginTop: 7 },
  bannerTexto: { color: cores.azulTextoClaro, fontSize: fonte.pequena + 1, marginTop: 5, maxWidth: '74%' },
  bannerBotao: { alignSelf: 'flex-start', backgroundColor: cores.branco, marginTop: 14, minHeight: 42 },
  bannerIcone: { position: 'absolute', right: 22, bottom: 22, opacity: 0.8 },
  secaoTopo: { marginTop: 24, marginBottom: 10, paddingHorizontal: 18, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tituloSecao: { color: cores.texto, fontSize: fonte.media + 1, fontWeight: '800' },
  subtituloSecao: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 3 },
  verTudo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verTudoTexto: { color: cores.azulEletrico, fontWeight: '700', fontSize: fonte.pequena + 1 },
  categorias: { paddingHorizontal: 14, gap: 6 },
  filtros: { paddingHorizontal: 16, gap: 8 },
  filtro: { height: 38, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: raio.pilula, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 13, backgroundColor: cores.branco },
  filtroAtivo: { backgroundColor: cores.azul, borderColor: cores.azul },
  filtroTexto: { color: cores.texto, fontSize: fonte.pequena + 1, fontWeight: '600' },
  filtroTextoAtivo: { color: cores.branco },
  limpar: { padding: 5 },
  limparTexto: { color: cores.azulEletrico, fontWeight: '700' },
  carregando: { paddingHorizontal: 16, gap: 10 },
  esqueleto: { height: 100, borderRadius: raio.lg, backgroundColor: cores.branco, borderColor: cores.borda, borderWidth: 1 },
  vazio: { alignItems: 'center', marginHorizontal: 16, padding: 22, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg },
  vazioIcone: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.azulClaro },
  vazioTitulo: { color: cores.texto, fontSize: fonte.media, fontWeight: '800', marginTop: 12 },
  vazioTexto: { color: cores.textoSuave, fontSize: fonte.normal, textAlign: 'center', marginTop: 4 },
});
