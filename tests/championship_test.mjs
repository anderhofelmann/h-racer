// Campeonato: pontos, desempates e uma temporada simulada nas três pistas
import { Track, TRACKS } from '../js/track.js';
import { Race } from '../js/race.js';
import { newSeason, addResult, driverStandings, teamStandings, gridOrder, racePoints } from '../js/championship.js';
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '[ok]    ' : '[FALHA] ') + msg); if (!ok) fails++; };

const p = racePoints(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'], 'C');
check(p.A === 25 && p.B === 18 && p.C === 16 && p.J === 1 && p.K === 0, 'pontos 25-18-15-…-1, +1 pela volta mais rápida (C: 16)');
check(racePoints(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'], 'K').K === 0, 'volta mais rápida fora dos 10 primeiros não vale ponto');

const season = newSeason(Object.keys(TRACKS), { opponents: 11, laps: 1, difficulty: 'medio' });
check(season.field.length === 12 && season.field[0] === 'VOC', 'temporada com você e 11 adversários');
for (const id of season.tracks) {
    const track = new Track(id);
    const order0 = gridOrder(season);
    const race = new Race(track, { mode: 'corrida', laps: season.laps, gridOrder: order0, difficulty: season.difficulty, autopilot: true, assists: { abs: true, tc: true, autoGear: true, steerHelp: false } });
    check(race.entities.map((e) => e.driver.short).join() === order0.join(), `${track.name}: grid na ordem do campeonato (${order0.slice(0, 3).join(', ')}…)`);
    let steps = 0;
    while (!race.entities.every((e) => e.finished) && steps < 240 * 60 * 5) { race.step({}); race.events.length = 0; steps++; }
    const st = race.standings();
    const fastest = st.reduce((b, e) => (e.bestLap != null && (b == null || e.bestLap < b.bestLap) ? e : b), null);
    addResult(season, id, st.map((e) => e.driver.short), fastest && fastest.driver.short);
    console.log('   vencedor: ' + st[0].driver.name + ' · você: ' + st.find((e) => e.isPlayer).pos + 'º');
}
const ds = driverStandings(season), ts = teamStandings(season);
const total = ds.reduce((s, r) => s + r.points, 0);
check(season.done && season.round === season.tracks.length, `temporada termina depois das ${season.tracks.length} etapas`);
check(total >= season.tracks.length * 101, `pontos distribuídos: ${total} (101 por corrida + volta mais rápida)`);
check(ds[0].points >= ds[1].points && ts[0].points >= ts[1].points, `campeão: ${ds[0].driver.name} (${ds[0].points} pts) · equipe: ${ts[0].team.name} (${ts[0].points} pts)`);
check(gridOrder(season)[0] === ds[0].short, 'depois da 1ª etapa, o líder larga na pole');
console.log(fails ? `\n${fails} TESTE(S) FALHARAM` : '\nTodos os testes passaram.');
process.exit(fails ? 1 : 0);
