import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { atualizarMinhaLoja, iniciarAssinatura, mensagemDeErro, minhaLoja } from '../../src/api';
import { TEXTO_PUSH } from '../../src/avisos';
import { useAlertaPedidos } from '../../src/estado/alertaPedidos';
import type { MinhaLoja } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { useRecursos } from '../../src/recursos';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { LogoLoja } from '../../src/componentes/CartaoLoja';
import { useSessao } from '../../src/estado/sessao';
import { formatarReais, planoPorId } from '@ilook/shared';

/** Painel da loja dentro do app (modo lojista). */
export default function PainelDaLoja() {
  const recursos = useRecursos();
  const { usuario, carregando, recarregar: recarregarSessao } = useSessao();
  const [loja, setLoja] = useState<MinhaLoja | null>(null);
  const { novos, push, testarSom, religarNotificacoes } = useAlertaPedidos();
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [mudando, setMudando] = useState(false);
  const [assinando, setAssinando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const l = await minhaLoja();
      setLoja(l);
      setErro('');
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      carregar();
      const t = setInterval(carregar, 10000);
      return () => clearInterval(t);
    }, [carregar]),
  );

  if (carregando) return <Carregando />;
  if (!usuario) return <Redirect href="/entrar" />;
  if (!usuario.loja) return <Redirect href="/lojista/cadastro" />;
  if (!loja) return erro ? <ErroCarregar mensagem={erro} tentar={carregar} /> : <Carregando />;

  const membro=!!usuario.loja.membro;
  const verPedidos=!membro||usuario.loja.permissao==='PEDIDOS'||usuario.loja.permissao==='PEDIDOS_E_PRODUTOS';
  const verProdutos=!membro||usuario.loja.permissao==='PRODUTOS'||usuario.loja.permissao==='PEDIDOS_E_PRODUTOS';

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

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundo }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: novos ? 110 : 16 }}>
      <View style={estilos.topo}>
        <LogoLoja loja={loja} tamanho={48} />
        <View style={{ flex: 1 }}>
          <Text style={estilos.nome}>{loja.nome}</Text>
          <Text style={estilos.sub}>
            {loja.categoria} · {loja.bairro}
          </Text>
        </View>
      </View>

      {loja.situacao === 'EM_ANALISE' && (
        <View style={estilos.cartao}>
          <Text style={estilos.titulo}>Cadastro em análise</Text>
          <Text style={estilos.texto}>
            A equipe do Ilook está conferindo o {loja.tipoDocumento}, o responsável e a conta de recebimento. Enquanto isso,
            você já pode cadastrar seus produtos.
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
            Antes de abrir, faça o pedido teste: ele mostra como os pedidos chegam e como aceitar, separar e despachar.
            Ninguém é cobrado e nada é entregue.
          </Text>
          <Botao titulo="Fazer o pedido teste" aoTocar={() => router.push('/lojista/pedido-teste')} />
        </View>
      )}

      {!membro && loja.situacao === 'APROVADA' && (loja.assinaturaStatus !== 'ATIVA' || !loja.assinaturaTemRecorrencia) && (
        <View style={[estilos.cartao, { borderColor: cores.alerta }]}>
          <Text style={estilos.titulo}>{loja.assinaturaStatus === 'EM_TOLERANCIA' ? 'Mensalidade pendente' : loja.assinaturaStatus === 'SUSPENSA' ? 'Loja pausada por falta de pagamento' : 'Ative a mensalidade do plano'}</Text>
          <Text style={estilos.texto}>
            Plano {planoPorId(loja.plano).nome}: {formatarReais(planoPorId(loja.plano).mensalidadeCentavos)}/mês, sem teste grátis. O Mercado Pago cobra após sua autorização. Se uma cobrança falhar, há 7 dias para regularizar.
            {loja.assinaturaStatus === 'ATIVA' && !loja.assinaturaTemRecorrencia ? ' Sua loja ainda está no modelo legado; ao aderir, ela pausa até a primeira mensalidade ser confirmada.' : ''}
            {loja.assinaturaGraceAte ? ` Regularize até ${loja.assinaturaGraceAte.slice(0, 10).split('-').reverse().join('/')}.` : ''}
          </Text>
          <Botao titulo={loja.assinaturaStatus === 'EM_TOLERANCIA' ? 'Abrir cobrança' : loja.assinaturaStatus === 'ATIVA' ? 'Aderir à cobrança recorrente' : 'Assinar plano'} aoTocar={assinar} carregando={assinando} />
        </View>
      )}

      {!membro && loja.situacao === 'APROVADA' && loja.recebimento.tipo === 'PIX' && !loja.pixValidado && (
        <View style={estilos.cartao}>
          <Text style={estilos.titulo}>Conferência da chave Pix</Text>
          <Text style={estilos.texto}>Os repasses automáticos ficam na fila até a equipe conferir a chave e o titular. Você pode atualizar a chave em “Fotos e entrega”.</Text>
        </View>
      )}

      {!membro && loja.situacao === 'APROVADA' && loja.recebimento.tipo !== 'PIX' && (
        <View style={estilos.cartao}>
          <Text style={estilos.titulo}>Cadastre uma chave Pix para repasses automáticos</Text>
          <Text style={estilos.texto}>Os repasses ficam na fila até cadastrar e validar a chave Pix da loja.</Text>
          <Botao titulo="Cadastrar chave Pix" variante="secundario" aoTocar={() => router.push('/lojista/configuracoes')} />
        </View>
      )}

      {loja.ativada && !membro && (
        <View style={[estilos.cartao, estilos.linhaAberta, (loja.abertaAgora ?? loja.aberta) && estilos.aberta]}>
          <View style={{ flex: 1 }}>
            <Text style={[estilos.titulo, (loja.abertaAgora ?? loja.aberta) && { color: cores.branco }]}>{(loja.abertaAgora ?? loja.aberta) ? 'Loja aberta' : 'Loja fechada'}</Text>
            <Text style={[estilos.texto, (loja.abertaAgora ?? loja.aberta) && { color: cores.azulClaro }]}>
              {Object.keys(loja.horarios ?? {}).length ? 'A agenda semanal controla a abertura automaticamente.' : (loja.aberta ? 'Os clientes podem fazer pedidos agora.' : 'Abra para começar a receber pedidos.')}
            </Text>
          </View>
          <Switch
            value={loja.aberta}
            onValueChange={alternarAberta}
            disabled={mudando || Object.keys(loja.horarios ?? {}).length > 0}
            trackColor={{ false: cores.borda, true: cores.azulMedio }}
            thumbColor={cores.branco}
            accessibilityLabel="Loja aberta"
          />
        </View>
      )}
      {!!aviso && <Text style={estilos.erro}>{aviso}</Text>}

      {loja.ativada && (
        <View style={estilos.cartao}>
          <Text style={estilos.titulo}>Aviso de pedido novo</Text>
          <Text style={estilos.texto}>
            Com o app aberto, ele toca e vibra a cada 15 segundos enquanto houver pedido esperando você aceitar.
          </Text>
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

      <View style={estilos.grade}>
        {verPedidos && <Atalho icone="receipt" titulo={novos ? `Pedidos (${novos} ${novos === 1 ? 'novo' : 'novos'})` : 'Pedidos'} aoTocar={() => router.push('/lojista/pedidos')} destaque={novos > 0} />}
        {verProdutos && <Atalho icone="pricetags" titulo="Produtos" aoTocar={() => router.push('/lojista/produtos')} />}
        {!membro && (recursos.reservas||recursos.pendenciaLoja) && <Atalho icone="calendar" titulo="Reservas" aoTocar={() => router.push('/lojista/reservas')} />}
        {!membro && recursos.feed && <Atalho icone="videocam" titulo="Vídeos do Feed" aoTocar={() => router.push('/lojista/feed')} />}
        {!membro && <Atalho icone="wallet" titulo="Financeiro" aoTocar={() => router.push('/lojista/financeiro')} />}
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

function Atalho(p: { icone: 'calendar' | 'videocam' | 'receipt' | 'pricetags' | 'wallet' | 'school' | 'images' | 'ticket' | 'repeat' | 'stats-chart' | 'people'; titulo: string; aoTocar: () => void; destaque?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={p.aoTocar} style={[estilos.atalho, p.destaque && { borderColor: cores.azul, borderWidth: 2 }]}>
      <Ionicons name={p.icone} size={26} color={cores.azul} />
      <Text style={estilos.atalhoTexto}>{p.titulo}</Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  topo: { ...vidro.escuro, borderRadius: raio.lg, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  nome: { color: cores.branco, fontSize: fonte.titulo, fontWeight: '800' },
  sub: { color: cores.azulClaro, marginTop: 2 },
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, gap: 10, borderWidth: 1, borderColor: cores.borda },
  titulo: { fontSize: fonte.media + 1, fontWeight: '800', color: cores.texto },
  texto: { color: cores.textoSuave, lineHeight: 20 },
  linhaAberta: { flexDirection: 'row', alignItems: 'center' },
  aberta: { backgroundColor: cores.azulEscuro, borderColor: cores.azulEscuro },
  erro: { color: cores.erro, textAlign: 'center' },
  grade: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  atalho: { ...vidro.claro, flexBasis: '47%', flexGrow: 1, borderRadius: raio.lg, padding: 16, gap: 8, alignItems: 'center' },
  atalhoTexto: { fontWeight: '700', color: cores.texto, textAlign: 'center' },
});
