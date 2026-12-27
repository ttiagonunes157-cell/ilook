import { useCallback, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Redirect, Stack, useFocusEffect } from 'expo-router';
import { calcularTaxaEntrega, formatarReais, lerReais, mascararDinheiro } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { atualizarChavePix, atualizarMinhaLoja, desconectarMelhorEnvio, enviarImagemLoja, iniciarConexaoMelhorEnvio, mensagemDeErro, minhaLoja, removerImagemLoja } from '../../src/api';
import type { MinhaLoja } from '../../src/api/tipos';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { Carregando, ErroCarregar } from '../../src/componentes/Carregando';
import { LogoLoja } from '../../src/componentes/CartaoLoja';
import { SeletorFoto } from '../../src/componentes/Foto';
import { useSessao } from '../../src/estado/sessao';
import { FORMATOS } from '../../src/fotos';
import { Surgir, Tocavel } from '../../src/animacao';

type Modo = 'FIXA' | 'DISTANCIA';
const DIAS = [['seg','Segunda'],['ter','Terça'],['qua','Quarta'],['qui','Quinta'],['sex','Sexta'],['sab','Sábado'],['dom','Domingo']] as const;
type Agenda = Record<(typeof DIAS)[number][0],{abre:string;fecha:string;fechado:boolean}>;
const AGENDA_PADRAO: Agenda = { seg:{abre:'09:00',fecha:'18:00',fechado:false},ter:{abre:'09:00',fecha:'18:00',fechado:false},qua:{abre:'09:00',fecha:'18:00',fechado:false},qui:{abre:'09:00',fecha:'18:00',fechado:false},sex:{abre:'09:00',fecha:'18:00',fechado:false},sab:{abre:'09:00',fecha:'13:00',fechado:false},dom:{abre:'09:00',fecha:'13:00',fechado:true} };
const UFS_BR = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

/** "2", "2,5" ou "2.5" → número; vazio ou texto → NaN. */
const lerNumero = (v: string) => (v.trim() === '' ? NaN : Number(v.replace(',', '.')));
const mostrarNumero = (n: number) => String(n).replace('.', ',');
/** Valor em reais nos campos: zero aparece como "0,00" (a máscara sozinha deixaria vazio). */
const reais = (centavos: number) => (centavos === 0 ? '0,00' : mascararDinheiro(String(centavos)));
/** Campo de dinheiro vazio vale R$ 0,00, como o "0,00" de exemplo mostra. */
const lerValor = (v: string) => (v.trim() === '' ? 0 : lerReais(v));
const soNumero = (v: string) => v.replace(/[^\d,]/g, '').replace(/,(?=.*,)/g, '').slice(0, 5);

async function posicaoDaLoja() {
  if (Platform.OS === 'web') {
    return new Promise<GeolocationCoordinates>((ok, falhou) => {
      if (!navigator.geolocation) return falhou(new Error('GPS indisponível neste navegador.'));
      navigator.geolocation.getCurrentPosition(p=>ok(p.coords),
        ()=>falhou(new Error('Confira a permissão de localização do navegador e tente novamente.')),
        {enableHighAccuracy:true, maximumAge:0, timeout:20000});
    });
  }
  const permissao=await Location.requestForegroundPermissionsAsync();
  if (!permissao.granted) throw new Error('Permita o acesso à localização durante o uso para marcar a loja.');
  if (!await Location.hasServicesEnabledAsync()) throw new Error('Ative a localização do aparelho para marcar a loja.');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ponto=await Promise.race([
      Location.getCurrentPositionAsync({ accuracy:Location.Accuracy.High }),
      new Promise<never>((_,falhou)=>{timer=setTimeout(()=>falhou(new Error('Sem sinal de GPS. Tente novamente na entrada da loja.')),20000);}),
    ]);
    if(ponto.mocked) throw new Error('Desative a localização simulada para marcar a loja.');
    return ponto.coords;
  } finally {clearTimeout(timer);}
}

