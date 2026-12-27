import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  CLIENTE_VAZIO,
  ETAPAS_CLIENTE,
  errosDoFormulario,
  mascararCPF,
  mascararData,
  mascararTelefone,
  REGRAS_CLIENTE,
  semErros,
  type FormCliente,
  type IdDocumento,
} from '@ilook/shared';
import { cores, fonte, marca, raio } from '@ilook/ui';
import { vidro } from '../src/componentes/Vidro';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErroApi, mensagemDeErro } from '../src/api';
import { Botao } from '../src/componentes/Botao';
import { Campo } from '../src/componentes/Campo';
import { useSessao } from '../src/estado/sessao';
import { BarraProgresso, Surgir } from '../src/animacao';
import { CaixaAceite, LinkDocumento, ModalDocumento } from '../src/componentes/Termos';
import { LogoMarca } from '../src/componentes/LogoMarca';

/** Primeiro passo do cadastro: a pessoa escolhe se quer comprar ou vender. */
export default function Cadastro() {
  const { voltar } = useLocalSearchParams<{ voltar?: string }>();
  const [tipo, setTipo] = useState<'cliente' | null>(null);

  if (tipo === 'cliente') return <CadastroCliente voltar={voltar} />;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundoSecundario }} contentContainerStyle={{ padding: 18, gap: 12 }}>
      <View style={estilos.marca}><LogoMarca pequena slogan /></View>
      <View style={estilos.intro}><Text style={estilos.titulo}>Como você quer usar o {marca.nome}?</Text><Text style={estilos.introTexto}>Escolha uma opção para começar.</Text></View>
      <Opcao
        icone="bag-handle"
        titulo="Quero ser cliente"
        texto="Compre nas lojas da sua cidade e receba em casa."
        aoTocar={() => setTipo('cliente')}
      />
      <Opcao
        icone="storefront"
        titulo="Quero ser lojista"
        texto="Cadastre sua loja, receba pedidos e venda pelo app."
        aoTocar={() => router.replace('/lojista/cadastro')}
      />
      <Opcao
        icone="bicycle"
        titulo="Quero ser entregador"
        texto="Faça entregas de bicicleta, moto ou carro e ganhe por corrida."
        aoTocar={() => router.replace('/entregador/cadastro')}
      />
      <Botao titulo="Já tenho conta" variante="texto" aoTocar={() => router.replace({ pathname: '/entrar', params: voltar ? { voltar } : {} })} />
    </ScrollView>
  );
}

function Opcao(p: { icone: 'bag-handle' | 'storefront' | 'bicycle'; titulo: string; texto: string; aoTocar: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={p.titulo} onPress={p.aoTocar} style={({ pressed }) => [estilos.opcao, pressed && { opacity: 0.85 }]}>
      <View style={estilos.icone}>
        <Ionicons name={p.icone} size={28} color={cores.branco} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={estilos.opcaoTitulo}>{p.titulo}</Text>
        <Text style={estilos.opcaoTexto}>{p.texto}</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={cores.azul} />
    </Pressable>
  );
}

const PASSOS_CLIENTE = ETAPAS_CLIENTE.length + 1; // + a tela dos termos

