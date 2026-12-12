import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/** Guarda valores pequenos: no celular, no cofre do aparelho (SecureStore); no navegador, no localStorage. */
export async function lerValor(chave: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(chave) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(chave);
}

export async function salvarValor(chave: string, valor: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (valor) globalThis.localStorage?.setItem(chave, valor);
      else globalThis.localStorage?.removeItem(chave);
    } catch {
      // navegador sem armazenamento: vale só enquanto a página estiver aberta
    }
    return;
  }
  if (valor) await SecureStore.setItemAsync(chave, valor);
  else await SecureStore.deleteItemAsync(chave);
}

/** Token de login. */
const CHAVE_SESSAO = 'ilook.sessao';
export const lerToken = () => lerValor(CHAVE_SESSAO);
export const salvarToken = (token: string | null) => salvarValor(CHAVE_SESSAO, token);
