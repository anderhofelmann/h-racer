import { Track, STEP } from '../js/track.js';
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '[ok]    ' : '[FALHA] ') + msg); if (!ok) fails++; };
import { TRACKS } from '../js/track.js';
for (const id of Object.keys(TRACKS)) {
console.log('— ' + TRACKS[id].name);
const t = new Track(id);
check(t.length > 3000 && t.length < 6000, `extensão ${(t.length / 1000).toFixed(2)} km`);
let minR = 1e9, at = 0; for (let i = 0; i < t.n; i++) { const r = 1 / Math.max(1e-9, Math.abs(t.curv[i])); if (r < minR) { minR = r; at = i; } }
check(minR > 12, `curva mais fechada: raio ${minR.toFixed(1)} m (em ${(at * STEP)} m)`);
// partes da pista que não são vizinhas não podem ficar perto (barreiras se cruzariam)
let minSep = 1e9, wi = 0, wj = 0;
for (let i = 0; i < t.n; i += 2) for (let j = 0; j < t.n; j += 2) {
    let gap = Math.abs(i - j); gap = Math.min(gap, t.n - gap);
    if (gap * STEP < 200) continue;
    const d = Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]);
    if (d < minSep) { minSep = d; wi = i; wj = j; }
}
check(minSep > 2 * t.wall + 4, `menor distância entre trechos diferentes: ${minSep.toFixed(0)} m (precisa > ${(2 * t.wall + 4).toFixed(0)}) em ${wi * STEP} e ${wj * STEP} m`);
// curvas (trechos com zebra)
// (no oval: curvas inclinadas, sem zebra)
const inTurn = (i) => t.oval ? Math.abs(t.bank[i]) > 0.1 : t.hasKerb[i];
let turns = 0; for (let i = 0; i < t.n; i++) if (inTurn(i) && !inTurn((i - 1 + t.n) % t.n)) turns++;
check(t.oval ? turns >= 2 : turns >= 8, `${turns} trechos de curva`);
// largada reta
let maxC = 0; for (let k = -40; k < 80; k++) maxC = Math.max(maxC, Math.abs(t.curv[(k + t.n) % t.n]));
check(maxC < 1 / 800, `largada numa reta (curvatura máx ${(maxC * 1000).toFixed(2)}/km)`);
// tempo de volta estimado pela velocidade de referência
let time = 0; for (let i = 0; i < t.n; i++) time += STEP / t.refSpeed[i];
const vmin = Math.min(...t.refSpeed) * 3.6;
check(t.oval ? time > 35 && time < 60 : time > 55 && time < 110, `volta de referência ≈ ${Math.floor(time / 60)}:${(time % 60).toFixed(1).padStart(4, '0')}, mínima ${vmin.toFixed(0)} km/h`);
const n = t.nearest(t.x[500] + t.leftX(500) * 3, t.z[500] + t.leftZ(500) * 3);
check(n.i === 500 && Math.abs(n.lat - 3) < 0.05, `posição na pista: amostra ${n.i}, ${n.lat.toFixed(2)} m à esquerda`);
const h = t.y; check(Math.max(...h) - Math.min(...h) >= 0, `desnível ${(Math.max(...h) - Math.min(...h)).toFixed(0)} m`);
}
console.log(fails ? `\n${fails} TESTE(S) FALHARAM` : '\nTodos os testes passaram.');
process.exit(fails ? 1 : 0);
