// H-Racer — adversários: pilotos virtuais na mesma física do seu carro
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import { STEP } from './track.js';

// equipes e pilotos inventados
export const TEAMS = [
    { name: 'Höfelmann Racing', paint: '#E9EDF3', accent: '#FF6A2B' },
    { name: 'Aurora GP', paint: '#5B2A86', accent: '#F2C744' },
    { name: 'Tropeiro', paint: '#1E7B3C', accent: '#F2E6C2' },
    { name: 'Ventura', paint: '#C8102E', accent: '#FFFFFF' },
    { name: 'Nordwind', paint: '#0B2545', accent: '#7FD6D0' },
    { name: 'Kestrel', paint: '#F28C28', accent: '#1A1A1A' },
    { name: 'Atlântico', paint: '#1F57C2', accent: '#E9EDF3' },
    { name: 'Sierra', paint: '#2F2F35', accent: '#E33A2C' },
    { name: 'Lumen', paint: '#F4F4F4', accent: '#2E6BE6' },
    { name: 'Brasa', paint: '#7A1F1F', accent: '#F2A541' },
];
export const DRIVERS = [
    { name: 'Rafael Costa', short: 'COS', team: 0, number: 8, skill: 0.72 },
    { name: 'Lena Hartmann', short: 'HAR', team: 1, number: 3, skill: 0.95 },
    { name: 'Tomás Ibarra', short: 'IBA', team: 1, number: 22, skill: 0.83 },
    { name: 'Kenji Arai', short: 'ARA', team: 2, number: 11, skill: 0.9 },
    { name: 'Yara Santos', short: 'SAN', team: 2, number: 27, skill: 0.78 },
    { name: 'Marco Bellini', short: 'BEL', team: 3, number: 16, skill: 0.97 },
    { name: 'Aisha Okafor', short: 'OKA', team: 3, number: 5, skill: 0.86 },
    { name: 'Lucas Moreau', short: 'MOR', team: 4, number: 10, skill: 0.88 },
    { name: 'Sofia Lindqvist', short: 'LIN', team: 4, number: 31, skill: 0.74 },
    { name: 'Diego Salazar', short: 'SAL', team: 5, number: 14, skill: 0.8 },
    { name: 'Nina Kowalski', short: 'KOW', team: 5, number: 18, skill: 0.69 },
    { name: 'Hugo Ferreira', short: 'FER', team: 6, number: 9, skill: 0.92 },
    { name: 'Chloé Dubois', short: 'DUB', team: 6, number: 21, skill: 0.76 },
    { name: 'Ethan Brooks', short: 'BRO', team: 7, number: 2, skill: 0.84 },
    { name: 'Pedro Alves', short: 'ALV', team: 7, number: 40, skill: 0.66 },
    { name: 'Arjun Mehta', short: 'MEH', team: 8, number: 12, skill: 0.81 },
    { name: 'Isabela Duarte', short: 'DUA', team: 8, number: 6, skill: 0.89 },
    { name: 'Oliver Grant', short: 'GRA', team: 9, number: 44, skill: 0.71 },
    { name: 'Mateo Rossi', short: 'ROS', team: 9, number: 19, skill: 0.79 },
];

