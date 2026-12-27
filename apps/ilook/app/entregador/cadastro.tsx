import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  ENTREGADOR_VAZIO,
  errosDoFormulario,
  ETAPAS_ENTREGADOR,
  mascararCPF,
  mascararData,
  mascararPlaca,
  mascararTelefone,
  precisaCNH,
  ROTULO_VEICULO,
  semErros,
  somenteDigitos,
  type FormEntregador,
  type IdDocumento,
  type TipoVeiculo,
} from '@ilook/shared';
import { cores, fonte, marca, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErroApi, mensagemDeErro } from '../../src/api';
import { BarraProgresso, Surgir, Tocavel } from '../../src/animacao';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { CaixaAceite, LinkDocumento, ModalDocumento } from '../../src/componentes/Termos';
import { useSessao } from '../../src/estado/sessao';

const ICONE: Record<TipoVeiculo, 'bicycle' | 'speedometer' | 'car'> = { BICICLETA: 'bicycle', MOTO: 'speedometer', CARRO: 'car' };

/** "Quero ser entregador": cadastro em etapas, com as mesmas regras do servidor e os termos no final. */
export default function CadastroEntregador() {
  const { usuario, cadastrarEntregador } = useSessao();
  const [logado] = useState(!!usuario);
  const etapas = ETAPAS_ENTREGADOR.filter((e) => !(logado && e.titulo === 'Seus dados'));
  const [etapa, setEtapa] = useState(0);
  const [form, setForm] = useState<FormEntregador>(ENTREGADOR_VAZIO);
  const [mostrarErros, setMostrarErros] = useState(false);
  const [errosServidor, setErrosServidor] = useState<Partial<Record<keyof FormEntregador, string>>>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aceites, setAceites] = useState({ termos: false, privacidade: false });
  const [documento, setDocumento] = useState<IdDocumento | null>(null);

  if (usuario?.entregador && !enviando) return <Redirect href="/entregador" />;

  const atual = etapas[Math.min(etapa, etapas.length - 1)];
  const erros = errosDoFormulario(form, atual.regras);
  const erroDe = (c: keyof FormEntregador) => (mostrarErros ? erros[c] : undefined) ?? errosServidor[c];
  const definir = <K extends keyof FormEntregador>(c: K, v: FormEntregador[K]) => {
    setForm((f) => ({ ...f, [c]: v }));
    setErrosServidor((e) => ({ ...e, [c]: undefined }));
  };
  const mudar = (c: keyof FormEntregador) => (v: string) => definir(c, v as never);
  const naRevisao = atual.titulo === 'Revisão';
  const podeEnviar = aceites.termos && aceites.privacidade && form.declaracao;

  async function avancar() {
    setMostrarErros(true);
    setErroGeral('');
    if (!semErros(erros)) return;
    setMostrarErros(false);
    if (!naRevisao) return setEtapa(etapa + 1);
    setEnviando(true);
    try {
      // Quem já tem conta manda só o que é de entregador; o servidor usa os dados da conta.
      const corpo: Partial<FormEntregador> = logado
        ? { veiculo: form.veiculo, placa: form.placa, cnh: form.cnh, categoriaCnh: form.categoriaCnh, primeiraHabilitacao: form.primeiraHabilitacao, chavePix: form.chavePix, declaracao: true }
        : form;
      await cadastrarEntregador(corpo);
      router.replace('/entregador/documentos');
    } catch (e) {
      if (e instanceof ErroApi && e.campos) {
        setErrosServidor(e.campos as never);
        const i = etapas.findIndex((et) => Object.keys(et.regras).some((c) => (e.campos as Record<string, string>)[c]));
        if (i >= 0) setEtapa(i);
      }
      setErroGeral(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: cores.branco }}>
      <View style={estilos.progresso}>
        <Text style={estilos.etapaTexto}>
          Etapa {etapa + 1} de {etapas.length} · {atual.titulo}
        </Text>
        <BarraProgresso valor={(etapa + 1) / etapas.length} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        <Surgir key={atual.titulo} deslocamento={12}>
          {atual.titulo === 'Seus dados' && (
            <>
              <Text style={estilos.titulo}>Entregue com o {marca.nome}</Text>
              <Text style={estilos.sub}>Você escolhe quando ficar disponível e quais corridas aceitar.</Text>
              <Campo rotulo="Nome completo" valor={form.nome} aoMudar={mudar('nome')} palavras erro={erroDe('nome')} />
              <Campo rotulo="CPF" valor={form.cpf} aoMudar={mudar('cpf')} mascara={mascararCPF} teclado="number-pad" erro={erroDe('cpf')} />
              <Campo rotulo="Data de nascimento" valor={form.nascimento} aoMudar={mudar('nascimento')} mascara={mascararData} teclado="number-pad" placeholder="DD/MM/AAAA" erro={erroDe('nascimento')} />
              <Campo rotulo="Celular com DDD" valor={form.celular} aoMudar={mudar('celular')} mascara={mascararTelefone} teclado="phone-pad" erro={erroDe('celular')} />
              <Campo rotulo="E-mail" valor={form.email} aoMudar={mudar('email')} teclado="email-address" erro={erroDe('email')} />
              <Campo rotulo="Senha" valor={form.senha} aoMudar={mudar('senha')} senha dica="Mínimo de 8 caracteres, com letras e números." erro={erroDe('senha')} />
              <Campo rotulo="Confirme a senha" valor={form.confirmacao} aoMudar={mudar('confirmacao')} senha erro={erroDe('confirmacao')} />
            </>
          )}

          {atual.titulo === 'Veículo e habilitação' && (
            <>
              <Text style={estilos.titulo}>Como você vai entregar?</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                {(['BICICLETA', 'MOTO', 'CARRO'] as TipoVeiculo[]).map((v) => {
                  const ativo = form.veiculo === v;
                  return (
                    <Tocavel
                      key={v}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: ativo }}
                      aria-checked={ativo}
                      onPress={() => definir('veiculo', v)}
                      escala={0.96}
                      estilo={[estilos.veiculo, ativo && estilos.ativo]}
                    >
                      <Ionicons name={ICONE[v]} size={28} color={ativo ? cores.branco : cores.textoSuave} />
                      <Text style={[estilos.veiculoTexto, ativo && { color: cores.branco }]}>{ROTULO_VEICULO[v]}</Text>
                    </Tocavel>
                  );
                })}
              </View>
              {!!erroDe('veiculo') && <Text style={estilos.erro}>{erroDe('veiculo')}</Text>}
              {precisaCNH(form) && (
                <Surgir deslocamento={8}>
                  {form.veiculo === 'MOTO' && (
                    <View style={estilos.info}>
                      <Text style={estilos.infoTexto}>
                        Na moto vale a lei do motofrete (Lei 12.009/2009): 21 anos ou mais, 2 anos de habilitação na categoria A e o curso
                        especializado.
                      </Text>
                    </View>
                  )}
                  <Campo rotulo="Placa" valor={form.placa} aoMudar={(v) => definir('placa', mascararPlaca(v))} maiusculas placeholder="ABC1D23" erro={erroDe('placa')} />
                  <Campo rotulo="Número da CNH" valor={form.cnh} aoMudar={(v) => definir('cnh', somenteDigitos(v).slice(0, 11))} teclado="number-pad" erro={erroDe('cnh')} />
                  <Campo rotulo="Categoria da CNH" valor={form.categoriaCnh} aoMudar={(v) => definir('categoriaCnh', v.toUpperCase().replace(/[^A-E]/g, '').slice(0, 2))} maiusculas placeholder="A, B ou AB" erro={erroDe('categoriaCnh')} />
                  <Campo rotulo="Data da 1ª habilitação" valor={form.primeiraHabilitacao} aoMudar={mudar('primeiraHabilitacao')} mascara={mascararData} teclado="number-pad" placeholder="DD/MM/AAAA" erro={erroDe('primeiraHabilitacao')} />
                </Surgir>
              )}
            </>
          )}

          {atual.titulo === 'Onde receber' && (
            <>
              <Text style={estilos.titulo}>Onde receber seus ganhos</Text>
              <View style={estilos.info}>
                <Text style={estilos.infoTexto}>O valor de cada entrega vai para uma chave Pix do seu próprio CPF.</Text>
              </View>
              <Campo rotulo="Chave Pix" valor={form.chavePix} aoMudar={mudar('chavePix')} placeholder="CPF, e-mail, celular +55 ou aleatória" erro={erroDe('chavePix')} />
            </>
          )}

          {naRevisao && (
            <>
              <Text style={estilos.titulo}>Quase lá!</Text>
              <View style={estilos.resumo}>
                <Text style={estilos.resumoLinha}>{logado ? usuario!.nome : form.nome}</Text>
                <Text style={estilos.sub}>
                  {form.veiculo ? ROTULO_VEICULO[form.veiculo] : ''}
                  {precisaCNH(form) ? ` · placa ${form.placa}` : ''} · Pix {form.chavePix}
                </Text>
              </View>
              <CaixaAceite marcado={aceites.termos} aoMudar={(v) => setAceites((a) => ({ ...a, termos: v }))}>
                <Text style={estilos.aceite}>
                  Li e aceito os <LinkDocumento id="TERMOS_USO" aoAbrir={setDocumento} /> e os <LinkDocumento id="TERMOS_ENTREGADOR" aoAbrir={setDocumento} />.
                </Text>
              </CaixaAceite>
              <CaixaAceite marcado={aceites.privacidade} aoMudar={(v) => setAceites((a) => ({ ...a, privacidade: v }))}>
                <Text style={estilos.aceite}>
                  Li e aceito a <LinkDocumento id="PRIVACIDADE" aoAbrir={setDocumento} />, inclusive o uso da minha localização durante as corridas.
                </Text>
              </CaixaAceite>
              <CaixaAceite marcado={form.declaracao} aoMudar={(v) => definir('declaracao', v)} erro={!!erroDe('declaracao')}>
                <Text style={estilos.aceite}>Declaro que as informações são verdadeiras e que cumpro os requisitos para o veículo escolhido.</Text>
              </CaixaAceite>
              {!!erroDe('declaracao') && <Text style={estilos.erro}>{erroDe('declaracao')}</Text>}
              <Text style={estilos.nota}>Depois deste cadastro, você envia fotos dos documentos para revisão manual. Não liberamos corridas até a aprovação da equipe.</Text>
            </>
          )}
        </Surgir>
        {!!erroGeral && <Text style={[estilos.erro, { marginTop: 12 }]}>{erroGeral}</Text>}
      </ScrollView>
      <SafeAreaView edges={['left', 'right', 'bottom']} style={estilos.rodape}>
        {etapa > 0 && <Botao titulo="Voltar" variante="secundario" aoTocar={() => setEtapa(etapa - 1)} estilo={{ flex: 1 }} />}
        <Botao titulo={naRevisao ? 'Enviar cadastro' : 'Continuar'} aoTocar={avancar} carregando={enviando} desativado={naRevisao && !podeEnviar} estilo={{ flex: 2 }} />
      </SafeAreaView>
      <ModalDocumento id={documento} aoFechar={() => setDocumento(null)} />
    </View>
  );
}

