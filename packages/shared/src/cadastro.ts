/**
 * Regras dos formulários de cadastro, usadas igual no app, no painel e na API.
 * Assim, o que o app aceita é exatamente o que o servidor aceita.
 */
import type { IdPlano } from './pedido/financeiro';
import { mesmoTitular, validarCPF, validarDocumento, type TipoDocumento } from './validacao/documentos';
import { validarEmail, validarTelefone } from './validacao/contato';
import { validarCEP, validarObrigatorio, validarUF } from './validacao/endereco';
import { validarAgencia, validarCodigoBanco, validarConta } from './validacao/bancario';
import { validarChavePix, validarTitularidadeChavePix } from './validacao/pix';
import { validarConfirmacao, validarNascimento, validarNomeCompleto, validarSenha } from './validacao/pessoa';
import { errosDoFormulario, falha, ok, type Erros, type Regras } from './validacao/resultado';

export const CATEGORIAS_LOJA = ['Moda', 'Calçados', 'Pet', 'Ótica', 'Presentes', 'Eletrônicos', 'Casa', 'Beleza'] as const;
export type CategoriaLoja = (typeof CATEGORIAS_LOJA)[number];

// ---------------------------------------------------------------- Endereço

export type FormEndereco = {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
};

export const ENDERECO_VAZIO: FormEndereco = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' };

export const REGRAS_ENDERECO: Regras<FormEndereco> = {
  cep: validarCEP,
  logradouro: (v) => validarObrigatorio(v, 'a rua'),
  numero: (v) => validarObrigatorio(v, 'o número (ou S/N)'),
  complemento: (v) => ((v ?? '').length <= 60 ? ok() : falha('Use até 60 caracteres.')),
  bairro: (v) => validarObrigatorio(v, 'o bairro'),
  cidade: (v) => validarObrigatorio(v, 'a cidade'),
  uf: validarUF,
};

// ---------------------------------------------------------------- Cliente

export type FormCliente = {
  nome: string;
  cpf: string;
  nascimento: string;
  celular: string;
  email: string;
  senha: string;
  confirmacao: string;
};

export const CLIENTE_VAZIO: FormCliente = { nome: '', cpf: '', nascimento: '', celular: '', email: '', senha: '', confirmacao: '' };

export const REGRAS_CLIENTE: Regras<FormCliente> = {
  nome: validarNomeCompleto,
  cpf: validarCPF,
  nascimento: (v) => validarNascimento(v, 18),
  celular: (v) => validarTelefone(v),
  email: validarEmail,
  senha: validarSenha,
  confirmacao: (v, f) => validarConfirmacao(f.senha, v),
};

// ---------------------------------------------------------------- Loja (lojista)

export type FormLoja = FormEndereco & {
  tipoDocumento: TipoDocumento | '';
  documento: string;
  razaoSocial: string;
  respNome: string;
  respCpf: string;
  respNascimento: string;
  respCelular: string;
  respEmail: string;
  senha: string;
  confirmacao: string;
  nomeFantasia: string;
  categoria: CategoriaLoja | '';
  telefone: string;
  descricao: string;
  plano: IdPlano | '';
  recebimento: 'PIX' | 'CONTA' | '';
  chavePix: string;
  banco: string;
  agencia: string;
  conta: string;
  tipoConta: 'CORRENTE' | 'POUPANCA' | '';
  aceite: boolean;
};

export const LOJA_VAZIA: FormLoja = {
  ...ENDERECO_VAZIO,
  tipoDocumento: '',
  documento: '',
  razaoSocial: '',
  respNome: '',
  respCpf: '',
  respNascimento: '',
  respCelular: '',
  respEmail: '',
  senha: '',
  confirmacao: '',
  nomeFantasia: '',
  categoria: '',
  telefone: '',
  descricao: '',
  plano: '',
  recebimento: '',
  chavePix: '',
  banco: '',
  agencia: '',
  conta: '',
  tipoConta: '',
  aceite: false,
};

/**
 * Etapas do cadastro da loja, na ordem do cadastro de parceiros do iFood: primeiro a conta (nome, e-mail,
 * celular, senha), depois o endereço da loja, se é CPF ou CNPJ, o responsável e o nome da loja, o plano,
 * o recebimento e a revisão com os aceites. Quem já tem conta pula a primeira etapa e os dados pessoais.
 */
