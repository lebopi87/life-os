import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerLista, lerItem, secaoPorDicionario, normalizar } from '../compras-nucleo.js';

test('separa por vírgula, ponto e vírgula e linha, sem quebrar "1,5"', () => {
  const l = lerLista('leite, 2 pães; ovos\n1,5 kg de carne');
  assert.deepEqual(l.map((x) => x.nome), ['Leite', 'Pães', 'Ovos', 'Carne']);
  assert.equal(l[3].quantidade, '1,5 kg');
});

test('quantidade na frente', () => {
  assert.deepEqual(lerItem('2 pães'), { nome: 'Pães', quantidade: '2' });
  assert.deepEqual(lerItem('meia dúzia de ovos'), { nome: 'Ovos', quantidade: 'meia dúzia' });
  assert.deepEqual(lerItem('3x iogurte'), { nome: 'Iogurte', quantidade: '3' });
  assert.deepEqual(lerItem('um pacote de café'), { nome: 'Café', quantidade: 'um pacote' });
  assert.deepEqual(lerItem('uva'), { nome: 'Uva', quantidade: null });
  assert.deepEqual(lerItem('leite 3'), { nome: 'Leite', quantidade: '3' });
  assert.deepEqual(lerItem('banana 1 dz'), { nome: 'Banana', quantidade: '1 dz' });
  assert.deepEqual(lerItem('vitamina c'), { nome: 'Vitamina c', quantidade: null });
  assert.equal(lerItem('   '), null);
});

test('seção pelo dicionário: a expressão mais longa vence', () => {
  assert.equal(secaoPorDicionario('Leite'), 'frios');
  assert.equal(secaoPorDicionario('Leite condensado'), 'mercearia');
  assert.equal(secaoPorDicionario('Água'), 'bebidas');
  assert.equal(secaoPorDicionario('Água sanitária'), 'limpeza');
  assert.equal(secaoPorDicionario('Pão de queijo'), 'padaria');
  assert.equal(secaoPorDicionario('Tomates'), 'hortifruti');
  assert.equal(secaoPorDicionario('Sal'), 'mercearia');
  assert.equal(secaoPorDicionario('Salame'), 'frios');
  assert.equal(secaoPorDicionario('Papel higiênico'), 'higiene');
  assert.equal(secaoPorDicionario('Coisa estranha'), 'outros');
});

test('normalizar tira acento e pontuação', () => {
  assert.equal(normalizar('  Pão   Francês! '), 'pao frances');
});
