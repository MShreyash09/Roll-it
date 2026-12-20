import {base,head} from './products.mjs'
import {impact} from '../src/discovery/impact.mjs'
const report=impact(base,head)
for(const f of report.findings){
  console.log(f.consumer.file, f.consumer.line, f.consumer.path, f.status, f.broken??[])
}
