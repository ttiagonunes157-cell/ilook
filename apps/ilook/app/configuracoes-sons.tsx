import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { cores, fonte, raio } from '@ilook/ui';
import { Botao } from '../src/componentes/Botao';
import {
  carregarPreferenciasSom,
  ESTUDIO_SONS_ATIVO,
  PREFERENCIAS_PADRAO,
  salvarPreferenciasSom,
  tocarSom,
  type PreferenciasSom,
} from '../src/sons';

/** Perfil → Configurações → Sons e vibração (controla notificações, vibrações, microinterações e alertas). */
export default function ConfiguracoesSons() {
  const [prefs, setPrefs] = useState<PreferenciasSom>(PREFERENCIAS_PADRAO);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    carregarPreferenciasSom().then((p) => {
      setPrefs(p);
      setCarregado(true);
    });
  }, []);

  async function alternar(chave: keyof PreferenciasSom, valor: boolean) {
    const atualizado = await salvarPreferenciasSom({ [chave]: valor });
    setPrefs(atualizado);
  }

  const linhas: { chave: keyof PreferenciasSom; titulo: string; detalhe: string; icone: keyof typeof Ionicons.glyphMap }[] = [
    {
      chave: 'notificacoes',
      titulo: 'Sons de notificações',
      detalhe: 'Confirmações de pedidos, reservas, pagamentos e pontos Rewards.',
      icone: 'notifications-outline',
    },
    {
      chave: 'vibracoes',
      titulo: 'Vibrações sincronizadas',
      detalhe: 'Retorno tátil nos eventos importantes de compra, loja e entrega.',
      icone: 'phone-portrait-outline',
    },
    {
      chave: 'microinteracoes',
      titulo: 'Microinterações',
      detalhe: 'Toques sutis ao adicionar peças ao carrinho ou aos favoritos.',
      icone: 'sparkles-outline',
    },
    {
      chave: 'alertas',
      titulo: 'Alertas de pedidos e corridas',
      detalhe: 'Assinatura sonora para novos pedidos da loja, lembretes de aceite e corridas.',
      icone: 'volume-high-outline',
    },
    {
      chave: 'respeitarSilencioso',
      titulo: 'Respeitar modo silencioso',
      detalhe: 'Quando ativado, segue o silêncio do sistema operacional do celular.',
      icone: 'volume-mute-outline',
    },
  ];

  return (
    <ScrollView style={estilos.tela} contentContainerStyle={estilos.conteudo}>
      <Stack.Screen options={{ title: 'Sons e vibração' }} />
      <Text style={estilos.selo}>IDENTIDADE SONORA ILOOK</Text>
      <Text style={estilos.titulo}>Sons e vibração</Text>
      <Text style={estilos.subtitulo}>
        Ajuste os sons e o retorno tátil do aplicativo. O iLook evita sons duplicados e nunca reproduz dois efeitos ao mesmo tempo.
      </Text>

      <View style={estilos.cartao}>
        {linhas.map((item, idx) => (
          <View key={item.chave} style={[estilos.linha, idx > 0 && estilos.bordaTopo]}>
            <View style={estilos.iconeBox}>
              <Ionicons name={item.icone} size={20} color={cores.azul} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={estilos.rotulo}>{item.titulo}</Text>
              <Text style={estilos.detalhe}>{item.detalhe}</Text>
            </View>
            <Switch
              disabled={!carregado}
              value={prefs[item.chave]}
              onValueChange={(v) => void alternar(item.chave, v)}
              trackColor={{ false: cores.borda, true: cores.azulEletrico }}
              thumbColor={cores.branco}
              accessibilityLabel={item.titulo}
            />
          </View>
        ))}
      </View>

      <View style={estilos.acoes}>
        <Botao titulo="Testar assinatura sonora iLook" aoTocar={() => void tocarSom('prop_04_premium_instrumental', { forcar: true })} />
        <Botao titulo="Testar alerta de corrida" variante="secundario" aoTocar={() => void tocarSom('ent_nova_corrida', { forcar: true })} />
        {ESTUDIO_SONS_ATIVO && (
          <Botao
            titulo="Abrir estúdio sonoro (12 propostas + 34 eventos)"
            variante="secundario"
            aoTocar={() => router.push('/dev-sons')}
          />
        )}
      </View>
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundoSecundario },
  conteudo: { padding: 16, gap: 12, paddingBottom: 36 },
  selo: { fontSize: 11, fontWeight: '800', letterSpacing: 0.9, color: cores.azulEletrico },
  titulo: { fontSize: fonte.grande, fontWeight: '900', color: cores.azul },
  subtitulo: { color: cores.textoSuave, lineHeight: 20 },
  cartao: { backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, paddingHorizontal: 14 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  bordaTopo: { borderTopWidth: 1, borderTopColor: cores.borda },
  iconeBox: { width: 38, height: 38, borderRadius: 12, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
  rotulo: { fontWeight: '800', color: cores.texto, fontSize: fonte.normal },
  detalhe: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 2, lineHeight: 18 },
  acoes: { gap: 10, marginTop: 6 },
});
