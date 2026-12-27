import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { conectarPGlite } from '../src/banco';
import { migrar } from '../src/banco/migrar';
import { lerConfig } from '../src/config';
import { prepararCofre, cifrar, decifrar } from '../src/cofre';

test('ensaio local • restaura cópia a frio, lê dado sintético e não reaplica scripts',async t=>{
  const pasta=await mkdtemp(join(tmpdir(),'ilook-restore-test-'));
  t.after(()=>rm(pasta,{recursive:true,force:true}));
  prepararCofre(lerConfig({NODE_ENV:'test'}));
  const original=join(pasta,'original'), copia=join(pasta,'restaurado');
  const banco=await conectarPGlite(original);
  try {
    const nomes=await migrar(banco);
    assert.ok(nomes.includes('021_rewards.sql'));
    await banco.executar('create table controle_restauracao(id int primary key, teste text not null)');
    await banco.query('insert into controle_restauracao values (1,$1)',[cifrar('controle-sintetico')]);
    t.diagnostic('Scripts aplicados na origem: '+nomes.length);
  } finally { await banco.fechar(); }
  await cp(original,copia,{recursive:true,errorOnExist:true,force:false});
  const restaurado=await conectarPGlite(copia);
  try {
    assert.deepEqual(await migrar(restaurado),[]);
    const [dado]=await restaurado.query('select teste from controle_restauracao where id=1');
    assert.equal(decifrar(dado.teste),'controle-sintetico');
    await assert.rejects(restaurado.executar("insert into controle_restauracao values(1,'duplicado')"),{code:'23505'});
  } finally { await restaurado.fechar(); }
});
