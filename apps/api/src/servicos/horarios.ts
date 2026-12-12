import type { Linha } from '../banco';

const DIAS: Record<string, string> = { Mon: 'seg', Tue: 'ter', Wed: 'qua', Thu: 'qui', Fri: 'sex', Sat: 'sab', Sun: 'dom' };

/** Agenda padrão no fuso do piloto (America/Sao_Paulo); sem agenda configurada vale o botão manual. */
export function horarioAberto(loja: Linha, agora = new Date()) {
  const agenda = loja.horarios;
  if (!agenda || typeof agenda !== 'object' || !Object.keys(agenda).length) return !!loja.aberta;
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(agora);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  const janela = agenda[DIAS[valor('weekday')]];
  if (!janela || janela.fechado || !/^\d{2}:\d{2}$/.test(janela.abre ?? '') || !/^\d{2}:\d{2}$/.test(janela.fecha ?? '')) return false;
  const atual = Number(valor('hour')) * 60 + Number(valor('minute'));
  const abre = Number(janela.abre.slice(0,2)) * 60 + Number(janela.abre.slice(3));
  const fecha = Number(janela.fecha.slice(0,2)) * 60 + Number(janela.fecha.slice(3));
  return fecha > abre ? atual >= abre && atual < fecha : atual >= abre || atual < fecha;
}

export function validarAgenda(agenda: unknown) {
  if (!agenda || typeof agenda !== 'object' || Array.isArray(agenda)) return false;
  const a = agenda as Record<string, any>;
  // Agenda vazia desativa o horário automático e deixa o lojista usar a abertura manual.
  if (Object.keys(a).length === 0) return true;
  return ['seg','ter','qua','qui','sex','sab','dom'].every((dia) => {
    const h = a[dia];
    return h && typeof h === 'object' && (h.fechado === true || (
      /^\d{2}:\d{2}$/.test(h.abre ?? '') && /^\d{2}:\d{2}$/.test(h.fecha ?? '') &&
      Number(h.abre.slice(0,2)) < 24 && Number(h.abre.slice(3)) < 60 && Number(h.fecha.slice(0,2)) < 24 && Number(h.fecha.slice(3)) < 60
    ));
  });
}
