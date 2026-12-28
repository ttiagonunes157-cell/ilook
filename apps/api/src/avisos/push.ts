/**
 * Notificação no celular (push) pelo serviço gratuito do Expo: https://exp.host/--/api/v2/push/send
 * O app manda o "Expo push token" do aparelho; quando chega um pedido pago, o servidor avisa a loja.
 * Funciona no app instalado (versão de desenvolvimento ou de loja). O Expo Go não recebe push.
 */
import type { Banco } from '../banco';
import { ehUuid } from '../servicos/lojas';
import { naoEncontrado } from '../erros';
import { randomUUID } from 'node:crypto';

export type MensagemPush = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default';
  priority?: 'default' | 'normal' | 'high';
  channelId?: string;
};

export type ResultadoPush = { token: string; ok: boolean; erro?: string };

export interface EnviadorPush {
  enviar(mensagens: MensagemPush[]): Promise<ResultadoPush[]>;
}

type Buscador = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
}>;

export class EnviadorPushExpo implements EnviadorPush {
  constructor(
    private tokenDeAcesso = '',
    private buscar: Buscador = (url, init) => fetch(url, init),
  ) {}

  async enviar(mensagens: MensagemPush[]): Promise<ResultadoPush[]> {
    const resultados: ResultadoPush[] = [];
    // O Expo aceita até 100 mensagens por chamada.
    for (let i = 0; i < mensagens.length; i += 100) {
      const lote = mensagens.slice(i, i + 100);
      const r = await this.buscar('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(this.tokenDeAcesso ? { Authorization: `Bearer ${this.tokenDeAcesso}` } : {}),
        },
        body: JSON.stringify(lote),
      });
      const corpo = await r.json().catch(() => null);
      const tickets: any[] = Array.isArray(corpo?.data) ? corpo.data : [];
      lote.forEach((m, j) => {
        const t = tickets[j];
        resultados.push(
          r.ok && t?.status === 'ok'
            ? { token: m.to, ok: true }
            : { token: m.to, ok: false, erro: t?.details?.error ?? t?.message ?? `HTTP ${r.status}` },
        );
      });
    }
    return resultados;
  }
}

/** Para testes: guarda as mensagens em vez de enviar. */
export class EnviadorPushDeTeste implements EnviadorPush {
  enviadas: MensagemPush[] = [];
  tokensInvalidos = new Set<string>();
  async enviar(mensagens: MensagemPush[]) {
    this.enviadas.push(...mensagens);
    return mensagens.map((m) =>
      this.tokensInvalidos.has(m.to) ? { token: m.to, ok: false, erro: 'DeviceNotRegistered' } : { token: m.to, ok: true },
    );
  }
}

const TOKEN_EXPO = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;
export const tokenValido = (t: unknown): t is string => typeof t === 'string' && TOKEN_EXPO.test(t);

export async function registrarAparelho(banco: Banco, usuarioId: string, token: string, plataforma: 'android' | 'ios') {
  await banco.query(
    `insert into aparelhos_push (token, usuario_id, plataforma) values ($1, $2, $3)
     on conflict (token) do update set usuario_id = excluded.usuario_id, plataforma = excluded.plataforma, atualizado_em = now()`,
    [token, usuarioId, plataforma],
  );
}

export async function removerAparelho(banco: Banco, usuarioId: string, token: string) {
  await banco.query('delete from aparelhos_push where token = $1 and usuario_id = $2', [token, usuarioId]);
}

function canalParaTipo(tipo: string): string {
  if (tipo === 'NOVO_PEDIDO') return 'pedidos';
  if (tipo === 'SLA_LOJA_AVISO') return 'lembrete_loja';
  if (tipo === 'ENTREGADOR_NOVA_OFERTA' || tipo === 'ENTREGADOR_OFERTA_ATUALIZANDO') return 'corridas';
  if (tipo === 'PEDIDO_ENTREGADOR_NO_DESTINO') return 'entregador_chegando';
  if (tipo.startsWith('SAQUE_') || tipo === 'ENTREGADOR_PEDIDO_ENTREGUE') return 'ganhos';
  return 'compras';
}

