/**
 * Animações do Ilook: suaves e rápidas (até ~0,3 s), feitas com o Animated do próprio React Native
 * (sem biblioteca a mais, leves em celular simples e funcionando também no navegador).
 * Quem ativou "Reduzir movimento" no aparelho vê tudo sem animação.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { cores, raio } from '@ilook/ui';
import { vidro } from './componentes/Vidro';

/** No celular a animação roda fora do JavaScript (mais lisa); no navegador não existe essa opção. */
const NATIVO = Platform.OS !== 'web';
export const DURACAO = { curta: 140, media: 220, longa: 320 } as const;
const SAIDA_SUAVE = Easing.out(Easing.cubic);

/** "Reduzir movimento" ligado no aparelho? */
export function useMovimentoReduzido() {
  const [reduzido, setReduzido] = useState(false);
  useEffect(() => {
    let vivo = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => vivo && setReduzido(!!v))
      .catch(() => {});
    const inscricao = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v: boolean) => setReduzido(!!v));
    return () => {
      vivo = false;
      inscricao?.remove?.();
    };
  }, []);
  return reduzido;
}

/**
 * Entra suave: aparece e sobe alguns pixels. Em listas, `ordem` dá um leve escalonamento
 * (só nos 6 primeiros itens, para a lista nunca demorar a aparecer).
 */
export function Surgir({
  children,
  ordem = 0,
  estilo,
  deslocamento = 8,
}: {
  children: ReactNode;
  ordem?: number;
  estilo?: StyleProp<ViewStyle>;
  deslocamento?: number;
}) {
  const reduzido = useMovimentoReduzido();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: DURACAO.media,
      delay: Math.min(ordem, 6) * 40,
      easing: SAIDA_SUAVE,
      useNativeDriver: NATIVO,
    }).start();
  }, [v, ordem]);
  if (reduzido) return <View style={estilo}>{children}</View>;
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [deslocamento, 0] });
  return <Animated.View style={[estilo, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

const PressableAnimado = Animated.createAnimatedComponent(Pressable);

type PropsTocavel = Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  estilo?: StyleProp<ViewStyle>;
  /** Estilo extra enquanto o dedo está em cima. */
  estiloPressionado?: StyleProp<ViewStyle>;
  /** Quanto encolhe ao tocar (1 = nada). */
  escala?: number;
};

/** Toque com resposta: encolhe um pouquinho enquanto o dedo está em cima e volta sem "quique". */
export function Tocavel({ children, estilo, estiloPressionado, escala = 0.97, onPressIn, onPressOut, disabled, ...resto }: PropsTocavel) {
  const reduzido = useMovimentoReduzido();
  const v = useRef(new Animated.Value(1)).current;
  const [pressionado, setPressionado] = useState(false);
  const ir = (para: number) => {
    if (reduzido) return;
    Animated.spring(v, { toValue: para, speed: 40, bounciness: 0, useNativeDriver: NATIVO }).start();
  };
  return (
    <PressableAnimado
      {...resto}
      disabled={disabled}
      onPressIn={(e) => {
        setPressionado(true);
        ir(escala);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressionado(false);
        ir(1);
        onPressOut?.(e);
      }}
      style={[estilo, pressionado && !disabled && estiloPressionado, { transform: [{ scale: v }] }]}
    >
      {children}
    </PressableAnimado>
  );
}

/** Bloco que pulsa enquanto carrega (no lugar do "rodinha girando"). */
export function Esqueleto({ largura = '100%', altura = 16, arredondado = raio.sm, estilo }: {
  largura?: ViewStyle['width'];
  altura?: number;
  arredondado?: number;
  estilo?: StyleProp<ViewStyle>;
}) {
  const reduzido = useMovimentoReduzido();
  const v = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    if (reduzido) return;
    const laco = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVO }),
        Animated.timing(v, { toValue: 0.55, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVO }),
      ]),
    );
    laco.start();
    return () => laco.stop();
  }, [v, reduzido]);
  return <Animated.View style={[{ width: largura, height: altura, borderRadius: arredondado, backgroundColor: cores.borda, opacity: v }, estilo]} />;
}

/** Lista de cartões "carregando" com o mesmo formato do cartão de loja ou de produto. */
export function ListaEsqueleto({ quantidade = 4, comFoto = true }: { quantidade?: number; comFoto?: boolean }) {
  return (
    <View accessibilityLabel="Carregando" accessibilityRole="progressbar">
      {Array.from({ length: quantidade }, (_, i) => (
        <View key={i} style={estilos.cartaoEsqueleto}>
          {comFoto && <Esqueleto largura={52} altura={52} arredondado={13} />}
          <View style={{ flex: 1, gap: 8 }}>
            <Esqueleto largura="60%" altura={16} />
            <Esqueleto largura="85%" altura={12} />
            <Esqueleto largura="40%" altura={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Valor que aparece com uma leve "pulsada" quando muda (ex.: total do carrinho). */
export function Pulsar({ chave, children, estilo }: { chave: string | number; children: ReactNode; estilo?: StyleProp<ViewStyle> }) {
  const reduzido = useMovimentoReduzido();
  const v = useRef(new Animated.Value(1)).current;
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    if (reduzido) return;
    Animated.sequence([
      Animated.timing(v, { toValue: 1.08, duration: 90, useNativeDriver: NATIVO }),
      Animated.spring(v, { toValue: 1, speed: 30, bounciness: 6, useNativeDriver: NATIVO }),
    ]).start();
  }, [chave, v, reduzido]);
  return <Animated.View style={[estilo, { transform: [{ scale: v }] }]}>{children}</Animated.View>;
}

/** Barra de progresso que anda suave até o valor (0 a 1). */
export function BarraProgresso({ valor, cor = cores.azul }: { valor: number; cor?: string }) {
  const v = useRef(new Animated.Value(0)).current;
  const reduzido = useMovimentoReduzido();
  useEffect(() => {
    const alvo = Math.max(0, Math.min(1, valor));
    if (reduzido) v.setValue(alvo);
    // Largura não roda fora do JavaScript; é curta e leve.
    else Animated.timing(v, { toValue: alvo, duration: DURACAO.longa, easing: SAIDA_SUAVE, useNativeDriver: false }).start();
  }, [valor, v, reduzido]);
  const largura = v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  return (
    <View style={estilos.trilho} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(valor * 100) }}>
      <Animated.View style={[estilos.barra, { width: largura, backgroundColor: cor }]} />
    </View>
  );
}

/** Círculo de confirmação que "pousa" na tela (pedido pago, entregue). */
export function Confirmado({ tamanho = 64, cor = cores.sucesso, children }: { tamanho?: number; cor?: string; children: ReactNode }) {
  const reduzido = useMovimentoReduzido();
  const v = useRef(new Animated.Value(reduzido ? 1 : 0)).current;
  useEffect(() => {
    if (reduzido) return v.setValue(1);
    Animated.spring(v, { toValue: 1, speed: 14, bounciness: 8, useNativeDriver: NATIVO }).start();
  }, [v, reduzido]);
  return (
    <Animated.View
      style={{
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 2,
        backgroundColor: cor,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: v,
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

const estilos = StyleSheet.create({
  cartaoEsqueleto: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: cores.branco,
    borderRadius: raio.lg,
    padding: 12,
    marginHorizontal: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: cores.borda,
  },
  trilho: { height: 8, borderRadius: 4, backgroundColor: cores.azulClaro, backgroundImage: vidro.claro.backgroundImage, overflow: 'hidden' },
  barra: { height: 8, borderRadius: 4, backgroundImage: vidro.escuro.backgroundImage },
});
