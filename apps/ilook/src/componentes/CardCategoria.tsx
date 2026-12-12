import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { Tocavel } from '../animacao';

const ICONE: Record<string, keyof typeof Ionicons.glyphMap> = {
  Moda: 'shirt-outline', Calçados: 'pricetags-outline', Presentes: 'gift-outline',
  Pet: 'paw-outline', Ótica: 'eye-outline', Eletrônicos: 'phone-portrait-outline',
  Casa: 'home-outline', Beleza: 'sparkles-outline', Outros: 'grid-outline',
};

export function CardCategoria({ nome, ativa, aoTocar }: { nome: string; ativa?: boolean; aoTocar: () => void }) {
  return (
    <Tocavel accessibilityRole="button" accessibilityState={{ selected: !!ativa }} onPress={aoTocar} estilo={[estilos.botao, ativa && estilos.ativo]}>
      <View style={[estilos.icone, ativa && estilos.iconeAtiva]}>
        <Ionicons name={ICONE[nome] ?? 'storefront-outline'} size={22} color={ativa ? cores.azulEletrico : cores.azul} />
      </View>
      <Text numberOfLines={1} style={[estilos.nome, ativa && estilos.nomeAtivo]}>{nome}</Text>
    </Tocavel>
  );
}

const estilos = StyleSheet.create({
  botao: { alignItems: 'center', gap: 7, width: 76, paddingVertical: 4 },
  ativo: { opacity: 1 },
  icone: { width: 58, height: 58, borderRadius: raio.lg, backgroundColor: cores.fundoSecundario, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: cores.borda },
  iconeAtiva: { backgroundColor: cores.azulClaro, borderColor: cores.azulEletrico },
  nome: { color: cores.textoSuave, fontSize: fonte.pequena, fontWeight: '600' },
  nomeAtivo: { color: cores.azulEletrico },
});
