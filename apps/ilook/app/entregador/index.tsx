import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { formatarReais, somenteDigitos, type FormEndereco, type StatusPedido } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import * as api from '../../src/api';
import type { Corrida, EntregadorEu, OfertaCorrida, RotaCorrida } from '../../src/api/tipos';
import { BarraProgresso, Confirmado, ListaEsqueleto, Pulsar, Surgir, Tocavel } from '../../src/animacao';
import { Botao } from '../../src/componentes/Botao';
import { SairDeTodos } from '../../src/componentes/SairDeTodos';
import { IdentidadeGoogle } from '../../src/componentes/IdentidadeGoogle';
import MapaEntrega from '../../src/componentes/MapaEntrega';
import { Campo } from '../../src/componentes/Campo';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { useSessao } from '../../src/estado/sessao';
import { ligarNotificacoes, motivoSemPush, TEXTO_PUSH } from '../../src/avisos';
import { tocarSom } from '../../src/sons';
import { iniciarRastreamentoEmSegundoPlano, pararRastreamentoEmSegundoPlano, solicitarPermissaoParaFicarOnline } from '../../src/entregador/localizacao';

const ETAPAS: { status: StatusPedido; titulo: string; botao: string; proximo: StatusPedido | null }[] = [
  { status: 'ENTREGADOR_A_CAMINHO', titulo: 'Vá até a loja', botao: 'Cheguei na loja', proximo: 'ENTREGADOR_NA_LOJA' },
  { status: 'ENTREGADOR_NA_LOJA', titulo: 'Retire o pedido', botao: 'Peguei o pedido', proximo: 'EM_ROTA' },
  { status: 'EM_ROTA', titulo: 'Leve até o cliente', botao: 'Cheguei no cliente', proximo: 'ENTREGADOR_NO_DESTINO' },
  { status: 'ENTREGADOR_NO_DESTINO', titulo: 'Peça o código e entregue', botao: 'Finalizar entrega', proximo: null },
];

const enderecoTexto = (e: Partial<FormEndereco>) =>
  [e.logradouro && `${e.logradouro}, ${e.numero ?? ''}`.trim(), e.complemento, e.bairro, e.cidade && `${e.cidade}/${e.uf ?? ''}`].filter(Boolean).join(' · ');

