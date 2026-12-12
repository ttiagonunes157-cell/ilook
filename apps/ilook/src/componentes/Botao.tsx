import { ActivityIndicator, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { cores, fonte, raio } from '@ilook/ui';
import { Tocavel } from '../animacao';

type Variante = 'primario' | 'secundario' | 'perigo' | 'texto';

type Props = {
  titulo: string;
  aoTocar: () => void;
  variante?: Variante;
  desativado?: boolean;
  carregando?: boolean;
  estilo?: StyleProp<ViewStyle>;
};

export function Botao({ titulo, aoTocar, variante = 'primario', desativado, carregando, estilo }: Props) {
  const bloqueado = desativado || carregando;
  return (
    <Tocavel
      accessibilityRole="button"
      accessibilityLabel={titulo}
      accessibilityState={{ disabled: !!bloqueado, busy: !!carregando }}
      onPress={aoTocar}
      disabled={bloqueado}
      escala={bloqueado ? 1 : 0.97}
      estilo={[estilos.base, estilos[variante], bloqueado && estilos.bloqueado, estilo]}
      estiloPressionado={estilos.pressionado}
    >
      {carregando ? (
        <ActivityIndicator color={variante === 'primario' || variante === 'perigo' ? cores.branco : cores.azulEletrico} />
      ) : (
        <Text style={[estilos.textoBase, estilos[`texto_${variante}`]]}>{titulo}</Text>
      )}
    </Tocavel>
  );
}

const estilos = StyleSheet.create({
  base: {
    minHeight: 50,
    borderRadius: raio.md,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primario: { backgroundColor: cores.azulEletrico },
  secundario: { backgroundColor: cores.branco, borderWidth: 1, borderColor: cores.borda },
  perigo: { backgroundColor: cores.erro },
  texto: { backgroundColor: 'transparent', minHeight: 40 },
  bloqueado: { opacity: 0.5 },
  pressionado: { opacity: 0.92 },
  textoBase: { fontSize: fonte.media, fontWeight: '700' },
  texto_primario: { color: cores.branco },
  texto_secundario: { color: cores.azul },
  texto_perigo: { color: cores.branco },
  texto_texto: { color: cores.azulEletrico },
});
