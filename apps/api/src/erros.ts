/** Erro que vira resposta HTTP com mensagem para a pessoa. */
export class ErroHttp extends Error {
  constructor(
    public status: number,
    mensagem: string,
    public campos?: Record<string, string | undefined>,
  ) {
    super(mensagem);
  }
}

export const pedidoInvalido = (mensagem: string, campos?: Record<string, string | undefined>) => new ErroHttp(400, mensagem, campos);
export const naoAutenticado = () => new ErroHttp(401, 'Entre na sua conta para continuar.');
export const proibido = (mensagem = 'Você não tem acesso a isso.') => new ErroHttp(403, mensagem);
export const naoEncontrado = (mensagem = 'Não encontrado.') => new ErroHttp(404, mensagem);
export const conflito = (mensagem: string) => new ErroHttp(409, mensagem);

/** Confere a regra e, se falhar, responde 400 com a mensagem. */
export function exigir(condicao: unknown, mensagem: string): asserts condicao {
  if (!condicao) throw pedidoInvalido(mensagem);
}
