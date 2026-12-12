import { StyleSheet, Text, View } from 'react-native';
import { cores, fonte, raio } from '@ilook/ui';
import { useSessao } from '../estado/sessao';

/** Faixa amarela que aparece quando o servidor está em modo de desenvolvimento (pagamentos fictícios). */
export function AvisoDev({ texto, sempre }: { texto?: string; sempre?: boolean }) {
  const { pagamentosFicticios } = useSessao();
  if (!pagamentosFicticios && !sempre) return null;
  return (
    <View style={estilos.faixa} accessibilityRole="alert">
      <Text style={estilos.texto}>
        {texto ?? 'Servidor de desenvolvimento: pagamentos fictícios, nada é cobrado. Lojas marcadas “fictícia” são de teste.'}
      </Text>
    </View>
  );
}

export function Etiqueta({ texto, cor = cores.alerta, fundo = cores.alertaClaro }: { texto: string; cor?: string; fundo?: string }) {
  return (
    <View style={[estilos.etiqueta, { backgroundColor: fundo }]}>
      <Text style={[estilos.etiquetaTexto, { color: cor }]}>{texto}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  faixa: {
    backgroundColor: cores.alertaClaro,
    borderColor: cores.alerta,
    borderWidth: 1,
    borderRadius: raio.md,
    padding: 10,
    margin: 16,
    marginBottom: 4,
  },
  texto: { color: cores.texto, fontSize: fonte.pequena + 1 },
  etiqueta: { alignSelf: 'flex-start', borderRadius: raio.pilula, paddingHorizontal: 8, paddingVertical: 2 },
  etiquetaTexto: { fontSize: fonte.pequena, fontWeight: '700' },
});
