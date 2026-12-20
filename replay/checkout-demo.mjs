import {rmSync} from 'node:fs'
import {sampleRepository} from './checkout-sample.mjs'
import {verifyCheckout} from '../src/checkout.mjs'

export function checkoutFixtures(base,head){
  const samples=[['0012','Pune','Mumbai'],['9007199254740993','Mumbai','Pune']].map(([id,city,shipping],i)=>{
    const transaction='order-'+i
    const previous={customer_id:id,billing_city:city}
    const current={customer:{id,billing:{city},shipping:{city:shipping}}}
    return {file:'client.mjs',line:3,transaction,request:{method:'GET',path:'/orders/'+transaction},
      ledger:{order:transaction,id,city},expected:{order:previous},
      before:{id:transaction,version:'1',status:200,body:{order:previous}},
      after:{id:transaction,version:'2',status:200,body:{order:current}}}
  })
  return {base,head,samples}
}

if(process.argv[1]===import.meta.filename){
  const root=process.cwd()
  const {dir,base,head,candidate}=sampleRepository()
  try{
    process.chdir(dir)
    const report=await verifyCheckout({fixtures:checkoutFixtures(base,head),candidate})
    console.log(JSON.stringify(report,null,2))
    if(report.status==='blocked')process.exitCode=2
  }finally{
    process.chdir(root)
    rmSync(dir,{recursive:true,force:true})
  }
}
