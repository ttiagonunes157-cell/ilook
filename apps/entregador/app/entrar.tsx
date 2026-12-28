import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { router } from 'expo-router';
import { cores, fonte } from '@ilook/ui';
import { Botao } from '../../ilook/src/componentes/Botao';
import { Campo } from '../../ilook/src/componentes/Campo';
import { mensagemDeErro } from '../../ilook/src/api';
import { useSessao } from '../../ilook/src/estado/sessao';
import { IdentidadeGoogle } from '../../ilook/src/componentes/IdentidadeGoogle';
import { ESTUDIO_SONS_ATIVO } from '../../ilook/src/sons';

export default function EntrarEntregador() {
  const { entrar } = useSessao();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  async function enviar() {
    setErro(''); setCarregando(true);
    try { await entrar(email.trim().toLowerCase(), senha); router.replace('/entregador'); }
    catch (e) { setErro(mensagemDeErro(e)); }
    finally { setCarregando(false); }
  }
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: cores.branco }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
        <Text style={s.titulo}>Acesse sua conta</Text>
        <Text style={s.sub}>Use o mesmo login do iLook. A conta e as entregas ficam sincronizadas com o marketplace.</Text>
        <Campo rotulo="E-mail" valor={email} aoMudar={setEmail} teclado="email-address" />
        <Campo rotulo="Senha" valor={senha} aoMudar={setSenha} senha />
        {!!erro && <Text style={s.erro}>{erro}</Text>}
        <Botao titulo="Entrar" aoTocar={enviar} carregando={carregando} />
        <IdentidadeGoogle aoEntrar={()=>router.replace('/entregador')}/>
        <Botao titulo="Criar cadastro de entregador" variante="secundario" aoTocar={() => router.push('/entregador/cadastro')} />
        {ESTUDIO_SONS_ATIVO && (
          <Botao titulo="Estúdio Sonoro (Homologação)" variante="secundario" aoTocar={() => router.push('/dev-sons')} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({ container: { flexGrow: 1, padding: 22, justifyContent: 'center', gap: 12 }, titulo: { fontSize: fonte.titulo, fontWeight: '800', color: cores.azulEscuro }, sub: { color: cores.textoSuave, lineHeight: 21, marginBottom: 8 }, erro: { color: cores.erro } });
