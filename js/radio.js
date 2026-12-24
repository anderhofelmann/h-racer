// H-Racer — rádio da equipe: o engenheiro fala com o piloto (voz do navegador + legenda)
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import { COMPOUNDS } from './physics.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
// tempo falado: "1 minuto, 23 e 4" fica estranho; usamos "1:23.4" lido como "um vinte e três, quatro"
function sayTime(t) {
    const m = Math.floor(t / 60), s = (t - m * 60).toFixed(1).replace('.', ',');
    return m ? `${m} minuto${m > 1 ? 's' : ''} e ${s}` : `${s} segundos`;
}
const sec = (g) => (g < 1 ? g.toFixed(1).replace('.', ',') + ' segundo' : g.toFixed(1).replace('.', ',') + ' segundos');
const compName = (c) => COMPOUNDS[c].name.toLowerCase().replace('médio', 'médios').replace('macio', 'macios').replace('duro', 'duros').replace('chuva', 'de chuva');

// voz: fala as mensagens uma por vez; a legenda aparece mesmo sem voz no navegador
export class Radio {
    constructor(sound, settings, onShow) {
        this.sound = sound; this.settings = settings; this.onShow = onShow;
        this.queue = []; this.busy = false; this.voice = null; this.last = {};
        this.synth = window.speechSynthesis || null;
        const choose = () => {
            if (!this.synth) return;
            const vs = this.synth.getVoices();
            this.voice = vs.find((v) => /pt[-_]BR/i.test(v.lang) && /google|natural|online/i.test(v.name))
                || vs.find((v) => /pt[-_]BR/i.test(v.lang)) || vs.find((v) => /^pt/i.test(v.lang)) || null;
        };
        choose();
        if (this.synth) this.synth.onvoiceschanged = choose;
    }
    get hasVoice() { return !!this.synth; }
    // key + cooldown evitam repetir a mesma mensagem; prio alta passa na frente
    say(text, { key = text, cooldown = 0, prio = 1, when = null, force = false } = {}) {
        if (!this.settings.radio && !force) return;
        const now = performance.now() / 1000;
        if (cooldown && this.last[key] && now - this.last[key] < cooldown) return;
        this.last[key] = now;
        if (this.queue.length >= 3) { const low = this.queue.findIndex((q) => q.prio < prio); if (low >= 0) this.queue.splice(low, 1); else return; }
        const item = { text, prio, when, at: now };
        if (prio >= 3) this.queue.unshift(item); else this.queue.push(item);
        this.next();
    }
    next() {
        if (this.busy) return;
        // descarta o que ficou velho na fila ou não vale mais (ex.: já entrou no box)
        const now = performance.now() / 1000;
        while (this.queue.length && ((this.queue[0].prio < 3 && now - this.queue[0].at > 9) || (this.queue[0].when && !this.queue[0].when()))) this.queue.shift();
        if (!this.queue.length) return;
        const { text } = this.queue.shift();
        this.busy = true;
        this.sound.radioChirp(true);
        this.sound.setDuck(true);
        this.onShow(text);
        const t0 = performance.now(), minMs = 1200 + text.length * 55;   // tempo mínimo para ler a legenda
        const done = () => {
            if (!this.busy) return;
            const left = minMs - (performance.now() - t0);
            if (left > 50) { clearTimeout(this.holdT); this.holdT = setTimeout(done, left); return; }
            this.busy = false; this.sound.radioChirp(false); this.sound.setDuck(false); this.onShow(null); setTimeout(() => this.next(), 350); };
        if (this.synth && this.settings.radioVoice !== false) {
            const u = new SpeechSynthesisUtterance(text);
            u.lang = 'pt-BR'; if (this.voice) u.voice = this.voice;
            u.rate = 1.12; u.pitch = 0.92; u.volume = Math.max(0, Math.min(1, (this.settings.mix ? this.settings.mix.radio : 1) * Math.min(1, (this.settings.volume ?? 0.7) * 1.5)));
            u.onend = done; u.onerror = done;
            setTimeout(() => this.synth.speak(u), 160);
            setTimeout(() => { if (this.busy) { this.busy = false; this.sound.setDuck(false); this.onShow(null); this.next(); } }, 2500 + text.length * 110);   // segurança: se a voz travar, segue a fila
        } else setTimeout(done, 1500 + text.length * 60);
    }
    stop() { this.queue = []; if (this.synth) this.synth.cancel(); if (this.busy) { this.busy = false; this.onShow(null); this.sound.setDuck(false); } }
}

