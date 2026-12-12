/** Ponto no mapa (graus decimais). */
export type Coordenada = { lat: number; lng: number };

export function coordenadaValida(c: unknown): c is Coordenada {
  const x = c as Coordenada;
  return (
    !!x && typeof x.lat === 'number' && typeof x.lng === 'number' &&
    Number.isFinite(x.lat) && Number.isFinite(x.lng) &&
    x.lat >= -90 && x.lat <= 90 && x.lng >= -180 && x.lng <= 180 &&
    !(x.lat === 0 && x.lng === 0)
  );
}

/** Distância em linha reta (fórmula de Haversine), em metros. */
export function distanciaMetros(a: Coordenada, b: Coordenada): number {
  const R = 6_371_000;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/**
 * Estimativa da distância de rota a partir da linha reta (ruas não são retas).
 * Usada quando não há serviço de mapas configurado. Fator típico urbano: 1,3.
 */
export const estimarDistanciaRota = (linhaRetaMetros: number) => Math.round(linhaRetaMetros * 1.3);
