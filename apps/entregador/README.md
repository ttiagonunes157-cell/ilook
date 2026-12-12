# iLook Entregador

Aplicativo Expo independente para Android/iOS. Usa a sessão, API, validações, termos e design system compartilhados com `apps/ilook`; não mantém uma cópia local das regras de negócio nem usa pedidos fictícios.

```powershell
npm install
npm run android
```

Configure `EXPO_PUBLIC_API_URL` para a URL HTTPS da API publicada (ou o IP local da máquina de desenvolvimento). A API e o banco permanecem compartilhados com o marketplace.

As telas de corrida e cadastro são compartilhadas por módulos com o app principal; a navegação e o identificador instalado são próprios do entregador.
