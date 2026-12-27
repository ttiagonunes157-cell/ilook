/**
 * MAPAS: descobrir as coordenadas de um endereço e a distância de rota entre dois pontos.
 *
 * - Com GOOGLE_MAPS_API_KEY: Geocoding API (endereço → ponto) e Routes API (distância pelas ruas).
 * - Sem chave: não descobre coordenadas sozinho; a distância é estimada pela linha reta × 1,3
 *   quando os dois pontos já são conhecidos (ex.: a loja marcou onde fica e o app mandou o ponto do cliente).
 *
 * A chave só fica no servidor (nunca no app) e cada endereço consultado fica guardado (cache), para gastar
 * menos com o Google. No cache vai só um índice do endereço (não o endereço em si) e o ponto.
 */
import { coordenadaValida, distanciaMetros, estimarDistanciaRota, type Coordenada, type FormEndereco } from '@ilook/shared';

export type RespostaRota = { metros: number; estimada: boolean };
export type RespostaRotaNavegacao = { metros: number; segundos: number; polyline: string };

export interface ServicoMapas {
  readonly nome: 'GOOGLE' | 'NENHUM' | 'TESTE';
  geocodificar(endereco: Partial<FormEndereco>): Promise<Coordenada | null>;
  distancia(origem: Coordenada, destino: Coordenada): Promise<RespostaRota>;
  rota?(origem: Coordenada, destino: Coordenada, veiculo?: string): Promise<RespostaRotaNavegacao | null>;
}

export const textoDoEndereco = (e: Partial<FormEndereco>) =>
  [e.logradouro && `${e.logradouro}, ${e.numero ?? ''}`.trim(), e.bairro, e.cidade && `${e.cidade} - ${e.uf ?? ''}`, e.cep, 'Brasil']
    .filter(Boolean)
    .join(', ');

/** Sem serviço de mapas: só estima pela linha reta. */
export class SemMapas implements ServicoMapas {
  readonly nome = 'NENHUM' as const;
  async geocodificar() {
    return null;
  }
  async distancia(origem: Coordenada, destino: Coordenada): Promise<RespostaRota> {
    return { metros: estimarDistanciaRota(distanciaMetros(origem, destino)), estimada: true };
  }
}

/** Google Maps Platform (Geocoding API + Routes API). NÃO TESTADO com chave real ainda. */
export class MapasGoogle implements ServicoMapas {
  readonly nome = 'GOOGLE' as const;
  constructor(
    private readonly chave: string,
    private readonly buscar: typeof fetch = fetch,
  ) {}

  async geocodificar(endereco: Partial<FormEndereco>): Promise<Coordenada | null> {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', textoDoEndereco(endereco));
    url.searchParams.set('region', 'br');
    url.searchParams.set('language', 'pt-BR');
    url.searchParams.set('key', this.chave);
    const r = await this.buscar(url, { signal: AbortSignal.timeout(5000), redirect:'error' });
    if(!r.ok) return null;
    const d = (await r.json().catch(() => null)) as { status?: string; results?: { geometry?: { location?: { lat: number; lng: number } } }[] } | null;
    const local = d?.status === 'OK' ? d.results?.[0]?.geometry?.location : undefined;
    return local && coordenadaValida(local) ? { lat: local.lat, lng: local.lng } : null;
  }

  async distancia(origem: Coordenada, destino: Coordenada): Promise<RespostaRota> {
    const ponto = (c: Coordenada) => ({ location: { latLng: { latitude: c.lat, longitude: c.lng } } });
    try {
      const r = await this.buscar('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',redirect:'error',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': this.chave, 'X-Goog-FieldMask': 'routes.distanceMeters' },
        body: JSON.stringify({ origin: ponto(origem), destination: ponto(destino), travelMode: 'DRIVE' }),
        signal: AbortSignal.timeout(5000),
      });
      const d = (await r.json().catch(() => null)) as { routes?: { distanceMeters?: number }[] } | null;
      const metros = d?.routes?.[0]?.distanceMeters;
      if (r.ok && typeof metros === 'number' && metros >= 0) return { metros, estimada: false };
    } catch {
      // sem resposta do Google: cai na estimativa abaixo
    }
    return { metros: estimarDistanciaRota(distanciaMetros(origem, destino)), estimada: true };
  }

  /** Rota com polyline, distância e duração calculadas no backend (não chamadas pelo app com chave exposta). */
  async rota(origem: Coordenada,destino: Coordenada,veiculo='MOTO'):Promise<RespostaRotaNavegacao|null>{
    const ponto=(c:Coordenada)=>({location:{latLng:{latitude:c.lat,longitude:c.lng}}});
    try{
      const r=await this.buscar('https://routes.googleapis.com/directions/v2:computeRoutes',{
        method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-Goog-Api-Key':this.chave,'X-Goog-FieldMask':'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline'},
        body:JSON.stringify({origin:ponto(origem),destination:ponto(destino),travelMode:veiculo==='BICICLETA'?'BICYCLE':veiculo==='MOTO'?'TWO_WHEELER':'DRIVE'}),signal:AbortSignal.timeout(8000),
      });
      const d=(await r.json().catch(()=>null)) as {routes?:{distanceMeters?:number;duration?:string;polyline?:{encodedPolyline?:string}}[]}|null;
      const rota=d?.routes?.[0];
      const segundos=rota?.duration?Number.parseFloat(rota.duration.replace(/s$/,'')):NaN;
      if(!r.ok||typeof rota?.distanceMeters!=='number'||!Number.isFinite(rota.distanceMeters)||rota.distanceMeters<0||!Number.isFinite(segundos)||segundos<0||!rota.polyline?.encodedPolyline)return null;
      return {metros:rota.distanceMeters,segundos,polyline:rota.polyline.encodedPolyline};
    }catch{return null;}
  }
}

export const criarServicoMapas = (chave: string): ServicoMapas => (chave ? new MapasGoogle(chave) : new SemMapas());