/** Aparência da loja (logo e capa) e entrega (taxa e tempo). */
export default function ConfiguracoesDaLoja() {
  const { usuario, carregando } = useSessao();
  const [loja, setLoja] = useState<MinhaLoja | null>(null);
  const [erroCarregar, setErroCarregar] = useState('');
  const [taxa, setTaxa] = useState('');
  const [tempoMin, setTempoMin] = useState('');
  const [tempoMax, setTempoMax] = useState('');
  const [chavePix, setChavePix] = useState('');
  const [modo, setModo] = useState<Modo>('FIXA');
  const [base, setBase] = useState('');
  const [kmIncluidos, setKmIncluidos] = useState('');
  const [porKm, setPorKm] = useState('');
  const [raio, setRaio] = useState('');
  const [acrescimo, setAcrescimo] = useState('');
  const [mapasLigados, setMapasLigados] = useState<boolean | null>(null);
  const [mostrarErros, setMostrarErros] = useState(false);
  const [salvando, setSalvando] = useState<'' | 'pix' | 'entrega' | 'local'>('');
  const [resultadoPix, setResultadoPix] = useState<{ ok: boolean; texto: string } | null>(null);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [retiradaHabilitada,setRetiradaHabilitada] = useState(false);
  const [agendaAtiva,setAgendaAtiva] = useState(false);
  const [horarios,setHorarios] = useState<Agenda>(AGENDA_PADRAO);
  const [ufsAtendidas,setUfsAtendidas] = useState<string[]>([]);
  const [prazoPreparacao,setPrazoPreparacao] = useState('1');
  const [conectandoTransportadora,setConectandoTransportadora] = useState(false);

  const preencher = (l: MinhaLoja) => {
    setLoja(l);
    setTaxa(reais(l.taxaEntregaCentavos));
    setTempoMin(String(l.tempoMinutos[0]));
    setTempoMax(String(l.tempoMinutos[1]));
    setChavePix(l.recebimento.tipo === 'PIX' ? l.recebimento.chave : '');
    if (l.frete) {
      setModo(l.frete.modo);
      setBase(reais(l.frete.baseCentavos));
      setKmIncluidos(mostrarNumero(l.frete.kmIncluidos));
      setPorKm(reais(l.frete.porKmCentavos));
      setRaio(mostrarNumero(l.frete.raioKm));
    }
    setAcrescimo(reais(l.acrescimoMaximoEntregadorCentavos ?? 0));
    setRetiradaHabilitada(!!l.retiradaHabilitada);
    setUfsAtendidas(l.ufsAtendidas ?? []);
    setPrazoPreparacao(String(l.prazoPreparacaoDias ?? 1));
    const agenda = l.horarios as Partial<Agenda> | undefined;
    setAgendaAtiva(!!agenda && Object.keys(agenda).length > 0);
    if (agenda && Object.keys(agenda).length) {
      setHorarios(Object.fromEntries(DIAS.map(([k])=>[k,{...AGENDA_PADRAO[k],...(agenda[k]??{})}])) as Agenda);
    }
    atualizarLoja(l);
  };
  /** Só a loja (prévia, localização, Pix): não apaga o que a pessoa digitou e ainda não salvou. */
  const atualizarLoja = (l: MinhaLoja) => {
    setLoja(l);
    if (l.mapasLigados !== undefined) setMapasLigados(l.mapasLigados);
  };
  const carregar = useCallback(() => {
    minhaLoja().then(preencher, (e) => setErroCarregar(mensagemDeErro(e)));
  }, []);
  useFocusEffect(carregar);

  if (carregando) return <Carregando />;
  if (!usuario) return <Redirect href="/entrar" />;
  if (!usuario.loja) return <Redirect href="/lojista/cadastro" />;
  if (!loja) return erroCarregar ? <ErroCarregar mensagem={erroCarregar} tentar={carregar} /> : <Carregando />;

  const centavos = lerValor(taxa);
  const min = Number(tempoMin);
  const max = Number(tempoMax);
  const erroTaxa = centavos === null || centavos > 10000 ? 'Taxa entre R$ 0,00 e R$ 100,00.' : undefined;
  const erroMin = !Number.isInteger(min) || min < 5 ? 'Mínimo de 5 minutos.' : undefined;
  const erroMax = !Number.isInteger(max) || max < min || max > 240 ? 'Maior ou igual ao mínimo, até 240.' : undefined;
  // Mesmos limites do servidor.
  const baseC = lerValor(base);
  const porKmC = lerValor(porKm);
  const kmInc = lerNumero(kmIncluidos);
  const raioKm = lerNumero(raio);
  const acrescimoC = lerValor(acrescimo);
  const porDistancia = modo === 'DISTANCIA';
  const erroBase = porDistancia && (baseC === null || baseC > 10000) ? 'Entre R$ 0,00 e R$ 100,00.' : undefined;
  const erroKm = porDistancia && !(kmInc >= 0 && kmInc <= 50) ? 'Entre 0 e 50 km.' : undefined;
  const erroPorKm = porDistancia && (porKmC === null || porKmC > 2000) ? 'Entre R$ 0,00 e R$ 20,00.' : undefined;
  const erroRaio = porDistancia && !(raioKm >= 0.5 && raioKm <= 50) ? 'Entre 0,5 e 50 km.' : undefined;
  const erroAcrescimo = acrescimoC === null || acrescimoC > 1000 ? 'Entre R$ 0,00 e R$ 10,00.' : undefined;
  const erroPrazoPreparacao = !Number.isInteger(Number(prazoPreparacao)) || Number(prazoPreparacao) < 0 || Number(prazoPreparacao) > 30 ? 'Use um prazo de 0 a 30 dias.' : undefined;
  const errosEntrega = [erroTaxa, erroMin, erroMax, erroBase, erroKm, erroPorKm, erroRaio, erroAcrescimo, erroPrazoPreparacao];

  // Exemplos com os valores digitados (a mesma conta do servidor).
  const exemplos =
    porDistancia && !erroBase && !erroKm && !erroPorKm && !erroRaio
      ? [1, 3, 5, 8]
          .filter((km) => km <= raioKm)
          .map((km) => ({
            km,
            taxa: calcularTaxaEntrega(km * 1000, { baseCentavos: baseC!, kmIncluidos: kmInc, porKmCentavos: porKmC!, minimoCentavos: baseC! }),
          }))
      : [];

  async function salvarEntrega() {
    setMostrarErros(true);
    setResultado(null);
    if (errosEntrega.some(Boolean)) return;
    setSalvando('entrega');
    try {
      preencher(
        await atualizarMinhaLoja({
          taxaEntregaCentavos: centavos!,
          tempoMin: min,
          tempoMax: max,
          modoTaxa: modo,
          acrescimoMaximoEntregadorCentavos: acrescimoC!,
          retiradaHabilitada,
          ufsAtendidas,
          prazoPreparacaoDias: Number(prazoPreparacao),
          horarios: agendaAtiva ? horarios : {},
          ...(porDistancia
            ? { freteBaseCentavos: baseC!, freteKmIncluidos: kmInc, fretePorKmCentavos: porKmC!, raioEntregaKm: raioKm }
            : {}),
        }),
      );
      setResultado({ ok: true, texto: 'Entrega atualizada.' });
    } catch (e) {
      setResultado({ ok: false, texto: mensagemDeErro(e) });
    } finally {
      setSalvando('');
    }
  }

  async function marcarLocalizacao() {
    setResultado(null);
    setSalvando('local');
    try {
      const {latitude,longitude,accuracy}=await posicaoDaLoja();
      if (accuracy==null || !Number.isFinite(accuracy) || accuracy>100) throw new Error('Localização imprecisa. Ative a localização precisa e tente na entrada da loja.');
      atualizarLoja(await atualizarMinhaLoja({localizacao:{lat:latitude,lng:longitude}}));
      setResultado({ok:true,texto:'Localização da loja salva.'});
    } catch (e) {
      setResultado({ok:false,texto:mensagemDeErro(e)});
    } finally {setSalvando('');}
  }

  async function salvarPix() {
    setResultadoPix(null);
    setSalvando('pix');
    try {
      const l = await atualizarChavePix(chavePix);
      atualizarLoja(l);
      setChavePix(l.recebimento.tipo === 'PIX' ? l.recebimento.chave : chavePix);
      setResultadoPix({ ok: true, texto: 'Chave salva. A equipe precisa conferir antes do próximo repasse automático.' });
    } catch (e) {
      setResultadoPix({ ok: false, texto: mensagemDeErro(e) });
    } finally {
      setSalvando('');
    }
  }

  const imagem = (qual: 'logo' | 'capa') => ({
    aoEscolher: async (f: { base64: string }) => setLoja(await enviarImagemLoja(qual, f.base64)),
    aoRemover: async () => setLoja(await removerImagemLoja(qual)),
  });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundo }} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Fotos e entrega' }} />

      <View style={estilos.cartao}>
        <Text style={estilos.titulo}>Como os clientes veem sua loja</Text>
        <View style={estilos.previa}>
          <LogoLoja loja={loja} tamanho={56} />
          <View style={{ flex: 1 }}>
            <Text style={estilos.nome}>{loja.nome}</Text>
            <Text style={estilos.suave}>
              {loja.categoria} · {loja.bairro}
            </Text>
          </View>
        </View>
      </View>

      <View style={estilos.cartao}>
        <Text style={estilos.titulo}>Chave Pix de recebimento</Text>
        <Text style={estilos.suave}>O valor entra na fila de repasse depois que o cliente confirma a entrega. Se mudar a chave, a conferência é refeita antes de enviar dinheiro.</Text>
        <Campo rotulo="Chave Pix" valor={chavePix} aoMudar={setChavePix} teclado="default" placeholder="CPF, CNPJ, e-mail, celular +55 ou chave aleatória" />
        <Text style={{ color: loja.pixValidado ? cores.sucesso : cores.textoSuave }}>
          {loja.pixValidado ? 'Chave conferida pela equipe.' : 'Chave aguardando conferência da equipe.'}
        </Text>
        {resultadoPix && <Text style={{ color: resultadoPix.ok ? cores.sucesso : cores.erro }}>{resultadoPix.texto}</Text>}
        <Botao titulo="Salvar chave Pix" aoTocar={salvarPix} carregando={salvando === 'pix'} desativado={!!salvando} />
      </View>

      <View style={estilos.cartao}>
        <SeletorFoto
          titulo="Logo"
          dica="Aparece na lista de lojas. Quadrado, de preferência com fundo branco."
          caminho={loja.logoUrl}
          formato={FORMATOS.logo}
          {...imagem('logo')}
        />
        <SeletorFoto
          titulo="Capa"
          dica="Foto larga no topo da sua loja: a fachada, a vitrine ou os produtos arrumados."
          caminho={loja.capaUrl}
          formato={FORMATOS.capa}
          {...imagem('capa')}
        />
      </View>

      <View style={estilos.cartao}>
        <Text style={estilos.titulo}>Retirada e horário de funcionamento</Text>
        <View style={estilos.configLinha}><View style={{flex:1}}><Text style={estilos.nome}>Aceitar retirada no balcão</Text><Text style={estilos.suave}>O cliente paga sem frete e confirma a retirada no app.</Text></View><Switch value={retiradaHabilitada} onValueChange={setRetiradaHabilitada} trackColor={{true:cores.azul}} /></View>
        <View style={estilos.configLinha}><View style={{flex:1}}><Text style={estilos.nome}>Abrir e fechar automaticamente</Text><Text style={estilos.suave}>Quando desligado, vale o botão manual de loja aberta/fechada.</Text></View><Switch value={agendaAtiva} onValueChange={(v)=>{setAgendaAtiva(v);if(v&&!loja.horarios||v&&!Object.keys(loja.horarios??{}).length)setHorarios(AGENDA_PADRAO);}} trackColor={{true:cores.azul}} /></View>
        {agendaAtiva && DIAS.map(([chave,dia])=><View key={chave} style={estilos.diaAgenda}>
          <Text style={estilos.diaTitulo}>{dia}</Text>
          <Switch value={!horarios[chave].fechado} onValueChange={(aberto)=>setHorarios((h)=>({...h,[chave]:{...h[chave],fechado:!aberto}}))} trackColor={{true:cores.azul}} />
          {horarios[chave].fechado ? <Text style={estilos.suave}>Fechado</Text> : <View style={estilos.horas}><Campo rotulo="Abre" valor={horarios[chave].abre} aoMudar={(v)=>setHorarios((h)=>({...h,[chave]:{...h[chave],abre:v.slice(0,5)}}))} placeholder="09:00"/><Campo rotulo="Fecha" valor={horarios[chave].fecha} aoMudar={(v)=>setHorarios((h)=>({...h,[chave]:{...h[chave],fecha:v.slice(0,5)}}))} placeholder="18:00"/></View>}
        </View>)}
        <Text style={estilos.suave}>Horários usam o fuso de Brasília. Pedidos só podem ser pagos durante o horário aberto.</Text>
      </View>

      <View style={estilos.cartao}>
        <Text style={estilos.titulo}>Entrega</Text>
        <Text style={estilos.suave}>Como calcular a taxa que o cliente paga:</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {(['FIXA', 'DISTANCIA'] as Modo[]).map((m) => {
            const ativo = m === modo;
            return (
              <Tocavel
                key={m}
                accessibilityRole="radio"
                accessibilityState={{ checked: ativo }}
                onPress={() => setModo(m)}
                escala={0.97}
                estilo={[estilos.opcao, ativo && estilos.opcaoAtiva]}
              >
                <Text style={[estilos.opcaoTitulo, ativo && { color: cores.azulEscuro }]}>{m === 'FIXA' ? 'Taxa fixa' : 'Pela distância'}</Text>
                <Text style={estilos.opcaoTexto}>{m === 'FIXA' ? 'Mesmo valor para qualquer endereço.' : 'Mais perto paga menos.'}</Text>
              </Tocavel>
            );
          })}
        </View>

        <Campo
          rotulo={porDistancia ? 'Taxa quando não der para medir (R$)' : 'Taxa de entrega (R$)'}
          valor={taxa}
          aoMudar={setTaxa}
          mascara={mascararDinheiro}
          teclado="number-pad"
          placeholder="0,00"
          erro={mostrarErros ? erroTaxa : undefined}
          dica={porDistancia ? 'Usada se o endereço do cliente não for achado no mapa.' : 'O cliente paga junto com o pedido.'}
        />

        {porDistancia && (
          <Surgir estilo={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Campo rotulo="Valor inicial (R$)" valor={base} aoMudar={setBase} mascara={mascararDinheiro} teclado="number-pad" erro={mostrarErros ? erroBase : undefined} />
              </View>
              <View style={{ flex: 1 }}>
                <Campo rotulo="Km já incluídos" valor={kmIncluidos} aoMudar={(v) => setKmIncluidos(soNumero(v))} teclado="decimal-pad" erro={mostrarErros ? erroKm : undefined} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Campo rotulo="Cada km a mais (R$)" valor={porKm} aoMudar={setPorKm} mascara={mascararDinheiro} teclado="number-pad" erro={mostrarErros ? erroPorKm : undefined} />
              </View>
              <View style={{ flex: 1 }}>
                <Campo rotulo="Entrega até (km)" valor={raio} aoMudar={(v) => setRaio(soNumero(v))} teclado="decimal-pad" erro={mostrarErros ? erroRaio : undefined} />
              </View>
            </View>
            {exemplos.length > 0 && (
              <View style={estilos.exemplos}>
                <Text style={estilos.exemplosTitulo}>Exemplos (distância pelas ruas, arredondado para cima em R$ 0,50)</Text>
                {exemplos.map((e) => (
                  <Text key={e.km} style={estilos.suave}>
                    {e.km} km → {formatarReais(e.taxa)}
                  </Text>
                ))}
              </View>
            )}
            {mapasLigados === false && (
              <Text style={estilos.aviso}>
                O serviço de mapas do Ilook ainda não está ligado. Até ligar, não dá para medir a distância e o cliente paga a taxa fixa acima.
              </Text>
            )}
          </Surgir>
        )}
        <Text style={estilos.suave}>
          {loja.localizacaoDefinida ? 'Retirada marcada no mapa.' : 'Marque a entrada da loja para orientar o entregador.'}
        </Text>
        <Botao titulo={loja.localizacaoDefinida ? 'Marcar de novo (estou na loja)' : 'Usar minha localização (estou na loja)'}
          variante="secundario" aoTocar={marcarLocalizacao} carregando={salvando === 'local'} desativado={!!salvando} />

        <Campo
          rotulo="Ajuda para achar entregador: até (R$)"
          valor={acrescimo}
          aoMudar={setAcrescimo}
          mascara={mascararDinheiro}
          teclado="number-pad"
          placeholder="0,00"
          erro={mostrarErros ? erroAcrescimo : undefined}
          dica="Se ninguém aceitar a corrida, o valor do entregador sobe R$ 2,00 a cada 30 segundos até este limite. Esse valor sai da sua parte do pedido. R$ 0,00 = nunca aumentar."
        />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Campo rotulo="Tempo mínimo (min)" valor={tempoMin} aoMudar={(v) => setTempoMin(v.replace(/\D/g, '').slice(0, 3))} teclado="number-pad" erro={mostrarErros ? erroMin : undefined} />
          </View>
          <View style={{ flex: 1 }}>
            <Campo rotulo="Tempo máximo (min)" valor={tempoMax} aoMudar={(v) => setTempoMax(v.replace(/\D/g, '').slice(0, 3))} teclado="number-pad" erro={mostrarErros ? erroMax : undefined} />
          </View>
        </View>
        {resultado && <Text style={{ color: resultado.ok ? cores.sucesso : cores.erro }}>{resultado.texto}</Text>}
        <Botao titulo="Salvar entrega e horários" aoTocar={salvarEntrega} carregando={salvando === 'entrega'} desativado={!!salvando} />
      </View>

      <View style={estilos.cartao}>
        <Text style={estilos.titulo}>Entregas e frete nacional</Text>
        <Text style={estilos.suave}>Seu CEP de expedição: {loja.endereco.cep}. A cotação usa as embalagens cadastradas em cada produto e os preços atuais do Melhor Envio.</Text>
        <Campo rotulo="Prazo para preparar o pedido (dias)" valor={prazoPreparacao} aoMudar={(v)=>setPrazoPreparacao(v.replace(/\D/g,'').slice(0,2))} teclado="number-pad" erro={mostrarErros ? erroPrazoPreparacao : undefined} dica="Este prazo será somado ao prazo informado pela transportadora." />
        <Text style={estilos.suave}>Estados para os quais você aceita enviar</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {UFS_BR.map((uf) => {
            const ativa = ufsAtendidas.includes(uf);
            return <Tocavel key={uf} accessibilityRole="checkbox" accessibilityState={{ checked: ativa }} onPress={()=>setUfsAtendidas((lista)=>ativa?lista.filter((x)=>x!==uf):[...lista,uf])} estilo={[estilos.ufChip,ativa&&estilos.ufChipAtiva]}><Text style={[estilos.ufChipTexto,ativa&&estilos.ufChipTextoAtivo]}>{uf}</Text></Tocavel>;
          })}
        </View>
        <Text style={estilos.suave}>A loja precisa ter CEP de origem válido. O comprador escolhe uma cotação real no checkout; sem peso ou dimensões, o produto não poderá ser enviado.</Text>
        {loja.entregaNacionalDisponivel
          ? <Text style={{ color: cores.sucesso, fontWeight: '700' }}>Conta do Melhor Envio conectada. Ao voltar da autorização, reabra esta tela para atualizar o status.</Text>
          : <Botao titulo="Conectar conta do Melhor Envio" carregando={conectandoTransportadora} aoTocar={async()=>{
              setConectandoTransportadora(true); setResultado(null);
              try { const {url}=await iniciarConexaoMelhorEnvio(); await Linking.openURL(url); }
              catch(e) { setResultado({ok:false,texto:mensagemDeErro(e)}); }
              finally { setConectandoTransportadora(false); }
            }} />}
        {loja.entregaNacionalDisponivel && <Botao titulo="Desconectar conta" variante="texto" desativado={conectandoTransportadora} aoTocar={async()=>{
          setConectandoTransportadora(true);
          try { await desconectarMelhorEnvio(); preencher(await minhaLoja()); setResultado({ok:true,texto:'Conta do Melhor Envio desconectada.'}); }
          catch(e) { setResultado({ok:false,texto:mensagemDeErro(e)}); }
          finally { setConectandoTransportadora(false); }
        }} />}
        {!!resultado && <Text style={{color:resultado.ok?cores.sucesso:cores.erro}}>{resultado.texto}</Text>}
        <Botao titulo="Salvar regiões e prazo" variante="secundario" aoTocar={salvarEntrega} carregando={salvando === 'entrega'} desativado={!!salvando || !!erroPrazoPreparacao} />
      </View>
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, gap: 10, borderWidth: 1, borderColor: cores.borda },
  titulo: { fontSize: fonte.media, fontWeight: '800', color: cores.texto },
  previa: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nome: { fontSize: fonte.media, fontWeight: '700', color: cores.texto },
  suave: { color: cores.textoSuave },
  opcao: { flex: 1, borderWidth: 1.5, borderColor: cores.borda, borderRadius: raio.md, padding: 12, gap: 4 },
  opcaoAtiva: { borderColor: cores.azul, backgroundColor: cores.azulClaro },
  opcaoTitulo: { fontSize: fonte.normal + 1, fontWeight: '700', color: cores.texto },
  opcaoTexto: { fontSize: fonte.pequena + 1, color: cores.textoSuave },
  exemplos: { backgroundColor: cores.fundo, borderRadius: raio.md, padding: 12, gap: 2 },
  exemplosTitulo: { fontWeight: '700', color: cores.texto, marginBottom: 4 },
  aviso: { backgroundColor: cores.alertaClaro, borderRadius: raio.md, padding: 10, color: cores.texto },
  ufChip: { ...vidro.claro, minWidth: 44, paddingHorizontal: 10, paddingVertical: 9, alignItems: 'center', borderRadius: raio.pilula },
  ufChipAtiva: vidro.escuro,
  ufChipTexto: { color: cores.texto, fontSize: fonte.pequena, fontWeight: '700' },
  ufChipTextoAtivo: { color: cores.branco },
  configLinha: { flexDirection:'row', alignItems:'center', gap:8, paddingVertical:6 },
  diaAgenda: { flexDirection:'row', alignItems:'center', gap:8, borderTopWidth:1, borderTopColor:cores.borda, paddingTop:8 },
  diaTitulo: { width:68, color:cores.texto, fontWeight:'700' },
  horas: { flex:1, flexDirection:'row', gap:8 },
});
