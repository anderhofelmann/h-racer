// H-Racer — som gerado no navegador (Web Audio): motor V6 turbo em camadas, câmbio,
// estouros no escapamento, freios, pneus, zebra e grama, vento, carros próximos e rádio.
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Sound {
    constructor() { this.ctx = null; this.volume = 0.7; this.unlocked = false; this.prevGear = 1; this.prevThr = 0; this.mix = { motor: 0.8, efeitos: 0.8, carros: 0.8, radio: 1 }; }

    // o navegador só deixa tocar som depois de um clique, toque ou tecla
    start() {
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}   // iPhone: toca mesmo no silencioso
        if (!this.unlocked) {
            this.unlocked = true;
            try {
                const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=');
                a.setAttribute('playsinline', ''); a.volume = 0; a.play().catch(() => {});
            } catch {}
        }
        if (this.ctx) {
            if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
            // o navegador pode ter barrado a música antes do primeiro clique: tenta de novo
            const tr = this.tracks && this.tracks[this.musicCur]; if (tr && tr.el.paused) tr.el.play().catch(() => {});
            return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const c = this.ctx = new AC({ latencyHint: 'interactive' });
        if (c.state !== 'running') c.resume().catch(() => {});
        this.build();
        if (this.musicWant !== undefined) { const w = this.musicWant; this.musicCur = undefined; this.playMusic(w); }
    }

    build() {
        const c = this.ctx;
        // saída: compressor deixa tudo mais cheio e sem estourar
        this.master = c.createGain(); this.master.gain.value = this.volume;
        const comp = c.createDynamicsCompressor();
        comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
        this.master.connect(comp).connect(c.destination);
        // canais do mixer (Ajustes → Som): cada um com o seu volume
        this.bus = {};
        for (const k of ['motor', 'efeitos', 'carros', 'radio']) { const g = c.createGain(); g.gain.value = this.mix[k] ?? 0.8; g.connect(this.master); this.bus[k] = g; }
        this.duck = 1;   // abaixa motor, efeitos e carros enquanto o rádio fala
        // ruído base (reaproveitado por várias camadas)
        const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
        const noise = (type, f, q, dest = this.bus.efeitos) => {
            const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
            const filt = c.createBiquadFilter(); filt.type = type; filt.frequency.value = f; filt.Q.value = q;
            const g = c.createGain(); g.gain.value = 0;
            src.connect(filt).connect(g).connect(dest); src.start(c.currentTime + Math.random());
            return { g, filt, src };
        };
        // saturação suave (dá corpo e "rouquidão")
        const shaper = (amount) => {
            const s = c.createWaveShaper(), n = 2048, cv = new Float32Array(n);
            for (let i = 0; i < n; i++) { const x = i / (n / 2) - 1; cv[i] = Math.tanh(amount * x) / Math.tanh(amount); }
            s.curve = cv; s.oversample = '2x'; return s;
        };
        // onda do motor: pulsos de explosão com muitos harmônicos (ênfase nos pares, típico de V6)
        const real = new Float32Array(32), imag = new Float32Array(32);
        for (let k = 1; k < 32; k++) imag[k] = (1 / Math.pow(k, 0.85)) * (k % 2 === 0 ? 1.25 : 0.8) * (k % 3 === 0 ? 1.3 : 1);
        this.engineWave = c.createPeriodicWave(real, imag);

        // ── motor do jogador ──
        this.engBus = c.createGain(); this.engBus.gain.value = 0;
        this.engDrive = shaper(2.6);
        this.engLow = c.createBiquadFilter(); this.engLow.type = 'lowpass'; this.engLow.Q.value = 1.2;
        this.engBody = c.createBiquadFilter(); this.engBody.type = 'peaking'; this.engBody.frequency.value = 180; this.engBody.gain.value = 6; this.engBody.Q.value = 0.9;
        this.engDrive.connect(this.engBody).connect(this.engLow).connect(this.engBus).connect(this.bus.motor);
        const layer = (wave, mul, gain, detune = 0) => {
            const o = c.createOscillator(); if (wave === 'custom') o.setPeriodicWave(this.engineWave); else o.type = wave;
            o.detune.value = detune;
            const g = c.createGain(); g.gain.value = gain;
            o.connect(g).connect(this.engDrive); o.start();
            return { o, mul, g, base: gain };
        };
        // ronco: uma oitava abaixo (e mais uma), grave e "irregular", por fora do filtro principal
        this.roarBus = c.createGain(); this.roarBus.gain.value = 0;
        const roarLp = c.createBiquadFilter(); roarLp.type = 'lowpass'; roarLp.frequency.value = 320; roarLp.Q.value = 1.6;
        const roarDrive = shaper(3.2);
        roarDrive.connect(roarLp).connect(this.roarBus).connect(this.bus.motor);
        this.roarLfo = c.createOscillator(); this.roarLfo.type = 'sine'; this.roarLfo.frequency.value = 31;
        this.roarAm = c.createGain(); this.roarAm.gain.value = 0.35;
        this.roarLfo.connect(this.roarAm).connect(this.roarBus.gain); this.roarLfo.start();
        this.roar = [[0.5, 0.7, 'custom'], [0.25, 0.45, 'sawtooth']].map(([mul, g, w]) => {
            const o = c.createOscillator(); if (w === 'custom') o.setPeriodicWave(this.engineWave); else o.type = w;
            const gg = c.createGain(); gg.gain.value = g; o.connect(gg).connect(roarDrive); o.start(); return { o, mul };
        });
        this.layers = [
            layer('custom', 1, 0.55),          // explosões (ordem 3 do virabrequim)
            layer('custom', 1, 0.35, 9),       // cópia levemente desafinada: engrossa
            layer('triangle', 0.5, 0.45),      // grave do virabrequim (corpo)
            layer('sawtooth', 2, 0.07, -6),    // rasgado de alta (baixo: era o que cansava)
            layer('square', 0.25, 0.12),       // "batida" bem grave em baixa rotação
        ];
        // escapamento: ruído com ressonância que acompanha o giro
        this.exhaust = noise('bandpass', 600, 3.5, this.engDrive);
        // turbo: assobio agudo que sobe com giro e acelerador
        this.turbo = c.createOscillator(); this.turbo.type = 'sine';
        this.turboG = c.createGain(); this.turboG.gain.value = 0;
        this.turbo.connect(this.turboG).connect(this.bus.motor); this.turbo.start();
        // pneus, freio, vento, zebra e grama
        this.squeal = noise('bandpass', 1300, 3.5);
        this.squeal2 = noise('bandpass', 2600, 5);   // harmônico do chiado (pneu cantando)
        this.brakeHum = noise('bandpass', 700, 1.2);
        this.brakeHiss = noise('highpass', 3500, 0.7);   // chiado dos discos de carbono
        this.wind = noise('lowpass', 700, 0.5);
        this.grass = noise('lowpass', 160, 0.8);
        // zebra: batidas no ritmo das faixas (um "tremor" modulado)
        this.kerb = noise('lowpass', 220, 1.4);
        this.kerbLfo = c.createOscillator(); this.kerbLfo.type = 'square'; this.kerbLfo.frequency.value = 20;
        this.kerbDepth = c.createGain(); this.kerbDepth.gain.value = 0;
        this.kerbLfo.connect(this.kerbDepth).connect(this.kerb.g.gain); this.kerbLfo.start();
        this.kerbThump = c.createOscillator(); this.kerbThump.type = 'triangle'; this.kerbThump.frequency.value = 55;
        this.kerbThumpG = c.createGain(); this.kerbThumpG.gain.value = 0;
        this.kerbThump.connect(this.kerbThumpG).connect(this.bus.efeitos); this.kerbThump.start();

        // ── carros por perto: duas vozes com posição no estéreo ──
        this.others = [0, 1].map(() => {
            const bus = c.createGain(); bus.gain.value = 0;
            const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
            const pan = c.createStereoPanner ? c.createStereoPanner() : null;
            const drv = shaper(2);
            const os = [['custom', 1, 0.6], ['triangle', 0.5, 0.4], ['sawtooth', 2, 0.12]].map(([w, mul, g]) => {
                const o = c.createOscillator(); if (w === 'custom') o.setPeriodicWave(this.engineWave); else o.type = w;
                const gg = c.createGain(); gg.gain.value = g; o.connect(gg).connect(drv); o.start(); return { o, mul };
            });
            drv.connect(lp).connect(bus);
            if (pan) bus.connect(pan).connect(this.bus.carros); else bus.connect(this.bus.carros);
            return { bus, lp, pan, os };
        });
    }

    // ── música: menu, corrida e chegada, com troca suave (o volume vem do mixer, canal "musica") ──
    playMusic(name) {
        this.musicWant = name;
        if (!this.ctx) return;   // começa quando o som for liberado (primeiro clique ou tecla)
        if (!this.musicBus) {
            this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = 0;
            this.musicBus.connect(this.ctx.destination);   // fora do compressor: o motor não "bombeia" a música
            this.tracks = {};
        }
        if (this.musicCur === name) return;
        const c = this.ctx, t = c.currentTime;
        // a faixa anterior some em 1,2 s
        if (this.musicCur && this.tracks[this.musicCur]) {
            const old = this.tracks[this.musicCur];
            old.g.gain.setTargetAtTime(0, t, 0.35);
            clearTimeout(old.stopT); old.stopT = setTimeout(() => { if (this.musicCur !== old.name) old.el.pause(); }, 1800);
        }
        this.musicCur = name;
        if (!name) return;
        let tr = this.tracks[name];
        if (!tr) {
            const el = new Audio('audio/' + name + '.mp3'); el.loop = true; el.preload = 'auto'; el.crossOrigin = 'anonymous';
            const g = c.createGain(); g.gain.value = 0;
            c.createMediaElementSource(el).connect(g).connect(this.musicBus);
            tr = this.tracks[name] = { el, g, name };
        }
        clearTimeout(tr.stopT);
        if (name === 'chegada') tr.el.currentTime = 0;   // a música da vitória sempre do começo
        tr.el.play().catch(() => {});
        tr.g.gain.setTargetAtTime(1, t, 0.3);
        this.musicLevel();
    }
    musicLevel() {
        if (!this.musicBus) return;
        const v = (this.mix.musica ?? 0.6) * this.volume * (this.duck < 1 ? 0.55 : 1);
        this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.08);
    }

    get running() { return !!this.ctx && this.ctx.state === 'running'; }
    setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; this.musicLevel(); }
    setMix(mix) {
        Object.assign(this.mix, mix);
        if (!this.ctx) return;
        const t = this.ctx.currentTime;
        for (const k of ['motor', 'efeitos', 'carros']) this.bus[k].gain.setTargetAtTime(this.mix[k] * this.duck * (this.replayMul ?? 1) * (k === 'motor' && this.replayMul < 1 ? 0.6 : 1), t, 0.05);
        this.bus.radio.gain.setTargetAtTime(this.mix.radio, t, 0.05);
        this.musicLevel();
    }
    // replay: motor e efeitos bem mais discretos
    setReplay(on) { const m = on ? 0.45 : 1; if (this.replayMul === m) return; this.replayMul = m; this.setMix({}); }
    // rádio falando: os outros sons abaixam para a voz ficar clara
    setDuck(on) { this.duck = on ? 0.32 : 1; this.setMix({}); }

    // carros próximos: [{ rpm, level 0..1, doppler, pan -1..1 }]
    othersUpdate(list) {
        if (!this.ctx) return;
        const t = this.ctx.currentTime;
        this.others.forEach((v, k) => {
            const s = list[k];
            if (!s) { v.bus.gain.setTargetAtTime(0, t, 0.08); return; }
            const f = s.rpm / 60 * 3 * s.doppler;
            for (const { o, mul } of v.os) o.frequency.setTargetAtTime(f * mul, t, 0.03);
            v.bus.gain.setTargetAtTime(0.32 * s.level, t, 0.05);
            v.lp.frequency.setTargetAtTime(500 + 2600 * s.level, t, 0.1);   // longe = abafado
            if (v.pan) v.pan.pan.setTargetAtTime(clamp(s.pan, -0.9, 0.9), t, 0.05);
        });
    }
    // compatível com a chamada antiga (um carro só)
    others(rpm, level, doppler = 1) { this.othersUpdate(level > 0 ? [{ rpm, level, doppler, pan: 0 }] : []); }

    // estouros no escapamento (ao tirar o pé em giro alto e nas trocas)
    pops(n, strength = 1) {
        if (!this.ctx) return;
        const c = this.ctx;
        for (let k = 0; k < n; k++) {
            const t0 = c.currentTime + k * (0.045 + Math.random() * 0.09);
            const src = c.createBufferSource(); src.buffer = this.noiseBuf;
            const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 300 + Math.random() * 500; f.Q.value = 1.5;
            const g = c.createGain();
            g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.5 * strength * (0.5 + Math.random() * 0.5), t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.06);
            src.connect(f).connect(g).connect(this.bus.motor);
            src.start(t0, Math.random()); src.stop(t0 + 0.08);
        }
    }

    // chamado a cada quadro com o estado do carro
    update(car, throttle, paused) {
        if (!this.ctx) return;
        const t = this.ctx.currentTime, k = 0.035;
        const quiet = [this.engBus, this.roarBus, this.brakeHiss.g, this.squeal2.g, this.squeal.g, this.wind.g, this.grass.g, this.kerb.g, this.brakeHum.g, this.turboG, this.kerbThumpG];
        if (paused) { for (const g of quiet) g.gain.setTargetAtTime(0, t, 0.05); this.kerbDepth.gain.setTargetAtTime(0, t, 0.05); this.othersUpdate([]); return; }
        const rpm = car.rpm, v = car.speed, thr = clamp(throttle, 0, 1), load = 0.35 + 0.65 * thr;
        const f = rpm / 60 * (car.moto ? 2 : 3);   // quatro cilindros na moto, V6 no carro
        // leve tremido do giro (motor de verdade nunca é perfeitamente estável)
        const wob = 1 + Math.sin(t * 37) * 0.003 + Math.sin(t * 13.3) * 0.002;
        for (const l of this.layers) {
            l.o.frequency.setTargetAtTime(f * l.mul * wob, t, 0.012);
            const lowBoost = l.mul <= 0.5 ? 1.25 - rpm / 16000 : 0.7 + thr * 0.5;
            l.g.gain.setTargetAtTime(l.base * lowBoost, t, k);
        }
        this.engLow.frequency.setTargetAtTime(520 + 2300 * thr + rpm * 0.17, t, k);
        for (const r of this.roar) r.o.frequency.setTargetAtTime(f * r.mul * wob, t, 0.012);
        this.roarBus.gain.setTargetAtTime(0.42 + 0.3 * thr, t, k);
        this.roarLfo.frequency.setTargetAtTime(18 + rpm / 400, t, 0.1);
        this.engBody.frequency.setTargetAtTime(120 + rpm * 0.012, t, 0.1);
        this.engBus.gain.setTargetAtTime(0.16 + 0.22 * load * (0.6 + rpm / 30000), t, k);
        this.exhaust.filt.frequency.setTargetAtTime(f * 2.1, t, 0.02);
        this.exhaust.g.gain.setTargetAtTime(0.10 + 0.32 * thr, t, k);
        this.turbo.frequency.setTargetAtTime(2600 + rpm * 0.42, t, 0.05);
        this.turboG.gain.setTargetAtTime(car.moto ? 0 : thr > 0.4 ? 0.010 + 0.016 * (rpm / 12000) : 0.003, t, 0.15);
        // câmbio: corte rápido e um estalo ao subir; estouros ao reduzir
        if (car.gear !== this.prevGear) {
            if (car.gear > this.prevGear && this.prevGear > 0) {
                this.engBus.gain.cancelScheduledValues(t); this.engBus.gain.setValueAtTime(this.engBus.gain.value * 0.35, t); this.engBus.gain.linearRampToValueAtTime(this.engBus.gain.value, t + 0.06);
                this.pops(1, 0.7);
            } else if (car.gear < this.prevGear && car.gear > 0 && v > 15) this.pops(2, 0.6);
            this.prevGear = car.gear;
        }
        // tirou o pé em giro alto: estouros no escapamento
        if (this.prevThr > 0.7 && thr < 0.1 && rpm > 8500) this.pops(3 + Math.floor(Math.random() * 4), 0.9);
        this.prevThr = thr;

        // pneus cantando, freio e vento
        let slip = 0, onGrass = 0, onKerb = 0;
        for (const tr of car.tires) {
            if (tr.surface === 'grama' || tr.surface === 'brita') onGrass++;
            else { slip += Math.max(0, tr.slip - 0.45) * 1.4 + (tr.lock ? 0.8 : 0) + (tr.abs ? 0.45 : 0) + (tr.spin ? 0.5 : 0); if (tr.surface === 'zebra') onKerb++; }
        }
        const scrub = Math.max(0, Math.abs(car.gLat || 0) - 2.0) * 0.12;   // pneu no limite numa curva rápida: chiado leve
        const sq = Math.min(1.1, slip * 0.55 + scrub) * Math.min(1, v / 8);
        this.squeal.g.gain.setTargetAtTime(sq, t, 0.04);
        this.squeal2.g.gain.setTargetAtTime(sq * 0.45, t, 0.04);
        this.squeal2.filt.frequency.setTargetAtTime(2000 + v * 12, t, 0.1);
        this.squeal.filt.frequency.setTargetAtTime(1000 + v * 7, t, 0.1);
        const brk = clamp(car.brakeIn || 0, 0, 1);
        this.brakeHum.g.gain.setTargetAtTime(brk * Math.min(1, v / 30) * 0.6, t, 0.03);
        this.brakeHiss.g.gain.setTargetAtTime(brk * Math.min(1, v / 30) * 0.12, t, 0.03);
        this.brakeHum.filt.frequency.setTargetAtTime(420 + v * 4, t, 0.1);
        this.wind.g.gain.setTargetAtTime(Math.min(0.28, v * v * 0.000028), t, 0.1);
        // zebra: tremor no ritmo das faixas (2,5 m cada); grama: ronco grave e irregular
        const kerbAmt = onKerb ? Math.min(1, v / 10) * (0.5 + onKerb * 0.18) : 0;
        this.kerbLfo.frequency.setTargetAtTime(clamp(v / 2.5, 4, 70), t, 0.05);
        this.kerb.g.gain.setTargetAtTime(kerbAmt * 0.25, t, 0.03);
        this.kerbDepth.gain.setTargetAtTime(kerbAmt * 0.25, t, 0.03);
        this.kerbThump.frequency.setTargetAtTime(40 + v * 0.3, t, 0.05);
        this.kerbThumpG.gain.setTargetAtTime(kerbAmt * 0.18, t, 0.03);
        this.grass.g.gain.setTargetAtTime(onGrass ? Math.min(0.55, onGrass * 0.12) * Math.min(1, v / 6) * (0.75 + Math.random() * 0.5) : 0, t, 0.03);
    }

    // rádio: "clique" de abrir e fechar o canal, com um chiado curto
    radioChirp(open = true) {
        if (!this.ctx) return;
        const c = this.ctx, t0 = c.currentTime;
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'square'; o.frequency.setValueAtTime(open ? 1450 : 1150, t0); o.frequency.setValueAtTime(open ? 1900 : 850, t0 + 0.05);
        g.gain.setValueAtTime(0.05, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
        o.connect(g).connect(this.bus.radio); o.start(t0); o.stop(t0 + 0.12);
        const src = c.createBufferSource(); src.buffer = this.noiseBuf;
        const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.8;
        const ng = c.createGain(); ng.gain.setValueAtTime(0.06, t0); ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
        src.connect(f).connect(ng).connect(this.bus.radio); src.start(t0, Math.random()); src.stop(t0 + 0.2);
    }

    beep(freq, dur) {
        if (!this.ctx) return;
        const c = this.ctx, o = c.createOscillator(), g = c.createGain();
        o.type = 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.25, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
        o.connect(g).connect(this.bus.efeitos); o.start(); o.stop(c.currentTime + dur + 0.02);
    }
    click() {
        if (!this.ctx) return;
        const c = this.ctx, o = c.createOscillator(), g = c.createGain();
        o.type = 'square'; o.frequency.value = 140;
        g.gain.setValueAtTime(0.12, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.06);
        o.connect(g).connect(this.bus.efeitos); o.start(); o.stop(c.currentTime + 0.07);
    }
    // batida: pancada grave + estalo de fibra de carbono
    hit(strength) {
        if (!this.ctx) return;
        const c = this.ctx, t0 = c.currentTime, s = clamp(strength, 0.1, 1);
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(90, t0); o.frequency.exponentialRampToValueAtTime(35, t0 + 0.25);
        g.gain.setValueAtTime(0.9 * s, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
        o.connect(g).connect(this.bus.efeitos); o.start(t0); o.stop(t0 + 0.32);
        const src = c.createBufferSource(); src.buffer = this.noiseBuf;
        const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800;
        const ng = c.createGain(); ng.gain.setValueAtTime(0.5 * s, t0); ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
        src.connect(f).connect(ng).connect(this.bus.efeitos); src.start(t0, Math.random()); src.stop(t0 + 0.2);
    }
}
