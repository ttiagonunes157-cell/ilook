import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  buscarCEP,
  CATEGORIAS_LOJA,
  errosDoFormulario,
  etapasLoja,
  formatarPercentual,
  formatarReais,
  identificarChavePix,
  LOJA_VAZIA,
  mascararCEP,
  mascararCNPJ,
  mascararCPF,
  mascararData,
  mascararDocumento,
  mascararTelefone,
  PLANOS,
  ROTULO_CHAVE_PIX,
  semErros,
  somenteDigitos,
  type FormLoja,
  type IdDocumento,
} from '@ilook/shared';
import { cores, fonte, marca, raio } from '@ilook/ui';
import { vidro } from '../../src/componentes/Vidro';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErroApi, mensagemDeErro } from '../../src/api';
import { BarraProgresso, Confirmado, Surgir, Tocavel } from '../../src/animacao';
import { lerValor, salvarValor } from '../../src/armazenamento';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { Carregando } from '../../src/componentes/Carregando';
import { CaixaAceite, LinkDocumento, ModalDocumento } from '../../src/componentes/Termos';
import { useSessao } from '../../src/estado/sessao';

/** Rascunho guardado só neste aparelho (sem senha), para continuar o cadastro depois. */
const CHAVE_RASCUNHO = 'ilook.rascunho-loja';
type Rascunho = { form: Partial<FormLoja>; etapa: number; logado: boolean };
const SEM_SEGREDO = (f: FormLoja): Partial<FormLoja> => {
  const { senha: _s, confirmacao: _c, aceite: _a, ...resto } = f;
  return resto;
};

/** "Quero ser lojista": cadastro da loja em etapas, na ordem do cadastro de parceiros do iFood. */
export default function CadastroLojista() {
  const { carregando } = useSessao();
  const [rascunho, setRascunho] = useState<Rascunho | null | undefined>(undefined);
  useEffect(() => {
    lerValor(CHAVE_RASCUNHO)
      .then((v) => setRascunho(v ? (JSON.parse(v) as Rascunho) : null))
      .catch(() => setRascunho(null));
  }, []);
  if (carregando || rascunho === undefined) return <Carregando />;
  return <Formulario rascunho={rascunho} />;
}

