/**
 * Escolher foto (galeria ou câmera) e deixar leve antes de enviar:
 * recorta no formato pedido, reduz a largura e salva em JPEG. Assim a foto chega rápido
 * mesmo no 4G e não pesa no servidor. O servidor confere de novo se é mesmo uma imagem.
 */
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export type FotoEscolhida = { uri: string; base64: string };
export type Origem = 'galeria' | 'camera';
export type FormatoFoto = { largura: number; proporcao: [number, number] };

/** Produto: quadrada. Logo: quadrado pequeno. Capa: faixa larga no topo da loja. */
export const FORMATOS = {
  produto: { largura: 800, proporcao: [1, 1] },
  logo: { largura: 400, proporcao: [1, 1] },
  capa: { largura: 1200, proporcao: [16, 9] },
} satisfies Record<string, FormatoFoto>;

/** No navegador a câmera não é confiável; lá só a galeria (arquivo). */
export const temCamera = Platform.OS !== 'web';

export class SemPermissao extends Error {}

export async function escolherFoto(origem: Origem, { largura, proporcao }: FormatoFoto): Promise<FotoEscolhida | null> {
  const permissao =
    origem === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permissao.granted) {
    throw new SemPermissao(
      origem === 'camera'
        ? 'O Ilook precisa da câmera para tirar a foto. Libere nas configurações do celular.'
        : 'O Ilook precisa acessar suas fotos. Libere nas configurações do celular.',
    );
  }

  const opcoes: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: proporcao, quality: 1 };
  const r = origem === 'camera' ? await ImagePicker.launchCameraAsync(opcoes) : await ImagePicker.launchImageLibraryAsync(opcoes);
  if (r.canceled || !r.assets?.length) return null;
  const { uri, width, height } = r.assets[0];

  const contexto = ImageManipulator.manipulate(uri);
  // Recorte central no formato certo (no navegador e no iPhone o recorte do seletor não segue a proporção).
  const alvo = proporcao[0] / proporcao[1];
  let w = width;
  if (width && height && Math.abs(width / height - alvo) > 0.01) {
    w = width / height > alvo ? Math.round(height * alvo) : width;
    const h = width / height > alvo ? height : Math.round(width / alvo);
    contexto.crop({ originX: Math.round((width - w) / 2), originY: Math.round((height - h) / 2), width: w, height: h });
  }
  if (!w || w > largura) contexto.resize({ width: largura });
  const imagem = await contexto.renderAsync();
  const salva = await imagem.saveAsync({ compress: 0.7, format: SaveFormat.JPEG, base64: true });
  if (!salva.base64) throw new Error('Não foi possível preparar a foto. Tente outra.');
  return { uri: salva.uri, base64: salva.base64.replace(/^data:[^,]+,/, '') };
}