// engenheiro: observa a corrida e decide o que falar
export class Engineer {
    constructor(radio, ctx) {
        this.r = radio; this.c = ctx;   // ctx: { race, track, name, mode, champ, quali }
        this.t = 0; this.flags = {}; this.lastPos = null; this.posT = 0; this.tempT = { cold: 0, hot: 0 }; this.lastWearNote = 0;
    }
    get name() { return this.c.name; }
    say(text, o) { this.r.say(text, o); }
    once(key, text, o) { if (this.flags[key]) return; this.flags[key] = true; this.say(text, o); }

    // estratégia sugerida para a corrida inteira
    plan() {
        const race = this.c.race, laps = race.opts.laps, wm = race.opts.wearMul ?? 1;
        const per = { macio: 0.17, medio: 0.095, duro: 0.052, chuva: 0.12 }[race.player.car.compound] * wm;
        if (!wm || race.weather === 'chuva') return race.weather === 'chuva' ? 'Pista molhada: freie antes e acelere com calma na saída das curvas.' : 'Sem desgaste de pneus hoje, é ataque do começo ao fim.';
        if (per * laps < 0.8) return 'O plano é ir até o fim sem parar. Cuide dos pneus.';
        const stopLap = Math.max(1, Math.min(laps - 1, Math.floor(0.7 / per)));
        const rest = laps - stopLap;
        return `O plano é uma parada por volta da volta ${stopLap}, para pneus ${rest <= 3 ? 'macios' : rest <= 6 ? 'médios' : 'duros'}.`;
    }

    // ── chamado a cada quadro ──
    update(dt) {
        const race = this.c.race, p = race.player, car = p.car;
        this.t += dt;
        // antes da largada
        if (race.mode === 'corrida' && race.phase === 'grid' && this.t > 0.6) {
            const st = race.standings(), pos = st.indexOf(p) + 1;
            this.once('pre', `Rádio check, ${this.name}. ${this.c.quali ? 'Corrida' : 'Bem-vindo'} no ${this.c.track.name}. Você larga em P${pos}, de pneus ${compName(car.compound)}. ${this.plan()}`, { prio: 3 });
            this.once('pre2', pick(['Motor e freios na temperatura. Concentração nas luzes.', 'Tudo verde no carro. Espere as cinco luzes apagarem.', 'Carro pronto. Boa largada, e cuidado na primeira curva.']), { prio: 2 });
            return;
        }
        if (race.mode !== 'corrida' && !this.flags.intro && this.t > 1.2) {
            this.flags.intro = true;
            if (this.c.quali) this.say(`Classificação, ${this.name}. Volta de saída para aquecer os pneus, depois até três voltas lançadas. Vale a melhor.`, { prio: 3 });
            else if (race.mode === 'relogio') this.say(`Contra o relógio, ${this.name}. Aqueça os pneus na volta de saída e depois é só você e o cronômetro.`, { prio: 2 });
            else this.say(`Pista livre, ${this.name}. Use o treino para achar os pontos de freada.`, { prio: 1 });
        }
        if (race.phase !== 'running' || p.finished) return;
        // pneus: frios e superaquecidos
        const temp = car.tires.reduce((s, t) => s + t.temp, 0) / 4;
        this.tempT.cold = temp < 70 && car.speed > 20 ? this.tempT.cold + dt : 0;
        this.tempT.hot = temp > 113 ? this.tempT.hot + dt : 0;
        if (this.tempT.cold > 3) this.say(pick(['Pneus ainda frios, vai com calma até ganharem temperatura.', 'Atenção, os pneus estão frios. Cuidado nas freadas.']), { key: 'frio', cooldown: 60, prio: 2 });
        if (this.tempT.hot > 4) this.say(pick([`${this.name}, os pneus estão superaquecendo. Alivie nas curvas, evite escorregar.`, 'Temperatura dos pneus alta demais. Poupe um pouco nas saídas de curva.']), { key: 'quente', cooldown: 45, prio: 2 });
        // desgaste
        if (race.mode === 'corrida' && (race.opts.wearMul ?? 1) > 0) {
            const w = Math.max(...car.tires.map((t) => t.wear)), rem = race.opts.laps - p.lap;
            if (w > 0.5 && this.lastWearNote < 0.5) { this.lastWearNote = 0.5; this.say('Pneus com metade da vida. Ainda dá para atacar, mas estamos de olho.', { prio: 1, when: () => !p.pit }); }
            if (w > 0.7 && this.lastWearNote < 0.7 && rem >= 1 && !p.boxReq) { this.lastWearNote = 0.7; this.say(`${this.name}, os pneus estão acabando. Box, box nesta volta. Aperte B, pneus ${compName(race.suggestCompound(p))} estão prontos.`, { prio: 3, when: () => !p.boxReq && !p.pit }); }
            if (w > 0.86 && this.lastWearNote < 0.86 && rem >= 1 && !p.boxReq) { this.lastWearNote = 0.86; this.say('Os pneus caíram! Estamos perdendo muito tempo. Box, box!', { prio: 3, when: () => !p.boxReq && !p.pit }); }
        }
        // mudanças de posição (espera 2 s para não narrar cada toque)
        if (race.mode === 'corrida') {
            const pos = p.pos;
            if (this.lastPos == null) this.lastPos = pos;
            if (p.pit) this.pitT = this.t;
            if (this.pitT != null && this.t - this.pitT < 15) { this.lastPos = pos; this.posT = 0; }   // posições perdidas no box não são ultrapassagem
            else if (pos !== this.lastPos) { this.posT += dt; if (this.posT > 2) {
                const st = race.standings();
                if (pos < this.lastPos) this.say(pos === 1 ? pick([`Isso! Você é o líder, ${this.name}!`, 'P1! Agora é abrir vantagem.']) : pick([`Boa! P${pos}.`, `Ultrapassagem perfeita, ${this.name}. P${pos}.`, `Ganhou a posição! P${pos}.`]), { key: 'pos', cooldown: 6, prio: 2 });
                else { const by = st[pos - 2]; this.say(`Perdemos a posição${by && !by.isPlayer ? ' para ' + by.driver.name.split(' ')[0] : ''}. P${pos}. Vamos buscar de volta.`, { key: 'pos', cooldown: 6, prio: 2 }); }
                this.lastPos = pos; this.posT = 0;
            } } else this.posT = 0;
        }
    }

