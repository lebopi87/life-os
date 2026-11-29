// Rodar com:  node --test testes/nucleo.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretar, ocorrencias, montarInicio } from '../nucleo.js';

const AGORA = new Date(2026, 10, 26, 10, 0); // quinta, 26/11/2026

const casos = [
  ['dentista amanhã 15h', { titulo: 'Dentista', tipo: 'compromisso', data: '2026-11-27', hora: '15:00', recorrencia: 'nenhuma' }],
  ['pagar luz dia 10 todo mês', { titulo: 'Pagar luz', tipo: 'tarefa', data: '2026-11-10', hora: null, recorrencia: 'mensal' }],
  ['aniversário Ana 12/03', { titulo: 'Aniversário Ana', tipo: 'aniversario', data: '2026-03-12', recorrencia: 'anual' }],
  ['comprar pão', { titulo: 'Comprar pão', tipo: 'tarefa', data: null, hora: null }],
  ['reunião sexta às 9h30', { titulo: 'Reunião', tipo: 'compromisso', data: '2026-11-27', hora: '09:30' }],
  ['quinta reunião de pais', { titulo: 'Reunião de pais', data: '2026-12-03' }],
  ['academia toda segunda 7h', { titulo: 'Academia', recorrencia: 'semanal', data: '2026-11-30', hora: '07:00' }],
  ['ligar pro João em 3 dias!', { titulo: 'Ligar pro João', data: '2026-11-29', prioridade: 'alta' }],
  ['jantar com a Bia 20/12 às 20h', { titulo: 'Jantar com a Bia', data: '2026-12-20', hora: '20:00' }],
  ['consulta 12 de março às 3 da tarde', { titulo: 'Consulta', data: '2027-03-12', hora: '15:00' }],
  ['remédio todo dia 8h', { titulo: 'Remédio', recorrencia: 'diaria', data: '2026-11-26', hora: '08:00' }],
  ['aluguel todo dia 5', { titulo: 'Aluguel', recorrencia: 'mensal', data: '2026-11-05' }],
  ['niver do Pedro 3 de janeiro', { tipo: 'aniversario', data: '2026-01-03', recorrencia: 'anual' }],
  ['renovar CNH dia 2', { titulo: 'Renovar CNH', data: '2026-12-02' }],
  ['almoço ao meio-dia', { titulo: 'Almoço', hora: '12:00', data: '2026-11-26' }],
  ['urgente: mandar contrato hoje', { prioridade: 'alta', data: '2026-11-26', titulo: 'Mandar contrato' }],
  ['🎉 festa sábado 19:00', { titulo: '🎉 festa', data: '2026-11-28', hora: '19:00' }],
];

for (const [frase, esperado] of casos) {
  test(`interpretar: "${frase}"`, () => {
    const r = interpretar(frase, AGORA);
    for (const [k, v] of Object.entries(esperado)) assert.equal(r[k], v, `${k} em "${frase}" → ${JSON.stringify(r)}`);
  });
}

const item = (inicio, recorrencia) => ({ inicio: montarInicio(inicio, null), recorrencia });

test('ocorrências: mensal dia 31 respeita meses curtos', () => {
  assert.deepEqual(ocorrencias(item('2026-01-31', 'mensal'), '2026-02-01', '2026-04-30'), ['2026-02-28', '2026-03-31', '2026-04-30']);
});
test('ocorrências: semanal a partir do início', () => {
  assert.deepEqual(ocorrencias(item('2026-11-30', 'semanal'), '2026-11-23', '2026-12-14'), ['2026-11-30', '2026-12-07', '2026-12-14']);
});
test('ocorrências: anual em outro ano e 29/02', () => {
  assert.deepEqual(ocorrencias(item('2024-02-29', 'anual'), '2027-01-01', '2028-12-31'), ['2027-02-28', '2028-02-29']);
});
test('ocorrências: repetição com data final (remédio até o fim do tratamento)', () => {
  const it = { ...item('2026-11-25', 'diaria'), recorrencia_fim: '2026-11-27' };
  assert.deepEqual(ocorrencias(it, '2026-11-24', '2026-11-30'), ['2026-11-25', '2026-11-26', '2026-11-27']);
});
test('ocorrências: diária e única', () => {
  assert.deepEqual(ocorrencias(item('2026-11-25', 'diaria'), '2026-11-24', '2026-11-27'), ['2026-11-25', '2026-11-26', '2026-11-27']);
  assert.deepEqual(ocorrencias(item('2026-11-25', 'nenhuma'), '2026-11-26', '2026-11-30'), []);
  assert.deepEqual(ocorrencias({ inicio: null, recorrencia: 'nenhuma' }, '2026-01-01', '2026-12-31'), []);
});
