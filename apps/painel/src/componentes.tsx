import { useId, type ReactNode } from 'react';
import { MODO_DESENVOLVIMENTO } from './dados';

type Largura = 'inteira' | 'metade' | 'terco';

export function Campo(p: {
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  mascara?: (v: string) => string;
  erro?: string;
  dica?: string;
  tipo?: 'text' | 'email' | 'password' | 'tel';
  placeholder?: string;
  numerico?: boolean;
  largura?: Largura;
  aoSair?: () => void;
}) {
  const id = useId();
  const mensagem = p.erro ?? p.dica;
  return (
    <div className={`campo ${p.largura ?? 'inteira'}`}>
      <label className="campo-rotulo" htmlFor={id}>
        {p.rotulo}
      </label>
      <input
        id={id}
        type={p.tipo ?? 'text'}
        value={p.valor}
        placeholder={p.placeholder}
        inputMode={p.numerico ? 'numeric' : undefined}
        aria-invalid={!!p.erro}
        aria-describedby={mensagem ? `${id}-msg` : undefined}
        onChange={(e) => p.aoMudar(p.mascara ? p.mascara(e.target.value) : e.target.value)}
        onBlur={p.aoSair}
      />
      {mensagem && (
        <span id={`${id}-msg`} className={p.erro ? 'campo-erro' : 'campo-dica'}>
          {mensagem}
        </span>
      )}
    </div>
  );
}

export function Selecao<T extends string>(p: {
  rotulo: string;
  valor: T | '';
  opcoes: readonly { valor: T; texto: string }[];
  aoMudar: (v: T) => void;
  erro?: string;
  largura?: Largura;
}) {
  const id = useId();
  return (
    <div className={`campo ${p.largura ?? 'inteira'}`}>
      <label className="campo-rotulo" htmlFor={id}>
        {p.rotulo}
      </label>
      <select
        id={id}
        value={p.valor}
        aria-invalid={!!p.erro}
        aria-describedby={p.erro ? `${id}-msg` : undefined}
        onChange={(e) => p.aoMudar(e.target.value as T)}
      >
        <option value="" disabled>
          Escolha...
        </option>
        {p.opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
      {p.erro && (
        <span id={`${id}-msg`} className="campo-erro">
          {p.erro}
        </span>
      )}
    </div>
  );
}

export function AvisoDev({ children }: { children?: ReactNode }) {
  if (!MODO_DESENVOLVIMENTO) return null;
  return (
    <div className="aviso-dev" role="note">
      {children ?? 'Modo desenvolvimento: os dados desta tela são fictícios e ficam só neste navegador. Nenhum pagamento é feito.'}
    </div>
  );
}

export function Cartao({ titulo, children, acao }: { titulo?: string; children: ReactNode; acao?: ReactNode }) {
  return (
    <section className="cartao" aria-label={titulo}>
      {(titulo || acao) && (
        <div className="cartao-topo">
          {titulo && <h2>{titulo}</h2>}
          {acao}
        </div>
      )}
      {children}
    </section>
  );
}
