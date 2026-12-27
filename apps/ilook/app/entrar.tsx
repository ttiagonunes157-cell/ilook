import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { errosDoFormulario, semErros, validarEmail, type Erros } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import { mensagemDeErro } from '../src/api';
import { Botao } from '../src/componentes/Botao';
import { Campo } from '../src/componentes/Campo';
import { useSessao } from '../src/estado/sessao';
import { IdentidadeGoogle } from '../src/componentes/IdentidadeGoogle';
import { LogoMarca } from '../src/componentes/LogoMarca';

type Form = { email: string; senha: string };

export default function Entrar() {
  const { voltar } = useLocalSearchParams<{ voltar?: string }>();
  const { entrar } = useSessao();
  const [form, setForm] = useState<Form>({ email: '', senha: '' });
  const [mostrarErros, setMostrarErros] = useState(false);
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

  const erros: Erros<Form> = errosDoFormulario(form, {
    email: validarEmail,
    senha: (v) => (v ? { ok: true } : { ok: false, erro: 'Informe a senha.' }),
  });

  async function enviar() {
    setMostrarErros(true);
    setErroGeral('');
    if (!semErros(erros)) return;
    setEnviando(true);
    try {
      await entrar(form.email, form.senha);
      voltarAoApp();
    } catch (e) {
      setErroGeral(mensagemDeErro(e).includes('Entre na sua conta') ? 'E-mail ou senha incorretos.' : mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  function voltarAoApp(){
    if(typeof voltar==='string' && /^\/(?!\/)/.test(voltar) && !voltar.includes('\\')) router.replace(voltar as never);
    else if(router.canGoBack()) router.back();
    else router.replace('/');
  }
  const mudar = (campo: keyof Form) => (v: string) => setForm((f) => ({ ...f, [campo]: v }));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundoSecundario }} contentContainerStyle={estilos.conteudo} keyboardShouldPersistTaps="handled">
      <View style={estilos.marca}><LogoMarca pequena slogan /></View>
      <View style={estilos.formulario}>
        <View style={estilos.icone}><Ionicons name="person-outline" size={23} color={cores.azulEletrico} /></View>
        <Text style={estilos.titulo}>Acesse sua conta</Text>
        <Text style={estilos.subtitulo}>Entre para acompanhar compras e salvar seus favoritos.</Text>
        <Campo rotulo="E-mail" valor={form.email} aoMudar={mudar('email')} teclado="email-address" placeholder="nome@email.com" erro={mostrarErros ? erros.email : undefined} />
        <Campo rotulo="Senha" valor={form.senha} aoMudar={mudar('senha')} senha erro={mostrarErros ? erros.senha : undefined} />
        {!!erroGeral && <Text style={estilos.erro}>{erroGeral}</Text>}
        <Botao titulo="Entrar" aoTocar={enviar} carregando={enviando} />
        <IdentidadeGoogle aoEntrar={voltarAoApp}/>
        <Botao titulo="Ainda não tenho conta" variante="texto" aoTocar={() => router.replace({ pathname: '/cadastro', params: voltar ? { voltar } : {} })} estilo={{ marginTop: 5 }} />
      </View>
      <View style={estilos.privacidade}><Ionicons name="lock-closed-outline" size={15} color={cores.textoSuave} /><Text style={estilos.privacidadeTexto}>Seus dados são usados para acessar sua conta e seus pedidos.</Text></View>
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  conteudo: { flexGrow: 1, justifyContent: 'center', padding: 18 },
  marca: { alignItems: 'center', marginBottom: 16 },
  formulario: { padding: 18, backgroundColor: cores.branco, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda },
  icone: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, backgroundColor: cores.azulClaro, marginBottom: 12 },
  titulo: { fontSize: fonte.titulo, fontWeight: '900', color: cores.texto },
  subtitulo: { color: cores.textoSuave, fontSize: fonte.normal, lineHeight: 20, marginTop: 4, marginBottom: 18 },
  erro: { color: cores.erro, marginBottom: 12 },
  privacidade: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 15 },
  privacidadeTexto: { color: cores.textoSuave, fontSize: fonte.pequena, textAlign: 'center', flexShrink: 1 },
});
