import type { ComponentProps } from 'react';
import { useWindowDimensions, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { useCarrinho } from '../../src/estado/carrinho';
import { useRecursos } from '../../src/recursos';

type NomeIcone = ComponentProps<typeof Ionicons>['name'];

const icone =
  (nome: NomeIcone) =>
  ({ color, size, focused }: { color: ColorValue; size: number; focused: boolean }) => (
    <Ionicons name={focused ? nome.replace('-outline', '') as NomeIcone : nome} color={color as string} size={size} />
  );

export default function LayoutAbas() {
  const quantidade = useCarrinho().quantidadeTotal;
  const recursos = useRecursos();
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compacto = width < (recursos.feed ? 390 : 340);
  return (
    <Tabs
      screenOptions={({ route }) => ({
        // Início e Feed já posicionam o conteúdo abaixo da barra de status.
        sceneStyle: { paddingTop: route.name === 'index' || route.name === 'feed' ? 0 : top },
        tabBarActiveTintColor: '#0A47BF',
        tabBarActiveBackgroundColor: 'rgba(139,189,255,0.32)',
        tabBarInactiveTintColor: '#425577',
        tabBarStyle: {
          ...vidro.navegacao, height: 64, paddingTop: 5, paddingBottom: 5,
          marginLeft: left + (compacto ? 4 : 10), marginRight: right + (compacto ? 4 : 10),
          paddingHorizontal: 4, marginBottom: Math.max(bottom, 8),
        },
        tabBarItemStyle: { borderRadius: 24, overflow: 'hidden' },
        tabBarLabelStyle: { fontSize: compacto ? 9 : 10, fontWeight: '700' },
        headerStyle: { backgroundColor: cores.branco },
        headerTintColor: cores.azul,
        headerTitleStyle: { fontWeight: '800', color: cores.azul },
        // Troca de aba com um fade curto.
        animation: 'fade',
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Início', headerShown: false, tabBarIcon: icone('home-outline') }} />
      <Tabs.Screen name="buscar" options={{ title: 'Categorias', headerShown: false, tabBarIcon: icone('grid-outline') }} />
      <Tabs.Screen name="feed" options={{ title: 'Feed', headerShown: false, href: recursos.feed ? '/feed' : null, tabBarIcon: icone('play-circle-outline') }} />
      <Tabs.Screen name="carrinho" options={{ title: 'Carrinho', headerShown: false, tabBarIcon: icone('bag-handle-outline'), tabBarBadge: quantidade ? quantidade : undefined, tabBarBadgeStyle: { backgroundColor: '#EF4444', color: cores.branco, fontSize: 9, minWidth: 16, height: 16 } }} />
      <Tabs.Screen name="favoritos" options={{ title: 'Favoritos', headerShown: false, tabBarIcon: icone('heart-outline') }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil', headerShown: false, tabBarIcon: icone('person-outline') }} />
      <Tabs.Screen name="pedidos" options={{ href: null }} />
    </Tabs>
  );
}
