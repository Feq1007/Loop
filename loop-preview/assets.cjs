const fs=require('node:fs')
const path=require('node:path')
const types={
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',avif:'image/avif',
  mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',m4v:'video/mp4',
  html:'html',htm:'html',md:'markdown',markdown:'markdown'
}
const excluded=/^(?:\.|node_modules$|__pycache__$|desktop\.ini$|thumbs\.db$|credentials?(?:\.|$)|secrets?(?:\.|$)|id_rsa|id_ed25519)|\.(?:pem|key|pfx|p12|env)$/i
function type(file){
  const ext=path.extname(file).slice(1).toLowerCase()
  return Object.hasOwn(types,ext)?types[ext]:/^(txt|js|ts|jsx|tsx|py|json|css|csv|yml|yaml|rs|go|xml|svg|c|cpp|java)$/.test(ext)?'text':'other'
}
function parts(rel){
  if(typeof rel!=='string'||rel.split(/[\\/]/).some(s=>!s||excluded.test(s)||/[:\0]|[ .]$/.test(s)))throw Error('无效的文件路径')
  return rel.split(/[\\/]/)
}
function locate(folder,rel){
  let file=folder
  for(const part of parts(rel)){
    file=path.join(file,part)
    if(fs.lstatSync(file).isSymbolicLink())throw Error('不支持链接文件')
  }
  if(!fs.lstatSync(file).isFile())throw Error('文件不可用')
  return file
}
async function catalog(folder){
  const result=[],dirs=['']
  while(dirs.length){
    const dir=dirs.pop()
    const entries=await fs.promises.readdir(path.join(folder,dir),{withFileTypes:true})
    for(const e of entries){
      if(e.isSymbolicLink()||excluded.test(e.name))continue
      const rel=path.join(dir,e.name)
      if(e.isDirectory())dirs.push(rel)
      if(e.isFile())result.push({rel,type:type(rel)})
    }
  }
  return result.sort((a,b)=>a.rel.localeCompare(b.rel,'zh-CN',{numeric:true}))
}
function preview(folder,rel,res){
  const file=locate(folder,rel),kind=type(rel)
  const size=fs.statSync(file).size
  if(kind==='other')throw Error('此格式暂不支持预览，请打开文件夹查看')
  if(size>(kind.startsWith('video/')?128:kind.startsWith('image/')?16:2)*1024*1024)throw Error('文件超过预览上限，请打开文件夹查看')
  res.writeHead(200,{'Content-Type':kind.includes('/')?kind:'text/plain; charset=utf-8','Content-Length':size})
  fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res)
}
function copySelected(source,rels,make){
  if(!Array.isArray(rels)||!rels.length)throw Error('请选择要复用的文件')
  const files=[...new Set(rels)].map(rel=>({file:locate(source,rel),rel}))
  const folder=make()
  try{
    for(const {file,rel} of files){
      let dest=path.join(folder,...parts(rel))
      if(fs.existsSync(dest))dest=path.join(folder,'原项目资料',...parts(rel))
      fs.mkdirSync(path.dirname(dest),{recursive:true})
      fs.copyFileSync(file,dest,fs.constants.COPYFILE_EXCL)
    }
    return folder
  }catch(e){throw Error('复制未完成，请检查 '+folder+'。'+e.message)}
}
module.exports={catalog,preview,copySelected,locate,excluded}

