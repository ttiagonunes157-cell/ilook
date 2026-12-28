import { useEffect, useRef, useState } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import {
  formatarReais,
  INFO_STATUS,
  LINHA_DO_TEMPO,
  podeMudar,
  STATUS_COM_DINHEIRO_RETIDO,
  statusFinal,
  type StatusPedido,
} from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { avaliacaoDoPedido, avaliarPedido, cancelarPedido, confirmarEntregaNacional, confirmarRetirada, mensagemDeErro, obterPedido, pagarDeTeste, repetirPedido, renovarCodigoEntrega, solicitarPosVenda, rastreio } from '../../src/api';
import type { Pedido, Rastreio } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { BarraProgresso, Confirmado, Pulsar, Surgir } from '../../src/animacao';
import { QrCode } from '../../src/componentes/QrCode';
import { Foto } from '../../src/componentes/Foto';
import MapaEntrega from '../../src/componentes/MapaEntrega';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { useSessao } from '../../src/estado/sessao';
import { usarDados } from '../../src/usarDados';
import { horaCurta } from '../../src/util';
import { Campo } from '../../src/componentes/Campo';
import { useCarrinho } from '../../src/estado/carrinho';
import { tocarSom } from '../../src/sons';

function mensagemDoDinheiro(p: Pedido): string {
  const foiPago = p.historico.some((h) => h.status === 'PAGO');
  if (p.status === 'ENTREGUE') return 'Entrega confirmada. O pagamento foi liberado para a loja.';
  if ((p.status === 'CANCELADO' || p.status === 'RECUSADO') && foiPago) return 'Pedido cancelado. O valor pago será devolvido a você pelo Mercado Pago.';
  if (STATUS_COM_DINHEIRO_RETIDO.includes(p.status)) return 'Seu pagamento está guardado pelo Ilook. Ele só vai para a loja quando você receber o pedido.';
  return '';
}

const STATUS_COM_ENTREGADOR: StatusPedido[] = ['ENTREGADOR_A_CAMINHO', 'ENTREGADOR_NA_LOJA', 'EM_ROTA', 'ENTREGADOR_NO_DESTINO'];
const STATUS_RASTREIO_NACIONAL: StatusPedido[] = ['AGUARDANDO_POSTAGEM', 'EM_TRANSPORTE'];
const STATUS_DE_ERRO: StatusPedido[] = ['CANCELADO', 'RECUSADO', 'PROBLEMA_NA_ENTREGA', 'PAGAMENTO_RECUSADO'];
const NOME_VEICULO = { BICICLETA: 'de bicicleta', MOTO: 'de moto', CARRO: 'de carro' } as const;

/** Quanto do caminho já foi feito (0 a 1), para a barra do topo. */
function progresso(status: StatusPedido): number {
  const i = LINHA_DO_TEMPO.indexOf(status);
  return i < 0 ? 0 : i / (LINHA_DO_TEMPO.length - 1);
}

/** Relógio que anda de 1 em 1 segundo (só enquanto `ligado`), para a contagem do prazo do Pix. */
function useAgora(ligado: boolean) {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!ligado) return;
    setAgora(Date.now());
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ligado]);
  return agora;
}