// ritmo pela dificuldade (fração da velocidade de referência da pista)
export const DIFFICULTY = {
    facil: { base: 0.885, span: 0.035, label: 'Fácil' },
    medio: { base: 0.925, span: 0.04, label: 'Médio' },
    dificil: { base: 0.958, span: 0.035, label: 'Difícil' },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class AIDriver {
    constructor(entity, track, difficulty) {
        this.e = entity; this.track = track;
        const d = DIFFICULTY[difficulty] || DIFFICULTY.medio;
        this.pace = d.base + d.span * entity.driver.skill;
        this.offset = null;       // deslocamento lateral pedido (null = linha ideal)
        this.offsetT = 0;
        this.reaction = 0.12 + Math.random() * 0.3;
        this.phase = Math.random() * 100;
    }

    // entities: todos os carros (com .s, .lat, .progress, .car)
    control(entities, dt, raceTime) {
        const e = this.e, car = e.car, tr = this.track, N = tr.n;
        const v = car.speed, i = e.idx;
        const half = tr.width / 2 - 1.3;
        // ritmo com pequena variação (ninguém é um robô)
        const pace = this.pace * (1 + 0.006 * Math.sin(raceTime * 0.13 + this.phase));
        const g = this.grip ?? 1;   // na chuva: curvas mais lentas e freadas mais cedo
        let target = Math.min(...[0, 4, 8, 14, 20, 26].map((k) => tr.refSpeed[(i + Math.round(v * 0.12 / g) + k) % N])) * pace * Math.sqrt(g) * (g < 1 ? 0.96 : 1);
        // carros à frente: ultrapassar pelo lado livre, ou esperar
        let wantOff = null, follow = Infinity;
        for (const o of entities) {
            if (o === e || o.finished && !e.finished) continue;
            let ds = o.s - e.s;
            if (ds < -tr.length / 2) ds += tr.length; else if (ds > tr.length / 2) ds -= tr.length;
            const dl = o.lat - e.lat;
            if (ds > -4 && ds < 6 && Math.abs(dl) < 2.6) {
                // lado a lado: se afasta
                wantOff = clamp(e.lat - Math.sign(dl || 1) * 2.8, -half, half);
            } else if (ds >= 6 && ds < 38 && Math.abs(dl) < 2.4) {
                const closing = v - o.car.speed;
                if (closing > 0.5 || ds < 14) {
                    // tenta passar: lado com mais espaço
                    const side = o.lat > 0 ? -1 : 1;
                    const want = clamp(o.lat + side * 3.1, -half, half);
                    if (Math.abs(want - o.lat) > 2.3) { wantOff = want; this.offsetT = 2.5; }
                    else follow = Math.min(follow, o.car.speed - 0.5 + (ds - 10) * 0.25); // sem espaço: segue atrás
                }
                if (ds < 16 && Math.abs(dl) < 2.0) follow = Math.min(follow, o.car.speed + (ds - 9) * 0.35);
            }
        }
        if (wantOff != null) this.offset = wantOff;
        else if ((this.offsetT -= dt) <= 0) this.offset = null;
        target = Math.min(target, follow);
        // fora da linha ideal, um pouco mais devagar nas curvas
        const la = Math.round((7 + v * 0.42) / STEP), j = (i + la) % N;
        const off = this.offset == null ? tr.lineOff[j] : this.offset;
        if (this.offset != null) target *= 1 - 0.05 * Math.min(1, Math.abs(this.offset - tr.lineOff[j]) / 4) * Math.min(1, 1 / (tr.lineR[j] / 150));
        // direção: persegue um ponto à frente
        const px = tr.x[j] + tr.leftX(j) * off, pz = tr.z[j] + tr.leftZ(j) * off;
        const [fx, fz] = car.forward(), [lx, lz] = car.left();
        const dx = px - car.x, dz = pz - car.z;
        const ang = Math.atan2(dx * lx + dz * lz, dx * fx + dz * fz);
        return {
            ai: true, steer: car.moto ? car.steerFor(ang, Math.hypot(dx, dz)) : clamp(-ang * 2.4, -1, 1),
            throttle: v < target ? Math.min(1, (target - v) * 0.35 + 0.35) : 0,
            brake: v > target + 1.2 ? Math.min(1, (v - target) * 0.22) : 0,
            drs: true,
        };
    }
}

// batidas entre carros: cada carro vira dois círculos (frente e trás)
export function collideCars(a, b, onHit) {
    const half = a.moto ? 0.6 : 1.35;
    const pts = (c) => { const [fx, fz] = c.forward(); return [[c.x + fx * half, c.z + fz * half], [c.x - fx * half, c.z - fz * half]]; };
    if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 49) return;
    const R = (a.moto ? 0.45 : 0.95) * 2;
    for (const pa of pts(a)) for (const pb of pts(b)) {
        const dx = pb[0] - pa[0], dz = pb[1] - pa[1], d = Math.hypot(dx, dz);
        if (d >= R || d < 1e-6) continue;
        const nx = dx / d, nz = dz / d, push = (R - d) / 2;
        a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
        const [ax, az] = a.worldVel(), [bx, bz] = b.worldVel();
        const rel = (bx - ax) * nx + (bz - az) * nz;
        if (rel < 0) {
            const j = -(1 + 0.25) * rel / 2;
            a.setWorldVel(ax - j * nx, az - j * nz);
            b.setWorldVel(bx + j * nx, bz + j * nz);
            a.r += (Math.random() - 0.5) * j * 0.06; b.r += (Math.random() - 0.5) * j * 0.06;
            // onde foi a pancada em cada carro: na frente ou atrás (qual círculo) e de que lado
            const where = (c, p, sx, sz) => { const [fx, fz] = c.forward(), [lx, lz] = c.left(); const lon = (p[0] - c.x) * fx + (p[1] - c.z) * fz; return { lon: Math.sign(lon), nf: sx * fx + sz * fz, nl: sx * lx + sz * lz }; };
            if (onHit) onHit(-rel, where(a, pa, nx, nz), where(b, pb, -nx, -nz));
        }
    }
}

// Temporada passada (simulada) e numeração: a equipe campeã usa os números 1 e 2, a vice 3 e 4, e assim por diante.
// Dentro da equipe, o melhor piloto fica com o número menor. Você é o primeiro piloto da sua equipe.
export const LAST_SEASON = [];
export function assignNumbers(playerSkill = 0.82) {
    const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
    const strength = TEAMS.map((_, t) => {
        const ds = DRIVERS.filter((d) => d.team === t).map((d) => d.skill);
        if (t === 0) ds.push(playerSkill);
        // pequena "sorte" fixa por equipe, para a tabela não ser só a média dos pilotos
        return ds.reduce((a, b) => a + b, 0) / ds.length + Math.sin(t * 12.9898) * 0.012;
    });
    const order = TEAMS.map((_, t) => t).sort((a, b) => strength[b] - strength[a]);
    LAST_SEASON.length = 0;
    // números: o jogador sempre com o 19 (e o companheiro de equipe com o 20); as outras equipes pela classificação
    const pool = []; for (let n = 1; n <= 2 * TEAMS.length; n++) if (n !== 19 && n !== 20) pool.push(n);
    order.forEach((t, r) => {
        // pontos aproximados de uma temporada de 20 corridas, só para mostrar a tabela
        const pts = Math.round(20 * (POINTS[r] + (POINTS[r + 1] || 0)) * 0.55 + (9 - r) * 7);
        LAST_SEASON.push({ team: t, rank: r + 1, points: pts });
        TEAMS[t].lastRank = r + 1; TEAMS[t].lastPoints = pts;
        const pair = DRIVERS.filter((d) => d.team === t).sort((a, b) => b.skill - a.skill);
        if (t === 0) { pair.forEach((d) => { d.number = 20; }); TEAMS[t].playerNumber = 19; }
        else { pair[0].number = pool.shift(); if (pair[1]) pair[1].number = pool.shift(); }
    });
    return TEAMS[0].playerNumber;
}
assignNumbers();
