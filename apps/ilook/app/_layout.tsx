import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import { Stack } from 'expo-router';
import { FundoCabecalho, vidro } from '../src/componentes/Vidro';
import { StatusBar } from 'expo-status-bar';
import { cores } from '@ilook/ui';
import { LogoMarca } from '../src/componentes/LogoMarca';
import { SessaoProvider } from '../src/estado/sessao';
import { RecursosProvider } from '../src/recursos';
import { CarrinhoProvider } from '../src/estado/carrinho';
import { AlertaPedidosProvider } from '../src/estado/alertaPedidos';
import { LocalizacaoProvider } from '../src/estado/localizacao';
import '../src/entregador/localizacao';

// Uma rota web carregada sob demanda pode perder o módulo ao ficar offline.
// Não exponha detalhes internos do erro nem reenvie operações ao tentar de novo.
export function ErrorBoundary({error,retry}:ErrorBoundaryProps) {
  const modulo = Platform.OS === 'web' && (error.name === 'AsyncRequireError' || /loading module|dynamic import|fetch dynamically imported/i.test(error.message));
  const [offline,definirOffline]=useState(false);
  function tentar(){
    if(!modulo){void retry();return;}
    if(globalThis.navigator?.onLine===false){definirOffline(true);return;}
    globalThis.location.reload();
  }
  return <View style={{flex:1,justifyContent:'center',padding:28,gap:18,backgroundColor:cores.branco}}>
    <LogoMarca />
    <Text accessibilityRole="header" style={{fontSize:22,fontWeight:'800',color:cores.azul}}>Não foi possível abrir esta tela</Text>
    <Text accessibilityLiveRegion="polite" style={{fontSize:16,lineHeight:24,color:cores.azul}}>
      {offline?'Você ainda está sem internet. Reconecte e tente de novo.':modulo?'Confira a conexão e recarregue a página.':'Tente abrir a tela novamente. Se já enviou um pedido, confira o histórico antes de repetir.'}
    </Text>
    <Pressable accessibilityRole="button" onPress={tentar} style={[vidro.escuro,{padding:16,borderRadius:26}]}>
      <Text style={{textAlign:'center',color:cores.branco,fontWeight:'700'}}>Tentar novamente</Text>
    </Pressable>
  </View>;
}

export default function Layout() {
  const [splash, setSplash] = useState(true);
  const opacidade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const t = setTimeout(() => Animated.timing(opacidade, { toValue: 0, duration: 360, useNativeDriver: true }).start(() => setSplash(false)), 780);
    return () => clearTimeout(t);
  }, [opacidade]);
  return (
    <SessaoProvider>
      <RecursosProvider>
      <LocalizacaoProvider>
      <CarrinhoProvider>
        <AlertaPedidosProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerBackground: FundoCabecalho,
              headerShadowVisible: false,
              headerTintColor: cores.azul,
              headerTitleStyle: { fontWeight: '800', color: cores.azul },
              contentStyle: { backgroundColor: cores.fundoSecundario },
              // Troca de tela deslizando da direita, curta (o padrão do sistema às vezes é lento demais).
              animation: 'slide_from_right',
              animationDuration: 250,
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="loja/[id]" options={{ title: 'Loja' }} />
            <Stack.Screen name="produto/[id]" options={{ title: 'Produto' }} />
            <Stack.Screen name="checkout" options={{ title: 'Finalizar pedido' }} />
            <Stack.Screen name="pedido/[id]" options={{ title: 'Acompanhar pedido', animation: 'fade_from_bottom' }} />
            <Stack.Screen name="notificacoes" options={{ title: 'Notificações' }} />
            <Stack.Screen name="localizacao" options={{ title: 'Sua localização' }} />
            <Stack.Screen name="reservas" options={{ title: 'Minhas reservas' }} />
            <Stack.Screen name="reservar" options={{ title: 'Reserve e experimente' }} />
            <Stack.Screen name="lojista/reservas" options={{ title: 'Reservas da loja' }} />
            <Stack.Screen name="busca-foto" options={{ title: 'Encontre pela foto' }} />
            <Stack.Screen name="lojista/feed" options={{ title: 'Vídeos da loja' }} />
            <Stack.Screen name="admin-feed" options={{ title: 'Moderação do Feed' }} />
            <Stack.Screen name="rewards" options={{ title: 'iLook Rewards' }} />
            <Stack.Screen name="admin-rewards" options={{ title: 'Gerenciar Rewards' }} />
            <Stack.Screen name="pagamentos" options={{ title: 'Formas de pagamento' }} />
            <Stack.Screen name="sobre" options={{ title: 'Sobre o iLook' }} />
            <Stack.Screen name="suporte" options={{ title: 'Ajuda e suporte' }} />
            <Stack.Screen name="entrar" options={{ title: 'Entrar' }} />
            <Stack.Screen name="cadastro" options={{ title: 'Criar conta' }} />
            <Stack.Screen name="lojista/index" options={{ title: 'Minha loja' }} />
            <Stack.Screen name="lojista/cadastro" options={{ title: 'Cadastro da loja' }} />
            <Stack.Screen name="lojista/pedido-teste" options={{ title: 'Pedido teste' }} />
            <Stack.Screen name="lojista/pedidos" options={{ title: 'Pedidos da loja' }} />
            <Stack.Screen name="lojista/produtos" options={{ title: 'Produtos' }} />
            <Stack.Screen name="lojista/produto" options={{ title: 'Produto' }} />
            <Stack.Screen name="lojista/fotos-rapidas" options={{ title: 'Foto rápida' }} />
            <Stack.Screen name="lojista/financeiro" options={{ title: 'Financeiro' }} />
            <Stack.Screen name="lojista/configuracoes" options={{ title: 'Fotos e entrega' }} />
            <Stack.Screen name="admin" options={{ title: 'Administração' }} />
            <Stack.Screen name="termos" options={{ title: 'Termos' }} />
            <Stack.Screen name="entregador/index" options={{ title: 'Modo entregador' }} />
            <Stack.Screen name="entregador/cadastro" options={{ title: 'Cadastro de entregador' }} />
            <Stack.Screen name="entregador/ganhos" options={{ title: 'Meus ganhos' }} />
            <Stack.Screen name="excluir-conta" options={{ title: 'Excluir conta' }} />
          </Stack>
          {splash && <Animated.View pointerEvents="none" style={[estilos.splash, { opacity: opacidade }]}>
            <View style={estilos.formaSuperior} /><View style={estilos.formaInferior} />
            <View style={estilos.marca}><LogoMarca inversa slogan /></View>
          </Animated.View>}
        </AlertaPedidosProvider>
      </CarrinhoProvider>
      </LocalizacaoProvider>
      </RecursosProvider>
    </SessaoProvider>
  );
}

const estilos = StyleSheet.create({
  splash: { ...StyleSheet.absoluteFill, zIndex: 1000, backgroundColor: cores.azul, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  marca: { alignItems: 'center', transform: [{ scale: 1.35 }] },
  formaSuperior: { position: 'absolute', width: 250, height: 250, borderRadius: 125, backgroundColor: cores.azulMedio, top: -110, right: -100 },
  formaInferior: { position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: cores.azulSombra, bottom: -120, left: -130 },
});
