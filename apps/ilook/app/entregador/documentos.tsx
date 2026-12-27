import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { cores, fonte, raio } from '@ilook/ui';
import { mensagemDeErro, documentosEntregador, enviarDocumentoEntregador } from '../../src/api';
import { escolherFoto, FORMATOS, SemPermissao, temCamera, type FotoEscolhida } from '../../src/fotos';
import { Botao } from '../../src/componentes/Botao';
import { useSessao } from '../../src/estado/sessao';

type Tipo = 'IDENTIDADE_FRENTE'|'IDENTIDADE_VERSO'|'SELFIE'|'COMPROVANTE_ENDERECO'|'CNH_FRENTE'|'CRLV'|'CURSO_MOTOFRETE';
type Doc = { tipo: Tipo; situacao: 'EM_ANALISE'|'APROVADO'|'CORRECAO'; motivo: string|null };
const ROTULOS: Record<Tipo,string> = {
  IDENTIDADE_FRENTE:'Documento de identidade — frente', IDENTIDADE_VERSO:'Documento de identidade — verso',
  SELFIE:'Selfie para revisão manual', COMPROVANTE_ENDERECO:'Comprovante de endereço', CNH_FRENTE:'CNH — frente',
  CRLV:'Documento do veículo (CRLV)', CURSO_MOTOFRETE:'Certificado do curso de motofrete',
};

export default function DocumentosEntregador() {
  const { usuario } = useSessao();
  const [docs,setDocs] = useState<Doc[]>([]);
  const [fotos,setFotos] = useState<Partial<Record<Tipo,FotoEscolhida>>>({});
  const [erro,setErro] = useState('');
  const [ocupado,setOcupado] = useState(false);
  const [carregando,setCarregando] = useState(true);
  const lista: Tipo[] = useMemo(() => {
    const veiculo = usuario?.entregador?.veiculo;
    const base: Tipo[] = ['IDENTIDADE_FRENTE','IDENTIDADE_VERSO','SELFIE','COMPROVANTE_ENDERECO'];
    if (veiculo === 'MOTO' || veiculo === 'CARRO') base.push('CNH_FRENTE','CRLV');
    if (veiculo === 'MOTO') base.push('CURSO_MOTOFRETE');
    return base;
  },[usuario?.entregador?.veiculo]);
  const atualizar = useCallback(async () => {
    try { setDocs(await documentosEntregador() as Doc[]); } catch (e) { setErro(mensagemDeErro(e)); }
    finally { setCarregando(false); }
  },[]);
  useEffect(() => { void atualizar(); },[atualizar]);
  if (!usuario) return <Redirect href="/entrar" />;
  if (!usuario.entregador) return <Redirect href="/entregador/cadastro" />;

  async function selecionar(tipo: Tipo, origem: 'camera'|'galeria') {
    setErro('');
    try {
      const foto = await escolherFoto(origem, FORMATOS.documento);
      if (foto) setFotos((f) => ({ ...f, [tipo]: foto }));
    } catch (e) { setErro(e instanceof SemPermissao ? e.message : mensagemDeErro(e)); }
  }
  function perguntar(tipo: Tipo) {
    if (!temCamera) return void selecionar(tipo,'galeria');
    Alert.alert(ROTULOS[tipo], 'Use uma imagem nítida, sem cortes e com boa iluminação.', [
      { text:'Tirar foto', onPress:() => void selecionar(tipo,'camera') },
      { text:'Escolher da galeria', onPress:() => void selecionar(tipo,'galeria') },
      { text:'Cancelar', style:'cancel' },
    ]);
  }
  const pendentes = lista.filter((tipo) => docs.find((d) => d.tipo === tipo)?.situacao !== 'APROVADO');
  async function enviar() {
    setErro('');
    const faltando = pendentes.filter((tipo) => !fotos[tipo]);
    if (faltando.length) return setErro(`Escolha as imagens: ${faltando.map((t) => ROTULOS[t]).join(', ')}.`);
    setOcupado(true);
    try {
      for (const tipo of pendentes) {
        const foto = fotos[tipo]!;
        await enviarDocumentoEntregador(tipo,'image/jpeg',foto.base64);
      }
      await atualizar();
      setFotos({});
      router.replace('/entregador');
    } catch (e) { setErro(mensagemDeErro(e)); }
    finally { setOcupado(false); }
  }

  return (
    <ScrollView style={{ flex:1,backgroundColor:cores.branco }} contentContainerStyle={s.container}>
      <Text style={s.titulo}>Envie seus documentos</Text>
      <Text style={s.sub}>A equipe fará uma revisão manual. As imagens ficam protegidas no backend; não usamos reconhecimento facial automático.</Text>
      {lista.map((tipo) => {
        const atual = docs.find((d) => d.tipo === tipo);
        const foto = fotos[tipo];
        return <View key={tipo} style={s.card}>
          <View style={{flex:1}}>
            <Text style={s.nome}>{ROTULOS[tipo]}</Text>
            <Text style={[s.estado, atual?.situacao === 'APROVADO' ? s.aprovado : atual?.situacao === 'CORRECAO' ? s.corrigir : null]}>
              {atual?.situacao === 'APROVADO' ? 'Aprovado' : atual?.situacao === 'CORRECAO' ? `Precisa corrigir: ${atual.motivo ?? 'envie uma nova foto'}` : atual ? 'Em análise' : 'Ainda não enviado'}
            </Text>
          </View>
          {foto && <Image source={{uri:foto.uri}} style={s.preview} resizeMode="contain" />}
          <Botao titulo={foto ? 'Trocar imagem' : atual?.situacao === 'CORRECAO' ? 'Corrigir' : 'Enviar foto'} variante="secundario" aoTocar={() => perguntar(tipo)} />
        </View>;
      })}
      {!!erro && <Text style={s.erro}>{erro}</Text>}
      <Text style={s.nota}>{carregando ? 'Conferindo documentos enviados…' : 'Se todos já estiverem aprovados, você pode voltar. Corridas só aparecem depois da aprovação cadastral.'}</Text>
      {pendentes.length > 0 && <Botao titulo="Enviar para análise" aoTocar={enviar} carregando={ocupado} />}
      <Botao titulo="Voltar para o início" variante="secundario" aoTocar={() => router.replace('/entregador')} />
    </ScrollView>
  );
}

const s = StyleSheet.create({ container:{padding:18,gap:12},titulo:{fontSize:fonte.titulo,fontWeight:'800',color:cores.azulEscuro},sub:{color:cores.textoSuave,lineHeight:21},card:{backgroundColor:cores.fundoSecundario,borderRadius:raio.md,padding:12,gap:8,borderWidth:1,borderColor:cores.borda},nome:{fontWeight:'700',color:cores.texto},estado:{fontSize:fonte.pequena+1,color:cores.textoSuave,marginTop:3},aprovado:{color:cores.sucesso},corrigir:{color:cores.erro},preview:{width:92,height:92,borderRadius:10,alignSelf:'center'},nota:{color:cores.textoSuave,fontSize:fonte.pequena+1,lineHeight:18},erro:{color:cores.erro} });
