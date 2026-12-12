import { ScrollView } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { DOCUMENTOS, ehDocumento } from '@ilook/shared';
import { cores } from '@ilook/ui';
import { CorpoDocumento } from '../src/componentes/Termos';

/** Termos de uso, termos do lojista ou do entregador e política de privacidade: /termos?doc=PRIVACIDADE */
export default function Termos() {
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const id = ehDocumento(doc) ? doc : 'TERMOS_USO';
  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.branco }} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: DOCUMENTOS[id].titulo }} />
      <CorpoDocumento id={id} />
    </ScrollView>
  );
}
