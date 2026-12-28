import { useState } from 'react';
import { useRecursos } from '../src/recursos';
import { useSessao } from '../src/estado/sessao';
import { router } from 'expo-router';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatarReais, mascararDocumento, ROTULO_VEICULO } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../src/componentes/Vidro';
import { assumirAlertaEmergencia, buscarMunicipios, centralEmergenciaAdmin, confirmarSaqueFundadorAdmin, contestacoesAbertas, decidirLoja, lojasEmAnalise, lojasPixPendente, marcarRepassePago, mensagemDeErro, painelFundadorAdmin, previaSaqueFundadorAdmin, receitasFundadorAdmin, repassesAPagar, resolverAlertaEmergencia, validarPixLoja, decidirEntregador, entregadoresEmAnalise, resumoAdmin, documentoEntregadorAdmin, decidirDocumentoEntregador, saquesEntregadoresAdmin, entregasParaRevisaoAdmin, confirmarEntregaRevisadaAdmin, operacoesCidadesAdmin, salvarOperacaoCidadeAdmin } from '../src/api';
import type { ContestacaoAdmin, MinhaLoja, RepasseAdmin, EntregadorAdmin, EntregaRevisaoAdmin, OperacaoCidadeAdmin, Municipio } from '../src/api/tipos';
import { Botao } from '../src/componentes/Botao';
import { Campo } from '../src/componentes/Campo';
import { Carregando, ErroCarregar } from '../src/componentes/Carregando';
import { usarDados } from '../src/usarDados';