function Formulario({ rascunho }: { rascunho: Rascunho | null }) {
  const { usuario, cadastrarLojista } = useSessao();
  // Quem já tem conta não preenche de novo os dados pessoais. Fixado ao abrir a tela.
  const [logado] = useState(!!usuario);
  const etapas = etapasLoja(logado);
  const [oferecerRascunho, setOferecerRascunho] = useState(!!rascunho && rascunho.logado === logado);
  const [etapa, setEtapa] = useState(0);
  const [form, setForm] = useState<FormLoja>(LOJA_VAZIA);
  const [mostrarErros, setMostrarErros] = useState(false);
  const [errosServidor, setErrosServidor] = useState<Partial<Record<keyof FormLoja, string>>>({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [cepStatus, setCepStatus] = useState('');
  const [aceites, setAceites] = useState({ termos: false, privacidade: false, declaracao: false });
  const [documento, setDocumento] = useState<IdDocumento | null>(null);
  const rolagem = useRef<{ scrollTo: (o: { y: number; animated: boolean }) => void } | null>(null);

  const atual = etapas[Math.min(etapa, etapas.length - 1)];
  const erros = errosDoFormulario(form, atual.regras);
  const erroDe = (c: keyof FormLoja) => (mostrarErros ? erros[c] : undefined) ?? errosServidor[c];
  const definir = <K extends keyof FormLoja>(c: K, v: FormLoja[K]) => {
    setForm((f) => ({ ...f, [c]: v }));
    setErrosServidor((e) => ({ ...e, [c]: undefined }));
  };
  const mudar = (c: keyof FormLoja) => (v: string) => definir(c, v as never);

  // As três caixas da revisão viram o "aceite" do formulário (o servidor confere de novo).
  useEffect(() => {
    definir('aceite', aceites.termos && aceites.privacidade && aceites.declaracao);
  }, [aceites]);

  const cep = somenteDigitos(form.cep);
  useEffect(() => {
    if (cep.length !== 8) return;
    let ativo = true;
    setCepStatus('Buscando endereço...');
    buscarCEP(cep)
      .then((r) => {
        if (!ativo) return;
        if (!r) return setCepStatus('CEP não encontrado. Preencha o endereço.');
        setCepStatus('');
        setForm((f) => ({ ...f, logradouro: r.logradouro || f.logradouro, bairro: r.bairro || f.bairro, cidade: r.cidade, uf: r.uf }));
      })
      .catch(() => ativo && setCepStatus('Não consegui consultar o CEP. Preencha o endereço.'));
    return () => {
      ativo = false;
    };
  }, [cep]);

  // Loja no CPF: o CPF do responsável é o mesmo; já preenche.
  useEffect(() => {
    if (form.tipoDocumento === 'CPF' && !logado && somenteDigitos(form.documento).length === 11 && !form.respCpf) {
      setForm((f) => ({ ...f, respCpf: f.documento }));
    }
  }, [form.tipoDocumento, form.documento]);

  if (enviado) return <Enviado />;
  // Durante o envio a conta já ganha a loja; espera a tela de "Cadastro enviado!" em vez de sair direto.
  if (usuario?.loja && !enviando) return <Redirect href="/lojista" />;

  const irPara = (i: number) => {
    setMostrarErros(false);
    setErroGeral('');
    setEtapa(i);
    rolagem.current?.scrollTo({ y: 0, animated: false });
  };

  async function avancar() {
    setMostrarErros(true);
    setErroGeral('');
    if (!semErros(erros)) return;
    if (etapa < etapas.length - 1) {
      // Guarda o progresso (sem senha) para continuar depois, como o "Finalize seu cadastro" do iFood.
      salvarValor(CHAVE_RASCUNHO, JSON.stringify({ form: SEM_SEGREDO(form), etapa: etapa + 1, logado } satisfies Rascunho)).catch(() => {});
      return irPara(etapa + 1);
    }
    setEnviando(true);
    try {
      const espera = new Promise((r) => setTimeout(r, 1200)); // deixa ver o "aguarde" por um instante
      await cadastrarLojista(form);
      await espera;
      await salvarValor(CHAVE_RASCUNHO, null).catch(() => {});
      setEnviado(true);
    } catch (e) {
      if (e instanceof ErroApi && e.campos) {
        setErrosServidor(e.campos as never);
        const i = etapas.findIndex((et) => Object.keys(et.regras).some((c) => (e.campos as Record<string, string>)[c]));
        if (i >= 0 && i !== etapa) irPara(i);
      }
      setErroGeral(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  if (oferecerRascunho && rascunho) {
    return (
      <View style={[estilos.centro, { backgroundColor: cores.branco }]}>
        <Ionicons name="document-text-outline" size={44} color={cores.azul} />
        <Text style={[estilos.titulo, { textAlign: 'center' }]}>Continuar o cadastro?</Text>
        <Text style={[estilos.sub, { textAlign: 'center' }]}>
          Você começou a cadastrar {rascunho.form.nomeFantasia ? `a loja “${rascunho.form.nomeFantasia}”` : 'uma loja'} neste aparelho. A senha não fica
          guardada, então você vai digitar de novo.
        </Text>
        <Botao
          titulo="Continuar de onde parei"
          aoTocar={() => {
            setForm({ ...LOJA_VAZIA, ...rascunho.form });
            setEtapa(Math.min(rascunho.etapa, etapas.length - 1));
            // A senha não foi guardada: começa pela etapa dela, se for o caso.
            if (!logado) setEtapa(0);
            setOferecerRascunho(false);
          }}
          estilo={{ alignSelf: 'stretch' }}
        />
        <Botao
          titulo="Começar de novo"
          variante="texto"
          aoTocar={() => {
            salvarValor(CHAVE_RASCUNHO, null).catch(() => {});
            setOferecerRascunho(false);
          }}
        />
      </View>
    );
  }

  const tipoPix = identificarChavePix(form.chavePix);
  const plano = PLANOS.find((p) => p.id === form.plano);

  return (
    <View style={{ flex: 1, backgroundColor: cores.branco }}>
      <View style={estilos.progresso}>
        <Text style={estilos.etapaTexto}>
          Etapa {etapa + 1} de {etapas.length} · {atual.titulo}
        </Text>
        <BarraProgresso valor={(etapa + 1) / etapas.length} />
      </View>

      <ScrollView ref={rolagem as never} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
        <Surgir key={atual.titulo} deslocamento={12}>
          {atual.titulo === 'Sua conta' && (
            <>
              <Text style={estilos.titulo}>Cadastre sua loja</Text>
              <Text style={estilos.sub}>Comece pelos seus dados. Leva uns 5 minutos e dá para continuar depois.</Text>
              <Campo rotulo="Nome completo" valor={form.respNome} aoMudar={mudar('respNome')} palavras placeholder="Ex.: João da Silva" erro={erroDe('respNome')} />
              <Campo rotulo="E-mail (para entrar no app)" valor={form.respEmail} aoMudar={mudar('respEmail')} teclado="email-address" placeholder="email@email.com.br" erro={erroDe('respEmail')} />
              <Campo rotulo="Celular com DDD" valor={form.respCelular} aoMudar={mudar('respCelular')} mascara={mascararTelefone} teclado="phone-pad" placeholder="(00) 00000-0000" erro={erroDe('respCelular')} />
              <Campo rotulo="Senha" valor={form.senha} aoMudar={mudar('senha')} senha dica="Mínimo de 8 caracteres, com letras e números." erro={erroDe('senha')} />
              <Campo rotulo="Confirme a senha" valor={form.confirmacao} aoMudar={mudar('confirmacao')} senha erro={erroDe('confirmacao')} />
            </>
          )}

          {atual.titulo === 'Endereço da loja' && (
            <>
              <Text style={estilos.titulo}>Endereço da loja</Text>
              <View style={estilos.info}>
                <Text style={estilos.infoTexto}>Confira com cuidado: é aqui que o entregador vai buscar os pedidos.</Text>
              </View>
              <Campo rotulo="CEP" valor={form.cep} aoMudar={mudar('cep')} mascara={mascararCEP} teclado="number-pad" placeholder="00000-000" erro={erroDe('cep')} dica={cepStatus || 'Rua, bairro e cidade são preenchidos pelo CEP.'} />
              <Campo rotulo="Rua" valor={form.logradouro} aoMudar={mudar('logradouro')} palavras erro={erroDe('logradouro')} />
              <View style={estilos.duas}>
                <View style={{ flex: 1 }}>
                  <Campo rotulo="Número" valor={form.numero} aoMudar={mudar('numero')} maiusculas erro={erroDe('numero')} />
                </View>
                <View style={{ flex: 2 }}>
                  <Campo rotulo="Complemento (opcional)" valor={form.complemento} aoMudar={mudar('complemento')} placeholder="Sala, loja, bloco" erro={erroDe('complemento')} />
                </View>
              </View>
              <Campo rotulo="Bairro" valor={form.bairro} aoMudar={mudar('bairro')} palavras placeholder="Exemplo: Centro" erro={erroDe('bairro')} />
              <View style={estilos.duas}>
                <View style={{ flex: 3 }}>
                  <Campo rotulo="Cidade" valor={form.cidade} aoMudar={mudar('cidade')} palavras erro={erroDe('cidade')} />
                </View>
                <View style={{ flex: 1 }}>
                  <Campo rotulo="UF" valor={form.uf} aoMudar={(v) => definir('uf', v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2))} maiusculas erro={erroDe('uf')} />
                </View>
              </View>
              <Text style={estilos.nota}>Depois de aprovada, a loja pode marcar a localização exata em “Fotos e entrega”.</Text>
            </>
          )}

          {atual.titulo === 'CPF ou CNPJ' && (
            <>
              <Text style={estilos.titulo}>A loja tem CNPJ?</Text>
              <Text style={estilos.sub}>Escolha uma das opções para continuar.</Text>
              <Opcoes
                valor={form.tipoDocumento}
                opcoes={[
                  { valor: 'CNPJ', titulo: 'CNPJ · Pessoa Jurídica', texto: 'Use o CNPJ da empresa ou do MEI. Aceita o CNPJ novo, com letras.' },
                  { valor: 'CPF', titulo: 'CPF · Pessoa Física', texto: 'Para quem vende sem empresa aberta. O repasse vai para uma conta no seu CPF.' },
                ]}
                aoEscolher={(v) => setForm((f) => ({ ...f, tipoDocumento: v as FormLoja['tipoDocumento'], documento: '', respCpf: logado ? f.respCpf : '' }))}
                erro={erroDe('tipoDocumento')}
              />
              {!!form.tipoDocumento && (
                <Surgir deslocamento={8}>
                  <Campo
                    rotulo={form.tipoDocumento === 'CPF' ? 'Seu CPF' : 'CNPJ'}
                    valor={form.documento}
                    aoMudar={mudar('documento')}
                    mascara={form.tipoDocumento === 'CPF' ? mascararCPF : mascararCNPJ}
                    maiusculas={form.tipoDocumento === 'CNPJ'}
                    placeholder={form.tipoDocumento === 'CPF' ? '000.000.000-00' : '00.000.000/0000-00'}
                    erro={erroDe('documento')}
                  />
                  <Campo
                    rotulo={form.tipoDocumento === 'CPF' ? 'Seu nome completo' : 'Razão social'}
                    valor={form.razaoSocial}
                    aoMudar={mudar('razaoSocial')}
                    palavras
                    erro={erroDe('razaoSocial')}
                  />
                </Surgir>
              )}
            </>
          )}

          {atual.titulo === 'Responsável e loja' && (
            <>
              <Text style={estilos.titulo}>Informações da loja</Text>
              {!logado && (
                <>
                  <Text style={estilos.secao}>Responsável pela loja</Text>
                  <Campo rotulo="CPF do responsável" valor={form.respCpf} aoMudar={mudar('respCpf')} mascara={mascararCPF} teclado="number-pad" erro={erroDe('respCpf')} />
                  <Campo rotulo="Data de nascimento" valor={form.respNascimento} aoMudar={mudar('respNascimento')} mascara={mascararData} teclado="number-pad" placeholder="DD/MM/AAAA" erro={erroDe('respNascimento')} />
                </>
              )}
              <Text style={estilos.secao}>A loja no app</Text>
              <Campo
                rotulo="Nome da loja (como aparece no app)"
                valor={form.nomeFantasia}
                aoMudar={mudar('nomeFantasia')}
                palavras
                placeholder="Exemplo: Moda da Ana"
                dica="Dica: use o nome que os clientes já conhecem; se ajudar, inclua o que vende (ex.: “Silva Calçados”)."
                erro={erroDe('nomeFantasia')}
              />
              <Text style={estilos.rotulo}>Categoria</Text>
              <View style={estilos.chips}>
                {CATEGORIAS_LOJA.map((c) => (
                  <Tocavel
                    key={c}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: form.categoria === c }}
                    onPress={() => definir('categoria', c)}
                    escala={0.94}
                    estilo={[estilos.chip, form.categoria === c && estilos.chipAtivo]}
                  >
                    <Text style={[estilos.chipTexto, form.categoria === c && { color: cores.branco }]}>{c}</Text>
                  </Tocavel>
                ))}
              </View>
              {!!erroDe('categoria') && <Text style={estilos.erro}>{erroDe('categoria')}</Text>}
              <Campo rotulo="Telefone da loja" valor={form.telefone} aoMudar={mudar('telefone')} mascara={mascararTelefone} teclado="phone-pad" erro={erroDe('telefone')} />
              <Campo rotulo="Descrição curta (opcional)" valor={form.descricao} aoMudar={mudar('descricao')} dica={`${form.descricao.length}/160`} erro={erroDe('descricao')} />
            </>
          )}

          {atual.titulo === 'Plano' && (
            <>
              <Text style={estilos.titulo}>Planos {marca.nome}</Text>
              <Text style={estilos.sub}>Escolha o plano ideal para a sua loja. Dá para trocar depois.</Text>
              <View style={estilos.duas}>
                {PLANOS.map((p) => {
                  const ativo = form.plano === p.id;
                  return (
                    <Tocavel
                      key={p.id}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: ativo }}
                      onPress={() => definir('plano', p.id)}
                      escala={0.97}
                      estilo={[estilos.plano, ativo && estilos.opcaoAtiva]}
                    >
                      <View style={estilos.planoTopo}>
                        <Text style={estilos.planoNome}>{p.nome}</Text>
                        <View style={[estilos.radio, ativo && estilos.radioAtivo]} />
                      </View>
                      <Text style={estilos.planoTexto}>{p.resumo}</Text>
                      <Text style={estilos.planoNumero}>{formatarPercentual(p.comissaoBps)}</Text>
                      <Text style={estilos.planoTexto}>comissão por pedido</Text>
                      <Text style={estilos.planoNumero}>{formatarReais(p.mensalidadeCentavos)}</Text>
                      <Text style={estilos.planoTexto}>por mês</Text>
                    </Tocavel>
                  );
                })}
              </View>
              {!!erroDe('plano') && <Text style={estilos.erro}>{erroDe('plano')}</Text>}
              <Text style={[estilos.secao, { marginTop: 18 }]}>Compare os benefícios</Text>
              <View style={estilos.tabela}>
                <View style={estilos.tabelaLinha}>
                  <Text style={[estilos.tabelaItem, { flex: 2 }]} />
                  {PLANOS.map((p) => (
                    <Text key={p.id} style={[estilos.tabelaCabeca, form.plano === p.id && { color: cores.azul }]}>
                      {p.nome}
                    </Text>
                  ))}
                </View>
                {[
                  ['Vitrine no app com fotos', true, true],
                  ['Pedidos e pagamento online', true, true],
                  ['Entregadores do Ilook', true, true],
                  ['Repasse depois da entrega', true, true],
                  ['Destaque na lista e na busca', false, true],
                ].map(([texto, a, b]) => (
                  <View key={String(texto)} style={estilos.tabelaLinha}>
                    <Text style={[estilos.tabelaItem, { flex: 2 }]}>{texto}</Text>
                    {[a, b].map((tem, i) => (
                      <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                        <Ionicons name={tem ? 'checkmark-circle' : 'remove'} size={20} color={tem ? cores.sucesso : cores.textoSuave} />
                      </View>
                    ))}
                  </View>
                ))}
              </View>
              <Text style={estilos.nota}>A mensalidade é cobrada no cartão pelo Mercado Pago depois que a loja for aprovada. Sem fidelidade: dá para cancelar quando quiser.</Text>
            </>
          )}

          {atual.titulo === 'Recebimento' && (
            <>
              <Text style={estilos.titulo}>Onde você recebe</Text>
              <View style={estilos.info}>
                <Text style={estilos.infoTexto}>
                  O cliente paga ao {marca.nome}. Depois da entrega, a sua parte vai para uma conta do mesmo titular da loja ({form.tipoDocumento}{' '}
                  {mascararDocumento(form.documento)}). Pode ser corrente ou poupança.
                </Text>
              </View>
              <Opcoes
                valor={form.recebimento}
                opcoes={[
                  { valor: 'PIX', titulo: 'Chave Pix', texto: 'O jeito mais rápido de receber.' },
                  { valor: 'CONTA', titulo: 'Conta bancária', texto: 'Banco, agência e conta.' },
                ]}
                aoEscolher={(v) => definir('recebimento', v as FormLoja['recebimento'])}
                erro={erroDe('recebimento')}
              />
              {form.recebimento === 'PIX' && (
                <Campo
                  rotulo="Chave Pix"
                  valor={form.chavePix}
                  aoMudar={mudar('chavePix')}
                  placeholder="CNPJ/CPF, e-mail, celular +55 ou aleatória"
                  dica={tipoPix ? `Tipo de chave: ${ROTULO_CHAVE_PIX[tipoPix]}` : undefined}
                  erro={erroDe('chavePix')}
                />
              )}
              {form.recebimento === 'CONTA' && (
                <>
                  <Campo rotulo="Banco (código)" valor={form.banco} aoMudar={(v) => definir('banco', somenteDigitos(v).slice(0, 3))} teclado="number-pad" placeholder="Ex.: 001" erro={erroDe('banco')} />
                  <Campo rotulo="Agência (sem dígito)" valor={form.agencia} aoMudar={(v) => definir('agencia', somenteDigitos(v).slice(0, 4))} teclado="number-pad" erro={erroDe('agencia')} />
                  <Campo rotulo="Conta com dígito" valor={form.conta} aoMudar={mudar('conta')} placeholder="12345-6" erro={erroDe('conta')} />
                  <Opcoes
                    valor={form.tipoConta}
                    opcoes={[
                      { valor: 'CORRENTE', titulo: 'Conta corrente', texto: '' },
                      { valor: 'POUPANCA', titulo: 'Poupança', texto: '' },
                    ]}
                    aoEscolher={(v) => definir('tipoConta', v as FormLoja['tipoConta'])}
                    erro={erroDe('tipoConta')}
                  />
                </>
              )}
            </>
          )}

          {atual.titulo === 'Revisão' && (
            <>
              <Text style={estilos.titulo}>Confira e envie</Text>
              <View style={estilos.resumo}>
                <Item rotulo="Loja" valor={`${form.nomeFantasia} · ${form.categoria}`} aoEditar={() => irPara(etapas.findIndex((e) => e.titulo === 'Responsável e loja'))} />
                <Item rotulo={form.tipoDocumento} valor={mascararDocumento(form.documento)} aoEditar={() => irPara(etapas.findIndex((e) => e.titulo === 'CPF ou CNPJ'))} />
                <Item rotulo="Endereço" valor={`${form.logradouro}, ${form.numero} · ${form.bairro}, ${form.cidade}/${form.uf}`} aoEditar={() => irPara(etapas.findIndex((e) => e.titulo === 'Endereço da loja'))} />
                <Item rotulo="Responsável" valor={logado ? `${usuario!.nome} (sua conta)` : `${form.respNome} · ${form.respEmail}`} aoEditar={logado ? undefined : () => irPara(0)} />
                <Item
                  rotulo="Plano"
                  valor={plano ? `${plano.nome} · ${formatarReais(plano.mensalidadeCentavos)}/mês + ${formatarPercentual(plano.comissaoBps)}` : ''}
                  aoEditar={() => irPara(etapas.findIndex((e) => e.titulo === 'Plano'))}
                />
                <Item
                  rotulo="Recebimento"
                  valor={form.recebimento === 'PIX' ? `Pix ${form.chavePix}` : `Banco ${form.banco} · ag. ${form.agencia} · ${form.conta}`}
                  aoEditar={() => irPara(etapas.findIndex((e) => e.titulo === 'Recebimento'))}
                />
              </View>

              <View style={{ marginTop: 16, gap: 4 }}>
                <CaixaAceite marcado={aceites.termos} aoMudar={(v) => setAceites((a) => ({ ...a, termos: v }))} erro={!!erroDe('aceite')}>
                  <Text style={estilos.aceite}>
                    Li e aceito os <LinkDocumento id="TERMOS_USO" aoAbrir={setDocumento} /> e os <LinkDocumento id="TERMOS_LOJA" aoAbrir={setDocumento} />.
                  </Text>
                </CaixaAceite>
                <CaixaAceite marcado={aceites.privacidade} aoMudar={(v) => setAceites((a) => ({ ...a, privacidade: v }))} erro={!!erroDe('aceite')}>
                  <Text style={estilos.aceite}>
                    Li e aceito a <LinkDocumento id="PRIVACIDADE" aoAbrir={setDocumento} />.
                  </Text>
                </CaixaAceite>
                <CaixaAceite marcado={aceites.declaracao} aoMudar={(v) => setAceites((a) => ({ ...a, declaracao: v }))} erro={!!erroDe('aceite')}>
                  <Text style={estilos.aceite}>
                    Declaro que as informações são verdadeiras e que a conta de recebimento é do mesmo titular do {form.tipoDocumento || 'documento'} da loja.
                  </Text>
                </CaixaAceite>
              </View>
              {!!erroDe('aceite') && <Text style={estilos.erro}>{erroDe('aceite')}</Text>}
              <Text style={estilos.nota}>Depois de enviar, a equipe do {marca.nome} confere os dados. Com a loja aprovada, você faz o pedido teste, ativa a mensalidade e abre a loja.</Text>
            </>
          )}
        </Surgir>

        {!!erroGeral && <Text style={[estilos.erro, { marginTop: 12 }]}>{erroGeral}</Text>}
      </ScrollView>

      <SafeAreaView edges={['left', 'right', 'bottom']} style={estilos.rodape}>
        {etapa > 0 && <Botao titulo="Voltar" variante="secundario" aoTocar={() => irPara(etapa - 1)} estilo={{ flex: 1 }} />}
        <Botao
          titulo={etapa === etapas.length - 1 ? 'Enviar cadastro' : 'Continuar'}
          aoTocar={avancar}
          carregando={enviando}
          desativado={atual.titulo === 'Revisão' && !form.aceite}
          estilo={{ flex: 2 }}
        />
      </SafeAreaView>

      {enviando && (
        <View style={estilos.aguarde} accessibilityLiveRegion="polite">
          <Text style={estilos.titulo}>Enviando seu cadastro</Text>
          <View style={{ alignSelf: 'stretch' }}>
            <BarraProgresso valor={0.85} />
          </View>
          <Text style={estilos.sub}>Por favor, aguarde.</Text>
        </View>
      )}
      <ModalDocumento id={documento} aoFechar={() => setDocumento(null)} />
    </View>
  );
}