function faltam(ate: string, agora: number): string | null {
  const s = Math.floor((new Date(ate).getTime() - agora) / 1000);
  if (!Number.isFinite(s)) return null;
  if (s <= 0) return '00:00';
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Quem está levando o pedido. Atualiza sozinho enquanto o entregador está na corrida. */
function usarRastreio(pedidoId: string, status: StatusPedido | undefined) {
  const [dados, setDados] = useState<Rastreio | null>(null);
  const ativo = !!status && (STATUS_COM_ENTREGADOR.includes(status) || STATUS_RASTREIO_NACIONAL.includes(status));
  useEffect(() => {
    if (!ativo) return setDados(null);
    let vivo = true;
    const buscar = () => rastreio(pedidoId).then((r) => vivo && setDados(r), () => undefined);
    buscar();
    const t = setInterval(buscar, 10000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [pedidoId, ativo, status]);
  return ativo ? dados : null;
}

export default function AcompanharPedido() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { pagamentosFicticios } = useSessao();
  const carrinho = useCarrinho();
  const { dados: pedido, erro, carregando, recarregar, setDados } = usarDados(() => obterPedido(id), [id], 5000);
  const [confirmarCancelamento, setConfirmarCancelamento] = useState(false);
  const [confirmarRecebimento, setConfirmarRecebimento] = useState(false);
  const [aviso, setAviso] = useState('');
  const [copiado, setCopiado] = useState(false);
  const entrega = usarRastreio(id, pedido?.status);
  const agora = useAgora(pedido?.status === 'AGUARDANDO_PAGAMENTO' && pedido?.pagamento.forma === 'PIX');
  // Pagamento que cai com a tela aberta ganha uma confirmação na hora.
  const statusAnterior = useRef<StatusPedido | null>(null);
  const [acabouDePagar, setAcabouDePagar] = useState(false);
  const [avaliacao, setAvaliacao] = useState<{nota:number;comentario:string}|null>(null);
  const [nota, setNota] = useState(5);
  const [comentario, setComentario] = useState('');
  const [motivoPosVenda, setMotivoPosVenda] = useState('');
  const [posVendaStatus, setPosVendaStatus] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    if (pedido?.status !== 'ENTREGUE') return;
    avaliacaoDoPedido(pedido.id).then((a) => {
      if (a) { setAvaliacao({ nota:a.nota, comentario:a.comentario }); setComentario(a.comentario); setNota(a.nota); }
    }).catch(() => undefined);
  }, [pedido?.id, pedido?.status]);
  useEffect(() => {
    if (!pedido) return;
    const anterior = statusAnterior.current;
    if (anterior === 'AGUARDANDO_PAGAMENTO' && pedido.status !== 'AGUARDANDO_PAGAMENTO' && !STATUS_DE_ERRO.includes(pedido.status)) {
      setAcabouDePagar(true);
      void tocarSom('cli_pagamento_aprovado');
    } else if (anterior && anterior !== pedido.status) {
      if (pedido.status === 'ACEITO' || pedido.status === 'EM_PREPARO') void tocarSom('cli_pedido_aceito');
      else if (pedido.status === 'EM_ROTA') void tocarSom('cli_saiu_entrega');
      else if (pedido.status === 'ENTREGADOR_NO_DESTINO') void tocarSom('cli_entregador_chegando');
      else if (pedido.status === 'ENTREGUE') void tocarSom('cli_entrega_concluida');
    }
    statusAnterior.current = pedido.status;
  }, [pedido?.status]);

  if (carregando && !pedido) return <Carregando />;
  if (!pedido) return <ErroCarregar mensagem={erro || 'Pedido não encontrado.'} tentar={recarregar} />;

  const quando = (s: StatusPedido) => pedido.historico.find((h) => h.status === s)?.em;
  const mostrarCodigo = pedido.tipoEntrega !== 'RETIRADA' && STATUS_COM_DINHEIRO_RETIDO.includes(pedido.status) && pedido.status !== 'PROBLEMA_NA_ENTREGA';
  const podeCancelar = podeMudar(pedido.status, 'CANCELADO', 'CLIENTE').ok;
  const dinheiro = mensagemDoDinheiro(pedido);
  const aguardando = pedido.status === 'AGUARDANDO_PAGAMENTO';
  const deuErro = STATUS_DE_ERRO.includes(pedido.status);
  const entregue = pedido.status === 'ENTREGUE';
  const freteNacional = pedido.frete?.provedor === 'MELHOR_ENVIO' || entrega?.tipo === 'NACIONAL';
  const linhaDoTempoPedido = freteNacional
    ? LINHA_DO_TEMPO.filter((s) => !['BUSCANDO_ENTREGADOR','ENTREGADOR_A_CAMINHO','ENTREGADOR_NA_LOJA','EM_ROTA','ENTREGADOR_NO_DESTINO','PROBLEMA_NA_ENTREGA'].includes(s))
    : LINHA_DO_TEMPO.filter((s) => !STATUS_RASTREIO_NACIONAL.includes(s) &&
        (pedido.tipoEntrega !== 'RETIRADA' || ['AGUARDANDO_PAGAMENTO','PAGO','ACEITO','EM_PREPARO','PRONTO','ENTREGUE'].includes(s)));

  async function cancelar() {
    setConfirmarCancelamento(false);
    try {
      setDados(await cancelarPedido(pedido!.id));
    } catch (e) {
      setAviso(mensagemDeErro(e));
    }
  }

  async function copiarPix() {
    if (!pedido?.pagamento.pixCopiaECola) return;
    await Clipboard.setStringAsync(pedido.pagamento.pixCopiaECola);
    setCopiado(true);
    void tocarSom('cli_pagamento_pix_gerado');
  }

  async function abrirPaginaDoPix() {
    if (!pedido?.pagamento.pixLink) return;
    await WebBrowser.openBrowserAsync(pedido.pagamento.pixLink);
  }

  async function pagarComCartao() {
    if (!pedido?.pagamento.checkoutUrl) return;
    await WebBrowser.openBrowserAsync(pedido.pagamento.checkoutUrl);
    recarregar();
  }

  async function refazerPedido() {
    if (!pedido) return;
    setAviso('');
    try {
      const r = await repetirPedido(pedido.id);
      const compraveis = r.itens.filter((i) => i.disponivel && i.produto);
      if (!compraveis.length) return setAviso('Os produtos desse pedido não estão disponíveis agora.');
      carrinho.limpar();
      for (const i of compraveis) carrinho.adicionar({ produto:i.produto!, quantidade:i.quantidade, variacao:i.variacao ?? undefined }, r.lojaNome);
      if (compraveis.length < r.itens.length) setAviso('Alguns itens esgotaram e não entraram no carrinho. Confira os preços atualizados.');
      router.push('/carrinho');
    } catch (e) { setAviso(mensagemDeErro(e)); }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundo }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={[estilos.topo, deuErro && vidro.perigo]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={estilos.numero}>
              Pedido nº {pedido.numero} · {pedido.lojaNome}
            </Text>
            <Surgir key={pedido.status} deslocamento={6}>
              <Text style={estilos.status} accessibilityLiveRegion="polite">
                {INFO_STATUS[pedido.status].paraCliente}
              </Text>
            </Surgir>
          </View>
          {entregue && (
            <Confirmado tamanho={48} cor={cores.branco}>
              <Ionicons name="checkmark" size={30} color={cores.azul} />
            </Confirmado>
          )}
        </View>
        {!deuErro && (
          <View style={{ marginTop: 14 }}>
            <BarraProgresso valor={progresso(pedido.status)} cor={cores.branco} />
          </View>
        )}
      </View>

      {acabouDePagar && (
        <Surgir estilo={estilos.pago}>
          <Confirmado tamanho={40}>
            <Ionicons name="checkmark" size={24} color={cores.branco} />
          </Confirmado>
          <Text style={estilos.pagoTexto}>Pagamento confirmado! A loja já recebeu seu pedido.</Text>
        </Surgir>
      )}

      {!!entrega?.entregador && (
        <Surgir estilo={estilos.cartao}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={estilos.iconeEntregador}>
              <Ionicons
                name={entrega.entregador.veiculo === 'BICICLETA' ? 'bicycle' : entrega.entregador.veiculo === 'CARRO' ? 'car' : 'speedometer'}
                size={22}
                color={cores.azul}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={estilos.secao}>{entrega.entregador.nome}</Text>
              <Text style={estilos.suave}>
                Entregador {NOME_VEICULO[entrega.entregador.veiculo] ?? ''}
                {pedido.status === 'EM_ROTA' ? ' · a caminho de você' : pedido.status === 'ENTREGADOR_NO_DESTINO' ? ' · chegou' : ' · indo buscar na loja'}
              </Text>
            </View>
          </View>
          {!!entrega.posicao && (
            <>
              <MapaEntrega atual={entrega.posicao} destino={typeof (pedido.endereco as any)?.lat==='number'&&typeof (pedido.endereco as any)?.lng==='number'
                ? {lat:(pedido.endereco as any).lat,lng:(pedido.endereco as any).lng}:null} altura={220} />
              <Botao
                titulo="Ver onde está no mapa"
                variante="secundario"
                aoTocar={() =>
                  Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${entrega.posicao!.lat},${entrega.posicao!.lng}`)
                }
              />
              <Text style={estilos.suave}>Posição de {horaCurta(entrega.posicao.em)}.</Text>
            </>
          )}
        </Surgir>
      )}

      {freteNacional && pedido.status !== 'ENTREGUE' && (
        <Surgir estilo={estilos.cartao}>
          <Text style={estilos.secao}>Rastreamento da transportadora</Text>
          <Text style={estilos.suave}>
            {entrega?.envio?.transportadora ?? 'Melhor Envio'}
            {entrega?.envio?.modalidade ? ` · ${entrega.envio.modalidade}` : ''}
          </Text>
          {!!entrega?.envio?.codigoRastreio && <Text style={estilos.texto}>Código: {entrega.envio.codigoRastreio}</Text>}
          {!!entrega?.envio?.previsaoEntrega && <Text style={estilos.suave}>Previsão: {new Date(entrega.envio.previsaoEntrega).toLocaleDateString('pt-BR')}</Text>}
          {!!entrega?.envio?.urlRastreio && <Botao titulo="Acompanhar no site da transportadora" variante="secundario" aoTocar={() => Linking.openURL(entrega.envio!.urlRastreio!)} />}
          {!!entrega?.envio?.eventos?.length && <View style={{gap:8,marginTop:4}}>
            {entrega.envio.eventos.slice(-6).reverse().map((ev,i)=><View key={`${ev.status}-${ev.em}-${i}`} style={estilos.eventoRastreio}>
              <Text style={estilos.eventoTitulo}>{ev.descricao}</Text>
              <Text style={estilos.suave}>{[ev.local,ev.em ? new Date(ev.em).toLocaleString('pt-BR') : null].filter(Boolean).join(' · ')}</Text>
            </View>)}
          </View>}
          {entrega?.envio?.status === 'ENTREGUE' && pedido.status === 'EM_TRANSPORTE' && <>
            <Text style={estilos.caixaTexto}>A transportadora marcou o pacote como entregue. Confirme abaixo somente depois de receber o pedido; essa confirmação libera o pagamento retido.</Text>
            <Botao titulo="Confirmar que recebi" carregando={ocupado} aoTocar={() => setConfirmarRecebimento(true)} />
          </>}
          {(!entrega || !entrega.envio) && <Text style={estilos.suave}>O rastreio será exibido quando a loja comprar a etiqueta e a transportadora registrar a postagem.</Text>}
        </Surgir>
      )}

      {aguardando && pedido.pagamento.forma === 'PIX' && (
        <Surgir estilo={estilos.cartao}>
          <Text style={estilos.secao}>Pague com Pix</Text>
          <View style={estilos.linhaPix}>
            <Text style={estilos.valorPix}>{formatarReais(pedido.totalCentavos)}</Text>
            {!!pedido.pagamento.expiraEm && !!faltam(pedido.pagamento.expiraEm, agora) && (
              <View style={estilos.prazo} accessibilityLabel={`Tempo para pagar: ${faltam(pedido.pagamento.expiraEm, agora)}`}>
                <Ionicons name="time-outline" size={16} color={cores.azulEscuro} />
                <Text style={estilos.prazoTexto}>{faltam(pedido.pagamento.expiraEm, agora)}</Text>
              </View>
            )}
          </View>

          {/* O QR é desenhado no próprio app a partir do código copia e cola, então ele sempre aparece. */}
          <View style={estilos.qrMoldura}>
            {pedido.pagamento.pixCopiaECola ? (
              <QrCode texto={pedido.pagamento.pixCopiaECola} tamanho={232} rotulo="QR Code do Pix para pagar este pedido" />
            ) : pedido.pagamento.pixQrBase64 ? (
              <Image
                accessibilityLabel="QR Code do Pix para pagar este pedido"
                source={{ uri: `data:image/png;base64,${pedido.pagamento.pixQrBase64}` }}
                style={estilos.qr}
              />
            ) : (
              <Text style={estilos.suave}>O QR Code ainda não chegou do Mercado Pago. Puxe para atualizar em instantes.</Text>
            )}
          </View>
          {pagamentosFicticios && (
            <Text style={estilos.qrTeste}>QR de teste: o Mercado Pago deste servidor é fictício, então o banco não vai reconhecer o código.</Text>
          )}

          <View style={{ gap: 4 }}>
            <Text style={estilos.passo1}>1. Abra o app do seu banco e entre em Pix.</Text>
            <Text style={estilos.passo1}>2. Escolha “Ler QR Code” e aponte para esta tela, ou use o Pix copia e cola.</Text>
            <Text style={estilos.passo1}>3. Confira o valor e confirme.</Text>
          </View>
          {!!pedido.pagamento.pixCopiaECola && (
            <Text selectable numberOfLines={3} style={estilos.pix}>
              {pedido.pagamento.pixCopiaECola}
            </Text>
          )}
          <Botao titulo={copiado ? 'Código copiado ✓' : 'Copiar código Pix'} aoTocar={copiarPix} desativado={!pedido.pagamento.pixCopiaECola} />
          {!pedido.pagamento.pixCopiaECola && !pedido.pagamento.pixQrBase64 && !!pedido.pagamento.pixLink && (
            <Botao titulo="Ver QR Code no Mercado Pago" variante="secundario" aoTocar={abrirPaginaDoPix} />
          )}
          {!!pedido.pagamento.expiraEm && <Text style={estilos.suave}>Pague até as {horaCurta(pedido.pagamento.expiraEm)}. Depois disso o pedido é cancelado.</Text>}
          <View style={estilos.esperando}>
            <Pulsar chave={Math.floor(agora / 2000)}>
              <View style={estilos.pontoEsperando} />
            </Pulsar>
            <Text style={estilos.suave}>Esperando o pagamento. Esta tela atualiza sozinha.</Text>
          </View>
        </Surgir>
      )}

      {aguardando && pedido.pagamento.forma === 'CARTAO' && (
        <View style={estilos.cartao}>
          <Text style={estilos.secao}>Pague com cartão</Text>
          <Text style={estilos.texto}>Abre a página segura do Mercado Pago. O Ilook não vê os dados do cartão.</Text>
          <Botao titulo="Pagar com cartão" aoTocar={pagarComCartao} desativado={!pedido.pagamento.checkoutUrl} />
        </View>
      )}

      {aguardando && pagamentosFicticios && (
        <View style={estilos.dev}>
          <Text style={estilos.devTexto}>
            Servidor de desenvolvimento (Mercado Pago fictício): este botão faz o servidor receber um aviso de pagamento
            aprovado, pelo mesmo caminho do webhook de verdade. Nenhum dinheiro é cobrado.
          </Text>
          <Botao titulo="Simular pagamento aprovado (teste)" variante="secundario" aoTocar={() => pagarDeTeste(pedido.id).then(recarregar, (e) => setAviso(mensagemDeErro(e)))} />
        </View>
      )}

      {!!dinheiro && (
        <View style={estilos.caixaInfo}>
          <Text style={estilos.caixaTexto}>{dinheiro}</Text>
        </View>
      )}

      {mostrarCodigo && (
        <View style={estilos.codigo}>
          <Text style={estilos.codigoRotulo}>Código de entrega</Text>
          <Text style={estilos.codigoNumero}>{pedido.codigoEntrega.split('').join(' ')}</Text>
          <Text style={estilos.codigoDica}>Fale este código ao entregador só quando estiver com o pedido em mãos.</Text>
          {(pedido.status === 'EM_ROTA' || pedido.status === 'ENTREGADOR_NO_DESTINO') && (
            <Botao titulo="Gerar novo código" variante="secundario" carregando={ocupado} aoTocar={async()=>{
              setOcupado(true);
              try { const novo=await renovarCodigoEntrega(pedido.id); setDados({...pedido,codigoEntrega:novo.codigoEntrega}); }
              catch(e) { setAviso(mensagemDeErro(e)); }
              finally { setOcupado(false); }
            }} />
          )}
        </View>
      )}

      {pedido.tipoEntrega === 'RETIRADA' && pedido.status === 'PRONTO' && (
        <View style={estilos.cartao}>
          <Text style={estilos.secao}>Retirada no balcão</Text>
          <Text style={estilos.suave}>Quando estiver com todos os itens, confirme a retirada para liberar o pagamento à loja.</Text>
          <Botao titulo="Já retirei meu pedido" aoTocar={async()=>{try{setDados(await confirmarRetirada(pedido.id));}catch(e){setAviso(mensagemDeErro(e));}}} />
        </View>
      )}

      <View style={estilos.cartao}>
        <Text style={estilos.secao}>Andamento</Text>
        {linhaDoTempoPedido.map((s) => {
          const em = quando(s);
          const atual = s === pedido.status;
          return (
            <View key={s} style={estilos.passo}>
              <View style={[estilos.bolinha, !!em && estilos.bolinhaFeita, atual && estilos.bolinhaAtual]} />
              <Text style={[estilos.passoTexto, !em && estilos.passoFuturo, atual && estilos.passoAtual]}>{INFO_STATUS[s].rotulo}</Text>
              {!!em && <Text style={estilos.hora}>{horaCurta(em)}</Text>}
            </View>
          );
        })}
        {(['CANCELADO', 'RECUSADO', 'PROBLEMA_NA_ENTREGA', 'PAGAMENTO_RECUSADO'] as StatusPedido[]).includes(pedido.status) && (
          <View style={estilos.passo}>
            <View style={[estilos.bolinha, { backgroundColor: cores.erro, borderColor: cores.erro }]} />
            <Text style={[estilos.passoTexto, { color: cores.erro, fontWeight: '700' }]}>{INFO_STATUS[pedido.status].rotulo}</Text>
          </View>
        )}
      </View>

      <View style={estilos.cartao}>
        <Text style={estilos.secao}>Itens</Text>
        {pedido.itens.map((i, n) => (
          <View key={n} style={estilos.itemPedido}>
            <Foto caminho={i.fotoUrl} rotulo={i.nome} estilo={estilos.fotoPedido} />
            <View style={{ flex: 1 }}>
              <Text style={estilos.item}>{i.nome}</Text>
              <Text style={estilos.suave}>{i.quantidade}× {formatarReais(i.precoCentavos)}{i.variacao ? ` · ${i.variacao}` : ''}</Text>
            </View>
            <Text style={estilos.itemValor}>{formatarReais(i.precoCentavos * i.quantidade)}</Text>
          </View>
        ))}
        <View style={estilos.linha}>
          <Text style={estilos.suave}>Entrega</Text>
          <Text style={estilos.suave}>{formatarReais(pedido.taxaEntregaCentavos)}</Text>
        </View>
        <View style={estilos.linha}>
          <Text style={estilos.total}>Total ({pedido.pagamentoForma === 'PIX' ? 'Pix' : 'cartão'})</Text>
          <Text style={estilos.total}>{formatarReais(pedido.totalCentavos)}</Text>
        </View>
        {pedido.tipoEntrega === 'RETIRADA' ? <Text style={[estilos.suave,{marginTop:10}]}>Retirada na loja · sem taxa de entrega.</Text> : <Text style={[estilos.suave,{marginTop:10}]}>Entregar em: {pedido.endereco.logradouro}, {pedido.endereco.numero}{pedido.endereco.complemento ? ` - ${pedido.endereco.complemento}` : ''} · {pedido.endereco.bairro}, {pedido.endereco.cidade}/{pedido.endereco.uf}</Text>}
        {!!pedido.descontoCentavos && <View style={estilos.linha}><Text style={estilos.suave}>Desconto aplicado</Text><Text style={estilos.suave}>− {formatarReais(pedido.descontoCentavos)}</Text></View>}
      </View>

      {entregue && <View style={estilos.cartao}>
        <Text style={estilos.secao}>{avaliacao ? 'Sua avaliação' : 'Avalie esta loja'}</Text>
        {avaliacao ? <Text style={estilos.suave}>{'★'.repeat(avaliacao.nota)}{'☆'.repeat(5-avaliacao.nota)} · Obrigado por avaliar.</Text> : <>
          <View style={{flexDirection:'row',gap:12,marginVertical:6}}>{[1,2,3,4,5].map((n)=><Text key={n} onPress={()=>setNota(n)} style={{fontSize:30,color:n<=nota?cores.alerta:cores.borda}}>★</Text>)}</View>
          <Campo rotulo="Comentário (opcional)" valor={comentario} aoMudar={(v)=>setComentario(v.slice(0,1000))} placeholder="Conte como foi a experiência" />
          <Botao titulo="Enviar avaliação" carregando={ocupado} aoTocar={async()=>{setOcupado(true);try{await avaliarPedido(pedido.id,nota,comentario);setAvaliacao({nota,comentario});}catch(e){setAviso(mensagemDeErro(e));}finally{setOcupado(false);}}} />
        </>}
      </View>}

      {entregue && <View style={estilos.cartao}>
        <Text style={estilos.secao}>Troca ou devolução</Text>
        <Text style={estilos.suave}>Abra uma solicitação em até 7 dias da entrega. A loja responde pelo app.</Text>
        <Campo rotulo="Explique o motivo" valor={motivoPosVenda} aoMudar={(v)=>setMotivoPosVenda(v.slice(0,1000))} placeholder="Tamanho, defeito ou outro motivo" />
        <View style={{flexDirection:'row',gap:8}}>
          <Botao titulo="Pedir troca" variante="secundario" desativado={motivoPosVenda.trim().length<5||!!posVendaStatus} estilo={{flex:1}} aoTocar={async()=>{try{await solicitarPosVenda(pedido.id,'TROCA',motivoPosVenda);setPosVendaStatus('Solicitação de troca enviada para a loja.');}catch(e){setPosVendaStatus(mensagemDeErro(e));}}} />
          <Botao titulo="Pedir devolução" variante="secundario" desativado={motivoPosVenda.trim().length<5||!!posVendaStatus} estilo={{flex:1}} aoTocar={async()=>{try{await solicitarPosVenda(pedido.id,'DEVOLUCAO',motivoPosVenda);setPosVendaStatus('Solicitação de devolução enviada para a loja.');}catch(e){setPosVendaStatus(mensagemDeErro(e));}}} />
        </View>
        {!!posVendaStatus && <Text style={estilos.suave}>{posVendaStatus}</Text>}
      </View>}

      {!!aviso && <Text style={{ color: cores.erro, textAlign: 'center' }}>{aviso}</Text>}
      {entregue && <Botao titulo="Comprar estes produtos novamente" variante="secundario" aoTocar={refazerPedido} />}
      {podeCancelar && !statusFinal(pedido.status) && (
        <Botao titulo="Cancelar pedido" variante="secundario" aoTocar={() => setConfirmarCancelamento(true)} />
      )}

      <Confirmacao
        visivel={confirmarCancelamento}
        titulo="Cancelar este pedido?"
        mensagem={aguardando ? 'O pedido será cancelado.' : 'O pedido será cancelado e o valor pago volta para você.'}
        confirmar="Sim, cancelar"
        perigo
        aoCancelar={() => setConfirmarCancelamento(false)}
        aoConfirmar={cancelar}
      />
      <Confirmacao
        visivel={confirmarRecebimento}
        titulo="Confirmar recebimento?"
        mensagem="Confirme somente se o pedido chegou até você. O saldo do pedido será liberado para a loja e o entregador."
        confirmar="Sim, recebi"
        aoCancelar={() => setConfirmarRecebimento(false)}
        aoConfirmar={async () => {
          setConfirmarRecebimento(false);
          setOcupado(true);
          try { setDados(await confirmarEntregaNacional(pedido.id)); }
          catch (e) { setAviso(mensagemDeErro(e)); }
          finally { setOcupado(false); }
        }}
      />
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  topo: { ...vidro.escuro, borderRadius: raio.lg, padding: 16 },
  pago: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: cores.sucessoClaro,
    borderRadius: raio.lg,
    padding: 14,
  },
  pagoTexto: { flex: 1, color: cores.texto, fontWeight: '700', fontSize: fonte.normal },
  iconeEntregador: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: cores.azulClaro,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numero: { color: cores.azulClaro, fontSize: fonte.pequena + 1 },
  status: { color: cores.branco, fontSize: fonte.titulo, fontWeight: '800', marginTop: 4 },
  caixaInfo: { backgroundColor: cores.azulClaro, borderRadius: raio.md, padding: 12 },
  caixaTexto: { color: cores.azulEscuro, fontSize: fonte.normal - 1, lineHeight: 20 },
  codigo: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, alignItems: 'center', borderWidth: 2, borderColor: cores.azul },
  codigoRotulo: { color: cores.textoSuave, fontWeight: '600' },
  codigoNumero: { color: cores.azulEscuro, fontSize: 36, fontWeight: '800', letterSpacing: 4, marginVertical: 6 },
  codigoDica: { color: cores.textoSuave, fontSize: fonte.pequena + 1, textAlign: 'center' },
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, borderWidth: 1, borderColor: cores.borda, gap: 8 },
  secao: { fontSize: fonte.media, fontWeight: '700', color: cores.texto },
  texto: { color: cores.texto, lineHeight: 20 },
  pix: { backgroundColor: cores.fundo, borderRadius: raio.sm, padding: 10, color: cores.texto, fontSize: fonte.pequena + 1 },
  qr: { width: 232, height: 232, alignSelf: 'center' },
  linhaPix: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  valorPix: { fontSize: fonte.titulo, fontWeight: '800', color: cores.azulEscuro },
  prazo: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: cores.azulClaro, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  prazoTexto: { color: cores.azulEscuro, fontWeight: '800', fontVariant: ['tabular-nums'] },
  qrMoldura: { alignSelf: 'center', padding: 8, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.branco, marginVertical: 4 },
  qrTeste: { color: cores.texto, backgroundColor: cores.alertaClaro, borderRadius: raio.sm, padding: 8, fontSize: fonte.pequena + 1, textAlign: 'center' },
  passo1: { color: cores.texto, fontSize: fonte.normal - 1 },
  esperando: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pontoEsperando: { width: 10, height: 10, borderRadius: 5, backgroundColor: cores.sucesso },
  passo: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  bolinha: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: cores.borda, backgroundColor: cores.branco },
  bolinhaFeita: { backgroundColor: cores.azul, borderColor: cores.azul },
  bolinhaAtual: { width: 18, height: 18, borderRadius: 9, borderColor: cores.azulEscuro },
  passoTexto: { flex: 1, fontSize: fonte.normal, color: cores.texto },
  passoFuturo: { color: cores.textoSuave },
  passoAtual: { fontWeight: '800', color: cores.azulEscuro },
  hora: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  linha: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  itemPedido: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: cores.borda },
  fotoPedido: { width: 48, height: 52, borderRadius: raio.sm },
  item: { color: cores.texto, fontSize: fonte.normal, flexShrink: 1 },
  itemValor: { color: cores.texto, fontSize: fonte.normal, fontWeight: '700' },
  suave: { color: cores.textoSuave, fontSize: fonte.normal - 1 },
  total: { color: cores.texto, fontWeight: '800', fontSize: fonte.media },
  dev: { backgroundColor: cores.alertaClaro, borderRadius: raio.md, padding: 12, gap: 10, borderWidth: 1, borderColor: cores.alerta },
  devTexto: { color: cores.texto, fontSize: fonte.pequena + 1 },
  eventoRastreio: { borderLeftWidth: 2, borderLeftColor: cores.azul, paddingLeft: 10, gap: 2 },
  eventoTitulo: { color: cores.texto, fontWeight: '700' },
});
