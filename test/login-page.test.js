import test from 'node:test';
import assert from 'node:assert/strict';
import { loginPage } from '../login-page.js';

test('tela de acesso apresenta login, cadastro e recuperação de senha reais', () => {
  const html = loginPage();
  assert.match(html, /id="panel-login"/);
  assert.match(html, /id="panel-register"/);
  assert.match(html, /id="panel-forgot"/);
  assert.match(html, /id="panel-reset"/);
  assert.match(html, /type="email"/);
  assert.match(html, /type="password"/);
  assert.match(html, /\/api\/auth\/login/);
  assert.match(html, /\/api\/auth\/register/);
  assert.match(html, /\/api\/auth\/forgot/);
  assert.match(html, /\/api\/auth\/reset/);
  assert.match(html, /assets\/endurance-hero\.svg/);
  assert.match(html, /Triatlo/);
  assert.match(html, /HYROX/);
  assert.match(html, /Corrida/);
});
