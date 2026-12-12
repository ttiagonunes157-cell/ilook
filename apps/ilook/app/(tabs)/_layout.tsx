import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores } from '@ilook/ui';
import { useCarrinho } from '../../src/estado/carrinho';

type NomeIcone = ComponentProps<typeof Ionicons>['name'];

const icone =
  (nome: NomeIcone) =>
  ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={nome} color={color as string} size={size} />;

export default function LayoutAbas() {
  const quantidade = useCarrinho().quantidadeTotal;
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: cores.azulEletrico,
        tabBarInactiveTintColor: cores.textoSuave,
        tabBarStyle: { backgroundColor: cores.branco, borderTopColor: cores.borda, height: 64, paddingTop: 6, paddingBottom: 6 },
        tabBarLabelStyle: { fontSize: 10, fontWeight: '600' },
        headerStyle: { backgroundColor: cores.branco },
        headerTintColor: cores.azul,
        headerTitleStyle: { fontWeight: '800', color: cores.azul },
        // Troca de aba com um fade curto.
        animation: 'fade',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Início', headerShown: false, tabBarIcon: icone('home-outline') }} />
      <Tabs.Screen name="buscar" options={{ title: 'Categorias', headerShown: false, tabBarIcon: icone('grid-outline') }} />
      <Tabs.Screen name="carrinho" options={{ title: 'Carrinho', headerShown: false, tabBarIcon: icone('bag-handle-outline'), tabBarBadge: quantidade ? quantidade : undefined, tabBarBadgeStyle: { backgroundColor: '#EF4444', color: cores.branco, fontSize: 9, minWidth: 16, height: 16 } }} />
      <Tabs.Screen name="favoritos" options={{ title: 'Favoritos', headerShown: false, tabBarIcon: icone('heart-outline') }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil', headerShown: false, tabBarIcon: icone('person-outline') }} />
      <Tabs.Screen name="pedidos" options={{ href: null }} />
    </Tabs>
  );
}
