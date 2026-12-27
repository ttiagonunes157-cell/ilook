import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { cores, fonte, raio } from '@ilook/ui';
import { Tocavel } from '../animacao';

export type Opcao = { variacao:string|null; tamanho:string; cor:string };
export type Agenda = { elegivel:false } | {
  elegivel:true; produto:string; loja:string; endereco:string; opcoes:Opcao[]; horarios:string[]; duracao:number; automatica:boolean;
};
export type Reserva = Opcao & {
  id:string; versao:number; estado:string; produto:string; produtoId:string; loja:string; endereco:string;
  inicio:string; fim:string; codigo?:string; reagendar:boolean; cancelar:boolean;
  historico:{evento:string; ator:string; estado:string; inicio:string; em:string}[];
};
export const estados:Record<string,string> = {
  AGUARDANDO:'Aguardando confirmação', CONFIRMADA:'Confirmada', PRONTA:'Pronta para experimentar',
  PRESENTE:'Cliente presente', COMPRA_REALIZADA:'Compra realizada', SEM_COMPRA:'Finalizada sem compra',
  CANCELADA:'Cancelada', EXPIRADA:'Expirada', NAO_COMPARECEU:'Não comparecimento',
};
const fuso = { timeZone:'America/Sao_Paulo' };
const dataLocal = new Intl.DateTimeFormat('pt-BR',{...fuso,weekday:'short',day:'2-digit',month:'2-digit'});
const horaLocal = new Intl.DateTimeFormat('pt-BR',{...fuso,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const dia = (s:string) => dataLocal.format(new Date(s));
export const hora = (s:string) => horaLocal.format(new Date(s));
export function sucesso() { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(()=>{}); }
export function Destaque({titulo,texto}:{titulo:string;texto:string}) {
  return <View style={s.destaque}>
    <View style={s.linha}><Ionicons name="shirt-outline" size={21} color={cores.branco}/><Text style={s.rotulo}>RESERVE E EXPERIMENTE</Text></View>
    <Text accessibilityRole="header" style={s.titulo}>{titulo}</Text>
    <Text style={s.subtitulo}>{texto}</Text>
  </View>;
}
export function Escolha({texto,ativa,tocar}:{texto:string;ativa:boolean;tocar:()=>void}) {
  return <Tocavel accessibilityRole="radio" accessibilityState={{checked:ativa}} onPress={tocar} estilo={[s.opcao,ativa && s.ativa]}>
    <Text style={[s.forte,ativa && {color:cores.branco}]}>{texto}</Text>
  </Tocavel>;
}
export const s = StyleSheet.create({
  tela:{ flex:1,backgroundColor:cores.fundoSecundario },
  area:{ padding:16,gap:14,paddingBottom:48,maxWidth:720,width:'100%',alignSelf:'center' },
  destaque:{ padding:20,gap:9,borderRadius:raio.lg,backgroundColor:cores.azul },
  rotulo:{ fontSize:11,fontWeight:'800',letterSpacing:1.3,color:cores.azulClaro },
  titulo:{ color:cores.branco,fontSize:fonte.titulo+2,fontWeight:'900' },
  subtitulo:{ color:cores.azulClaro,fontSize:fonte.normal,lineHeight:21 },
  card:{ padding:16,gap:10,borderRadius:raio.lg,backgroundColor:cores.branco,borderWidth:1,borderColor:cores.borda },
  linha:{ flexDirection:'row',alignItems:'center',gap:9,flexWrap:'wrap' },
  secao:{ fontWeight:'800',fontSize:fonte.media+1,color:cores.azul },
  forte:{ fontWeight:'700',fontSize:fonte.normal,color:cores.azul },
  nota:{ color:cores.textoSuave,fontSize:fonte.normal,lineHeight:21 },
  azul:{ color:cores.azulEletrico,fontWeight:'700',fontSize:fonte.normal },
  opcao:{ minHeight:44,borderWidth:1,borderColor:cores.borda,borderRadius:raio.md,paddingHorizontal:14,justifyContent:'center',backgroundColor:cores.branco },
  ativa:{ backgroundColor:cores.azulEletrico,borderColor:cores.azulEletrico },
  faixa:{ backgroundColor:cores.azulClaro,padding:13,borderRadius:raio.md,gap:5 },
  erro:{ color:cores.erro,fontWeight:'600',lineHeight:20 },
  divisor:{ borderTopWidth:1,borderTopColor:cores.borda,paddingTop:10,gap:8 },
  codigo:{ color:cores.azul,fontSize:25,letterSpacing:3,fontWeight:'800',alignSelf:'center' },
});
