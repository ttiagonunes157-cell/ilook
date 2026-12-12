import { useCallback, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { formatarReais, type StatusPedido } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { atualizarMinhaLoja, criarPedidoTeste, meusProdutos, mensagemDeErro, minhaLoja, mudarStatusPedido } from '../../src/api';
import type { MinhaLoja, PedidoDaLoja } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { Carregando } from '../../src/componentes/Carregando';
import { useSessao } from '../../src/estado/sessao';

/**
 * Pedido teste guiado, como no gestor de pedidos do iFood:
 * conferir o estoque → receber o pedido teste → aceitar → separar → pronto → despachar → loja ativada.
 */
const PASSOS: { status: StatusPedido; titulo: string; explicacao: string; acao: string; para: StatusPedido }[] = [
  {
    status: 'PAGO',
    titulo: 'Chegou um pedido',
    explicacao: 'É assim que um pedido novo aparece: já pago e esperando você. Confira os itens, a taxa de entrega e o total. Aceite logo: recusar ou cancelar pedidos prejudica a loja.',
    acao: 'Aceitar pedido',
    para: 'ACEITO',
  },
  {
    status: 'ACEITO',
    titulo: 'Pedido aceito',
    explicacao: 'O cliente já vê que a loja aceitou. Agora separe os produtos.',
    acao: 'Começar a separar',
    para: 'EM_PREPARO',
  },
  {
    status: 'EM_PREPARO',
    titulo: 'Separando',
    explicacao: 'Quando estiver tudo embalado e pronto para sair, avise.',
    acao: 'Pedido pronto',
    para: 'PRONTO',
  },
  {
    status: 'PRONTO',
    titulo: 'Pronto para despachar',
    explicacao: 'Ao despachar, o Ilook chama um entregador para buscar o pedido. No pedido teste ninguém vem: o teste termina aqui.',
    acao: 'Despachar pedido',
    para: 'BUSCANDO_ENTREGADOR',
  },
];

export default function PedidoTeste() {
  const { recarregar: recarregarSessao } = useSessao();
  const [loja, setLoja] = useState<MinhaLoja | null>(null);
  const [produtosAtivos, setProdutosAtivos] = useState<number | null>(null);
  const [semFoto, setSemFoto] = useState(0);
  const [pedido, setPedido] = useState<PedidoDaLoja | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useFocusEffect(
    useCallback(() => {
      minhaLoja().then(setLoja, (e) => setErro(mensagemDeErro(e)));
      meusProdutos().then((ps) => {
        const ativos = ps.filter((p) => p.disponivel);
        setProdutosAtivos(ativos.length);
        setSemFoto(ativos.filter((p) => !p.fotoUrl).length);
      }, (e) => setErro(mensagemDeErro(e)));
    }, []),
  );

  if (!loja || produtosAtivos === null) return erro ? <Text style={estilos.erroTela}>{erro}</Text> : <Carregando />;

  async function executar(fn: () => Promise<void>) {
    setErro('');
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  const receber = () => executar(async () => setPedido(await criarPedidoTeste()));
  const avancar = (para: StatusPedido) =>
    executar(async () => {
      const p = await mudarStatusPedido(pedido!.id, para);
      setPedido(p);
      if (p.status === 'ENTREGUE') {
        setLoja(await minhaLoja());
        recarregarSessao().catch(() => {});
      }
    });
  const abrir = () =>
    executar(async () => {
      await atualizarMinhaLoja({ aberta: true });
      recarregarSessao().catch(() => {});
      router.replace('/lojista');
    });

  const passo = pedido ? PASSOS.find((p) => p.status === pedido.status) : undefined;
  const concluido = pedido?.status === 'ENTREGUE' || (!pedido && loja.ativada);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundo }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      {loja.situacao !== 'APROVADA' ? (
        <Cartao titulo="Pedido teste">
          <Text style={estilos.texto}>O pedido teste fica disponível quando a loja for aprovada.</Text>
        </Cartao>
      ) : concluido ? (
        <Cartao titulo="Pedido teste concluído ✓">
          <Text style={estilos.texto}>Sua loja está ativada. Agora é só abrir para os clientes começarem a pedir.</Text>
          {!loja.aberta && <Botao titulo="Abrir a loja agora" aoTocar={abrir} carregando={ocupado} />}
          {pedido && <Botao titulo="Fazer outro pedido teste" variante="texto" aoTocar={() => setPedido(null)} />}
          {!pedido && <Botao titulo="Treinar de novo com um pedido teste" variante="secundario" aoTocar={receber} carregando={ocupado} />}
        </Cartao>
      ) : !pedido ? (
        <>
          <Cartao titulo="1. Confira o estoque">
            <Text style={estilos.texto}>
              Antes de abrir, veja se os produtos estão ativos. Produto pausado não aparece para o cliente.
            </Text>
            <Text style={[estilos.texto, { fontWeight: '700', color: produtosAtivos ? cores.sucesso : cores.erro }]}>
              {produtosAtivos ? `${produtosAtivos} produto(s) ativo(s)` : 'Nenhum produto ativo'}
            </Text>
            {semFoto > 0 && (
              <Text style={estilos.texto}>
                {semFoto} sem foto. Dica: fotos com fundo claro e no mesmo padrão deixam a loja mais bonita e vendem mais.
              </Text>
            )}
            <Botao titulo="Ver produtos" variante="secundario" aoTocar={() => router.push('/lojista/produtos')} />
          </Cartao>
          <Cartao titulo="2. Receba o pedido teste">
            <Text style={estilos.texto}>Um pedido de mentira vai chegar como um pedido de verdade. Ninguém é cobrado e nada é entregue.</Text>
            <Botao titulo="Receber pedido teste" aoTocar={receber} desativado={!produtosAtivos} carregando={ocupado} />
          </Cartao>
        </>
      ) : (
        <>
          <View style={estilos.pedido}>
            <Text style={estilos.faixa}>PEDIDO TESTE — NÃO ENTREGAR</Text>
            <Text style={estilos.numero}>Pedido nº {pedido.numero}</Text>
            {pedido.itens.map((i, n) => (
              <View key={n} style={estilos.linha}>
                <Text style={estilos.item}>
                  {i.quantidade}× {i.nome}
                  {i.variacao ? ` (${i.variacao})` : ''}
                </Text>
                <Text style={estilos.item}>{formatarReais(i.precoCentavos * i.quantidade)}</Text>
              </View>
            ))}
            <View style={estilos.linha}>
              <Text style={estilos.suave}>Taxa de entrega</Text>
              <Text style={estilos.suave}>{formatarReais(pedido.taxaEntregaCentavos)}</Text>
            </View>
            <View style={estilos.linha}>
              <Text style={estilos.total}>Total (valor simbólico)</Text>
              <Text style={estilos.total}>{formatarReais(pedido.totalCentavos)}</Text>
            </View>
            <Text style={estilos.suave}>
              Entregar em: {pedido.endereco.logradouro}, {pedido.endereco.numero} — {pedido.endereco.complemento}
            </Text>
          </View>
          {passo && (
            <Cartao titulo={passo.titulo}>
              <Text style={estilos.texto}>{passo.explicacao}</Text>
              <Botao titulo={passo.acao} aoTocar={() => avancar(passo.para)} carregando={ocupado} />
            </Cartao>
          )}
          {(pedido.status === 'RECUSADO' || pedido.status === 'CANCELADO') && (
            <Cartao titulo="Pedido teste recusado">
              <Text style={estilos.texto}>Tudo bem, é só um teste. Faça de novo até despachar.</Text>
              <Botao titulo="Receber outro pedido teste" aoTocar={receber} carregando={ocupado} />
            </Cartao>
          )}
        </>
      )}
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
    </ScrollView>
  );
}

function Cartao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View style={estilos.cartao}>
      <Text style={estilos.titulo}>{titulo}</Text>
      {children}
    </View>
  );
}

const estilos = StyleSheet.create({
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, gap: 10, borderWidth: 1, borderColor: cores.borda },
  titulo: { fontSize: fonte.media + 1, fontWeight: '800', color: cores.texto },
  texto: { color: cores.textoSuave, lineHeight: 20 },
  pedido: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, gap: 6, borderWidth: 2, borderColor: cores.azul },
  faixa: { alignSelf: 'flex-start', backgroundColor: cores.alertaClaro, color: '#8a5a00', fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: raio.sm, overflow: 'hidden' },
  numero: { fontSize: fonte.media, fontWeight: '800', color: cores.texto },
  linha: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  item: { color: cores.texto, flexShrink: 1 },
  suave: { color: cores.textoSuave },
  total: { fontWeight: '800', color: cores.texto },
  erro: { color: cores.erro, textAlign: 'center' },
  erroTela: { color: cores.erro, margin: 24, textAlign: 'center' },
});
