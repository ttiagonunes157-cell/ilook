import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { alternarFavorito, meusFavoritos, obterLoja } from '../../src/api';
import { tocarSom } from '../../src/sons';
import type { Produto } from '../../src/api/tipos';
import { Etiqueta } from '../../src/componentes/AvisoDev';
import { LogoLoja } from '../../src/componentes/CartaoLoja';
import { Foto } from '../../src/componentes/Foto';
import { ErroCarregar } from '../../src/componentes/Carregando';
import { Esqueleto, ListaEsqueleto, Pulsar, Surgir, Tocavel } from '../../src/animacao';
import { usarDados } from '../../src/usarDados';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { useCarrinho } from '../../src/estado/carrinho';
import { useSessao } from '../../src/estado/sessao';
import { useLocalizacao } from '../../src/estado/localizacao';
import { Botao } from '../../src/componentes/Botao';

export default function TelaLoja() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const carrinho = useCarrinho();
  const { usuario } = useSessao();
  const { preferencia } = useLocalizacao();
  const [favorita,setFavorita]=useState(false);
  const [pendente, setPendente] = useState<Produto | null>(null);
  // Produto que acabou de entrar no carrinho: o "+" vira "✓" por um instante.
  const [adicionado, setAdicionado] = useState<string | null>(null);
  useEffect(() => {
    if (!adicionado) return;
    const t = setTimeout(() => setAdicionado(null), 900);
    return () => clearTimeout(t);
  }, [adicionado]);
  const { dados, erro, carregando, recarregar } = usarDados(() => obterLoja(id), [id]);
  useEffect(()=>{if(!usuario)return;meusFavoritos().then((fs)=>setFavorita(fs.some((f)=>f.tipo==='LOJA'&&f.id===id))).catch(()=>{});},[usuario?.id,id]);

  if (carregando && !dados) {
    return (
      <View style={{ paddingTop: 16 }}>
        <View style={[estilos.cabecalho, { marginBottom: 8 }]}>
          <Esqueleto largura={64} altura={64} arredondado={16} />
          <View style={{ flex: 1, gap: 8 }}>
            <Esqueleto largura="55%" altura={20} />
            <Esqueleto largura="80%" altura={12} />
          </View>
        </View>
        <ListaEsqueleto comFoto={false} />
      </View>
    );
  }
  if (!dados) return <ErroCarregar mensagem={erro || 'Loja não encontrada.'} tentar={recarregar} />;
  const { loja, produtos, avaliacoes, cupons } = dados;
  const abertaAgora=loja.abertaAgora??loja.aberta;
  const atendeCidade = !preferencia || !loja.municipioIbge || loja.municipioIbge === preferencia.municipio.codigo;

  function adicionarRapido(produto: Produto) {
    if (!loja || !atendeCidade) return;
    if (produto.variacoes?.length) return router.push(`/produto/${produto.id}`);
    if (carrinho.adicionar({ produto, quantidade: 1 }, loja.nome) === 'OUTRA_LOJA') setPendente(produto);
    else setAdicionado(produto.id);
  }

  const doCarrinho = carrinho.lojaId === loja.id && carrinho.itens.length > 0;

  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
      <Stack.Screen options={{ title: loja.nome }} />
      <ScrollView contentContainerStyle={{ paddingBottom: doCarrinho ? 96 : 32 }}>
        {!!loja.capaUrl && <Foto caminho={loja.capaUrl} rotulo={`Capa de ${loja.nome}`} estilo={estilos.capa} />}
        <View style={estilos.cabecalho}>
          <LogoLoja loja={loja} tamanho={64} />
          <View style={{ flex: 1 }}>
            <Text style={estilos.nome}>{loja.nome}</Text>
            <Text style={estilos.info}>{loja.descricao}</Text>
            <Text style={estilos.info}>
              {loja.bairro} · entrega {loja.taxaEntregaAPartirDe ? 'a partir de ' : ''}
              {formatarReais(loja.taxaEntregaCentavos)} · {loja.tempoMinutos[0]}–{loja.tempoMinutos[1]} min
            </Text>
            {!!loja.notaMedia && <Text style={estilos.info}>★ {loja.notaMedia.toFixed(1)} · {loja.totalAvaliacoes} avaliações</Text>}
            {loja.ficticia && <Etiqueta texto="Loja fictícia (teste)" />}
          </View>
        </View>
        <View style={estilos.acoes}>
          {usuario && <Botao titulo={favorita?'♥ Favorita':'♡ Favoritar loja'} variante="secundario" aoTocar={async()=>{const r=await alternarFavorito('LOJA',loja.id);setFavorita(r.favorito);if(r.favorito)void tocarSom('cli_favorito');}} estilo={{flex:1}}/>}
          {!!loja.retiradaHabilitada && <Text style={estilos.etiqueta}>Retirada disponível</Text>}
        </View>
        {!abertaAgora && <Text style={estilos.fechada}>Loja fechada agora. Confira o horário antes de voltar.</Text>}
        {!atendeCidade && <Text style={estilos.fechada}>A loja fica em outra cidade. O iLook ainda não calcula envio interestadual para este destino.</Text>}
        {!!cupons?.length && <View style={estilos.cupons}><Text style={estilos.secao}>Cupons disponíveis</Text>{cupons.slice(0,4).map((c:any)=><Text key={c.codigo} style={estilos.info}>{c.codigo} · {c.tipo==='PERCENTUAL'?`${c.valor}% off`:`R$ ${(c.valor/100).toFixed(2).replace('.',',')} off`}</Text>)}</View>}
        {!!avaliacoes?.itens?.length && <View style={estilos.cupons}><Text style={estilos.secao}>Avaliações recentes · ★ {avaliacoes.media}</Text>{avaliacoes.itens.slice(0,3).map((a:any,i:number)=><Text key={i} style={estilos.info}>★ {a.nota} · {a.cliente}{a.comentario?` — ${a.comentario}`:''}</Text>)}</View>}

        <Text style={estilos.secao}>Produtos</Text>
        {produtos.map((p, i) => (
          <Surgir key={p.id} ordem={i}>
          <View style={[estilos.produto, !p.disponivel && { opacity: 0.5 }]}>
          <Tocavel
            accessibilityRole="button"
            accessibilityLabel={`${p.nome}, ${formatarReais(p.precoCentavos)}`}
            onPress={() => router.push(`/produto/${p.id}`)}
            escala={0.985}
            estilo={estilos.produtoConteudo}
          >
            <View style={{ flex: 1 }}>
              <Text style={estilos.produtoNome}>{p.nome}</Text>
              <Text style={estilos.info}>{p.disponivel ? p.descricao : 'Indisponível no momento'}</Text>
              <Text style={estilos.preco}>{formatarReais(p.precoCentavos)}</Text>
            </View>
            {!!p.fotoUrl && <Foto caminho={p.fotoUrl} rotulo={p.nome} estilo={estilos.foto} />}
          </Tocavel>
            {p.disponivel && abertaAgora && atendeCidade && (
              <Tocavel
                accessibilityRole="button"
                accessibilityLabel={`Adicionar ${p.nome}`}
                onPress={() => adicionarRapido(p)}
                escala={0.88}
                estilo={[estilos.mais, adicionado === p.id && vidro.disponivel]}
              >
                <Text style={estilos.maisTexto}>{adicionado === p.id ? '✓' : '+'}</Text>
              </Tocavel>
            )}
          </View>
          </Surgir>
        ))}
      </ScrollView>

      {doCarrinho && (
        <Surgir estilo={estilos.barraPosicao} deslocamento={24}>
          <Tocavel accessibilityRole="button" onPress={() => router.push('/carrinho')} estilo={estilos.barra} escala={0.98}>
            <Pulsar chave={carrinho.quantidadeTotal}>
              <Text style={estilos.barraTexto}>Ver carrinho · {carrinho.quantidadeTotal}</Text>
            </Pulsar>
            <Text style={estilos.barraTexto}>{formatarReais(carrinho.subtotalCentavos)}</Text>
          </Tocavel>
        </Surgir>
      )}

      <Confirmacao
        visivel={!!pendente}
        titulo="Seu carrinho tem itens de outra loja"
        mensagem={`No Ilook cada pedido é de uma loja só. Esvaziar o carrinho de ${carrinho.lojaNome ?? 'outra loja'} e começar com ${loja.nome}?`}
        confirmar="Esvaziar e adicionar"
        perigo
        aoCancelar={() => setPendente(null)}
        aoConfirmar={() => {
          if (pendente) carrinho.recomecarCom({ produto: pendente, quantidade: 1 }, loja.nome);
          setPendente(null);
        }}
      />
    </View>
  );
}

