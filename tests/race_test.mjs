// Corrida simulada sem gráficos: adversários largam, dão voltas, ultrapassam e terminam
import { QualiSim } from '../js/qualify.js';
import { Track } from '../js/track.js';
import { Race } from '../js/race.js';
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '[ok]    ' : '[FALHA] ') + msg); if (!ok) fails++; };
const fmt = (t) => t == null ? '–' : Math.floor(t / 60) + ':' + (t % 60).toFixed(3).padStart(6, '0');
for (const [id, opp, laps] of [['serra-alta', 19, 2], ['porto', 11, 2], ['vale-verde', 11, 2], ['oval', 11, 2]]) {
    const track = new Track(id);
    const race = new Race(track, { mode: 'corrida', laps, opponents: opp, difficulty: 'medio', grid: 'meio', autopilot: true, assists: { abs: true, tc: true, autoGear: true, steerHelp: false } });
    const t0 = Date.now();
    let steps = 0, recovers = 0, hits = 0, overtakes = 0, lastOrder = null, lights = 0;
    while (steps < 240 * 60 * 8) {
        race.step({});
        steps++;
        for (const ev of race.events) { if (ev.type === 'batida') hits++; if (ev.type === 'luz') lights = Math.max(lights, ev.n); }
        race.events.length = 0;
        if (steps % 240 === 0) {
            const order = race.standings().map((e) => e.driver.short).join(',');
            if (lastOrder && race.phase === 'running') { const a = lastOrder.split(','), b = order.split(','); for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) { overtakes++; break; } }
            lastOrder = order;
        }
        if (race.entities.every((e) => e.finished || e.out)) break;
    }
    void recovers;
    const st = race.standings();
    const secs = (Date.now() - t0) / 1000, simSecs = steps / 240;
    console.log(`— ${track.name}: ${opp + 1} carros, ${laps} voltas (simulado ${simSecs.toFixed(0)} s em ${secs.toFixed(1)} s de computador)`);
    check(lights === 5, 'largada com as cinco luzes');
    const outs = st.filter((e) => e.out);
    check(st.every((e) => e.finished || e.out) && outs.length <= Math.ceil(st.length / 4), `todos terminaram ou abandonaram (${st.filter((e) => e.finished).length} terminaram, ${outs.length} abandono${outs.length === 1 ? '' : 's'}${outs.length ? ': ' + outs.map((e) => e.driver.short + ' ' + e.out).join(', ') : ''})`);
    const best = Math.min(...st.map((e) => e.bestLap ?? 1e9));
    check(best < 200, `melhor volta da corrida ${fmt(best)}`);
    check(overtakes > 0, `${overtakes} mudanças de posição durante a corrida`);
    // só as punições por limite de pista (as dos comissários, por batidas, ficam de fora)
    const pen = st.reduce((s, e) => s + e.penalty - (e.stewardSecs || 0), 0), warns = st.reduce((s, e) => s + e.warnings, 0);
    check(pen <= 5, `pilotagem limpa: ${warns} avisos de limite de pista, ${pen} s de punição no total`);
    check(simSecs / secs > 1.5, `simulação ${(simSecs / secs).toFixed(1)}× mais rápida que o tempo real (sobra tempo para o desenho)`);
    console.log('   chegada: ' + st.slice(0, 6).map((e) => e.pos + 'º ' + e.driver.short + ' ' + fmt(e.finishTime)).join(' · ') + ' … ' + st.length + 'º ' + st[st.length - 1].driver.short);
}
// classificação: os adversários fazem voltas lançadas sozinhos (sem o jogador na pista)
{
    const q = new QualiSim(new Track('porto'), ['BEL', 'HAR', 'FER'], 'medio', 'seco');
    let n = 0; while (!q.run(5000) && n < 400) n++;
    const ts = Object.values(q.times);
    check(q.done && ts.length === 3 && ts.every((x) => x > 50 && x < 120), `classificação simulada: ${ts.map((x) => x.toFixed(1)).join(', ')} s`);
}
console.log(fails ? `\n${fails} TESTE(S) FALHARAM` : '\nTodos os testes passaram.');
process.exit(fails ? 1 : 0);
