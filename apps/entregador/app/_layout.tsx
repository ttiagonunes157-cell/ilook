import { Stack } from 'expo-router';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { cores } from '@ilook/ui';
import { FundoCabecalho } from '../../ilook/src/componentes/Vidro';
import { SessaoProvider, useSessao } from '../../ilook/src/estado/sessao';
import { ouvirNotificacoesComDados } from '../../ilook/src/avisos';
import '../../ilook/src/entregador/localizacao';

/** Aplicativo instalado separadamente, com a mesma sessão e API do iLook Comprador. */
export default function Layout() {
  return (
    <SessaoProvider>
      <OuvirPushEntregador />
      <StatusBar style="dark" />
      <Stack screenOptions={{
        headerBackground: FundoCabecalho,
        headerShadowVisible: false,
        headerTintColor: cores.azul,
        headerTitleStyle: { fontWeight: '800', color: cores.azul },
        contentStyle: { backgroundColor: cores.fundoSecundario },
        animation: 'slide_from_right',
      }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="entrar" options={{ title: 'Entrar no iLook Entregador' }} />
        <Stack.Screen name="entregador/index" options={{ title: 'iLook Entregador' }} />
        <Stack.Screen name="entregador/cadastro" options={{ title: 'Cadastro do entregador' }} />
        <Stack.Screen name="entregador/documentos" options={{ title: 'Seus documentos' }} />
        <Stack.Screen name="entregador/ganhos" options={{ title: 'Minha carteira' }} />
        <Stack.Screen name="entregador/notificacoes" options={{ title: 'Notificações' }} />
      </Stack>
    </SessaoProvider>
  );
}

function OuvirPushEntregador(){
  const {usuario}=useSessao();
  useEffect(()=>{
    if(!usuario)return;
    return ouvirNotificacoesComDados(
      ()=>{},
      (dados)=>{
        const tipo=String(dados.tipo??'');
        if(tipo.includes('SAQUE'))router.push('/entregador/ganhos');
        else if(tipo.includes('DOCUMENTO')||tipo==='CADASTRO_CORRIGIR')router.push('/entregador/documentos');
        else router.push('/entregador');
      },
    );
  },[usuario?.id]);
  return null;
}
