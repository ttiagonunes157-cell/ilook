/**
 * DADOS FICTÍCIOS — só para desenvolvimento.
 * Nenhuma destas lojas existe. Na fase do backend, tudo vem do cadastro real das lojas.
 */
import type { Loja, Produto } from '../api/tipos';

export const LOJAS: Loja[] = [
  {
    id: 'l1',
    nome: 'Moda Exemplo',
    categoria: 'Moda',
    descricao: 'Roupas femininas e masculinas (loja fictícia).',
    bairro: 'Centro',
    distanciaMetros: 1200,
    aberta: true,
    tempoMinutos: [30, 45],
    cor: '#1565F0',
  },
  {
    id: 'l2',
    nome: 'Pet Exemplo',
    categoria: 'Pet',
    descricao: 'Ração, petiscos e acessórios (loja fictícia).',
    bairro: 'Bom Pastor',
    distanciaMetros: 3400,
    aberta: true,
    tempoMinutos: [35, 50],
    cor: '#12A150',
  },
  {
    id: 'l3',
    nome: 'Ótica Exemplo',
    categoria: 'Ótica',
    descricao: 'Óculos de sol e acessórios (loja fictícia).',
    bairro: 'Centro',
    distanciaMetros: 900,
    aberta: true,
    tempoMinutos: [25, 40],
    cor: '#0B3FA8',
  },
  {
    id: 'l4',
    nome: 'Calçados Exemplo',
    categoria: 'Calçados',
    descricao: 'Tênis, sandálias e chinelos (loja fictícia).',
    bairro: 'Sidil',
    distanciaMetros: 5200,
    aberta: false,
    tempoMinutos: [40, 60],
    cor: '#E8A317',
  },
  {
    id: 'l5',
    nome: 'Presentes Exemplo',
    categoria: 'Presentes',
    descricao: 'Presentes, papelaria e decoração (loja fictícia).',
    bairro: 'Esplanada',
    distanciaMetros: 2600,
    aberta: true,
    tempoMinutos: [30, 45],
    cor: '#D93025',
  },
];

export const PRODUTOS: Produto[] = [
  { id: 'p1', lojaId: 'l1', nome: 'Camiseta básica', descricao: 'Algodão, várias cores.', precoCentavos: 4990, disponivel: true, variacoes: ['P', 'M', 'G', 'GG'] },
  { id: 'p2', lojaId: 'l1', nome: 'Calça jeans', descricao: 'Modelagem reta.', precoCentavos: 12990, disponivel: true, variacoes: ['38', '40', '42', '44'] },
  { id: 'p3', lojaId: 'l1', nome: 'Boné', descricao: 'Ajustável.', precoCentavos: 3990, disponivel: false },
  { id: 'p4', lojaId: 'l2', nome: 'Ração 3 kg', descricao: 'Para cães adultos.', precoCentavos: 6990, disponivel: true },
  { id: 'p5', lojaId: 'l2', nome: 'Petisco 500 g', descricao: 'Sabor carne.', precoCentavos: 1890, disponivel: true },
  { id: 'p6', lojaId: 'l2', nome: 'Coleira', descricao: 'Nylon reforçado.', precoCentavos: 2990, disponivel: true, variacoes: ['P', 'M', 'G'] },
  { id: 'p7', lojaId: 'l3', nome: 'Óculos de sol', descricao: 'Proteção UV400.', precoCentavos: 15990, disponivel: true },
  { id: 'p8', lojaId: 'l3', nome: 'Kit limpeza de lentes', descricao: 'Spray e flanela.', precoCentavos: 2490, disponivel: true },
  { id: 'p9', lojaId: 'l4', nome: 'Tênis de corrida', descricao: 'Leve e confortável.', precoCentavos: 21990, disponivel: true, variacoes: ['37', '38', '39', '40', '41', '42'] },
  { id: 'p10', lojaId: 'l4', nome: 'Chinelo', descricao: 'Borracha macia.', precoCentavos: 2990, disponivel: true, variacoes: ['35/36', '37/38', '39/40', '41/42'] },
  { id: 'p11', lojaId: 'l5', nome: 'Caneca', descricao: 'Porcelana, 300 ml.', precoCentavos: 3490, disponivel: true },
  { id: 'p12', lojaId: 'l5', nome: 'Caderno', descricao: 'Capa dura, 96 folhas.', precoCentavos: 2790, disponivel: true },
];
