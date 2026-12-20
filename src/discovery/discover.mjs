import {parse} from '@babel/parser'
import babel from '@babel/traverse'
import {posix} from 'node:path'
import {extractRoute} from './routeExtractor.mjs'

const traverse=babel.default??babel
const extensions=['.js','.mjs','.cjs','.jsx','.ts','.tsx']
export const supported=file=>extensions.includes(posix.extname(file))
const name=n=>n?.name??n?.value
const sourceOf=n=>n?.type==='CallExpression' && n.callee.name==='require' ? n.arguments[0]?.value : undefined
function url(n){
  if(n?.type==='StringLiteral') return n.value
  if(n?.type==='TemplateLiteral') return n.quasis.map(q=>q.value.cooked).join(':param')
}
function shape(fn){
  const response=fn?.node.params?.[1]?.name
  if(!response)return null
  const outputs=[]
  fn.traverse({CallExpression(p){
    const {callee,arguments:[body]}=p.node
    if(callee.object?.name!==response||callee.property?.name!=='json')return
    if(body?.type!=='ObjectExpression'||body.properties.some(k=>k.computed||!k.key))outputs.push(null)
    else outputs.push(body.properties.map(k=>name(k.key)))
  }})
  return outputs.length===1?outputs[0]:null
}
function reads(call,response=false){
  let p=call
  if(p.parentPath.isAwaitExpression())p=p.parentPath
  if(!p.parentPath.isVariableDeclarator())return null
  const id=p.parentPath.node.id
  if(id.type!=='Identifier')return null
  const refs=p.scope.getBinding(id.name)?.referencePaths
  if(!refs?.length)return null
  const fields=[]
  for(const ref of refs){
    const parent=ref.parentPath
    if(!parent.isMemberExpression()||parent.node.computed||ref.key!=='object')return null
    // Header lookups belong to the HTTP response, never the parsed JSON object.
    if(response && parent.node.property.name==='headers' &&
       parent.parentPath.isMemberExpression() && parent.parentPath.node.property.name==='get' &&
       parent.parentPath.parentPath.isCallExpression()) continue
    if(parent.node.property.name==='json'&&parent.parentPath.isCallExpression()){
      const inner=reads(parent.parentPath)
      if(!inner)return null
      fields.push(...inner)
    }else fields.push(parent.node.property.name)
  }
  return [...new Set(fields)]
}
export function discover(files){
  const routes=[],consumers=[],unknown=[],mounts=new Map(),exports=new Map()
  for(const [file,code] of Object.entries(files)){
    if(!supported(file))continue
    let ast
    try{ast=parse(code,{sourceType:'unambiguous',plugins:[...(file.endsWith('ts')||file.endsWith('tsx')?['typescript']:[]),...(file.endsWith('.ts')?[]:['jsx'])]})}
    catch(e){unknown.push({file,line:e.loc?.line,reason:'parse error'});continue}
    const express=new Set(),factories=new Set(),routers=new Map(),imports=new Map()
    const key=id=>file+'#'+id
    function register(id,source){
      if(source==='express')express.add(id)
      if(source?.startsWith('.')){
        const base=posix.join(posix.dirname(file),source)
        imports.set(id,[base,...extensions.map(e=>base+e)].find(f=>Object.hasOwn(files,f)))
      }
    }
    traverse(ast,{
      ImportDeclaration({node}){
        for(const s of node.specifiers){
          if(node.source.value==='express'&&s.imported?.name==='Router')factories.add(s.local.name)
          else register(s.local.name,node.source.value)
        }
      },
      VariableDeclarator({node,scope}){
        const {id,init}=node
        if(!id.name)return
        register(id.name,sourceOf(init))
        const c=init?.callee
        if(c&&(express.has(c.name)||factories.has(c.name)||
          (express.has(c.object?.name)&&c.property?.name==='Router')))routers.set(id.name,scope.getBinding(id.name))
      },
      ExportDefaultDeclaration({node}){if(node.declaration.name)exports.set(file,key(node.declaration.name))},
      AssignmentExpression({node}){
        if(node.left.object?.name==='module'&&node.left.property?.name==='exports'&&node.right.name)exports.set(file,key(node.right.name))
      }
    })
    traverse(ast,{CallExpression(p){
      const {callee:c,arguments:args,loc}=p.node
      const at={file,line:loc.start.line}
      const warn=reason=>unknown.push({...at,reason})
      if(c.name==='fetch'&&!p.scope.getBinding('fetch')){
        const path=url(args[0])
        if(!path?.startsWith('/')||path.startsWith('//')||args.length>1)return warn('unresolved fetch')
        consumers.push({...at,method:'GET',path:path.split('?')[0],fields:reads(p,true)})
        return
      }
      const id=c.object?.name
      if(!routers.has(id)||routers.get(id)!==p.scope.getBinding(id))return
      if(c.property?.name==='use'){
        const child=args[1]?.name
        if(args[0]?.type!=='StringLiteral'||!child)return warn('unresolved middleware or mount')
        const target=routers.has(child)?key(child):imports.get(child)
        if(!target)return warn('unresolved router import')
        mounts.set(target,[...(mounts.get(target)??[]),args[0].value])
        return
      }
      const route=extractRoute(p.node,routers)
      if(!route?.path)return warn('unresolved route')
      const handler=p.get('arguments').at(-1)
      let fn=handler.isFunction()?handler:p.scope.getBinding(route.handler??'')?.path
      if(fn?.isVariableDeclarator())fn=fn.get('init')
      routes.push({...at,...route,router:key(id),fields:fn?.isFunction()?shape(fn):null})
    }})
  }
  const endpoints=routes.flatMap(({router,...r})=>{
    const prefixes=mounts.get(router)??(exports.get(r.file)===router?mounts.get(r.file):null)??['']
    return prefixes.map(prefix=>({...r,path:(prefix+'/'+r.path).replaceAll(/\/{2,}/g,'/')}))
  })
  return {endpoints,consumers,unknown}
}
