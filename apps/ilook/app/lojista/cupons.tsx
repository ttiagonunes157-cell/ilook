import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Redirect, Stack, useFocusEffect } from 'expo-router';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { ativarCupom, criarCupom, cuponsDaLoja, mensagemDeErro } from '../../src/api';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { Carregando } from '../../src/componentes/Carregando';
import { useSessao } from '../../src/estado/sessao';

export default function Cupons() {
  const {usuario,carregando}=useSessao();
  const [lista,setLista]=useState<any[]|null>(null),[codigo,setCodigo]=useState(''),[tipo,setTipo]=useState<'PERCENTUAL'|'FIXO'>('PERCENTUAL'),[valor,setValor]=useState('10'),[minimo,setMinimo]=useState('0'),[limiteUsos,setLimiteUsos]=useState(''),[limitePorCliente,setLimitePorCliente]=useState('1'),[erro,setErro]=useState(''),[salvando,setSalvando]=useState(false);
  const carregar=useCallback(()=>{cuponsDaLoja().then(setLista).catch((e)=>setErro(mensagemDeErro(e)));},[]);
  useFocusEffect(useCallback(()=>{carregar();},[carregar]));
  if(carregando)return <Carregando/>; if(!usuario)return <Redirect href="/entrar"/>; if(!usuario.loja)return <Redirect href="/lojista/cadastro"/>;
  async function criar(){setErro('');setSalvando(true);try{const numero=Number(valor.replace(',','.'));await criarCupom({codigo,tipo,valor:tipo==='FIXO'?Math.round(numero*100):numero,minimoCentavos:Math.round(Number(minimo.replace(',','.'))*100),limiteUsos:limiteUsos.trim()?Number(limiteUsos):null,limitePorCliente:Number(limitePorCliente)});setCodigo('');setLimiteUsos('');carregar();}catch(e){setErro(mensagemDeErro(e));}finally{setSalvando(false);}}
  return <ScrollView style={{flex:1,backgroundColor:cores.fundo}} contentContainerStyle={{padding:16,gap:12}}><Stack.Screen options={{title:'Cupons'}}/>
    <View style={s.card}><Text style={s.title}>Criar promoção</Text><Text style={s.hint}>O desconto é aplicado aos produtos. A loja define o limite; o servidor confere o código antes do pagamento.</Text>
      <Campo rotulo="Código" valor={codigo} aoMudar={(v)=>setCodigo(v.toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,24))} placeholder="BEMVINDO10" maiusculas/>
      <View style={{flexDirection:'row',gap:8}}>{(['PERCENTUAL','FIXO'] as const).map((x)=><Botao key={x} titulo={x==='PERCENTUAL'?'Porcentagem':'Valor fixo'} variante={tipo===x?'primario':'secundario'} aoTocar={()=>setTipo(x)} estilo={{flex:1}}/>)}</View>
      <Campo rotulo={tipo==='PERCENTUAL'?'Desconto (%)':'Desconto (R$)'} valor={valor} aoMudar={setValor} teclado="decimal-pad"/>
      <Campo rotulo="Compra mínima (R$)" valor={minimo} aoMudar={setMinimo} teclado="decimal-pad"/>
      <Campo rotulo="Limite total de usos (opcional)" valor={limiteUsos} aoMudar={v=>setLimiteUsos(v.replace(/\D/g,'').slice(0,7))} teclado="number-pad" dica="Deixe vazio para não limitar o total."/>
      <Campo rotulo="Usos por cliente" valor={limitePorCliente} aoMudar={v=>setLimitePorCliente(v.replace(/\D/g,'').slice(0,3))} teclado="number-pad"/>
      {!!erro&&<Text style={s.error}>{erro}</Text>}<Botao titulo="Criar cupom" aoTocar={criar} carregando={salvando}/>
    </View>
    <Text style={s.title}>Cupons da loja</Text>{lista===null?<Carregando/>:lista.length===0?<Text style={s.hint}>Nenhum cupom cadastrado.</Text>:lista.map(c=><View key={c.id} style={s.card}>
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Text style={s.code}>{c.codigo}</Text><Switch value={c.ativo} onValueChange={async(v)=>{try{await ativarCupom(c.id,v);carregar();}catch(e){setErro(mensagemDeErro(e));}}}/></View>
      <Text style={s.hint}>{c.tipo==='PERCENTUAL'?`${c.valor}% de desconto`:`${formatarReais(c.valor)} de desconto`} · mínimo {formatarReais(c.minimo_centavos)} · {c.usos} usos</Text>
    </View>)}</ScrollView>;
}
const s=StyleSheet.create({card:{backgroundColor:cores.branco,borderRadius:raio.lg,padding:16,gap:10,borderWidth:1,borderColor:cores.borda},title:{fontSize:fonte.media,fontWeight:'800',color:cores.texto},hint:{color:cores.textoSuave,lineHeight:19},code:{fontSize:fonte.titulo,fontWeight:'800',color:cores.azulEscuro},error:{color:cores.erro}});
