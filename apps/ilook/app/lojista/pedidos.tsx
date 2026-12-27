import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { acoesDisponiveis, formatarReais, INFO_STATUS, mascararCodigo, type StatusPedido } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { confirmarCompraEtiqueta, criarEtiquetaNoCarrinho, entregadorDeTeste, imprimirEtiqueta, mensagemDeErro, mudarStatusPedido, pedidosDaLoja, renovarCodigoRetirada } from '../../src/api';
import type { PedidoDaLoja } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { useSessao } from '../../src/estado/sessao';
import { usarDados } from '../../src/usarDados';
import { horaCurta } from '../../src/util';

const GRUPOS: { titulo: string; status: StatusPedido[] }[] = [
  { titulo: 'Novos', status: ['PAGO'] },
  { titulo: 'Em separação', status: ['ACEITO', 'EM_PREPARO', 'PRONTO'] },
  { titulo: 'Com a entrega', status: ['BUSCANDO_ENTREGADOR', 'ENTREGADOR_A_CAMINHO', 'ENTREGADOR_NA_LOJA', 'EM_ROTA', 'ENTREGADOR_NO_DESTINO', 'AGUARDANDO_POSTAGEM', 'EM_TRANSPORTE', 'PROBLEMA_NA_ENTREGA'] },
  { titulo: 'Encerrados', status: ['ENTREGUE', 'CANCELADO', 'RECUSADO'] },
];

const ETAPAS_DO_ENTREGADOR: StatusPedido[] = ['BUSCANDO_ENTREGADOR', 'ENTREGADOR_A_CAMINHO', 'ENTREGADOR_NA_LOJA', 'EM_ROTA', 'ENTREGADOR_NO_DESTINO'];