const estilos = StyleSheet.create({
  progresso: { ...vidro.topo, padding: 16, paddingBottom: 12, gap: 8 },
  etapaTexto: { fontWeight: '700', color: cores.azulEscuro },
  titulo: { fontSize: fonte.titulo, fontWeight: '800', color: cores.azulEscuro, marginBottom: 6 },
  sub: { color: cores.textoSuave, marginBottom: 14, lineHeight: 20 },
  veiculo: { ...vidro.claro, flex: 1, alignItems: 'center', gap: 6, paddingVertical: 14, borderRadius: raio.md },
  ativo: vidro.escuro,
  veiculoTexto: { fontWeight: '700', color: cores.texto },
  info: { backgroundColor: cores.azulClaro, borderRadius: raio.md, padding: 12, marginBottom: 14 },
  infoTexto: { color: cores.azulEscuro, lineHeight: 20 },
  resumo: { backgroundColor: cores.fundo, borderRadius: raio.md, padding: 14, marginBottom: 12 },
  resumoLinha: { fontSize: fonte.media, fontWeight: '700', color: cores.texto },
  aceite: { color: cores.texto, fontSize: fonte.normal, lineHeight: 21 },
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 10, lineHeight: 18 },
  erro: { color: cores.erro },
  rodape: { ...vidro.rodape, flexDirection: 'row', gap: 10, padding: 16 },
});
