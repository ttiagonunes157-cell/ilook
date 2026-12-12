/**
 * Cadastro do entregador: as mesmas regras no app do entregador e no servidor.
 * Motofrete segue a Lei 12.009/2009: 21 anos e 2 anos de habilitação na categoria A.
 */
import { validarCPF } from './validacao/documentos';
import { validarEmail, validarTelefone } from './validacao/contato';
import { validarChavePix, validarTitularidadeChavePix } from './validacao/pix';
import { validarConfirmacao, validarDataDesde, validarNascimento, validarNomeCompleto, validarSenha } from './validacao/pessoa';
import { falha, ok, type Regras } from './validacao/resultado';
import { categoriaPermite, validarCategoriaCNH, validarCNH, validarPlaca, type TipoVeiculo } from './validacao/veiculo';

export type FormEntregador = {
  nome: string;
  cpf: string;
  nascimento: string;
  celular: string;
  email: string;
  senha: string;
  confirmacao: string;
  veiculo: TipoVeiculo | '';
  placa: string;
  cnh: string;
  categoriaCnh: string;
  primeiraHabilitacao: string;
  chavePix: string;
  declaracao: boolean;
};

export const ENTREGADOR_VAZIO: FormEntregador = {
  nome: '',
  cpf: '',
  nascimento: '',
  celular: '',
  email: '',
  senha: '',
  confirmacao: '',
  veiculo: '',
  placa: '',
  cnh: '',
  categoriaCnh: '',
  primeiraHabilitacao: '',
  chavePix: '',
  declaracao: false,
};

export const precisaCNH = (f: Pick<FormEntregador, 'veiculo'>) => f.veiculo === 'MOTO' || f.veiculo === 'CARRO';

export const ETAPAS_ENTREGADOR: { titulo: string; regras: Regras<FormEntregador> }[] = [
  {
    titulo: 'Seus dados',
    regras: {
      nome: validarNomeCompleto,
      cpf: validarCPF,
      nascimento: (v) => validarNascimento(v, 18),
      celular: (v) => validarTelefone(v),
      email: validarEmail,
      senha: validarSenha,
      confirmacao: (v, f) => validarConfirmacao(f.senha, v),
    },
  },
  {
    titulo: 'Veículo e habilitação',
    regras: {
      veiculo: (v, f) => {
        if (v !== 'BICICLETA' && v !== 'MOTO' && v !== 'CARRO') return falha('Escolha o veículo.');
        if (v === 'MOTO' && !validarNascimento(f.nascimento, 21).ok) return falha('Para entregas de moto é preciso ter pelo menos 21 anos.');
        return ok();
      },
      placa: (v, f) => (precisaCNH(f) ? validarPlaca(v) : ok()),
      cnh: (v, f) => (precisaCNH(f) ? validarCNH(v) : ok()),
      categoriaCnh: (v, f) => {
        if (!precisaCNH(f)) return ok();
        const r = validarCategoriaCNH(v);
        if (!r.ok) return r;
        if (!categoriaPermite(v, f.veiculo as TipoVeiculo)) {
          return falha(f.veiculo === 'MOTO' ? 'Para moto a CNH precisa ter a categoria A.' : 'Para carro a CNH precisa ter categoria B, C, D ou E.');
        }
        return ok();
      },
      primeiraHabilitacao: (v, f) => (precisaCNH(f) ? validarDataDesde(v, f.veiculo === 'MOTO' ? 2 : 0, 'a data da 1ª habilitação') : ok()),
    },
  },
  {
    titulo: 'Onde receber',
    regras: {
      chavePix: (v, f) => {
        const r = validarChavePix(v);
        return r.ok ? validarTitularidadeChavePix(v, f.cpf) : r;
      },
    },
  },
  {
    titulo: 'Revisão',
    regras: {
      declaracao: (v) => (v === true ? ok() : falha('Confirme que as informações são verdadeiras.')),
    },
  },
];
