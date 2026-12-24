<?php
require __DIR__ . '/lib.php'; hr_post_only(); hr_session(); hr_check_csrf();
$_SESSION = []; session_regenerate_id(true); $_SESSION['csrf'] = bin2hex(random_bytes(16));
hr_json(['ok' => true, 'csrf' => $_SESSION['csrf']]);
