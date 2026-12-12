/**
 * Dá acesso de administrador (aprovar lojas, repasses, estornos) a uma conta que já existe.
 *   npm run tornar-admin -- email@exemplo.com
 */
import { conectarBanco } from '../banco';
import { prepararCofre } from '../cofre';
import { migrar } from '../banco/migrar';
import { lerConfig } from '../config';

const email = (process.argv[2] ?? '').trim().toLowerCase();
if (!email) {
  console.error('Uso: npm run tornar-admin -- email@exemplo.com');
  process.exit(1);
}
// Lê o arquivo .env desta pasta, se existir (Node 22).
try {
  process.loadEnvFile();
} catch {
  // sem .env: usa só as variáveis do sistema
}
const config = lerConfig();
prepararCofre(config);
const banco = await conectarBanco(config);
await migrar(banco);
const r = await banco.query('update usuarios set admin = true where email = $1 returning nome', [email]);
console.log(r.length ? `${r[0].nome} agora é administrador.` : 'Nenhuma conta com esse e-mail. Crie a conta no app primeiro.');
await banco.fechar();
