<?php
/* Entrar/cadastrar com a conta Google (Google Identity Services). Só funciona depois que data/config.json tiver o "google_client_id". */
require __DIR__ . '/lib.php'; hr_post_only(); hr_session(); hr_check_csrf();
$cfg = hr_config(); $cid = (string)($cfg['google_client_id'] ?? ''); if ($cid === '') hr_json(['error' => 'Login com Google ainda não foi configurado.'], 503);
if (!hr_rate('google', 20, 600)) hr_json(['error' => 'Muitas tentativas. Aguarde alguns minutos.'], 429);
$in = hr_input(); $tok = (string)($in['credential'] ?? ''); if (strlen($tok) < 100 || strlen($tok) > 4000 || !preg_match('/^[A-Za-z0-9_\-\.]+$/', $tok)) hr_json(['error' => 'Credencial inválida.'], 422);
$ch = curl_init('https://oauth2.googleapis.com/tokeninfo?id_token=' . $tok); curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_SSL_VERIFYPEER => true]);
$resp = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
$j = $resp ? json_decode($resp, true) : null;
if ($code !== 200 || !is_array($j)) hr_json(['error' => 'O Google não confirmou o login. Tente de novo.'], 401);
if (($j['aud'] ?? '') !== $cid || !in_array($j['iss'] ?? '', ['accounts.google.com', 'https://accounts.google.com'], true) || (int)($j['exp'] ?? 0) < time() - 30) hr_json(['error' => 'Credencial do Google inválida.'], 401);
if (!in_array((string)($j['email_verified'] ?? ''), ['true', '1'], true) && ($j['email_verified'] ?? false) !== true) hr_json(['error' => 'O e-mail do Google não está verificado.'], 401);
$email = hr_norm_email((string)($j['email'] ?? '')); if (!filter_var($email, FILTER_VALIDATE_EMAIL)) hr_json(['error' => 'E-mail do Google inválido.'], 401);
$name = hr_clean_name((string)($j['name'] ?? '')) ?: explode('@', $email)[0];
$u = hr_read_user($email); if (!$u) $u = hr_create_user($name, $email, null, 'google'); if (!$u) hr_json(['error' => 'Não foi possível criar a conta.'], 500);
session_regenerate_id(true); $_SESSION['email'] = $email; $_SESSION['csrf'] = bin2hex(random_bytes(16));
hr_json(['ok' => true, 'csrf' => $_SESSION['csrf']]);
