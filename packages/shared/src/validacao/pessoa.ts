import { falha, ok, type Resultado } from './resultado';

/** Data de hoje às 00:00 UTC, usando o dia do calendário local (evita erro perto da meia-noite). */
export function hojeUTC(agora: Date = new Date()): Date {
  return new Date(Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate()));
}

/** Lê "DD/MM/AAAA" e devolve a data, ou null se a data não existir (ex.: 31/02/2000). */
export function lerData(valor: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((valor ?? '').trim());
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const ano = Number(m[3]);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (data.getUTCFullYear() !== ano || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) return null;
  return data;
}

/** Anos completos entre duas datas. */
export function anosCompletos(desde: Date, ate: Date = hojeUTC()): number {
  let anos = ate.getUTCFullYear() - desde.getUTCFullYear();
  const meses = ate.getUTCMonth() - desde.getUTCMonth();
  if (meses < 0 || (meses === 0 && ate.getUTCDate() < desde.getUTCDate())) anos--;
  return anos;
}

/** Valida a data de nascimento e a idade mínima (18 para clientes e lojistas, 21 para motofrete). */
export function validarNascimento(valor: string, idadeMinima: number, hoje: Date = hojeUTC()): Resultado {
  if (!(valor ?? '').trim()) return falha('Informe a data de nascimento.');
  const data = lerData(valor);
  if (!data) return falha('Data inválida. Use DD/MM/AAAA.');
  if (data.getTime() > hoje.getTime()) return falha('A data não pode estar no futuro.');
  const idade = anosCompletos(data, hoje);
  if (idade > 120) return falha('Confira o ano de nascimento.');
  if (idade < idadeMinima) return falha(`É preciso ter pelo menos ${idadeMinima} anos.`);
  return ok();
}

/** Valida uma data passada, como a da 1ª habilitação, com tempo mínimo em anos. */
export function validarDataDesde(valor: string, anosMinimos: number, rotulo: string, hoje: Date = hojeUTC()): Resultado {
  if (!(valor ?? '').trim()) return falha(`Informe ${rotulo}.`);
  const data = lerData(valor);
  if (!data) return falha('Data inválida. Use DD/MM/AAAA.');
  if (data.getTime() > hoje.getTime()) return falha('A data não pode estar no futuro.');
  if (anosCompletos(data, hoje) < anosMinimos) {
    return falha(`É preciso ter pelo menos ${anosMinimos} ${anosMinimos === 1 ? 'ano' : 'anos'} de habilitação.`);
  }
  return ok();
}

export function validarNomeCompleto(valor: string): Resultado {
  const nome = (valor ?? '').trim().replace(/\s+/g, ' ');
  if (!nome) return falha('Informe o nome completo.');
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ' .-]+$/.test(nome)) return falha('Use só letras no nome.');
  const partes = nome.split(' ').filter((p) => p.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '').length >= 2);
  if (partes.length < 2) return falha('Informe nome e sobrenome.');
  return ok();
}

export function validarSenha(valor: string): Resultado {
  const s = valor ?? '';
  if (!s) return falha('Crie uma senha.');
  if (s.length < 8) return falha('A senha precisa de pelo menos 8 caracteres.');
  if (s.length > 128) return falha('A senha pode ter no máximo 128 caracteres.');
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return falha('Use letras e números na senha.');
  return ok();
}

export function validarConfirmacao(senha: string, confirmacao: string): Resultado {
  return senha === confirmacao ? ok() : falha('As senhas não são iguais.');
}
