const base={
 'app.js':"import express from 'express'; import products from './routes/products.js'; const app=express(); app.use('/api', products)",
 'routes/products.js':`
 const express=require('express')
 const router=express.Router()
 // router.get('/ghost', ghost)
 const str="router.get('/fake', fake)"
 function shadow(router){router.get('/other',other)}
 router.get(
  '/products/:id', auth, details
 )
 function details(req,res){res.json({price:500,name:'Japan'})}
 module.exports=router`,
 'invoice.ts':"async function invoice(id:string){const r=await fetch(\u0060/api/products/\u0024{id}\u0060); const p=await r.json(); return p.price}",
 'title.jsx':"async function load(){const r=await fetch('/api/products/101');const p=await r.json();return <b>{p.name}</b>}"
}
const head={...base,'routes/products.js':base['routes/products.js'].replace('price:500','amount:50000')}
export {base,head}
