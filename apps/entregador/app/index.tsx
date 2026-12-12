import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { cores, fonte, raio } from '@ilook/ui';
import { Carregando } from '../../ilook/src/componentes/Carregando';
import { useSessao } from '../../ilook/src/estado/sessao';

export default function Inicio() {
  const { usuario, carregando } = useSessao();
  if (carregando) return <Carregando />;
  if (usuario) return <Redirect href="/entregador" />;
  return <View style={s.tela}>
    <View style={s.formaTopo}/><View style={s.formaBaixo}/>
    <View style={s.marca}><Text style={s.nome}>iLook</Text><Text style={s.entregador}>ENTREGADOR</Text></View>
    <Text style={s.chamada}>Trabalhe com o iLook.</Text>
    <Text style={s.sub}>Receba entregas das lojas parceiras, acompanhe cada corrida e veja seus ganhos com clareza.</Text>
    <Pressable accessibilityRole="button" style={s.primario} onPress={() => router.push('/entrar')}><Text style={s.primarioTexto}>Entrar</Text></Pressable>
    <Pressable accessibilityRole="button" style={s.secundario} onPress={() => router.push('/entregador/cadastro')}><Text style={s.secundarioTexto}>Quero me cadastrar</Text></Pressable>
    <Text style={s.rodape}>Rápido · Seguro · Confiável</Text>
  </View>;
}

const s = StyleSheet.create({
  tela:{flex:1,backgroundColor:cores.branco,justifyContent:'center',padding:28,gap:14,overflow:'hidden'},
  formaTopo:{position:'absolute',width:280,height:280,borderRadius:140,backgroundColor:cores.azulClaro,top:-160,right:-130},
  formaBaixo:{position:'absolute',width:250,height:250,borderRadius:125,backgroundColor:cores.fundoSecundario,bottom:-150,left:-140},
  marca:{alignItems:'flex-start',marginBottom:32},nome:{fontSize:52,fontWeight:'900',fontStyle:'italic',color:cores.azul},entregador:{fontSize:fonte.normal,fontWeight:'800',letterSpacing:3,color:cores.azulEletrico},
  chamada:{fontSize:fonte.grande+4,fontWeight:'900',color:cores.azulEscuro},sub:{fontSize:fonte.media,color:cores.textoSuave,lineHeight:24,marginBottom:18},
  primario:{minHeight:54,borderRadius:raio.md,backgroundColor:cores.azul,alignItems:'center',justifyContent:'center'},primarioTexto:{color:cores.branco,fontWeight:'800',fontSize:fonte.media},
  secundario:{minHeight:54,borderRadius:raio.md,borderWidth:1.5,borderColor:cores.azul,alignItems:'center',justifyContent:'center'},secundarioTexto:{color:cores.azul,fontWeight:'800',fontSize:fonte.media},
  rodape:{textAlign:'center',color:cores.textoSuave,marginTop:18,fontWeight:'600'},
});
