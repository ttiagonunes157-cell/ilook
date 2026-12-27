import { Platform } from 'react-native';
import * as Picker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File, Paths } from 'expo-file-system';
import * as Location from 'expo-location';
import { chamar } from './api';
import type { Produto } from './api/tipos';

export type FotoLocal = { uri: string; width: number; height: number };
export type Area = { x: number; y: number; largura: number; altura: number };
export type Sugestao = Area & { cor: string };
export const INTEIRA: Area = { x: 0, y: 0, largura: 1, altura: 1 };
export const modos = { RETIRADA:'Retirada', ENTREGA_PROPRIA:'Entrega da loja', TRANSPORTADORA:'Transportadora' };
export type Filtros = { tamanho?: string; preco?: string; categoria?: string; raioKm?: number; modalidade?: keyof typeof modos };
export type Resultado = {
  produto: Produto; lojaNome: string; aberta: boolean; opcoes: string[]; categoria: string;
  distanciaMetros: number | null; modalidades: (keyof typeof modos)[];
};
export type Busca = {
  caracteristicas: { cor: string; textura: string; formato: string; pista: { categoria: string; estilo?: string; tipo?: string } | null };
  regioes: Sugestao[]; categorias: string[]; indexacaoPendente: boolean;
  resultados: Resultado[]; alternativas: Resultado[];
};

// Só as cópias geradas pelo manipulador ou pelo seletor no cache privado do app.
export function liberarFoto(uri: string, seletor = false) {
  try {
    if (Platform.OS === 'web') {
      if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
      return;
    }
    if (!uri.startsWith('file://')) return;
    const arquivo = new File(uri);
    const cache = Paths.cache.uri.replace(/\/?$/, '/');
    if (!arquivo.uri.startsWith(cache) || (seletor && !arquivo.uri.startsWith(cache+'ImagePicker/'))) return;
    if (arquivo.exists) arquivo.delete();
  } catch { /* O sistema também pode descartar o cache a qualquer momento. */ }
}

export async function escolherFoto(camera: boolean): Promise<FotoLocal | null> {
  if (camera && Platform.OS !== 'web' && !(await Picker.requestCameraPermissionsAsync()).granted) {
    throw new Error('Autorize a câmera nos ajustes do aparelho ou escolha uma foto da galeria.');
  }
  const abrir = camera ? Picker.launchCameraAsync : Picker.launchImageLibraryAsync;
  const escolha = await abrir({mediaTypes:['images'], quality:1, exif:false, allowsEditing:false});
  if (escolha.canceled) return null;
  const { uri, width, height } = escolha.assets[0];
  try {
    const ctx = ImageManipulator.manipulate(uri);
    if (Math.max(width, height) > 960 || !width || !height) ctx.resize(width >= height ? {width:960} : {height:960});
    const ref = await ctx.renderAsync();
    if (Math.min(ref.width, ref.height) < 32 || Math.max(ref.width, ref.height) > 4096) throw new Error();
    const salva = await ref.saveAsync({compress:0.88, format:SaveFormat.JPEG});
    return {uri:salva.uri, width:salva.width, height:salva.height};
  } catch {
    throw new Error('Não foi possível preparar a foto. Tente um JPG ou uma captura de tela.');
  } finally {
    liberarFoto(uri, true);
  }
}

async function jpeg(foto: FotoLocal, area: Area) {
  const originX = Math.round(area.x * foto.width), originY = Math.round(area.y * foto.height);
  const width = Math.min(foto.width-originX, Math.round(area.largura*foto.width));
  const height = Math.min(foto.height-originY, Math.round(area.altura*foto.height));
  if (Math.min(width,height) < 16) throw new Error('Amplie o recorte ou escolha uma imagem maior.');
  try {
    const ctx = ImageManipulator.manipulate(foto.uri).crop({originX,originY,width,height});
    const ref = await ctx.renderAsync();
    const salva = await ref.saveAsync({compress:0.80, format:SaveFormat.JPEG, base64:true});
    liberarFoto(salva.uri);
    if (!salva.base64 || salva.base64.length > 2_000_000) throw new Error();
    return salva.base64;
  } catch {
    throw new Error('Não foi possível recortar a imagem. Escolha outra e tente novamente.');
  }
}

async function pontoAtual() {
  try {
    const p = await Location.requestForegroundPermissionsAsync();
    if (p.granted) {
      const {coords} = await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
      return {lat:+coords.latitude.toFixed(3), lng:+coords.longitude.toFixed(3)};
    }
  } catch { /* Oferece a busca sem GPS abaixo. */ }
  throw new Error('Autorize a localização e ligue o GPS ou remova o filtro de distância.');
}

export async function procurarFoto(foto: FotoLocal, area: Area, municipioIbge: string, f: Filtros, atual: () => boolean) {
  const preco = f.preco?.trim();
  if (preco && (!/^\d{1,7}([,.]\d{1,2})?$/.test(preco) || +preco.replace(',','.') <= 0))
    throw new Error('Confira o valor máximo. Exemplo R$ 99,90.');
  const ponto = f.raioKm ? await pontoAtual() : undefined;
  if (!atual()) return;
  const imagemBase64 = await jpeg(foto, area);
  if (!atual()) return;
  return chamar<Busca>('POST','/busca/foto',{
    imagemBase64, municipioIbge, tamanho:f.tamanho?.trim() || undefined, categoria:f.categoria,
    precoMaximoCentavos:preco ? Math.round(+preco.replace(',','.')*100) : undefined,
    ponto, raioKm:f.raioKm, modalidade:f.modalidade,
  });
}