const estilos = StyleSheet.create({
  capa: { width: '100%', aspectRatio: 16 / 9, maxHeight: 240 },
  foto: { width: 76, height: 76, borderRadius: raio.md },
  cabecalho: { flexDirection: 'row', gap: 14, padding: 16, backgroundColor: cores.branco, borderBottomWidth: 1, borderBottomColor: cores.borda },
  acoes: { flexDirection:'row', gap:8, alignItems:'center', paddingHorizontal:16, paddingTop:12 },
  etiqueta: { padding:10, color:cores.azulEscuro, backgroundColor:cores.azulClaro, borderRadius:raio.md, fontWeight:'700' },
  cupons: { backgroundColor:cores.branco, padding:14, margin:16, marginBottom:0, borderRadius:raio.md, gap:5, borderWidth:1, borderColor:cores.borda },
  nome: { fontSize: fonte.titulo, fontWeight: '800', color: cores.texto },
  info: { fontSize: fonte.pequena + 1, color: cores.textoSuave, marginTop: 3 },
  fechada: { margin: 16, marginBottom: 0, padding: 12, borderRadius: raio.md, backgroundColor: cores.erroClaro, color: cores.erro },
  secao: { fontSize: fonte.media, fontWeight: '700', color: cores.texto, margin: 16, marginBottom: 8 },
  produto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: cores.branco,
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 14,
    borderRadius: raio.md,
    borderWidth: 1,
    borderColor: cores.borda,
  },
  produtoConteudo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  produtoNome: { fontSize: fonte.normal + 1, fontWeight: '600', color: cores.texto },
  preco: { fontSize: fonte.normal, fontWeight: '700', color: cores.azulEscuro, marginTop: 6 },
  mais: { ...vidro.escuro, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  maisTexto: { color: cores.branco, fontSize: 24, fontWeight: '700', marginTop: -2 },
  barraPosicao: { position: 'absolute', left: 16, right: 16, bottom: 16 },
  barra: {
    ...vidro.escuro,
    borderRadius: raio.pilula,
    height: 54,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  barraTexto: { color: cores.branco, fontWeight: '700', fontSize: fonte.normal },
});
