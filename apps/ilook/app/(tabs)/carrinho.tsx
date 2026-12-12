import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { obterLoja } from '../../src/api';
import type { Loja } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { Foto } from '../../src/componentes/Foto';
import { Quantidade } from '../../src/componentes/Quantidade';
import { Pulsar, Surgir } from '../../src/animacao';
import { useCarrinho } from '../../src/estado/carrinho';
import { useSessao } from '../../src/estado/sessao';

export default function Carrinho() {
  const carrinho = useCarrinho();
  const { usuario } = useSessao();
  const [loja, setLoja] = useState<Loja | null>(null);

  useEffect(() => {
    let ativo = true;
    if (carrinho.lojaId) obterLoja(carrinho.lojaId).then((d) => { if (ativo) setLoja(d.loja); }, () => { if (ativo) setLoja(null); });
    else setLoja(null);
    return () => { ativo = false; };
  }, [carrinho.lojaId]);

  function continuar() {
    if (usuario) router.push('/checkout');
    else router.push({ pathname: '/entrar', params: { voltar: '/checkout' } });
  }

  if (!carrinho.itens.length) return (
    <View style={estilos.vazio}>
      <View style={estilos.vazioIcone}><Ionicons name="bag-handle-outline" size={34} color={cores.azulEletrico} /></View>
      <Text style={estilos.tituloVazio}>Seu carrinho está vazio</Text>
      <Text style={estilos.textoVazio}>Explore as lojas e adicione os produtos que você gostou.</Text>
      <Botao titulo="Explorar lojas" aoTocar={() => router.navigate('/')} estilo={{ alignSelf: 'stretch', marginTop: 8 }} />
    </View>
  );

  const taxaFixa = loja && !loja.taxaEntregaAPartirDe ? loja.taxaEntregaCentavos : null;
  const totalConhecido = taxaFixa == null ? null : carrinho.subtotalCentavos + taxaFixa;

  return (
    <View style={estilos.tela}>
      <ScrollView contentContainerStyle={estilos.conteudo} showsVerticalScrollIndicator={false}>
        <Text style={estilos.titulo}>Meu carrinho</Text>
        <Text style={estilos.contagem}>{carrinho.quantidadeTotal} {carrinho.quantidadeTotal === 1 ? 'item' : 'itens'}</Text>

        <View style={estilos.lojaCard}>
          <View style={estilos.lojaIcone}><Ionicons name="storefront-outline" size={20} color={cores.azulEletrico} /></View>
          <View style={{ flex: 1 }}>
            <Text style={estilos.rotuloPequeno}>VENDIDO E ENVIADO POR</Text>
            <Text style={estilos.lojaNome}>{carrinho.lojaNome}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={cores.textoSuave} />
        </View>

        {carrinho.itens.map((item, i) => (
          <Surgir key={`${item.produto.id}-${item.variacao ?? ''}-${i}`} ordem={i} estilo={estilos.itemCard}>
            <Foto caminho={item.produto.fotoUrl} rotulo={item.produto.nome} estilo={estilos.foto} />
            <View style={estilos.detalhes}>
              <Text style={estilos.nomeProduto}>{item.produto.nome}</Text>
              {!!item.variacao && <Text style={estilos.info}>Opção: {item.variacao}</Text>}
              {!!item.observacao && <Text numberOfLines={2} style={estilos.info}>Observação: {item.observacao}</Text>}
              <Text style={estilos.preco}>{formatarReais(item.produto.precoCentavos * item.quantidade)}</Text>
              <Text style={estilos.precoUnitario}>{formatarReais(item.produto.precoCentavos)} cada</Text>
              <View style={estilos.controles}>
                <Quantidade valor={item.quantidade} minimo={0} aoMudar={(n) => carrinho.alterarQuantidade(i, n)} />
                <Text style={estilos.removerAjuda}>Use − para remover</Text>
              </View>
            </View>
          </Surgir>
        ))}

        <View style={estilos.cupomCard}>
          <View style={estilos.cupomIcone}><Ionicons name="pricetag-outline" size={20} color={cores.azulEletrico} /></View>
          <View style={{ flex: 1 }}>
            <Text style={estilos.cupomTitulo}>Tem um cupom?</Text>
            <Text style={estilos.info}>Insira e valide seu código na próxima etapa.</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={cores.textoSuave} />
        </View>

        <View style={estilos.resumo}>
          <Text style={estilos.resumoTitulo}>Resumo do pedido</Text>
          <Linha rotulo="Produtos" valor={formatarReais(carrinho.subtotalCentavos)} />
          <Linha rotulo="Entrega" valor={loja ? (taxaFixa == null ? 'Calculada no checkout' : formatarReais(taxaFixa)) : 'Consultando'} />
          <View style={estilos.divisor} />
          {totalConhecido == null ? (
            <View style={estilos.linha}><Text style={estilos.totalRotulo}>Total</Text><Text style={[estilos.totalValor, estilos.totalEstimado]}>Calculado no checkout</Text></View>
          ) : <Pulsar chave={totalConhecido}><Linha rotulo="Total" valor={formatarReais(totalConhecido)} forte /></Pulsar>}
          {!!loja?.taxaEntregaAPartirDe && <Text style={estilos.info}>O frete depende do endereço de entrega e será confirmado antes do pagamento.</Text>}
        </View>
        <Botao titulo="Esvaziar carrinho" variante="texto" aoTocar={carrinho.limpar} estilo={{ alignSelf: 'center', marginTop: 4 }} />
      </ScrollView>
      <View style={estilos.rodape}>
        <Botao titulo="Continuar para entrega e pagamento" aoTocar={continuar} desativado={!loja?.aberta} />
        {loja && !loja.aberta && <Text style={estilos.fechada}>A loja fechou. Você poderá finalizar quando ela estiver aberta.</Text>}
      </View>
    </View>
  );
}

