// H-Racer — resgate depois de um acidente grave: viatura com giroflex vem pela beira da pista, socorristas
// atendem o piloto e o carro destruído é retirado. Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import * as THREE from './vendor/three.module.min.js';

const ARRIVE = 3.0, TRAVEL = 6.0, WORK = 16, LEAVE = 6;   // segundos: espera, viagem, atendimento, saída

export class Rescue {
    constructor(scene, track) { this.scene = scene; this.track = track; this.jobs = []; this.t = 0; }
    // começa um atendimento para o carro e (opcional) a função que some com o carro no fim
    start(entity, hideCar) {
        const tr = this.track, n = tr.nearest(entity.car.x, entity.car.z, entity.idx);
        const side = n.lat >= 0 ? 1 : -1;                    // a viatura vem pelo lado em que o carro parou
        const lane = side * (tr.width / 2 + 2.2);
        const g = new THREE.Group();
        const white = new THREE.MeshStandardMaterial({ color: 0xf3f4f6, roughness: 0.5 }), red = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.5 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x1d2229, roughness: 0.6 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.7, 4.8), white); body.position.y = 1.15; g.add(body);
        const cab = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.9, 1.0), dark); cab.position.set(0, 1.45, 2.05); g.add(cab);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.28, 4.82), red); stripe.position.y = 1.05; g.add(stripe);
        for (const [x, z] of [[0.9, 1.6], [-0.9, 1.6], [0.9, -1.6], [-0.9, -1.6]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 14), dark); w.rotation.z = Math.PI / 2; w.position.set(x, 0.38, z); g.add(w); }
        // giroflex: duas luzes que piscam
        const lights = [new THREE.MeshBasicMaterial({ color: 0xff2a2a }), new THREE.MeshBasicMaterial({ color: 0x2a7bff })];
        lights.forEach((m, k) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 0.3), m); l.position.set(k ? -0.45 : 0.45, 2.1, 1.6); g.add(l); });
        g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
        this.scene.add(g);
        // três socorristas de laranja
        const medics = [];
        const orange = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.7 }), helm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
        for (let k = 0; k < 3; k++) {
            const m = new THREE.Group();
            const b = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 1.15, 8), orange); b.position.y = 0.8; m.add(b);
            const h = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), helm); h.position.y = 1.5; m.add(h);
            m.visible = false; m.traverse((o) => { if (o.isMesh) o.castShadow = true; }); this.scene.add(m); medics.push(m);
        }
        this.jobs.push({ entity, t: 0, s0: n.s, lane, side, g, medics, lights, hideCar, done: false });
    }
    point(s, lat) {
        const tr = this.track, i = ((Math.round(s / 2) % tr.n) + tr.n) % tr.n;
        return { x: tr.x[i] + tr.leftX(i) * lat, y: tr.heightAt(i, lat), z: tr.z[i] + tr.leftZ(i) * lat, h: tr.heading[i] };
    }
    update(dt) {
        this.t += dt;
        for (const j of this.jobs) {
            if (j.done) continue;
            j.t += dt;
            const c = j.entity.car, t = j.t;
            // viatura: vem de 120 m atrás, passa pelo carro e para logo à frente (sem tapar a câmera), depois vai embora
            let s;
            if (t < ARRIVE) s = j.s0 - 120;
            else if (t < ARRIVE + TRAVEL) { const u = (t - ARRIVE) / TRAVEL; s = j.s0 - 120 + 132 * (1 - (1 - u) * (1 - u)); }
            else if (t < ARRIVE + TRAVEL + WORK) s = j.s0 + 12;
            else { const u = (t - ARRIVE - TRAVEL - WORK) / LEAVE; s = j.s0 + 12 + 200 * u * u; }
            const p = this.point(s, j.lane);
            j.g.position.set(p.x, p.y, p.z); j.g.rotation.y = p.h; j.g.visible = t >= ARRIVE && t < ARRIVE + TRAVEL + WORK + LEAVE;
            const blink = Math.floor(this.t * 6) % 2;
            j.lights[0].color.setHex(blink ? 0xff2a2a : 0x400a0a); j.lights[1].color.setHex(blink ? 0x10204a : 0x2a7bff);
            // socorristas: descem da viatura e cercam o carro; no fim voltam
            const working = t >= ARRIVE + TRAVEL && t < ARRIVE + TRAVEL + WORK;
            j.medics.forEach((m, k) => {
                m.visible = working;
                if (!working) return;
                const a = (k / 3) * Math.PI * 2 + 0.6, r = 1.9 + 0.2 * Math.sin(this.t * 2 + k);
                const tx = c.x + Math.cos(a) * r, tz = c.z + Math.sin(a) * r, u = Math.min(1, (t - ARRIVE - TRAVEL) / 2.5);
                m.position.set(p.x + (tx - p.x) * u, p.y, p.z + (tz - p.z) * u);
                m.lookAt(c.x, p.y, c.z);
            });
            // carro retirado quando o atendimento termina
            if (t >= ARRIVE + TRAVEL + WORK && j.hideCar) { j.hideCar(); j.hideCar = null; }
            if (t >= ARRIVE + TRAVEL + WORK + LEAVE) { j.done = true; this.scene.remove(j.g); j.medics.forEach((m) => this.scene.remove(m)); }
        }
    }
    clear() { for (const j of this.jobs) { this.scene.remove(j.g); j.medics.forEach((m) => this.scene.remove(m)); } this.jobs = []; }
}
