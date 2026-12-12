import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { cores, fonte, raio } from '@ilook/ui';

type Props = {
  rotulo: string;
  valor: string;
  aoMudar: (valor: string) => void;
  /** Máscara aplicada enquanto a pessoa digita (CPF, CEP, telefone...). */
  mascara?: (valor: string) => string;
  erro?: string;
  dica?: string;
  placeholder?: string;
  teclado?: KeyboardTypeOptions;
  senha?: boolean;
  maiusculas?: boolean;
  palavras?: boolean;
  editavel?: boolean;
  aoSair?: () => void;
};

export function Campo(p: Props) {
  const [focado, setFocado] = useState(false);
  return (
    <View style={estilos.bloco}>
      <Text style={estilos.rotulo}>{p.rotulo}</Text>
      <TextInput
        value={p.valor}
        onChangeText={(t) => p.aoMudar(p.mascara ? p.mascara(t) : t)}
        onFocus={() => setFocado(true)}
        onBlur={() => {
          setFocado(false);
          p.aoSair?.();
        }}
        placeholder={p.placeholder}
        placeholderTextColor={cores.textoSuave}
        keyboardType={p.teclado}
        secureTextEntry={p.senha}
        autoCapitalize={p.maiusculas ? 'characters' : p.palavras ? 'words' : 'none'}
        autoCorrect={false}
        editable={p.editavel ?? true}
        accessibilityLabel={p.rotulo}
        style={[
          estilos.entrada,
          focado && estilos.focado,
          !!p.erro && estilos.comErro,
          p.editavel === false && estilos.travado,
        ]}
      />
      {p.erro ? <Text style={estilos.erro}>{p.erro}</Text> : p.dica ? <Text style={estilos.dica}>{p.dica}</Text> : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginBottom: 14 },
  rotulo: { fontSize: fonte.pequena + 1, fontWeight: '600', color: cores.texto, marginBottom: 6 },
  entrada: {
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: cores.borda,
    borderRadius: raio.md,
    paddingHorizontal: 14,
    fontSize: fonte.normal + 1,
    color: cores.texto,
    backgroundColor: cores.branco,
  },
  focado: { borderColor: cores.azulEletrico },
  comErro: { borderColor: cores.erro },
  travado: { backgroundColor: cores.fundo, color: cores.textoSuave },
  erro: { color: cores.erro, fontSize: fonte.pequena + 1, marginTop: 5 },
  dica: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 5 },
});
