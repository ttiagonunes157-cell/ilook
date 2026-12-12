import { StyleSheet, Text, View } from 'react-native';
import { Tocavel } from '../animacao';
import { router } from 'expo-router';
import { formatarReais } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import type { Loja } from '../api/tipos';
import { Etiqueta } from './AvisoDev';
import { Foto } from './Foto';

const PALETA = [cores.azul, cores.azulMedio, cores.azulEletrico];
export const corDaLoja = (id: string) => PALETA[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETA.length];

export function Inicial({ nome, cor, tamanho = 52 }: { nome: string; cor: string; tamanho?: number }) {
  return (
    <View style={[estilos.inicial, { backgroundColor: cor, width: tamanho, height: tamanho, borderRadius: tamanho / 4 }]}>
      <Text style={[estilos.letra, { fontSize: tamanho * 0.42 }]}>{nome.charAt(0)}</Text>
    </View>
  );
}

/** Logo da loja; sem logo, a inicial do nome numa cor fixa. */
export function LogoLoja({ loja, tamanho = 52 }: { loja: Pick<Loja, 'id' | 'nome' | 'logoUrl'>; tamanho?: number }) {
  if (!loja.logoUrl) return <Inicial nome={loja.nome} cor={corDaLoja(loja.id)} tamanho={tamanho} />;
  return (
    <Foto
      caminho={loja.logoUrl}
      rotulo={`Logo de ${loja.nome}`}
      estilo={{ width: tamanho, height: tamanho, borderRadius: tamanho / 4, borderWidth: 1, borderColor: cores.borda }}
    />
  );
}

export function CartaoLoja({ loja }: { loja: Loja }) {
  const abertaAgora = loja.abertaAgora ?? loja.aberta;
  return (
    <Tocavel
      accessibilityRole="button"
      accessibilityLabel={`Abrir ${loja.nome}`}
      onPress={() => router.push(`/loja/${loja.id}`)}
      escala={0.98}
      estilo={[estilos.cartao, !abertaAgora && { opacity: 0.6 }]}
      estiloPressionado={{ borderColor: cores.azulMedio }}
    >
      <LogoLoja loja={loja} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={estilos.nome}>{loja.nome}</Text>
        <Text style={estilos.info}>
          {loja.categoria} · {loja.entregaNaCidade === false ? `${loja.cidade}/${loja.uf ?? ''}` : loja.bairro}
        </Text>
        <Text style={estilos.info}>
          {loja.entregaNaCidade === false
            ? 'Envio para sua cidade ainda não disponível'
            : abertaAgora
            ? `${loja.tempoMinutos[0]}–${loja.tempoMinutos[1]} min · entrega ${loja.taxaEntregaAPartirDe ? 'a partir de ' : ''}${formatarReais(loja.taxaEntregaCentavos)}`
            : 'Fechada agora'}
        </Text>
        {loja.notaMedia ? <Text style={estilos.info}>★ {loja.notaMedia.toFixed(1)} · {loja.totalAvaliacoes ?? 0} avaliações</Text> : null}
        {loja.retiradaHabilitada && <Text style={estilos.info}>Retirada disponível</Text>}
        {loja.ficticia && <Etiqueta texto="Loja fictícia (teste)" />}
      </View>
    </Tocavel>
  );
}

const estilos = StyleSheet.create({
  cartao: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: cores.branco,
    borderRadius: raio.lg,
    padding: 12,
    marginHorizontal: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: cores.borda,
  },
  inicial: { alignItems: 'center', justifyContent: 'center' },
  letra: { color: cores.branco, fontWeight: '800' },
  nome: { fontSize: fonte.media, fontWeight: '700', color: cores.texto },
  info: { fontSize: fonte.pequena + 1, color: cores.textoSuave },
});
