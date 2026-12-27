import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { carteiraEntregador, mensagemDeErro, solicitarSaqueEntregador } from '../../src/api';
import { ListaEsqueleto, Surgir } from '../../src/animacao';
import { Botao } from '../../src/componentes/Botao';
import { ErroCarregar } from '../../src/componentes/Carregando';
import { Campo } from '../../src/componentes/Campo';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { usarDados } from '../../src/usarDados';

const STATUS: Record<string,string> = {
  SOLICITADO:'Saque solicitado', ENVIANDO:'Preparando transferência', ENVIADO:'Transferência em processamento',
  PAGO:'Pix concluído', FALHOU:'Falha no saque; valor devolvido à carteira', CANCELADO:'Cancelado',
  CREDITO_ENTREGA:'Entrega confirmada', RESERVA_SAQUE:'Valor reservado para saque', ESTORNO_SAQUE:'Valor devolvido à carteira', AJUSTE_ADMIN:'Ajuste de suporte',
};
const dataBr = (iso:string|null) => iso ? new Date(iso).toLocaleDateString('pt-BR') : '';
const centavosDe = (valor:string) => Number(valor.replace(/\D/g,'') || 0);
const textoDeCentavos = (centavos:number) => `${Math.floor(centavos/100)},${String(centavos%100).padStart(2,'0')}`;
const mascararValor = (valor:string) => {
  const digitos=valor.replace(/\D/g,'').slice(0,10);
  return digitos ? textoDeCentavos(Number(digitos)) : '';
};

