import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodoInicio, proximoPeriodo, feitaAgora, sugestoesPontos, opcoesManuais, pontosDoProjeto, ativasDoProjeto } from '../missoes-nucleo.js';

test('período: semana começa na segunda, quinzenas 1–15 e 16–fim, mês no dia 1', () => {
  assert.equal(periodoInicio('semanal', '2026-12-06', null), '2026-11-30'); // domingo → segunda anterior
  assert.equal(periodoInicio('semanal', '2026-12-07', null), '2026-12-07'); // segunda
  assert.equal(periodoInicio('quinzenal', '2026-12-15', null), '2026-12-01');
  assert.equal(periodoInicio('quinzenal', '2026-12-16', null), '2026-12-16');
  assert.equal(periodoInicio('mensal', '2026-12-31', null), '2026-12-01');
  assert.equal(periodoInicio('unica', '2026-12-31', '2026-11-02'), '2026-11-02');
});

test('próximo período (para "volta segunda", "volta dia 16"...)', () => {
  assert.equal(proximoPeriodo('semanal', '2026-12-06'), '2026-12-07');
  assert.equal(proximoPeriodo('quinzenal', '2026-12-10'), '2026-12-16');
  assert.equal(proximoPeriodo('quinzenal', '2026-12-20'), '2027-01-01');
  assert.equal(proximoPeriodo('mensal', '2026-12-20'), '2027-01-01');
  assert.equal(proximoPeriodo('unica', '2026-12-20'), null);
});

test('cumprida neste período / única só uma vez', () => {
  const sem = { id: 'a', frequencia: 'semanal', inicio: '2026-11-01' };
  const uni = { id: 'b', frequencia: 'unica', inicio: '2026-11-01' };
  const pontos = [{ missao_id: 'a', periodo: '2026-11-23' }, { missao_id: 'b', periodo: '2026-11-01' }];
  assert.equal(feitaAgora(sem, pontos, '2026-11-25'), true);
  assert.equal(feitaAgora(sem, pontos, '2026-12-01'), false);
  assert.equal(feitaAgora(uni, pontos, '2027-03-01'), true);
});

test('sugestões de pontos: 25%, 50% e 100% do preço', () => {
  assert.deepEqual(sugestoesPontos(3000).map((x) => x[1]), [750, 1500, 3000]);
  assert.deepEqual(sugestoesPontos(18000).map((x) => x[1]), [4500, 9000, 18000]);
  assert.deepEqual(sugestoesPontos(0), []);
  assert.deepEqual(sugestoesPontos(null), []);
});

test('opções manuais: 3 níveis, com e sem ideia pronta para a categoria', () => {
  const m = opcoesManuais('Almoço');
  assert.deepEqual(m.map((o) => o.nivel), ['leve', 'média', 'desafio']);
  assert.match(m[0].titulo, /marmita/);
  const g = opcoesManuais('Viagens');
  assert.equal(g.length, 3);
  assert.match(g[2].titulo, /viagens/);
});

test('soma de pontos e missões ativas por projeto', () => {
  const pontos = [{ projeto_id: 'p', pontos: 60 }, { projeto_id: 'p', pontos: 50 }, { projeto_id: 'q', pontos: 9 }];
  assert.equal(pontosDoProjeto('p', pontos), 110);
  assert.equal(ativasDoProjeto('p', [{ projeto_id: 'p' }, { projeto_id: 'p', ativa: false }, { projeto_id: 'q' }]), 1);
});

test('automáticas: limite = meta mensal × dias ÷ 30', async () => {
  const { limitePeriodo, opcoesRitmo } = await import('../missoes-nucleo.js');
  assert.equal(limitePeriodo(1800, 7), 420);
  assert.equal(limitePeriodo(400, 15), 200);
  assert.equal(limitePeriodo(1000, 7), 233.33);
  const o = opcoesRitmo('Mercado', 1800);
  assert.deepEqual(o.map((x) => [x.dias, x.ciclo, x.frequencia, x.pontos, x.limite]),
    [[7, 'corrido', 'semanal', 50, 420], [15, 'corrido', 'quinzenal', 100, 900], [30, 'corrido', 'mensal', 200, 1800], [30, 'mes', 'mensal', 200, 1800]]);
  assert.equal(o[0].titulo, '1 semana de gastos em Mercado dentro do ritmo');
  assert.equal(o[3].titulo, 'Finalizar o mês dentro do ritmo na categoria Mercado');
});

test('automáticas: período em blocos a partir do início, "dia X de N"', async () => {
  const { periodoRitmo } = await import('../missoes-nucleo.js');
  const m = { inicio: '2026-12-01', dias: 7 };
  assert.deepEqual(periodoRitmo(m, '2026-12-01'), { ini: '2026-12-01', fim: '2026-12-07', dia: 1, n: 7 });
  assert.deepEqual(periodoRitmo(m, '2026-12-07'), { ini: '2026-12-01', fim: '2026-12-07', dia: 7, n: 7 });
  assert.deepEqual(periodoRitmo(m, '2026-12-08'), { ini: '2026-12-08', fim: '2026-12-14', dia: 1, n: 7 });
  assert.deepEqual(periodoRitmo({ inicio: '2026-12-20', dias: 15 }, '2027-01-05'), { ini: '2027-01-04', fim: '2027-01-18', dia: 2, n: 15 });
});

test('automáticas: "finalizar o mês" segue o mês do calendário', async () => {
  const { periodoRitmo, periodosFechados, limiteDaMissao } = await import('../missoes-nucleo.js');
  const m = { inicio: '2026-12-06', dias: 30, ciclo: 'mes' };
  assert.deepEqual(periodoRitmo(m, '2026-12-06'), { ini: '2026-12-01', fim: '2026-12-31', dia: 6, n: 31 });
  assert.deepEqual(periodoRitmo(m, '2027-02-10'), { ini: '2027-02-01', fim: '2027-02-28', dia: 10, n: 28 });
  assert.deepEqual(periodosFechados(m, '2026-12-31'), []);
  assert.deepEqual(periodosFechados(m, '2027-02-01'), [{ ini: '2026-12-01', fim: '2026-12-31' }, { ini: '2027-01-01', fim: '2027-01-31' }]);
  assert.equal(limiteDaMissao(m, 1000), 1000);
  assert.equal(limiteDaMissao({ dias: 7 }, 1000), 233.33);
  // corridos continuam iguais
  assert.deepEqual(periodosFechados({ inicio: '2026-12-01', dias: 7 }, '2026-12-15'), [{ ini: '2026-12-01', fim: '2026-12-07' }, { ini: '2026-12-08', fim: '2026-12-14' }]);
});
