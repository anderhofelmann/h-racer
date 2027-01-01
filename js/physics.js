// H-Racer — física do carro de fórmula
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
//
// Modelo de 4 rodas no plano da pista, a 240 passos por segundo:
//  - pneus com curva de aderência (Pacejka simplificado), limite combinado
//    (frear ou acelerar tira aderência lateral), relaxação, carga, temperatura e desgaste;
//  - aerodinâmica: pressão que cresce com a velocidade, arrasto, vácuo e asa móvel (DRS);
//  - transferência de peso na freada, aceleração e curva;
//  - motor com curva de potência, câmbio de 8 marchas, freios com balanço;
//  - ajudas opcionais: ABS, controle de tração, câmbio automático, direção suavizada.
// Sem dependências: roda no navegador e no Node (testes).

export const DT = 1 / 240;
const G = 9.81, RHO = 1.2;

export const SPEC = {
    mass: 798,            // kg com piloto, sem combustível
    fuelStart: 40,        // kg
    iz: 1250,             // inércia de giro (kg·m²)
    a: 1.62, b: 1.98,     // centro de massa até o eixo dianteiro / traseiro (m)
    h: 0.28,              // altura do centro de massa (m)
    trackF: 1.60, trackR: 1.55,
    wheelR: 0.36,
    clA: 4.4, cdA: 1.30,  // aerodinâmica
    clADrs: 3.9, cdADrs: 1.08,
    aeroFront: 0.44,      // parte da pressão aerodinâmica na dianteira
    powerMax: 760e3,      // W
    rpmIdle: 4000, rpmPeak: 11500, rpmMax: 12500,
    gears: [17.85, 14.85, 12.36, 10.28, 8.55, 7.12, 5.92, 4.92], // redução total (câmbio × diferencial)
    shiftTime: 0.045,
    eff: 0.92,
    brakeMax: 42000,      // força de freio máxima nas 4 rodas (N)
    brakeFront: 0.57,
    mu0: 1.95,            // aderência do pneu slick no ponto
    loadRef: 4000, loadSens: 0.08,
    pacB: 10.5, pacC: 1.9,
    relax: 0.45,          // comprimento de relaxação do pneu (m)
    crr: 0.015,
};

// moto de corrida (1000 cc): leve, potente, freia e vira com menos aderência que o carro e deita nas curvas.
// No modelo, as "quatro rodas" ficam quase na mesma linha (bitola mínima) e não há transferência de peso lateral.
export const MOTO_SPEC = {
    ...SPEC,
    moto: true,
    mass: 232, fuelStart: 17, iz: 62,
    a: 0.70, b: 0.73, h: 0.58, trackF: 0.08, trackR: 0.08, wheelR: 0.31,
    clA: 0.22, cdA: 0.34, clADrs: 0.22, cdADrs: 0.34, aeroFront: 0.5,
    powerMax: 195e3, rpmIdle: 5500, rpmPeak: 15500, rpmMax: 17000,
    gears: [13.9, 11.2, 9.3, 7.9, 6.75, 5.85],
    brakeMax: 3400, brakeFront: 0.7, engineBrakeK: 0.22,
    mu0: 1.8, loadRef: 1100, muLat: 1.5,
    relax: 0.24, heatK: 3.4, wearK: 0.3,
};

// aderência pela temperatura (ponto ideal ~100 °C)
// Acerto do carro: asa (1 a 9), balanço de freio (% na dianteira) e marchas (-2 curtas … +2 longas)
export const SETUP_DEFAULT = { wing: 5, brakeBias: 57, gearing: 0 };
export function applySetup(setup = {}, SPEC_ = SPEC) {
    const st = { ...SETUP_DEFAULT, ...setup }, k = st.wing - 5, g = st.gearing;
    return {
        ...SPEC_,
        clA: SPEC_.clA * (1 + 0.045 * k), cdA: SPEC_.cdA * (1 + 0.04 * k),
        clADrs: SPEC_.clADrs * (1 + 0.045 * k), cdADrs: SPEC_.cdADrs * (1 + 0.04 * k),
        brakeFront: SPEC_.moto ? SPEC_.brakeFront + (st.brakeBias - SETUP_DEFAULT.brakeBias) / 100 : st.brakeBias / 100,
        gears: SPEC_.gears.map((r) => r * (1 - 0.035 * g)),
    };
}

// Compostos de pneu: aderência no seco, ritmo de desgaste e cor da faixa lateral
export const COMPOUNDS = {
    macio: { name: 'Macio', color: '#FF4B3E', grip: 1.035, wear: 1.8 },
    medio: { name: 'Médio', color: '#F2C744', grip: 1.0, wear: 1.0 },
    duro: { name: 'Duro', color: '#EEF1F6', grip: 0.968, wear: 0.55 },
    chuva: { name: 'Chuva', color: '#39C8FF', grip: 0.9, wear: 1.3 },
};
// pneu gasto: perde um pouco aos poucos e bem mais no fim da vida ("cai")
export function wearGrip(w) { return 1 - 0.06 * w - (w > 0.72 ? 1.1 * Math.pow(w - 0.72, 1.5) : 0); }
// multiplicador de aderência do composto, conforme a pista (wet = aderência da pista < 1)
export function tyreMul(compound, trackGrip) {
    const wet = trackGrip < 1;
    if (compound === 'chuva') return wet ? 1.19 : COMPOUNDS.chuva.grip;
    return wet ? 1 : COMPOUNDS[compound].grip;
}
export function tempGrip(t) { return Math.max(0.82, 1 - 0.00008 * (t - 100) * (t - 100)); }

