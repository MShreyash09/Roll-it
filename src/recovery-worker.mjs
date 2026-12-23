import {readFileSync} from 'node:fs'
import {verify} from './recovery-verify.mjs'
import {recover} from './recovery-policy.mjs'

const {role,data}=JSON.parse(readFileSync(0,'utf8'))
if(role==='verify') console.log(JSON.stringify(verify(data.source,data.rows)))
else if(role==='recover') console.log(JSON.stringify(recover(data)))
else throw Error('Unknown recovery role')
