// H-Racer — som gerado no navegador: motor, pneus, vento e câmbio (Web Audio)
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later

export class Sound {
    constructor() { this.ctx = null; this.volume = 0.7; }

    // o navegador só deixa tocar som depois de um clique ou tecla
    start() {
        // iPhone: sem isto, a chave de silencioso corta todo o som do jogo
        try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
        if (!this.unlocked) {
            this.unlocked = true;
            try {
                const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=');
                a.setAttribute('playsinline', ''); a.volume = 0; a.play().catch(() => {});
            } catch {}
        }
        if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const c = this.ctx = new AC({ latencyHint: 'interactive' });
        if (c.state !== 'running') c.resume().catch(() => {});
        this.master = c.createGain(); this.master.gain.value = this.volume; this.master.connect(c.destination);
        // motor: três osciladores (fundamental e harmônicos) + distorção suave + filtro
        this.engGain = c.createGain(); this.engGain.gain.value = 0;
        this.engFilter = c.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.Q.value = 3;
        const shaper = c.createWaveShaper();
        const curve = new Float32Array(1024);
        for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(2.2 * x); }
        shaper.curve = curve;
        this.oscs = [['sawtooth', 1, 0.5], ['square', 2, 0.22], ['sawtooth', 0.5, 0.35], ['triangle', 3, 0.12]].map(([type, mul, g]) => {
            const o = c.createOscillator(); o.type = type;
            const gg = c.createGain(); gg.gain.value = g;
            o.connect(gg).connect(shaper);
            o.start();
            return { o, mul };
        });
        shaper.connect(this.engFilter).connect(this.engGain).connect(this.master);
        // ruído (pneus e vento)
        const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const noise = (type, f, q) => {
            const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
            const filt = c.createBiquadFilter(); filt.type = type; filt.frequency.value = f; filt.Q.value = q;
            const g = c.createGain(); g.gain.value = 0;
            src.connect(filt).connect(g).connect(this.master); src.start();
            return { g, filt };
        };
        // motor dos outros carros por perto (um timbre mais distante, abafado)
        this.othGain = c.createGain(); this.othGain.gain.value = 0;
        this.othFilter = c.createBiquadFilter(); this.othFilter.type = 'lowpass'; this.othFilter.frequency.value = 1400;
        this.othOscs = [['sawtooth', 1, 0.5], ['square', 2, 0.15]].map(([type, mul, g]) => {
            const o = c.createOscillator(); o.type = type; const gg = c.createGain(); gg.gain.value = g; o.connect(gg).connect(this.othFilter); o.start(); return { o, mul };
        });
        this.othFilter.connect(this.othGain).connect(this.master);
        this.squeal = noise('bandpass', 1300, 9);
        this.wind = noise('lowpass', 700, 0.5);
        this.rumble = noise('lowpass', 120, 1);
    }

    // carro mais próximo: giro, volume (0 a 1) e efeito Doppler (aproximando > 1)
    others(rpm, level, doppler = 1) {
        if (!this.ctx) return;
        const t = this.ctx.currentTime, f = rpm / 60 * 3 * doppler;
        for (const { o, mul } of this.othOscs) o.frequency.setTargetAtTime(f * mul, t, 0.03);
        this.othGain.gain.setTargetAtTime(0.16 * level, t, 0.05);
    }

    get running() { return !!this.ctx && this.ctx.state === 'running'; }

    setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

    // chamado a cada quadro com o estado do carro
    update(car, throttle, paused) {
        if (!this.ctx) return;
        const t = this.ctx.currentTime, k = 0.04;
        if (paused) { this.engGain.gain.setTargetAtTime(0, t, 0.05); this.squeal.g.gain.setTargetAtTime(0, t, 0.05); this.wind.g.gain.setTargetAtTime(0, t, 0.05); this.rumble.g.gain.setTargetAtTime(0, t, 0.05); return; }
        // motor V6: 3 explosões por volta do virabrequim
        const f = car.rpm / 60 * 3;
        for (const { o, mul } of this.oscs) o.frequency.setTargetAtTime(f * mul, t, 0.015);
        this.engFilter.frequency.setTargetAtTime(500 + 2600 * throttle + car.rpm * 0.12, t, k);
        this.engGain.gain.setTargetAtTime(0.10 + 0.16 * throttle, t, k);
        // pneus cantando: escorregamento das rodas no asfalto
        let slip = 0, off = 0;
        for (const tr of car.tires) { if (tr.surface === 'asfalto' || tr.surface === 'zebra' || tr.surface === 'escape') slip += Math.max(0, tr.slip - 0.55); else off += 1; }
        const v = car.speed;
        this.squeal.g.gain.setTargetAtTime(Math.min(0.35, slip * 0.25) * Math.min(1, v / 8), t, 0.05);
        this.squeal.filt.frequency.setTargetAtTime(1100 + v * 6, t, 0.1);
        this.wind.g.gain.setTargetAtTime(Math.min(0.3, v * v * 0.00003), t, 0.1);
        // grama e zebra: ronco grave
        const bumpy = car.tires.filter((tr) => tr.surface === 'zebra').length * 0.5 + off;
        this.rumble.g.gain.setTargetAtTime(Math.min(0.6, bumpy * 0.12) * Math.min(1, v / 6), t, 0.03);
    }

    beep(freq, dur) {
        if (!this.ctx) return;
        const c = this.ctx, o = c.createOscillator(), g = c.createGain();
        o.type = 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.25, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
        o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + dur + 0.02);
    }
    click() {
        if (!this.ctx) return;
        const c = this.ctx, o = c.createOscillator(), g = c.createGain();
        o.type = 'square'; o.frequency.value = 140;
        g.gain.setValueAtTime(0.15, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.06);
        o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + 0.07);
    }
    hit(strength) {
        if (!this.ctx) return;
        const c = this.ctx, o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle'; o.frequency.value = 60;
        g.gain.setValueAtTime(Math.min(0.8, strength), c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.25);
        o.connect(g).connect(this.master); o.start(); o.stop(c.currentTime + 0.26);
    }
}
