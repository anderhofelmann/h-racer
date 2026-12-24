<?php
require __DIR__ . '/lib.php'; hr_post_only(); hr_session(); hr_check_csrf();
if (!hr_rate('reg', 8, 600)) hr_json(['error' => 'Muitas tentativas. Aguarde alguns minutos.'], 429);
$in = hr_input(); $name = hr_clean_name((string)($in['name'] ?? '')); $email = hr_norm_email((string)($in['email'] ?? '')); $pass = (string)($in['password'] ?? '');
if (hr_len($name) < 2) hr_json(['error' => 'Informe o seu nome (mínimo 2 letras).'], 422);
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 120) hr_json(['error' => 'E-mail inválido.'], 422);
if (strlen($pass) < 6 || strlen($pass) > 100) hr_json(['error' => 'A senha precisa ter de 6 a 100 caracteres.'], 422);
$u = hr_create_user($name, $email, $pass); if (!$u) hr_json(['error' => 'Este e-mail já está cadastrado. Use "Entrar".'], 409);
session_regenerate_id(true); $_SESSION['email'] = $email; $_SESSION['csrf'] = bin2hex(random_bytes(16));
hr_json(['ok' => true, 'csrf' => $_SESSION['csrf']]);
