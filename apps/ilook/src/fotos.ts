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
type FormatoUpload = FormatoFoto | { largura: number; proporcao: null };

/** Produto: quadrada. Logo: quadrado pequeno. Capa: faixa larga no topo da loja. */
export const FORMATOS = {
  produto: { largura: 800, proporcao: [1, 1] },
  logo: { largura: 400, proporcao: [1, 1] },
  capa: { largura: 1200, proporcao: [16, 9] },
  // Preservar as bordas de documentos e selfies. Limite aplicado ao lado mais longo.
  documento: { largura: 1600, proporcao: null },
} satisfies Record<string, FormatoUpload>;

/** No navegador a câmera não é confiável; lá só a galeria (arquivo). */
export const temCamera = Platform.OS !== 'web';

export class SemPermissao extends Error {}

export async function escolherFoto(origem: Origem, { largura, proporcao }: FormatoUpload): Promise<FotoEscolhida | null> {
  // O seletor do sistema fornece acesso ao arquivo escolhido sem leitura geral da galeria.
  if (origem === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    throw new SemPermissao('O iLook precisa da câmera para tirar a foto. Libere nas configurações do celular.');
  }

  const opcoes: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'], allowsEditing: !!proporcao, ...(proporcao ? { aspect: proporcao } : {}), quality: 1,
  };
  const r = origem === 'camera' ? await ImagePicker.launchCameraAsync(opcoes) : await ImagePicker.launchImageLibraryAsync(opcoes);
  if (r.canceled || !r.assets?.length) return null;
  const { uri, width, height } = r.assets[0];

  const contexto = ImageManipulator.manipulate(uri);
  if (!proporcao) {
    if (Math.max(width, height) > largura) contexto.resize(width >= height ? { width: largura } : { height: largura });
    const imagem = await contexto.renderAsync();
    for (const compress of [0.85,0.7,0.55]) {
      const salva = await imagem.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
      const base64 = salva.base64?.replace(/^data:[^,]+,/, '');
      if (base64 && base64.length <= 2_400_000) return { uri: salva.uri, base64 };
    }
    throw new Error('Foto muito grande. Tente uma imagem menor e mantenha todas as bordas do documento visíveis.');
  }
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
