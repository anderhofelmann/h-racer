<?php
require __DIR__ . '/lib.php'; hr_session();
if (!hr_data_ok()) hr_json(['error' => 'Falta permissão de gravação na pasta "data" do jogo. No gerenciador de arquivos da hospedagem, dê permissão 755 (ou 775) às pastas data, data/users e data/rate.', 'csrf' => $_SESSION['csrf']], 500);
$cfg = hr_config(); $out = ['logged' => false, 'csrf' => $_SESSION['csrf'], 'google_client_id' => (string)($cfg['google_client_id'] ?? '')];
if (!empty($_SESSION['email'])) { $u = hr_read_user($_SESSION['email']); if ($u) { $out['logged'] = true; $out['user'] = hr_public_user($u); } else { unset($_SESSION['email']); } }
hr_json($out);
