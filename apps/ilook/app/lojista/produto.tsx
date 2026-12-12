import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { lerReais, mascararDinheiro } from '@ilook/shared';
import { cores, fonte, raio } from '@ilook/ui';
import {
  atualizarProduto,
  criarProduto,
  enviarFotoProduto,
  mensagemDeErro,
  meusProdutos,
  removerFotoProduto,
  removerProduto,
} from '../../src/api';
import { Botao } from '../../src/componentes/Botao';
import { Campo } from '../../src/componentes/Campo';
import { Confirmacao } from '../../src/componentes/Confirmacao';
import { SeletorFoto } from '../../src/componentes/Foto';
import { FORMATOS, type FotoEscolhida } from '../../src/fotos';

/** Criar ou editar um produto da loja. */
export default function EditarProduto() {
  const params = useLocalSearchParams<{ id?: string }>();
  // Produto novo: se a foto falhar depois de salvo, a tela continua como edição dele.
  const [idCriado, setIdCriado] = useState<string>();
  const id = params.id ?? idCriado;
  const [fotoUrl, setFotoUrl] = useState<string | null>(null);
  const [fotoNova, setFotoNova] = useState<FotoEscolhida | null>(null);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [preco, setPreco] = useState('');
  const [variacoes, setVariacoes] = useState('');
  const [codigo, setCodigo] = useState('');
  const [disponivel, setDisponivel] = useState(true);
  const [estoqueControlado,setEstoqueControlado]=useState(false);
  const [estoque,setEstoque]=useState('0');
  const [estoqueVariacoes,setEstoqueVariacoes]=useState('');
  const [pesoGramas,setPesoGramas]=useState('');
  const [alturaCm,setAlturaCm]=useState('');
  const [larguraCm,setLarguraCm]=useState('');
  const [comprimentoCm,setComprimentoCm]=useState('');
  const [mostrarErros, setMostrarErros] = useState(false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [remover, setRemover] = useState(false);

  useEffect(() => {
    if (!id || idCriado) return;
    meusProdutos().then((ps) => {
      const p = ps.find((x) => x.id === id);
      if (!p) return setErro('Produto não encontrado.');
      setNome(p.nome);
      setDescricao(p.descricao);
      setPreco(mascararDinheiro(String(p.precoCentavos)));
      setVariacoes(p.variacoes.join(', '));
      setCodigo(p.codigo ?? '');
      setDisponivel(p.disponivel);
      setEstoqueControlado(!!p.estoqueControlado);
      setEstoque(String(p.estoque ?? 0));
      setEstoqueVariacoes(Object.entries(p.estoqueVariacoes ?? {}).map(([k,v])=>`${k}:${v}`).join(', '));
      setPesoGramas(p.pesoGramas == null ? '' : String(p.pesoGramas));
      setAlturaCm(p.alturaCm == null ? '' : String(p.alturaCm));
      setLarguraCm(p.larguraCm == null ? '' : String(p.larguraCm));
      setComprimentoCm(p.comprimentoCm == null ? '' : String(p.comprimentoCm));
      setFotoUrl(p.fotoUrl);
    }, (e) => setErro(mensagemDeErro(e)));
  }, [id, idCriado]);

  /** Editando: envia na hora. Produto novo: guarda e envia depois de salvar. */
  async function escolherFoto(foto: FotoEscolhida) {
    if (!id) return setFotoNova(foto);
    const p = await enviarFotoProduto(id, foto.base64);
    setFotoUrl(p.fotoUrl);
  }
  async function tirarFoto() {
    if (!id) return setFotoNova(null);
    const p = await removerFotoProduto(id);
    setFotoUrl(p.fotoUrl);
  }

  const centavos = lerReais(preco);
  const erroNome = nome.trim().length < 2 ? 'Informe o nome do produto.' : undefined;
  const erroPreco = !centavos ? 'Informe o preço. Ex.: 49,90' : undefined;

  async function salvar() {
    setMostrarErros(true);
    setErro('');
    if (erroNome || erroPreco) return;
    setSalvando(true);
    const mapaEstoque = Object.fromEntries(estoqueVariacoes.split(',').map((x)=>x.trim()).filter(Boolean).map((x)=>{
      const [chave,...qtd]=x.split(':'); return [chave.trim(),Number(qtd.join(':').trim())];
    }));
    const dados = {
      nome: nome.trim(),
      descricao: descricao.trim(),
      precoCentavos: centavos!,
      disponivel,
      variacoes: variacoes.split(',').map((v) => v.trim()).filter(Boolean),
      codigo: codigo.trim(),
      estoqueControlado,
      estoque: estoqueControlado && !Object.keys(mapaEstoque).length ? Number(estoque) : null,
      estoqueVariacoes: estoqueControlado ? mapaEstoque : {},
      pesoGramas: pesoGramas.trim() ? Number(pesoGramas.replace(',', '.')) : null,
      alturaCm: alturaCm.trim() ? Number(alturaCm.replace(',', '.')) : null,
      larguraCm: larguraCm.trim() ? Number(larguraCm.replace(',', '.')) : null,
      comprimentoCm: comprimentoCm.trim() ? Number(comprimentoCm.replace(',', '.')) : null,
    };
    try {
      if (id) {
        await atualizarProduto(id, dados);
      } else {
        const criado = await criarProduto(dados);
        if (fotoNova) {
          try {
            await enviarFotoProduto(criado.id, fotoNova.base64);
          } catch (e) {
            setIdCriado(criado.id);
            setFotoNova(null);
            setErro(`Produto adicionado, mas a foto não foi enviada: ${mensagemDeErro(e)} Escolha a foto de novo.`);
            return;
          }
        }
      }
      router.back();
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.branco }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: id ? 'Editar produto' : 'Novo produto' }} />
      <SeletorFoto
        titulo="Foto do produto"
        dica="Foto quadrada, com fundo claro e o produto no centro. Use o mesmo padrão em todas."
        caminho={fotoUrl}
        uriLocal={fotoNova?.uri}
        formato={FORMATOS.produto}
        aoEscolher={escolherFoto}
        aoRemover={tirarFoto}
      />
      <Campo rotulo="Nome" valor={nome} aoMudar={setNome} palavras erro={mostrarErros ? erroNome : undefined} />
      <Campo rotulo="Preço (R$)" valor={preco} aoMudar={setPreco} mascara={mascararDinheiro} teclado="number-pad" placeholder="0,00" erro={mostrarErros ? erroPreco : undefined} />
      <Campo rotulo="Descrição (opcional)" valor={descricao} aoMudar={(v) => setDescricao(v.slice(0, 200))} />
      <Campo
        rotulo="Código (opcional)"
        valor={codigo}
        aoMudar={(v) => setCodigo(v.slice(0, 40))}
        maiusculas
        placeholder="Ex.: CAM-001"
        dica="O código do seu sistema (SKU). Serve para importar pela planilha e mandar fotos em lote pelo nome do arquivo."
      />
      <Campo rotulo="Opções, separadas por vírgula (opcional)" valor={variacoes} aoMudar={setVariacoes} placeholder="P, M, G" dica="Tamanhos ou cores. O cliente escolhe uma." />
      <View style={{ marginVertical: 4 }}><Text style={{ color: cores.texto, fontWeight: '800', marginBottom: 4 }}>Embalagem para frete nacional</Text><Text style={{ color: cores.textoSuave, marginBottom: 8 }}>Obrigatório para consultar Correios e outras transportadoras. Informe o pacote pronto, em centímetros e gramas.</Text></View>
      <Campo rotulo="Peso embalado (g)" valor={pesoGramas} aoMudar={(v)=>setPesoGramas(v.replace(/[^\d]/g,'').slice(0,6))} teclado="number-pad" placeholder="Ex.: 500" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Campo rotulo="Altura (cm)" valor={alturaCm} aoMudar={(v)=>setAlturaCm(v.replace(/[^\d,\.]/g,'').slice(0,6))} teclado="decimal-pad" placeholder="Ex.: 8" /></View>
        <View style={{ flex: 1 }}><Campo rotulo="Largura (cm)" valor={larguraCm} aoMudar={(v)=>setLarguraCm(v.replace(/[^\d,\.]/g,'').slice(0,6))} teclado="decimal-pad" placeholder="Ex.: 25" /></View>
        <View style={{ flex: 1 }}><Campo rotulo="Comprimento (cm)" valor={comprimentoCm} aoMudar={(v)=>setComprimentoCm(v.replace(/[^\d,\.]/g,'').slice(0,6))} teclado="decimal-pad" placeholder="Ex.: 30" /></View>
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: estoqueControlado }} onPress={() => setEstoqueControlado(!estoqueControlado)} style={estilos.checkLinha}>
        <View style={[estilos.check, estoqueControlado && estilos.checkAtivo]}>{estoqueControlado && <Text style={{ color: cores.branco, fontWeight: '800' }}>✓</Text>}</View>
        <Text style={{ color: cores.texto, fontSize: fonte.normal }}>Controlar estoque e pausar quando acabar</Text>
      </Pressable>
      {estoqueControlado && <>
        <Campo rotulo="Quantidade total" valor={estoque} aoMudar={(v)=>setEstoque(v.replace(/\D/g,'').slice(0,7))} teclado="number-pad" dica="Use quando não controlar por tamanho ou cor." />
        <Campo rotulo="Estoque por opção (opcional)" valor={estoqueVariacoes} aoMudar={setEstoqueVariacoes} placeholder="P: 4, M: 2, G: 0" dica="Quando informado, cada opção tem seu saldo. Uma opção zerada não poderá ser comprada." />
      </>}
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: disponivel }} onPress={() => setDisponivel(!disponivel)} style={estilos.checkLinha}>
        <View style={[estilos.check, disponivel && estilos.checkAtivo]}>{disponivel && <Text style={{ color: cores.branco, fontWeight: '800' }}>✓</Text>}</View>
        <Text style={{ color: cores.texto, fontSize: fonte.normal }}>Ativo (aparece para os clientes)</Text>
      </Pressable>
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
      <Botao titulo={id ? 'Salvar alterações' : 'Adicionar produto'} aoTocar={salvar} carregando={salvando} />
      {!!id && <Botao titulo="Remover produto" variante="texto" aoTocar={() => setRemover(true)} estilo={{ marginTop: 8 }} />}
      <Confirmacao
        visivel={remover}
        titulo="Remover este produto?"
        mensagem="Ele sai da loja. Se quiser só tirar do ar por um tempo, use Pausar."
        confirmar="Remover"
        perigo
        aoCancelar={() => setRemover(false)}
        aoConfirmar={async () => {
          setRemover(false);
          try {
            await removerProduto(id!);
            router.back();
          } catch (e) {
            setErro(mensagemDeErro(e));
          }
        }}
      />
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  erro: { color: cores.erro, marginBottom: 12 },
  checkLinha: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  check: { width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: cores.borda, alignItems: 'center', justifyContent: 'center' },
  checkAtivo: { backgroundColor: cores.azul, borderColor: cores.azul, borderRadius: raio.sm },
});
