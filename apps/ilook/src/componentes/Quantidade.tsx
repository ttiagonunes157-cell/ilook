import { StyleSheet, Text, View } from 'react-native';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from './Vidro';
import { Pulsar, Tocavel } from '../animacao';

export function Quantidade({ valor, aoMudar, minimo = 0 }: { valor: number; aoMudar: (n: number) => void; minimo?: number }) {
  return (
    <View style={estilos.linha}>
      <Tocavel
        accessibilityRole="button"
        accessibilityLabel="Diminuir quantidade"
        onPress={() => aoMudar(Math.max(minimo, valor - 1))}
        disabled={valor <= minimo}
        escala={0.85}
        estilo={[estilos.botao, valor <= minimo && { opacity: 0.4 }]}
      >
        <Text style={estilos.sinal}>−</Text>
      </Tocavel>
      <Pulsar chave={valor}>
        <Text style={estilos.numero} accessibilityLiveRegion="polite">
          {valor}
        </Text>
      </Pulsar>
      <Tocavel
        accessibilityRole="button"
        accessibilityLabel="Aumentar quantidade"
        onPress={() => aoMudar(Math.min(99, valor + 1))}
        disabled={valor >= 99}
        escala={0.85}
        estilo={estilos.botao}
      >
        <Text style={estilos.sinal}>+</Text>
      </Tocavel>
    </View>
  );
}

const estilos = StyleSheet.create({
  linha: { ...vidro.claro, flexDirection: 'row', alignItems: 'center', borderRadius: raio.md },
  botao: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sinal: { fontSize: 22, color: cores.azul, fontWeight: '700' },
  numero: { minWidth: 28, textAlign: 'center', fontSize: fonte.media, fontWeight: '700', color: cores.texto },
});
