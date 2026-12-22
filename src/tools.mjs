import {accessSync,constants,realpathSync,statSync} from 'node:fs'
import {dirname,isAbsolute,join} from 'node:path'
import {homedir} from 'node:os'

// Do not search the inspected working directory or untrusted PATH entries.
function installed(name,locations){
  for(const file of locations){
    if(!isAbsolute(file))continue
    try{
      const path=realpathSync(file)
      accessSync(path,constants.X_OK)
      if(statSync(path).isFile())return path
    }catch{
      // An optional installation location can be absent.
      continue
    }
  }
  throw Error('Missing '+name+' executable. Set ROLL_IT_'+name.toUpperCase()+'_BIN to its absolute path.')
}

export function tool(name){
  const override=process.env['ROLL_IT_'+name.toUpperCase()+'_BIN']
  if(override)return installed(name,[override])
  const home=homedir()
  if(process.platform!=='win32'){
    const dirs=['/usr/bin','/usr/local/bin','/opt/homebrew/bin',dirname(process.execPath),join(home,'.local/bin')]
    return installed(name,dirs.map(dir=>join(dir,name)))
  }
  const local=process.env.LOCALAPPDATA||join(home,'AppData/Local')
  const programs=process.env.ProgramFiles||'C:/Program Files'
  const locations={
    tailscale:[join(programs,'Tailscale/tailscale.exe')],
    gh:[join(programs,'GitHub CLI/gh.exe'),join(local,'Programs/GitHub CLI/gh.exe')],
    git:[join(programs,'Git/cmd/git.exe'),join(local,'Programs/Git/cmd/git.exe')],
    tirion:[join(local,'Programs/tirion/tirion.exe'),join(programs,'Tirion/tirion.exe'),join(home,'.local/bin/tirion.exe')],
    wsl:[join(process.env.SystemRoot||'C:/Windows','System32/wsl.exe')]
  }
  return installed(name,locations[name]??[])
}
