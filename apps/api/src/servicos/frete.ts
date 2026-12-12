/**
 * TAXA DE ENTREGA. A loja escolhe:
 * - FIXA: o mesmo valor para qualquer endereço (como sempre foi);
 * - DISTANCIA: base + valor por km depois dos km incluídos, arredondado para cima em R$ 0,50,
 *   com um raio máximo de entrega. Distância pelas ruas (Google) ou, sem mapas, linha reta × 1,3.
 * O valor é sempre calculado no servidor; o app só mostra.
 */
import { calcularTaxaEntrega, coordenadaValida, type Coordenada, type FormEndereco } from '@ilook/shared';
import type { Banco, Linha } from '../banco';
import { indiceCego } from '../cofre';
import { conflito } from '../erros';
import { textoDoEndereco, type ServicoMapas } from '../mapas';

export type Frete = {
  modo: 'FIXA' | 'DISTANCIA';
  taxaCentavos: number;
  distanciaMetros: number | null;
  /** true = distância estimada (linha reta) ou não deu para medir (cobrou a taxa fixa). */
  estimada: boolean;
  destino: Coordenada | null;
};

/** Coordenadas do endereço, com cache (só o índice cego do endereço vai para o banco). */
export async function pontoDoEndereco(banco: Banco, mapas: ServicoMapas, endereco: Partial<FormEndereco>): Promise<Coordenada | null> {
  if (mapas.nome === 'NENHUM') return null;
  const chave = indiceCego(textoDoEndereco(endereco).toLowerCase().normalize('NFKC'));
  const [guardado] = await banco.query('select lat, lng from geocodigos where chave = $1', [chave]);
  if (guardado) return { lat: guardado.lat, lng: guardado.lng };
  const ponto = await mapas.geocodificar(endereco).catch(() => null);
  if (ponto) await banco.query('insert into geocodigos (chave, lat, lng) values ($1, $2, $3) on conflict (chave) do nothing', [chave, ponto.lat, ponto.lng]);
  return ponto;
}

async function pontoDaLoja(banco: Banco, mapas: ServicoMapas, loja: Linha): Promise<Coordenada | null> {
  if (loja.lat != null && loja.lng != null) return { lat: loja.lat, lng: loja.lng };
  const ponto = await pontoDoEndereco(banco, mapas, loja.endereco ?? {});
  if (ponto) await banco.query('update lojas set lat = $2, lng = $3 where id = $1 and lat is null', [loja.id, ponto.lat, ponto.lng]);
  return ponto;
}

/**
 * Calcula a taxa para entregar no endereço. `pontoInformado` é o ponto que o app mandou (ex.: GPS do
 * celular do cliente); só é usado quando o serviço de mapas não achou o endereço.
 */
export async function calcularFrete(
  banco: Banco,
  mapas: ServicoMapas,
  loja: Linha,
  endereco: Partial<FormEndereco>,
  pontoInformado?: unknown,
): Promise<Frete> {
  const destino = (await pontoDoEndereco(banco, mapas, endereco)) ?? (coordenadaValida(pontoInformado) ? pontoInformado : null);
  const fixa: Frete = { modo: 'FIXA', taxaCentavos: loja.taxa_entrega_centavos, distanciaMetros: null, estimada: false, destino };
  if (loja.modo_taxa !== 'DISTANCIA') return fixa;

  const origem = await pontoDaLoja(banco, mapas, loja);
  // Sem saber onde fica a loja ou o cliente, não dá para medir: cobra a taxa fixa da loja.
  if (!origem || !destino) return { ...fixa, modo: 'DISTANCIA', estimada: true };
  const rota = await mapas.distancia(origem, destino);
  const raioMetros = Number(loja.raio_entrega_km) * 1000;
  if (rota.metros > raioMetros) {
    throw conflito(`Este endereço fica fora da área de entrega da loja (até ${Number(loja.raio_entrega_km).toLocaleString('pt-BR')} km).`);
  }
  const taxa = calcularTaxaEntrega(rota.metros, {
    baseCentavos: loja.frete_base_centavos,
    kmIncluidos: Number(loja.frete_km_incluidos),
    porKmCentavos: loja.frete_por_km_centavos,
    minimoCentavos: loja.frete_base_centavos,
  });
  return { modo: 'DISTANCIA', taxaCentavos: taxa, distanciaMetros: rota.metros, estimada: rota.estimada, destino };
}
