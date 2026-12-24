<?php
require __DIR__ . '/lib.php'; hr_post_only(); hr_session(); hr_check_csrf();
if (!hr_rate('login', 12, 600)) hr_json(['error' => 'Muitas tentativas. Aguarde alguns minutos.'], 429);
$in = hr_input(); $email = hr_norm_email((string)($in['email'] ?? '')); $pass = (string)($in['password'] ?? '');
$u = $email ? hr_read_user($email) : null;
if (!$u || empty($u['pass']) || !password_verify($pass, $u['pass'])) {
    if ($u && empty($u['pass'])) hr_json(['error' => 'Esta conta foi criada com o Google. Use o botão "Entrar com o Google".'], 401);
    hr_json(['error' => 'E-mail ou senha incorretos.'], 401);
}
session_regenerate_id(true); $_SESSION['email'] = $email; $_SESSION['csrf'] = bin2hex(random_bytes(16));
hr_json(['ok' => true, 'csrf' => $_SESSION['csrf']]);
