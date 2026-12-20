import {base,head} from './products.mjs'
import {impact} from '../src/discovery/impact.mjs'
import {reproduce} from '../src/reproduce.mjs'

export function example(rename=true){
  const target=rename?head:{...base,'routes/products.js':base['routes/products.js'].replace('500','50000')}
  const report=impact(base,target)
  const pair={
    transaction:'order-101',line:1,request:{method:'GET',path:'/api/products/101'},
    before:{id:'order-101',status:200,body:{price:500,name:'Japan'}},
    after:{id:'order-101',status:200,body:rename?{amount:50000,name:'Japan'}:{price:50000,name:'Japan'}}
  }
  const fixtures={base:'demo-v1',head:rename?'renamed':'scaled',samples:[
    {...pair,file:'invoice.ts',expected:{price:500}},
    {...pair,file:'title.jsx',expected:{name:'Japan'}}
  ]}
  return {report,fixtures}
}
if(process.argv[1]===import.meta.filename){
  for(const rename of [true,false]){
    const {report,fixtures}=example(rename)
    const result=reproduce(report,fixtures,fixtures.base,fixtures.head)
    console.log(fixtures.head)
    console.table(result.results.map(({file,staticStatus,status})=>({file,staticStatus,status})))
  }
}
