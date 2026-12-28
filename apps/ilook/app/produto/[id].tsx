import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { buscarCEP, formatarReais, mascararCEP, somenteDigitos } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { SafeAreaView } from 'react-native-safe-area-context';
import { alternarFavorito, cotarFreteNacional, mensagemDeErro, meusFavoritos, obterProduto } from '../../src/api';
import { tocarSom } from '../../src/sons';
import type { CotacaoFreteNacional, ItemCarrinho } from '../../src/api/tipos';
import { ErroCarregar } from '../../src/componentes/Carregando';
import { Surgir, Tocavel } from '../../src/animacao';
import { Foto } from '../../src/componentes/Foto';
import { usarDados } from '../../src/usarDados';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { Quantidade } from '../../src/componentes/Quantidade';
import { useCarrinho } from '../../src/estado/carrinho';
import { useSessao } from '../../src/estado/sessao';
import { useLocalizacao } from '../../src/estado/localizacao';
import { useRecursos } from '../../src/recursos';
import { BotaoReserva } from '../../src/reservas/BotaoReserva';

export default function TelaProduto() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const carrinho = useCarrinho();
  const { usuario } = useSessao();
  const { preferencia } = useLocalizacao();
  const { feed } = useRecursos();
  const [favorito, setFavorito] = useState(false);
  const [erroFavorito, setErroFavorito] = useState('');
  const [quantidade, setQuantidade] = useState(1);
  const [variacao, setVariacao] = useState<string | undefined>();
  const [observacao, setObservacao] = useState('');
  const [cepFrete, setCepFrete] = useState('');
  const [cotacao, setCotacao] = useState<CotacaoFreteNacional | null>(null);
  const [carregandoFrete, setCarregandoFrete] = useState(false);
  const [erroFrete, setErroFrete] = useState('');
  const [faltaVariacao, setFaltaVariacao] = useState(false);
  const [pendente, setPendente] = useState<{ item: ItemCarrinho; comprarAgora: boolean } | null>(null);
  const { dados, erro, carregando, recarregar } = usarDados(() => obterProduto(id), [id]);

  useEffect(() => {
    if (!usuario) { setFavorito(false); return; }
    let ativo = true;
    meusFavoritos().then((fs) => { if (ativo) setFavorito(fs.some((f) => f.tipo === 'PRODUTO' && f.id === id)); }).catch(() => undefined);
    return () => { ativo = false; };
  }, [usuario?.id, id]);

  if (carregando && !dados) return <View style={estilos.carregando}><View style={estilos.esqueletoFoto} /><View style={estilos.esqueleto} /><View style={estilos.esqueleto} /></View>;
  if (!dados) return <ErroCarregar mensagem={erro || 'Produto não encontrado.'} tentar={recarregar} />;

  const { produto, loja } = dados;
  const abertaAgora = loja.abertaAgora ?? loja.aberta;
  const atendeCidade = !preferencia || !loja.municipioIbge || loja.municipioIbge === preferencia.municipio.codigo;
  const mapaEstoque = produto.estoqueVariacoes ?? {};
  const estoqueOpcao = variacao && Object.prototype.hasOwnProperty.call(mapaEstoque, variacao)
    ? Number(mapaEstoque[variacao])
    : !variacao && Object.keys(mapaEstoque).length ? undefined : produto.estoque;
  const opcaoSemEstoque = !!(produto.estoqueControlado && estoqueOpcao != null && Number(estoqueOpcao) < quantidade);
  const podePedir = produto.disponivel && abertaAgora && !opcaoSemEstoque && (atendeCidade || !!loja.entregaNacionalDisponivel);

  async function consultarFrete() {
    setErroFrete(''); setCotacao(null);
    const cep = somenteDigitos(cepFrete);
    if (cep.length !== 8) { setErroFrete('Informe um CEP com 8 números.'); return; }
    setCarregandoFrete(true);
    try {
      const destino = await buscarCEP(cep);
      if (!destino) throw new Error('CEP não encontrado. Confira o número e tente novamente.');
      if (!(loja.ufsAtendidas ?? []).includes(destino.uf)) throw new Error(`Esta loja não configurou envio para ${destino.uf}.`);
      const c = await cotarFreteNacional(loja.id, cep, destino.uf, [{ produtoId: produto.id, quantidade }]);
      setCotacao(c);
    } catch(e) { setErroFrete(mensagemDeErro(e)); }
    finally { setCarregandoFrete(false); }
  }

  async function alternar() {
    if (!usuario) { router.push({ pathname: '/entrar', params: { voltar: `/produto/${produto.id}` } }); return; }
    setErroFavorito('');
    try { const r = await alternarFavorito('PRODUTO', produto.id); setFavorito(r.favorito); if (r.favorito) void tocarSom('cli_favorito'); }
    catch (e) { setErroFavorito(mensagemDeErro(e)); }
  }

  function adicionar(comprarAgora = false) {
    if (produto.variacoes?.length && !variacao) { setFaltaVariacao(true); return; }
    const item: ItemCarrinho = { produto, quantidade, variacao, observacao: observacao.trim() || undefined };
    if (carrinho.adicionar(item, loja.nome) === 'OUTRA_LOJA') { setPendente({ item, comprarAgora }); return; }
    if (comprarAgora) router.push('/carrinho');
    else { Alert.alert('Adicionado ao carrinho', produto.nome); router.back(); }
  }

  return <View style={estilos.tela}>
    <Stack.Screen options={{ title: 'Detalhes do produto' }} />
    <ScrollView contentContainerStyle={estilos.conteudo} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View style={estilos.fotoArea}><Foto caminho={produto.fotoUrl} rotulo={produto.nome} estilo={estilos.foto} /><View style={estilos.marcaFoto}><Ionicons name="image-outline" size={14} color={cores.textoSuave} /><Text style={estilos.textoFoto}>Foto do produto</Text></View></View>
      <Surgir>
        <Tocavel accessibilityRole="link" onPress={() => router.push(`/loja/${loja.id}`)} estilo={estilos.lojaLinha}>
          <View style={estilos.lojaIcone}><Ionicons name="storefront-outline" size={19} color={cores.azulEletrico} /></View>
          <View style={{ flex: 1 }}><Text style={estilos.rotuloLoja}>VENDIDO POR</Text><Text style={estilos.nomeLoja}>{loja.nome}</Text><Text style={estilos.localLoja}>{loja.bairro} · {loja.cidade}</Text></View>
          <View style={[estilos.estadoLoja, !abertaAgora && estilos.estadoFechada]}><View style={[estilos.ponto, !abertaAgora && estilos.pontoFechado]} /><Text style={[estilos.estadoTexto, !abertaAgora && estilos.estadoTextoFechado]}>{abertaAgora ? 'Aberta' : 'Fechada'}</Text></View>
        </Tocavel>
        <View style={estilos.produtoTopo}>
          <Text style={estilos.nome}>{produto.nome}</Text>
          <Tocavel accessibilityRole="button" accessibilityLabel={favorito ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} onPress={alternar} estilo={estilos.coracao}><Ionicons name={favorito ? 'heart' : 'heart-outline'} size={23} color={favorito ? cores.erro : cores.azulEletrico} /></Tocavel>
        </View>
        <Text style={estilos.preco}>{formatarReais(produto.precoCentavos)}</Text>
        <View style={estilos.situacao}><Ionicons name={produto.disponivel ? 'checkmark-circle-outline' : 'close-circle-outline'} size={17} color={produto.disponivel ? cores.sucesso : cores.erro} /><Text style={[estilos.situacaoTexto, !produto.disponivel && { color: cores.erro }]}>{produto.disponivel ? 'Disponível para pedido na cidade da loja' : 'Indisponível no momento'}</Text></View>
        {!atendeCidade && loja.entregaNacionalDisponivel && <View style={estilos.avisoFrete}><Ionicons name="information-circle-outline" size={18} color={cores.azulEletrico} /><Text style={estilos.avisoFreteTexto}>Envio nacional disponível. Consulte o CEP para ver modalidades e valores reais; a cotação será refeita no checkout.</Text></View>}
        {!atendeCidade && !loja.entregaNacionalDisponivel && <View style={estilos.avisoFrete}><Ionicons name="information-circle-outline" size={18} color={cores.azulEletrico} /><Text style={estilos.avisoFreteTexto}>Esta loja ainda não habilitou envio por transportadora para outras cidades.</Text></View>}
        {!!produto.estoqueControlado && estoqueOpcao != null && produto.disponivel && <Text style={estilos.estoque}>Estoque disponível: {Math.max(0, Number(estoqueOpcao))}</Text>}
        {!!erroFavorito && <Text style={estilos.erro}>{erroFavorito}</Text>}

        <View style={estilos.bloco}><Text style={estilos.secao}>Sobre o produto</Text><Text style={estilos.descricao}>{produto.descricao || 'A loja não adicionou uma descrição para este produto.'}</Text></View>

        {loja.entregaNacionalDisponivel && <View style={estilos.bloco}>
          <Text style={estilos.secao}>Calcular frete</Text>
          <Text style={estilos.descricao}>Informe seu CEP para consultar preço, transportadora e prazo real para este produto.</Text>
          <Campo rotulo="CEP de destino" valor={cepFrete} aoMudar={(v)=>{setCepFrete(v);setCotacao(null);setErroFrete('');}} mascara={mascararCEP} teclado="number-pad" placeholder="00000-000" />
          <Botao titulo="Consultar transportadoras" variante="secundario" aoTocar={consultarFrete} carregando={carregandoFrete} />
          {!!erroFrete && <Text style={estilos.erro}>{erroFrete}</Text>}
          {cotacao?.opcoes.map((o)=><View key={o.id} style={estilos.freteOpcao}><Text style={estilos.freteTitulo}>{o.transportadora} · {o.modalidade}</Text><Text style={estilos.freteValor}>{formatarReais(o.precoCentavos)} · {o.prazoDias} dias úteis</Text></View>)}
          {!!loja.retiradaHabilitada && <Text style={estilos.descricao}>Você também pode retirar na loja quando estiver no município do vendedor.</Text>}
        </View>}

        {!!produto.variacoes?.length && <View style={estilos.bloco}>
          <Text style={estilos.secao}>Escolha tamanho ou opção</Text>
          <View style={estilos.opcoes}>{produto.variacoes.map((opcao) => {
            const ativa = opcao === variacao;
            const semEstoque = !!(produto.estoqueControlado && Object.prototype.hasOwnProperty.call(mapaEstoque, opcao) && Number(mapaEstoque[opcao]) === 0);
            return <Tocavel key={opcao} accessibilityRole="radio" accessibilityState={{ checked: ativa }} onPress={() => { if (semEstoque) return; setVariacao(opcao); setFaltaVariacao(false); }} disabled={semEstoque} estilo={[estilos.opcao, ativa && estilos.opcaoAtiva, semEstoque && estilos.opcaoEsgotada]}><Text style={[estilos.opcaoTexto, ativa && estilos.opcaoTextoAtivo]}>{opcao}{semEstoque ? ' · esgotado' : ''}</Text></Tocavel>;
          })}</View>
          {faltaVariacao && <Text style={estilos.erro}>Escolha uma opção antes de continuar.</Text>}
        </View>}

        <BotaoReserva produtoId={id} variacao={variacao}/>
        {feed && <Tocavel accessibilityRole="link" onPress={() => router.push({ pathname:'/(tabs)/feed', params:{ produtoId:id } })} estilo={estilos.maisDaLoja}>
          <Text style={estilos.maisDaLojaTexto}>Ver esta peça no Feed</Text><Ionicons name="play-circle-outline" size={20} color={cores.azulEletrico}/>
        </Tocavel>}
        <View style={estilos.bloco}><Campo rotulo="Observação para a loja (opcional)" valor={observacao} aoMudar={(v) => setObservacao(v.slice(0, 140))} placeholder="Ex.: embrulhar para presente" /></View>
        <Tocavel accessibilityRole="link" onPress={() => router.push(`/loja/${loja.id}`)} estilo={estilos.maisDaLoja}><Text style={estilos.maisDaLojaTexto}>Ver mais produtos desta loja</Text><Ionicons name="arrow-forward" size={17} color={cores.azulEletrico} /></Tocavel>
      </Surgir>
    </ScrollView>

    <SafeAreaView edges={['left', 'right', 'bottom']} style={estilos.rodape}>
      <View style={estilos.rodapeTopo}><Text style={estilos.precoRodape}>{formatarReais(produto.precoCentavos * quantidade)}</Text><Quantidade valor={quantidade} minimo={1} aoMudar={setQuantidade} /></View>
    {podePedir ? <View style={estilos.botoes}><Botao titulo="Adicionar ao carrinho" variante="secundario" aoTocar={() => adicionar(false)} estilo={{ flex: 1 }} /><Botao titulo="Comprar agora" aoTocar={() => adicionar(true)} estilo={{ flex: 1 }} /></View> : <Text style={estilos.indisponivel}>{!atendeCidade ? 'Entrega para a cidade selecionada ainda não está disponível.' : !abertaAgora ? 'Loja fechada agora.' : opcaoSemEstoque ? 'Estoque insuficiente para a quantidade escolhida.' : 'Produto indisponível no momento.'}</Text>}
    </SafeAreaView>

    <Confirmacao visivel={!!pendente} titulo="Seu carrinho tem itens de outra loja" mensagem={`Cada pedido é de uma loja só. Esvaziar o carrinho e começar com ${loja.nome}?`} confirmar="Esvaziar e adicionar" perigo aoCancelar={() => setPendente(null)} aoConfirmar={() => { const destino = pendente?.comprarAgora; if (pendente) carrinho.recomecarCom(pendente.item, loja.nome); setPendente(null); if (destino) router.push('/carrinho'); else router.back(); }} />
  </View>;
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { paddingBottom: 18 },
  carregando: { flex: 1, backgroundColor: cores.fundo, padding: 16, gap: 12 },
  esqueletoFoto: { height: 300, borderRadius: raio.lg, backgroundColor: cores.fundoSecundario },
  esqueleto: { height: 48, borderRadius: raio.md, backgroundColor: cores.fundoSecundario },
  fotoArea: { backgroundColor: cores.branco, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8 },
  foto: { width: '100%', aspectRatio: 0.95, maxHeight: 400, alignSelf: 'center', borderRadius: raio.lg },
  marcaFoto: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4, marginTop: 7 },
  textoFoto: { color: cores.textoSuave, fontSize: 10 },
  lojaLinha: { marginTop: 10, marginHorizontal: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: raio.md, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda },
  lojaIcone: { width: 42, height: 42, borderRadius: raio.sm, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  rotuloLoja: { color: cores.textoSuave, fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  nomeLoja: { color: cores.texto, fontWeight: '800', fontSize: fonte.normal },
  localLoja: { color: cores.textoSuave, fontSize: fonte.pequena, marginTop: 1 },
  estadoLoja: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 6, borderRadius: raio.pilula, backgroundColor: cores.sucessoClaro },
  estadoFechada: { backgroundColor: cores.fundoSecundario },
  ponto: { width: 7, height: 7, borderRadius: 4, backgroundColor: cores.sucesso },
  pontoFechado: { backgroundColor: cores.textoSuave },
  estadoTexto: { color: cores.sucesso, fontSize: 10, fontWeight: '800' },
  estadoTextoFechado: { color: cores.textoSuave },
  produtoTopo: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 18, marginTop: 18 },
  nome: { flex: 1, color: cores.texto, fontSize: fonte.titulo + 1, fontWeight: '900' },
  coracao: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda },
  preco: { color: cores.azul, fontSize: fonte.titulo + 1, fontWeight: '900', marginHorizontal: 18, marginTop: 8 },
  situacao: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 18, marginTop: 5 },
  situacaoTexto: { color: cores.sucesso, fontSize: fonte.pequena + 1, fontWeight: '700' },
  avisoFrete: { flexDirection: 'row', gap: 8, alignItems: 'center', marginHorizontal: 18, marginTop: 10, padding: 11, borderRadius: raio.md, backgroundColor: cores.azulClaro },
  avisoFreteTexto: { flex: 1, color: cores.azul, lineHeight: 19, fontSize: fonte.pequena + 1 },
  freteOpcao: { paddingVertical: 10, borderTopWidth: 1, borderColor: cores.borda, gap: 3 },
  freteTitulo: { color: cores.texto, fontWeight: '800' },
  freteValor: { color: cores.azul, fontWeight: '700' },
  estoque: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginHorizontal: 18, marginTop: 4 },
  erro: { color: cores.erro, marginHorizontal: 18, marginTop: 8 },
  bloco: { marginTop: 16, marginHorizontal: 16, padding: 15, borderRadius: raio.md, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda },
  secao: { color: cores.texto, fontSize: fonte.media, fontWeight: '800' },
  descricao: { color: cores.textoSuave, lineHeight: 21, fontSize: fonte.normal, marginTop: 6 },
  opcoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 11 },
  opcao: { ...vidro.claro, minWidth: 56, minHeight: 42, paddingHorizontal: 13, borderRadius: raio.sm, alignItems: 'center', justifyContent: 'center' },
  opcaoAtiva: vidro.primario,
  opcaoEsgotada: { opacity: 0.4 },
  opcaoTexto: { color: cores.texto, fontWeight: '700' },
  opcaoTextoAtivo: { color: cores.branco },
  maisDaLoja: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, padding: 15, marginTop: 12, borderRadius: raio.md, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda },
  maisDaLojaTexto: { color: cores.azulEletrico, fontWeight: '800' },
  rodape: { ...vidro.rodape, padding: 12, paddingHorizontal: 16, gap: 10 },
  rodapeTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  precoRodape: { color: cores.azul, fontWeight: '900', fontSize: fonte.media + 1 },
  botoes: { flexDirection: 'row', gap: 9 },
  indisponivel: { textAlign: 'center', color: cores.textoSuave, paddingVertical: 10 },
});
