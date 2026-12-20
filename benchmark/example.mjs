import {readFileSync} from 'node:fs'
export function adapt({v,body:b}){
 const accept=value=>({decision:'accept',value})
 if(v!==1&&v!==2) return {decision:'review'}
 if(b.change==='unused'&&!b.reads.includes(b.removed)||b.change==='route'&&b.used!==b.changed) return {decision:'skip'}
 if('amount' in b) return accept(v===1?b.amount*100:b.amount)
 if('at' in b) return accept(Date.parse(b.at))
 if(b.customer) return accept({id:b.customer.id,city:b.customer.billing.city})
 if('city' in b) return accept({id:b.id,city:b.city})
 if('id' in b&&(typeof b.id==='string'||Number.isSafeInteger(b.id))) return accept(String(b.id))
 const label=b.name??b.label??b.customer_id??b.customerId
 return label===undefined?{decision:'review'}:accept(label)
}
if(process.argv[1]===import.meta.filename) console.log(JSON.stringify(JSON.parse(readFileSync(0,'utf8')).map(adapt)))