export const ETAPAS_LOJA: { titulo: string; regras: Regras<FormLoja> }[] = [
  {
    titulo: 'Sua conta',
    regras: {
      respNome: validarNomeCompleto,
      respEmail: validarEmail,
      respCelular: (v) => validarTelefone(v),
      senha: validarSenha,
      confirmacao: (v, f) => validarConfirmacao(f.senha, v),
    },
  },
  { titulo: 'Endereço da loja', regras: REGRAS_ENDERECO as Regras<FormLoja> },
  {
    titulo: 'CPF ou CNPJ',
    regras: {
      tipoDocumento: (v) => (v === 'CPF' || v === 'CNPJ' ? ok() : falha('Escolha CNPJ ou CPF.')),
      documento: (v, f) => (f.tipoDocumento ? validarDocumento(v, f.tipoDocumento) : ok()),
      razaoSocial: (v, f) => (f.tipoDocumento === 'CPF' ? validarNomeCompleto(v) : validarObrigatorio(v, 'a razão social')),
    },
  },
  {
    titulo: 'Responsável e loja',
    regras: {
      respCpf: (v, f) => {
        const r = validarCPF(v);
        if (!r.ok) return r;
        if (f.tipoDocumento === 'CPF' && !mesmoTitular(v, f.documento)) {
          return falha('Loja no CPF: o responsável precisa ser o dono do CPF informado antes.');
        }
        return ok();
      },
      respNascimento: (v) => validarNascimento(v, 18),
      nomeFantasia: (v) => ((v ?? '').trim().length >= 2 ? ok() : falha('Informe o nome da loja como os clientes conhecem.')),
      categoria: (v) => ((CATEGORIAS_LOJA as readonly string[]).includes(v) ? ok() : falha('Escolha a categoria.')),
      telefone: (v) => validarTelefone(v, { exigirCelular: false }),
      descricao: (v) => ((v ?? '').length <= 160 ? ok() : falha('Use até 160 caracteres.')),
    },
  },
  {
    titulo: 'Plano',
    regras: { plano: (v) => (v === 'ESSENCIAL' || v === 'PROFISSIONAL' ? ok() : falha('Escolha um plano.')) },
  },
  {
    titulo: 'Recebimento',
    regras: {
      recebimento: (v) => (v === 'PIX' || v === 'CONTA' ? ok() : falha('Escolha Pix ou conta bancária.')),
      chavePix: (v, f) => {
        if (f.recebimento !== 'PIX') return ok();
        const r = validarChavePix(v);
        return r.ok ? validarTitularidadeChavePix(v, f.documento) : r;
      },
      banco: (v, f) => (f.recebimento === 'CONTA' ? validarCodigoBanco(v) : ok()),
      agencia: (v, f) => (f.recebimento === 'CONTA' ? validarAgencia(v) : ok()),
      conta: (v, f) => (f.recebimento === 'CONTA' ? validarConta(v) : ok()),
      tipoConta: (v, f) => (f.recebimento === 'CONTA' && v !== 'CORRENTE' && v !== 'POUPANCA' ? falha('Escolha o tipo de conta.') : ok()),
    },
  },
  {
    titulo: 'Revisão',
    regras: { aceite: (v) => (v === true ? ok() : falha('Marque as caixas para enviar: termos, privacidade e a declaração.')) },
  },
];

/** Campos que quem já tem conta não preenche de novo (vêm da conta). */
const CAMPOS_DA_CONTA: (keyof FormLoja)[] = ['respNome', 'respEmail', 'respCelular', 'senha', 'confirmacao', 'respCpf', 'respNascimento'];

/** Etapas para quem já tem conta (`logado`) ou para quem está criando a conta junto com a loja. */
export function etapasLoja(logado: boolean): { titulo: string; regras: Regras<FormLoja> }[] {
  if (!logado) return ETAPAS_LOJA;
  return ETAPAS_LOJA.filter((e) => e.titulo !== 'Sua conta').map((e) => ({
    titulo: e.titulo,
    regras: Object.fromEntries(Object.entries(e.regras).filter(([campo]) => !CAMPOS_DA_CONTA.includes(campo as keyof FormLoja))) as Regras<FormLoja>,
  }));
}

/** Cadastro do cliente em passos curtos, um assunto por tela (como no iFood). */
export const ETAPAS_CLIENTE: { titulo: string; pergunta: string; regras: Regras<FormCliente> }[] = [
  { titulo: 'E-mail', pergunta: 'Qual é o seu e-mail?', regras: { email: validarEmail } },
  { titulo: 'Seus dados', pergunta: 'Como você se chama?', regras: { nome: validarNomeCompleto, celular: (v) => validarTelefone(v) } },
  { titulo: 'Documento', pergunta: 'Agora, seu CPF e nascimento', regras: { cpf: validarCPF, nascimento: (v) => validarNascimento(v, 18) } },
  { titulo: 'Senha', pergunta: 'Crie uma senha', regras: { senha: validarSenha, confirmacao: (v, f) => validarConfirmacao(f.senha, v) } },
];

/** Roda as regras de todas as etapas (o servidor usa para conferir o cadastro inteiro). */
export function errosDeTodasAsEtapas<T>(valores: T, etapas: { regras: Regras<T> }[]): Erros<T> {
  return etapas.reduce<Erros<T>>((todos, e) => ({ ...todos, ...errosDoFormulario(valores, e.regras) }), {});
}