/**
 * Avisa todos os aparelhos de um usuário. Aparelho que desinstalou o app (DeviceNotRegistered) é removido.
 * Nunca derruba o fluxo do pedido: erros só vão para o registro (log).
 */
export async function avisarUsuario(
  banco: Banco,
  enviador: EnviadorPush,
  usuarioId: string,
  aviso: { titulo: string; texto: string; dados: Record<string, unknown> },
  log: { error: (o: object, m?: string) => void },
  chave = `evento:${randomUUID()}`,
) {
  try {
    const tipo = String(aviso.dados.tipo ?? 'ATUALIZACAO').slice(0, 80);
    const [salva] = await banco.query<{ id: string }>(
      `insert into notificacoes_app (usuario_id,chave,tipo,titulo,corpo,dados)
       values ($1,$2,$3,$4,$5,$6) on conflict (usuario_id,chave) do nothing returning id`,
      [usuarioId,chave,tipo,aviso.titulo.slice(0,160),aviso.texto.slice(0,500),JSON.stringify(aviso.dados)],
    );
    // O mesmo evento de negócio pode ser provocado por webhook repetido, polling ou retry.
    if (!salva) return;
    const aparelhos = await banco.query<{ token: string }>('select token from aparelhos_push where usuario_id = $1', [usuarioId]);
    if (!aparelhos.length) return;
    const channelId = canalParaTipo(tipo);
    const resultados = await enviador.enviar(
      aparelhos.map((a) => ({
        to: a.token,
        title: aviso.titulo,
        body: aviso.texto,
        data: { ...aviso.dados, notificacaoId: salva.id },
        sound: 'default',
        priority: 'high',
        channelId,
      })),
    );
    const removidos = resultados.filter((r) => r.erro === 'DeviceNotRegistered').map((r) => r.token);
    if (removidos.length) await banco.query('delete from aparelhos_push where token = any($1::text[])', [removidos]);
    const falhas = resultados.filter((r) => !r.ok && r.erro !== 'DeviceNotRegistered');
    if (falhas.length) {
      await banco.query('update notificacoes_app set push_erro=$2 where id=$1', [salva.id, falhas.map((f) => f.erro).join(', ').slice(0,500)]);
      log.error({ falhas }, 'falha ao enviar notificação');
    } else if (resultados.some((r) => r.ok)) {
      await banco.query('update notificacoes_app set push_enviado_em=now(),push_erro=null where id=$1', [salva.id]);
    }
  } catch (erro) {
    log.error({ erro }, 'falha ao enviar notificação');
  }
}

export async function listarNotificacoes(banco: Banco, usuarioId: string) {
  const linhas = await banco.query(
    `select id,tipo,titulo,corpo,dados,criado_em,lida_em from notificacoes_app
     where usuario_id=$1 order by criado_em desc limit 100`,[usuarioId],
  );
  return linhas.map((n) => ({
    id:n.id,tipo:n.tipo,titulo:n.titulo,corpo:n.corpo,dados:n.dados ?? {},
    criadoEm:n.criado_em instanceof Date?n.criado_em.toISOString():n.criado_em,
    lidaEm:n.lida_em instanceof Date?n.lida_em.toISOString():n.lida_em ?? null,
  }));
}

export async function marcarNotificacaoLida(banco: Banco, usuarioId: string, id: string) {
  if (!ehUuid(id)) throw naoEncontrado('Notificação não encontrada.');
  const [atualizada] = await banco.query(
    'update notificacoes_app set lida_em=coalesce(lida_em,now()) where id=$1 and usuario_id=$2 returning id',[id,usuarioId],
  );
  if (!atualizada) throw naoEncontrado('Notificação não encontrada.');
}
