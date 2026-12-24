// H-Racer — o mundo em 3D: céu, luz, pista, zebras, grama, barreiras, arquibancada e árvores
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import * as THREE from './vendor/three.module.min.js';
import { STEP } from './track.js';

// texturas feitas no navegador (sem arquivos de imagem)
function canvasTex(w, h, draw, repeat = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = 8;
    return t;
}
function noise(x, w, h, base, spread, n) {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
        const v = (Math.random() - 0.5) * spread;
        x.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v)})`;
        x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
}

// fita ao longo da pista entre dois deslocamentos laterais (a, b), com altura por lado
function ribbon(track, a, b, opts = {}) {
    const N = track.n, pos = [], uv = [], col = [], idx = [];
    const filter = opts.filter || (() => true);
    const yA = opts.yA ?? 0.02, yB = opts.yB ?? 0.02;
    let v = 0, base = 0;
    const runs = [];
    let cur = null;
    for (let k = 0; k <= N; k++) {
        const i = k % N;
        if (filter(i)) { if (!cur) { cur = []; runs.push(cur); } cur.push(i); } else cur = null;
    }
    // junta a última com a primeira se a fita dá a volta
    if (runs.length > 1 && runs[0][0] === 0 && runs[runs.length - 1][runs[runs.length - 1].length - 1] === 0) {
        const last = runs.pop(); last.pop(); runs[0] = last.concat(runs[0]);
    }
    for (const run of runs) {
        if (run.length < 2) continue;
        for (let j = 0; j < run.length; j++) {
            const i = run[j];
            const lx = track.leftX(i), lz = track.leftZ(i), y = track.y[i];
            const ya = typeof yA === 'function' ? yA(i) : yA, yb = typeof yB === 'function' ? yB(i) : yB;
            pos.push(track.x[i] + lx * a, y + ya, track.z[i] + lz * a, track.x[i] + lx * b, y + yb, track.z[i] + lz * b);
            v = (run[0] + j) * STEP / (opts.vScale || 10);
            uv.push(0, v, opts.uWidth || 1, v);
            if (opts.color) { const c = opts.color(i, j); col.push(c[0], c[1], c[2], c[0], c[1], c[2]); }
            if (j > 0) { const q = base + j * 2; idx.push(q - 2, q - 1, q, q - 1, q + 1, q); }
        }
        base += run.length * 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (opts.color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

export function buildWorld(track, renderer, settings) {
    const scene = new THREE.Scene();
    const horizon = new THREE.Color('#C9D6E0');
    scene.fog = new THREE.Fog(horizon, 250, 2400);
    // céu: esfera com degradê
    const sky = new THREE.Mesh(new THREE.SphereGeometry(4500, 32, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color('#3E6FA8') }, mid: { value: horizon }, bottom: { value: new THREE.Color('#8A9A88') } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, pow(min(1.0, h * 2.2), 0.7)) : mix(mid, bottom, min(1.0, -h * 6.0)); gl_FragColor = vec4(c, 1.0); }',
    }));
    scene.add(sky);
    // luz do sol e do céu
    const hemi = new THREE.HemisphereLight(0xdfe9f5, 0x4a5a3a, 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.position.set(-300, 420, 200);
    sun.castShadow = !!settings.shadows;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 20; sc.far = 900;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    scene.add(sun); scene.add(sun.target);

    const half = track.width / 2;
    // asfalto
    const asphaltTex = canvasTex(256, 256, (x, w, h) => { noise(x, w, h, '#3D4148', 0.07, 7000); x.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < 6; i++) x.fillRect(0, Math.random() * h, w, 2); });
    asphaltTex.repeat.set(1, 1);
    const road = new THREE.Mesh(ribbon(track, half, -half, { vScale: 12, uWidth: 1.2 }), new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.92 }));
    road.receiveShadow = true; scene.add(road);
    // faixa dos boxes (autódromos): asfalto do lado dos boxes, da entrada (antes da linha) até a saída
    if (!track.street) {
        const L = track.length, inPit = (i) => { const s = i * 2; return s > L - 340 || s < 430; };
        const pa = -(half + 3.4), pb = -(half + 10.6);
        const pit = new THREE.Mesh(ribbon(track, pa, pb, { filter: inPit, vScale: 12, uWidth: 1.2, yA: 0.015, yB: 0.015 }), new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.92, color: 0xd8d8d8 }));
        pit.receiveShadow = true; scene.add(pit);
        const lines = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6 });
        for (const o of [pa, pb]) scene.add(new THREE.Mesh(ribbon(track, o + 0.12, o - 0.12, { filter: inPit, yA: 0.03, yB: 0.03 }), lines));
    }
    // faixas brancas das bordas
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.6 });
    for (const s of [1, -1]) scene.add(new THREE.Mesh(ribbon(track, s * (half - 0.15), s * (half - 0.45), { yA: 0.03, yB: 0.03 }), white));
    // zebras vermelhas e brancas nas curvas
    const kerbColor = (i) => (Math.floor(i * STEP / 2.5) % 2 ? [0.9, 0.9, 0.9] : [0.86, 0.13, 0.11]);
    const kerbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    for (const s of [1, -1]) {
        const m = new THREE.Mesh(ribbon(track, s * half, s * (half + track.kerb), { filter: (i) => track.hasKerb[i], color: kerbColor, yA: 0.035, yB: 0.07 }), kerbMat);
        m.receiveShadow = true; scene.add(m);
        // asfalto de escape logo depois da zebra
        scene.add(new THREE.Mesh(ribbon(track, s * (half + track.kerb), s * (half + track.kerb + 2.5), { filter: (i) => track.hasKerb[i], yA: 0.025, yB: 0.02 }), new THREE.MeshStandardMaterial({ color: 0x5a5e66, roughness: 0.95 })));
    }
    // grama dos dois lados, descendo até o chão
    const baseY = Math.min(...track.y) - 1.5;
    const street = track.street;
    const grassTex = canvasTex(256, 256, (x, w, h) => noise(x, w, h, street ? '#8A8D92' : '#4E7A3A', 0.12, 12000));
    grassTex.repeat.set(6, 1);
    const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 });
    for (const s of [1, -1]) {
        const g = new THREE.Mesh(ribbon(track, s * (half - 0.05), s * (half + 70), { yA: 0.0, yB: street ? 0 : (i) => (baseY - track.y[i]) * 0.7, vScale: 20, uWidth: 8 }), grassMat);
        g.receiveShadow = true; scene.add(g);
    }
    const groundTex = canvasTex(256, 256, (x, w, h) => noise(x, w, h, street ? '#6F7277' : '#48703A', 0.2, 12000));
    groundTex.repeat.set(400, 400);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(track.x.reduce((a, b) => a + b) / track.n, baseY - 0.4, track.z.reduce((a, b) => a + b) / track.n);
    ground.receiveShadow = true; scene.add(ground);
    // barreiras de pneus com faixas
    const ads = ['PNEUS ROCHA', 'CAFÉ TROPEIRO', 'H-RACER', 'BANCO SOL', 'OLEO VALE'];
    const wallTex = street
        ? canvasTex(512, 64, (x, w, h) => { x.fillStyle = '#C9CCD1'; x.fillRect(0, 0, w, h); const a = ads[Math.floor(Math.random() * ads.length)]; x.fillStyle = '#1F57C2'; x.fillRect(0, 10, w, 34); x.fillStyle = '#fff'; x.font = 'italic 800 26px "Barlow Condensed", Arial'; x.textAlign = 'center'; x.fillText(a + '   ·   ' + a, w / 2, 37); x.fillStyle = '#9A9DA3'; x.fillRect(0, h - 8, w, 8); })
        : canvasTex(128, 32, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#E8E8E8' : '#1F57C2'; x.fillRect(i * 16, 0, 16, h); } x.fillStyle = '#16181c'; x.fillRect(0, h * 0.62, w, h * 0.38); });
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8, side: THREE.DoubleSide });
    for (const s of [1, -1]) {
        const N = track.n, pos = [], uv = [], idx = [];
        for (let k = 0; k <= N; k++) {
            const i = k % N, x = track.x[i] + track.leftX(i) * s * track.wall, z = track.z[i] + track.leftZ(i) * s * track.wall, y = track.y[i];
            pos.push(x, y - 0.3, z, x, y + (street ? 1.3 : 1.0), z);
            uv.push(k * STEP / (street ? 24 : 6), 0, k * STEP / (street ? 24 : 6), 1);
            if (k > 0) { const q = k * 2; idx.push(q - 2, q, q - 1, q - 1, q, q + 1); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        const w = new THREE.Mesh(g, wallMat); w.castShadow = false; w.receiveShadow = true; scene.add(w); // sombra da parede de dois lados fazia riscos na grama
    }
    // linha de largada (xadrez) e grid
    const checker = canvasTex(64, 16, (x, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; x.fillRect(i * 4, j * 4, 4, 4); } }, false);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(track.width, 1.4), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.7 }));
    line.rotation.x = -Math.PI / 2; line.rotation.z = -track.heading[0] + Math.PI;
    line.position.set(track.x[0], track.y[0] + 0.035, track.z[0]); scene.add(line);
    for (let g = 1; g <= 10; g++) {
        const i = (track.n - Math.round((g * 8) / STEP)) % track.n, side = g % 2 ? 1 : -1;
        const slot = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.25), white);
        slot.rotation.x = -Math.PI / 2; slot.rotation.z = -track.heading[i];
        slot.position.set(track.x[i] + track.leftX(i) * side * 2.6, track.y[i] + 0.035, track.z[i] + track.leftZ(i) * side * 2.6);
        scene.add(slot);
    }
    // pórtico de largada
    const dark = new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.6 });
    const gantry = new THREE.Group();
    for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.5), dark); p.position.set(s * (half + 2), 3.5, 0); p.castShadow = true; gantry.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(track.width + 5, 1.2, 0.6), dark); beam.position.y = 7; beam.castShadow = true; gantry.add(beam);
    for (let k = 0; k < 5; k++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), new THREE.MeshBasicMaterial({ color: 0x3a0d0d })); l.position.set(-2 + k, 7, -0.31); l.rotation.y = Math.PI; gantry.add(l); }
    const brand = canvasTex(512, 64, (x, w, h) => { x.fillStyle = '#FF6A2B'; x.fillRect(0, 0, w, h); x.fillStyle = '#0D1016'; x.font = 'italic 800 46px "Barlow Condensed", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H-RACER · ' + track.name.replace(/^(Circuito|Autódromo)( de Rua)?( do| de)? /, '').toUpperCase(), w / 2, h / 2 + 2); }, false);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(track.width + 4, 0.9), new THREE.MeshBasicMaterial({ map: brand })); sign.position.set(0, 7, 0.31); gantry.add(sign);
    const sign2 = sign.clone(); sign2.position.z = -0.31; sign2.rotation.y = Math.PI; gantry.add(sign2);
    gantry.position.set(track.x[0], track.y[0], track.z[0]); gantry.rotation.y = track.heading[0]; scene.add(gantry);
    // arquibancada ao longo da reta (lado esquerdo) e prédio dos boxes (direito)
    const crowd = canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#39404d'; x.fillRect(0, 0, w, h); for (let i = 0; i < 1800; i++) { x.fillStyle = `hsl(${Math.random() * 360},35%,${40 + Math.random() * 20}%)`; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
    crowd.repeat.set(6, 1);
    const standMat = new THREE.MeshStandardMaterial({ map: crowd, roughness: 0.9 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xd8dde4, roughness: 0.5 });
    for (const [from, to, side, kind] of (street ? [[40, 260, 1, 'stand'], [40, 260, -1, 'pits']] : [[30, 330, 1, 'stand'], [-150, 10, 1, 'stand'], [40, 300, -1, 'pits']])) {
        const i0 = Math.round(from / STEP + track.n) % track.n, i1 = Math.round(to / STEP + track.n) % track.n;
        const mid = Math.round((from + to) / 2 / STEP + track.n) % track.n, len = to - from;
        const off = track.wall + (kind === 'stand' ? 9 : 14) + (street ? 4 : 0);
        const g = new THREE.Group();
        if (kind === 'stand') {
            for (let t = 0; t < 5; t++) { const step = new THREE.Mesh(new THREE.BoxGeometry(len, 1.2, 2.4), standMat); step.position.set(0, 0.6 + t * 1.2, t * 2.2); step.castShadow = true; step.receiveShadow = true; g.add(step); }
            const roof = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, 13), roofMat); roof.position.set(0, 9.5, 4.5); roof.castShadow = true; g.add(roof);
        } else {
            const b = new THREE.Mesh(new THREE.BoxGeometry(len, 6, 14), new THREE.MeshStandardMaterial({ color: 0xe9ecf0, roughness: 0.6 })); b.position.y = 3; b.castShadow = true; b.receiveShadow = true; g.add(b);
            const glass = new THREE.Mesh(new THREE.BoxGeometry(len - 2, 2, 14.2), new THREE.MeshStandardMaterial({ color: 0x2a3b4d, roughness: 0.15, metalness: 0.6 })); glass.position.y = 4.4; g.add(glass);
        }
        g.position.set(track.x[mid] + track.leftX(mid) * side * off, track.y[mid], track.z[mid] + track.leftZ(mid) * side * off);
        g.rotation.y = track.heading[mid] + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
        scene.add(g);
        void i0; void i1;
    }
    // placas de frenagem (150, 100, 50 m) antes das curvas lentas
    const boards = [];
    for (let i = 0; i < track.n; i++) {
        const a = track.refSpeed[i], b = track.refSpeed[(i + 1) % track.n];
        if (a > 55 && b < a && track.refSpeed[(i + 60) % track.n] < a - 20) {
            // fim da reta antes de uma frenagem forte
            if (!boards.length || (i - boards[boards.length - 1] + track.n) % track.n > 200) boards.push(i);
        }
    }
    const boardTex = (n) => canvasTex(64, 96, (x, w, h) => { x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, w, h); x.fillStyle = '#111'; x.font = '800 34px "Barlow Condensed", Arial'; x.textAlign = 'center'; x.fillText(String(n), w / 2, h / 2 + 12); }, false);
    const boardMats = { 150: boardTex(150), 100: boardTex(100), 50: boardTex(50) };
    track.brakeBoards = [];
    for (const start of boards) {
        // ponto de frenagem: onde a velocidade de referência começa a cair
        let j = start; while (track.refSpeed[(j + 1) % track.n] >= track.refSpeed[j] - 0.01 && (j - start) < 50) j++;
        for (const d of [150, 100, 50]) {
            const i = (j + Math.round((150 - d) / STEP)) % track.n;
            const side = track.curv[(j + 60) % track.n] > 0 ? -1 : 1; // do lado de fora da curva que vem
            const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.35), new THREE.MeshStandardMaterial({ map: boardMats[d], side: THREE.DoubleSide }));
            m.position.set(track.x[i] + track.leftX(i) * side * (half + 5), track.y[i] + 1.2, track.z[i] + track.leftZ(i) * side * (half + 5));
            m.rotation.y = track.heading[i] + Math.PI;
            scene.add(m);
        }
        track.brakeBoards.push(j);
    }
    // árvores (instanciadas) fora da área da pista
    if (street) {
        const bGeo = new THREE.BoxGeometry(1, 1, 1);
        const winTex = canvasTex(64, 128, (x, w, h) => { x.fillStyle = '#d9d4c8'; x.fillRect(0, 0, w, h); for (let r = 0; r < 16; r++) for (let c = 0; c < 4; c++) { x.fillStyle = Math.random() < 0.3 ? '#f3e2a6' : '#3a4656'; x.fillRect(4 + c * 15, 4 + r * 8, 10, 5); } });
        const bMat = new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.8 });
        const blds = new THREE.InstancedMesh(bGeo, bMat, 500);
        blds.castShadow = true; blds.receiveShadow = true;
        const m4b = new THREE.Matrix4(), qb = new THREE.Quaternion(), col = new THREE.Color();
        let nb = 0;
        for (let i = 0; i < track.n && nb < 500; i += 9) {
            for (const s of [1, -1]) {
                const d = track.wall + 8 + Math.random() * 6, w = 14 + Math.random() * 16, hgt = 9 + Math.random() * 34;
                const x = track.x[i] + track.leftX(i) * s * (d + w / 2), z = track.z[i] + track.leftZ(i) * s * (d + w / 2);
                // não deixa prédio em cima de outro trecho da pista
                let ok = true;
                for (let j = 0; j < track.n; j += 4) if ((track.x[j] - x) ** 2 + (track.z[j] - z) ** 2 < (track.wall + w * 0.75) ** 2) { ok = false; break; }
                if (!ok) continue;
                qb.setFromAxisAngle(new THREE.Vector3(0, 1, 0), track.heading[i]);
                m4b.compose(new THREE.Vector3(x, track.y[i] + hgt / 2, z), qb, new THREE.Vector3(w, hgt, 12 + Math.random() * 8));
                blds.setMatrixAt(nb, m4b);
                blds.setColorAt(nb, col.setHSL(0.08 + Math.random() * 0.06, 0.15, 0.55 + Math.random() * 0.3));
                nb++;
            }
        }
        blds.count = nb;
        scene.add(blds);
    }
    const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 3, 6), crownGeo = new THREE.ConeGeometry(2.6, 7, 7);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 }), 900);
    const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0x2f5a2c, roughness: 1 }), 900);
    crowns.castShadow = true;
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let i = 0; i < track.n; i++) { minX = Math.min(minX, track.x[i]); maxX = Math.max(maxX, track.x[i]); minZ = Math.min(minZ, track.z[i]); maxZ = Math.max(maxZ, track.z[i]); }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc3 = new THREE.Vector3();
    let count = 0, tries = 0;
    while (!street && count < 900 && tries < 20000) {
        tries++;
        const x = minX - 400 + Math.random() * (maxX - minX + 800), z = minZ - 400 + Math.random() * (maxZ - minZ + 800);
        let near = 1e9, ni = 0;
        for (let i = 0; i < track.n; i += 6) { const d = (track.x[i] - x) ** 2 + (track.z[i] - z) ** 2; if (d < near) { near = d; ni = i; } }
        if (Math.sqrt(near) < track.wall + 14) continue;
        const k = 0.7 + Math.random() * 0.8, y = Math.sqrt(near) < track.wall + 70 ? track.y[ni] - 0.5 : baseY;
        sc3.set(k, k, k);
        m4.compose(new THREE.Vector3(x, y + 1.5 * k, z), q, sc3); trunks.setMatrixAt(count, m4);
        m4.compose(new THREE.Vector3(x, y + 6 * k, z), q, sc3); crowns.setMatrixAt(count, m4);
        count++;
    }
    trunks.count = crowns.count = count;
    scene.add(trunks, crowns);
    // linha ideal (ajuda): verde onde acelera, vermelha onde freia
    const lineGeo = (() => {
        const N = track.n, pos = [], col = [], idx = [];
        for (let k = 0; k <= N; k++) {
            const i = k % N, lx = track.leftX(i), lz = track.leftZ(i), o = track.lineOff[i];
            const braking = track.refSpeed[(i + 4) % N] < track.refSpeed[i] - 0.25;
            const c = braking ? [1, 0.25, 0.2] : [0.2, 0.9, 0.5];
            for (const d of [0.35, -0.35]) pos.push(track.x[i] + lx * (o + d), track.y[i] + 0.04, track.z[i] + lz * (o + d));
            col.push(...c, ...c);
            if (k > 0) { const q2 = k * 2; idx.push(q2 - 2, q2 - 1, q2, q2 - 1, q2 + 1, q2); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        return g;
    })();
    const racingLine = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false }));
    racingLine.visible = !!settings.line;
    scene.add(racingLine);

    return { scene, sun, racingLine, sky, hemi, road, sunOffset: new THREE.Vector3(-120, 260, 90) };
}

// Clima e horário: céu, neblina, luzes e asfalto molhado
const ATMOS = {
    'seco-dia':     { top: '#3E6FA8', mid: '#C9D6E0', bottom: '#8A9A88', fog: '#C9D6E0', near: 250, far: 2400, hemi: [0xdfe9f5, 0x4a5a3a, 0.9], sun: [0xfff1dc, 2.2], sunPos: [-120, 260, 90], exp: 1.05 },
    'seco-tarde':   { top: '#27396B', mid: '#F2AE72', bottom: '#6E6450', fog: '#E3A57C', near: 220, far: 1900, hemi: [0xffd6b8, 0x3a3428, 0.62], sun: [0xffa860, 2.0], sunPos: [-300, 75, 170], exp: 1.0 },
    'chuva-dia':    { top: '#5B6470', mid: '#A2AAB3', bottom: '#5E665E', fog: '#9EA6AF', near: 40, far: 850, hemi: [0xcbd3dc, 0x3c4438, 1.05], sun: [0xe2e8ef, 0.5], sunPos: [-120, 260, 90], exp: 0.98 },
    'chuva-tarde':  { top: '#2C313A', mid: '#6E6561', bottom: '#3A3832', fog: '#625C59', near: 35, far: 650, hemi: [0xc4bcb4, 0x2e2c28, 1.0], sun: [0xd89870, 0.5], sunPos: [-300, 90, 170], exp: 1.02 },
};
export function applyAtmosphere(world, renderer, weather = 'seco', time = 'dia') {
    const a = ATMOS[weather + '-' + time] || ATMOS['seco-dia'];
    const u = world.sky.material.uniforms;
    u.top.value.set(a.top); u.mid.value.set(a.mid); u.bottom.value.set(a.bottom);
    world.scene.fog.color.set(a.fog); world.scene.fog.near = a.near; world.scene.fog.far = a.far;
    world.hemi.color.set(a.hemi[0]); world.hemi.groundColor.set(a.hemi[1]); world.hemi.intensity = a.hemi[2];
    world.sun.color.set(a.sun[0]); world.sun.intensity = a.sun[1];
    world.sunOffset.set(...a.sunPos);
    renderer.toneMappingExposure = a.exp;
    // asfalto molhado: mais escuro e brilhante (reflete o céu)
    const m = world.road.material, wet = weather === 'chuva';
    m.roughness = wet ? 0.38 : 0.92; m.metalness = wet ? 0.12 : 0; m.color.set(wet ? 0x9aa0a8 : 0xffffff);
    m.needsUpdate = true;
}
