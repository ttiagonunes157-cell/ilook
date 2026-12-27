import { useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, type ImageStyle, type StyleProp } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from './Vidro';
import { enderecoImagem, mensagemDeErro } from '../api';
import { escolherFoto, temCamera, type FormatoFoto, type FotoEscolhida, type Origem } from '../fotos';

/** Foto vinda da API (aparece num fade curto quando termina de baixar), ou um quadro azul-claro com ícone. */
export function Foto({ caminho, uriLocal, estilo, rotulo }: { caminho?: string | null; uriLocal?: string | null; estilo: StyleProp<ImageStyle>; rotulo?: string }) {
  const [falhou, setFalhou] = useState(false);
  const opacidade = useRef(new Animated.Value(0)).current;
  const uri = uriLocal || enderecoImagem(caminho);
  if (!uri || falhou) {
    return (
      <View style={[estilos.vazia, estilo as object]} accessibilityLabel={rotulo ? `${rotulo} sem foto` : undefined}>
        <Ionicons name="image-outline" size={23} color={cores.textoSuave} />
      </View>
    );
  }
  return (
    // Fundo azul-claro por baixo: enquanto a foto baixa, não fica um buraco branco.
    <View style={[estilos.vazia, estilo as object, { overflow: 'hidden' }]}>
      <Animated.Image
        source={{ uri }}
        style={[StyleSheet.absoluteFill, { opacity: opacidade }]}
        resizeMode="cover"
        onLoad={() => Animated.timing(opacidade, { toValue: 1, duration: 200, useNativeDriver: Platform.OS !== 'web' }).start()}
        onError={() => setFalhou(true)}
        accessibilityLabel={rotulo}
      />
    </View>
  );
}

type PropsSeletor = {
  titulo: string;
  dica?: string;
  caminho?: string | null;
  uriLocal?: string | null;
  formato: FormatoFoto;
  /** Recebe a foto já reduzida. Pode enviar na hora ou guardar para depois. */
  aoEscolher: (foto: FotoEscolhida) => Promise<void> | void;
  aoRemover?: () => Promise<void> | void;
};

/** Mostra a foto atual e os botões Galeria / Câmera / Remover. */
export function SeletorFoto({ titulo, dica, caminho, uriLocal, formato, aoEscolher, aoRemover }: PropsSeletor) {
  const [ocupado, setOcupado] = useState<Origem | 'remover' | null>(null);
  const [erro, setErro] = useState('');
  const temFoto = !!(uriLocal || caminho);
  const [a, b] = formato.proporcao;

  async function escolher(origem: Origem) {
    setErro('');
    setOcupado(origem);
    try {
      const foto = await escolherFoto(origem, formato);
      if (foto) await aoEscolher(foto);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(null);
    }
  }

  async function remover() {
    if (!aoRemover) return;
    setErro('');
    setOcupado('remover');
    try {
      await aoRemover();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setOcupado(null);
    }
  }

  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={estilos.titulo}>{titulo}</Text>
      <Foto caminho={caminho} uriLocal={uriLocal} rotulo={titulo} estilo={[estilos.previa, { aspectRatio: a / b, maxWidth: a === b ? 160 : undefined }]} />
      <View style={estilos.botoes}>
        <BotaoFoto texto={ocupado === 'galeria' ? 'Abrindo…' : temFoto ? 'Trocar (galeria)' : 'Escolher da galeria'} aoTocar={() => escolher('galeria')} desativado={!!ocupado} />
        {temCamera && <BotaoFoto texto={ocupado === 'camera' ? 'Abrindo…' : 'Tirar foto'} aoTocar={() => escolher('camera')} desativado={!!ocupado} />}
        {temFoto && aoRemover && (
          <BotaoFoto texto={ocupado === 'remover' ? 'Removendo…' : 'Remover'} aoTocar={remover} desativado={!!ocupado} perigo />
        )}
      </View>
      {!!dica && <Text style={estilos.dica}>{dica}</Text>}
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
    </View>
  );
}

function BotaoFoto({ texto, aoTocar, desativado, perigo }: { texto: string; aoTocar: () => void; desativado?: boolean; perigo?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: desativado }}
      disabled={desativado}
      onPress={aoTocar}
      style={({ pressed }) => [estilos.botao, perigo && { borderColor: cores.erro }, (pressed || desativado) && { opacity: 0.6 }]}
    >
      <Text style={[estilos.botaoTexto, perigo && { color: cores.erro }]}>{texto}</Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  vazia: { backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  titulo: { fontSize: fonte.normal, fontWeight: '700', color: cores.texto, marginBottom: 8 },
  previa: { width: '100%', borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda },
  botoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  botao: { ...vidro.claro, paddingHorizontal: 14, height: 40, borderRadius: raio.md, justifyContent: 'center' },
  botaoTexto: { color: cores.azul, fontWeight: '700' },
  dica: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 8 },
  erro: { color: cores.erro, marginTop: 8 },
});
