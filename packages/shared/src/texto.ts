/** Remove tudo que não for número. */
export function somenteDigitos(valor: string | null | undefined): string {
  return (valor ?? '').replace(/\D/g, '');
}

/** Deixa só letras (maiúsculas) e números. Usado no CNPJ, que pode ter letras desde julho de 2026. */
export function somenteAlfanumericos(valor: string | null | undefined): string {
  return (valor ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

/** Todos os caracteres iguais, como 111.111.111-11. */
export function todosIguais(valor: string): boolean {
  return valor.length > 0 && valor.split('').every((c) => c === valor[0]);
}
