import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { styles } from './morning-html.mjs'

const asset = name => readFileSync(new URL(name, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const script = asset('./monitor-client.js')
export const scriptHash = createHash('sha256').update(script).digest('base64')
export const monitorShell = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icon-180.png">
<meta name="theme-color" content="#143e40">
<title>Roll it · Campaign monitor</title>
<style>${styles}
${asset('./monitor.css')}</style>
</head>
<body>
<div class="bar">
  <div><span id="connection" role="status">Connecting…</span><small id="updated"></small>
  <button type="button" id="refresh">Refresh</button></div>
</div>
<form id="login" hidden>
  <h1>Roll it</h1>
  <label>Private token or full pairing link <input id="token" type="password" autocomplete="off" required></label>
  <button>Connect</button>
  <small>Install from the browser menu on Android or Share → Add to Home Screen on iPhone. Open the installed app and pair this device to stay signed in.</small>
</form>
<section id="controls" class="panel" hidden></section>
<div id="report"></div>
<section id="pair" class="panel" hidden><h2>Keep this device connected</h2>
<p>Remember this role for seven days on this private device. Pairing replaces any previous role in this browser.</p>
<button type="button" id="remember">Pair this device</button><p role="status" id="pair-status"></p></section>
<section id="device" class="panel" hidden></section>
<script>${script}</script>
</body>
</html>`
