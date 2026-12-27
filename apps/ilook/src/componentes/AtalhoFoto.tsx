import { Ionicons } from '@expo/vector-icons';
import { cores } from '@ilook/ui';
import { router } from 'expo-router';
import { Tocavel } from '../animacao';
import { useRecursos } from '../recursos';

export function AtalhoFoto() {
  const { foto } = useRecursos();
  if (!foto) return null;
  return (
    <Tocavel
      accessibilityRole="button" accessibilityLabel="Encontre pela foto"
      accessibilityHint="Tirar uma foto ou escolher uma imagem da galeria"
      onPress={() => router.push('/busca-foto')}
      estilo={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: -9 }}
    >
      <Ionicons name="camera-outline" size={24} color={cores.azulEletrico} />
    </Tocavel>
  );
}
