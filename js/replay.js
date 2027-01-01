// H-Racer — replay: grava todos os carros 20 vezes por segundo e escolhe câmeras de TV
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
const HZ = 20, F = 14; // por carro: x, z, yaw, ângulo do volante, km/h, índice na pista, giro,
                      // e os danos daquele momento: asa dianteira, asa traseira, 4 suspensões, pneus furados (bits) + lado da asa
const COMP = ['macio', 'medio', 'duro', 'chuva'];

export class ReplayRecorder {
    constructor(entities) {
        this.entities = entities;
        this.frames = [];          // Float32Array por quadro
        this.acc = 0;
        this.max = HZ * 60 * 40;   // até 40 minutos
    }
    // chamado a cada passo da física (dt fixo)
    step(dt) {
        this.acc += dt;
        if (this.acc < 1 / HZ - 1e-9 || this.frames.length >= this.max) return;
        this.acc -= 1 / HZ;
        const n = this.entities.length, f = new Float32Array(n * F);
        this.entities.forEach((e, i) => {
            const c = e.car, o = i * F;
            f[o] = c.x; f[o + 1] = c.z; f[o + 2] = c.yaw; f[o + 3] = c.steerAngle; f[o + 4] = c.kmh; f[o + 5] = e.idx; f[o + 6] = c.rpm;
            const d = c.dmg;
            f[o + 7] = d.front; f[o + 8] = d.rear; f[o + 9] = d.susp[0]; f[o + 10] = d.susp[1]; f[o + 11] = d.susp[2]; f[o + 12] = d.susp[3];
            f[o + 13] = d.flat.reduce((b, x, k) => b | (x ? 1 << k : 0), 0) + ((d.frontSide || 0) < 0 ? 16 : 0) + Math.max(0, COMP.indexOf(c.compound)) * 32
                + (d.wheelOff || []).reduce((b, x, k) => b | (x ? 128 << k : 0), 0);   // rodas soltas
        });
        this.frames.push(f);
    }
    get duration() { return Math.max(0, (this.frames.length - 1) / HZ); }
    // estado interpolado do carro i no instante t (s)
    at(i, t) {
        const k = Math.max(0, Math.min(this.frames.length - 1, t * HZ)), k0 = Math.floor(k), k1 = Math.min(this.frames.length - 1, k0 + 1), a = k - k0;
        const A = this.frames[k0], B = this.frames[k1], o = i * F;
        let dy = B[o + 2] - A[o + 2];
        while (dy > Math.PI) dy -= 2 * Math.PI;
        while (dy < -Math.PI) dy += 2 * Math.PI;
        const L = (j) => A[o + j] + (B[o + j] - A[o + j]) * a;
        const bits = A[o + 13] | 0;
        const dmg = { front: A[o + 7], rear: A[o + 8], susp: [A[o + 9], A[o + 10], A[o + 11], A[o + 12]], flat: [0, 1, 2, 3].map((k) => !!(bits & (1 << k))), frontSide: bits & 16 ? -1 : 1, wheelOff: [0, 1, 2, 3].map((k) => !!(bits & (128 << k))) };
        return { x: L(0), z: L(1), yaw: A[o + 2] + dy * a, steerAngle: L(3), kmh: L(4), idx: Math.round(a < 0.5 ? A[o + 5] : B[o + 5]), rpm: L(6), dmg, compound: COMP[(bits >> 5) & 3] };
    }
}

// Câmeras de TV na beira da pista: uma a cada ~200 m, do lado de fora da curva, no alto
export function tvCameras(track) {
    const cams = [], every = Math.round(200 / 2);
    const pontos = [track.n - 30];                      // uma câmera atrás do grid, para a largada
    for (let i = 60; i < track.n - 20; i += every) pontos.push(i);   // as demais começam depois do pórtico
    for (const i of pontos) {
        let curv = 0;
        for (let k = -20; k <= 20; k++) curv += track.curv[(i + k + track.n) % track.n];
        // na reta da largada as arquibancadas ficam de um lado: a câmera vai para o lado dos boxes, que tem a vista livre
        const s = i / track.n * track.length, retaPrincipal = s < 360 || s > track.length - 170;
        const side = retaPrincipal ? track.pitSide : curv > 0 ? -1 : 1;  // curva para a esquerda: câmera do lado direito (fora)
        const off = side * (track.width / 2 + (track.street ? 2.0 : 9));
        cams.push({ i, x: track.x[i] + track.leftX(i) * off, z: track.z[i] + track.leftZ(i) * off, y: track.y[i] + (retaPrincipal ? 8 : track.street ? 4 : 6.5) });
    }
    return cams;
}
