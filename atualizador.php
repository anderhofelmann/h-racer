<?php
/*
 * Atualizador: baixa a versão mais recente deste jogo no GitHub e substitui os arquivos.
 * Abra no navegador (ex.: https://seu-site/h-racer/atualizador.php) e clique em "Atualizar".
 *
 * Nunca substitui nada em data/ nem mexe em .git:
 * em data/ só cria o que falta (como o data/.htaccess, que bloqueia o acesso de fora).
 * O .htaccess e o .user.ini da raiz também só são criados se ainda não existirem.
 * Também não apaga arquivos: só cria e substitui.
 * Tudo o que acontece fica registrado em data/atualizador.log.
 */
declare(strict_types=1);

const REPO   = 'anderhofelmann/h-racer';  // dono/repositório no GitHub (público)
const BRANCH = 'main';
const NOME   = 'H-Racer';

const PROTEGIDOS = ['.git', 'php.ini', 'error_log'];
const SO_SE_NAO_EXISTIR = ['.htaccess', '.user.ini'];   // na raiz: cria se faltar, nunca substitui

@set_time_limit(300);
@ini_set('memory_limit', '256M');
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');

$raiz = __DIR__;
$dataDir = $raiz . '/data';
if (!is_dir($dataDir)) @mkdir($dataDir, 0775, true);
$logFile = $dataDir . '/atualizador.log';
$versaoFile = $dataDir . '/versao.json';
$lockFile = $dataDir . '/atualizador.lock';
$linhas = [];

function registra(string $msg, bool $erro = false): void {
    global $linhas, $logFile;
    $linhas[] = [$msg, $erro];
    @file_put_contents($logFile, '[' . date('Y-m-d H:i:s') . '] ' . ($erro ? 'ERRO: ' : '') . $msg . "\n", FILE_APPEND | LOCK_EX);
}
function http_get(string $url, ?string $destino = null): array {
    $ua = 'Atualizador-' . NOME;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        $fp = $destino ? fopen($destino, 'wb') : null;
        curl_setopt_array($ch, [CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 5, CURLOPT_CONNECTTIMEOUT => 15, CURLOPT_TIMEOUT => 180,
            CURLOPT_USERAGENT => $ua, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_HTTPHEADER => ['Accept: application/vnd.github+json']]);
        if ($fp) curl_setopt($ch, CURLOPT_FILE, $fp); else curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        $body = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); $err = curl_error($ch); curl_close($ch);
        if ($fp) fclose($fp);
        return [$code, $fp ? '' : (string)$body, $err];
    }
    $ctx = stream_context_create(['http' => ['header' => "User-Agent: $ua\r\nAccept: application/vnd.github+json\r\n", 'timeout' => 180, 'follow_location' => 1]]);
    $body = @file_get_contents($url, false, $ctx);
    $code = 0; foreach ($http_response_header ?? [] as $h) if (preg_match('#^HTTP/\S+ (\d+)#', $h, $m)) $code = (int)$m[1];
    if ($body === false) return [$code, '', 'falha ao baixar (allow_url_fopen desligado?)'];
    if ($destino) { file_put_contents($destino, $body); return [$code, '', '']; }
    return [$code, $body, ''];
}
// O commit mais recente do ramo, em tempo real. A API e o pacote "por nome do ramo" do GitHub guardam cache de alguns
// minutos e podiam instalar a versão anterior; a lista de referências do git não guarda.
function ultimo_sha(): ?string {
    [$code, $body] = http_get('https://github.com/' . REPO . '.git/info/refs?service=git-upload-pack');
    return $code === 200 && preg_match('#([0-9a-f]{40}) refs/heads/' . preg_quote(BRANCH, '#') . '\n#', $body, $m) ? $m[1] : null;
}
function ultima_versao(): ?array {
    $sha = ultimo_sha();
    if ($sha === null) return null;
    // data e mensagem: pedidas pelo código do commit, que nunca muda (se a API falhar, a atualização segue sem elas)
    [$code, $body] = http_get('https://api.github.com/repos/' . REPO . '/commits/' . $sha);
    $j = $code === 200 ? json_decode($body, true) : null;
    return ['sha' => $sha, 'data' => (string)($j['commit']['committer']['date'] ?? ''), 'msg' => strtok((string)($j['commit']['message'] ?? ''), "\n") ?: ''];
}
function protegido(string $rel): bool {
    $primeiro = explode('/', $rel)[0];
    return in_array($primeiro, PROTEGIDOS, true);
}
function apaga_pasta(string $d): void {
    if (!is_dir($d)) return;
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($d, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($it as $f) $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
    @rmdir($d);
}
function e(string $s): string { return htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); }

