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
  <label>Private monitor token <input id="token" type="password" autocomplete="off" required></label>
  <button>Connect</button>
</form>
<section id="controls" class="panel" hidden></section>
<div id="report"></div>
<script>${script}</script>
</body>
</html>`
