import { Platform, StyleSheet, Text, Vibration, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { vidro } from './Vidro';
import { Esqueleto, Surgir, Tocavel, useMovimentoReduzido } from '../animacao';
import { beneficiosLoja, desconto } from '../api/rewards';
import { usarDados } from '../usarDados';
import { Botao } from './Botao';

export function useToqueRewards() {
  const reduzir = useMovimentoReduzido();
  return () => { if (!reduzir && Platform.OS === 'android') Vibration.vibrate(18); };
}

export function BeneficiosRewards({ lojaId, subtotal, codigo, aplicar }: {
  lojaId: string; subtotal: number; codigo?: string; aplicar: (codigo: string) => void;
}) {
  const { dados, carregando, erro, recarregar } = usarDados(() => beneficiosLoja(lojaId), [lojaId]);
  if (carregando) return <Esqueleto altura={44} />;
  if (erro) return <Botao titulo="Tentar carregar cupons Rewards" variante="texto" aoTocar={recarregar} />;
  if (!dados?.length) return null;
  return <Surgir estilo={s.caixa}>
    <Text style={s.rotulo}>Cupons do seu nível</Text>
    {dados.map(c => {
      const falta = c.minimo_centavos - subtotal;
      const ativo = codigo === c.codigo;
      return <Tocavel key={c.codigo} accessibilityRole="button" accessibilityState={{ selected: ativo, disabled: falta > 0 }}
        disabled={falta > 0} estilo={[s.fileira, s.opcao, ativo && s.ativo]} onPress={() => aplicar(c.codigo)}>
        <Ionicons name={ativo ? 'checkmark-circle' : 'ticket-outline'} size={22} color={ativo ? cores.branco : cores.azulEletrico} />
        <View style={{ flex: 1 }}>
          <Text style={[s.rotulo, ativo && s.claro]}>{desconto(c)} de desconto · {c.codigo}</Text>
          <Text style={[s.detalhe, ativo && s.claro]}>{falta > 0 ? `Faltam ${formatarReais(falta)} em produtos` : ativo ? 'Cupom aplicado' : 'Toque para aplicar'}</Text>
        </View>
      </Tocavel>;
    })}
  </Surgir>;
}

export function Abas({ opcoes, atual, escolher }: { opcoes: readonly string[]; atual: string; escolher: (v: string) => void }) {
  return <View style={s.abas}>
    {opcoes.map(v => <Tocavel key={v} accessibilityRole="button" accessibilityState={{ selected: atual === v }}
      estilo={[s.pilula, atual === v && s.ativo]} onPress={() => escolher(v)}>
      <Text style={[s.rotulo, atual === v && s.claro]}>{v}</Text>
    </Tocavel>)}
  </View>;
}

export const s = StyleSheet.create({
  pagina: { backgroundColor: cores.fundo, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 72, gap: 16 },
  caixa: { borderRadius: raio.lg, padding: 16, borderColor: cores.borda, borderWidth: 1, gap: 10, backgroundColor: cores.branco },
  faixa: { borderRadius: raio.lg, padding: 20, gap: 12, backgroundColor: cores.azul, overflow: 'hidden' },
  fileira: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'space-between' },
  detalhe: { fontSize: 14, lineHeight: 21, color: cores.azulMedio },
  rotulo: { fontWeight: '700', color: cores.azul, fontSize: 14 },
  titulo: { fontWeight: '800', fontSize: fonte.media, color: cores.texto },
  saldo: { fontWeight: '800', fontSize: 34, color: cores.branco, letterSpacing: -0.8 },
  claro: { color: cores.branco },
  gelo: { color: cores.azulTextoClaro, fontSize: 14, lineHeight: 21 },
  azul: { color: cores.azulEletrico },
  erro: { color: cores.erro, fontSize: fonte.normal },
  opcao: { ...vidro.claro, borderRadius: raio.md, padding: 14, minHeight: 48 },
  abas: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pilula: { ...vidro.claro, minHeight: 44, paddingHorizontal: 12, paddingVertical: 7, justifyContent: 'center', borderRadius: raio.pilula },
  ativo: vidro.escuro,
  item: { gap: 5, paddingVertical: 12, borderBottomColor: cores.borda, borderBottomWidth: StyleSheet.hairlineWidth },
  codigo: { letterSpacing: 1.4, color: cores.azulEletrico, fontWeight: '800', fontSize: fonte.media },
  modal: { flex: 1, backgroundColor: '#04123388', justifyContent: 'flex-end' },
  folha: { backgroundColor: cores.branco, paddingTop: 18, paddingHorizontal: 20, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '86%' },
  vazio: { alignItems: 'center', gap: 10, paddingVertical: 28, paddingHorizontal: 10, borderRadius: raio.lg, backgroundColor: cores.fundoSecundario },
});