$instalada = is_file($versaoFile) ? json_decode((string)file_get_contents($versaoFile), true) : null;
$ultima = ultima_versao();
$feito = false; $ok = false;

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && ($_POST['acao'] ?? '') === 'atualizar') {
    $feito = true;
    if (is_file($lockFile) && time() - (int)filemtime($lockFile) < 120) {
        registra('Outra atualização começou há menos de 2 minutos. Aguarde e tente de novo.', true);
    } else {
        @touch($lockFile);
        registra('Início da atualização de ' . NOME . ' a partir de github.com/' . REPO . ' (' . BRANCH . ').');
        $tmp = $dataDir . '/_atualizacao_' . bin2hex(random_bytes(4));
        $zip = $tmp . '.zip';
        try {
            if (!class_exists('ZipArchive')) throw new RuntimeException('A extensão "zip" do PHP não está ativa na hospedagem. Ative-a no painel (Seletor de PHP / extensões) e tente de novo.');
            if (!is_writable($raiz)) throw new RuntimeException('A pasta do jogo não aceita gravação pelo PHP. Ajuste a permissão (755) da pasta ' . $raiz . '.');
            if (!$ultima) throw new RuntimeException('Não consegui consultar o GitHub agora. Nada foi alterado.');
            [$code, , $err] = http_get('https://codeload.github.com/' . REPO . '/zip/' . $ultima['sha'], $zip);   // o pacote exato desse commit
            if ($code !== 200 || !is_file($zip) || filesize($zip) < 100) throw new RuntimeException('Não consegui baixar do GitHub (HTTP ' . $code . ($err ? ', ' . $err : '') . ').');
            registra('Pacote baixado: ' . round(filesize($zip) / 1024) . ' KB.');
            $z = new ZipArchive();
            if ($z->open($zip) !== true) throw new RuntimeException('O arquivo baixado não é um ZIP válido.');
            if (!$z->extractTo($tmp)) throw new RuntimeException('Não consegui descompactar o pacote.');
            $z->close();
            $dirs = glob($tmp . '/*', GLOB_ONLYDIR);
            if (!$dirs) throw new RuntimeException('Pacote vazio.');
            $src = $dirs[0];
            // 1) confere antes de gravar: todo arquivo de destino precisa aceitar gravação
            $lista = []; $bloqueados = [];
            $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($src, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::SELF_FIRST);
            foreach ($it as $f) {
                $rel = str_replace('\\', '/', substr($f->getPathname(), strlen($src) + 1));
                if (protegido($rel)) continue;
                if ($f->isDir()) continue;
                $dest = $raiz . '/' . $rel;
                // data/ e os arquivos de configuração da raiz: só cria o que falta, nunca substitui
                if ((in_array($rel, SO_SE_NAO_EXISTIR, true) || str_starts_with($rel, 'data/')) && file_exists($dest)) continue;
                if (is_file($dest) && !is_writable($dest)) $bloqueados[] = $rel;
                $lista[] = [$f->getPathname(), $dest, $rel];
            }
            if ($bloqueados) throw new RuntimeException('Sem permissão de gravação em: ' . implode(', ', array_slice($bloqueados, 0, 8)) . (count($bloqueados) > 8 ? '…' : '') . '. Nada foi alterado.');
            // 2) copia
            $novos = 0; $trocados = 0; $iguais = 0;
            foreach ($lista as [$de, $para, $rel]) {
                $pasta = dirname($para);
                if (!is_dir($pasta) && !@mkdir($pasta, 0755, true)) throw new RuntimeException("Não consegui criar a pasta de $rel.");
                if (is_file($para) && md5_file($para) === md5_file($de)) { $iguais++; continue; }
                $existia = is_file($para);
                $tmpDest = $para . '.novo';
                if (!@copy($de, $tmpDest) || !@rename($tmpDest, $para)) { @unlink($tmpDest); throw new RuntimeException("Falhou ao gravar $rel (os arquivos anteriores a este já foram atualizados; rode de novo depois de corrigir)."); }
                $existia ? $trocados++ : $novos++;
                registra(($existia ? 'Atualizado: ' : 'Novo: ') . $rel);
            }
            if (function_exists('opcache_reset')) @opcache_reset();
            $info = $ultima;
            $info['instalada_em'] = date('c');
            @file_put_contents($versaoFile, json_encode($info, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
            $instalada = $info;
            registra("Concluído: $trocados atualizado(s), $novos novo(s), $iguais sem mudança. Dados dos jogadores preservados.");
            $ok = true;
        } catch (Throwable $ex) {
            registra($ex->getMessage(), true);
        } finally {
            @unlink($zip); apaga_pasta($tmp); @unlink($lockFile);
        }
    }
}
$atual = $instalada && $ultima && ($instalada['sha'] ?? '') === $ultima['sha'];
$curto = fn($s) => $s ? substr((string)$s, 0, 7) : '—';
$quando = fn($d) => $d ? date('d/m/Y H:i', strtotime((string)$d)) : '—';
?><!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<title>Atualizar <?= e(NOME) ?></title>
<style>
body{margin:0;min-height:100vh;background:radial-gradient(900px 600px at 50% -10%,#24402f,#14231b 50%,#0b140f);color:#f3ecdc;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;display:flex;justify-content:center;padding:24px 14px;box-sizing:border-box}
.card{width:min(640px,100%);background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:22px;box-shadow:0 10px 30px rgba(0,0,0,.3)}
h1{margin:0 0 4px;font-size:1.5rem}.sub{color:#b9b29f;margin:0 0 18px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px}.box{background:rgba(0,0,0,.25);border-radius:12px;padding:12px}.box small{display:block;color:#b9b29f;font-size:.75rem;text-transform:uppercase;letter-spacing:.06em}.box b{font-size:1.1rem}.box span{display:block;color:#b9b29f;font-size:.85rem}
.st{padding:10px 12px;border-radius:12px;margin:0 0 14px}.st.ok{background:rgba(95,211,141,.15);border:1px solid rgba(95,211,141,.5)}.st.new{background:rgba(217,180,90,.15);border:1px solid rgba(217,180,90,.5)}.st.bad{background:rgba(255,122,107,.15);border:1px solid rgba(255,122,107,.6)}
button{width:100%;border:0;border-radius:12px;padding:14px;font-weight:800;font-size:1.05rem;background:linear-gradient(180deg,#e8c25e,#c99a2e);color:#20170a;cursor:pointer}button:disabled{opacity:.6}
ul{list-style:none;padding:0;margin:14px 0 0;max-height:280px;overflow:auto;font-size:.88rem}li{padding:4px 8px;border-radius:8px}li.err{background:rgba(255,122,107,.15);color:#ffb3a8}
a{color:#e8c25e}.tiny{color:#b9b29f;font-size:.8rem;margin-top:14px}
</style></head><body><div class="card">
<h1>Atualizar <?= e(NOME) ?></h1>
<p class="sub">Baixa a última versão do GitHub (<?= e(REPO) ?>) e substitui os arquivos do jogo. Seus recordes ficam guardados no navegador de cada jogador.</p>
<div class="grid">
  <div class="box"><small>Instalada</small><b><?= e($curto($instalada['sha'] ?? '')) ?></b><span><?= $instalada ? e($quando($instalada['data'] ?? '')) : 'ainda não atualizada por aqui' ?></span></div>
  <div class="box"><small>Última no GitHub</small><b><?= e($curto($ultima['sha'] ?? '')) ?></b><span><?= $ultima ? e($quando($ultima['data']) . ' · ' . $ultima['msg']) : 'não consegui consultar agora' ?></span></div>
</div>
<?php if ($feito): ?>
  <div class="st <?= $ok ? 'ok' : 'bad' ?>"><?= $ok ? '✅ Atualização concluída.' : '⚠️ A atualização não terminou. Veja o motivo abaixo.' ?></div>
<?php elseif ($atual): ?>
  <div class="st ok">✅ Você já está na versão mais recente.</div>
<?php elseif ($ultima): ?>
  <div class="st new">🆕 Há uma versão para instalar.</div>
<?php endif; ?>
<form method="post" onsubmit="this.querySelector('button').disabled=true;this.querySelector('button').textContent='Atualizando… não feche a página'">
  <input type="hidden" name="acao" value="atualizar">
  <button type="submit"><?= $atual ? 'Reinstalar a versão mais recente' : 'Atualizar agora' ?></button>
</form>
<?php if ($linhas): ?><ul><?php foreach ($linhas as [$m, $err]): ?><li class="<?= $err ? 'err' : '' ?>"><?= e($m) ?></li><?php endforeach; ?></ul><?php endif; ?>
<p class="tiny">O registro completo fica em <code>data/atualizador.log</code>. <a href="./">Voltar ao jogo</a></p>
</div></body></html>
