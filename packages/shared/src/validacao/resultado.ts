/** Resultado de uma validação de campo: ok, ou a mensagem que aparece embaixo do campo. */
export type Resultado = { ok: true } | { ok: false; erro: string };

export const ok = (): Resultado => ({ ok: true });
export const falha = (erro: string): Resultado => ({ ok: false, erro });

/** Devolve a mensagem de erro, ou undefined quando o campo está certo. */
export function mensagem(resultado: Resultado): string | undefined {
  return resultado.ok ? undefined : resultado.erro;
}

/** Regras de um formulário: para cada campo, uma função que recebe o valor e o formulário inteiro. */
export type Regras<T> = { [K in keyof T]?: (valor: T[K], todos: T) => Resultado };

export type Erros<T> = Partial<Record<keyof T, string>>;

/** Roda todas as regras e devolve só os campos com erro. */
export function errosDoFormulario<T>(valores: T, regras: Regras<T>): Erros<T> {
  const erros: Erros<T> = {};
  for (const campo of Object.keys(regras) as (keyof T)[]) {
    const regra = regras[campo];
    if (!regra) continue;
    const r = regra(valores[campo], valores);
    if (!r.ok) erros[campo] = r.erro;
  }
  return erros;
}

export function semErros<T>(erros: Erros<T>): boolean {
  return Object.values(erros).every((e) => !e);
}