/** Depois de enviar: o que acontece agora, passo a passo. */
function Enviado() {
  const passos = ['A equipe confere os seus dados', 'Você faz o pedido teste guiado', 'Ativa a mensalidade no Mercado Pago', 'Abre a loja e recebe pedidos'];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.branco }} contentContainerStyle={[estilos.centro, { paddingTop: 48 }]}>
      <Confirmado tamanho={76}>
        <Ionicons name="checkmark" size={44} color={cores.branco} />
      </Confirmado>
      <Text style={[estilos.titulo, { textAlign: 'center' }]}>Cadastro enviado!</Text>
      <Text style={[estilos.sub, { textAlign: 'center' }]}>Sua loja está em análise. Enquanto isso, você já pode cadastrar os produtos.</Text>
      <View style={{ alignSelf: 'stretch', gap: 10, marginVertical: 8 }}>
        {passos.map((p, i) => (
          <Surgir key={p} ordem={i + 2} estilo={estilos.passoLinha}>
            <View style={[estilos.passoNumero, i === 0 && { backgroundColor: cores.azul }]}>
              <Text style={{ color: i === 0 ? cores.branco : cores.azulEscuro, fontWeight: '800' }}>{i + 1}</Text>
            </View>
            <Text style={[estilos.aceite, { flex: 1 }]}>{p}</Text>
          </Surgir>
        ))}
      </View>
      <Botao titulo="Ir para minha loja" aoTocar={() => router.replace('/lojista')} estilo={{ alignSelf: 'stretch' }} />
    </ScrollView>
  );
}

