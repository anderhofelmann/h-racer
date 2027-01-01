// H-Racer — pista: curva central suave, largura, relevo, zebras, superfícies,
// barreiras, linha ideal e velocidade de referência. Sem dependências (testável no Node).
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later

export const STEP = 2;               // metros entre amostras da linha central

// pontos de controle: [x, z, altura]
export const TRACKS = {
    'serra-alta': {
        name: 'Circuito Serra Alta',
        width: 13,
        points: [
            [0, 0, 0], [450, 0, 0], [900, 0, 2], [1080, -30, 4], [1150, -150, 6], [1090, -265, 8], [950, -310, 10],
            [830, -360, 12], [790, -470, 15], [840, -590, 18], [960, -690, 20], [1030, -800, 18], [990, -910, 15],
            [880, -950, 13], [790, -890, 12], [700, -790, 10], [520, -760, 8], [300, -770, 6], [120, -800, 5],
            [20, -760, 6], [-40, -670, 8], [-170, -610, 10], [-310, -580, 11], [-390, -480, 10], [-360, -350, 8],
            [-250, -280, 6], [-200, -170, 4], [-260, -80, 2], [-180, -10, 1],
        ],
        drs: [[60, 820]],      // zonas de asa móvel (metros desde a largada)
        startOffset: -160,     // o carro começa antes da linha (volta lançada)
        kind: 'autodromo',
    },
    'vale-verde': {
        name: 'Autódromo Vale Verde',
        width: 12,
        points: [
            [0, 0, 0], [380, 0, -1], [640, 10, -2], [720, 70, -2], [700, 160, -1], [600, 200, 1], [520, 170, 2],
            [460, 230, 3], [480, 330, 5], [580, 380, 7], [700, 400, 9], [800, 470, 10], [790, 570, 9], [690, 610, 7],
            [560, 590, 5], [420, 560, 4], [300, 610, 4], [180, 640, 5], [80, 590, 6], [40, 490, 5], [100, 400, 3],
            [60, 320, 2], [-50, 300, 2], [-140, 240, 2], [-190, 150, 1], [-252, 75, 0], [-242, 28, 0], [-214, 4, 0], [-165, 0, 0], [-120, 0, 0],
        ],
        drs: [[40, 560]],
        startOffset: -120,
        kind: 'autodromo',
    },
    'porto': {
        name: 'Circuito de Rua do Porto',
        width: 11,
        wallGap: 3.0,          // rua: muro logo depois da zebra
        points: [
            [0, 0, 0], [390, 0, 0], [728, 0, 0], [806, 26, 0], [832, 104, 0], [832, 312, 1], [806, 390, 2], [728, 416, 3], [572, 416, 4], [494, 442, 4], [468, 520, 4], [468, 676, 3], [442, 754, 2], [364, 780, 1], [156, 780, 1], [78, 754, 1], [52, 676, 1], [78, 598, 1], [52, 520, 1], [-26, 494, 1], [-104, 520, 1], [-169, 494, 0], [-195, 416, 0], [-195, 170, 0], [-226, 72, 0], [-217, 27, 0], [-192, 4, 0], [-150, 0, 0], [-110, 0, 0],
        ],
        drs: [[30, 700], [-700, -480]],
        startOffset: -100,
        kind: 'rua',
    },
    'oval': {
        name: 'Oval do Planalto',
        width: 15,
        wallGap: 2.2,          // muro de concreto logo depois da pista, do lado de fora
        wallInside: 11,        // do lado de dentro (esquerda) há uma faixa de asfalto antes do muro
        pitSide: 1,            // boxes do lado de dentro (esquerda)
        bank: 10,              // inclinação das curvas (graus)
        points: null,          // gerados por ovalPoints
        drs: [],
        startOffset: -160,
        kind: 'oval',
    },
};

