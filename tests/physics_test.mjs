// Testes da física do H-Racer: os números batem com um carro de fórmula?
import { Car, DT } from '../js/physics.js';

let fails = 0;
const check = (ok, msg) => { console.log((ok ? '[ok]    ' : '[FALHA] ') + msg); if (!ok) fails++; };
const flat = { surface: () => ({ mu: 1, drag: 0, bump: 0, name: 'asfalto' }), slope: 0, draft: 0, drsZone: false };

// 1) aceleração e velocidade máxima
{
    const c = new Car({ fuel: 40 });
    let t = 0, t100 = 0, t200 = 0, t300 = 0;
    while (t < 40) {
        c.step({ throttle: 1, steer: 0 }, flat); t += DT;
        if (!t100 && c.kmh >= 100) t100 = t;
        if (!t200 && c.kmh >= 200) t200 = t;
        if (!t300 && c.kmh >= 300) t300 = t;
    }
    check(t100 > 2.2 && t100 < 3.2, `0 a 100 km/h em ${t100.toFixed(2)} s (real: ~2,6 s)`);
    check(t200 > 4.2 && t200 < 6.0, `0 a 200 km/h em ${t200.toFixed(2)} s (real: ~4,8 s)`);
    check(t300 > 9 && t300 < 14, `0 a 300 km/h em ${t300.toFixed(2)} s (real: ~10–11 s)`);
    check(c.kmh > 320 && c.kmh < 355, `velocidade máxima ${c.kmh.toFixed(0)} km/h na marcha ${c.gear} (real: ~330–345)`);
    // com asa móvel e vácuo, mais
    const d = new Car({ fuel: 40 }); t = 0;
    while (t < 40) { d.step({ throttle: 1, steer: 0, drs: true }, { ...flat, drsZone: true, draft: 0.6 }); t += DT; }
    check(d.kmh > c.kmh + 10, `com asa móvel e vácuo: ${d.kmh.toFixed(0)} km/h`);
}

// 2) frenagem de 200 a 0 (com ABS) e de 300 a 100
for (const abs of [true, false]) {
    const c = new Car({ fuel: 40, assists: { abs } });
    while (c.kmh < 200) c.step({ throttle: 1 }, flat);
    const x0 = c.distance; let t = 0;
    while (c.kmh > 1 && t < 10) { c.step({ brake: 1 }, flat); t += DT; }
    const dist = c.distance - x0;
    if (abs) check(dist > 40 && dist < 75 && t > 1.6 && t < 3.0, `frenagem 200→0 com ABS: ${dist.toFixed(1)} m em ${t.toFixed(2)} s (real: ~55–65 m, ~2 s)`);
    else check(dist > 40 && Math.abs(c.yaw) < 0.2, `frenagem 200→0 sem ABS (rodas travam): ${dist.toFixed(1)} m, carro reto`);
}
{
    const c = new Car({ fuel: 40 });
    while (c.kmh < 300) c.step({ throttle: 1 }, flat);
    let peak = 0, t = 0;
    while (c.kmh > 100) { c.step({ brake: 1 }, flat); peak = Math.max(peak, -c.gLon); t += DT; }
    check(peak > 4 && peak < 6.5, `desaceleração máxima de 300 km/h: ${peak.toFixed(1)} g (real: ~5 g); 300→100 em ${t.toFixed(2)} s`);
}

// 3) força lateral: em velocidade constante, aumenta o volante até o limite
function maxLateral(kmh) {
    const c = new Car({ fuel: 40, assists: { steerHelp: false } });
    while (c.kmh < kmh) c.step({ throttle: 1 }, flat);
    let best = 0, spun = false, steer = 0;
    for (let i = 0; i < 240 * 8; i++) {
        steer = Math.min(1, steer + 0.25 * DT);
        const err = kmh - c.kmh;                       // mantém a velocidade
        const thr = Math.max(0, Math.min(1, err * 0.2 + 0.3)), brk = err < -3 ? 0.2 : 0;
        c.step({ throttle: thr, brake: brk, steer }, flat);
        if (i > 240) best = Math.max(best, Math.abs(c.gLat));
        if (Math.abs(c.vy) > 0.5 * Math.abs(c.vx) + 2) { spun = true; break; }
    }
    return { g: best, spun };
}
{
    const low = maxLateral(100), high = maxLateral(250);
    check(low.g > 1.8 && low.g < 3.2, `curva lenta (100 km/h): ${low.g.toFixed(2)} g de força lateral (real: ~2–2,5 g)`);
    check(high.g > 3.6 && high.g < 6, `curva rápida (250 km/h): ${high.g.toFixed(2)} g (real: ~4–5 g, pela pressão aerodinâmica)`);
}

