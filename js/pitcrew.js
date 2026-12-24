// H-Racer — mecânicos nos boxes: esperam na frente da garagem e, na parada, correm para o carro
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import * as THREE from './vendor/three.module.min.js';
import { TEAMS } from './ai.js';
import { pitLaneOf } from './race.js';

const CREW = 8;
// onde cada mecânico trabalha, em relação ao carro (x = esquerda, z = frente): 4 rodas, 2 macacos, 2 auxiliares
const WORK = [[1.25, 1.62], [-1.25, 1.62], [1.25, -1.98], [-1.25, -1.98], [0, 3.6], [0.95, -3.0], [1.7, 0.2], [-1.7, 0.2]];

export class PitCrews {
    constructor(scene, track) {
        this.track = track; this.P = pitLaneOf(track); this.crews = [];
        const bodyG = new THREE.CylinderGeometry(0.21, 0.19, 0.6, 8), legG = new THREE.CylinderGeometry(0.17, 0.15, 0.62, 8), armG = new THREE.CylinderGeometry(0.06, 0.06, 0.55, 6);
        const headG = new THREE.SphereGeometry(0.15, 10, 8), legM = new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.8 });
        const helmetM = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 });
        TEAMS.forEach((team, t) => {
            const bodyM = new THREE.MeshStandardMaterial({ color: team.paint, roughness: 0.7 }), accM = new THREE.MeshStandardMaterial({ color: team.accent, roughness: 0.7 });
            const box = this.P.boxOf(t), figs = [];
            for (let k = 0; k < CREW; k++) {
                const g = new THREE.Group();
                // macacão: pernas escuras, tronco e braços na cor da equipe, capacete
                const l = new THREE.Mesh(legG, legM); l.position.y = 0.31; l.castShadow = true; g.add(l);
                const b = new THREE.Mesh(bodyG, bodyM); b.position.y = 0.92; b.castShadow = true; g.add(b);
                for (const sx of [1, -1]) { const a = new THREE.Mesh(armG, accM); a.position.set(sx * 0.27, 0.92, 0.05); a.rotation.x = -0.4; g.add(a); }
                const h = new THREE.Mesh(headG, helmetM); h.position.y = 1.36; h.castShadow = true; g.add(h);
                // posição de espera: fila na frente da garagem
                const idle = this.at(box - 5 + k * 1.4, this.P.boxLat + this.P.side * 2.6);
                g.position.copy(idle); scene.add(g);
                figs.push({ g, idle, cur: idle.clone(), phase: Math.random() * 6 });
            }
            this.crews.push(figs);
        });
    }
    // ponto da pista: s (m) e posição lateral
    at(s, lat) {
        const tr = this.track, i = ((Math.round(s / 2) % tr.n) + tr.n) % tr.n;
        return new THREE.Vector3(tr.x[i] + tr.leftX(i) * lat, tr.heightAt(i, lat), tr.z[i] + tr.leftZ(i) * lat);
    }
    // entities: carros da corrida; quem está parado na vaga recebe a equipe
    update(dt, entities) {
        const working = new Map();
        for (const e of entities) if (e.pit && (e.pit.phase === 'parado' || (e.pit.phase === 'faixa' && Math.abs(e.pit.s - this.P.boxOf(e.driver.team)) < 40))) working.set(e.driver.team, e);
        this.crews.forEach((figs, t) => {
            const e = working.get(t);
            figs.forEach((f, k) => {
                let target = f.idle;
                if (e) {
                    const c = e.car, [fx, fz] = c.forward(), [lx, lz] = c.left(), [wx, wz] = WORK[k];
                    target = new THREE.Vector3(c.x + lx * wx + fx * wz, f.idle.y, c.z + lz * wx + fz * wz);
                }
                // anda até o lugar (rápido na parada) e se mexe um pouco trabalhando
                f.cur.lerp(target, Math.min(1, dt * (e ? 6 : 2.5)));
                f.phase += dt * (e && e.pit.phase === 'parado' ? 14 : 2);
                const busy = e && e.pit.phase === 'parado';
                f.g.position.set(f.cur.x, f.cur.y + (busy ? Math.abs(Math.sin(f.phase)) * 0.05 : 0), f.cur.z);
                f.g.scale.y = busy && k < 4 ? 0.8 : 1;   // agachados nas rodas
                if (e) f.g.lookAt(e.car.x, f.g.position.y, e.car.z);
            });
        });
    }
}
