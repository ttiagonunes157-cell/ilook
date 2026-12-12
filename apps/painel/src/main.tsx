import { createRoot } from 'react-dom/client';
import { App } from './App';
import { PainelProvider } from './dados';
import './estilo.css';

createRoot(document.getElementById('raiz')!).render(
  <PainelProvider>
    <App />
  </PainelProvider>,
);
