import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, Stack, useFocusEffect } from 'expo-router';
import { cores, fonte, raio } from '@ilook/ui';
import { adicionarMembroEquipe, equipeDaLoja, mensagemDeErro, removerMembroEquipe } from '../../src/api';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { Carregando } from '../../src/componentes/Carregando';
import { useSessao } from '../../src/estado/sessao';

const OPCOES=['PEDIDOS','PRODUTOS','PEDIDOS_E_PRODUTOS'] as const;
export default function Equipe(){const {usuario,carregando}=useSessao();const [lista,setLista]=useState<any[]>([]),[email,setEmail]=useState(''),[permissao,setPermissao]=useState<typeof OPCOES[number]>('PEDIDOS'),[erro,setErro]=useState('');const carregar=useCallback(()=>equipeDaLoja().then(setLista).catch(e=>setErro(mensagemDeErro(e))),[]);useFocusEffect(useCallback(()=>{carregar();},[carregar]));if(carregando)return <Carregando/>;if(!usuario)return <Redirect href="/entrar"/>;if(!usuario.loja)return <Redirect href="/lojista/cadastro"/>;
return <ScrollView style={{flex:1,backgroundColor:cores.fundo}} contentContainerStyle={{padding:16,gap:12}}><Stack.Screen options={{title:'Funcionários'}}/><View style={s.card}><Text style={s.title}>Adicionar à equipe</Text><Text style={s.hint}>A pessoa precisa já ter uma conta Ilook. Funcionários não veem o financeiro, dados bancários ou configurações da loja.</Text><Campo rotulo="E-mail da conta Ilook" valor={email} aoMudar={setEmail} teclado="email-address"/><Text style={s.hint}>Permissão</Text>{OPCOES.map(p=><Botao key={p} titulo={p==='PEDIDOS'?'Pedidos':p==='PRODUTOS'?'Produtos':'Pedidos e produtos'} variante={p===permissao?'primario':'secundario'} aoTocar={()=>setPermissao(p)}/>)}{!!erro&&<Text style={s.err}>{erro}</Text>}<Botao titulo="Adicionar funcionário" aoTocar={async()=>{try{await adicionarMembroEquipe(email,permissao);setEmail('');carregar();}catch(e){setErro(mensagemDeErro(e));}}}/></View>
<Text style={s.title}>Acessos atuais</Text>{lista.map(m=><View key={m.id} style={s.card}><Text style={s.person}>{m.nome}</Text><Text style={s.hint}>{m.email} · {m.permissao}</Text><Botao titulo="Remover acesso" variante="secundario" aoTocar={async()=>{try{await removerMembroEquipe(m.id);carregar();}catch(e){setErro(mensagemDeErro(e));}}}/></View>)}</ScrollView>}
const s=StyleSheet.create({card:{backgroundColor:cores.branco,borderRadius:raio.lg,padding:16,gap:9,borderWidth:1,borderColor:cores.borda},title:{fontSize:fonte.media,fontWeight:'800',color:cores.texto},hint:{color:cores.textoSuave,lineHeight:19},person:{fontWeight:'800',color:cores.texto},err:{color:cores.erro}});
