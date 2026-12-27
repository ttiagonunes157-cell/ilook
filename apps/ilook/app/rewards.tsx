import { useState } from 'react';
import { Modal, RefreshControl, ScrollView, Share, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores } from '@ilook/ui';
import { formatarReais } from '@ilook/shared';
import { BarraProgresso, Esqueleto, Pulsar, Surgir, Tocavel, useMovimentoReduzido } from '../src/animacao';
import { mensagemDeErro } from '../src/api';
import { data, desconto, enviarConvite, meusRewards, TIPOS } from '../src/api/rewards';
import { Abas, s, useToqueRewards } from '../src/componentes/BeneficiosRewards';
import { Botao } from '../src/componentes/Botao';
import { Campo } from '../src/componentes/Campo';
import { ErroCarregar } from '../src/componentes/Carregando';
import { useSessao } from '../src/estado/sessao';
import { useRecursos } from '../src/recursos';
import { usarDados } from '../src/usarDados';

const estados: Record<string, string> = {
  PENDENTE: 'Pendente', LIBERADO: 'Liberado', REVERTIDO: 'Revertido', EXPIRADO: 'Expirado',
  EFETIVADO: 'Concluído', EM_ANALISE: 'Em análise',
};

export default function Rewards() {
  const { usuario, carregando } = useSessao();
  const { rewards } = useRecursos();
  if (carregando) return <Esqueleto altura={120} />;
  if (!rewards) return <Text style={s.pagina}>O iLook Rewards está indisponível agora.</Text>;
  if (!usuario) return <ScrollView contentContainerStyle={[s.pagina,{flexGrow:1,justifyContent:'center'}]}>
    <Surgir><View style={{borderRadius:24,backgroundColor:cores.azul,padding:22,gap:16}}>
      <View style={{backgroundColor:cores.azulEletrico,alignSelf:'flex-start',padding:14,borderRadius:19}}>
        <Ionicons name="ribbon-outline" color="white" size={32}/>
      </View>
      <Text style={{color:'white',fontWeight:'800',fontSize:25}}>Do Bronze ao Black</Text>
      <Text style={{color:'#DFEBFF',fontSize:16,lineHeight:24}}>Compras concluídas em lojas participantes podem render pontos. Acompanhe seu nível e descubra cupons disponíveis para você.</Text>
    </View></Surgir>
    <Text style={[s.detalhe,{textAlign:'center'}]}>Cada campanha define quais compras pontuam e quando os pontos ficam disponíveis.</Text>
    <Botao titulo="Entrar para ver meus pontos" aoTocar={() => router.replace({pathname:'/entrar',params:{voltar:'/rewards'}})} />
  </ScrollView>;
  return <MinhaConta key={usuario.id} />;
}

function Vazio({ texto }: { texto: string }) {
  return <View style={s.vazio}><Ionicons name="sparkles-outline" color={cores.azulEletrico} size={27} />
    <Text style={[s.detalhe, { textAlign: 'center' }]}>{texto}</Text></View>;
}