// oval de alta velocidade: duas retas longas, duas curtas e quatro curvas iguais, todas para a esquerda
// (sentido anti-horário, como os grandes ovais; o lado de dentro, com os boxes, fica à esquerda).
// A linha de chegada fica no meio da reta principal.
function ovalPoints(long, short, R) {
    const pts = [];
    let x = 0, z = 0, h = Math.PI / 2;   // começa andando para +x
    const go = (d) => { const n = Math.max(1, Math.round(d / 120)); for (let k = 0; k < n; k++) { x += Math.sin(h) * d / n; z += Math.cos(h) * d / n; pts.push([x, z, 0]); } };
    // curva de 90° para a esquerda em 6 passos de 15° (centro do arco à esquerda do carro)
    const turn = () => { for (let k = 0; k < 6; k++) { const cx = x + Math.cos(h) * R, cz = z - Math.sin(h) * R;
        h += Math.PI / 12; x = cx - Math.cos(h) * R; z = cz + Math.sin(h) * R; pts.push([x, z, 0]); } };
    pts.push([0, 0, 0]);
    go(long / 2); turn(); go(short); turn(); go(long); turn(); go(short); turn(); go(long / 2 - 120);
    return pts;
}

TRACKS.oval.points = ovalPoints(1000, 200, 260);