    // ── eventos da corrida ──
    event(ev) {
        const race = this.c.race, p = race.player, me = ev.entity === p;
        switch (ev.type) {
            case 'largada': this.flags.startPos = p.pos; setTimeout(() => this.startReport(), 7000); break;
            case 'volta': if (me) this.lapReport(ev); break;
            case 'dano': this.say(ev.damage > 0.55 ? `Avaria grande na asa dianteira, ${this.name}! Venha para o box, aperte B.` : 'Tocou a asa dianteira. O carro vai sair de frente, mas dá para seguir. Se piorar, a gente troca no box.', { key: 'dano', cooldown: 8, prio: 3 }); break;
            case 'aviso': if (me) this.say(ev.n >= 2 ? `Cuidado com os limites de pista, ${this.name}. Mais um aviso e vem punição.` : 'Aviso de limite de pista. Mantenha as quatro rodas dentro.', { key: 'aviso', cooldown: 10, prio: 2 }); break;
            case 'punicao': if (me) this.say(`Punição de cinco segundos por limites de pista. Temos que abrir esse tempo na frente.`, { prio: 3 }); break;
            case 'box-entrada': if (me) this.say(pick(['Limitador ligado, entrando nos boxes.', 'Na faixa dos boxes. Mecânicos prontos.']), { prio: 2 }); break;
            case 'box-troca': if (me) this.say(`Parada de ${String(ev.stop.toFixed(1)).replace('.', ',')} segundos${ev.stop > 4.5 ? ', com a asa nova' : ''}. Pneus ${compName(ev.compound)}, frios: cuidado na primeira volta.`, { prio: 3 }); this.lastWearNote = 0; break;
            case 'box-saida': if (me && race.mode === 'corrida') setTimeout(() => this.say(`Voltou em P${p.pos}. Bom trabalho dos mecânicos.`, { prio: 2 }), 2500);
                else if (!me && race.mode === 'corrida' && Math.abs(ev.entity.pos - p.pos) <= 2) this.say(`${ev.entity.driver.name.split(' ')[0]} parou nos boxes.`, { key: 'adv-box', cooldown: 15, prio: 1 }); break;
            case 'bandeirada': if (!me) this.say(`Bandeira quadriculada para ${ev.entity.driver.name.split(' ')[0]}. Complete esta volta.`, { prio: 2 }); break;
            case 'chegada': if (me) this.finish(); break;
        }
    }
    boxRequest(on, comp) { this.say(on ? `Entendido, box nesta volta. Pneus ${compName(comp)} preparados.` : 'Ok, cancelado. Fica na pista.', { key: 'boxreq', cooldown: 1, prio: 3 }); }

