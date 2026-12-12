import { StyleSheet, Text, View } from 'react-native';
import { cores, fonte } from '@ilook/ui';

/** Wordmark leve para repetir a identidade do iLook em todas as áreas. */
export function LogoMarca({ inversa = false, pequena = false, slogan = false }: { inversa?: boolean; pequena?: boolean; slogan?: boolean }) {
  const corTexto = inversa ? cores.branco : cores.azul;
  return (
    <View>
      <Text accessibilityLabel="iLook" style={[estilos.nome, pequena && estilos.pequena]}>
        <Text style={estilos.i}>i</Text><Text style={{ color: corTexto }}>Look</Text>
      </Text>
      {slogan && <Text style={[estilos.slogan, inversa && { color: cores.cinzaInverso }]}>Moda ao seu alcance</Text>}
    </View>
  );
}

const estilos = StyleSheet.create({
  nome: { fontSize: 30, lineHeight: 36, fontWeight: '900', fontStyle: 'italic', letterSpacing: -1.2 },
  pequena: { fontSize: fonte.titulo + 2, lineHeight: 30 },
  i: { color: cores.azulEletrico },
  slogan: { color: cores.textoSuave, fontSize: fonte.pequena, marginTop: 2 },
});
