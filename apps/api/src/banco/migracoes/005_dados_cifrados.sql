-- Dados pessoais e bancários passam a ficar CIFRADOS (AES-256-GCM, chave fora do banco).
-- Logo depois desta migração, o servidor cifra os dados que já existiam (cifrar-antigos.ts).
-- CPF e documento ganham um "índice cego" (HMAC) para continuar únicos sem ficarem legíveis.
alter table usuarios alter column nascimento type text using nascimento::text;
alter table usuarios add column if not exists cpf_indice text;
create unique index if not exists usuarios_cpf_indice on usuarios (cpf_indice);
alter table lojas add column if not exists documento_indice text;
create unique index if not exists lojas_documento_indice on lojas (documento_indice);

-- Código de entrega: tentativas erradas. Depois de 5, trava e o suporte resolve.
alter table pedidos add column if not exists tentativas_codigo integer not null default 0;
