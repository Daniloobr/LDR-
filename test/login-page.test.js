import test from 'node:test';
import assert from 'node:assert/strict';
import { loginPage } from '../login-page.js';

test('prévia de acesso apresenta login e cadastro sem coletar credenciais',()=>{
  const html=loginPage();
  assert.match(html,/id="login" name="mode" checked/);
  assert.match(html,/id="register" name="mode"/);
  assert.match(html,/assets\/endurance-hero\.svg/);
  assert.match(html,/Triatlo/);
  assert.match(html,/HYROX/);
  assert.match(html,/Corrida/);
  assert.match(html,/Prévia de design/);
  assert.doesNotMatch(html,/<form\b|type="password"|type="email"/i);
});