const abrirMapa = (busca: string) => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(busca)}`);

/** GPS do navegador, usado somente quando a tela roda na web. */
const gps = (globalThis as { navigator?: { geolocation?: Geolocation } }).navigator?.geolocation;

/** Modo entregador: ficar disponível, ver corridas perto, fazer a corrida e acompanhar os ganhos. */
export default function ModoEntregador() {
  const { usuario, recarregar, sair } = useSessao();
  const [saindo,definirSaindo]=useState(false);
  const [erroSaida,definirErroSaida]=useState('');
  const [eu, setEu] = useState<EntregadorEu | null>(null);
  const [corrida, setCorrida] = useState<Corrida | null>(null);
  const [ofertas, setOfertas] = useState<OfertaCorrida[] | null>(null);
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [localizacao, setLocalizacao] = useState<'desligada' | 'ligada' | 'negada' | 'gps-desligado' | 'sem-internet'>('desligada');
  const [entregue, setEntregue] = useState<number | null>(null);
  const [pushStatus, setPushStatus] = useState('');
  const [pushOcupado, setPushOcupado] = useState(false);
  const [confirmarOnline, setConfirmarOnline] = useState(false);
  const [confirmarRevogarLocalizacao, setConfirmarRevogarLocalizacao] = useState(false);
  const ultimoEnvio = useRef(0);
  const [revisaoGPS, revisarGPS] = useState(0);
  const [somenteEmUso, limitarAoUso] = useState(false);
  useEffect(()=>{
    const assinatura=AppState.addEventListener('change',estado=>{
      if(estado==='active') revisarGPS(v=>v+1);
    });
    return ()=>assinatura.remove();
  },[]);

  const atualizar = useCallback(async () => {
    try {
      const e = await api.meuEntregador();
      setEu(e);
      if (e.situacao !== 'APROVADO') return;
      const { corrida: c } = await api.corridaAtual();
      setCorrida(c);
      const novasOfertas = !c && e.disponivel ? await api.ofertasDeCorrida() : [];
      setOfertas((anteriores) => {
        if (novasOfertas.length > 0 && (!anteriores || novasOfertas.some((n) => !anteriores.some((a) => a.pedidoId === n.pedidoId)))) {
          void tocarSom('ent_nova_corrida');
        }
        return novasOfertas;
      });
    } catch (e) {
      setAviso(api.mensagemDeErro(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      atualizar();
      const t = setInterval(atualizar, 5000);
      return () => clearInterval(t);
    }, [atualizar]),
  );

  // Envia a posição (no máximo a cada 15 s) enquanto está disponível ou numa corrida.
  const ativo = !!eu && eu.situacao === 'APROVADO' && eu.localizacaoConsentida === true && (eu.disponivel || !!corrida);
  const cadastroCarregado = !!eu;
  useEffect(() => {
    ultimoEnvio.current=0;
    limitarAoUso(false);
    setLocalizacao('desligada');
    if (!ativo) {
      if(cadastroCarregado) void pararRastreamentoEmSegundoPlano();
      return;
    }
    let cancelado = false;
    let assinatura: Location.LocationSubscription | null = null;
    const publicar = (latitude:number, longitude:number, simulada=false, precisaoMetros?:number) => {
        if(cancelado)return;
        if(simulada){ setLocalizacao('negada'); return; }
        if (Date.now() - ultimoEnvio.current < 15000) return;
        ultimoEnvio.current = Date.now();
        const envio = ultimoEnvio.current;
        api.enviarPosicao(latitude, longitude,simulada,precisaoMetros).then(() => {
          if(!cancelado && envio===ultimoEnvio.current) setLocalizacao('ligada');
        }).catch((e) => {
          if(!cancelado && envio===ultimoEnvio.current) setLocalizacao(api.mensagemDeErro(e).includes('conexão')?'sem-internet':'negada');
        });
    };
    const ligar = async () => {
      try {
        if (Platform.OS === 'web') {
          if (!gps) { setLocalizacao('negada'); return; }
          const id = gps.watchPosition((p) => publicar(p.coords.latitude,p.coords.longitude,false,p.coords.accuracy??undefined), () => setLocalizacao('negada'), { enableHighAccuracy:true,maximumAge:10000 });
          return () => gps.clearWatch(id);
        }
        const permissao = await Location.getForegroundPermissionsAsync();
        if (cancelado) return;
        if (permissao.status !== 'granted') { setLocalizacao('negada'); return; }
        const fundo=await Location.getBackgroundPermissionsAsync();
        if(cancelado)return;
        const emFundo=fundo.status==='granted' && await iniciarRastreamentoEmSegundoPlano().catch(()=>false);
        if(cancelado){await pararRastreamentoEmSegundoPlano();return;}
        limitarAoUso(!emFundo);
        const gpsAtivo=await Location.hasServicesEnabledAsync();
        if(cancelado)return;
        if(!gpsAtivo){setLocalizacao('gps-desligado');return;}
        assinatura = await Location.watchPositionAsync({ accuracy:Location.Accuracy.Balanced, timeInterval:15000,distanceInterval:25 }, (p) => publicar(p.coords.latitude,p.coords.longitude,p.mocked===true,p.coords.accuracy??undefined));
        if (cancelado) assinatura.remove();
      } catch { if (!cancelado) setLocalizacao('negada'); }
    };
    let limparWeb:(()=>void)|undefined;
    void ligar().then((limpeza) => { if(cancelado) limpeza?.(); else limparWeb=limpeza ?? undefined; });
    return () => { cancelado=true; assinatura?.remove(); limparWeb?.(); };
  }, [ativo, cadastroCarregado, revisaoGPS]);

  if (!usuario) return <Redirect href="/entrar" />;
  if (!usuario.entregador) return <Redirect href="/entregador/cadastro" />;
  if (!eu) return <ListaEsqueleto quantidade={2} comFoto={false} />;

  async function fazer(acao: () => Promise<unknown>) {
    setAviso('');
    setOcupado(true);
    try {
      await acao();
      await atualizar();
    } catch (e) {
      setAviso(api.mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function ativarAvisos(){
    setPushOcupado(true);
    const r=await ligarNotificacoes();
    setPushStatus(r.erro??TEXTO_PUSH[r.situacao]);
    setPushOcupado(false);
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.fundo }}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={estilos.cartao}>
        <View style={estilos.linha}>
          <Text style={estilos.secao}>Avisos e ofertas</Text>
          <Botao titulo="Abrir histórico" variante="texto" aoTocar={() => router.push('/entregador/notificacoes')} />
        </View>
        <Text style={estilos.nota}>{pushStatus || TEXTO_PUSH[motivoSemPush() ?? 'ligado']}</Text>
        <Botao titulo="Ativar notificações neste celular" variante="secundario" carregando={pushOcupado} aoTocar={() => void ativarAvisos()} />
      </View>
      {eu.situacao === 'EM_ANALISE' && (
        <Cartao icone="hourglass-outline" titulo="Cadastro em análise">
          <Text style={estilos.texto}>A equipe revisa seu cadastro e os documentos enviados. Quando aprovar, é só voltar aqui e ficar disponível.</Text>
          <Botao titulo="Enviar ou corrigir documentos" variante="secundario" aoTocar={() => router.push('/entregador/documentos')} />
          <Botao titulo="Atualizar" variante="secundario" aoTocar={() => fazer(recarregar)} />
        </Cartao>
      )}
      {eu.situacao === 'REPROVADO' && (
        <Cartao icone="close-circle-outline" titulo="Cadastro não aprovado" cor={cores.erro}>
          <Text style={estilos.texto}>Motivo: {eu.motivo ?? 'fale com o suporte.'}</Text>
        </Cartao>
      )}
      {eu.situacao === 'BLOQUEADO' && (
        <Cartao icone="lock-closed-outline" titulo="Acesso bloqueado" cor={cores.erro}>
          <Text style={estilos.texto}>{eu.motivo ?? 'Fale com o suporte do iLook.'}</Text>
        </Cartao>
      )}

      {eu.situacao === 'APROVADO' && !corrida && (
        <Tocavel
          accessibilityRole="switch"
          accessibilityState={{ checked: eu.disponivel }}
          aria-checked={eu.disponivel}
          disabled={ocupado}
          onPress={() => eu.disponivel
            ? fazer(async()=>{await api.revogarLocalizacaoEntregador();await pararRastreamentoEmSegundoPlano();setLocalizacao('desligada');})
            : setConfirmarOnline(true)}
          escala={0.98}
          estilo={[estilos.disponivel, eu.disponivel && vidro.disponivel]}
        >
          {eu.disponivel ? (
            <Pulsar chave={Math.floor(Date.now() / 3000)}>
              <View style={estilos.pontoOnline} />
            </Pulsar>
          ) : (
            <View style={[estilos.pontoOnline, { backgroundColor: cores.textoSuave }]} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={[estilos.disponivelTitulo, eu.disponivel && { color: cores.branco }]}>{!eu.disponivel ? 'Você está indisponível' : localizacao === 'ligada' ? 'Você está disponível' : 'Aguardando localização'}</Text>
            <Text style={[estilos.texto, eu.disponivel && { color: cores.branco }]}>{eu.disponivel ? 'Toque para parar de receber corridas.' : 'Toque para receber corridas.'}</Text>
          </View>
        </Tocavel>
      )}

      {ativo && <>
        <Text style={estilos.nota} accessibilityLiveRegion="polite">
          {localizacao==='ligada' ? 'Localização atualizada.'
            : localizacao==='sem-internet' ? 'Sem conexão. Aguardando rede para atualizar a posição.'
            : localizacao==='gps-desligado' ? 'Ative o GPS para atualizar sua posição.'
            : localizacao==='negada' ? 'Posição indisponível. Confira as permissões e o GPS. Ofertas podem usar sua última posição por até 2 minutos.'
            : 'Buscando sua posição…'}
        </Text>
        {somenteEmUso && <Text style={estilos.nota}>Rastreio disponível apenas com o app aberto. Confira a permissão em segundo plano.</Text>}
        {Platform.OS!=='web' && (localizacao==='negada'||localizacao==='gps-desligado'||somenteEmUso) &&
          <Botao variante="texto" titulo="Ajustar localização" aoTocar={()=>void (localizacao==='gps-desligado' && Platform.OS==='android'
            ? Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS') : Linking.openSettings()).catch(()=>setAviso('Abra as configurações do aparelho e confira a localização.'))}/>}
      </>}

      {!!aviso && <Text style={estilos.erro}>{aviso}</Text>}

      {corrida && <CardCorrida corrida={corrida} ocupado={ocupado} fazer={fazer} aoEntregar={(v) => setEntregue(v)} />}
      {corrida && <View style={estilos.cartao}>
        <Text style={estilos.secao}>Privacidade da localização</Text>
        {ativo ? <>
          <Text style={estilos.nota}>Você pode parar de compartilhar durante a entrega. A corrida e os códigos continuam disponíveis.</Text>
          <Botao titulo="Parar compartilhamento de localização" variante="secundario" aoTocar={()=>setConfirmarRevogarLocalizacao(true)} />
        </> : <Text style={estilos.nota}>Localização desativada. Conclua a entrega com o código do cliente.</Text>}
      </View>}

      {eu.situacao === 'APROVADO' && !corrida && eu.disponivel && (
        <>
          <Text style={estilos.secao}>Corridas perto de você</Text>
          {ofertas === null ? (
            <ListaEsqueleto quantidade={2} comFoto={false} />
          ) : ofertas.length === 0 ? (
            <View style={estilos.vazio}>
              <Pulsar chave={Math.floor(Date.now() / 2500)}>
                <Ionicons name="radio-outline" size={34} color={cores.azul} />
              </Pulsar>
              <Text style={estilos.texto}>Procurando corridas... Esta tela atualiza sozinha.</Text>
            </View>
          ) : (
            ofertas.map((o, i) => (
              <Surgir key={o.pedidoId} ordem={i} estilo={estilos.cartao}>
                <View style={estilos.linha}>
                  <Text style={estilos.seloOferta}>NOVA OFERTA</Text>
                  {o.acrescimoCentavos > 0 && <Text style={estilos.extra}>+{formatarReais(o.acrescimoCentavos)} incentivo</Text>}
                </View>
                <Text style={estilos.valorOferta}>{formatarReais(o.valorCentavos)}</Text>
                <View style={estilos.linhaRota}>
                  <View style={estilos.iconeRota}><Ionicons name="storefront-outline" size={18} color={cores.azulEletrico} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={estilos.nota}>
                      Retirada{o.distanciaColetaMetros != null ? ` · ${(o.distanciaColetaMetros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km de você` : ''}
                    </Text>
                    <Text style={estilos.localRota}>{o.loja.nome} · {o.loja.bairro}</Text>
                  </View>
                </View>
                <View style={estilos.linhaRota}>
                  <View style={estilos.iconeRota}><Ionicons name="home-outline" size={18} color={cores.azul} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={estilos.nota}>Entrega</Text>
                    <Text style={estilos.localRota}>{o.destino.bairro}</Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="cube-outline" size={16} color={cores.azulEletrico} />
                  <Text style={estilos.nota}>{o.itens} {o.itens === 1 ? 'item' : 'itens'}</Text>
                </View>
                <Botao titulo="Aceitar corrida" carregando={ocupado} aoTocar={() => fazer(async () => { await api.aceitarCorrida(o.pedidoId); void tocarSom('ent_corrida_aceita'); })} />
              </Surgir>
            ))
          )}
        </>
      )}

      {eu.situacao === 'APROVADO' && (
        <Botao titulo="Meus ganhos" variante="secundario" aoTocar={() => router.push('/entregador/ganhos')} />
      )}
      <Botao titulo="Sons e vibração" variante="secundario" aoTocar={() => router.push('/configuracoes-sons')} />
      {!!erroSaida && <Text accessibilityRole="alert" style={{color:cores.erro}}>{erroSaida}</Text>}
      <Botao titulo="Sair da conta" variante="texto" carregando={saindo} aoTocar={async()=>{
        if(saindo)return;
        definirSaindo(true);definirErroSaida('');
        try{await sair();}catch(e){definirErroSaida(api.mensagemDeErro(e));}
        finally{definirSaindo(false);}
      }}/>
      <IdentidadeGoogle vincular/>
      <SairDeTodos desativado={saindo} />
      <Botao titulo="Excluir minha conta" variante="texto" desativado={saindo} aoTocar={()=>router.push('/excluir-conta')}/>
    </ScrollView>

      {entregue !== null && (
        <View style={estilos.sobreposicao}>
          <Confirmado tamanho={84}>
            <Ionicons name="checkmark" size={48} color={cores.branco} />
          </Confirmado>
          <Text style={estilos.tituloGrande}>Entrega concluída!</Text>
          <Text style={estilos.valor}>+ {formatarReais(entregue)}</Text>
          <Botao titulo="Continuar" aoTocar={() => setEntregue(null)} estilo={{ alignSelf: 'stretch' }} />
        </View>
      )}
      <Confirmacao
        visivel={confirmarOnline}
        titulo="Permitir localização para ficar online?"
        mensagem="Enquanto você estiver disponível ou em uma entrega, o iLook usa sua localização em segundo plano para buscar ofertas próximas e mostrar o rastreio ao cliente. Não rastreamos você quando está offline; guardamos somente a última posição necessária à corrida. Você pode sair do modo online a qualquer momento."
        confirmar="Continuar"
        aoCancelar={()=>setConfirmarOnline(false)}
        aoConfirmar={()=>{void (async()=>{
          const resultado=await solicitarPermissaoParaFicarOnline();
          if(resultado==='ok'||resultado==='web'){
            setConfirmarOnline(false);
            await fazer(async()=>{
              await api.consentirLocalizacaoEntregador();
              try{
                await api.ficarDisponivel(true);
                void tocarSom('ent_online_ativado');
                if(Platform.OS!=='web'&&!await iniciarRastreamentoEmSegundoPlano()) throw new Error('Confira a permissão de rastreio em segundo plano e o GPS.');
              }catch(erro){await api.revogarLocalizacaoEntregador().catch(()=>undefined);await pararRastreamentoEmSegundoPlano();throw erro;}
            });
          }else{
            setConfirmarOnline(false);
            const mensagens={
              'sem-permissao-uso':'Permita o acesso à localização durante o uso para ficar online.',
              'sem-permissao-segundo-plano':'Sem localização em segundo plano, você pode ficar invisível quando sair do app. Permita esse acesso nas configurações para ficar online.',
              'gps-desligado':'Ative o GPS do aparelho e tente novamente.',
              ok:'',web:'',
            };
            setAviso(mensagens[resultado]);
          }
        })();}}
      />
      <Confirmacao
        visivel={confirmarRevogarLocalizacao}
        titulo="Parar de compartilhar sua localização?"
        mensagem="O iLook apagará sua última posição e não enviará novos pontos. Você ainda poderá concluir a entrega com o código do cliente."
        confirmar="Parar compartilhamento"
        aoCancelar={()=>setConfirmarRevogarLocalizacao(false)}
        aoConfirmar={()=>{setConfirmarRevogarLocalizacao(false);void fazer(async()=>{await api.revogarLocalizacaoEntregador();await pararRastreamentoEmSegundoPlano();setLocalizacao('desligada');});}}
      />
    </View>
  );
}

function CardCorrida({
  corrida: c,
  ocupado,
  fazer,
  aoEntregar,
}: {
  corrida: Corrida;
  ocupado: boolean;
  fazer: (a: () => Promise<unknown>) => Promise<void>;
  aoEntregar: (valor: number) => void;
}) {
  const [codigo, setCodigo] = useState('');
  const [codigoRetirada, setCodigoRetirada] = useState('');
  const [rota, setRota] = useState<RotaCorrida|null>(null);
  const [confirmar, setConfirmar] = useState<null | 'DESISTIR' | 'PROBLEMA'>(null);
  const i = Math.max(0, ETAPAS.findIndex((e) => e.status === c.status));
  const etapa = ETAPAS[i];
  const coletado = c.status === 'EM_ROTA' || c.status === 'ENTREGADOR_NO_DESTINO';
  const lojaBusca = c.loja.lat != null && c.loja.lng != null ? `${c.loja.lat},${c.loja.lng}` : enderecoTexto(c.loja.endereco);
  useEffect(()=>{
    let vivo=true;
    const carregar=()=>api.rotaDaCorrida(c.pedidoId).then((r)=>vivo&&setRota(r),()=>undefined);
    carregar();
    const timer=setInterval(carregar,30_000);
    return()=>{vivo=false;clearInterval(timer);};
  },[c.pedidoId,c.status]);
  const lojaPonto=c.loja.lat!=null&&c.loja.lng!=null?{lat:Number(c.loja.lat),lng:Number(c.loja.lng)}:null;
  const destino=coletado&&typeof (c.destino as any).lat==='number'&&typeof (c.destino as any).lng==='number'
    ? {lat:(c.destino as any).lat,lng:(c.destino as any).lng}:null;

  return (
    <Surgir estilo={[estilos.cartao, { borderColor: cores.azul, borderWidth: 2 }]}>
      <View style={estilos.linha}>
        <Text style={estilos.secao}>Corrida nº {c.numero}</Text>
        <Text style={estilos.valor}>{formatarReais(c.valorCentavos)}</Text>
      </View>
      {c.status === 'PROBLEMA_NA_ENTREGA' ? (
        <Text style={[estilos.texto, { color: cores.erro }]}>Problema registrado. O suporte do Ilook vai falar com você.</Text>
      ) : (
        <>
          <BarraProgresso valor={(i + 1) / ETAPAS.length} />
          <Text style={estilos.tituloEtapa}>
            {i + 1}. {etapa.titulo}
          </Text>
        </>
      )}

      <View style={estilos.bloco}>
        <Text style={estilos.rotulo}>Retirada</Text>
        <Text style={estilos.texto}>
          <Text style={{ fontWeight: '700' }}>{c.loja.nome}</Text> · {enderecoTexto(c.loja.endereco)}
        </Text>
        <View style={estilos.linhaBotoes}>
          <Botao titulo="Mapa" variante="secundario" aoTocar={() => abrirMapa(lojaBusca)} estilo={{ flex: 1 }} />
          {!!c.loja.telefone && <Botao titulo="Ligar" variante="secundario" aoTocar={() => Linking.openURL(`tel:${somenteDigitos(c.loja.telefone)}`)} estilo={{ flex: 1 }} />}
        </View>
        <MapaEntrega atual={c.posicao} loja={lojaPonto} destino={destino} polyline={rota?.rota?.polyline} altura={220} />
        {!!rota?.rota&&<Text style={estilos.nota}>{(rota.rota.metros/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})} km · cerca de {Math.max(1,Math.ceil(rota.rota.segundos/60))} min até {rota.etapa==='RETIRADA'?'a loja':'o cliente'}.</Text>}
        {(rota?.veiculo==='MOTO'||rota?.veiculo==='BICICLETA')&&!!rota.rota&&<Text style={estilos.nota}>Rota sugerida por mapa. Rotas de moto e bicicleta podem omitir restrições ou vias inadequadas; confira a sinalização local.</Text>}
      </View>

      <View style={estilos.bloco}>
        <Text style={estilos.rotulo}>Entrega</Text>
        {coletado ? (
          <>
            <Text style={estilos.texto}>
              <Text style={{ fontWeight: '700' }}>{c.destino.clienteNome}</Text> · {enderecoTexto(c.destino)}
            </Text>
            <Botao titulo="Mapa do cliente" variante="secundario" aoTocar={() => abrirMapa(enderecoTexto(c.destino))} />
          </>
        ) : (
          <Text style={estilos.texto}>
            {c.destino.bairro}, {c.destino.cidade}. O endereço completo aparece depois da retirada.
          </Text>
        )}
      </View>

      <View style={estilos.bloco}>
        <Text style={estilos.rotulo}>Itens</Text>
        {c.itens.map((it, n) => (
          <Text key={n} style={estilos.texto}>
            {it.quantidade}× {it.nome}
            {it.variacao ? ` (${it.variacao})` : ''}
          </Text>
        ))}
      </View>

      {c.status === 'ENTREGADOR_NO_DESTINO' && (
        <Campo
          rotulo="Código de entrega (o cliente vê no app)"
          valor={codigo}
          aoMudar={(v) => setCodigo(somenteDigitos(v).slice(0, 4))}
          teclado="number-pad"
          placeholder="0000"
          dica="Só peça o código com o pedido na mão do cliente."
        />
      )}
      {c.status === 'ENTREGADOR_NA_LOJA' && (
        <Campo
          rotulo="Código de retirada da loja"
          valor={codigoRetirada}
          aoMudar={(v) => setCodigoRetirada(somenteDigitos(v).slice(0, 4))}
          teclado="number-pad"
          placeholder="0000"
          dica="Peça o código ao responsável da loja depois de receber o pacote."
        />
      )}
      {c.status !== 'PROBLEMA_NA_ENTREGA' && (
        <Botao
          titulo={etapa.botao}
          carregando={ocupado}
          desativado={(c.status === 'ENTREGADOR_NO_DESTINO' && codigo.length !== 4) || (c.status === 'ENTREGADOR_NA_LOJA' && codigoRetirada.length !== 4)}
          aoTocar={() =>
            fazer(async () => {
              if (etapa.proximo === 'EM_ROTA') {
                await api.confirmarColeta(c.pedidoId, codigoRetirada);
                void tocarSom('ent_coleta_confirmada');
                return;
              }
              if (etapa.proximo) {
                await api.mudarCorrida(c.pedidoId, etapa.proximo);
                if (etapa.proximo === 'ENTREGADOR_NA_LOJA') void tocarSom('ent_chegada_loja');
                else if (etapa.proximo === 'ENTREGADOR_NO_DESTINO') void tocarSom('ent_aproximacao_destino');
                return;
              }
              await api.finalizarCorrida(c.pedidoId, codigo);
              void tocarSom('ent_entrega_concluida');
              aoEntregar(c.valorCentavos);
            })
          }
        />
      )}
      {!coletado && c.status !== 'PROBLEMA_NA_ENTREGA' && <Botao titulo="Desistir da corrida" variante="texto" aoTocar={() => setConfirmar('DESISTIR')} />}
      {coletado && <Botao titulo="Tive um problema na entrega" variante="texto" aoTocar={() => setConfirmar('PROBLEMA')} />}

      <Confirmacao
        visivel={!!confirmar}
        titulo={confirmar === 'DESISTIR' ? 'Desistir desta corrida?' : 'Registrar problema na entrega?'}
        mensagem={
          confirmar === 'DESISTIR'
            ? 'A corrida volta para outros entregadores. Desistir muitas vezes pode bloquear o seu acesso.'
            : 'Use quando não der para entregar (cliente ausente, endereço errado). O suporte do Ilook resolve com você.'
        }
        confirmar={confirmar === 'DESISTIR' ? 'Sim, desistir' : 'Registrar'}
        perigo
        aoCancelar={() => setConfirmar(null)}
        aoConfirmar={() => {
          const para = confirmar === 'DESISTIR' ? 'BUSCANDO_ENTREGADOR' : 'PROBLEMA_NA_ENTREGA';
          setConfirmar(null);
          fazer(() => api.mudarCorrida(c.pedidoId, para));
        }}
      />
    </Surgir>
  );
}

function Cartao({ icone, titulo, cor = cores.azul, children }: { icone: 'hourglass-outline' | 'close-circle-outline' | 'lock-closed-outline'; titulo: string; cor?: string; children: React.ReactNode }) {
  return (
    <Surgir estilo={estilos.cartao}>
      <View style={estilos.linhaIcone}>
        <Ionicons name={icone} size={26} color={cor} />
        <Text style={[estilos.secao, { color: cor }]}>{titulo}</Text>
      </View>
      {children}
    </Surgir>
  );
}

const estilos = StyleSheet.create({
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, gap: 10, borderWidth: 1, borderColor: cores.borda },
  linha: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  linhaIcone: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  linhaBotoes: { flexDirection: 'row', gap: 10 },
  secao: { fontSize: fonte.media, fontWeight: '800', color: cores.texto },
  tituloEtapa: { fontSize: fonte.media, fontWeight: '800', color: cores.azulEscuro },
  tituloGrande: { fontSize: fonte.titulo, fontWeight: '800', color: cores.texto },
  texto: { color: cores.texto, fontSize: fonte.normal, lineHeight: 21 },
  rotulo: { color: cores.textoSuave, fontSize: fonte.pequena + 1, fontWeight: '700', textTransform: 'uppercase' },
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  valor: { fontSize: fonte.titulo, fontWeight: '800', color: cores.sucesso },
  seloOferta: { fontSize: 11, fontWeight: '800', letterSpacing: 0.9, color: cores.azulEletrico },
  valorOferta: { fontSize: 30, fontWeight: '900', color: cores.azul },
  linhaRota: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconeRota: { width: 38, height: 38, borderRadius: 19, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  localRota: { fontWeight: '800', color: cores.azul, fontSize: fonte.normal },
  extra: { color: cores.sucesso, fontWeight: '700', backgroundColor: cores.sucessoClaro, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  erro: { color: cores.erro, textAlign: 'center' },
  bloco: { gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: cores.borda },
  disponivel: { ...vidro.secundario, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: raio.lg },
  disponivelTitulo: { fontSize: fonte.media + 1, fontWeight: '800', color: cores.texto },
  pontoOnline: { width: 16, height: 16, borderRadius: 8, backgroundColor: cores.branco },
  vazio: { alignItems: 'center', gap: 10, padding: 24 },
  sobreposicao: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: cores.branco, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
});