    startReport() {
        const race = this.c.race, p = race.player;
        if (race.mode !== 'corrida' || p.finished) return;
        const d = this.flags.startPos - p.pos;
        this.say(d > 0 ? `Ótima largada! Ganhou ${d} ${d > 1 ? 'posições' : 'posição'}, está em P${p.pos}.` : d < 0 ? `Largada difícil, perdemos ${-d}. P${p.pos}. Tem muita corrida pela frente.` : `Largada limpa. P${p.pos}.`, { prio: 2 });
    }

    lapReport(ev) {
        const race = this.c.race, p = race.player;
        if (race.mode === 'corrida') {
            const st = race.standings(), i = st.indexOf(p), ahead = st[i - 1], behind = st[i + 1];
            const rem = race.opts.laps - p.lap + 1;   // voltas que faltam contando esta
            if (rem <= 0 || p.finished) return;     // a chegada tem a própria mensagem
            const parts = [];
            if (rem === 1) parts.push(pick([`Última volta, ${this.name}!`, 'Última volta! Traga o carro para casa.']));
            else parts.push(`P${p.pos}, faltam ${rem} voltas.`);
            if (ev.valid) parts.push('Volta de ' + sayTime(ev.time) + '.');
            const gap = (a, b) => Math.max(0, (a.progress - b.progress) / Math.max(20, b.car.speed));
            if (ahead && gap(ahead, p) < 1.2) parts.push(`${ahead.driver.name.split(' ')[0]} está a ${sec(gap(ahead, p))}${gap(ahead, p) < 1 ? ', você tem a asa móvel' : ''}.`);
            else if (behind && gap(p, behind) < 1) parts.push(`${behind.driver.name.split(' ')[0]} está colado, a ${sec(gap(p, behind))}. Defenda.`);
            if (p.car.damage > 0.3 && rem > 1) parts.push('A asa ainda está danificada.');
            this.say(parts.join(' '), { prio: 2 });
        } else if (this.c.quali && this.c.qualiPos) {
            const n = this.c.qualiPos();
            this.say(ev.valid ? `Volta de ${sayTime(ev.time)}. Isso te coloca em P${n.pos} provisório, de ${n.total}.` : 'Volta invalidada. Vamos de novo.', { prio: 3 });
        } else if (race.mode === 'relogio') {
            if (!ev.valid) this.say(pick(['Volta inválida. Respira e vai de novo.', 'Essa não valeu, limites de pista.']), { key: 'inv', cooldown: 20, prio: 1 });
            else if (ev.best) this.say(pick([`Volta mais rápida! ${sayTime(ev.time)}. Excelente, ${this.name}.`, `Recorde pessoal! ${sayTime(ev.time)}.`]), { prio: 2 });
            else if (ev.delta != null && ev.delta < 0.5) this.say(`Por pouco: ${sec(ev.delta)} da sua melhor.`, { prio: 1 });
        }
    }

    finish() {
        const race = this.c.race, p = race.player, pos = p.pos;
        const champ = this.c.champ ? ' Pontos importantes no campeonato.' : '';
        if (pos === 1) this.say(pick([`Vitória! Você venceu, ${this.name}! Que corrida!`, `É vitória! P1! Sensacional, ${this.name}!`]) + champ, { prio: 3 });
        else if (pos <= 3) this.say(`Pódio! P${pos}! Excelente trabalho, ${this.name}.` + champ, { prio: 3 });
        else if (pos <= 10) this.say(`Bandeira quadriculada. P${pos}, nos pontos. Bom trabalho.`, { prio: 3 });
        else this.say(`Bandeira quadriculada, P${pos}. Vamos analisar os dados e voltar mais fortes.`, { prio: 3 });
    }
}
