import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AVISO_MODELO, DOCUMENTOS, type IdDocumento } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { Tocavel } from '../animacao';
import { Botao } from './Botao';

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** O texto inteiro de um documento (termos ou política). */
export function CorpoDocumento({ id }: { id: IdDocumento }) {
  const d = DOCUMENTOS[id];
  return (
    <View style={{ gap: 14 }}>
      <Text style={estilos.titulo}>{d.titulo}</Text>
      <Text style={estilos.versao}>Versão de {dataBr(d.versao)}</Text>
      <Text style={estilos.aviso}>{AVISO_MODELO}</Text>
      {d.secoes.map((s) => (
        <View key={s.titulo} style={{ gap: 6 }}>
          <Text style={estilos.secao}>{s.titulo}</Text>
          {s.paragrafos.map((p, i) => (
            <Text key={i} style={estilos.paragrafo}>
              {p}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Abre o documento por cima da tela, sem perder o que a pessoa já preencheu. */
export function ModalDocumento({ id, aoFechar }: { id: IdDocumento | null; aoFechar: () => void }) {
  return (
    <Modal visible={!!id} animationType="slide" onRequestClose={aoFechar} presentationStyle="pageSheet">
      <View style={{ flex: 1, backgroundColor: cores.branco }}>
        <View style={estilos.topoModal}>
          <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={aoFechar} hitSlop={12}>
            <Ionicons name="close" size={26} color={cores.texto} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 4 }}>{id && <CorpoDocumento id={id} />}</ScrollView>
        <View style={{ padding: 16 }}>
          <Botao titulo="Fechar" variante="secundario" aoTocar={aoFechar} />
        </View>
      </View>
    </Modal>
  );
}

/** Caixa de marcar com texto (aceite de termos, declaração). */
export function CaixaAceite({ marcado, aoMudar, children, erro }: { marcado: boolean; aoMudar: (v: boolean) => void; children: ReactNode; erro?: boolean }) {
  return (
    <Tocavel accessibilityRole="checkbox" accessibilityState={{ checked: marcado }} aria-checked={marcado} onPress={() => aoMudar(!marcado)} escala={0.99} estilo={estilos.linhaCaixa}>
      <View style={[estilos.caixa, marcado && estilos.caixaMarcada, erro && !marcado && { borderColor: cores.erro }]}>
        {marcado && <Ionicons name="checkmark" size={18} color={cores.branco} />}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Tocavel>
  );
}

/** Texto azul sublinhado que abre um documento. */
export function LinkDocumento({ id, aoAbrir, texto }: { id: IdDocumento; aoAbrir: (id: IdDocumento) => void; texto?: string }) {
  return (
    <Text accessibilityRole="link" onPress={() => aoAbrir(id)} style={estilos.link}>
      {texto ?? DOCUMENTOS[id].titulo}
    </Text>
  );
}

/**
 * Tela cheia "Atualizamos os termos": aparece quando a conta tem documento com versão nova (ou de antes dos
 * aceites). Sem aceitar, dá para sair da conta.
 */
export function AceitarPendentes({ pendentes, aoAceitar, aoSair }: { pendentes: IdDocumento[]; aoAceitar: () => Promise<void>; aoSair: () => void }) {
  const [marcados, setMarcados] = useState<Record<string, boolean>>({});
  const [aberto, setAberto] = useState<IdDocumento | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const todos = pendentes.every((id) => marcados[id]);
  return (
    <View style={{ flex: 1, backgroundColor: cores.branco }}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 64, gap: 16 }}>
        <View style={estilos.icone}>
          <Ionicons name="document-text" size={32} color={cores.branco} />
        </View>
        <Text style={estilos.tituloGrande}>Atualizamos nossos termos</Text>
        <Text style={estilos.paragrafo}>Para continuar usando o app, leia e aceite os documentos abaixo.</Text>
        {pendentes.map((id) => (
          <View key={id} style={estilos.cartaoDoc}>
            <Text style={estilos.secao}>{DOCUMENTOS[id].titulo}</Text>
            <Text style={estilos.versao}>{DOCUMENTOS[id].resumo}</Text>
            <LinkDocumento id={id} aoAbrir={setAberto} texto="Ler o documento" />
            <CaixaAceite marcado={!!marcados[id]} aoMudar={(v) => setMarcados((m) => ({ ...m, [id]: v }))}>
              <Text style={estilos.paragrafo}>Li e aceito</Text>
            </CaixaAceite>
          </View>
        ))}
        {!!erro && <Text style={{ color: cores.erro }}>{erro}</Text>}
        <Botao
          titulo="Aceitar e continuar"
          desativado={!todos}
          carregando={enviando}
          aoTocar={async () => {
            setEnviando(true);
            setErro('');
            try {
              await aoAceitar();
            } catch {
              setErro('Não deu certo. Confira a internet e tente de novo.');
            } finally {
              setEnviando(false);
            }
          }}
        />
        <Botao titulo="Sair da conta" variante="texto" aoTocar={aoSair} />
      </ScrollView>
      <ModalDocumento id={aberto} aoFechar={() => setAberto(null)} />
    </View>
  );
}

const estilos = StyleSheet.create({
  titulo: { fontSize: fonte.titulo, fontWeight: '800', color: cores.azulEscuro },
  tituloGrande: { fontSize: fonte.titulo + 2, fontWeight: '800', color: cores.azulEscuro },
  versao: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  aviso: { backgroundColor: cores.alertaClaro, color: cores.texto, borderRadius: raio.sm, padding: 10, fontSize: fonte.pequena + 1, lineHeight: 18 },
  secao: { fontSize: fonte.media, fontWeight: '700', color: cores.texto },
  paragrafo: { color: cores.texto, fontSize: fonte.normal, lineHeight: 22 },
  topoModal: { flexDirection: 'row', justifyContent: 'flex-end', padding: 16 },
  linhaCaixa: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 6 },
  caixa: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  caixaMarcada: { backgroundColor: cores.azul, borderColor: cores.azul },
  link: { color: cores.azul, fontWeight: '700', textDecorationLine: 'underline' },
  icone: { width: 60, height: 60, borderRadius: 16, backgroundColor: cores.azul, alignItems: 'center', justifyContent: 'center' },
  cartaoDoc: { borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, padding: 14, gap: 6 },
});