/** Carteira do entregador: saldo é calculado no servidor e o saque reserva esse saldo uma única vez. */
export default function Ganhos() {
  const { dados, erro, carregando, recarregar } = usarDados(carteiraEntregador, [], 15000);
  const [erroAcao,setErroAcao] = useState('');
  const [ocupado,setOcupado] = useState(false);
  const [valorSaque,setValorSaque] = useState('');
  const [confirmarSaque,setConfirmarSaque] = useState(false);
  if (carregando && !dados) return <ListaEsqueleto comFoto={false} />;
  if (!dados) return <ErroCarregar mensagem={erro || 'Não deu para carregar.'} tentar={recarregar} />;
  const valorCentavos=centavosDe(valorSaque);
  const valorAcimaDoSaldo=valorCentavos>dados.disponivelCentavos;
  async function sacar() {
    if (!dados?.saquesHabilitados || valorCentavos < 100 || valorCentavos > dados.disponivelCentavos) return;
    setErroAcao(''); setOcupado(true);
    try { await solicitarSaqueEntregador(valorCentavos); setConfirmarSaque(false); setValorSaque(''); await recarregar(); }
    catch(e) { setErroAcao(mensagemDeErro(e)); }
    finally { setOcupado(false); }
  }
  return (
    <ScrollView style={{ flex:1,backgroundColor:cores.fundo }} contentContainerStyle={{ padding:16,gap:12 }}>
      <Surgir estilo={[s.saldo, vidro.escuro]}>
        <Text style={s.rotulo}>Saldo disponível</Text>
        <Text style={s.total}>{formatarReais(dados.disponivelCentavos)}</Text>
        <Text style={s.sub}>Ganhos de entregas confirmadas</Text>
        {dados.saquesHabilitados ? <>
        <View style={{backgroundColor:cores.branco,borderRadius:raio.md,paddingHorizontal:12,paddingTop:12}}>
          <Campo rotulo="Valor do saque" valor={valorSaque} aoMudar={(v)=>setValorSaque(mascararValor(v))} teclado="decimal-pad" placeholder="0,00" dica={`Você pode sacar até ${formatarReais(dados.disponivelCentavos)}.`} erro={valorAcimaDoSaldo ? 'O valor supera o saldo disponível.' : undefined} />
        </View>
        <Botao titulo="Solicitar saque via Pix" aoTocar={() => setConfirmarSaque(true)} carregando={ocupado} desativado={valorCentavos < 100 || valorAcimaDoSaldo || !dados.chavePixValidada} estilo={{marginTop:6}} />
        </> : <Text style={s.sub}>Saques Pix indisponíveis no momento. Seu saldo continua na carteira.</Text>}
      </Surgir>
      {!dados.chavePixCadastrada && <Text style={s.alerta}>Cadastre sua chave Pix no perfil do entregador para receber saques.</Text>}
      {dados.chavePixCadastrada && !dados.chavePixValidada && <Text style={s.alerta}>A chave Pix ainda precisa ser conferida pela equipe antes do primeiro saque.</Text>}
      {dados.disponivelCentavos < 100 && <Text style={s.nota}>O valor mínimo para solicitar saque é R$ 1,00.</Text>}
      {!!erroAcao && <Text style={s.erro}>{erroAcao}</Text>}
      <View style={s.resumo}>
        <View style={{flex:1}}><Text style={s.nota}>Ganhos acumulados</Text><Text style={s.valor}>{formatarReais(dados.ganhosAcumuladosCentavos)}</Text></View>
        <View style={{flex:1}}><Text style={s.nota}>Em processamento</Text><Text style={s.valor}>{formatarReais(dados.pendenteCentavos)}</Text></View>
      </View>
      <Text style={s.titulo}>Movimentações</Text>
      {dados.lancamentos.length === 0 && <Text style={s.nota}>As entregas concluídas aparecerão aqui.</Text>}
      {dados.lancamentos.map((l,i) => <Surgir key={`${l.tipo}-${l.em}-${i}`} ordem={i} estilo={s.linha}>
        <View style={{flex:1}}>
          <Text style={s.item}>{l.pedidoNumero ? `Pedido nº ${l.pedidoNumero}` : STATUS[l.tipo] ?? l.tipo}</Text>
          <Text style={s.nota}>{STATUS[l.tipo] ?? l.tipo} · {dataBr(l.em)}</Text>
        </View>
        <Text style={[s.valor,{color:l.valorCentavos < 0 ? cores.erro : cores.sucesso}]}>{formatarReais(l.valorCentavos)}</Text>
      </Surgir>)}
      {dados.saques.length > 0 && <>
        <Text style={s.titulo}>Saques Pix</Text>
        {dados.saques.map((x) => <View key={x.id} style={s.linha}>
          <View style={{flex:1}}><Text style={s.item}>{formatarReais(x.valorCentavos)} · {STATUS[x.status] ?? x.status}</Text><Text style={s.nota}>{dataBr(x.pagoEm ?? x.criadoEm)}{x.erro ? ` · ${x.erro}` : ''}</Text></View>
        </View>)}
      </>}
      {!!erro && <Text style={s.erro}>{erro}</Text>}
      <Confirmacao visivel={confirmarSaque} titulo="Confirmar saque via Pix?" mensagem={`Vamos solicitar ${formatarReais(valorCentavos)} para a chave Pix já validada. O saldo ficará reservado enquanto o provedor processa a transferência.`} confirmar="Confirmar saque" aoConfirmar={()=>void sacar()} aoCancelar={()=>setConfirmarSaque(false)} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  saldo:{borderRadius:raio.lg,padding:18,gap:6},rotulo:{color:cores.branco,fontWeight:'700'},total:{color:cores.branco,fontSize:fonte.titulo+8,fontWeight:'900'},sub:{color:'#DCE8FF'},
  resumo:{flexDirection:'row',gap:12,backgroundColor:cores.branco,borderRadius:raio.md,padding:14,borderWidth:1,borderColor:cores.borda},
  titulo:{color:cores.azulEscuro,fontSize:fonte.media+1,fontWeight:'800',marginTop:6},nota:{color:cores.textoSuave,fontSize:fonte.pequena+1},valor:{color:cores.azulEscuro,fontSize:fonte.media,fontWeight:'800'},
  linha:{flexDirection:'row',alignItems:'center',gap:12,backgroundColor:cores.branco,borderRadius:raio.md,padding:14,borderWidth:1,borderColor:cores.borda},item:{color:cores.texto,fontWeight:'700'},erro:{color:cores.erro},alerta:{color:cores.alerta,backgroundColor:'#FFF7E6',padding:12,borderRadius:raio.md},
});