// potência do motor (W) pelo giro
export function enginePower(rpm, s = SPEC) {
    if (rpm <= s.rpmIdle) return s.powerMax * 0.42 * rpm / s.rpmIdle;
    if (rpm <= s.rpmPeak) return s.powerMax * (0.42 + 0.58 * Math.pow((rpm - s.rpmIdle) / (s.rpmPeak - s.rpmIdle), 0.75));
    return s.powerMax * (1 - 0.06 * (rpm - s.rpmPeak) / (s.rpmMax - s.rpmPeak));
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

export class Car {
    constructor(opts = {}) {
        this.moto = !!opts.moto;
        this.s = applySetup(opts.setup, this.moto ? MOTO_SPEC : SPEC);
        // danos por peça (0 inteira … 1 destruída): asas, suspensão de cada roda, pneu furado e motor
        this.dmg = { front: 0, rear: 0, susp: [0, 0, 0, 0], flat: [false, false, false, false], engine: 0, wheelOff: [false, false, false, false], suspRun: [0, 0, 0, 0] };
        this.reset(opts.x || 0, opts.z || 0, opts.yaw || 0);
        this.fuel = this.moto ? MOTO_SPEC.fuelStart : opts.fuel ?? SPEC.fuelStart;
        this.assists = Object.assign({ abs: true, tc: true, autoGear: true, steerHelp: true }, opts.assists || {});
        this.compound = opts.compound || 'medio';
        this.wearMul = opts.wearMul ?? 1;      // 0 = sem desgaste, 1 = normal, 2 = alto
    }
    // compatibilidade: "damage" é a asa dianteira
    get damage() { return this.dmg.front; }
    set damage(v) { this.dmg.front = v; }
    // conserto nos boxes: asas e suspensão (o motor não tem conserto durante a corrida)
    repair() { const d = this.dmg; d.front = 0; d.rear = 0; d.susp = [0, 0, 0, 0]; d.frontSide = 0; d.wheelOff = [false, false, false, false]; d.suspRun = [0, 0, 0, 0]; }
    // pneus novos (parada nos boxes): frios e sem desgaste
    changeTires(compound) {
        this.compound = compound;
        for (const t of this.tires) { t.wear = 0; t.temp = 62; }
        this.dmg.flat = [false, false, false, false];   // pneu furado sai junto
    }

    reset(x, z, yaw) {
        // Convenção (mão direita, y para cima): yaw 0 = andando para +z; yaw cresce girando à esquerda.
        // No carro: vx para a frente, vy para a esquerda, r positivo = girando à esquerda.
        this.x = x; this.z = z; this.yaw = yaw;
        this.fall = null; this.lat = 0; this.slipT = 0;
        this.vx = 0; this.vy = 0; this.r = 0;
        this.gear = 1; this.rpm = this.s.rpmIdle; this.shiftT = 0;
        this.steer = 0; this.steerAngle = 0;
        this.ax = 0; this.ay = 0;                 // acelerações (m/s²), filtradas, para a transferência de peso
        this.drs = false;
        this.tires = [0, 1, 2, 3].map(() => ({ temp: 80, wear: 0, fy: 0, fz: 2000, slip: 0, alpha: 0, lock: false, spin: false, surface: 'asfalto' }));
        this.distance = 0;
    }

    get speed() { return Math.hypot(this.vx, this.vy); }
    get kmh() { return this.speed * 3.6; }
    forward() { return [Math.sin(this.yaw), Math.cos(this.yaw)]; }
    left() { return [Math.cos(this.yaw), -Math.sin(this.yaw)]; }
    right() { return [-Math.cos(this.yaw), Math.sin(this.yaw)]; }

    // posição de cada roda no mundo (0 DE, 1 DD, 2 TE, 3 TD)
    wheelPos(i) {
        const s = this.s, [fx, fz] = this.forward(), [lx, lz] = this.left();
        const lon = i < 2 ? s.a : -s.b, lat = (i % 2 === 0 ? 1 : -1) * (i < 2 ? s.trackF : s.trackR) / 2; // rodas pares à esquerda
        return [this.x + fx * lon + lx * lat, this.z + fz * lon + lz * lat];
    }

    gearRatio() { return this.gear === -1 ? 15.5 : this.s.gears[this.gear - 1]; }   // -1 = ré

    shift(d) {
        // ré: reduzindo da 1ª com o carro parado; da ré, subindo volta para a 1ª
        if (this.gear === -1) { if (d > 0) { this.gear = 1; this.shiftT = this.s.shiftTime; } return; }
        if (d < 0 && this.gear === 1) { if (Math.abs(this.vx) < 1.5) { this.gear = -1; this.shiftT = this.s.shiftTime; } return; }
        const ng = clamp(this.gear + d, 1, this.s.gears.length);
        // proteção do câmbio: recusa a redução que levaria o motor muito além do limite
        if (d < 0) { const rpmNew = Math.abs(this.vx / this.s.wheelR) * 60 / (2 * Math.PI) * this.s.gears[ng - 1]; if (rpmNew > this.s.rpmMax + 900) { this.shiftRefused = true; return; } }
        if (ng !== this.gear && this.shiftT <= 0) { this.gear = ng; this.shiftT = this.s.shiftTime; }
    }

    // input: {throttle 0..1, brake 0..1, steer -1..1 (direita +), drs bool, upshift, downshift}
    // env: {surface(x,z) -> {mu, drag, bump}, slope (subida em m/m na direção do carro), draft 0..1, drsZone bool}
    step(input, env) {
        if (this.moto) return this.stepMoto(input, env);
        const s = this.s, dt = DT;
        const m = s.mass + this.fuel;
        const v = this.speed;
        const as = this.assists;

        // ── direção ──
        let target = clamp(input.steer || 0, -1, 1);
        if (as.steerHelp) {
            // teclado: o volante gira suave e vira menos em alta velocidade
            const rate = 3.2 * dt;
            this.steer += clamp(target - this.steer, -rate, rate);
        } else this.steer = target;
        // entre-eixos menor vira mais com o mesmo ângulo: na moto o guidão esterça proporcionalmente menos
        const maxAngle = (as.steerHelp ? 0.32 / (1 + v / 26) + 0.02 : 0.30 / (1 + v / 70)) * (s.moto ? (s.a + s.b) / 3.6 : 1);
        this.steerAngle = -this.steer * maxAngle;   // volante para a direita = rodas para a direita (ângulo negativo)
        // suspensão dianteira torta: o carro puxa para o lado da roda danificada
        this.steerAngle += (this.dmg.susp[0] - this.dmg.susp[1]) * 0.035 * (1 + v / 60);

        // ── câmbio ──
        if (this.shiftT > 0) this.shiftT -= dt;
        if (this.spinOutT > 0) this.spinOutT -= dt;
        const wheelRpm = (this.vx / s.wheelR) * 60 / (2 * Math.PI);
        if (as.autoGear) {
            // câmbio automático: segurar o freio com o carro parado engata a ré; acelerar parado volta para a 1ª
            const stopped = Math.abs(this.vx) < 0.8;
            if (this.gear >= 1 && stopped && (input.brake || 0) > 0.5 && (input.throttle || 0) < 0.05) {
                this.revHold = (this.revHold || 0) + dt;
                if (this.revHold > 0.45) { this.gear = -1; this.revHold = 0; }
            } else this.revHold = 0;
            if (this.gear === -1) { if (stopped && (input.throttle || 0) > 0.1) this.gear = 1; }
            else if (this.rpm > s.rpmMax - 350 && this.gear < s.gears.length) this.shift(1);
            else if (this.gear > 1) {
                const down = Math.abs(wheelRpm) * s.gears[this.gear - 2];
                const brk = (input.brake || 0) > 0.3;
                const k = s.rpmMax / 12500;
                if (down < (brk ? 11200 : 9200) * k && this.rpm < (brk ? 10200 : 8000) * k) this.shift(-1);
            }
        } else {
            if (input.upshift) this.shift(1);
            if (input.downshift) this.shift(-1);
        }
        const rawRpm = Math.abs(wheelRpm) * this.gearRatio();
        // giro acima do limite (redução cedo demais no manual, limitador por muito tempo) estraga o motor
        if (rawRpm > s.rpmMax + 400) this.dmg.engine = Math.min(1, this.dmg.engine + (rawRpm - s.rpmMax - 400) * 6e-7);
        else if (rawRpm > s.rpmMax - 50 && (input.throttle || 0) > 0.9) this.dmg.engine = Math.min(1, this.dmg.engine + dt * 0.0016);
        // esforço do motor (só no carro do jogador): sobe com muito tempo perto do limite de giro e pé no fundo,
        // esfria quando o piloto alivia ou troca de marcha antes. Esforço alto por muito tempo desgasta o motor aos poucos.
        if (this.engineWear) {
            const hi = rawRpm / s.rpmMax, thr = input.throttle || 0;
            // perto do limitador (95% → 98,5% do giro máximo) esquenta; abaixo disso esfria
            const heat = thr > 0.8 ? clamp((hi - 0.95) / 0.035, 0, 1) * thr : 0;
            this.engStress = clamp((this.engStress || 0) + dt * (heat * 0.024 - (1 - heat) * 0.012), 0, 1);
            if (this.engStress > 0.6) this.dmg.engine = Math.min(1, this.dmg.engine + dt * 0.0016 * (this.engStress - 0.6) / 0.4);
        }
        this.rpm = clamp(rawRpm, s.rpmIdle, s.rpmMax + 300);

        // ── asa móvel: abre só na zona, fecha ao frear ──
        if (!env.drsZone || (input.brake || 0) > 0.05) this.drs = false;
        else if (input.drs) this.drs = true;

        // ── aerodinâmica ──
        const draft = clamp(env.draft || 0, 0, 1);
        if (this.dmg.rear > 0.5) this.drs = false;   // asa traseira quebrada: a asa móvel não funciona
        const clA = (this.drs ? s.clADrs : s.clA) * (1 - 0.25 * draft) * (1 - 0.2 * this.dmg.front) * (1 - 0.18 * this.dmg.rear);   // asa quebrada: menos pressão
        const cdA = (this.drs ? s.cdADrs : s.cdA) * (1 - 0.35 * draft);
        const down = 0.5 * RHO * clA * v * v;
        const drag = 0.5 * RHO * cdA * v * v;
        const aeroF = (this.drs ? 0.48 : s.aeroFront) - 0.1 * this.dmg.front + 0.1 * this.dmg.rear;   // dianteira quebrada sai de frente; traseira quebrada escapa de traseira

        // ── cargas por roda (estática + aero + transferência) ──
        const L = s.a + s.b;
        // pista inclinada (env.bank: rad no referencial do carro, > 0 = esquerda mais alta): na curva, a força
        // para fora aperta o carro contra o piso (mais carga nos pneus) e a gravidade puxa para o lado de dentro
        const bank = env.bank || 0;
        const bankLoad = Math.cos(bank) + clamp(-this.ay * Math.sin(bank) / G, -0.15, 0.9);
        const wF = m * G * s.b / L * bankLoad, wR = m * G * s.a / L * bankLoad;
        const dLon = m * this.ax * s.h / L;                 // acelerando: passa peso para trás
        const fzAxle = [wF + down * aeroF - dLon, wR + down * (1 - aeroF) + dLon];
        const latF = s.moto ? 0 : m * this.ay * s.h / s.trackF * 0.48, latR = s.moto ? 0 : m * this.ay * s.h / s.trackR * 0.52;   // a moto deita: não joga peso para o lado
        // ay > 0 = acelerando para a esquerda (curva à esquerda): carga vai para as rodas da direita
        const fz = [fzAxle[0] / 2 - latF, fzAxle[0] / 2 + latF, fzAxle[1] / 2 - latR, fzAxle[1] / 2 + latR].map(f => Math.max(50, f));

        // ── forças pedidas: motor e freio ──
        // na ré com câmbio automático, o freio acelera para trás e o acelerador freia
        const revAuto = this.gear === -1 && as.autoGear;
        const thr = clamp((revAuto ? input.brake : input.throttle) || 0, 0, 1), brk = clamp((revAuto ? input.throttle : input.brake) || 0, 0, 1);
        let drive = 0;
        if (this.shiftT <= 0 && this.rpm < s.rpmMax + 100) {
            const omegaWheel = Math.max(2, Math.abs(this.vx)) / s.wheelR;
            const p = enginePower(this.rpm, s) * thr * s.eff * (1 - 0.4 * this.dmg.engine);   // motor danificado perde potência
            const torqueWheel = p / Math.max(omegaWheel, (s.rpmIdle * 2 * Math.PI / 60) / this.gearRatio());
            drive = torqueWheel / s.wheelR;
            drive = Math.min(drive, 18000); // embreagem/partida: limita o tranco em baixa
            if (s.moto) drive = Math.min(drive, 0.93 * m * G * s.b / s.h);   // antiempinada: a roda da frente não sai do chão
            if (this.gear === -1) drive = this.vx < -8 ? 0 : -Math.min(drive, 6000);   // ré: devagar, até uns 29 km/h
        }
        // freio-motor ao tirar o pé
        const engineBrake = thr < 0.05 && this.vx > 1 ? (900 + 2.2 * this.rpm / 100) * (s.engineBrakeK ?? 1) : 0;
        const brakeF = s.moto ? Math.min(brk * s.brakeMax, 0.95 * m * G * s.a / s.h) : brk * s.brakeMax;   // na moto: sem levantar a traseira
        const brakeReq = [brakeF * s.brakeFront / 2, brakeF * s.brakeFront / 2, brakeF * (1 - s.brakeFront) / 2 + engineBrake / 2, brakeF * (1 - s.brakeFront) / 2 + engineBrake / 2];

        // ── pneus ──
        const vxEff = Math.max(Math.abs(this.vx), 4);
        const sinD = Math.sin(this.steerAngle), cosD = Math.cos(this.steerAngle);
        let Fx = 0, Fy = 0, Mz = 0, power = 0;
        for (let i = 0; i < 4; i++) {
            const t = this.tires[i];
            const front = i < 2;
            const lon = front ? s.a : -s.b, lat = (i % 2 === 0 ? 1 : -1) * (front ? s.trackF : s.trackR) / 2; // esquerda +
            const [wx, wz] = this.wheelPos(i);
            const surf = env.surface ? env.surface(wx, wz) : { mu: 1, drag: 0, bump: 0, name: 'asfalto' };
            t.surface = surf.name || 'asfalto';
            t.fz = fz[i];
            // velocidade do ponto de contato no carro
            const cvx = this.vx - this.r * lat, cvy = this.vy + this.r * lon;
            // no referencial da roda
            const d = front ? this.steerAngle : 0;
            const wvx = front ? cvx * cosD + cvy * sinD : cvx;
            const wvy = front ? -cvx * sinD + cvy * cosD : cvy;
            const alpha = Math.atan2(wvy, Math.max(Math.abs(wvx), vxEff * 0.5) );
            t.alpha = alpha;
            const mu = s.mu0 * (1 - s.loadSens * (fz[i] / s.loadRef - 1)) * tempGrip(t.temp) * wearGrip(t.wear) * surf.mu * (env.grip ?? 1) * tyreMul(this.compound, env.grip ?? 1)   // env.grip: pista molhada
                * (this.dmg.flat[i] ? 0.35 : 1) * (1 - 0.3 * this.dmg.susp[i])   // pneu furado / suspensão torta
                * (i >= 2 && this.spinOutT > 0 ? 0.3 : 1)   // erro do piloto: a traseira escapa
                * (this.dmg.wheelOff[i] ? 0.05 : 1);   // roda solta: o canto arrasta no chão
            const D = mu * fz[i];
            // lateral (Pacejka): força contra o escorregamento
            const Ba = s.pacB * (front ? 1 : 3.0) * alpha;   // pneus traseiros (mais largos) bem mais rígidos de lado: a traseira acompanha a trajetória e o carro gira em volta dela
            let fyT = -D * Math.sin(s.pacC * Math.atan(Ba - 0.6 * (Ba - Math.atan(Ba))));
            // longitudinal pedido nesta roda
            let fxReq = 0;
            if (!front) fxReq += drive / 2;
            const dir = wvx >= 0 ? 1 : -1;
            fxReq -= dir * brakeReq[i] * (Math.abs(wvx) > 0.3 ? 1 : Math.abs(wvx) / 0.3);
            fxReq -= dir * fz[i] * (s.crr + surf.drag);
            // limite combinado (elipse de atrito)
            const fyAvail = Math.min(Math.abs(fyT), D);
            const fxMax = Math.sqrt(Math.max(0, D * D - fyAvail * fyAvail * 0.85));
            let fx = fxReq, slipping = false;
            if (Math.abs(fxReq) > fxMax) {
                const braking = fxReq * dir < 0;
                const helped = braking ? as.abs : as.tc;
                if (helped) { fx = Math.sign(fxReq) * fxMax * 0.97; t.abs = braking; }   // ajuda segura no limite (o ABS trabalhando faz o pneu chiar)
                else { fx = Math.sign(fxReq) * Math.min(Math.abs(fxReq), D * 0.92); slipping = true; }
            }
            if (Math.abs(fxReq) <= fxMax) t.abs = false;
            t.lock = slipping && fxReq * dir < 0;
            t.spin = slipping && fxReq * dir > 0;
            if (slipping) fyT *= 0.45;                              // roda travada ou patinando perde a lateral
            else {
                const tot = Math.hypot(fx, fyT);
                if (tot > D) fyT *= Math.sqrt(Math.max(0, D * D - fx * fx)) / Math.abs(fyT);
            }
            // relaxação: a força lateral leva alguns centímetros para se formar
            const k = clamp(dt * Math.max(Math.abs(wvx), 1) / s.relax, 0, 1);
            t.fy += (fyT - t.fy) * k;
            t.slip = slipping ? 1 : Math.min(1, Math.abs(alpha) / 0.12);
            // de volta para o carro
            const bfx = front ? fx * cosD - t.fy * sinD : fx;
            const bfy = front ? fx * sinD + t.fy * cosD : t.fy;
            Fx += bfx; Fy += bfy;
            Mz += lon * bfy - lat * bfx;
            // temperatura e desgaste: calor do escorregamento, ar esfria
            const slideV = Math.abs(wvy) + (slipping ? Math.max(3, Math.abs(wvx) * 0.3) : Math.abs(fx) / Math.max(D, 1) * 0.4);
            const heat = (Math.abs(t.fy) * Math.abs(wvy) + Math.abs(fx) * slideV * 0.25) * 2.6e-5 * (s.heatK ?? 1) + v * 0.011; // escorregar e rodar esquentam
            t.temp += (heat - (t.temp - 28) * (0.006 + 0.00011 * v)) * dt;                                        // o ar esfria devagar
            const dryRain = this.compound === 'chuva' && (env.grip ?? 1) >= 1;   // pneu de chuva no seco gasta e esquenta muito
            if (dryRain) t.temp += heat * dt * 0.5;
            t.wear = Math.min(1, t.wear + heat * dt * 1.9e-3 * COMPOUNDS[this.compound].wear * this.wearMul * (s.wearK ?? 1) * (dryRain ? 2.2 : 1));
            if (t.wear >= 0.995 && !this.dmg.flat[i] && Math.random() < dt * 0.5) this.dmg.flat[i] = true;   // pneu no fim da vida pode furar
            if (!front) power += Math.max(0, fx * wvx);
        }

        // ── arrasto, subida e integração ──
        const vdir = v > 0.01 ? [this.vx / v, this.vy / v] : [0, 0];
        Fx -= drag * vdir[0]; Fy -= drag * vdir[1];
        Fx -= m * G * clamp(env.slope || 0, -0.3, 0.3);
        Fy -= m * G * Math.sin(bank);
        // roda solta: o canto arrasta no asfalto (freia e puxa para aquele lado)
        this.dmg.wheelOff.forEach((off, i) => {
            if (!off || v < 1) return;
            const fr = 0.35 * m * G * 0.25 * Math.sign(this.vx);
            Fx -= fr; Mz += fr * (i % 2 === 0 ? 1 : -1) * (i < 2 ? s.trackF : s.trackR) / 2;
        });   // gravidade descendo a inclinação (esquerda alta → empurra para a direita)
        let axB = Fx / m + this.r * this.vy;
        let ayB = Fy / m - this.r * this.vx;
        this.vx += axB * dt; this.vy += ayB * dt;
        this.r += (Mz / s.iz) * dt;
        // ajuda contra rodopio: quando o carro anda de lado, gira de volta para a direção em que ele vai
        // (sem passar do ponto); bem devagar, o volante vira o carro quase no lugar para voltar à pista
        if (as.spinHelp) {
            const sp = this.speed;
            if (sp > 4) {
                const beta = Math.atan2(this.vy, Math.abs(this.vx) < 0.5 ? 0.5 : this.vx);   // velocidade à esquerda da frente = positivo
                const w = clamp((Math.abs(beta) - 0.1) / 0.25, 0, 1);
                if (w > 0) {
                    const rT = clamp(2.2 * beta, -2.2, 2.2) - this.steer * 0.6;
                    this.r += (rT - this.r) * clamp(dt * 7 * w, 0, 1);
                    this.vy *= 1 - dt * 1.4 * w;   // tira parte do escorregão lateral
                }
            } else if (Math.abs(this.steer) > 0.3 && thr > 0.15) {
                const lowW = 1 - sp / 4, rT = -this.steer * 1.1;
                this.r += (rT - this.r) * clamp(dt * 4 * lowW, 0, 1);
            }
        }
        // parado de verdade: sem deslizar para trás com o freio pisado
        if (this.speed < 0.15 && (brk > 0.1 || thr < 0.02)) { this.vx *= 0.9; this.vy *= 0.9; this.r *= 0.9; }
        // baixa velocidade: amortece o giro (evita tremedeira quando quase parado)
        if (this.speed < 3) this.r *= 1 - 4 * dt;
        this.yaw += this.r * dt;
        const [fx, fz2] = this.forward(), [lx, lz] = this.left();
        const wvxW = fx * this.vx + lx * this.vy, wvzW = fz2 * this.vx + lz * this.vy;
        this.x += wvxW * dt; this.z += wvzW * dt;
        this.distance += this.speed * dt;
        // acelerações filtradas (sentidas pelo carro) para a transferência de peso
        const fAx = (Fx / m), fAy = (Fy / m);
        this.ax += (fAx - this.ax) * Math.min(1, dt * 12);
        this.ay += (fAy - this.ay) * Math.min(1, dt * 12);
        // combustível (~50% de eficiência térmica)
        this.fuel = Math.max(0, this.fuel - power * dt / (44e6 * 0.5));
        this.gLat = this.ay / G; this.gLon = this.ax / G;
        this.downforce = down;
    }

    // ── moto ──
    // Quem pilota uma moto escolhe o quanto deitar: o comando pede aceleração lateral, e a moto leva um instante
    // para deitar. Com a ajuda ligada, o comando todo fica no limite do pneu; sem ela, dá para passar e cair.
    // Frear e acelerar dividem a aderência com a curva. Na grama ou brita, deitado e rápido, a moto escorrega.
    fallDown(dir, spin = 1.6) {
        if (this.fall) return;
        this.fall = { t: 0, dir: dir || 1, v0: Math.max(1, Math.abs(this.vx)), spin: -(dir || 1) * spin, out: false };
        this.lat = 0;
    }

    // comando de direção para fazer a curva até um ponto (ângulo à esquerda e distância): usado pelos adversários
    steerFor(ang, dist) {
        const v = Math.max(Math.abs(this.vx), 3), ay = 2 * v * v * Math.sin(ang) / Math.max(6, dist);
        const lim = this.assists.steerHelp ? 0.97 : 1.12, aMax = this.aMax || 14;
        return clamp(-ay / (lim * Math.min(aMax, v * v / 6 + 0.5)), -0.94 / lim, 0.94 / lim);
    }

    stepMoto(input, env) {
        const s = this.s, dt = DT, m = s.mass + this.fuel, as = this.assists, d = this.dmg;
        // piso sob cada roda
        let mu = 1, drag = 0;
        for (let i = 0; i < 4; i++) {
            const [wx, wz] = this.wheelPos(i);
            const surf = env.surface ? env.surface(wx, wz) : { mu: 1, drag: 0 };
            this.tires[i].surface = surf.name || 'asfalto';
            mu = Math.min(mu, surf.mu); drag = Math.max(drag, surf.drag || 0);
        }
        if (this.fall) { this.stepFall(mu, drag); return; }
        if (this.shiftT > 0) this.shiftT -= dt;
        const wear = this.tires[2].wear;
        const grip = (env.grip ?? 1) * tyreMul(this.compound, env.grip ?? 1) * wearGrip(wear) * mu * (1 - 0.22 * Math.max(...d.susp));
        const aMax = s.muLat * G * grip;
        let v = this.vx;
        const sp = Math.abs(v);

        // ── comandos ──
        const revAuto = this.gear === -1 && as.autoGear;
        const thr = clamp((revAuto ? input.brake : input.throttle) || 0, 0, 1), brk = clamp((revAuto ? input.throttle : input.brake) || 0, 0, 1);
        // toque curto inclina pouco; segurando, a moto vai deitando até o fim. Soltar endireita depressa.
        const target = clamp(input.steer || 0, -1, 1);
        const entrando = target * this.steer >= 0 && Math.abs(target) > Math.abs(this.steer);
        const rate = (input.ai ? 3.4 : entrando ? (as.steerHelp ? 1.25 : 1.8) : 5) * dt;
        this.steer += clamp(target - this.steer, -rate, rate);
        this.steerAngle = -this.steer * 0.12 / (1 + sp / 20);

        // ── câmbio ──
        const ratio = () => (this.gear === -1 ? s.gears[0] : s.gears[this.gear - 1]);
        const rpmOf = () => (sp / s.wheelR) * 60 / (2 * Math.PI) * ratio();
        if (as.autoGear) {
            const stopped = sp < 0.8;
            if (this.gear >= 1 && stopped && (input.brake || 0) > 0.5 && (input.throttle || 0) < 0.05) {
                this.revHold = (this.revHold || 0) + dt;
                if (this.revHold > 0.6) { this.gear = -1; this.revHold = 0; }
            } else this.revHold = 0;
            if (this.gear === -1) { if (stopped && (input.throttle || 0) > 0.1) this.gear = 1; }
            else if (rpmOf() > s.rpmMax - 350 && this.gear < s.gears.length) this.shift(1);
            else if (this.gear > 1 && (sp / s.wheelR) * 60 / (2 * Math.PI) * s.gears[this.gear - 2] < s.rpmMax * 0.78) this.shift(-1);
        } else {
            if (input.upshift) this.shift(1);
            if (input.downshift) this.shift(-1);
        }
        this.rpm = clamp(rpmOf(), s.rpmIdle, s.rpmMax + 300);

        // ── para a frente e para trás ──
        let drive = 0, power = 0;
        if (this.shiftT <= 0 && rpmOf() < s.rpmMax + 100 && thr > 0) {
            power = enginePower(this.rpm, s) * thr * s.eff * (1 - 0.4 * d.engine);
            drive = Math.min(power / Math.max(sp, 14) / m, 0.9 * G * s.b / s.h, aMax * 0.85);   // tração e antiempinada
        }
        let brake = brk * Math.min(12.5, 0.95 * G * s.a / s.h, aMax * 0.9);
        const engineBrake = thr < 0.05 && sp > 1 ? 1.4 : 0;

        // ── curva ──
        const lim = as.steerHelp ? 0.97 : 1.12;
        // curva inclinada a favor segura mais (env.bank > 0 = lado esquerdo mais alto, ajuda a virar à direita)
        const turnSign = Math.sign(-this.steer || this.lat || 0);
        const help = Math.sin(clamp(-turnSign * (env.bank || 0), 0, 0.5));
        const aTurn = aMax * (1 + 0.9 * help) + G * help;
        this.aMax = aTurn;
        let want = -(input.ai ? this.steer : Math.sign(this.steer) * Math.abs(this.steer) ** 1.5) * lim * aTurn;
        const byRadius = sp * sp / 6;                          // devagar: limite é o raio de giro, não o pneu
        want = clamp(want, -byRadius, byRadius);
        if (sp > 5) want += (d.susp[0] - d.susp[1]) * 2.2;     // garfo torto puxa
        if (this.lat === undefined) this.lat = 0;
        const rolagem = (input.ai ? 44 : 32) * dt;
        this.lat += clamp(want - this.lat, -rolagem, rolagem); // deitar e levantar leva um instante
        const side = Math.abs(this.lat) / aTurn;
        // aderência dividida entre a curva e o freio/acelerador
        const avail = aMax * Math.sqrt(Math.max(0, 1 - Math.min(1, side) ** 2));
        const locked = brake > avail + 2 && !as.abs, spinning = drive > avail + 2 && !as.tc;
        if (as.abs) brake = Math.min(brake, Math.max(avail, aMax * 0.35));
        if (as.tc) drive = Math.min(drive, Math.max(avail, aMax * 0.15));
        const used = Math.hypot(Math.max(brake, drive) / aMax, side);
        // com ajudas, quem pede demais só abre a curva; sem elas, ou em piso ruim de repente, escorrega
        const slipping = (side > 1.07) || ((locked || spinning) && used > 1.12);
        this.slipT = slipping ? (this.slipT || 0) + dt : Math.max(0, (this.slipT || 0) - dt * 2);
        const hold = as.spinHelp ? 0.24 : 0.12;
        if (this.slipT > hold && sp > 13 && Math.abs(this.lat) > 5) { this.slipT = 0; this.fallDown(Math.sign(this.lat)); return; }
        let turn = clamp(this.lat, -aTurn, aTurn);
        if (used > 1 && (as.abs || as.tc)) turn *= Math.max(0.6, 1 / used);   // abre a trajetória

        const air = 0.5 * RHO * s.cdA * (1 - 0.3 * clamp(env.draft || 0, 0, 1)) * (1 + 0.35 * d.front) * v * v / m;
        const resist = air + (drag + s.crr) * G + engineBrake + brake;
        const dir = v >= 0 ? 1 : -1;
        let acc = (this.gear === -1 ? 0 : drive) - dir * (sp > 0.3 ? resist : resist * sp / 0.3) - G * clamp(env.slope || 0, -0.3, 0.3);
        v += acc * dt;
        if (this.gear === -1) { if ((revAuto ? thr === 0 && (input.brake || 0) > 0.2 : (input.throttle || 0) > 0.2) && v > -3) v -= 2 * dt; }
        else if (v < 0) v = 0;
        if (Math.abs(v) < 0.4 && thr < 0.02) v = 0;
        this.vx = v;
        this.vy *= Math.max(0, 1 - 7 * dt);                    // empurrões de batida somem depressa
        this.r = Math.abs(v) > 0.3 ? turn / Math.max(Math.abs(v), 1) : 0;
        this.yaw += this.r * dt;
        const [fx, fz] = this.forward(), [lx, lz] = this.left();
        this.x += (fx * this.vx + lx * this.vy) * dt; this.z += (fz * this.vx + lz * this.vy) * dt;
        this.distance += Math.abs(v) * dt;
        this.ax += (acc - this.ax) * Math.min(1, dt * 12);
        this.ay += (turn - this.ay) * Math.min(1, dt * 12);
        this.gLat = this.ay / G; this.gLon = this.ax / G; this.downforce = 0; this.drs = false;
        this.fuel = Math.max(0, this.fuel - power * Math.abs(v > 14 ? 1 : v / 14) * dt / (44e6 * 0.4));
        for (let i = 0; i < 4; i++) {
            const t = this.tires[i];
            t.fz = m * G / 4; t.slip = Math.min(1, used > 0.92 ? (used - 0.92) * 6 : 0); t.lock = locked; t.spin = spinning; t.abs = false;
            t.temp += (80 + 22 * side + (locked || spinning ? 30 : 0) - t.temp) * 0.15 * dt;
            t.wear = Math.min(1, t.wear + (side * side + (brake + drive) / 30) * sp * 2.2e-7 * this.wearMul * COMPOUNDS[this.compound].wear * dt * 4);
        }
    }

    // caída: a moto arrasta no chão até parar; depois o piloto levanta (a não ser que o acidente tenha sido grave)
    stepFall(mu, drag) {
        const f = this.fall, dt = DT;
        f.t += dt;
        // escorrega na direção em que ia (não faz curva), rodando sobre si
        let [wx, wz] = this.worldVel();
        const sp = Math.hypot(wx, wz), k = Math.max(0, sp - (6.5 + drag * 60) * dt);
        this.r = f.spin * Math.min(1, k / f.v0);
        this.yaw += this.r * dt;
        const q = sp > 1e-6 ? k / sp : 0;
        wx *= q; wz *= q;
        this.setWorldVel(wx, wz);
        this.x += wx * dt; this.z += wz * dt;
        this.rpm = this.s.rpmIdle; this.gLat = 0; this.gLon = 0; this.ax = 0; this.ay = 0; this.lat = 0;
        if (!f.out && k < 0.3 && f.t > 3.5) { this.fall = null; this.vx = 0; this.vy = 0; this.r = 0; this.gear = 1; this.steer = 0; this.slipT = 0; }
    }

    // velocidade no mundo (x, z)
    worldVel() {
        const [fx, fz] = this.forward(), [lx, lz] = this.left();
        return [fx * this.vx + lx * this.vy, fz * this.vx + lz * this.vy];
    }
    setWorldVel(wx, wz) {
        const [fx, fz] = this.forward(), [lx, lz] = this.left();
        this.vx = wx * fx + wz * fz;
        this.vy = wx * lx + wz * lz;
    }
}
