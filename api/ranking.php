<?php
/**
 * H-Racer — ranking online por pista (contra o relógio).
 * GET  ?pista=serra-alta          → os 20 melhores tempos
 * POST {pista, tempo, setores} → grava o tempo de quem está logado (fica o melhor de cada conta, com o nome da conta)
 * Os dados ficam em data/ranking-<pista>.json, protegidos pelo data/.htaccess.
 * Copyright (C) 2026 Anderson Höfelmann — GPL-3.0-or-later
 */
declare(strict_types=1);
require __DIR__ . '/lib.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

// pistas aceitas e o tempo mínimo possível (s): abaixo disso é erro ou trapaça
const PISTAS = ['serra-alta' => 70.0, 'vale-verde' => 58.0, 'porto' => 57.0, 'oval' => 36.0,
    'serra-alta-moto' => 80.0, 'vale-verde-moto' => 68.0, 'porto-moto' => 68.0, 'oval-moto' => 42.0];
const MAX_LISTA = 100;
$dir = hr_data_dir();

function responder(int $code, array $dados): void { http_response_code($code); echo json_encode($dados, JSON_UNESCAPED_UNICODE); exit; }
function ler(string $arq): array { if (!is_file($arq)) return []; $d = json_decode((string)file_get_contents($arq), true); return is_array($d) ? $d : []; }

$pista = (string)($_GET['pista'] ?? '');
$uid = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // só grava tempo de quem está logado; o nome vem da conta (primeiro nome + inicial do sobrenome)
    hr_session(); hr_check_csrf();
    if (empty($_SESSION['email']) || !($conta = hr_read_user($_SESSION['email']))) responder(401, ['erro' => 'Entre na sua conta']);
    $uid = (string)$conta['id'];
    $partes = preg_split('/\s+/u', trim((string)$conta['name'])) ?: [''];
    $nomeConta = $partes[0] . (count($partes) > 1 ? ' ' . mb_substr(end($partes), 0, 1) . '.' : '');
    $in = json_decode((string)file_get_contents('php://input'), true);
    if (!is_array($in)) responder(400, ['erro' => 'Dados inválidos']);
    $pista = (string)($in['pista'] ?? '');
}
if (!isset(PISTAS[$pista])) responder(400, ['erro' => 'Pista desconhecida']);
$arq = "$dir/ranking-$pista.json";

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    $lista = ler($arq);
    // a identificação interna da conta não sai do servidor
    responder(200, ['pista' => $pista, 'tempos' => array_map(fn($r) => array_diff_key($r, ['uid' => 1]), array_slice($lista, 0, 20))]);
}

// ── gravar um tempo ──
$nome = trim(preg_replace('/[^\p{L}\p{N} ._-]/u', '', $nomeConta) ?? '');
$nome = mb_substr(preg_replace('/\s+/', ' ', $nome), 0, 16);
$tempo = (float)($in['tempo'] ?? 0);
$setores = array_map('floatval', array_slice((array)($in['setores'] ?? []), 0, 3));
if (mb_strlen($nome) < 2) responder(400, ['erro' => 'Nome muito curto']);
if ($tempo < PISTAS[$pista] || $tempo > 400) responder(400, ['erro' => 'Tempo fora do possível']);
if (count($setores) === 3 && abs(array_sum($setores) - $tempo) > 0.05) responder(400, ['erro' => 'Setores não batem com o tempo']);

if (!is_dir($dir) && !mkdir($dir, 0755, true)) responder(500, ['erro' => 'Sem pasta de dados']);
// um envio a cada 5 s por endereço
$ip = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . 'h-racer');
$lim = "$dir/limite.json";
$fl = fopen($lim, 'c+');
if ($fl && flock($fl, LOCK_EX)) {
    $l = json_decode((string)stream_get_contents($fl), true) ?: [];
    $agora = time();
    if (($l[$ip] ?? 0) > $agora - 5) { flock($fl, LOCK_UN); responder(429, ['erro' => 'Espere alguns segundos']); }
    $l[$ip] = $agora;
    $l = array_filter($l, fn($t) => $t > $agora - 3600);
    ftruncate($fl, 0); rewind($fl); fwrite($fl, json_encode($l)); flock($fl, LOCK_UN);
}
if ($fl) fclose($fl);

$f = fopen($arq, 'c+');
if (!$f || !flock($f, LOCK_EX)) responder(500, ['erro' => 'Não consegui gravar']);
$lista = json_decode((string)stream_get_contents($f), true) ?: [];
$melhorou = true;
foreach ($lista as $i => $r) {
    if (($r['uid'] ?? '') === $uid || (empty($r['uid']) && mb_strtolower($r['nome']) === mb_strtolower($nome))) {
        if ($r['tempo'] <= $tempo) $melhorou = false; else array_splice($lista, $i, 1);
        break;
    }
}
if ($melhorou) {
    $lista[] = ['nome' => $nome, 'uid' => $uid, 'tempo' => round($tempo, 3), 'setores' => $setores, 'data' => date('Y-m-d')];
    usort($lista, fn($a, $b) => $a['tempo'] <=> $b['tempo']);
    $lista = array_slice($lista, 0, MAX_LISTA);
    ftruncate($f, 0); rewind($f); fwrite($f, json_encode($lista, JSON_UNESCAPED_UNICODE));
}
flock($f, LOCK_UN); fclose($f);
$pos = 0; foreach ($lista as $i => $r) if (($r['uid'] ?? '') === $uid) $pos = $i + 1;
responder(200, ['ok' => true, 'melhorou' => $melhorou, 'posicao' => $pos, 'total' => count($lista)]);
