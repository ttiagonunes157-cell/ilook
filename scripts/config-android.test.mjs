import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const staging = 'https://ilook-api-staging.onrender.com';
for (const [pasta, pacote] of [['ilook','com.ilook.app'],['entregador','com.ilook.entregador']]) {
  const gerar = require('../apps/'+pasta+'/app.config.js');
  const config = require('../apps/'+pasta+'/app.json').expo;
  const perfis = require('../apps/'+pasta+'/eas.json').build;
  test(pacote+' separa builds de teste e produção', t => {
    const anterior = process.env;
    t.after(() => { process.env = anterior; });
    process.env = { EAS_BUILD:'true', EAS_BUILD_PLATFORM:'android', EAS_BUILD_PROFILE:'teste-fechado',
      EXPO_PUBLIC_API_URL:staging };
    assert.equal(perfis.preview.env.EXPO_PUBLIC_API_URL,staging);
    assert.equal(perfis.preview.env.EXPO_PUBLIC_STUDIO_SONS,'1');
    assert.equal(perfis['teste-fechado'].extends,'preview');
    assert.equal(perfis['teste-fechado'].env.EXPO_PUBLIC_STUDIO_SONS,'0');
    assert.equal(perfis.production.env.EXPO_PUBLIC_STUDIO_SONS,'0');
    assert.equal(perfis['teste-fechado'].android.buildType,'app-bundle');
    assert.throws(() => gerar({config}),/GOOGLE_MAPS_ANDROID_API_KEY/);
    process.env.EAS_BUILD_PROFILE='preview';
    process.env.EXPO_PUBLIC_PERMITIR_PREVIEW_SEM_MAPS='1';
    assert.equal(gerar({config}).extra.mapsNativosConfigurados.android,false);
    process.env.EAS_BUILD_PROFILE='teste-fechado';
    process.env.EXPO_PUBLIC_PERMITIR_PREVIEW_SEM_MAPS='0';
    process.env.GOOGLE_MAPS_ANDROID_API_KEY='exemplo';
    process.env.GOOGLE_SERVICES_JSON='/tmp/cliente-android.json';
    const resultado = gerar({config});
    assert.equal(resultado.android.package,pacote);
    assert.equal(resultado.android.googleServicesFile,process.env.GOOGLE_SERVICES_JSON);
    assert.ok(resultado.android.blockedPermissions.includes('android.permission.SYSTEM_ALERT_WINDOW'));
    if(pasta==='entregador') {
      assert.ok(resultado.android.permissions.includes('android.permission.CAMERA'));
      assert.ok(resultado.android.blockedPermissions.includes('android.permission.RECORD_AUDIO'));
    }
    process.env.EXPO_PUBLIC_API_URL='https://api.exemplo.invalid';
    assert.throws(() => gerar({config}),/homologação/);
    process.env.EAS_BUILD_PROFILE='production';
    assert.equal(gerar({config}).android.package,pacote);
    for(const url of [staging, staging+'./', 'http://api.exemplo.invalid','https://127.0.0.2',
      'https://localhost','https://usr:senha@api.exemplo.invalid','https://api.exemplo.invalid/?teste=1']) {
      process.env.EXPO_PUBLIC_API_URL=url;
      assert.throws(() => gerar({config}));
    }
  });
}