function Opcoes(p: { valor: string; opcoes: { valor: string; titulo: string; texto: string }[]; aoEscolher: (v: string) => void; erro?: string }) {
  return (
    <View style={{ gap: 10, marginBottom: 14 }}>
      {p.opcoes.map((o) => {
        const ativo = p.valor === o.valor;
        return (
          <Tocavel key={o.valor} accessibilityRole="radio" accessibilityState={{ checked: ativo }} aria-checked={ativo} onPress={() => p.aoEscolher(o.valor)} escala={0.98} estilo={[estilos.opcao, ativo && estilos.opcaoAtiva]}>
            <View style={[estilos.radio, ativo && estilos.radioAtivo]} />
            <View style={{ flex: 1 }}>
              <Text style={estilos.opcaoTitulo}>{o.titulo}</Text>
              {!!o.texto && <Text style={estilos.opcaoTexto}>{o.texto}</Text>}
            </View>
          </Tocavel>
        );
      })}
      {!!p.erro && <Text style={estilos.erro}>{p.erro}</Text>}
    </View>
  );
}

function Item({ rotulo, valor, aoEditar }: { rotulo: string; valor: string; aoEditar?: () => void }) {
  return (
    <View style={estilos.item}>
      <View style={{ flex: 1 }}>
        <Text style={estilos.itemRotulo}>{rotulo}</Text>
        <Text style={estilos.itemValor}>{valor}</Text>
      </View>
      {aoEditar && (
        <Text accessibilityRole="button" accessibilityLabel={`Editar ${rotulo}`} onPress={aoEditar} style={estilos.editar}>
          Editar
        </Text>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  centro: { flexGrow: 1, flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', gap: 12 },
  progresso: { ...vidro.topo, padding: 16, paddingBottom: 12, gap: 8 },
  etapaTexto: { fontWeight: '700', color: cores.azulEscuro },
  titulo: { fontSize: fonte.titulo, fontWeight: '800', color: cores.azulEscuro, marginBottom: 6 },
  sub: { color: cores.textoSuave, marginBottom: 14, lineHeight: 20 },
  secao: { fontSize: fonte.media, fontWeight: '700', color: cores.texto, marginTop: 4, marginBottom: 8 },
  rotulo: { fontSize: fonte.pequena + 1, fontWeight: '600', color: cores.texto, marginBottom: 8 },
  duas: { flexDirection: 'row', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { ...vidro.claro, paddingHorizontal: 14, paddingVertical: 9, borderRadius: raio.pilula },
  chipAtivo: vidro.escuro,
  chipTexto: { fontWeight: '600', color: cores.texto },
  opcao: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: raio.md, borderWidth: 1.5, borderColor: cores.borda },
  opcaoAtiva: { borderColor: cores.azul, backgroundColor: cores.azulClaro },
  opcaoTitulo: { fontWeight: '800', color: cores.texto, fontSize: fonte.normal + 1 },
  opcaoTexto: { color: cores.textoSuave, marginTop: 2, lineHeight: 19 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: cores.borda, marginTop: 2 },
  radioAtivo: { borderColor: cores.azul, borderWidth: 6 },
  plano: { flex: 1, padding: 12, borderRadius: raio.md, borderWidth: 1.5, borderColor: cores.borda, gap: 2 },
  planoTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  planoNome: { fontWeight: '800', color: cores.texto, fontSize: fonte.media },
  planoTexto: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  planoNumero: { color: cores.azulEscuro, fontWeight: '800', fontSize: fonte.media, marginTop: 8 },
  tabela: { borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, overflow: 'hidden' },
  tabelaLinha: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: cores.borda },
  tabelaCabeca: { flex: 1, textAlign: 'center', fontWeight: '800', color: cores.texto },
  tabelaItem: { color: cores.texto },
  info: { backgroundColor: cores.azulClaro, borderRadius: raio.md, padding: 12, marginBottom: 14 },
  infoTexto: { color: cores.azulEscuro, lineHeight: 20 },
  nota: { color: cores.textoSuave, fontSize: fonte.pequena + 1, marginTop: 10, lineHeight: 18 },
  erro: { color: cores.erro },
  resumo: { borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: 12 },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12, borderBottomWidth: 1, borderBottomColor: cores.borda },
  itemRotulo: { color: cores.textoSuave, fontSize: fonte.pequena + 1 },
  itemValor: { color: cores.texto, fontWeight: '600' },
  editar: { color: cores.azul, fontWeight: '700' },
  aceite: { color: cores.texto, fontSize: fonte.normal, lineHeight: 21 },
  rodape: { ...vidro.rodape, flexDirection: 'row', gap: 10, padding: 16 },
  aguarde: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.97)', alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 },
  passoLinha: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  passoNumero: { width: 32, height: 32, borderRadius: 16, backgroundColor: cores.azulClaro, alignItems: 'center', justifyContent: 'center' },
});
