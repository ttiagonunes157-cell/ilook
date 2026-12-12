import { Modal, StyleSheet, Text, View } from 'react-native';
import { cores, fonte, raio } from '@ilook/ui';
import { Botao } from './Botao';

/** Caixa de confirmação que funciona no celular e no navegador (o Alert do React Native não aparece na web). */
export function Confirmacao(p: {
  visivel: boolean;
  titulo: string;
  mensagem: string;
  confirmar: string;
  aoConfirmar: () => void;
  aoCancelar: () => void;
  perigo?: boolean;
}) {
  return (
    <Modal visible={p.visivel} transparent animationType="fade" onRequestClose={p.aoCancelar}>
      <View style={estilos.fundo}>
        <View style={estilos.caixa}>
          <Text style={estilos.titulo}>{p.titulo}</Text>
          <Text style={estilos.mensagem}>{p.mensagem}</Text>
          <Botao titulo={p.confirmar} variante={p.perigo ? 'perigo' : 'primario'} aoTocar={p.aoConfirmar} />
          <Botao titulo="Voltar" variante="texto" aoTocar={p.aoCancelar} estilo={{ marginTop: 6 }} />
        </View>
      </View>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: 'rgba(15,27,51,0.45)', justifyContent: 'center', padding: 24 },
  caixa: { backgroundColor: cores.branco, borderRadius: raio.lg, padding: 20 },
  titulo: { fontSize: fonte.media + 1, fontWeight: '700', color: cores.texto, marginBottom: 8 },
  mensagem: { fontSize: fonte.normal, color: cores.textoSuave, marginBottom: 18, lineHeight: 21 },
});
