# Backup e Restauração do PostgreSQL no Render (antes de 11/01/2027)

## Contexto verificado em 27/12/2026
- Banco de homologação: `ilook-staging-db` (`dpg-dcen4pd9el5s73ba4tgg-a`), PostgreSQL `18.7`, plano **Free**.
- **Limitação do plano Free:** Point-in-Time Recovery e Export/Backups automáticos ficam desabilitados na interface do Render, e o banco expira em **11/01/2027**.
- **Regra obrigatória:** **nunca** perca ou troque `CHAVE_DADOS` — sem ela, dados cifrados (CPF, celular, chaves Pix, endereços) não podem ser decifrados após a restauração.

## Procedimento manual seguro com `pg_dump` (plano Free)
1. **Conectar temporariamente (somente seu IP):**
   - No painel do Render → `ilook-staging-db` → **Networking** → adicione temporariamente o seu IP público atual (`/32`) em *Access Control*.
2. **Gerar o backup lógico compactado (fora do Git, em pasta privada):**
   ```powershell
   # Requer PostgreSQL client (pg_dump 18+) instalado localmente.
   # Defina $env:RENDER_EXTERNAL_DATABASE_URL apenas na sessão atual (nunca salve no repositório).
   $arquivo = "C:\BackupsPrivados\ilook-staging-$(Get-Date -Format 'yyyyMMdd-HHmm').dump"
   pg_dump "$env:RENDER_EXTERNAL_DATABASE_URL" --format=custom --no-owner --no-privileges --file="$arquivo"
   ```
3. **Fechar imediatamente o acesso externo:**
   - Remova o IP em **Networking** no Render (voltando para `0 IP ranges allowed`).
4. **Validar a restauração em banco isolado (obrigatório antes de confiar no backup):**
   ```powershell
   # Crie um banco descartável local (ou container Postgres 18 isolado) e restaure:
   pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$env:LOCAL_RESTORE_TEST_URL" "$arquivo"
   ```
   - Em seguida, aponte uma instância local de leitura com a **mesma `CHAVE_DADOS`** e confirme contagem de tabelas, migrações aplicadas (`001` a `025`) e decifração de um registro sintético.
5. **Validação automatizada local já comprovada:**
   - `apps/api/test/restauracao-local.ts` executa cópia a frio do banco PGlite, sobe nova instância com a mesma `CHAVE_DADOS`, valida leitura de registros cifrados e garante que nenhuma das 26 migrações (`001` a `025`, com duas `016_*`) é reaplicada.

## Recomendação para Produção
- **Nunca** usar banco Free em produção (expira em 30 dias e não possui backup automático).
- Contratar banco PostgreSQL gerenciado com **backups automáticos diários + PITR** (ex.: Render Starter/Basic ou provedor equivalente) somente após autorização expressa do titular.