/** Cadastro do cliente em passos curtos, como no iFood: um assunto por tela e os termos no final. */
function CadastroCliente({ voltar }: { voltar?: string }) {
  const { cadastrarCliente } = useSessao();
  const [form, setForm] = useState<FormCliente>(CLIENTE_VAZIO);
  const [passo, setPasso] = useState(0);
  const [mostrarErros, setMostrarErros] = useState(false);
  const [errosServidor, setErrosServidor] = useState<Partial<Record<keyof FormCliente, string>>>({});
  const [erroGeral, setErroGeral] = useState('');
  const [emailRepetido, setEmailRepetido] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [aceitaTermos, setAceitaTermos] = useState(false);
  const [aceitaPrivacidade, setAceitaPrivacidade] = useState(false);
  const [documento, setDocumento] = useState<IdDocumento | null>(null);

  const naTelaDosTermos = passo === ETAPAS_CLIENTE.length;
  const etapa = ETAPAS_CLIENTE[Math.min(passo, ETAPAS_CLIENTE.length - 1)];
  const erros = errosDoFormulario(form, etapa.regras);
  const erroDe = (c: keyof FormCliente) => (mostrarErros ? erros[c] : undefined) ?? errosServidor[c];
  const mudar = (c: keyof FormCliente) => (v: string) => {
    setForm((f) => ({ ...f, [c]: v }));
    setErrosServidor((e) => ({ ...e, [c]: undefined }));
  };

  async function continuar() {
    setErroGeral('');
    if (!naTelaDosTermos) {
      setMostrarErros(true);
      if (!semErros(erros)) return;
      setMostrarErros(false);
      return setPasso(passo + 1);
    }
    if (!aceitaTermos || !aceitaPrivacidade) return setErroGeral('Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.');
    setEnviando(true);
    try {
      await cadastrarCliente(form);
      if (voltar) router.replace(voltar as never);
      else router.back();
    } catch (e) {
      setErroGeral(mensagemDeErro(e));
      setEmailRepetido(e instanceof ErroApi && e.status === 409 && /e-mail/i.test(e.message));
      if (e instanceof ErroApi && e.campos) {
        setErrosServidor(e.campos as never);
        // Volta para o passo do primeiro campo com erro.
        const i = ETAPAS_CLIENTE.findIndex((et) => Object.keys(et.regras).some((c) => (e.campos as Record<string, string>)[c]));
        if (i >= 0) setPasso(i);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.branco }}>
      <View style={estilos.progresso}>
        <Text style={estilos.passoTexto}>
          Passo {passo + 1} de {PASSOS_CLIENTE}
        </Text>
        <BarraProgresso valor={(passo + 1) / PASSOS_CLIENTE} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        <Surgir key={passo} deslocamento={12}>
          <Text style={estilos.titulo}>{naTelaDosTermos ? 'Quase lá!' : etapa.pergunta}</Text>

          {passo === 0 && (
            <>
              <Text style={estilos.sub}>É com ele que você entra no app e recebe os avisos dos seus pedidos.</Text>
              <Campo rotulo="E-mail" valor={form.email} aoMudar={mudar('email')} teclado="email-address" placeholder="seuemail@exemplo.com" erro={erroDe('email')} />
            </>
          )}
          {passo === 1 && (
            <>
              <Text style={estilos.sub}>A loja e o entregador veem só o seu primeiro nome.</Text>
              <Campo rotulo="Nome completo" valor={form.nome} aoMudar={mudar('nome')} palavras erro={erroDe('nome')} />
              <Campo rotulo="Celular com DDD" valor={form.celular} aoMudar={mudar('celular')} mascara={mascararTelefone} teclado="phone-pad" placeholder="(37) 99999-9999" erro={erroDe('celular')} />
            </>
          )}
          {passo === 2 && (
            <>
              <Text style={estilos.sub}>O CPF vai no pagamento Pix, e o nascimento confirma que você tem 18 anos. Eles ficam guardados cifrados.</Text>
              <Campo rotulo="CPF" valor={form.cpf} aoMudar={mudar('cpf')} mascara={mascararCPF} teclado="number-pad" placeholder="000.000.000-00" erro={erroDe('cpf')} />
              <Campo rotulo="Data de nascimento" valor={form.nascimento} aoMudar={mudar('nascimento')} mascara={mascararData} teclado="number-pad" placeholder="DD/MM/AAAA" erro={erroDe('nascimento')} />
            </>
          )}
          {passo === 3 && (
            <>
              <Text style={estilos.sub}>Use pelo menos 8 caracteres, com letras e números.</Text>
              <Campo rotulo="Senha" valor={form.senha} aoMudar={mudar('senha')} senha erro={erroDe('senha')} />
              <Campo rotulo="Confirme a senha" valor={form.confirmacao} aoMudar={mudar('confirmacao')} senha erro={erroDe('confirmacao')} />
            </>
          )}
          {naTelaDosTermos && (
            <>
              <View style={estilos.resumo}>
                <Text style={estilos.resumoNome}>{form.nome}</Text>
                <Text style={estilos.sub}>{form.email}</Text>
              </View>
              <CaixaAceite marcado={aceitaTermos} aoMudar={setAceitaTermos} erro={!!erroGeral}>
                <Text style={estilos.aceite}>
                  Li e aceito os <LinkDocumento id="TERMOS_USO" aoAbrir={setDocumento} />.
                </Text>
              </CaixaAceite>
              <CaixaAceite marcado={aceitaPrivacidade} aoMudar={setAceitaPrivacidade} erro={!!erroGeral}>
                <Text style={estilos.aceite}>
                  Li e aceito a <LinkDocumento id="PRIVACIDADE" aoAbrir={setDocumento} />, que explica como o {marca.nome} usa os meus dados.
                </Text>
              </CaixaAceite>
            </>
          )}
        </Surgir>
        {!!erroGeral && <Text style={[estilos.erro, { marginTop: 12 }]}>{erroGeral}</Text>}
        {emailRepetido && (
          <Botao titulo="Entrar com este e-mail" variante="secundario" aoTocar={() => router.replace({ pathname: '/entrar', params: voltar ? { voltar } : {} })} />
        )}
      </ScrollView>
      <SafeAreaView edges={['left', 'right', 'bottom']} style={estilos.rodape}>
        {passo > 0 && (
          <Botao
            titulo="Voltar"
            variante="secundario"
            aoTocar={() => {
              setMostrarErros(false);
              setErroGeral('');
              setPasso(passo - 1);
            }}
            estilo={{ flex: 1 }}
          />
        )}
        <Botao
          titulo={naTelaDosTermos ? 'Criar conta' : 'Continuar'}
          aoTocar={continuar}
          carregando={enviando}
          desativado={naTelaDosTermos && (!aceitaTermos || !aceitaPrivacidade)}
          estilo={{ flex: 2 }}
        />
      </SafeAreaView>
      <ModalDocumento id={documento} aoFechar={() => setDocumento(null)} />
    </View>
  );
}

const estilos = StyleSheet.create({
  titulo: { fontSize: fonte.titulo, fontWeight: '800', color: cores.azulEscuro },
  sub: { color: cores.textoSuave, marginTop: 4, marginBottom: 18 },
  erro: { color: cores.erro, marginBottom: 12 },
  progresso: { ...vidro.topo, padding: 16, paddingBottom: 12, gap: 8 },
  passoTexto: { fontWeight: '700', color: cores.azulEscuro },
  resumo: { backgroundColor: cores.fundo, borderRadius: raio.md, padding: 14, marginBottom: 12 },
  resumoNome: { fontSize: fonte.media, fontWeight: '700', color: cores.texto },
  aceite: { color: cores.texto, fontSize: fonte.normal, lineHeight: 21 },
  rodape: { ...vidro.rodape, flexDirection: 'row', gap: 10, padding: 16 },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: raio.lg, borderWidth: 1.5, borderColor: cores.borda, backgroundColor: cores.branco },
  icone: { ...vidro.primario, width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  opcaoTitulo: { fontSize: fonte.media + 1, fontWeight: '800', color: cores.texto },
  opcaoTexto: { color: cores.textoSuave, marginTop: 2 },
  marca: { alignItems: 'center', marginVertical: 10 },
  intro: { marginBottom: 4 },
  introTexto: { color: cores.textoSuave, marginTop: 4 },
});
