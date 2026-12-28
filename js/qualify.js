// H-Racer — classificação: os adversários fazem voltas lançadas (simuladas na mesma física)
// enquanto você faz as suas; o melhor tempo de cada um define o grid.
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import { Race } from './race.js';

export class QualiSim {
    constructor(track, shorts, difficulty, weather) {
        this.track = track; this.queue = shorts.slice(); this.difficulty = difficulty; this.weather = weather;
        this.times = {}; this.cur = null;
    }
    get done() { return !this.cur && !this.queue.length; }
    // avança a simulação até maxSteps passos; devolve true quando todos terminaram
    run(maxSteps) {
        let n = 0;
        while (n < maxSteps && !this.done) {
            if (!this.cur) {
                const s = this.queue.shift();
                // sozinho na pista: volta de saída + 2 voltas lançadas; vale a melhor
                const r = new Race(this.track, { mode: 'corrida', laps: 3, gridOrder: [s], difficulty: this.difficulty, weather: this.weather, assists: {}, damage: false });   // volta simulada: sem quebras nem acidentes
                r.phase = 'running'; r.lights = 0;
                for (const e of r.entities) e.reactT = 0;
                this.cur = { r, s, steps: 0 };
            }
            const c = this.cur, e = c.r.entities[0];
            c.r.step({}); c.r.events.length = 0; c.steps++; n++;
            if (e.finished || c.steps > 240 * 400) {
                // pequena variação de volta para volta, como na vida real
                this.times[c.s] = e.bestLap != null ? e.bestLap + (Math.random() - 0.3) * 0.35 : null;
                this.cur = null;
            }
        }
        return this.done;
    }
}
