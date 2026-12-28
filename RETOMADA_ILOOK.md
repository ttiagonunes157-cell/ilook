# Retomada da Missão iLook

- **Data:** 28/12/2026
- **Raiz:** `C:\Users\ttiag\Documents\ClaudeWorkspace\ilook`
- **Branch local e remota:** `missao/v5-operacao-divinopolis-20261227` (commits `902ebd0` → `94e647f` → `a08e111` no GitHub; `main` preservada em `d974f9a`)
- **APKs Android de Homologação (`preview`):** `C:\Users\ttiag\Documents\ClaudeWorkspace\apks-v5-homologacao\`
  - `iLook-V5-Homologacao.apk` (`com.ilook.app` — EAS Build `a05dbb65-58ac-40f8-89bd-40ac3b84b1a5`)
  - `iLook-Entregador-V5-Homologacao.apk` (`com.ilook.entregador` — EAS Build `7459a36a-5ca2-4f46-8378-bdf70c18bc3b`)
  - Cartão com QR Codes: `docs/INSTALAR_APKS_ILOOK_V5.html`
- **Roteiro de testes nos celulares:** `docs/ROTEIRO_TESTE_CELULAR_V5.md`
- **Estúdio Sonoro interativo offline:** `docs/ILOOK_SOUND_STUDIO.html` (100% autônomo com áudios embutidos)
- **Pacote de Identidade Sonora V5:** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Identidade-Sonora-V5.zip` (12 propostas com voz natural Kokoro-82M + 34 eventos em WAV 48 kHz originais e M4A otimizados + `ILOOK_SOUND_STUDIO.html`)
- **Pacote completo V5 saneado (sem credenciais):** `C:\Users\ttiag\Documents\ClaudeWorkspace\iLook-Projeto-Completo-V5.zip`

## Estado comprovado em 28/12/2026

### 1. Identidade Sonora Completa (12 Propostas + 34 Eventos + Voz Natural) ✅
- **12 propostas de assinatura sonora** em Ré Maior 9 (`Dmaj9`), com avaliação individual em `docs/identidade-sonora.md` e comparação ao vivo no `docs/ILOOK_SOUND_STUDIO.html`.
- **Voz natural sem timbre robótico:** versões faladas (*"Ai-Lúk!"* e *"I-Lúk!"*) produzidas com o modelo neural open-source **Kokoro-82M (Apache-2.0)** (*Heart* e *Bella*) + equalização de estúdio e ducking musical.
- **Assinatura provisória ativa:** **`04 · Versão B — Premium Minimalista`** (mantida nos APKs enquanto ocorrem os testes nos celulares).
- **34 eventos sonoros exclusivos** integrados e empacotados nos dois APKs (Cliente 15 · Lojista 9 · Entregador 9 · Admin 1), com motor unificado (`apps/ilook/src/sons/index.ts`: anti-sobreposição, debounce, vibração sincronizada e respeito ao modo silencioso).
- **Acesso ao Estúdio Sonoro (`/dev-sons`) nos APKs de homologação:** liberado via `EXPO_PUBLIC_STUDIO_SONS="1"` no perfil `preview` (acessível em `Perfil → Estúdio Sonoro (Homologação)`, `Sons e vibração` e na tela inicial do Entregador) e **estritamente bloqueado em `teste-fechado` e `production`** (`EXPO_PUBLIC_STUDIO_SONS="0"`, validado em `scripts/config-android.test.mjs`).

### 2. APKs Android (`preview`) + Firebase Cloud Messaging (FCM) ✅ / 🟡
- **Firebase Cloud Messaging (plano Spark gratuito — US$ 0/mês, sem faturamento, sem Analytics):** configurado no projeto Google Cloud `gifted-torus-518319-k8` (`iLook Homologacao`), API FCM V1 **Ativada** (`Sender ID: 782801528627`), apps `com.ilook.app` e `com.ilook.entregador` registrados e `GOOGLE_SERVICES_JSON` enviado ao ambiente `preview` dos dois projetos EAS.
- **Dois APKs Android gerados (`FINISHED`) com as keystores originais preservadas:**
  - `com.ilook.app`: https://expo.dev/artifacts/eas/EZ75T298D6xRJHJnym-hiwP_NefyMmkLxmfB9tvPZyk.apk
  - `com.ilook.entregador`: https://expo.dev/artifacts/eas/m9yaoSnsIDtnZrHKIopemlnzTPzOOcwudKP1Lm68gvU.apk
- **Observação Google Maps:** como o faturamento do GCP segue desligado por diretriz do titular, os APKs `preview` usam o modo seguro `EXPO_PUBLIC_PERMITIR_PREVIEW_SEM_MAPS=1` (o app não quebra sem a chave do Maps SDK, o GPS em segundo plano funciona integralmente e os botões de rota abrem o Google Maps). `teste-fechado` e `production` continuam exigindo `GOOGLE_MAPS_ANDROID_API_KEY`.
- **Pendência única para push remoto com app fechado/minimizado (FCM V1 no servidor do Expo):** o navegador abriu a conta `@tiagosx` (que não é dona de `@ilook`). Basta o Tiago sair de `tiagosx` e fazer login na conta dona de `@ilook` (`tigastiago`) no Expo para vincular o arquivo `fcm-v1-service-account.json` (já baixado localmente fora do Git) em **Credentials → Android → Service Credentials → FCM V1 service account key** dos dois projetos (sem precisar recompilar os APKs).

### 3. Render — Homologação (`ilook-api-staging.onrender.com`) ✅
- **Deploy Live:** `dep-dcp4omsipgvc739j1f50` (commit `a08e111`, roteamento inteligente dos 6 canais Android de som personalizado em `apps/api/src/avisos/push.ts`, migrações `001`–`025` aplicadas no PostgreSQL 18.7).
- **Validação `verificar-staging.mjs`:** **7/7 verde (`aprovado: true`, exit 0)**.
- **Parâmetros do piloto preservados:** `TAXA_PAGAMENTO_ONLINE_BPS=0`, `SAQUES_PIX_HABILITADOS=0`, `REPASSES_AUTOMATICOS_HABILITADOS=0`, SLA 2/5/10 min, cancelamento automático desligado.
- **Lembrete de infra:** `ilook-staging-db` (Free) **expira em 11/01/2027** (usar `docs/backup-postgres-render.md`); produção isolada aguarda autorização futura.

### 4. Mercado Pago & Play Store (Aguardando validação nos celulares) 🟡
- **Mercado Pago (`App Ilook`, `6383937943196760`):** webhook de homologação ativo; produção e OAuth/Split 1:1 aguardam decisão após validação nos celulares (alerta de margem mantido: Pix 0,99% vs Cartão 4,98% Na hora).
- **Google Play Console:** publicação intencionalmente pausada nesta etapa conforme instrução do titular (testar primeiro os dois APKs nos celulares).