export default function PedidosDaLoja() {
  const { dados, erro, carregando, recarregar } = usarDados(pedidosDaLoja, [], 5000);
  if (carregando && !dados) return <Carregando />;
  if (!dados) return <ErroCarregar mensagem={erro} tentar={recarregar} />;
  const pedidos = dados.filter((p) => !p.teste);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundo }} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <Text style={estilos.nota}>Aparecem aqui só os pedidos já pagos. O valor fica guardado pelo Ilook até a entrega.</Text>
      {GRUPOS.map((g) => {
        const lista = pedidos.filter((p) => g.status.includes(p.status));
        return (
          <View key={g.titulo} style={{ gap: 10 }}>
            <Text style={estilos.grupo}>
              {g.titulo} ({lista.length})
            </Text>
            {lista.length === 0 && <Text style={estilos.vazio}>Nenhum pedido.</Text>}
            {lista.map((p) => (
              <CartaoPedido key={p.id} pedido={p} aoMudar={recarregar} />
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}

function CartaoPedido({ pedido: p, aoMudar }: { pedido: PedidoDaLoja; aoMudar: () => void }) {
  const { pagamentosFicticios } = useSessao();
  const [confirmar, setConfirmar] = useState<{ para: StatusPedido; acao: string } | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [tipoFiscal, setTipoFiscal] = useState<'NFE'|'DCE'>('NFE');
  const [chaveFiscal, setChaveFiscal] = useState('');
  const [inscricaoEstadual, setInscricaoEstadual] = useState('');
  const [statusEtiqueta, setStatusEtiqueta] = useState(p.envio?.status ?? '');
  const [valorEtiqueta, setValorEtiqueta] = useState<number|null>(p.envio?.valorCentavos ?? null);
  const [confirmarEtiqueta, setConfirmarEtiqueta] = useState(false);
  const nacional = p.frete?.provedor === 'MELHOR_ENVIO';
  useEffect(() => {
    setStatusEtiqueta(p.envio?.status ?? '');
    setValorEtiqueta(p.envio?.valorCentavos ?? null);
  }, [p.envio?.status, p.envio?.valorCentavos]);
  const acoes = acoesDisponiveis(p.status, 'LOJA').filter((a) => !(nacional && a.para === 'BUSCANDO_ENTREGADOR'));

  async function executar(fn: () => Promise<unknown>) {
    setErro('');
    setOcupado(true);
    try {
      await fn();
      aoMudar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <View style={[estilos.cartao, p.status === 'PAGO' && estilos.novo]}>
      <View style={estilos.linha}>
        <Text style={estilos.numero}>Pedido nº {p.numero}</Text>
        <Text style={estilos.suave}>{horaCurta(p.criadoEm)}</Text>
      </View>
      <Text style={estilos.suave}>
        {p.clienteNome} · {p.endereco.bairro}
      </Text>
      {p.itens.map((i, n) => (
        <Text key={n} style={estilos.item}>
          {i.quantidade}× {i.nome}
          {i.variacao ? ` (${i.variacao})` : ''}
          {i.observacao ? ` — ${i.observacao}` : ''}
        </Text>
      ))}
      <View style={estilos.linha}>
        <Text style={estilos.status}>{INFO_STATUS[p.status].rotulo}</Text>
        <Text style={estilos.total}>{formatarReais(p.subtotalCentavos)}</Text>
      </View>
      {p.status !== 'PAGO' && p.status !== 'CANCELADO' && p.status !== 'RECUSADO' && (
        <Text style={estilos.suave}>
          Entregar em: {p.endereco.logradouro}, {p.endereco.numero}
          {p.endereco.complemento ? ` - ${p.endereco.complemento}` : ''}
        </Text>
      )}

      {!!p.codigoRetirada && (
        <View style={estilos.codigoRetirada}>
          <Text style={estilos.codigoRotulo}>Código para confirmar a retirada</Text>
          <Text accessibilityLabel={`Código de retirada ${p.codigoRetirada}`} style={estilos.codigoValor}>{p.codigoRetirada}</Text>
          <Text style={estilos.suave}>Entregue este código ao entregador depois de passar o pacote.</Text>
          {p.status==='ENTREGADOR_NA_LOJA'&&<Botao titulo="Gerar outro código" variante="secundario" carregando={ocupado} aoTocar={()=>executar(()=>renovarCodigoRetirada(p.id))} />}
        </View>
      )}

      <View style={{ gap: 8 }}>
        {acoes.map((a) =>
          a.para === 'RECUSADO' || a.para === 'CANCELADO' ? (
            <Botao key={a.para} titulo={a.acao} variante="texto" aoTocar={() => setConfirmar({ para: a.para, acao: a.acao })} />
          ) : (
            <Botao key={a.para} titulo={a.acao} aoTocar={() => executar(() => mudarStatusPedido(p.id, a.para))} carregando={ocupado} />
          ),
        )}
      </View>

      {nacional && (p.status === 'PRONTO' || !!p.envio) && (
        <View style={estilos.etiqueta}>
          <Text style={estilos.etiquetaTitulo}>Frete nacional · Melhor Envio</Text>
          {!!p.envio?.transportadora && <Text style={estilos.suave}>{p.envio.transportadora}{p.envio.modalidade ? ` · ${p.envio.modalidade}` : ''}</Text>}
          {!!statusEtiqueta && <Text style={estilos.status}>Situação: {statusEtiqueta.replaceAll('_', ' ').toLowerCase()}</Text>}
          {!p.envio && !statusEtiqueta && <>
            <Text style={estilos.suave}>Informe a chave da NF-e ou da Declaração de Conteúdo para consultar a etiqueta. A chave só será enviada à transportadora durante a criação.</Text>
            <View style={estilos.seletorFiscal}>
              <Botao titulo="Nota fiscal (NF-e)" variante={tipoFiscal === 'NFE' ? 'primario' : 'secundario'} estilo={{flex:1}} aoTocar={() => setTipoFiscal('NFE')} />
              <Botao titulo="Declaração (DC-e)" variante={tipoFiscal === 'DCE' ? 'primario' : 'secundario'} estilo={{flex:1}} aoTocar={() => setTipoFiscal('DCE')} />
            </View>
            <Campo rotulo={tipoFiscal === 'NFE' ? 'Chave de acesso da NF-e (44 números)' : 'Chave da DC-e (44 números)'} valor={chaveFiscal} aoMudar={(v) => setChaveFiscal(v.replace(/\D/g, '').slice(0,44))} teclado="number-pad" />
            {tipoFiscal === 'NFE' && <Campo rotulo="Inscrição estadual da loja (quando aplicável)" valor={inscricaoEstadual} aoMudar={setInscricaoEstadual} />}
            <Botao titulo="Consultar e adicionar ao carrinho" carregando={ocupado} desativado={chaveFiscal.length !== 44} aoTocar={() => executar(async () => {
              const r = await criarEtiquetaNoCarrinho(p.id, {documentoFiscalTipo:tipoFiscal,chaveFiscal,inscricaoEstadual});
              setStatusEtiqueta(r.status); setValorEtiqueta(r.valorCentavos); aoMudar();
            })} />
          </>}
          {statusEtiqueta === 'CARRINHO' && <>
            <Text style={estilos.precoEtiqueta}>Frete: {valorEtiqueta == null ? 'aguardando preço' : formatarReais(valorEtiqueta)}</Text>
            <Text style={estilos.suave}>Adicionar ao carrinho não cobra. Ao confirmar, o Melhor Envio debita este valor da carteira da loja.</Text>
            <Botao titulo="Pagar e gerar etiqueta" carregando={ocupado} desativado={valorEtiqueta == null} aoTocar={() => setConfirmarEtiqueta(true)} />
          </>}
          {statusEtiqueta === 'GERANDO' && <Text style={estilos.suave}>Frete pago. Aguardando a transportadora gerar a etiqueta; esta tela atualiza sozinha.</Text>}
          {statusEtiqueta === 'PAGO' && <>
            <Text style={estilos.suave}>A transportadora confirmou o pagamento do frete. Gere a etiqueta sem repetir a compra.</Text>
            <Botao titulo="Gerar etiqueta (frete já pago)" carregando={ocupado} aoTocar={() => executar(async () => {
              const r = await confirmarCompraEtiqueta(p.id); setStatusEtiqueta(r.status); aoMudar();
            })} />
          </>}
          {statusEtiqueta === 'PAGAMENTO_PENDENTE' && <Text style={estilos.alertaEtiqueta}>Não repita a compra. Confira primeiro a carteira e o pedido no painel do Melhor Envio.</Text>}
          {statusEtiqueta === 'GERACAO_PENDENTE' && <Text style={estilos.alertaEtiqueta}>O frete pode já ter sido pago. Não compre novamente; consulte o painel ou o suporte do Melhor Envio.</Text>}
          {statusEtiqueta === 'FALHA_GERACAO' && <Botao titulo="Tentar gerar etiqueta novamente (sem novo débito)" variante="secundario" carregando={ocupado} aoTocar={() => executar(async () => {
            const r = await confirmarCompraEtiqueta(p.id); setStatusEtiqueta(r.status); aoMudar();
          })} />}
          {statusEtiqueta === 'ETIQUETA_GERADA' && <Botao titulo="Abrir etiqueta para impressão" carregando={ocupado} aoTocar={() => executar(async () => {
            const r = await imprimirEtiqueta(p.id); await WebBrowser.openBrowserAsync(r.url);
          })} />}
          {!!p.envio?.codigoRastreio && <Text style={estilos.suave}>Rastreio: {p.envio.codigoRastreio}</Text>}
          {!!p.envio?.urlRastreio && <Text style={estilos.suave}>Acompanhe a entrega no site da transportadora.</Text>}
          <Confirmacao
            visivel={confirmarEtiqueta}
            titulo="Pagar e gerar esta etiqueta?"
            mensagem={`O Melhor Envio cobrará ${valorEtiqueta == null ? 'o valor mostrado' : formatarReais(valorEtiqueta)} da carteira da loja. Confira o valor e o saldo antes de confirmar.`}
            confirmar="Confirmar pagamento"
            aoCancelar={() => setConfirmarEtiqueta(false)}
            aoConfirmar={() => { setConfirmarEtiqueta(false); executar(async () => { const r=await confirmarCompraEtiqueta(p.id); setStatusEtiqueta(r.status); aoMudar(); }); }}
          />
        </View>
      )}

      {pagamentosFicticios && ETAPAS_DO_ENTREGADOR.includes(p.status) && (
        <View style={estilos.dev}>
          <Text style={estilos.devTexto}>
            Use o iLook Entregador para testar a corrida completa. Os botões abaixo simulam as etapas sem um entregador.
          </Text>
          {p.status === 'ENTREGADOR_NO_DESTINO' && (
            <Campo rotulo="Código do cliente" valor={codigo} aoMudar={setCodigo} mascara={mascararCodigo} teclado="number-pad" />
          )}
          <Botao
            titulo={p.status === 'ENTREGADOR_NO_DESTINO' ? 'Entregar com o código (teste)' : 'Avançar entregador (teste)'}
            variante="secundario"
            aoTocar={() => executar(() => entregadorDeTeste(p.id, codigo))}
            carregando={ocupado}
          />
        </View>
      )}
      {p.status === 'BUSCANDO_ENTREGADOR' && !nacional && !pagamentosFicticios && (
        <Text style={estilos.suave}>Procurando entregador aprovado na região. O pedido aparece no app iLook Entregador.</Text>
      )}

      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
      <Confirmacao
        visivel={!!confirmar}
        titulo={`${confirmar?.acao ?? ''}?`}
        mensagem="O valor pago volta para o cliente. Recusar ou cancelar muitos pedidos prejudica a loja."
        confirmar={`Sim, ${confirmar?.acao.toLowerCase() ?? ''}`}
        perigo
        aoCancelar={() => setConfirmar(null)}
        aoConfirmar={() => {
          const alvo = confirmar;
          setConfirmar(null);
          if (alvo) executar(() => mudarStatusPedido(p.id, alvo.para));
        }}
      />
    </View>
  );
}

const estilos = StyleSheet.create({
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  grupo: { fontSize: fonte.media, fontWeight: '800', color: cores.azulEscuro },
  vazio: { color: cores.textoSuave },
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, gap: 6, borderWidth: 1, borderColor: cores.borda },
  novo: { borderColor: cores.azul, borderWidth: 2 },
  linha: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  numero: { fontSize: fonte.media, fontWeight: '800', color: cores.texto },
  item: { color: cores.texto },
  status: { color: cores.azul, fontWeight: '700' },
  total: { fontWeight: '800', color: cores.texto },
  suave: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  codigoRetirada: { backgroundColor: cores.azulClaro, borderRadius: raio.md, padding: 12, alignItems: 'center', gap: 4 },
  codigoRotulo: { color: cores.azulEscuro, fontWeight: '700', fontSize: fonte.pequena + 1 },
  codigoValor: { color: cores.azulEscuro, fontWeight: '900', fontSize: 28, letterSpacing: 7 },
  erro: { color: cores.erro },
  dev: { backgroundColor: cores.alertaClaro, borderRadius: raio.md, padding: 10, gap: 8, borderWidth: 1, borderColor: cores.alerta },
  devTexto: { color: cores.texto, fontSize: fonte.pequena + 1 },
  etiqueta: { backgroundColor: cores.fundo, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, padding: 12, gap: 9 },
  etiquetaTitulo: { color: cores.azulEscuro, fontWeight: '800', fontSize: fonte.normal },
  precoEtiqueta: { color: cores.azulEscuro, fontWeight: '900', fontSize: fonte.media },
  seletorFiscal: { flexDirection: 'row', gap: 8 },
  alertaEtiqueta: { color: cores.alerta, fontWeight: '700' },
});
