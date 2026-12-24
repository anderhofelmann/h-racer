// H-Racer — efeitos: marcas de pneu no asfalto, fumaça de pneu e poeira/grama levantada
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import * as THREE from './vendor/three.module.min.js';

const MARKS = 1600;

export class Effects {
    constructor(scene, track, quality = 1) {
        this.scene = scene; this.track = track;
        // marcas de pneu: retângulos escuros deitados no chão, reaproveitados em fila
        const mg = new THREE.PlaneGeometry(0.28, 1); mg.rotateX(-Math.PI / 2);
        const mm = new THREE.MeshBasicMaterial({ color: 0x0b0b0c, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        this.marks = new THREE.InstancedMesh(mg, mm, MARKS);
        this.marks.count = 0; this.marks.frustumCulled = false; this.marks.renderOrder = 1;
        scene.add(this.marks);
        this.markNext = 0;
        this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
        // partículas (fumaça e poeira), com transparência própria de cada uma
        this.N = quality >= 1 ? 600 : 260;
        const g = new THREE.BufferGeometry();
        this.pos = new Float32Array(this.N * 3); this.col = new Float32Array(this.N * 3); this.alpha = new Float32Array(this.N); this.size = new Float32Array(this.N);
        this.vel = new Float32Array(this.N * 3); this.life = new Float32Array(this.N); this.maxLife = new Float32Array(this.N); this.grow = new Float32Array(this.N);
        g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
        g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
        g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
        g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
        const pm = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false,
            uniforms: { scale: { value: innerHeight / 2 } },
            vertexShader: `attribute float alpha; attribute float size; attribute vec3 color; varying float vA; varying vec3 vC; uniform float scale;
                void main() { vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
            fragmentShader: `varying float vA; varying vec3 vC;
                void main() { vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; if (r > 1.0) discard; gl_FragColor = vec4(vC, vA * (1.0 - r) * (1.0 - r)); }`,
        });
        this.points = new THREE.Points(g, pm);
        this.points.frustumCulled = false;
        scene.add(this.points);
        this.pNext = 0;
        this.last = new Map();  // última posição de cada roda (para emendar as marcas)
    }

    // chuva: riscos caindo numa caixa que acompanha a câmera
    setRain(on, quality = 1) {
        if (this.rain) { this.scene.remove(this.rain); this.rain.geometry.dispose(); this.rain.material.dispose(); this.rain = null; }
        this.wet = on;
        if (!on) return;
        const n = quality >= 1 ? 2200 : 1000;
        this.rainN = n; this.rainPos = new Float32Array(n * 6);
        for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 70, y = Math.random() * 30, z = (Math.random() - 0.5) * 70; this.rainPos.set([x, y, z, x, y - 0.55, z], i * 6); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
        this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc9d2de, transparent: true, opacity: 0.32, depthWrite: false }));
        this.rain.frustumCulled = false;
        this.scene.add(this.rain);
    }
    rainUpdate(dt, cam) {
        if (!this.rain) return;
        const p = this.rainPos, fall = 19 * dt;
        this.rain.position.set(cam.x, cam.y - 12, cam.z);
        for (let i = 0; i < this.rainN; i++) {
            const o = i * 6;
            p[o + 1] -= fall; p[o + 4] -= fall;
            if (p[o + 4] < 0) { const x = (Math.random() - 0.5) * 70, z = (Math.random() - 0.5) * 70; p[o] = p[o + 3] = x; p[o + 2] = p[o + 5] = z; p[o + 1] = 30; p[o + 4] = 29.45; }
        }
        this.rain.geometry.attributes.position.needsUpdate = true;
    }

    clear() { this.marks.count = 0; this.markNext = 0; this.alpha.fill(0); this.life.fill(0); this.last.clear(); }

    addMark(x, y, z, x2, z2) {
        const dx = x2 - x, dz = z2 - z, len = Math.hypot(dx, dz);
        if (len < 0.05) return;
        this.v.set((x + x2) / 2, y + 0.042, (z + z2) / 2);   // o asfalto fica 2 cm acima da linha da pista
        this.q.setFromAxisAngle(this.up, Math.atan2(dx, dz));
        this.s.set(1, 1, len + 0.05);
        this.m4.compose(this.v, this.q, this.s);
        this.marks.setMatrixAt(this.markNext, this.m4);
        this.markNext = (this.markNext + 1) % MARKS;
        this.marks.count = Math.min(MARKS, this.marks.count + 1);
        this.marks.instanceMatrix.needsUpdate = true;
    }

    emit(x, y, z, vx, vy, vz, r, g, b, a, size, life, grow) {
        const i = this.pNext; this.pNext = (this.pNext + 1) % this.N;
        this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
        this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
        this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
        this.alpha[i] = a; this.size[i] = size; this.life[i] = life; this.maxLife[i] = life; this.grow[i] = grow;
    }

    // um carro: marcas e fumaça quando trava ou patina, poeira quando sai da pista
    car(key, car, y, dt) {
        const v = car.speed;
        for (let k = 0; k < 4; k++) {
            const t = car.tires[k], [wx, wz] = car.wheelPos(k), id = key + ':' + k;
            const onTrack = t.surface === 'asfalto' || t.surface === 'zebra';
            const sliding = onTrack && !this.wet && v > 4 && (t.lock || t.spin || t.slip > 0.92);
            const prev = this.last.get(id);
            if (sliding && prev && prev.on) {
                if (Math.hypot(wx - prev.x, wz - prev.z) > 0.6) { this.addMark(prev.x, y, prev.z, wx, wz); this.last.set(id, { x: wx, z: wz, on: true }); }
            } else this.last.set(id, { x: wx, z: wz, on: sliding });
            if (sliding && Math.random() < dt * (t.lock || t.spin ? 40 : 14)) {
                const c = 0.82 + Math.random() * 0.1;
                this.emit(wx, y + 0.25, wz, (Math.random() - 0.5) * 1.5, 0.6 + Math.random(), (Math.random() - 0.5) * 1.5, c, c, c, 0.35, 0.9, 1.6, 1.8);
            }
            // spray de água atrás das rodas na chuva
            if (this.wet && onTrack && v > 12 && k >= 2 && Math.random() < dt * Math.min(40, v * 0.7)) {
                const [fx, fz] = car.forward(), c = 0.78 + Math.random() * 0.1;
                this.emit(wx - fx * 0.4, y + 0.35, wz - fz * 0.4, -fx * v * 0.25 + (Math.random() - 0.5) * 2, 0.8 + Math.random() * 1.4, -fz * v * 0.25 + (Math.random() - 0.5) * 2, c, c, c + 0.03, 0.18, 1.1, 0.75, 2.6);
            }
            if ((t.surface === 'grama' || t.surface === 'brita') && v > 7 && Math.random() < dt * Math.min(50, v * 1.4)) {
                const grass = t.surface === 'grama';
                const [fx, fz] = car.forward();
                this.emit(wx, y + 0.2, wz, -fx * v * 0.15 + (Math.random() - 0.5) * 2, 1 + Math.random() * 1.5, -fz * v * 0.15 + (Math.random() - 0.5) * 2,
                    grass ? 0.45 : 0.62, grass ? 0.42 : 0.55, grass ? 0.28 : 0.45, 0.5, grass ? 0.7 : 0.9, 1.1, 1.4);
            }
        }
    }

    update(dt, scale) {
        for (let i = 0; i < this.N; i++) {
            if (this.life[i] <= 0) { if (this.alpha[i]) this.alpha[i] = 0; continue; }
            this.life[i] -= dt;
            const k = Math.max(0, this.life[i] / this.maxLife[i]);
            this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
            if (this.grow[i] === 0) {
                // pedaço sólido (faísca, carbono): cai com a gravidade e quica no chão
                this.vel[i * 3 + 1] -= 9.8 * dt;
                if (this.pos[i * 3 + 1] < 0.04) { this.pos[i * 3 + 1] = 0.04; this.vel[i * 3 + 1] *= -0.3; this.vel[i * 3] *= 0.6; this.vel[i * 3 + 2] *= 0.6; }
                this.alpha[i] = this.alpha[i] > 0 ? Math.min(this.alpha[i], 0.95 * Math.min(1, k * 3)) : 0;
                continue;
            }
            this.vel[i * 3] *= 1 - dt * 1.5; this.vel[i * 3 + 2] *= 1 - dt * 1.5; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * (1 - dt) - dt * 0.3;
            this.size[i] += this.grow[i] * dt;
            this.alpha[i] = this.alpha[i] > 0 ? Math.min(this.alpha[i], 0.5 * k) : 0;
        }
        const a = this.points.geometry.attributes;
        a.position.needsUpdate = a.alpha.needsUpdate = a.size.needsUpdate = a.color.needsUpdate = true;
        this.points.material.uniforms.scale.value = scale;
    }
}