function MinhaConta() {
  const { dados: r, erro, recarregar } = usarDados(meusRewards, []);
  const [aba, setAba] = useState('Benefícios');
  const [aberto, abrir] = useState(false);
  const [codigo, digitar] = useState('');
  const [alerta, avisar] = useState('');
  const [sucesso, confirmar] = useState(false);
  const [ocupado, esperar] = useState(false);
  const [atualizando, atualizar] = useState(false);
  const reduzido = useMovimentoReduzido();
  const toque = useToqueRewards();
  if (erro) return <ErroCarregar mensagem={erro} tentar={recarregar} />;
  if (!r) return <View style={s.pagina}><Esqueleto altura={202} /><Esqueleto largura="64%" /><Esqueleto altura={104} /></View>;
  const proximo = r.niveis.find(n => n.ordem === r.nivel.ordem + 1);
  const progresso = proximo ? (r.disponivel - r.nivel.minimo) / (proximo.minimo - r.nivel.minimo) : 1;
  const compartilhar = async () => {
    try { await Share.share({ message: `Meu convite do iLook Rewards é ${r.codigo}. Use o código na área Rewards antes do seu primeiro pedido.` }); }
    catch (e) { avisar(mensagemDeErro(e)); }
  };
  async function validar() {
    esperar(true);
    avisar('');
    try {
      await enviarConvite(codigo.trim());
      confirmar(true);
      toque();
      await recarregar();
    } catch (e) { avisar(mensagemDeErro(e)); }
    finally { esperar(false); }
  }
  return <ScrollView contentContainerStyle={s.pagina} keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={atualizando} onRefresh={async () => { atualizar(true); await recarregar(); atualizar(false); }} />}>
    <Surgir estilo={s.faixa}>
      <View style={s.fileira}>
        <Text style={[s.titulo,s.claro]}>iLook {r.nivel.nome}</Text>
        <Ionicons name="ribbon-outline" size={30} color={cores.azulBrilho} />
      </View>
      <Pulsar chave={r.disponivel}><Text style={s.saldo}>{r.disponivel.toLocaleString('pt-BR')} pts</Text></Pulsar>
      <Text style={s.gelo}>Disponíveis agora · {r.pendente} pendentes</Text>
      <BarraProgresso valor={progresso} cor={cores.azulBrilho} />
      <Text style={[s.rotulo,s.claro]}>{proximo ? `Faltam ${proximo.minimo-r.disponivel} pontos para o ${proximo.nome}` : 'Você está no nível mais alto'}</Text>
      {r.proxima && <Text style={s.gelo}>Próximo vencimento em {data(r.proxima)}</Text>}
    </Surgir>
    <Tocavel accessibilityRole="button" estilo={s.fileira} onPress={() => abrir(true)}>
      <Text style={[s.rotulo,s.azul]}>Como funcionam os pontos e os níveis?</Text>
      <Ionicons name="help-circle-outline" color={cores.azulEletrico} size={24} />
    </Tocavel>
    <Abas opcoes={['Benefícios','Extrato','Ganhar pontos']} atual={aba} escolher={setAba} />
    {aba === 'Benefícios' && <Surgir estilo={{ gap: 13 }}>
      <Text style={s.titulo}>Meus cupons</Text>
      {!r.beneficios.length && <Vazio texto="Nenhum cupom disponível para seu nível agora. Veja as campanhas para ganhar pontos." />}
      {r.beneficios.map(c => <Tocavel key={c.loja_id+c.codigo} accessibilityRole="link" estilo={s.caixa} onPress={() => router.push(`/loja/${c.loja_id}`)}>
        <View style={s.fileira}><Text style={[s.titulo,{ flex: 1 }]}>{desconto(c)} em {c.loja}</Text><Ionicons name="ticket-outline" color={cores.azulEletrico} size={24} /></View>
        <Text style={s.codigo}>{c.codigo}</Text>
        <Text style={s.detalhe}>Selecione ao finalizar a compra{c.minimo_centavos ? ` a partir de ${formatarReais(c.minimo_centavos)}` : ''}.{c.termina_em ? ` Até ${data(c.termina_em)}.` : ''}</Text>
        <Text style={[s.rotulo,s.azul]}>Visitar loja →</Text>
      </Tocavel>)}
      <Text style={s.titulo}>Lojas participantes</Text>
      {!r.lojas.length && <Text style={s.detalhe}>Nenhuma loja participante disponível.</Text>}
      {r.lojas.map(l => <Tocavel key={l.id} accessibilityRole="link" estilo={[s.fileira,s.opcao]} onPress={() => router.push(`/loja/${l.id}`)}>
        <Text style={[s.rotulo,{flex:1}]}>{l.nome}</Text><Ionicons name="arrow-forward" size={18} color={cores.azul} />
      </Tocavel>)}
    </Surgir>}
    {aba === 'Extrato' && <Surgir>
      <Text style={s.titulo}>Últimas movimentações</Text>
      {!r.movimentos.length && <Vazio texto="Quando uma compra elegível for concluída, seus pontos aparecerão aqui." />}
      {r.movimentos.map(m => <View key={m.id} style={s.item}>
        <View style={s.fileira}><Text style={[s.rotulo,{flex:1}]}>{m.motivo}</Text>
          <Text style={[s.titulo,m.valor > 0 ? s.azul : s.erro]}>{m.valor > 0 ? '+' : ''}{m.valor} pts</Text>
        </View>
        <Text style={s.detalhe}>{data(m.criado_em)} · {estados[m.status]} · {TIPOS[m.origem]}</Text>
        {m.status === 'PENDENTE' && <Text style={s.detalhe}>Liberação prevista em {data(m.libera_em)}</Text>}
        {['PENDENTE','LIBERADO','EM_ANALISE'].includes(m.status) && <Text style={s.detalhe}>Vencimento em {data(m.expira_em)}</Text>}
      </View>)}
    </Surgir>}
    {aba === 'Ganhar pontos' && <Surgir estilo={{gap:12}}>
      <Text style={s.titulo}>Campanhas ativas</Text>
      {!r.campanhas.length && <Vazio texto="Ainda não há campanhas em andamento." />}
      {r.campanhas.map(c => <View key={c.id} style={s.caixa}>
        <Text style={[s.rotulo,s.azul]}>{c.pontos} pontos-base · {TIPOS[c.tipo]}</Text>
        <Text style={s.titulo}>{c.nome}</Text>
        <Text style={s.detalhe}>{c.loja ?? (c.tipo === 'PARCEIRA' ? 'Lojas participantes' : 'Todas as lojas')}{c.tipo === 'META' ? ` · ${c.meta}ª compra` : ''}{c.minimo_centavos ? ` · mínimo de ${formatarReais(c.minimo_centavos)}` : ''}</Text>
        <Text style={s.detalhe}>Até {c.limite_cliente} por pessoa e {c.limite_total} no total{c.termina_em ? ` até ${data(c.termina_em)}` : ''}. Liberação {c.dias_liberacao ? `em ${c.dias_liberacao} dias` : 'na entrega'}. Validade de {c.dias_validade} dias.</Text>
      </View>)}
      {r.campanhas.some(c => c.tipo === 'INDICACAO') && <View style={s.caixa}>
        <Text style={s.titulo}>Convide alguém</Text>
        <Text style={s.detalhe}>Você ganha pontos quando uma pessoa com conta mais recente usa seu código e conclui a primeira compra elegível.</Text>
        <Text selectable style={s.codigo}>{r.codigo}</Text>
        <Botao titulo="Compartilhar convite" variante="secundario" aoTocar={compartilhar} />
        {r.podeIndicar && <>
          <Campo rotulo="Recebeu um convite?" valor={codigo} aoMudar={v=>digitar(v.trim().toUpperCase().slice(0,16))} maiusculas dica="Use uma vez, antes do primeiro pedido." />
          <Botao titulo="Registrar convite" carregando={ocupado} desativado={codigo.length!==16} aoTocar={validar} />
        </>}
        {sucesso && <Text accessibilityLiveRegion="polite" style={s.azul}>Convite registrado.</Text>}
        {!!alerta && <Text accessibilityRole="alert" style={s.erro}>{alerta}</Text>}
      </View>}
    </Surgir>}
    <Modal visible={aberto} transparent animationType={reduzido?'none':'slide'} onRequestClose={() => abrir(false)}>
      <View style={s.modal}><View style={s.folha}><ScrollView contentContainerStyle={{ gap:15,paddingBottom:36 }}>
        <Text accessibilityRole="header" style={s.titulo}>Guia do iLook Rewards</Text>
        <Text style={s.detalhe}>Os pontos são promocionais e determinam seu nível pelo saldo disponível. Eles não têm valor em dinheiro. Não há resgate em dinheiro, transferência ou cashback.</Text>
        {r.niveis.map(n => <View key={n.ordem} style={s.fileira}>
          <Text style={s.rotulo}>iLook {n.nome}</Text><Text style={s.detalhe}>{n.minimo} pts · {(n.multiplicador_bps/10000).toLocaleString('pt-BR')}×</Text>
        </View>)}
        <Text style={s.detalhe}>Compras pagas e entregues nas condições de cada campanha somam pontos. O valor mínimo considera os produtos após descontos, sem frete. As campanhas podem acumular. O multiplicador é o do nível anterior à compra.</Text>
        <Text style={s.detalhe}>Contestações e devoluções em análise suspendem os pontos. Cancelamentos, estornos, devoluções concluídas e vencimentos retiram pontos e podem alterar seu nível. Os cupons dependem da loja e são revalidados na compra.</Text>
        <Botao titulo="Entendi" aoTocar={() => abrir(false)} />
      </ScrollView></View></View>
    </Modal>
  </ScrollView>;
}
