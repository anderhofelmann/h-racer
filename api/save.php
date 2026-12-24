<?php
/* Guarda na conta o que o jogo salva (ajustes, equipe, acertos, campeonato, recordes) e o resultado das corridas. */
require __DIR__ . '/lib.php'; hr_post_only(); hr_session(); hr_check_csrf();
if (empty($_SESSION['email'])) hr_json(['error' => 'Entre na sua conta.'], 401);
$in = hr_input(); $act = (string)($in['action'] ?? '');
const HR_TRACKS = ['serra-alta' => 4.69, 'vale-verde' => 3.49, 'porto' => 3.41, 'oval' => 4.03];   // km de cada pista
$res = hr_with_user($_SESSION['email'], function (array &$u) use ($in, $act) {
    if (!isset($u['stats']) || !is_array($u['stats'])) $u['stats'] = hr_empty_stats();
    $u['stats'] = array_merge(hr_empty_stats(), $u['stats']);
    if (!isset($u['kv']) || !is_array($u['kv'])) $u['kv'] = [];
    switch ($act) {
        case 'kv': {   // vários itens de uma vez: {items: {chave: texto | null}}
            $items = $in['items'] ?? null; if (!is_array($items) || count($items) > 20) return ['error' => 'Dados inválidos.'];
            foreach ($items as $k => $v) {
                $k = (string)$k; if (!hr_valid_key($k)) return ['error' => 'Item inválido.'];
                if ($v === null) { unset($u['kv'][$k]); continue; }
                if (!is_string($v) || strlen($v) > HR_MAX_VALUE) return ['error' => 'Item grande demais.'];
                $u['kv'][$k] = $v;
            }
            if (strlen(json_encode($u['kv'])) > HR_MAX_USER) return ['error' => 'A conta chegou ao limite de espaço.'];
            return ['ok' => true];
        }
        case 'result': {   // fim de corrida (corrida ou etapa do campeonato)
            $st = &$u['stats']; $now = time();
            if ($now - (int)$st['last_result_at'] < 20) return ['error' => 'Resultado repetido.'];
            $track = (string)($in['track'] ?? ''); if (!isset(HR_TRACKS[$track])) return ['error' => 'Pista inválida.'];
            $pos = (int)($in['pos'] ?? 0); $field = (int)($in['field'] ?? 0); $laps = (int)($in['laps'] ?? 0);
            if ($field < 2 || $field > 20 || $pos < 0 || $pos > $field || $laps < 1 || $laps > 80) return ['error' => 'Resultado inválido.'];
            $pts = (int)($in['points'] ?? 0); if ($pts < 0 || $pts > 26) $pts = 0;
            $st['races']++; $st['last_result_at'] = $now; $st['laps'] += $laps; $st['km'] = round((float)$st['km'] + $laps * HR_TRACKS[$track], 1);
            if ($pos === 0) $st['dnf']++;
            else { if ($pos === 1) $st['wins']++; if ($pos <= 3) $st['podiums']++; if ($st['best_finish'] === 0 || $pos < $st['best_finish']) $st['best_finish'] = $pos; }
            if (!empty($in['pole'])) $st['poles']++;
            if (!empty($in['fastest'])) $st['fastest_laps']++;
            $st['points'] += $pts;
            $bt = $st['by_track'][$track] ?? ['races' => 0, 'wins' => 0, 'best_finish' => 0];
            $bt['races']++; if ($pos === 1) $bt['wins']++; if ($pos > 0 && ($bt['best_finish'] === 0 || $pos < $bt['best_finish'])) $bt['best_finish'] = $pos;
            $st['by_track'][$track] = $bt;
            if (!empty($in['season_done'])) { $st['seasons']++; if (!empty($in['champion'])) $st['titles']++; }
            return ['ok' => true, 'stats' => $st];
        }
        case 'name': {
            $n = hr_clean_name((string)($in['name'] ?? '')); if (hr_len($n) < 2) return ['error' => 'Informe o seu nome (mínimo 2 letras).'];
            $u['name'] = $n; return ['ok' => true, 'name' => $n];
        }
    }
    return ['error' => 'Ação inválida.'];
});
if ($res === null) hr_json(['error' => 'Falha ao acessar a sua conta.'], 500);
hr_json($res, isset($res['error']) ? 422 : 200);
