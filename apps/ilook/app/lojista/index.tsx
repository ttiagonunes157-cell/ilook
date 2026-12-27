import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { atualizarMinhaLoja, iniciarAssinatura, mensagemDeErro, minhaLoja, mudarStatusPedido, pedidosDaLoja, relatorioLoja } from '../../src/api';
import { TEXTO_PUSH } from '../../src/avisos';
import { useAlertaPedidos } from '../../src/estado/alertaPedidos';
import type { MinhaLoja, PedidoDaLoja } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { useRecursos } from '../../src/recursos';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { Foto } from '../../src/componentes/Foto';
import { useSessao } from '../../src/estado/sessao';
import { formatarReais, planoPorId } from '@ilook/shared';

function minutosDecorridos(iso: string): string {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'Agora';
  if (mins < 60) return `Há ${mins} min`;
  const horas = Math.floor(mins / 60);
  return `Há ${horas} h`;
}

/** Painel da loja dentro do app (modo lojista), alinhado à tela 11 do kit visual. */
export default function PainelDaLoja() {
  const recursos = useRecursos();
  const { usuario, carregando, recarregar: recarregarSessao } = useSessao();
  const [loja, setLoja] = useState<MinhaLoja | null>(null);
  const [vendasHoje, setVendasHoje] = useState<{ totalCentavos: number; pedidos: number }>({ totalCentavos: 0, pedidos: 0 });
  const [pendentesAceite, setPendentesAceite] = useState<PedidoDaLoja[]>([]);
  const { novos, push, testarSom, religarNotificacoes } = useAlertaPedidos();
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [mudando, setMudando] = useState(false);
  const [assinando, setAssinando] = useState(false);
  const [agindoPedido, setAgindoPedido] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const hoje = new Date().toISOString().slice(0, 10);
      const [l, rel, peds] = await Promise.all([
        minhaLoja(),
        relatorioLoja(hoje, hoje).catch(() => null),
        pedidosDaLoja().catch(() => [] as PedidoDaLoja[]),
      ]);
      setLoja(l);
      if (rel?.totais) {
        setVendasHoje({
          totalCentavos: Number(rel.totais.total_centavos ?? 0),
          pedidos: Number(rel.totais.pedidos ?? 0),
        });
      }
      setPendentesAceite(peds.filter((p) => p.status === 'PAGO' && !p.teste).slice(0, 3));
      setErro('');
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      carregar();
      const t = setInterval(carregar, 30000);
      return () => clearInterval(t);
    }, [carregar]),
  );

  if (carregando) return <Carregando />;
  if (!usuario) return <Redirect href="/entrar" />;
  if (!usuario.loja) return <Redirect href="/lojista/cadastro" />;
  if (!loja) return erro ? <ErroCarregar mensagem={erro} tentar={carregar} /> : <Carregando />;

  const membro = !!usuario.loja.membro;
  const verPedidos = !membro || usuario.loja.permissao === 'PEDIDOS' || usuario.loja.permissao === 'PEDIDOS_E_PRODUTOS';
  const verProdutos = !membro || usuario.loja.permissao === 'PRODUTOS' || usuario.loja.permissao === 'PEDIDOS_E_PRODUTOS';
  const abertaAgora = loja.abertaAgora ?? loja.aberta;

  async function alternarAberta(aberta: boolean) {
    setAviso('');
    setMudando(true);
    try {
      setLoja(await atualizarMinhaLoja({ aberta }));
      recarregarSessao().catch(() => {});
    } catch (e) {
      setAviso(mensagemDeErro(e));
    } finally {
      setMudando(false);
    }
  }

  async function assinar() {
    setAviso('');
    setAssinando(true);
    try {
      const assinatura = await iniciarAssinatura();
      if (assinatura.checkoutUrl) await Linking.openURL(assinatura.checkoutUrl);
      else setAviso('A mensalidade já está ativa.');
    } catch (e) {
      setAviso(mensagemDeErro(e));
    } finally {
      setAssinando(false);
    }
  }

  async function decidirPedido(pedidoId: string, para: 'ACEITO' | 'RECUSADO') {
    setAviso('');
    setAgindoPedido(pedidoId);
    try {
      await mudarStatusPedido(pedidoId, para);
      await carregar();
    } catch (e) {
      setAviso(mensagemDeErro(e));
    } finally {
      setAgindoPedido(null);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundoSecundario }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: novos ? 110 : 28 }}>
      <View style={estilos.cabecalho}>
        <View style={{ flex: 1 }}>
          <Text style={estilos.selo}>ILOOK PARA LOJAS</Text>
          <Text style={estilos.nomeLoja}>{loja.nome}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Ver notificações" onPress={() => router.push('/notificacoes')} style={estilos.botaoSino}>
          <Ionicons name="notifications-outline" size={21} color={cores.azul} />
        </Pressable>
      </View>

      <View style={estilos.barraStatus}>
        <View style={[estilos.pilulaStatus, abertaAgora ? estilos.pilulaAberta : estilos.pilulaFechada]}>
          <View style={[estilos.pontoStatus, { backgroundColor: abertaAgora ? cores.sucesso : cores.textoSuave }]} />
          <Text style={[estilos.pilulaStatusTexto, { color: abertaAgora ? cores.sucesso : cores.textoSuave }]}>
            {abertaAgora ? 'Loja aberta' : 'Loja fechada'}
          </Text>
        </View>
        {loja.ativada && !membro && (
          <Switch
            value={loja.aberta}
            onValueChange={alternarAberta}
            disabled={mudando || Object.keys(loja.horarios ?? {}).length > 0}
            trackColor={{ false: cores.borda, true: cores.azulEletrico }}
            thumbColor={cores.branco}
            accessibilityLabel="Alternar loja aberta"
          />
        )}
      </View>

      {!membro && (
        <Pressable accessibilityRole="button" onPress={() => router.push('/lojista/relatorios')} style={[estilos.heroCard, vidro.escuro]}>
          <Text style={estilos.heroRotulo}>Vendas de hoje</Text>
          <Text style={estilos.heroValor}>{formatarReais(vendasHoje.totalCentavos)}</Text>
          <View style={estilos.heroRodape}>
            <Text style={estilos.heroSub}>
              {vendasHoje.pedidos === 0 ? 'Nenhuma venda concluída hoje' : `${vendasHoje.pedidos} ${vendasHoje.pedidos === 1 ? 'pedido concluído' : 'pedidos concluídos'}`}
            </Text>
            <Text style={estilos.heroLink}>Ver relatório ↗</Text>
          </View>
        </Pressable>
      )}

      <View style={estilos.atalhosRapidos}>
        {verProdutos && <AtalhoRedondo icone="shirt-outline" titulo="Produtos" aoTocar={() => router.push('/lojista/produtos')} />}
        {!membro && (recursos.reservas || recursos.pendenciaLoja) && (
          <AtalhoRedondo icone="calendar-outline" titulo="Reservas" aoTocar={() => router.push('/lojista/reservas')} />
        )}
        {!membro && recursos.feed && <AtalhoRedondo icone="film-outline" titulo="Feed" aoTocar={() => router.push('/lojista/feed')} />}
        {!membro && <AtalhoRedondo icone="wallet-outline" titulo="Financeiro" aoTocar={() => router.push('/lojista/financeiro')} />}
        {verPedidos && <AtalhoRedondo icone="receipt-outline" titulo={novos ? `Pedidos (${novos})` : 'Pedidos'} destaque={novos > 0} aoTocar={() => router.push('/lojista/pedidos')} />}
      </View>

      {verPedidos && pendentesAceite.length > 0 && (
        <View style={{ gap: 10 }}>
          <View style={estilos.linhaSecao}>
            <Text style={estilos.tituloSecao}>Novos pedidos</Text>
            <Pressable accessibilityRole="button" onPress={() => router.push('/lojista/pedidos')}>
              <Text style={estilos.verTodos}>Ver todos</Text>
            </Pressable>
          </View>
          {pendentesAceite.map((p) => {
            const primeiro = p.itens[0];
            return (
              <View key={p.id} style={estilos.cartaoPedido}>
                <View style={estilos.linhaSecao}>
                  <Text style={estilos.numeroPedido}>Pedido #{p.numero}</Text>
                  <View style={estilos.seloTempo}>
                    <Ionicons name="time-outline" size={14} color={cores.azulEletrico} />
                    <Text style={estilos.seloTempoTexto}>{minutosDecorridos(p.criadoEm)}</Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Foto caminho={primeiro?.fotoUrl} rotulo={primeiro?.nome ?? 'Pedido'} estilo={estilos.fotoItem} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={estilos.nomeItem} numberOfLines={1}>{primeiro?.nome ?? 'Itens do pedido'}</Text>
                    <Text style={estilos.suave}>
                      {primeiro?.variacao ? `${primeiro.variacao} · ` : ''}
                      {(() => {
                        const qtd = p.itens.reduce((s, i) => s + i.quantidade, 0);
                        return qtd === 1 ? '1 peça' : `${qtd} peças`;
                      })()}
                    </Text>
                    <Text style={estilos.precoItem}>{formatarReais(p.totalCentavos)}</Text>
                  </View>
                </View>
                <View style={estilos.linhaSecao}>
                  <Text style={estilos.suave}>{p.tipoEntrega === 'RETIRADA' ? 'Retirada na loja' : 'Entrega local'}</Text>
                  <Text style={estilos.pagoTexto}>{p.pagamentoForma === 'CARTAO' ? 'Cartão confirmado' : 'Pix confirmado'}</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={agindoPedido === p.id}
                    onPress={() => void decidirPedido(p.id, 'RECUSADO')}
                    style={estilos.botaoRecusar}
                  >
                    <Text style={estilos.botaoRecusarTexto}>Recusar</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={agindoPedido === p.id}
                    onPress={() => void decidirPedido(p.id, 'ACEITO')}
                    style={estilos.botaoAceitar}
                  >
                    <Ionicons name="checkmark" size={17} color={cores.branco} />
                    <Text style={estilos.botaoAceitarTexto}>{agindoPedido === p.id ? 'Salvando…' : 'Aceitar pedido'}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {loja.situacao === 'EM_ANALISE' && (
        <View style={estilos.cartao}>
          <Text style={estilos.titulo}>Cadastro em análise</Text>
          <Text style={estilos.texto}>
            A equipe do iLook está conferindo o {loja.tipoDocumento}, o responsável e a conta de recebimento. Enquanto isso, você já pode cadastrar seus produtos.
          </Text>
          <Botao titulo="Cadastrar produtos" variante="secundario" aoTocar={() => router.push('/lojista/produtos')} />
        </View>
      )}

      {loja.situacao === 'REPROVADA' && (
        <View style={[estilos.cartao, { borderColor: cores.erro }]}>
          <Text style={[estilos.titulo, { color: cores.erro }]}>Cadastro não aprovado</Text>
          <Text style={estilos.texto}>Motivo: {loja.motivoReprovacao}</Text>
        </View>
      )}

      {loja.situacao === 'APROVADA' && !loja.ativada && (
        <View style={estilos.cartao}>
          <Text style={estilos.titulo}>Loja aprovada! Falta ativar</Text>
          <Text style={estilos.texto}>
            Antes de abrir, faça o pedido teste: ele mostra como os pedidos chegam e como aceitar, separar e despachar. Ninguém é cobrado e nada é entregue.
          </Text>
          <Botao titulo="Fazer o pedido teste" aoTocar={() => router.push('/lojista/pedido-teste')} />
        </View>
      )}

      {!membro && loja.situacao === 'APROVADA' && (loja.assinaturaStatus !== 'ATIVA' || !loja.assinaturaTemRecorrencia) && (
        <View style={[estilos.cartao, { borderColor: cores.alerta }]}>
          <Text style={estilos.titulo}>
            {loja.assinaturaStatus === 'EM_TOLERANCIA'
              ? 'Mensalidade pendente'
              : loja.assinaturaStatus === 'SUSPENSA'
                ? 'Loja pausada por falta de pagamento'
                : 'Ative a mensalidade do plano'}
          </Text>
          <Text style={estilos.texto}>
            Plano {planoPorId(loja.plano).nome}: {formatarReais(planoPorId(loja.plano).mensalidadeCentavos)}/mês, sem teste grátis. O Mercado Pago cobra após sua autorização.
            {loja.assinaturaGraceAte ? ` Regularize até ${loja.assinaturaGraceAte.slice(0, 10).split('-').reverse().join('/')}.` : ''}
          </Text>
          <Botao
            titulo={loja.assinaturaStatus === 'EM_TOLERANCIA' ? 'Abrir cobrança' : loja.assinaturaStatus === 'ATIVA' ? 'Aderir à cobrança recorrente' : 'Assinar plano'}
            aoTocar={assinar}
            carregando={assinando}
          />
        </View>
      )}

      {!membro && loja.situacao === 'APROVADA' && loja.recebimento.tipo === 'PIX' && !loja.pixValidado && (
        <View style={estilos.cartao}>
          <Text style={estilos.titulo}>Conferência da chave Pix</Text>
          <Text style={estilos.texto}>Os repasses ficam na fila até a equipe conferir a chave e o titular. Você pode atualizar a chave em “Fotos e entrega”.</Text>
        </View>
      )}

      {!!aviso && <Text style={estilos.erro}>{aviso}</Text>}

      {loja.ativada && (
        <View style={estilos.cartao}>
          <Text style={estilos.titulo}>Aviso de pedido novo</Text>
          <Text style={estilos.texto}>Com o app aberto, ele toca e vibra a cada 15 segundos enquanto houver pedido esperando você aceitar.</Text>
          {push && (
            <Text style={[estilos.texto, { color: push.situacao === 'ligado' ? cores.sucesso : cores.texto }]}>
              {TEXTO_PUSH[push.situacao]}
              {push.erro ? ` (${push.erro})` : ''}
            </Text>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Botao titulo="Testar o som" variante="secundario" aoTocar={testarSom} estilo={{ flexGrow: 1 }} />
            {(push?.situacao === 'negado' || push?.situacao === 'erro') && (
              <Botao titulo="Ligar notificação" variante="secundario" aoTocar={religarNotificacoes} estilo={{ flexGrow: 1 }} />
            )}
          </View>
        </View>
      )}

      <Text style={estilos.tituloSecao}>Gestão da loja</Text>
      <View style={estilos.grade}>
        {!membro && <Atalho icone="images" titulo="Fotos e entrega" aoTocar={() => router.push('/lojista/configuracoes')} />}
        {!membro && <Atalho icone="school" titulo="Pedido teste" aoTocar={() => router.push('/lojista/pedido-teste')} />}
        {!membro && <Atalho icone="ticket" titulo="Cupons" aoTocar={() => router.push('/lojista/cupons')} />}
        {verPedidos && <Atalho icone="repeat" titulo="Trocas e devoluções" aoTocar={() => router.push('/lojista/pos-venda')} />}
        {!membro && <Atalho icone="stats-chart" titulo="Relatórios" aoTocar={() => router.push('/lojista/relatorios')} />}
        {!membro && <Atalho icone="people" titulo="Funcionários" aoTocar={() => router.push('/lojista/equipe')} />}
      </View>
    </ScrollView>
  );
}

function AtalhoRedondo(p: { icone: keyof typeof Ionicons.glyphMap; titulo: string; aoTocar: () => void; destaque?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={p.aoTocar} style={estilos.atalhoRedondoWrap}>
      <View style={[estilos.atalhoRedondoBox, p.destaque && { borderColor: cores.azulEletrico, borderWidth: 2 }]}>
        <Ionicons name={p.icone} size={22} color={cores.azulEletrico} />
      </View>
      <Text style={estilos.atalhoRedondoTexto} numberOfLines={1}>{p.titulo}</Text>
    </Pressable>
  );
}

function Atalho(p: { icone: keyof typeof Ionicons.glyphMap; titulo: string; aoTocar: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={p.aoTocar} style={estilos.atalho}>
      <Ionicons name={p.icone} size={22} color={cores.azul} />
      <Text style={estilos.atalhoTexto}>{p.titulo}</Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  cabecalho: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  selo: { fontSize: 11, fontWeight: '800', letterSpacing: 0.9, color: cores.azulEletrico },
  nomeLoja: { fontSize: fonte.grande, fontWeight: '900', color: cores.azul, marginTop: 2 },
  botaoSino: { ...vidro.claro, width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  barraStatus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pilulaStatus: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 7, borderRadius: raio.pilula },
  pilulaAberta: { backgroundColor: cores.sucessoClaro },
  pilulaFechada: { backgroundColor: cores.borda },
  pontoStatus: { width: 8, height: 8, borderRadius: 4 },
  pilulaStatusTexto: { fontWeight: '800', fontSize: fonte.pequena + 1 },
  heroCard: { borderRadius: raio.lg, padding: 20, gap: 6 },
  heroRotulo: { color: cores.azulTextoClaro, fontSize: fonte.normal, fontWeight: '600' },
  heroValor: { color: cores.branco, fontSize: 34, fontWeight: '900', letterSpacing: -0.5 },
  heroRodape: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  heroSub: { color: cores.azulClaro, fontSize: fonte.pequena + 1 },
  heroLink: { color: cores.branco, fontWeight: '800', fontSize: fonte.pequena + 1 },
  atalhosRapidos: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  atalhoRedondoWrap: { flex: 1, alignItems: 'center', gap: 6 },
  atalhoRedondoBox: { width: 54, height: 54, borderRadius: 16, backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center' },
  atalhoRedondoTexto: { fontSize: fonte.pequena, fontWeight: '700', color: cores.azul, textAlign: 'center' },
  linhaSecao: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tituloSecao: { fontSize: fonte.media + 2, fontWeight: '900', color: cores.azul },
  verTodos: { color: cores.azulEletrico, fontWeight: '700', fontSize: fonte.normal },
  cartaoPedido: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, gap: 12, borderWidth: 1, borderColor: cores.borda },
  numeroPedido: { fontSize: fonte.media, fontWeight: '800', color: cores.azul },
  seloTempo: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: cores.azulClaro, paddingHorizontal: 10, paddingVertical: 4, borderRadius: raio.pilula },
  seloTempoTexto: { color: cores.azulEletrico, fontWeight: '800', fontSize: fonte.pequena },
  fotoItem: { width: 58, height: 58, borderRadius: raio.md },
  nomeItem: { fontWeight: '800', color: cores.texto, fontSize: fonte.normal + 1 },
  precoItem: { fontWeight: '900', color: cores.azul, fontSize: fonte.normal + 1 },
  pagoTexto: { fontWeight: '800', color: cores.azul, fontSize: fonte.pequena + 1 },
  botaoRecusar: { flex: 1, borderRadius: raio.pilula, borderWidth: 1, borderColor: cores.borda, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.branco },
  botaoRecusarTexto: { fontWeight: '800', color: cores.azul },
  botaoAceitar: { flex: 1.5, borderRadius: raio.pilula, paddingVertical: 12, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: cores.azulEletrico },
  botaoAceitarTexto: { fontWeight: '800', color: cores.branco },
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, gap: 10, borderWidth: 1, borderColor: cores.borda },
  titulo: { fontSize: fonte.media, fontWeight: '800', color: cores.texto },
  texto: { color: cores.textoSuave, lineHeight: 20 },
  suave: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  erro: { color: cores.erro, textAlign: 'center', fontWeight: '600' },
  grade: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  atalho: { ...vidro.claro, flexBasis: '47%', flexGrow: 1, borderRadius: raio.lg, padding: 14, gap: 6, alignItems: 'center' },
  atalhoTexto: { fontWeight: '700', color: cores.texto, textAlign: 'center', fontSize: fonte.pequena + 1 },
});
