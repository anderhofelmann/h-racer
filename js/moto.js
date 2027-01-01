// H-Racer — moto de corrida em 3D com piloto, montada com formas simples
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
//
// Mesma interface do carro (carmodel.js). Eixos: +z para a frente, +x para a esquerda, +y para cima.
import * as THREE from './vendor/three.module.min.js';
import { MOTO_SPEC, COMPOUNDS } from './physics.js';

export function createMoto(opts = {}) {
    const ghost = !!opts.ghost;
    const mk = (color, rough = 0.45, metal = 0.1) => new THREE.MeshStandardMaterial({
        color, roughness: rough, metalness: metal, transparent: ghost, opacity: ghost ? 0.33 : 1, depthWrite: !ghost,
    });
    const paint = new THREE.Color(opts.paint || '#E9EDF3'), accent = new THREE.Color(opts.accent || '#FF6A2B');
    const M = {
        paint: mk(paint, 0.3, 0.3), accent: mk(accent, 0.35, 0.2), carbon: mk(0x15181d, 0.6, 0.2), tire: mk(0x111215, 0.9, 0),
        rim: mk(0x2c3038, 0.4, 0.7), metal: mk(0x8a9099, 0.35, 0.8), red: mk(0xff2222, 0.4, 0),
        suit: mk(0x1a1d24, 0.75, 0.05), glass: mk(0x0b1118, 0.1, 0.6), skin: mk(new THREE.Color(opts.helmet || '#FF6A2B'), 0.3, 0.3),
        stripe: mk(new THREE.Color(opts.helmet2 || '#FFFFFF'), 0.35, 0.2),
    };
    if (ghost) for (const m of Object.values(M)) { m.color.lerp(new THREE.Color(0x9fd8ff), 0.6); m.emissive = new THREE.Color(0x163a55); }

    const root = new THREE.Group();     // posição e direção
    const lean = new THREE.Group();     // inclinação: gira em volta do ponto em que o pneu toca o chão
    const body = new THREE.Group();     // carenagem e piloto (arfagem)
    root.add(lean); lean.add(body);
    const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = !ghost; parent.add(m); return m; };
    const box = (w, h, d, mat, x, y, z, rx = 0, parent = body) => { const m = add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent); m.rotation.x = rx; return m; };
    // membro do corpo: cápsula ligando dois pontos
    const limb = (a, b, r, mat, parent = body) => {
        const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va), len = d.length();
        const m = add(new THREE.CapsuleGeometry(r, len, 4, 10), mat, 0, 0, 0, parent);
        m.position.copy(va).addScaledVector(d, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        return m;
    };
    const blob = (rx, ry, rz, mat, x, y, z, rot = 0, parent = body) => { const m = add(new THREE.SphereGeometry(1, 20, 14), mat, x, y, z, parent); m.scale.set(rx, ry, rz); m.rotation.x = rot; return m; };

    // ── rodas ──
    const R = MOTO_SPEC.wheelR, compound = mk(0xF2C744, 0.5, 0);
    const wheels = [], wheelGroup = new THREE.Group(); lean.add(wheelGroup);
    for (const [z, w] of [[MOTO_SPEC.a, 0.12], [-MOTO_SPEC.b, 0.19]]) {
        const pivot = new THREE.Group(); pivot.position.set(0, R, z); wheelGroup.add(pivot);
        const spin = new THREE.Group(); pivot.add(spin);
        const tire = add(new THREE.TorusGeometry(R - w / 2, w / 2, 12, 32), M.tire, 0, 0, 0, spin); tire.rotation.y = Math.PI / 2;
        const rim = add(new THREE.TorusGeometry(R - w - 0.005, 0.014, 6, 32), M.accent, 0, 0, 0, spin); rim.rotation.y = Math.PI / 2;
        for (let k = 0; k < 5; k++) box(0.035, (R - w) * 2, 0.028, M.rim, 0, 0, 0, k * Math.PI / 5, spin);
        const disc = add(new THREE.CylinderGeometry(R * 0.5, R * 0.5, 0.012, 24), M.metal, 0.045, 0, 0, spin); disc.rotation.z = Math.PI / 2;
        if (!ghost) for (const s of [-1, 1]) { const band = add(new THREE.TorusGeometry(R - w / 2, 0.008, 5, 40), compound, s * w * 0.49, 0, 0, spin); band.rotation.y = Math.PI / 2; }
        wheels.push({ pivot, spin });
    }
    // garfo e balança
    for (const s of [-1, 1]) {
        limb([s * 0.085, R, MOTO_SPEC.a], [s * 0.085, 0.92, 0.45], 0.024, M.metal);
        limb([s * 0.12, R, -MOTO_SPEC.b], [s * 0.1, 0.46, -0.1], 0.03, M.carbon);
    }
    // ── motor, carenagem e tanque ──
    box(0.25, 0.26, 0.46, M.carbon, 0, 0.42, 0.03);
    box(0.12, 0.2, 0.34, M.metal, 0, 0.4, 0.1);
    // três visuais, como nos carros: original (arredondada), moderna (mais asas) e angulosa (facetada)
    const style = opts.style === 'moderno' || opts.style === 'anguloso' ? opts.style : 'original';
    const parts = { side: {}, wing: {} };   // peças que se soltam nas batidas
    const smoke = M.glass.clone(); smoke.transparent = true; smoke.opacity = ghost ? 0.25 : 0.38; smoke.depthWrite = false;   // bolha fumê: dá para ver através
    let screen, pipe;
    // cunha: largura e altura atrás (z-) e na frente (z+), para a carenagem angulosa
    const wedge = (wB, hB, wF, hF, len, mat, x, y, z, rx = 0) => {
        const g = new THREE.BoxGeometry(1, 1, len).toNonIndexed(), p = g.attributes.position;
        for (let k = 0; k < p.count; k++) { const fr = p.getZ(k) > 0; p.setX(k, p.getX(k) * (fr ? wF : wB)); p.setY(k, p.getY(k) * (fr ? hF : hB)); }
        g.computeVertexNormals();
        const m = add(g, mat, x, y, z); m.rotation.x = rx; return m;
    };
    if (style === 'anguloso') {
        for (const s of [-1, 1]) {
            const side = wedge(0.07, 0.24, 0.1, 0.44, 0.66, M.paint, s * 0.165, 0.57, 0.27, -0.12);
            const blade = wedge(0.02, 0.03, 0.035, 0.13, 0.62, M.accent, s * 0.225, 0.5, 0.25, -0.26);
            parts.side[s] = [side, blade, wedge(0.015, 0.02, 0.02, 0.07, 0.34, M.carbon, s * 0.228, 0.66, 0.2, 0.18)];
            parts.wing[s] = box(0.22, 0.014, 0.12, M.accent, s * 0.27, 0.7, 0.58, -0.12);
            parts.wing[s].rotation.z = -s * 0.22;
            const tip = box(0.016, 0.11, 0.12, M.carbon, s * 0.11, 0.004, 0, 0, parts.wing[s]); tip.rotation.x = 0;
        }
        parts.nose = wedge(0.34, 0.3, 0.08, 0.05, 0.42, M.paint, 0, 0.8, 0.66, 0.3);
        wedge(0.3, 0.12, 0.12, 0.08, 0.56, M.accent, 0, 0.31, 0.27, 0.06);                       // quilha
        screen = wedge(0.2, 0.012, 0.08, 0.012, 0.19, smoke, 0, 0.985, 0.57, -0.6);
        wedge(0.3, 0.2, 0.36, 0.26, 0.46, M.paint, 0, 0.8, 0.07);                                // tanque
        wedge(0.08, 0.04, 0.16, 0.05, 0.4, M.accent, 0, 0.93, 0.1, 0.06);
        wedge(0.07, 0.06, 0.26, 0.18, 0.62, M.paint, 0, 0.84, -0.5, 0.24);                       // rabeta em ponta
        parts.tail = [wedge(0.03, 0.02, 0.18, 0.06, 0.4, M.accent, 0, 0.94, -0.66, 0.32), box(0.1, 0.03, 0.03, M.red, 0, 0.9, -0.85)];
        for (const s of [-1, 1]) parts.tail.push(wedge(0.01, 0.015, 0.018, 0.07, 0.34, M.carbon, s * 0.11, 0.9, -0.62, 0.3));
        pipe = wedge(0.11, 0.11, 0.08, 0.08, 0.38, M.metal, -0.15, 0.58, -0.55, 0.22);
    } else {
        const modern = style === 'moderno';
        for (const s of [-1, 1]) {   // laterais da carenagem
            parts.side[s] = [blob(0.05, 0.24, 0.4, M.paint, s * 0.17, 0.57, 0.24, -0.12), blob(0.036, 0.07, 0.34, M.accent, s * 0.2, 0.5, 0.26, -0.2)];
            parts.wing[s] = box(0.16, 0.012, 0.11, M.carbon, s * 0.25, 0.7, 0.56, -0.15);   // asinhas
            if (modern) {   // asas em dois andares, fechadas na ponta, e o defletor na lateral
                box(0.17, 0.012, 0.1, M.carbon, 0, -0.1, 0.01, 0, parts.wing[s]);
                box(0.014, 0.115, 0.12, M.accent, s * 0.085, -0.05, 0.005, 0, parts.wing[s]);
                parts.side[s].push(blob(0.06, 0.07, 0.17, M.carbon, s * 0.2, 0.34, 0.16, 0.1), box(0.03, 0.05, 0.2, M.carbon, s * 0.15, 0.24, -0.34, -0.25));
            }
        }
        parts.nose = blob(0.18, 0.16, modern ? 0.3 : 0.26, M.paint, 0, 0.82, 0.56, 0.35);  // bico
        blob(0.15, 0.09, modern ? 0.38 : 0.3, M.accent, 0, 0.32, modern ? 0.18 : 0.26, 0.05);   // quilha
        screen = blob(0.1, 0.085, 0.03, smoke, 0, 0.975, 0.57, -0.9);
        blob(0.17, 0.14, 0.27, M.paint, 0, 0.8, 0.08);                     // tanque
        blob(0.06, 0.04, 0.24, M.accent, 0, 0.92, 0.1);
        blob(0.13, 0.1, 0.34, M.paint, 0, 0.8, -0.46, 0.22);               // rabeta
        parts.tail = [blob(0.1, 0.06, 0.2, M.accent, 0, 0.88, -0.66, 0.28), box(0.09, 0.045, 0.03, M.red, 0, 0.84, -0.86)];
        if (modern) for (const s of [-1, 1]) for (const [y, z] of [[0.95, -0.6], [0.99, -0.76]]) {   // aletas da rabeta
            const fin = box(0.012, 0.09, 0.09, M.carbon, s * 0.08, y, z, 0.5); fin.rotation.z = -s * 0.35; parts.tail.push(fin);
        }
        pipe = add(new THREE.CylinderGeometry(0.06, 0.045, 0.42, 14), M.metal, -0.15, 0.6, -0.55); pipe.rotation.x = Math.PI / 2 - 0.25;
    }
    screen.renderOrder = 3; screen.castShadow = false;
    parts.pipe = pipe;
    for (const s of [-1, 1]) limb([s * 0.07, 0.92, 0.45], [s * 0.26, 0.9, 0.36], 0.018, M.carbon);   // semiguidões
    // placa com o número
    let numTex = null;
    if (!ghost && opts.number != null) {
        const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96;
        const g = cv.getContext('2d'); g.fillStyle = '#F4F5F7'; g.fillRect(0, 0, 128, 96); g.fillStyle = '#0C0F14';
        g.font = '800 78px "Barlow Condensed", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(opts.number), 64, 52);
        numTex = new THREE.CanvasTexture(cv); numTex.colorSpace = THREE.SRGBColorSpace;
        const mat = new THREE.MeshStandardMaterial({ map: numTex, roughness: 0.4, side: THREE.DoubleSide });
        for (const s of [-1, 1]) { const p = add(new THREE.PlaneGeometry(0.22, 0.16), mat, s * 0.228, 0.62, 0.22); p.rotation.y = s * Math.PI / 2; }
        const front = add(new THREE.PlaneGeometry(0.16, 0.12), mat, 0, 0.84, 0.82); front.rotation.x = -0.5;
    }
    // ── piloto deitado sobre o tanque ──
    const rider = new THREE.Group(); body.add(rider);   // pernas e braços: saem da moto numa queda
    const torso = new THREE.Group(); body.add(torso);   // some na câmera do piloto (os olhos estão ali)
    for (const s of [-1, 1]) {
        limb([s * 0.1, 0.93, -0.3], [s * 0.22, 0.72, 0.12], 0.078, M.suit, rider);    // coxa
        limb([s * 0.22, 0.72, 0.12], [s * 0.2, 0.42, -0.24], 0.058, M.suit, rider);   // canela
        limb([s * 0.2, 0.42, -0.24], [s * 0.2, 0.4, -0.1], 0.045, M.carbon, rider);   // bota
        limb([s * 0.17, 1.15, 0.12], [s * 0.3, 0.98, 0.22], 0.056, M.suit, rider);    // braço
        limb([s * 0.3, 0.98, 0.22], [s * 0.24, 0.91, 0.37], 0.046, M.suit, rider);    // antebraço
        blob(0.04, 0.035, 0.055, M.carbon, s * 0.24, 0.9, 0.39, 0, rider);     // luva
        blob(0.062, 0.062, 0.062, M.accent, s * 0.18, 1.15, 0.11, 0, torso);   // ombreira
        blob(0.05, 0.035, 0.07, M.accent, s * 0.245, 0.72, 0.13, 0, rider);    // joelheira
    }
    limb([0, 0.96, -0.3], [0, 1.15, 0.1], 0.135, M.suit, torso);               // tronco
    blob(0.1, 0.085, 0.17, M.paint, 0, 1.25, -0.05, -0.45, torso);             // corcunda aerodinâmica
    const helmet = new THREE.Group(); helmet.position.set(0, 1.28, 0.3); body.add(helmet);
    blob(0.125, 0.125, 0.14, M.skin, 0, 0, 0, 0, helmet);
    blob(0.034, 0.127, 0.142, M.stripe, 0, 0.002, -0.002, 0, helmet);
    blob(0.105, 0.048, 0.06, M.glass, 0, 0.012, 0.105, 0.15, helmet);

    // painel (visto na câmera do piloto)
    const dispCanvas = document.createElement('canvas'); dispCanvas.width = 256; dispCanvas.height = 128;
    const dispTex = new THREE.CanvasTexture(dispCanvas); dispTex.colorSpace = THREE.SRGBColorSpace;
    if (!ghost) {
        const disp = add(new THREE.PlaneGeometry(0.17, 0.085), new THREE.MeshBasicMaterial({ map: dispTex }), 0, 0.965, 0.42);
        disp.rotation.set(-0.75, Math.PI, 0); disp.castShadow = false;
    }
    // sombra de contato
    if (!ghost) {
        const cs = document.createElement('canvas'); cs.width = 64; cs.height = 128;
        const cx = cs.getContext('2d'), gr = cx.createRadialGradient(32, 64, 4, 32, 64, 62);
        gr.addColorStop(0, 'rgba(0,0,0,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 64, 128);
        const sh = add(new THREE.PlaneGeometry(0.8, 2.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cs), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 0, 0.035, 0, root);
        sh.rotation.x = -Math.PI / 2; sh.castShadow = false; sh.renderOrder = 2;
    }

    // piloto caído no asfalto (cópia do piloto, deitada ao lado da moto)
    let fallen = null, down = false, riderOff = false;
    const makeFallen = () => {
        const g = new THREE.Group(), flat = new THREE.Group(), inner = new THREE.Group();
        for (const part of [rider, torso, helmet]) { const c = part.clone(true); c.visible = true; inner.add(c); }
        inner.position.set(0, -0.96, 0.1); flat.add(inner); flat.rotation.x = 0.49; flat.position.y = 0.2; g.add(flat);
        g.visible = false; root.add(g); return g;
    };
    const fair = { paint: paint.clone(), accent: accent.clone(), scratch: new THREE.Color(0x3a3d42) };
    let spinAngle = 0, angle = 0, prevYaw = null, isLow = false, forcaF = 0;
    // inclinação pela força centrífuga. Na corrida vem da aceleração lateral da física; no replay e no
    // fantasma, que não a gravam, é calculada pela curva do percurso.
    const tilt = (yaw, v, dt, ay, curva) => {
        if (prevYaw === null) prevYaw = yaw;
        let d = yaw - prevYaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        prevYaw = yaw;
        if (dt > 0) {
            // correções curtas são filtradas e força pequena (reta) quase não inclina; nas curvas fortes vale inteira
            let pedida = ay ?? v * (d / dt);
            if (curva !== undefined) pedida = Math.max(-curva - 2, Math.min(curva + 2, pedida));   // na reta, correção de direção não deita a moto
            forcaF += (pedida - forcaF) * Math.min(1, dt * (ay === undefined ? 4 : 7));
            const t = Math.max(0, Math.min(1, (Math.abs(forcaF) / 9.81 - 0.15) / 0.65));
            const util = forcaF * t * t * (3 - 2 * t);
            const want = Math.max(-1.05, Math.min(1.05, -Math.atan(util / 9.81)));
            angle += (want - angle) * Math.min(1, dt * 8);
        }
        lean.rotation.z = angle;
        lean.position.y = 0;
        // piloto joga o corpo para dentro da curva, mais quanto mais deitada a moto
        const fora = Math.max(0, Math.min(1, (Math.abs(angle) - 0.12) / 0.75)), lado = -Math.sign(angle);
        rider.position.x = lado * fora * 0.09;
        torso.position.x = lado * fora * 0.14; torso.position.y = -fora * 0.02;
        helmet.position.x = lado * fora * 0.19; helmet.position.y = 1.28 - fora * 0.05;
    };
    // moto no chão, deitada para o lado da queda, com o piloto jogado ao lado
    const setDown = (dir, thrown) => {
        down = !!dir; riderOff = down && thrown;
        rider.position.x = torso.position.x = torso.position.y = helmet.position.x = 0; helmet.position.y = 1.28;
        rider.visible = torso.visible = !riderOff; if (riderOff) helmet.visible = false;
        if (down) { angle = -dir * 1.42; lean.rotation.z = angle; lean.position.y = 0.24; }
        if (riderOff && !ghost) {
            fallen = fallen || makeFallen(); fallen.visible = true;
            fallen.position.set(-dir * 1.5, 0, -0.9); fallen.rotation.y = dir * 0.7;
            fallen.traverse((o) => { o.visible = true; });
        } else if (fallen) fallen.visible = false;
    };
    return {
        moto: true, redMat: M.red, eyeY: 1.36, eyeZ: -0.02,
        get leanAngle() { return angle; },
        get down() { return down; },
        setDown,
        setDamage(d) {
            if (!d) return;
            const side = d.frontSide || 1, f = d.front || 0, r = d.rear || 0;
            parts.wing[side].visible = f < 0.12; parts.wing[-side].visible = f < 0.45;
            screen.visible = f < 0.35;
            parts.side[side].forEach((m) => { m.visible = f < 0.6; });
            parts.nose.visible = f < 0.85;
            parts.tail.forEach((m) => { m.visible = r < 0.4; });
            parts.pipe.rotation.z = r > 0.25 || (d.engine || 0) > 0.6 ? 0.35 : 0;
            if (!ghost) {   // carenagem ralada
                const k = Math.min(0.6, (f + r) * 0.4);
                M.paint.color.copy(fair.paint).lerp(fair.scratch, k); M.accent.color.copy(fair.accent).lerp(fair.scratch, k);
                M.paint.roughness = 0.3 + k;
            }
            wheels[0].pivot.rotation.z = ((d.susp?.[0] || 0) - (d.susp?.[1] || 0)) * 0.12;
        },
        setMirrorTexture() {}, setHaloView() {}, setLow(on) { isLow = on; },
        get lowOn() { return isLow; },
        setCompound(c) { if (COMPOUNDS[c]) compound.color.set(COMPOUNDS[c].color); },
        root, body, helmet, wheels, wheelGroup, dispCanvas, dispTex,
        sync(car, y, dt) {
            const wasOff = riderOff;
            if (wasOff) helmet.visible = true;
            torso.visible = helmet.visible; rider.visible = true;
            if (fallen) fallen.visible = false;
            down = riderOff = false;
            if (wasOff) angle = forcaF = 0;   // levantou: a moto volta a ficar em pé
            root.position.set(car.x, y, car.z);
            root.rotation.order = 'YXZ';
            root.rotation.y = car.yaw;
            root.rotation.z = car.roll || 0;
            tilt(car.yaw, Math.max(0, car.vx), dt, car.replay ? undefined : car.ay || 0, car.curva);
            body.rotation.x = Math.max(-0.035, Math.min(0.035, -(car.gLon || 0) * 0.014));
            spinAngle += (car.vx / R) * dt;
            for (const w of wheels) w.spin.rotation.x = spinAngle;
            if (car.fall) setDown(car.fall.dir, true);
        },
        place(p) {
            const v = this.last ? Math.min(100, Math.hypot(p.x - this.last.x, p.z - this.last.z) * 60) : 0;
            this.last = { x: p.x, z: p.z };
            root.position.set(p.x, p.y, p.z); root.rotation.y = p.yaw; root.rotation.z = p.roll || 0;
            tilt(p.yaw, v, 1 / 60);
        },
    };
}
