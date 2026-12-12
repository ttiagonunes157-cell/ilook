import { memo, useMemo } from 'react';
import { View } from 'react-native';
import { gerarQrCode } from '@ilook/shared';

/**
 * Desenha um QR Code com quadradinhos (Views), sem biblioteca extra. Cada linha junta os módulos
 * escuros seguidos num retângulo só, para ficar leve. Margem branca de 4 módulos (exigida pela norma).
 */
export const QrCode = memo(function QrCode({ texto, tamanho = 240, rotulo }: { texto: string; tamanho?: number; rotulo: string }) {
  const desenho = useMemo(() => {
    try {
      const qr = gerarQrCode(texto);
      const total = qr.tamanho + 8;
      const lado = Math.max(1, Math.floor(tamanho / total));
      const retangulos: { x: number; y: number; w: number }[] = [];
      qr.modulos.forEach((linha, y) => {
        let inicio = -1;
        for (let x = 0; x <= linha.length; x++) {
          const escuro = x < linha.length && linha[x];
          if (escuro && inicio < 0) inicio = x;
          if (!escuro && inicio >= 0) {
            retangulos.push({ x: inicio, y, w: x - inicio });
            inicio = -1;
          }
        }
      });
      return { lado, total, retangulos };
    } catch {
      return null;
    }
  }, [texto, tamanho]);

  if (!desenho) return null;
  const { lado, total, retangulos } = desenho;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={rotulo}
      style={{ width: total * lado, height: total * lado, backgroundColor: '#FFFFFF', alignSelf: 'center' }}
    >
      {retangulos.map((r, i) => (
        <View
          key={i}
          style={{ position: 'absolute', left: (r.x + 4) * lado, top: (r.y + 4) * lado, width: r.w * lado, height: lado, backgroundColor: '#000000' }}
        />
      ))}
    </View>
  );
});
