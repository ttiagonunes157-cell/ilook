// Verificação pontual exclusivamente em homologação. Não carrega .env, cookies ou tokens.
// Uso: node scripts/verificar-staging.mjs. Código 1 indica uma pendência de homologação.
const base = 'https://ilook-api-staging.onrender.com';
const verificacoes = [
  ['/pronto', r => r?.ok === true],
  ['/recursos', r => r?.cashback === false &&
    ['reservas', 'foto', 'feed', 'rewards'].every(k => typeof r?.[k] === 'boolean')],
  ['/google/opcoes', r => r?.web === true && r?.android === true],
  ['/retorno/checkout', null],
  ['/retorno/assinatura', null],
  ['/excluir-conta', null],
  ['/privacidade', null],
];
const resultados = [];
for (const [rota, validar] of verificacoes) {
  const inicio = Date.now();
  const item = { rota, aprovado: false };
  try {
    const resposta = await fetch(base + rota, {
      redirect:'error', credentials:'omit', signal:AbortSignal.timeout(90_000),
      headers:{Origin:'https://origem-nao-autorizada.invalid'},
    });
    item.http = resposta.status;
    item.hsts = !!resposta.headers.get('strict-transport-security');
    item.semCache = /no-store/i.test(resposta.headers.get('cache-control') ?? '');
    item.origemExternaBloqueada = !resposta.headers.has('access-control-allow-origin');
    const tipo = resposta.headers.get('content-type') ?? '';
    if (resposta.status === 200 && validar && tipo.includes('application/json')) {
      item.contrato = validar(await resposta.json());
    } else {
      item.contrato = !validar && resposta.status === 200 && tipo.includes('text/html');
      await resposta.body?.cancel();
    }
    item.aprovado = item.hsts && item.semCache && item.origemExternaBloqueada && item.contrato;
  } catch (erro) {
    item.falha = erro?.name === 'TimeoutError' ? 'tempo excedido' : 'resposta inválida ou indisponível';
  }
  resultados.push({...item, ms: Date.now()-inicio});
}
const aprovado = resultados.every(item => item.aprovado);
console.log(JSON.stringify({ verificadoEm:new Date().toISOString(), base, aprovado, resultados },null,2));
if (!aprovado) process.exitCode = 1;
