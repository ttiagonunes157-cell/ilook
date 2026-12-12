import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { cores, fonte } from '@ilook/ui';
import { Botao } from './Botao';

/** Estados comuns de uma tela que busca dados: carregando, erro (com tentar de novo) ou vazio. */
export function Carregando() {
  return <ActivityIndicator color={cores.azulEletrico} style={{ marginTop: 40 }} />;
}

export function ErroCarregar({ mensagem, tentar }: { mensagem: string; tentar: () => void }) {
  return (
    <View style={estilos.centro}>
      <Text style={estilos.erro}>{mensagem}</Text>
      <Botao titulo="Tentar de novo" variante="secundario" aoTocar={tentar} />
    </View>
  );
}

const estilos = StyleSheet.create({
  centro: { padding: 24, gap: 12, alignItems: 'stretch' },
  erro: { color: cores.erro, fontSize: fonte.normal, textAlign: 'center' },
});