/** Administração do Ilook: aprovar lojas e registrar os repasses feitos às lojas. */
export default function Admin() {
  const recursos = useRecursos();
  const { usuario } = useSessao();
  const [periodoDias, setPeriodoDias] = useState<0 | 7 | 30>(0);
  const [mostrarEmergencias, setMostrarEmergencias] = useState(false);
  const dataInicio = (() => {
    const d = new Date(Date.now() - periodoDias * 86400000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
  })();
  const dataFim = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

  const resumo = usarDados(resumoAdmin, []);
  const fundador = usarDados(() => painelFundadorAdmin({ de: dataInicio, ate: dataFim }), [dataInicio, dataFim], 30_000);
  const emergencias = usarDados(() => centralEmergenciaAdmin(), [], 20_000);
  const lojas = usarDados(lojasEmAnalise, []);
  const pix = usarDados(lojasPixPendente, []);
  const contestacoes = usarDados(contestacoesAbertas, []);
  const repasses = usarDados(repassesAPagar, []);
  const entregadores = usarDados(entregadoresEmAnalise, []);
  const saques = usarDados(saquesEntregadoresAdmin, []);
  const revisoes = usarDados(entregasParaRevisaoAdmin, [], 30_000);
  const operacoes = usarDados(operacoesCidadesAdmin, []);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundoSecundario }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
      <View style={estilos.topoFundador}>
        <View style={{ flex: 1 }}>
          <Text style={estilos.seloFundador}>ILOOK / ADMINISTRAÇÃO</Text>
          <Text style={estilos.tituloFundador}>Visão geral</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {([
            [0, 'Hoje'],
            [7, '7d'],
            [30, '30d'],
          ] as const).map(([dias, rot]) => (
            <Pressable
              key={dias}
              accessibilityRole="button"
              onPress={() => setPeriodoDias(dias)}
              style={[estilos.tag, periodoDias === dias && estilos.tagAtiva]}
            >
              <Text style={periodoDias === dias ? estilos.tagTextoAtivo : estilos.tagTexto}>{rot}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {fundador.dados && (
        <>
          <View style={[estilos.heroFundador, vidro.escuro]}>
            <Text style={estilos.heroRotulo}>Receita do iLook</Text>
            <Text style={estilos.heroValor}>{formatarReais(fundador.dados.receitaPropria.totalBrutoCentavos)}</Text>
            <View style={estilos.heroLinha}>
              <Text style={estilos.heroSub}>Comissões e mensalidades</Text>
              <Text style={estilos.heroPedidos}>{fundador.dados.operacao.pedidosPagos} pedidos</Text>
            </View>
          </View>

          <View style={estilos.gradeKpi2x2}>
            <View style={estilos.kpiCard}>
              <Text style={estilos.suave}>Mercadorias</Text>
              <Text style={estilos.kpiValor}>{formatarReais(fundador.dados.vendas.mercadoriaLiquidaCentavos)}</Text>
            </View>
            <View style={estilos.kpiCard}>
              <Text style={estilos.suave}>Custos variáveis</Text>
              <Text style={estilos.kpiValor}>{formatarReais(fundador.dados.despesas.variaveisCentavos)}</Text>
            </View>
            <View style={estilos.kpiCard}>
              <Text style={estilos.suave}>Contribuição</Text>
              <Text style={estilos.kpiValor}>{formatarReais(fundador.dados.resultado.contribuicaoPedidosCentavos ?? fundador.dados.resultado.contribuicaoAntesFixosCentavos)}</Text>
            </View>
            <View style={estilos.kpiCard}>
              <Text style={estilos.suave}>Cancelamentos</Text>
              <Text style={estilos.kpiValor}>{fundador.dados.operacao.pedidosCanceladosOuRecusados}</Text>
            </View>
          </View>

          <Text style={estilos.secao}>Operação local</Text>
          <View style={estilos.operacaoBox}>
            <View style={{ flex: 1 }}>
              <Text style={estilos.suave}>Lojas abertas</Text>
              <Text style={estilos.kpiValor}>{fundador.dados.operacao.lojasAbertas}</Text>
            </View>
            <View style={estilos.divisorVertical} />
            <View style={{ flex: 1, paddingLeft: 12 }}>
              <Text style={estilos.suave}>Entregadores online</Text>
              <Text style={estilos.kpiValor}>{fundador.dados.operacao.entregadoresOnline}</Text>
            </View>
          </View>
        </>
      )}

      <ReceitasIlookMobile />

      <Pressable
        accessibilityRole="button"
        onPress={() => setMostrarEmergencias((v) => !v)}
        style={[estilos.faixaEmergencia, (emergencias.dados?.length ?? 0) === 0 && { backgroundColor: cores.branco, borderColor: cores.borda }]}
      >
        <View style={estilos.iconeEmergencia}>
          <Ionicons name="notifications-outline" size={20} color={(emergencias.dados?.length ?? 0) > 0 ? cores.alerta : cores.azul} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={estilos.titulo}>Central de emergência</Text>
          <Text style={estilos.suave}>
            {emergencias.dados?.length
              ? emergencias.dados.length === 1
                ? '1 alerta operacional aberto'
                : `${emergencias.dados.length} alertas operacionais abertos`
              : 'Nenhum alerta crítico aberto no momento'}
          </Text>
        </View>
        <Ionicons name={mostrarEmergencias ? 'chevron-up' : 'chevron-forward'} size={18} color={cores.azul} />
      </Pressable>

      {mostrarEmergencias && emergencias.dados && emergencias.dados.map((alerta: any) => (
        <AlertaEmergenciaCard key={alerta.id} alerta={alerta} aoAtualizar={() => { emergencias.recarregar(); fundador.recarregar(); }} />
      ))}

      {usuario?.admin && recursos.feed && <Botao variante="secundario" titulo="Moderar o Feed" aoTocar={()=>router.push('/admin-feed')} />}
      {usuario?.admin && recursos.rewards && <Botao variante="secundario" titulo="Gerenciar iLook Rewards" aoTocar={()=>router.push('/admin-rewards')} />}
      {resumo.dados && <View style={estilos.cartao}>
        <Text style={estilos.suave}>Lojas aprovadas: {resumo.dados.lojas_ativas} · Em análise: {resumo.dados.lojas_em_analise}</Text>
        <Text style={estilos.suave}>Pedidos com problema: {resumo.dados.pedidos_com_problema} · Solicitações abertas: {resumo.dados.pos_venda_abertas}</Text>
        <Text style={estilos.suave}>Repasses pendentes: {resumo.dados.repasses_pendentes} · {formatarReais(Number(resumo.dados.repasses_centavos))}</Text>
      </View>}
      <Text style={estilos.secao}>Operação logística por cidade</Text>
      <Text style={estilos.suave}>Uma cidade só recebe ofertas quando estiver ativada e a revisão jurídica externa estiver registrada. O código valida área, horários, modalidades e capacidade; ele não substitui a análise profissional.</Text>
      {operacoes.carregando&&!operacoes.dados?<Carregando/>:!operacoes.dados?<ErroCarregar mensagem={operacoes.erro} tentar={operacoes.recarregar}/>:<OperacaoCidadeForm existentes={operacoes.dados} aoSalvar={operacoes.recarregar}/>}

      <Text style={estilos.secao}>Entregas aguardando revisão</Text>
      <Text style={estilos.suave}>Use a conclusão manual somente após verificar a ocorrência fora do app. A decisão exige justificativa e fica registrada.</Text>
      {revisoes.carregando&&!revisoes.dados?<Carregando/>:!revisoes.dados?<ErroCarregar mensagem={revisoes.erro} tentar={revisoes.recarregar}/>:revisoes.dados.length===0?<Text style={estilos.suave}>Nenhuma entrega aguardando revisão.</Text>:revisoes.dados.map((r)=><RevisaoEntrega key={r.id} entrega={r} aoConcluir={revisoes.recarregar}/>)}
      <Text style={estilos.secao}>Lojas em análise</Text>
      {lojas.carregando && !lojas.dados ? (
        <Carregando />
      ) : !lojas.dados ? (
        <ErroCarregar mensagem={lojas.erro} tentar={lojas.recarregar} />
      ) : lojas.dados.length === 0 ? (
        <Text style={estilos.suave}>Nenhuma loja esperando.</Text>
      ) : (
        lojas.dados.map((l) => <LojaEmAnalise key={l.id} loja={l} aoDecidir={lojas.recarregar} />)
      )}

      <Text style={estilos.secao}>Entregadores em análise</Text>
      {entregadores.carregando && !entregadores.dados ? (
        <Carregando />
      ) : !entregadores.dados ? (
        <ErroCarregar mensagem={entregadores.erro} tentar={entregadores.recarregar} />
      ) : entregadores.dados.length === 0 ? (
        <Text style={estilos.suave}>Nenhum entregador esperando.</Text>
      ) : (
        entregadores.dados.map((e) => <EntregadorEmAnalise key={e.id} entregador={e} aoDecidir={entregadores.recarregar} />)
      )}

      <Text style={estilos.secao}>Saques Pix dos entregadores</Text>
      {saques.carregando && !saques.dados ? <Carregando /> : !saques.dados ? <ErroCarregar mensagem={saques.erro} tentar={saques.recarregar} /> : saques.dados.length === 0 ? (
        <Text style={estilos.suave}>Nenhum saque solicitado.</Text>
      ) : saques.dados.map((s) => <View key={s.id} style={estilos.cartao}>
        <Text style={estilos.titulo}>{s.entregador} · {formatarReais(s.valorCentavos)}</Text>
        <Text style={estilos.suave}>{s.status} · solicitado em {new Date(s.criadoEm).toLocaleString('pt-BR')}</Text>
        {s.enviadoEm && <Text style={estilos.suave}>Enviado ao provedor em {new Date(s.enviadoEm).toLocaleString('pt-BR')}</Text>}
        {s.pagoEm && <Text style={estilos.suave}>Concluído em {new Date(s.pagoEm).toLocaleString('pt-BR')}</Text>}
        {s.erro && <Text style={estilos.erro}>{s.erro}</Text>}
      </View>)}

      <Text style={estilos.secao}>Chaves Pix aguardando conferência</Text>
      {pix.carregando && !pix.dados ? <Carregando /> : !pix.dados ? <ErroCarregar mensagem={pix.erro} tentar={pix.recarregar} /> : pix.dados.length === 0 ? (
        <Text style={estilos.suave}>Nenhuma chave esperando conferência.</Text>
      ) : pix.dados.map((l) => <PixPendente key={l.id} loja={l} aoValidar={pix.recarregar} />)}

      <Text style={estilos.secao}>Chargebacks em análise</Text>
      {contestacoes.carregando && !contestacoes.dados ? <Carregando /> : !contestacoes.dados ? <ErroCarregar mensagem={contestacoes.erro} tentar={contestacoes.recarregar} /> : contestacoes.dados.length === 0 ? (
        <Text style={estilos.suave}>Nenhuma contestação aberta.</Text>
      ) : contestacoes.dados.map((c) => <Contestacao key={c.mp_caso_id} caso={c} />)}

      <Text style={estilos.secao}>Repasses a pagar</Text>
      <Text style={estilos.suave}>O sistema envia o Pix automaticamente quando o saldo estiver disponível. Esta tela mantém o registro manual para repasses ainda sem configuração de Payouts.</Text>
      {repasses.carregando && !repasses.dados ? (
        <Carregando />
      ) : !repasses.dados ? (
        <ErroCarregar mensagem={repasses.erro} tentar={repasses.recarregar} />
      ) : repasses.dados.length === 0 ? (
        <Text style={estilos.suave}>Nenhum repasse pendente.</Text>
      ) : (
        repasses.dados.map((r) => <Repasse key={r.id} repasse={r} aoPagar={repasses.recarregar} />)
      )}
    </ScrollView>
  );
}

function RevisaoEntrega({entrega,aoConcluir}:{entrega:EntregaRevisaoAdmin;aoConcluir:()=>void}){
  const [motivo,setMotivo]=useState('');const [erro,setErro]=useState('');const [ocupado,setOcupado]=useState(false);
  async function concluir(){setErro('');setOcupado(true);try{await confirmarEntregaRevisadaAdmin(entrega.id,motivo);setMotivo('');aoConcluir();}catch(e){setErro(mensagemDeErro(e));}finally{setOcupado(false);}}
  return <View style={estilos.cartao}>
    <Text style={estilos.titulo}>Pedido #{entrega.numero} · {entrega.status==='PROBLEMA_NA_ENTREGA'?'Ocorrência':'Cliente no destino'}</Text>
    <Text style={estilos.suave}>{entrega.loja_nome} · entregador: {entrega.entregador_nome??'não identificado'}</Text>
    <Text style={estilos.suave}>{entrega.tentativas_otp} registros de OTP · atualizado {new Date(entrega.atualizado_em).toLocaleString('pt-BR')}</Text>
    <Campo rotulo="Justificativa da verificação" valor={motivo} aoMudar={setMotivo} dica="Registre como a entrega foi confirmada fora do código, com pelo menos 10 caracteres." />
    <Botao titulo="Concluir após revisão" carregando={ocupado} desativado={motivo.trim().length<10} aoTocar={()=>void concluir()} />
    {!!erro&&<Text style={estilos.erro}>{erro}</Text>}
  </View>;
}

const DIAS_SEMANA=['seg','ter','qua','qui','sex','sab','dom'];
const NOMES_DIAS:Record<string,string>={seg:'Segunda',ter:'Terça',qua:'Quarta',qui:'Quinta',sex:'Sexta',sab:'Sábado',dom:'Domingo'};
function OperacaoCidadeForm({existentes,aoSalvar}:{existentes:OperacaoCidadeAdmin[];aoSalvar:()=>void}){
  const [aberto,setAberto]=useState(false);
  const [busca,setBusca]=useState('');const [opcoes,setOpcoes]=useState<Municipio[]>([]);const [municipio,setMunicipio]=useState<Municipio|null>(null);
  const [codigo,setCodigo]=useState('');const [lat,setLat]=useState('');const [lng,setLng]=useState('');const [raio,setRaio]=useState('15');
  const [maxEnt,setMaxEnt]=useState('50');const [maxPed,setMaxPed]=useState('100');
  const [horarios,setHorarios]=useState<Record<string,{abre:string;fecha:string;fechado?:boolean}>>(()=>Object.fromEntries(DIAS_SEMANA.map((d)=>[d,{abre:'08:00',fecha:'22:00'}])));
  const [fuso,setFuso]=useState('America/Sao_Paulo');const [modos,setModos]=useState<('BICICLETA'|'MOTO'|'CARRO')[]>(['BICICLETA','MOTO']);
  const [revisao,setRevisao]=useState(false);const [responsavel,setResponsavel]=useState('');const [referencia,setReferencia]=useState('');const [ativo,setAtivo]=useState(false);
  const [erro,setErro]=useState('');const [ocupado,setOcupado]=useState(false);
  async function pesquisar(){setErro('');try{setOpcoes(await buscarMunicipios(busca));}catch(e){setErro(mensagemDeErro(e));}}
  function carregar(o:OperacaoCidadeAdmin){
    setAberto(true);
    const m={codigo:o.municipioIbge,nome:o.nome,uf:o.uf,estado:'',regiao:''};setMunicipio(m);setCodigo(o.municipioIbge);setBusca(`${o.nome} - ${o.uf}`);setOpcoes([]);
    setLat(o.centro?.lat.toString()??'');setLng(o.centro?.lng.toString()??'');setRaio(String(o.raioCoberturaKm));setMaxEnt(String(o.maxEntregadores));setMaxPed(String(o.maxPedidosAbertos));setFuso(o.fusoHorario);
    setModos(o.modalidades);setRevisao(o.revisaoJuridicaExterna);setResponsavel(o.responsavelRevisao??'');setReferencia(o.referenciaRevisao??'');setAtivo(o.ativo);
    setHorarios(Object.fromEntries(DIAS_SEMANA.map((d)=>[d,o.horarios[d]??{abre:'08:00',fecha:'22:00',fechado:true}])));
  }
  async function salvar(){
    if(!municipio||municipio.codigo!==codigo){setErro('Pesquise e escolha uma cidade oficial do IBGE.');return;}
    setErro('');setOcupado(true);
    try{await salvarOperacaoCidadeAdmin({municipioIbge:codigo,ativo,centro:{lat:Number(lat),lng:Number(lng)},raioCoberturaKm:Number(raio),modalidades:modos,maxEntregadores:Number(maxEnt),maxPedidosAbertos:Number(maxPed),fusoHorario:fuso,horarios,revisaoJuridicaExterna:revisao,responsavelRevisao:responsavel,referenciaRevisao:referencia});aoSalvar();}
    catch(e){setErro(mensagemDeErro(e));}finally{setOcupado(false);}
  }
  return <>
    <Botao titulo={aberto ? 'Ocultar formulário de cidade' : 'Configurar cidade operacional'} variante="secundario" aoTocar={() => setAberto((v) => !v)} />
    {aberto && <View style={estilos.cartao}>
      <Text style={estilos.titulo}>{municipio?`Configurar ${municipio.nome}/${municipio.uf}`:'Nova cidade operacional'}</Text>
      <Campo rotulo="Buscar município" valor={busca} aoMudar={(v)=>{setBusca(v);setMunicipio(null);setCodigo('');}} dica="Digite pelo menos 2 letras e escolha um resultado IBGE." />
      <Botao titulo="Buscar cidades" variante="secundario" aoTocar={()=>void pesquisar()} />
      {opcoes.map((m)=><Pressable key={m.codigo} onPress={()=>{setMunicipio(m);setCodigo(m.codigo);setBusca(`${m.nome} - ${m.uf}`);setOpcoes([]);}} style={estilos.opcaoCidade}><Text style={estilos.suave}>{m.nome} — {m.uf} · IBGE {m.codigo}</Text></Pressable>)}
      <Campo rotulo="Latitude do centro de cobertura" valor={lat} aoMudar={setLat} teclado="decimal-pad" dica="Informe coordenadas conferidas no mapa; não use um valor aproximado inventado." />
      <Campo rotulo="Longitude do centro de cobertura" valor={lng} aoMudar={setLng} teclado="decimal-pad" />
      <Campo rotulo="Raio máximo de atendimento (km)" valor={raio} aoMudar={setRaio} teclado="decimal-pad" />
      <View style={{ gap: 6 }}>
        <Text style={estilos.suave}>Modalidades permitidas</Text>
        <View style={estilos.linha}>{(['BICICLETA','MOTO','CARRO'] as const).map((v)=><Pressable key={v} onPress={()=>setModos((a)=>a.includes(v)?a.filter((x)=>x!==v):[...a,v])} style={[estilos.tag,modos.includes(v)&&estilos.tagAtiva]}><Text style={modos.includes(v)?estilos.tagTextoAtivo:estilos.tagTexto}>{v}</Text></Pressable>)}</View>
      </View>
      <Campo rotulo="Máximo de entregadores em corridas" valor={maxEnt} aoMudar={setMaxEnt} teclado="number-pad" />
      <Campo rotulo="Máximo de pedidos simultâneos" valor={maxPed} aoMudar={setMaxPed} teclado="number-pad" />
      <Text style={estilos.titulo}>Horários por dia</Text>
      {DIAS_SEMANA.map((d)=><View key={d} style={estilos.diaOperacao}>
        <View style={estilos.linha}><Text style={[estilos.suave,{flex:1}]}>{NOMES_DIAS[d]}</Text><Text style={estilos.suave}>{horarios[d]?.fechado?'Fechado':'Aberto'}</Text><Switch value={!horarios[d]?.fechado} onValueChange={(aberto)=>setHorarios((h)=>({...h,[d]:{...h[d],fechado:!aberto}}))}/></View>
        {!horarios[d]?.fechado&&<View style={estilos.linha}><View style={{flex:1}}><Campo rotulo="Abre" valor={horarios[d]?.abre??''} aoMudar={(v)=>setHorarios((h)=>({...h,[d]:{...h[d],abre:v}}))} placeholder="08:00" /></View><View style={{flex:1}}><Campo rotulo="Fecha" valor={horarios[d]?.fecha??''} aoMudar={(v)=>setHorarios((h)=>({...h,[d]:{...h[d],fecha:v}}))} placeholder="22:00" /></View></View>}
      </View>)}
      <Campo rotulo="Fuso horário IANA" valor={fuso} aoMudar={setFuso} />
      <View style={estilos.linha}><Text style={[estilos.suave,{flex:1}]}>Revisão jurídica externa concluída</Text><Switch value={revisao} onValueChange={setRevisao}/></View>
      <Campo rotulo="Responsável pela revisão externa" valor={responsavel} aoMudar={setResponsavel} />
      <Campo rotulo="Referência interna (parecer/documento)" valor={referencia} aoMudar={setReferencia} />
      <View style={estilos.linha}><Text style={[estilos.suave,{flex:1}]}>Ativar recebimento de ofertas</Text><Switch value={ativo} onValueChange={setAtivo}/></View>
      <Text style={estilos.suave}>A cobertura V1 é um círculo a partir do centro informado. O responsável confirma que a validação ocorreu fora do sistema. O iLook não declara conformidade legal.</Text>
      <Botao titulo="Salvar configuração da cidade" carregando={ocupado} aoTocar={()=>void salvar()} />
      {!!erro&&<Text style={estilos.erro}>{erro}</Text>}
    </View>}
    {existentes.map((o)=><View key={o.municipioIbge} style={estilos.cartao}>
      <Text style={estilos.titulo}>{o.nome}/{o.uf} · {o.ativo?'Operação ativa':'Desativada'}</Text>
      <Text style={estilos.suave}>Raio {o.raioCoberturaKm} km · {o.modalidades.join(', ')||'sem modalidades'} · {o.maxEntregadores} entregadores · até {o.maxPedidosAbertos} pedidos</Text>
      <Text style={estilos.suave}>Revisão externa: {o.revisaoJuridicaExterna?'registrada':'pendente'} · atualizado {new Date(o.atualizadoEm).toLocaleString('pt-BR')}</Text>
      <Botao titulo="Editar cidade" variante="secundario" aoTocar={()=>carregar(o)} />
    </View>)}
  </>;
}

function PixPendente({ loja, aoValidar }: { loja: MinhaLoja; aoValidar: () => void }) {
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function validar() {
    setErro('');
    setOcupado(true);
    try {
      await validarPixLoja(loja.id);
      aoValidar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <View style={estilos.cartao}>
      <Text style={estilos.titulo}>{loja.nome}</Text>
      <Text style={estilos.suave}>{loja.tipoDocumento} {mascararDocumento(loja.documento)}</Text>
      <Text style={estilos.suave}>Pix {loja.recebimento.tipo === 'PIX' ? loja.recebimento.chave : 'não informado'}</Text>
      <Text style={estilos.suave}>Compare a titularidade com o cadastro da empresa antes de confirmar.</Text>
      <Botao titulo="Marcar chave conferida" aoTocar={validar} carregando={ocupado} />
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
    </View>
  );
}

function Contestacao({ caso }: { caso: ContestacaoAdmin }) {
  return (
    <View style={estilos.cartao}>
      <Text style={estilos.titulo}>{caso.nome_fantasia ?? 'Loja não localizada'}{caso.numero ? ` · pedido nº ${caso.numero}` : ''}</Text>
      {!!caso.valor_centavos && <Text style={estilos.valor}>{formatarReais(caso.valor_centavos)}</Text>}
      <Text style={estilos.suave}>Caso {caso.mp_caso_id} · pagamento {caso.mp_pagamento_id}</Text>
      {!!caso.motivo && <Text style={estilos.suave}>Motivo: {caso.motivo}</Text>}
      {!!caso.prazo_resposta && <Text style={estilos.suave}>Prazo: {caso.prazo_resposta}</Text>}
      <Text style={estilos.suave}>Repasse: {caso.repasse_status ?? 'não criado'} · sem estorno automático adicional.</Text>
    </View>
  );
}

/** Confira a CNH e a placa nos documentos antes de aprovar; a chave Pix precisa ser do CPF do entregador. */
function EntregadorEmAnalise({ entregador: e, aoDecidir }: { entregador: EntregadorAdmin; aoDecidir: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const decidir = async (decisao: 'APROVADO' | 'REPROVADO') => {
    setErro('');
    try {
      await decidirEntregador(e.id, decisao, motivo);
      aoDecidir();
    } catch (x) {
      setErro(mensagemDeErro(x));
    }
  };
  const obrigatorios = ['IDENTIDADE_FRENTE','IDENTIDADE_VERSO','SELFIE','COMPROVANTE_ENDERECO', ...(e.veiculo === 'MOTO' || e.veiculo === 'CARRO' ? ['CNH_FRENTE','CRLV'] : []), ...(e.veiculo === 'MOTO' ? ['CURSO_MOTOFRETE'] : [])];
  const aprovados = obrigatorios.every((tipo) => e.documentos.some((d) => d.tipo === tipo && d.situacao === 'APROVADO'));
  return (
    <View style={estilos.cartao}>
      <Text style={estilos.titulo}>{e.nome}</Text>
      <Text style={estilos.suave}>
        CPF {e.cpf} · {e.email} · {e.celular}
      </Text>
      <Text style={estilos.suave}>
        {ROTULO_VEICULO[e.veiculo]}
        {e.placa ? ` · placa ${e.placa} · CNH ${e.cnh} (${e.categoriaCnh}) desde ${e.primeiraHabilitacao}` : ''}
      </Text>
      <Text style={estilos.suave}>Pix: {e.chavePix}</Text>
      <Text style={estilos.titulo}>Documentos para revisão</Text>
      {e.documentos.length === 0 ? <Text style={estilos.suave}>Nenhum documento enviado.</Text> : e.documentos.map((d) => <DocumentoEntregador key={d.tipo} id={e.id} tipo={d.tipo} situacao={d.situacao} motivoAtual={d.motivo} aoAtualizar={aoDecidir} />)}
      <Botao titulo="Aprovar entregador" desativado={!aprovados} aoTocar={() => decidir('APROVADO')} />
      {!aprovados && <Text style={estilos.suave}>A aprovação do cadastro libera depois que todos os documentos obrigatórios forem aprovados.</Text>}
      <Campo rotulo="Motivo (para reprovar)" valor={motivo} aoMudar={setMotivo} />
      <Botao titulo="Reprovar" variante="texto" aoTocar={() => decidir('REPROVADO')} />
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
    </View>
  );
}

const rotulosDocumento: Record<string,string> = { IDENTIDADE_FRENTE:'Identidade — frente', IDENTIDADE_VERSO:'Identidade — verso', SELFIE:'Selfie', COMPROVANTE_ENDERECO:'Comprovante de endereço', CNH_FRENTE:'CNH — frente', CRLV:'CRLV do veículo', CURSO_MOTOFRETE:'Curso de motofrete' };
function DocumentoEntregador({ id, tipo, situacao, motivoAtual, aoAtualizar }: { id:string; tipo:string; situacao:string; motivoAtual:string|null; aoAtualizar:()=>void }) {
  const [imagem,setImagem] = useState<{mime:string;imagemBase64:string}|null>(null);
  const [motivo,setMotivo] = useState('');
  const [erro,setErro] = useState('');
  const [ocupado,setOcupado] = useState(false);
  const [visivel,setVisivel] = useState(false);
  async function abrir() {
    setErro(''); setVisivel(true);
    if (imagem) return;
    try { setImagem(await documentoEntregadorAdmin(id,tipo)); } catch (e) { setErro(mensagemDeErro(e)); }
  }
  async function revisar(decisao:'APROVADO'|'CORRECAO') {
    setErro(''); setOcupado(true);
    try { await decidirDocumentoEntregador(id,tipo,decisao,motivo); setVisivel(false); aoAtualizar(); }
    catch(e) { setErro(mensagemDeErro(e)); }
    finally { setOcupado(false); }
  }
  return <View style={estilos.docLinha}>
    <View style={{flex:1}}><Text style={estilos.suave}>{rotulosDocumento[tipo] ?? tipo}</Text><Text style={estilos.suave}>{situacao === 'APROVADO' ? 'Aprovado' : situacao === 'CORRECAO' ? `Correção: ${motivoAtual ?? 'solicitar nova imagem'}` : 'Aguardando análise'}</Text></View>
    <Botao titulo="Revisar" variante="secundario" aoTocar={() => void abrir()} />
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={() => setVisivel(false)}>
      <View style={estilos.modalFundo}><View style={estilos.modalCartao}>
        <Text style={estilos.titulo}>{rotulosDocumento[tipo] ?? tipo}</Text>
        {imagem ? <Image source={{uri:`data:${imagem.mime};base64,${imagem.imagemBase64}`}} resizeMode="contain" style={estilos.imagemDoc} /> : <Text style={estilos.suave}>Carregando imagem protegida…</Text>}
        <Campo rotulo="Motivo, se precisar de correção" valor={motivo} aoMudar={setMotivo} />
        {!!erro && <Text style={estilos.erro}>{erro}</Text>}
        <Botao titulo="Aprovar documento" carregando={ocupado} desativado={!imagem} aoTocar={() => void revisar('APROVADO')} />
        <Botao titulo="Solicitar correção" variante="secundario" carregando={ocupado} desativado={!imagem} aoTocar={() => void revisar('CORRECAO')} />
        <Botao titulo="Fechar" variante="texto" aoTocar={() => setVisivel(false)} />
      </View></View>
    </Modal>
  </View>;
}

function LojaEmAnalise({ loja, aoDecidir }: { loja: MinhaLoja; aoDecidir: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const decidir = async (aprovar: boolean) => {
    setErro('');
    try {
      await decidirLoja(loja.id, aprovar, motivo);
      aoDecidir();
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };
  return (
    <View style={estilos.cartao}>
      <Text style={estilos.titulo}>{loja.nome}</Text>
      <Text style={estilos.suave}>
        {loja.razaoSocial} · {loja.tipoDocumento} {mascararDocumento(loja.documento)}
      </Text>
      <Text style={estilos.suave}>
        {loja.endereco.logradouro}, {loja.endereco.numero} · {loja.endereco.bairro}, {loja.endereco.cidade}/{loja.endereco.uf}
      </Text>
      <Text style={estilos.suave}>
        Recebimento: {loja.recebimento.tipo === 'PIX' ? `Pix ${loja.recebimento.chave}` : `Banco ${loja.recebimento.banco} ag. ${loja.recebimento.agencia} conta ${loja.recebimento.conta}`}
      </Text>
      <Botao titulo="Aprovar" aoTocar={() => decidir(true)} />
      <Campo rotulo="Motivo (para reprovar)" valor={motivo} aoMudar={setMotivo} />
      <Botao titulo="Reprovar" variante="texto" aoTocar={() => decidir(false)} />
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
    </View>
  );
}

function Repasse({ repasse: r, aoPagar }: { repasse: RepasseAdmin; aoPagar: () => void }) {
  const [comprovante, setComprovante] = useState('');
  const [erro, setErro] = useState('');
  return (
    <View style={estilos.cartao}>
      <Text style={estilos.titulo}>
        {r.nome_fantasia} · pedido nº {r.numero}
      </Text>
      <Text style={estilos.valor}>{formatarReais(r.valor_centavos)}</Text>
      <Text style={estilos.suave}>Previsto para {r.previsto_para.split('-').reverse().join('/')}</Text>
      <Text style={estilos.suave}>
        Para: {r.recebimento.tipo === 'PIX' ? `Pix ${r.recebimento.chave}` : `Banco ${r.recebimento.banco} ag. ${r.recebimento.agencia} conta ${r.recebimento.conta}`}
      </Text>
      <Campo rotulo="Comprovante (ID do Pix)" valor={comprovante} aoMudar={setComprovante} />
      <Botao
        titulo="Marcar como pago"
        variante="secundario"
        aoTocar={async () => {
          setErro('');
          try {
            await marcarRepassePago(r.id, comprovante);
            aoPagar();
          } catch (e) {
            setErro(mensagemDeErro(e));
          }
        }}
      />
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
    </View>
  );
}

const SELO_SIM_V7 = 'SIMULAÇÃO — SEM VALOR BANCÁRIO';
const lerCentavosMob = (v: string) => Number(v.replace(/\D/g, '') || 0);
const mascararValorMob = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 10);
  if (!d) return '';
  const c = Number(d);
  return `${Math.floor(c / 100)},${String(c % 100).padStart(2, '0')}`;
};

function ReceitasIlookMobile() {
  const { dados, erro, recarregar } = usarDados(() => receitasFundadorAdmin(), [], 25_000);
  const [aberto, setAberto] = useState(false);
  const [modalidade, setModalidade] = useState<'MENSALIDADE' | 'COMISSAO' | 'CONJUNTO'>('MENSALIDADE');
  const [valMens, setValMens] = useState('');
  const [valCom, setValCom] = useState('');
  const [previa, setPrevia] = useState<any>(null);
  const [senha, setSenha] = useState('');
  const [msg, setMsg] = useState('');
  const [errAcao, setErrAcao] = useState('');
  const [ocupado, setOcupado] = useState(false);

  if (!dados) {
    if (!erro) return null;
    return null; // Admin comum sem permissão fundador_financeiro não exibe tesouraria
  }
  const usarSim = !dados.saquesReaisHabilitados && !!dados.simulacaoDisponivel;

  async function revisar(sacarTudo: boolean) {
    setErrAcao('');
    setMsg('');
    setPrevia(null);
    setOcupado(true);
    try {
      const p = await previaSaqueFundadorAdmin({
        modalidade,
        sacarTudo,
        simulado: usarSim,
        valorMensalidadesCentavos: !sacarTudo && modalidade !== 'COMISSAO' ? lerCentavosMob(valMens) : undefined,
        valorComissoesCentavos: !sacarTudo && modalidade !== 'MENSALIDADE' ? lerCentavosMob(valCom) : undefined,
      });
      setPrevia(p);
    } catch (e) {
      setErrAcao(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar() {
    if (!previa) return;
    setErrAcao('');
    setMsg('');
    setOcupado(true);
    try {
      const r = await confirmarSaqueFundadorAdmin({
        confirmacaoId: previa.confirmacaoId,
        senha,
        simulado: Boolean(previa.simulado),
      });
      setPrevia(null);
      setSenha('');
      setValMens('');
      setValCom('');
      setMsg(r.simulado ? `Saque simulado ${formatarReais(r.valorSolicitadoCentavos)} (${SELO_SIM_V7}).` : `Saque Pix ${formatarReais(r.valorSolicitadoCentavos)} registrado.`);
      recarregar();
    } catch (e) {
      setErrAcao(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <View style={estilos.cartao}>
      <Pressable onPress={() => setAberto((v) => !v)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={estilos.seloFundador}>FINANCEIRO · RECEITAS DO ILOOK</Text>
          <Text style={estilos.titulo}>Disponível para sacar agora: {formatarReais(dados.disponivelParaSacarAgoraCentavos)}</Text>
          <Text style={estilos.suave}>
            Mensalidades {formatarReais(dados.cartoes.mensalidades.disponivelCentavos)} · Comissões {formatarReais(dados.cartoes.comissoes.disponivelCentavos)} · Terceiros protegidos {formatarReais(dados.obrigacoesTerceirosProtegidasCentavos)}
          </Text>
        </View>
        <Ionicons name={aberto ? 'chevron-up' : 'chevron-down'} size={20} color={cores.azul} />
      </Pressable>

      {aberto && (
        <View style={{ gap: 10, marginTop: 8 }}>
          {usarSim && <Text style={{ color: '#7a5200', backgroundColor: cores.alertaClaro, padding: 8, borderRadius: raio.md, fontSize: 12, fontWeight: '700' }}>Saques reais desligados · {SELO_SIM_V7}</Text>}
          <View style={estilos.linha}>
            {([['MENSALIDADE', 'Sacar mensalidades'], ['COMISSAO', 'Sacar comissões'], ['CONJUNTO', 'Sacar as duas']] as const).map(([m, rot]) => (
              <Pressable key={m} onPress={() => { setModalidade(m); setPrevia(null); }} style={[estilos.tag, modalidade === m && estilos.tagAtiva]}>
                <Text style={modalidade === m ? estilos.tagTextoAtivo : estilos.tagTexto}>{rot}</Text>
              </Pressable>
            ))}
          </View>
          {modalidade !== 'COMISSAO' && (
            <Campo rotulo="Mensalidades (R$)" valor={valMens} aoMudar={(v) => setValMens(mascararValorMob(v))} teclado="decimal-pad" placeholder="0,00" />
          )}
          {modalidade !== 'MENSALIDADE' && (
            <Campo rotulo="Comissões (R$)" valor={valCom} aoMudar={(v) => setValCom(mascararValorMob(v))} teclado="decimal-pad" placeholder="0,00" />
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Botao titulo="Revisar valor" carregando={ocupado} aoTocar={() => void revisar(false)} /></View>
            <View style={{ flex: 1 }}><Botao titulo="Sacar tudo" variante="secundario" carregando={ocupado} aoTocar={() => void revisar(true)} /></View>
          </View>
          {previa && (
            <View style={[estilos.cartao, { borderColor: cores.azulEletrico }]}>
              <Text style={estilos.titulo}>Confirmação reforçada</Text>
              <Text style={estilos.suave}>
                Total: {formatarReais(previa.valorSolicitadoCentavos)} · Tarifa: {formatarReais(previa.tarifaTransferenciaCentavos)} · Destino: {previa.destino.chaveMascarada}
              </Text>
              <Text style={estilos.suave}>
                Restante: mensalidades {formatarReais(previa.saldoRestanteMensalidadesCentavos)} · comissões {formatarReais(previa.saldoRestanteComissoesCentavos)}
              </Text>
              <Campo rotulo="Senha do fundador" valor={senha} aoMudar={setSenha} senha />
              <Botao titulo={previa.simulado ? 'Confirmar saque simulado' : 'Confirmar Pix'} carregando={ocupado} desativado={senha.length < 6} aoTocar={() => void confirmar()} />
            </View>
          )}
          {!!msg && <Text style={{ color: cores.sucesso, fontWeight: '700' }}>{msg}</Text>}
          {!!errAcao && <Text style={estilos.erro}>{errAcao}</Text>}
        </View>
      )}
    </View>
  );
}

function AlertaEmergenciaCard({ alerta, aoAtualizar }: { alerta: any; aoAtualizar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function assumir() {
    setErro('');
    setOcupado(true);
    try {
      await assumirAlertaEmergencia(alerta.id, Number(alerta.versao ?? 1));
      aoAtualizar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  async function resolver() {
    setErro('');
    setOcupado(true);
    try {
      await resolverAlertaEmergencia(alerta.id, motivo, Number(alerta.versao ?? 1));
      setMotivo('');
      aoAtualizar();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(false);
    }
  }

  const rotuloUrgencia: Record<string, string> = { CRITICA: 'Crítica', ALTA: 'Alta', MEDIA: 'Média' };
  const rotuloStatus: Record<string, string> = { ABERTO: 'Aberto', EM_ATENDIMENTO: 'Em atendimento', RESOLVIDO: 'Resolvido' };

  return (
    <View style={[estilos.cartao, { borderColor: cores.alerta }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <View style={{ backgroundColor: alerta.urgencia === 'CRITICA' ? cores.erroClaro : cores.alertaClaro, paddingHorizontal: 8, paddingVertical: 3, borderRadius: raio.pilula }}>
          <Text style={{ color: alerta.urgencia === 'CRITICA' ? cores.erro : cores.alerta, fontSize: fonte.pequena, fontWeight: '800' }}>
            {rotuloUrgencia[alerta.urgencia] ?? alerta.urgencia}
          </Text>
        </View>
        <Text style={estilos.suave}>{rotuloStatus[alerta.status] ?? alerta.status}{alerta.responsavel_nome ? ` · ${alerta.responsavel_nome}` : ''}</Text>
      </View>
      <Text style={estilos.titulo}>{alerta.titulo}</Text>
      <Text style={estilos.suave}>{alerta.resumo}</Text>
      <Text style={estilos.suave}>Próxima ação: {alerta.proxima_acao}</Text>
      {alerta.status === 'ABERTO' && <Botao titulo="Assumir caso" variante="secundario" carregando={ocupado} aoTocar={() => void assumir()} />}
      {alerta.status === 'EM_ATENDIMENTO' && (
        <>
          <Campo rotulo="Justificativa da resolução" valor={motivo} aoMudar={setMotivo} dica="Descreva a ação tomada (mínimo 10 caracteres)." />
          <Botao titulo="Marcar como resolvido" carregando={ocupado} desativado={motivo.trim().length < 10} aoTocar={() => void resolver()} />
        </>
      )}
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
    </View>
  );
}

const estilos = StyleSheet.create({
  topoFundador: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  seloFundador: { fontSize: 11, fontWeight: '800', letterSpacing: 0.9, color: cores.azulEletrico },
  tituloFundador: { fontSize: fonte.grande, fontWeight: '900', color: cores.azul, marginTop: 2 },
  heroFundador: { borderRadius: raio.lg, padding: 20, gap: 6 },
  heroRotulo: { color: cores.azulTextoClaro, fontSize: fonte.normal, fontWeight: '600' },
  heroValor: { color: cores.branco, fontSize: 34, fontWeight: '900' },
  heroLinha: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  heroSub: { color: cores.azulClaro, fontSize: fonte.pequena + 1 },
  heroPedidos: { color: cores.branco, fontWeight: '800', fontSize: fonte.pequena + 1 },
  gradeKpi2x2: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: { flexBasis: '47%', flexGrow: 1, backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, gap: 4, borderWidth: 1, borderColor: cores.borda },
  kpiValor: { fontSize: fonte.titulo - 2, fontWeight: '900', color: cores.azul },
  operacaoBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: cores.branco, borderRadius: raio.lg, padding: 16, borderWidth: 1, borderColor: cores.borda },
  divisorVertical: { width: 1, height: 38, backgroundColor: cores.borda },
  faixaEmergencia: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: cores.alertaClaro, borderRadius: raio.lg, padding: 14, borderWidth: 1, borderColor: '#F3D28B' },
  iconeEmergencia: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FCE9BE', alignItems: 'center', justifyContent: 'center' },
  secao: { fontSize: fonte.media + 1, fontWeight: '800', color: cores.azulEscuro, marginTop: 4 },
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 14, gap: 6, borderWidth: 1, borderColor: cores.borda },
  titulo: { fontWeight: '800', color: cores.texto, fontSize: fonte.normal + 1 },
  valor: { fontWeight: '800', color: cores.azulEscuro, fontSize: fonte.titulo },
  suave: { color: cores.textoSuave },
  erro: { color: cores.erro },
  docLinha: { flexDirection:'row', alignItems:'center', gap:8, paddingVertical:6, borderTopWidth:1, borderTopColor:cores.borda },
  modalFundo: { flex:1, backgroundColor:'rgba(3,14,44,0.75)', justifyContent:'center', padding:18 },
  modalCartao: { backgroundColor:cores.branco, borderRadius:raio.lg, padding:16, gap:10, maxHeight:'95%' },
  imagemDoc: { width:'100%', height:360, backgroundColor:cores.fundo, borderRadius:raio.md },
  opcaoCidade:{padding:12,borderWidth:1,borderColor:cores.borda,borderRadius:raio.md,backgroundColor:cores.fundo},
  linha:{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},
  tag:{paddingVertical:8,paddingHorizontal:10,borderRadius:raio.md,borderWidth:1,borderColor:cores.borda,backgroundColor:cores.branco},
  tagAtiva:{backgroundColor:cores.azulEscuro,borderColor:cores.azulEscuro},
  tagTexto:{color:cores.texto,fontSize:fonte.pequena,fontWeight:'700'},
  tagTextoAtivo:{color:cores.branco,fontSize:fonte.pequena,fontWeight:'700'},
  diaOperacao:{borderTopWidth:1,borderTopColor:cores.borda,paddingTop:8},
});
