// H-Racer — campeonato: temporada nas três pistas, pontos e classificação
// Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
import { DRIVERS, TEAMS } from './ai.js';

export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const KEY = 'hracer.campeonato.v1';
export const PLAYER = { name: 'Você', short: 'VOC', team: 0, get number() { return TEAMS[0].playerNumber || 13; }, skill: 1 };

// nova temporada: os adversários são os melhores pelo nível, sempre os mesmos
export function newSeason(tracks, opts) {
    const n = Math.max(5, Math.min(19, opts.opponents));
    const field = DRIVERS.slice().sort((a, b) => b.skill - a.skill).slice(0, n).map((d) => d.short);
    return { v: 1, tracks: tracks.slice(), laps: opts.laps, difficulty: opts.difficulty, field: ['VOC', ...field], round: 0, results: [], done: false, started: Date.now() };
}

export const driverByShort = (s) => (s === 'VOC' ? PLAYER : DRIVERS.find((d) => d.short === s));

// pontos de uma corrida: ordem de chegada (siglas) + quem fez a volta mais rápida
export function racePoints(order, fastest) {
    const pts = {};
    order.forEach((s, i) => { pts[s] = POINTS[i] || 0; });
    if (fastest && order.indexOf(fastest) >= 0 && order.indexOf(fastest) < 10) pts[fastest] += 1; // volta mais rápida, se terminou entre os 10
    return pts;
}

export function addResult(season, trackId, order, fastest, out = []) {
    const pts = racePoints(order, out.includes(fastest) ? null : fastest);
    for (const s of out) delete pts[s];   // abandono não pontua
    season.results.push({ track: trackId, order, fastest, pts });
    season.round++;
    if (season.round >= season.tracks.length) season.done = true;
    return pts;
}

// classificação de pilotos (desempate: mais vitórias, depois melhor resultado)
export function driverStandings(season) {
    const rows = season.field.map((s) => ({ short: s, driver: driverByShort(s), points: 0, wins: 0, best: 99, results: [] }));
    const by = Object.fromEntries(rows.map((r) => [r.short, r]));
    for (const res of season.results) {
        res.order.forEach((s, i) => { const r = by[s]; if (!r) return; r.points += res.pts[s] || 0; if (i === 0) r.wins++; r.best = Math.min(r.best, i + 1); r.results.push(i + 1); });
    }
    return rows.sort((a, b) => b.points - a.points || b.wins - a.wins || a.best - b.best);
}

export function teamStandings(season) {
    const map = new Map();
    for (const r of driverStandings(season)) {
        const t = r.driver.team;
        if (!map.has(t)) map.set(t, { team: TEAMS[t], index: t, points: 0 });
        map.get(t).points += r.points;
    }
    return [...map.values()].sort((a, b) => b.points - a.points);
}

// grid da próxima etapa: líder do campeonato larga na frente (na 1ª etapa, pelo nível)
export function gridOrder(season) {
    if (!season.results.length) {
        const g = season.field.slice(1);
        g.splice(Math.floor(g.length / 2), 0, 'VOC');
        return g;
    }
    return driverStandings(season).map((r) => r.short);
}

export function loadSeason() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
export function saveSeason(s) { try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch {} }