// 4) estabilidade: volante cheio em alta com as ajudas não deixa o carro rodar sozinho
{
    const c = new Car({ fuel: 40 });
    while (c.kmh < 200) c.step({ throttle: 1 }, flat);
    let maxBeta = 0;
    for (let i = 0; i < 240 * 3; i++) { c.step({ throttle: 0.6, steer: 1 }, flat); maxBeta = Math.max(maxBeta, Math.abs(Math.atan2(c.vy, c.vx))); }
    check(maxBeta < 0.35, `volante todo a 200 km/h com ajudas: deriva máxima ${(maxBeta * 57.3).toFixed(1)}° (sem rodar)`);
    // sem controle de tração, pisar fundo em 2ª numa curva lenta faz a traseira escapar
    const d = new Car({ fuel: 40, assists: { tc: false, steerHelp: false, autoGear: false } });
    for (let i = 0; i < 240 * 1.5; i++) d.step({ throttle: 0.5, steer: 0 }, flat);
    let beta = 0;
    for (let i = 0; i < 240 * 2; i++) { d.step({ throttle: 1, steer: 0.6 }, flat); beta = Math.max(beta, Math.abs(Math.atan2(d.vy, Math.abs(d.vx)))); }
    check(beta > 0.25, `sem controle de tração, acelerador cheio em curva lenta: traseira escapa (${(beta * 57.3).toFixed(0)}°)`);
}

// 5) grama: perde aderência e velocidade
{
    const grass = { ...flat, surface: () => ({ mu: 0.45, drag: 0.06, bump: 1, name: 'grama' }) };
    const c = new Car({ fuel: 40 });
    let t = 0; while (t < 10) { c.step({ throttle: 1 }, grass); t += DT; }
    check(c.kmh < 260, `na grama, 10 s de acelerador: só ${c.kmh.toFixed(0)} km/h`);
}

// 6) pneus esquentam com uso e esfriam parados
{
    const c = new Car({ fuel: 40 });
    const t0 = c.tires[0].temp;
    while (c.kmh < 150) c.step({ throttle: 1 }, flat);
    for (let i = 0; i < 240 * 20; i++) c.step({ throttle: 0.7, steer: 0.5 * Math.sin(i / 240 * 2) }, flat);
    check(c.tires[0].temp > t0 + 5 && c.tires[0].temp < 125, `pneus aquecem pilotando: ${t0.toFixed(0)} → ${c.tires[0].temp.toFixed(0)} °C`);
}

// 7) volante para a direita: o carro vai para a direita e o peso passa para as rodas de fora (esquerda)
{
    const c = new Car({ fuel: 40 });
    while (c.kmh < 150) c.step({ throttle: 1 }, flat);
    const x0 = c.x, z0 = c.z, [rx, rz] = c.right();
    for (let i = 0; i < 480; i++) c.step({ throttle: 0.5, steer: 0.5 }, flat);
    const toRight = (c.x - x0) * rx + (c.z - z0) * rz;
    const outer = c.tires[0].fz + c.tires[2].fz, inner = c.tires[1].fz + c.tires[3].fz;
    check(toRight > 10 && outer > inner * 1.5, `curva à direita: foi ${toRight.toFixed(0)} m para a direita; rodas de fora ${outer.toFixed(0)} N, de dentro ${inner.toFixed(0)} N`);
}

console.log(fails ? `\n${fails} TESTE(S) FALHARAM` : '\nTodos os testes passaram.');
process.exit(fails ? 1 : 0);
