/**
 * Limites de tentativas (contra força bruta e abuso). Ficam na memória do servidor:
 * valem por instância. Com mais de uma instância, cada uma conta as suas (ainda protege, só fica mais frouxo).
 */
export class Limitador {
  private contagem = new Map<string, { n: number; ate: number }>();

  constructor(
    private readonly maximo: number,
    private readonly janelaMs: number,
    /** Para não crescer sem fim com chaves inventadas (ex.: muitos IPs). */
    private readonly maxChaves = 50_000,
  ) {}

  private limpar(agora: number) {
    if (this.contagem.size < this.maxChaves) return;
    for (const [k, v] of this.contagem) if (v.ate < agora) this.contagem.delete(k);
    // Ainda cheio: descarta as mais antigas (melhor esquecer algumas que deixar o servidor sem memória).
    if (this.contagem.size >= this.maxChaves) {
      const sobra = this.contagem.size - Math.floor(this.maxChaves * 0.9);
      let i = 0;
      for (const k of this.contagem.keys()) {
        if (i++ >= sobra) break;
        this.contagem.delete(k);
      }
    }
  }

  /** Conta uma tentativa. Devolve false se passou do limite. */
  tentar(chave: string): boolean {
    const agora = Date.now();
    const t = this.contagem.get(chave);
    if (!t || t.ate < agora) {
      this.limpar(agora);
      this.contagem.set(chave, { n: 1, ate: agora + this.janelaMs });
      return true;
    }
    t.n++;
    return t.n <= this.maximo;
  }

  /** Já passou do limite? (sem contar uma nova tentativa) */
  bloqueado(chave: string): boolean {
    const t = this.contagem.get(chave);
    return !!t && t.ate >= Date.now() && t.n >= this.maximo;
  }

  zerar(chave: string) {
    this.contagem.delete(chave);
  }
}
