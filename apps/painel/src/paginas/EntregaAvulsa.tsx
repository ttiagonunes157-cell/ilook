import { useEffect, useState, type FormEvent } from 'react';
import {
  buscarCEP,
  calcularTaxaEntrega,
  errosDoFormulario,
  falha,
  formatarDistancia,
  formatarReais,
  INFO_STATUS,
  mascararCEP,
  mascararTelefone,
  ok,
  planoDoChamado,
  semErros,
  somenteDigitos,
  telefoneNacional,
  validarCEP,
  validarNomeCompleto,
  validarObrigatorio,
  validarTelefone,
  validarUF,
} from '@ilook/shared';
import { AvisoDev, Campo, Cartao } from '../componentes';
import { MODO_DESENVOLVIMENTO, URL_RASTREIO, usePainel, type PedidoLoja } from '../dados';

type Form = {
  cliente: string;
  celular: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  distanciaKm: string;
  observacao: string;
};

const VAZIO: Form = { cliente: '', celular: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', distanciaKm: '', observacao: '' };

const lerKm = (v: string) => {
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

const linkRastreio = (p: PedidoLoja) => (URL_RASTREIO && p.avulsa ? `${URL_RASTREIO.replace(/\/$/, '')}/r/${p.avulsa.token}` : '');

/** Entrega avulsa (sob demanda): a loja vendeu por fora (WhatsApp, balcão) e só quer o entregador. */
export function EntregaAvulsa() {
  const painel = usePainel();
  const [form, setForm] = useState<Form>(VAZIO);
  const [mostrarErros, setMostrarErros] = useState(false);
  const [cepStatus, setCepStatus] = useState('');
  const [criada, setCriada] = useState<PedidoLoja | null>(null);
  const [copiado, setCopiado] = useState(false);

  const erros = errosDoFormulario(form, {
    cliente: validarNomeCompleto,
    celular: (v) => validarTelefone(v),
    cep: validarCEP,
    logradouro: (v) => validarObrigatorio(v, 'a rua'),
    numero: (v) => validarObrigatorio(v, 'o número'),
    bairro: (v) => validarObrigatorio(v, 'o bairro'),
    cidade: (v) => validarObrigatorio(v, 'a cidade'),
    uf: validarUF,
    distanciaKm: (v) => {
      const km = lerKm(v);
      return km >= 0.1 && km <= 30 ? ok() : falha('Informe a distância entre 0,1 e 30 km.');
    },
    observacao: (v) => (v.length <= 140 ? ok() : falha('Use até 140 caracteres.')),
  });
  const erroDe = (c: keyof Form) => (mostrarErros ? erros[c] : undefined);
  const mudar = (c: keyof Form) => (v: string) => setForm((f) => ({ ...f, [c]: v }));

  const cep = somenteDigitos(form.cep);
  useEffect(() => {
    if (cep.length !== 8) return;
    let ativo = true;
    setCepStatus('Buscando endereço...');
    buscarCEP(cep)
      .then((r) => {
        if (!ativo) return;
        if (!r) return setCepStatus('CEP não encontrado. Preencha o endereço.');
        setCepStatus('');
        setForm((f) => ({ ...f, logradouro: r.logradouro || f.logradouro, bairro: r.bairro || f.bairro, cidade: r.cidade, uf: r.uf }));
      })
      .catch(() => ativo && setCepStatus('Não consegui consultar o CEP. Preencha o endereço.'));
    return () => {
      ativo = false;
    };
  }, [cep]);

  const km = lerKm(form.distanciaKm);
  const temDistancia = km >= 0.1 && km <= 30;
  const taxa = temDistancia ? calcularTaxaEntrega(km * 1000) : 0;
  const plano = temDistancia ? planoDoChamado(taxa) : [];

  function chamar(e: FormEvent) {
    e.preventDefault();
    setMostrarErros(true);
    if (!semErros(erros)) return;
    const p = painel.criarEntregaAvulsa({
      cliente: form.cliente.trim(),
      celular: form.celular,
      endereco: { cep: form.cep, logradouro: form.logradouro, numero: form.numero, complemento: form.complemento, bairro: form.bairro, cidade: form.cidade, uf: form.uf.toUpperCase() },
      distanciaMetros: Math.round(km * 1000),
      observacao: form.observacao.trim(),
    });
    setCriada(p);
    setCopiado(false);
    setForm(VAZIO);
    setMostrarErros(false);
  }

  const avulsas = painel.pedidos.filter((p) => p.avulsa);
  const link = criada ? linkRastreio(criada) : '';

  return (
    <>
      <div className="topo-pagina">
        <div>
          <h1>Entrega avulsa</h1>
          <p>Vendeu pelo WhatsApp ou no balcão? Chame um entregador do Ilook só para levar.</p>
        </div>
      </div>
      <AvisoDev />

      {criada && (
        <div className="info" role="status">
          <strong>Entregador chamado para o pedido nº {criada.numero}.</strong> Acompanhe na tela de Pedidos.
          <div style={{ marginTop: 8 }}>
            {link ? (
              <div className="acoes">
                <code>{link}</code>
                <button
                  className="botao pequeno secundario"
                  type="button"
                  onClick={() => navigator.clipboard.writeText(link).then(() => setCopiado(true), () => setCopiado(false))}
                >
                  {copiado ? 'Copiado' : 'Copiar link'}
                </button>
                <a
                  className="botao pequeno"
                  style={{ textDecoration: 'none' }}
                  target="_blank"
                  rel="noreferrer"
                  href={`https://wa.me/55${telefoneNacional(criada.avulsa!.celular)}?text=${encodeURIComponent(`Acompanhe sua entrega: ${link}`)}`}
                >
                  Enviar no WhatsApp
                </a>
              </div>
            ) : (
              <span className="pequeno">
                O link de acompanhamento para o cliente aparece aqui quando o backend estiver no ar (variável
                VITE_URL_RASTREIO).
              </span>
            )}
          </div>
        </div>
      )}

      <form onSubmit={chamar} noValidate>
        <Cartao titulo="Para quem é a entrega">
          <div className="grade">
            <Campo rotulo="Nome do cliente" valor={form.cliente} aoMudar={mudar('cliente')} largura="metade" erro={erroDe('cliente')} />
            <Campo rotulo="Celular do cliente" tipo="tel" valor={form.celular} aoMudar={mudar('celular')} mascara={mascararTelefone} largura="metade" erro={erroDe('celular')} />
            <Campo rotulo="CEP" valor={form.cep} aoMudar={mudar('cep')} mascara={mascararCEP} numerico largura="terco" erro={erroDe('cep')} dica={cepStatus || undefined} />
            <Campo rotulo="Rua" valor={form.logradouro} aoMudar={mudar('logradouro')} largura="metade" erro={erroDe('logradouro')} />
            <Campo rotulo="Número" valor={form.numero} aoMudar={mudar('numero')} largura="terco" erro={erroDe('numero')} />
            <Campo rotulo="Complemento" valor={form.complemento} aoMudar={mudar('complemento')} largura="metade" />
            <Campo rotulo="Bairro" valor={form.bairro} aoMudar={mudar('bairro')} largura="metade" erro={erroDe('bairro')} />
            <Campo rotulo="Cidade" valor={form.cidade} aoMudar={mudar('cidade')} largura="metade" erro={erroDe('cidade')} />
            <Campo rotulo="UF" valor={form.uf} aoMudar={(v) => mudar('uf')(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2))} largura="terco" erro={erroDe('uf')} />
            <Campo
              rotulo="Distância da rota (km)"
              valor={form.distanciaKm}
              aoMudar={(v) => mudar('distanciaKm')(v.replace(/[^0-9,]/g, '').slice(0, 5))}
              numerico
              placeholder="Ex.: 3,5"
              largura="terco"
              dica="Por enquanto digitada. Na fase do backend é calculada pelo Google Maps."
              erro={erroDe('distanciaKm')}
            />
            <Campo
              rotulo="Observação para o entregador (opcional)"
              valor={form.observacao}
              aoMudar={mudar('observacao')}
              placeholder="Ex.: pacote frágil, interfone 12"
              erro={erroDe('observacao')}
            />
          </div>
        </Cartao>

        <Cartao titulo="Cotação">
          {temDistancia ? (
            <>
              <p style={{ fontSize: 22, margin: '0 0 6px' }}>
                <strong>{formatarReais(taxa)}</strong> <span className="suave pequeno">por {formatarDistancia(km * 1000)}</span>
              </p>
              <p className="pequeno suave" style={{ margin: 0 }}>
                Se nenhum entregador aceitar, a oferta sobe a cada rodada até no máximo{' '}
                <strong>{formatarReais(plano[plano.length - 1].valorCentavos)}</strong>. Você paga o valor da rodada em que
                alguém aceitar. A cobrança da loja entra na fase do backend.
              </p>
            </>
          ) : (
            <p className="suave">Informe a distância para ver o valor.</p>
          )}
          <div className="acoes" style={{ marginTop: 14 }}>
            <button className="botao" type="submit" disabled={!painel.loja?.aberta}>
              Chamar entregador
            </button>
            {!painel.loja?.aberta && <span className="pequeno suave">Abra a loja na tela de Pedidos para chamar entregadores.</span>}
          </div>
        </Cartao>
      </form>

      <Cartao titulo="Entregas avulsas">
        {avulsas.length === 0 ? (
          <p className="suave">Nenhuma entrega avulsa ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nº</th>
                <th>Cliente</th>
                <th>Situação</th>
                <th className="num">Valor</th>
              </tr>
            </thead>
            <tbody>
              {avulsas.map((p) => (
                <tr key={p.id}>
                  <td>{p.numero}</td>
                  <td>
                    {p.cliente}
                    <div className="pequeno suave">
                      {p.avulsa!.endereco.logradouro}, {p.avulsa!.endereco.numero} · {p.bairro}
                    </div>
                  </td>
                  <td>
                    <span className="etiqueta">{INFO_STATUS[p.status].rotulo}</span>
                    {MODO_DESENVOLVIMENTO && !['ENTREGUE', 'CANCELADO'].includes(p.status) && (
                      <button className="botao dev pequeno" style={{ marginLeft: 8 }} type="button" onClick={() => painel.avancarEntregaDeTeste(p.id)}>
                        Avançar (teste)
                      </button>
                    )}
                  </td>
                  <td className="num">{formatarReais(p.taxaEntregaCentavos + p.acrescimoCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Cartao>
    </>
  );
}