function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export class Track {
    constructor(id) {
        const def = TRACKS[id];
        this.id = id; this.def = def; this.name = def.name;
        this.width = def.width;
        this.kerb = 1.4;              // largura da zebra
        this.street = def.kind === 'rua';
        this.oval = def.kind === 'oval';
        this.pitSide = def.pitSide ?? -1;   // lado dos boxes: -1 direita (padrão), +1 esquerda
        this.wall = def.width / 2 + (def.wallGap ?? 14); // barreira (ou muro) a partir do centro
        this.build();
        this.computeWalls();
        this.computeRacingLine();
    }

    // Barreira de cada lado. Do lado de dentro de uma curva fechada ela chega mais perto da pista
    // (no máximo 80% do raio), senão a linha da barreira se dobra sobre si mesma.
    computeWalls() {
        const N = this.n, half = this.width / 2, minD = Math.min(this.wall, half + this.kerb + 3.5);   // nunca mais longe que o muro original
        const raw = [new Float64Array(N), new Float64Array(N)];   // [esquerda, direita]
        for (let i = 0; i < N; i++) {
            let rL = 1e9, rR = 1e9;
            for (let k = -30; k <= 30; k++) {
                const c = this.curv[(i + k + N) % N], r = 1 / Math.max(1e-6, Math.abs(c));
                if (c > 0) rL = Math.min(rL, r); else rR = Math.min(rR, r);   // curva para a esquerda: lado de dentro = esquerda
            }
            raw[0][i] = Math.max(minD, Math.min(this.wall, 0.8 * rL));
            raw[1][i] = Math.max(minD, Math.min(this.wall, 0.8 * rR));
            // oval: faixa de asfalto do lado de dentro (lado dos boxes) antes do muro
            const pi = this.pitSide > 0 ? 0 : 1;
            if (this.def.wallInside) raw[pi][i] = Math.max(raw[pi][i], half + this.def.wallInside);
            // área das garagens (lado dos boxes, junto à reta): o muro fica mais longe. Na rua, a faixa dos boxes
            // inteira (entrada, vagas e saída) fica fora da pista, então o recuo cobre toda ela.
            {
                const s = i * 2, L = N * 2, z0 = this.street ? L - 345 : L - 120, z1 = this.street ? 435 : 230, R = this.street ? 40 : 70;
                // rampa em cada ponta (sem degrau, que a colisão lateral não segura bem)
                const out = s > z0 || s < z1 ? 0 : Math.min(s > L / 2 ? z0 - s : s - z1, 999);
                if (out < R) raw[pi][i] = Math.max(raw[pi][i], half + 25 - (out / R) * (25 - (raw[pi][i] - half)));
            }
        }
        // suaviza para a barreira não fazer degraus
        this.wallSide = raw.map((a) => {
            const o = new Float64Array(N);
            for (let i = 0; i < N; i++) { let s = 0, m = 1e9; for (let k = -12; k <= 12; k++) { const v = a[(i + k + N) % N]; s += v; m = Math.min(m, v); } o[i] = Math.min(s / 25, a[i] + 1.5, m + 4); }
            return o;
        });
    }
    // distância da barreira ao centro, no lado indicado (lat > 0 = esquerda)
    wallAt(i, side) { return this.wallSide[side > 0 ? 0 : 1][i]; }
    // muro dos boxes (rua): separa a pista da faixa dos boxes no trecho das vagas
    hasPitWall(i) { if (!this.street) return false; const s = i * STEP, L = this.length; return s > L - 120 || s < 290; }   // começa depois da saída da última curva
    pitWallLat() { return this.width / 2 + 2.0; }
    // barreira mais próxima do lado indicado (muro externo ou muro dos boxes)
    barrierAt(i, side) { const w = this.wallAt(i, side); return this.hasPitWall(i) && Math.sign(side) === this.pitSide ? Math.min(w, this.pitWallLat()) : w; }

    build() {
        const P = this.def.points, n = P.length;
        // amostra fina da curva fechada
        const fine = [];
        for (let i = 0; i < n; i++) {
            const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
            for (let k = 0; k < 60; k++) {
                const t = k / 60;
                fine.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t), catmull(p0[2], p1[2], p2[2], p3[2], t)]);
            }
        }
        // reamostra por distância
        const xs = [], zs = [], ys = [];
        let acc = 0, total = 0;
        xs.push(fine[0][0]); zs.push(fine[0][1]); ys.push(fine[0][2]);
        for (let i = 1; i <= fine.length; i++) {
            const a = fine[i - 1], b = fine[i % fine.length];
            const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
            total += d;
            let rest = d, f0 = 0;
            while (acc + rest >= STEP) {
                const need = STEP - acc;
                f0 += need / d;
                xs.push(a[0] + (b[0] - a[0]) * f0); zs.push(a[1] + (b[1] - a[1]) * f0); ys.push(a[2] + (b[2] - a[2]) * f0);
                rest -= need; acc = 0;
            }
            acc += rest;
        }
        // o último ponto pode quase coincidir com o primeiro
        if (Math.hypot(xs[xs.length - 1] - xs[0], zs[zs.length - 1] - zs[0]) < STEP * 0.6) { xs.pop(); zs.pop(); ys.pop(); }
        this.n = xs.length;
        this.length = this.n * STEP;
        this.x = Float64Array.from(xs); this.z = Float64Array.from(zs);
        this.y = new Float64Array(ys.length);   // pistas planas (o relevo deformava o cenário nas curvas)
        void ys;
        // direção (unitária), normal à esquerda, curvatura
        const N = this.n;
        this.tx = new Float64Array(N); this.tz = new Float64Array(N); this.curv = new Float64Array(N); this.heading = new Float64Array(N);
        for (let i = 0; i < N; i++) {
            const a = (i - 1 + N) % N, b = (i + 1) % N;
            const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a], l = Math.hypot(dx, dz);
            this.tx[i] = dx / l; this.tz[i] = dz / l;
            this.heading[i] = Math.atan2(this.tx[i], this.tz[i]);
        }
        for (let i = 0; i < N; i++) {
            const a = (i - 2 + N) % N, b = (i + 2) % N;
            let dh = this.heading[b] - this.heading[a];
            while (dh > Math.PI) dh -= 2 * Math.PI;
            while (dh < -Math.PI) dh += 2 * Math.PI;
            this.curv[i] = dh / (4 * STEP);      // positivo = curva para a direita? (heading cresce = vira para +x)
        }
        // zebras onde há curva
        this.hasKerb = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
            let c = 0;
            for (let k = -6; k <= 6; k++) c = Math.max(c, Math.abs(this.curv[(i + k + N) % N]));
            this.hasKerb[i] = c > 1 / 260 && !this.def.bank ? 1 : 0;   // oval: sem zebras
        }
        // setores (terços) e zonas de asa móvel
        this.sectors = [0, Math.round(N / 3), Math.round(2 * N / 3)];
        this.drsIdx = (this.def.drs || []).map(([a, b]) => [Math.round(((a / STEP) % N + N) % N), Math.round(((b / STEP) % N + N) % N)]);
        this.computeBank();
    }

    // inclinação lateral da pista (rad; > 0 = lado esquerdo mais alto). O lado de fora da curva fica mais alto:
    //   curvas fortes de qualquer pista ganham até 4°; no oval, as curvas têm a inclinação do projeto (def.bank)
    computeBank() {
        const N = this.n, raw = new Float64Array(N), D = Math.PI / 180;
        for (let i = 0; i < N; i++) {
            const c = this.curv[i], a = Math.abs(c);
            const mag = this.def.bank ? this.def.bank * D * Math.min(1, Math.max(0, (a - 1 / 900) / (1 / 450 - 1 / 900)))
                : this.street ? 0 : 4 * D * Math.min(1, Math.max(0, (a - 1 / 220) / (1 / 70 - 1 / 220)));
            raw[i] = c > 0 ? -mag : mag;   // curva à esquerda: lado de fora (direita) mais alto
        }
        // transição suave (entra e sai da inclinação em ~60 m)
        this.bank = new Float64Array(N);
        const W = this.def.bank ? 10 : 15;   // transição curta: nas retas (mesmo as curtas do oval) o piso fica plano
        for (let i = 0; i < N; i++) { let s = 0; for (let k = -W; k <= W; k++) s += raw[(i + k + N) % N]; this.bank[i] = s / (2 * W + 1); }
    }
    // altura do piso num ponto da pista: o lado de dentro fica no chão e o de fora sobe (até o muro)
    bankH(i, lat) {
        const b = this.bank[i]; if (!b) return 0;
        const sg = b > 0 ? 1 : -1;
        return Math.max(0, lat * sg + this.width / 2 + 0.5) * Math.tan(Math.abs(b));
    }

    // normal à esquerda do sentido da pista (mão direita, y para cima)
    leftX(i) { return this.tz[i]; }
    leftZ(i) { return -this.tx[i]; }

    // ponto mais perto (procura em volta de hint, ou na pista toda)
    nearest(x, z, hint = -1) {
        const N = this.n;
        let best = 1e18, bi = 0;
        if (hint < 0) {
            for (let i = 0; i < N; i += 4) { const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (d < best) { best = d; bi = i; } }
            hint = bi;
        }
        best = 1e18;
        for (let k = -40; k <= 40; k++) {
            const i = (hint + k + N) % N;
            const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
            if (d < best) { best = d; bi = i; }
        }
        // posição entre amostras e deslocamento lateral
        const dx = x - this.x[bi], dz = z - this.z[bi];
        const along = dx * this.tx[bi] + dz * this.tz[bi];
        const lat = dx * this.leftX(bi) + dz * this.leftZ(bi);
        const s = ((bi * STEP + along) % this.length + this.length) % this.length;
        return { i: bi, s, lat };
    }

    heightAt(i, lat) { return this.y[i] + this.bankH(i, lat); }

    // superfície onde a roda está
    surface(i, lat) {
        const half = this.width / 2, a = Math.abs(lat);
        if (a <= half) return SURF.asphalt;
        if (a <= half + this.kerb) return this.hasKerb[i] ? SURF.kerb : SURF.asphalt;
        if (a <= half + this.kerb + 2.5 && this.hasKerb[i]) return SURF.runoff;     // faixa de asfalto de escape nas curvas
        // oval: do lado de dentro, depois da linha azul, brita (pune quem corta por dentro), menos na área dos boxes;
        // do lado de fora, asfalto até o muro
        if (this.oval && Math.sign(lat) === this.pitSide && a > half + 0.6 && !this.inPitZone(i)) return SURF.gravel;
        if (this.street || this.oval) return SURF.runoff;
        return SURF.grass;
    }

    // área dos boxes (entrada, faixa e saída), junto à reta da largada
    inPitZone(i) { const s = i * STEP, L = this.length; return s > L - 340 || s < 430; }

    inDrs(i) { return this.drsIdx.some(([a, b]) => (a <= b ? i >= a && i <= b : i >= a || i <= b)); }

    // inclinação na direção (dx, dz): subida em m/m
    slope(i, dirX, dirZ) {
        const N = this.n, a = (i - 3 + N) % N, b = (i + 3) % N;
        const g = (this.y[b] - this.y[a]) / (6 * STEP);
        return g * (dirX * this.tx[i] + dirZ * this.tz[i]);
    }

    // linha ideal: desloca o traçado para dentro, suavizando a curvatura
    computeRacingLine() {
        const N = this.n, lim = this.width / 2 - 1.4;
        const off = new Float64Array(N);
        const px = new Float64Array(N), pz = new Float64Array(N);
        for (let it = 0; it < 900; it++) {
            for (let i = 0; i < N; i++) { px[i] = this.x[i] + this.leftX(i) * off[i]; pz[i] = this.z[i] + this.leftZ(i) * off[i]; }
            for (let i = 0; i < N; i++) {
                const a = (i - 1 + N) % N, b = (i + 1) % N;
                // leva cada ponto para o meio dos vizinhos (curvatura menor)
                const mx = (px[a] + px[b]) / 2, mz = (pz[a] + pz[b]) / 2;
                const want = (mx - this.x[i]) * this.leftX(i) + (mz - this.z[i]) * this.leftZ(i);
                off[i] = Math.max(-lim, Math.min(lim, off[i] + (want - off[i]) * 0.5));
            }
        }
        this.lineOff = off;
        this.lineX = new Float64Array(N); this.lineZ = new Float64Array(N);
        for (let i = 0; i < N; i++) { this.lineX[i] = this.x[i] + this.leftX(i) * off[i]; this.lineZ[i] = this.z[i] + this.leftZ(i) * off[i]; }
        // raio da linha ideal
        this.lineR = new Float64Array(N);
        for (let i = 0; i < N; i++) {
            const a = (i - 3 + N) % N, b = (i + 3) % N;
            const ax = this.lineX[i] - this.lineX[a], az = this.lineZ[i] - this.lineZ[a];
            const bx = this.lineX[b] - this.lineX[i], bz = this.lineZ[b] - this.lineZ[i];
            const cross = ax * bz - az * bx, la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), lc = Math.hypot(this.lineX[b] - this.lineX[a], this.lineZ[b] - this.lineZ[a]);
            this.lineR[i] = Math.abs(cross) < 1e-9 ? 1e6 : (la * lb * lc) / (2 * Math.abs(cross));
        }
        this.computeSpeedProfile();
    }

    // carro ou moto: muda a velocidade de referência dos adversários e as cores da linha ideal
    setVehicle(moto) {
        if (moto) this.computeSpeedProfile(1.2, 0.00001, 0.8, 0.75, 1.8);
        else this.computeSpeedProfile();
    }

    // velocidade de referência ao longo da linha ideal (curvas, frenagem e aceleração)
    computeSpeedProfile(gripG = 2.3, aeroK = 0.00042, brakeG = 4.2, accelG = 1.1, bankK = 4.1) {
        const N = this.n, v = new Float64Array(N), g = 9.81;
        for (let i = 0; i < N; i++) {
            // a_lat(v) = g*(gripG + aeroK*v²) = v²/R  →  v² = g*gripG / (1/R - g*aeroK)
            const inv = 1 / this.lineR[i] - g * aeroK;
            const gr = gripG + bankK * Math.sin(Math.abs(this.bank[i]));   // curva inclinada segura mais (medido na física)
            v[i] = inv <= 0 ? 95 : Math.min(95, Math.sqrt(g * gr / inv));
        }
        for (let pass = 0; pass < 2; pass++) {
            for (let k = 0; k < N; k++) { // frenagem: de trás para frente
                const i = (N - 1 - k + N * 4) % N, nx = (i + 1) % N;
                const lim = Math.sqrt(v[nx] * v[nx] + 2 * brakeG * g * (1 + v[nx] * v[nx] * 0.00009) * STEP);
                if (v[i] > lim) v[i] = lim;
            }
            for (let k = 0; k < N; k++) { // aceleração: de frente para trás
                const i = k % N, pv = (i - 1 + N) % N;
                const a = accelG * g * Math.max(0.15, 1 - v[pv] / 98);
                const lim = Math.sqrt(v[pv] * v[pv] + 2 * a * STEP);
                if (v[i] > lim) v[i] = lim;
            }
        }
        this.refSpeed = v;
    }
}

export const SURF = {
    asphalt: { name: 'asfalto', mu: 1, drag: 0, bump: 0 },
    kerb: { name: 'zebra', mu: 0.93, drag: 0.004, bump: 1 },
    runoff: { name: 'escape', mu: 0.95, drag: 0.002, bump: 0 },
    grass: { name: 'grama', mu: 0.45, drag: 0.06, bump: 2 },
    gravel: { name: 'brita', mu: 0.8, drag: 0.12, bump: 1.5 },   // segura o carro (não roda), mas freia bastante
};
