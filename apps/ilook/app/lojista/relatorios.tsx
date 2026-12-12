import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, Stack, useFocusEffect } from 'expo-router';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { mensagemDeErro, relatorioLoja } from '../../src/api';
import { Carregando } from '../../src/componentes/Carregando';
import { useSessao } from '../../src/estado/sessao';

export default function Relatorios(){const {usuario,carregando}=useSessao();const [dados,setDados]=useState<any>(null),[erro,setErro]=useState('');const carregar=useCallback(()=>relatorioLoja().then(setDados).catch(e=>setErro(mensagemDeErro(e))),[]);useFocusEffect(useCallback(()=>{carregar();},[carregar]));if(carregando)return <Carregando/>;if(!usuario)return <Redirect href="/entrar"/>;if(!usuario.loja)return <Redirect href="/lojista/cadastro"/>;
return <ScrollView style={{flex:1,backgroundColor:cores.fundo}} contentContainerStyle={{padding:16,gap:12}}><Stack.Screen options={{title:'Relatório de vendas'}}/>{erro?<Text style={{color:cores.erro}}>{erro}</Text>:!dados?<Carregando/>:<>
<View style={s.card}><Text style={s.title}>Últimos 30 dias</Text><Metrica nome="Pedidos entregues" valor={String(dados.totais.pedidos)}/><Metrica nome="Produtos após descontos" valor={formatarReais(Number(dados.totais.produtos_centavos))}/><Metrica nome="Descontos aplicados" valor={formatarReais(Number(dados.totais.descontos_centavos))}/><Metrica nome="Taxas de entrega" valor={formatarReais(Number(dados.totais.entregas_centavos))}/><Metrica nome="Total pago pelos clientes" valor={formatarReais(Number(dados.totais.total_centavos))}/></View>
<View style={s.card}><Text style={s.title}>Vendas por dia</Text>{dados.dias.length?dados.dias.map((d:any)=><Metrica key={d.dia} nome={new Date(`${d.dia}T12:00:00`).toLocaleDateString('pt-BR')} valor={`${d.pedidos} pedidos · ${formatarReais(Number(d.total_centavos))}`}/>):<Text style={s.hint}>Ainda não houve pedido entregue neste período.</Text>}</View>
<View style={s.card}><Text style={s.title}>Mais vendidos</Text>{dados.produtos.length?dados.produtos.map((p:any,i:number)=><Metrica key={`${p.nome}-${i}`} nome={`${p.nome} · ${p.quantidade} un.`} valor={formatarReais(p.vendasCentavos)}/>):<Text style={s.hint}>Sem dados de vendas.</Text>}</View>
</>}</ScrollView>}
function Metrica({nome,valor}:{nome:string;valor:string}){return <View style={s.row}><Text style={s.hint}>{nome}</Text><Text style={s.value}>{valor}</Text></View>}
const s=StyleSheet.create({card:{backgroundColor:cores.branco,borderRadius:raio.lg,padding:16,gap:10,borderWidth:1,borderColor:cores.borda},title:{fontSize:fonte.media,fontWeight:'800',color:cores.texto},row:{flexDirection:'row',justifyContent:'space-between',gap:8,borderTopWidth:1,borderTopColor:cores.borda,paddingTop:8},hint:{color:cores.textoSuave},value:{color:cores.azulEscuro,fontWeight:'700'}});