function Linha({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return <View style={estilos.linha}><Text style={[estilos.rotulo, forte && estilos.totalRotulo]}>{rotulo}</Text><Text style={[estilos.valor, forte && estilos.totalValor]}>{valor}</Text></View>;
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, paddingBottom: 20 },
  titulo: { fontSize: fonte.titulo + 2, fontWeight: '900', color: cores.texto },
  contagem: { color: cores.textoSuave, fontSize: fonte.normal, marginTop: 3, marginBottom: 16 },
  lojaCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, backgroundColor: cores.branco, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, marginBottom: 10 },
  lojaIcone: { width: 42, height: 42, borderRadius: raio.sm, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  rotuloPequeno: { color: cores.textoSuave, fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  lojaNome: { color: cores.texto, fontWeight: '800', marginTop: 2 },
  itemCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: cores.branco, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, padding: 12, marginBottom: 9 },
  foto: { width: 88, height: 104, borderRadius: raio.sm },
  detalhes: { flex: 1 },
  nomeProduto: { fontSize: fonte.normal, lineHeight: 20, fontWeight: '700', color: cores.texto },
  info: { fontSize: fonte.pequena + 1, lineHeight: 18, color: cores.textoSuave, marginTop: 3 },
  preco: { color: cores.azul, fontSize: fonte.media, fontWeight: '900', marginTop: 8 },
  precoUnitario: { fontSize: fonte.pequena, color: cores.textoSuave, marginTop: 1 },
  controles: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 9 },
  removerAjuda: { color: cores.textoSuave, fontSize: 11 },
  cupomCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 13, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, marginTop: 2, marginBottom: 12 },
  cupomIcone: { width: 40, height: 40, borderRadius: 20, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  cupomTitulo: { color: cores.texto, fontWeight: '800' },
  resumo: { padding: 15, backgroundColor: cores.branco, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda },
  resumoTitulo: { color: cores.texto, fontSize: fonte.media, fontWeight: '800', marginBottom: 8 },
  linha: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 5 },
  rotulo: { color: cores.textoSuave, fontSize: fonte.normal },
  valor: { color: cores.texto, fontSize: fonte.normal, fontWeight: '600' },
  divisor: { height: 1, backgroundColor: cores.borda, marginVertical: 7 },
  totalRotulo: { color: cores.texto, fontSize: fonte.media, fontWeight: '800' },
  totalValor: { color: cores.azul, fontSize: fonte.media, fontWeight: '900' },
  totalEstimado: { fontSize: fonte.pequena + 1, textAlign: 'right', flexShrink: 1 },
  rodape: { padding: 12, paddingHorizontal: 16, backgroundColor: cores.branco, borderTopWidth: 1, borderTopColor: cores.borda },
  fechada: { color: cores.erro, fontSize: fonte.pequena + 1, textAlign: 'center', marginTop: 6 },
  vazio: { flex: 1, padding: 28, justifyContent: 'center', alignItems: 'center', backgroundColor: cores.fundo, gap: 10 },
  vazioIcone: { width: 76, height: 76, borderRadius: 38, backgroundColor: cores.azulClaro, justifyContent: 'center', alignItems: 'center' },
  tituloVazio: { fontSize: fonte.titulo, fontWeight: '900', color: cores.texto, textAlign: 'center' },
  textoVazio: { color: cores.textoSuave, textAlign: 'center', lineHeight: 22, marginBottom: 4 },
});
