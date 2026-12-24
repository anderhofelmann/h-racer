// H-Racer — carro fantasma: grava a volta e guarda a melhor (por pista) no navegador
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later

const RATE = 1 / 20;   // 20 pontos por segundo

export class GhostRecorder {
    constructor() { this.reset(); }
    reset() { this.frames = []; this.next = 0; }
    // t: tempo desde a linha; s: metros andados na volta
    add(t, s, x, y, z, yaw) {
        if (t < this.next) return;
        this.frames.push([+t.toFixed(3), +s.toFixed(1), +x.toFixed(2), +y.toFixed(2), +z.toFixed(2), +yaw.toFixed(4)]);
        this.next = t + RATE;
    }
}

export function loadBest(trackId) {
    try { return JSON.parse(localStorage.getItem('hracer.melhor.' + trackId) || 'null'); } catch { return null; }
}
export function saveBest(trackId, time, frames, splits) {
    try { localStorage.setItem('hracer.melhor.' + trackId, JSON.stringify({ time, frames, splits, when: Date.now() })); } catch {}
}

// posição do fantasma no tempo t
export function ghostAt(best, t) {
    const f = best.frames;
    if (!f || f.length < 2 || t > best.time) return null;
    let lo = 0, hi = f.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (f[m][0] <= t) lo = m; else hi = m; }
    const a = f[lo], b = f[hi], k = Math.max(0, Math.min(1, (t - a[0]) / Math.max(1e-6, b[0] - a[0])));
    let dy = b[5] - a[5];
    while (dy > Math.PI) dy -= 2 * Math.PI;
    while (dy < -Math.PI) dy += 2 * Math.PI;
    return { x: a[2] + (b[2] - a[2]) * k, y: a[3] + (b[3] - a[3]) * k, z: a[4] + (b[4] - a[4]) * k, yaw: a[5] + dy * k };
}

// tempo que a melhor volta levou para chegar a s metros (para a diferença ao vivo)
export function ghostTimeAt(best, s) {
    const f = best.frames;
    if (!f || f.length < 2) return null;
    let lo = 0, hi = f.length - 1;
    if (s <= f[0][1]) return f[0][0];
    if (s >= f[hi][1]) return f[hi][0];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (f[m][1] <= s) lo = m; else hi = m; }
    const a = f[lo], b = f[hi];
    return a[0] + (b[0] - a[0]) * ((s - a[1]) / Math.max(1e-6, b[1] - a[1]));
}
