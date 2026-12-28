let starred=false,openedFiles=[],currentAsset=-1
const starButton=x=>B(x.favorite?'已收藏':'收藏','event.stopPropagation();favorite('+x.id+')',x.favorite?'current':'mut','star')
function assetActions(x){
  return '<div class="flex">'+B('浏览文件','browse('+x.id+')','outline','files')+starButton(x)+
    B(x.tags?.length?'编辑标签':'添加标签','editTags('+x.id+')','mut','tag')+'</div><div class="tagLine">'+tagBadges(x.tags)+'</div>'+
    (x.feature?'<div class="flex"><small class="title featuredFile" title="'+E(x.feature)+'">代表作 · '+E(labelPath(x.feature))+'</small>'+B('取消代表作','setFeature(tasks['+x.id+'],null)','mut','pin-off')+'</div>':'')+
    (x.sourceId!=null?'<p>来自 '+E(x.source)+'</p>':'')
}
async function favorite(id){
  const x=tasks[id],inDialog=dlg.open
  x.favorite=!x.favorite
  if(await save(x.favorite?'已收藏':'已取消收藏')&&inDialog)taskDetail(tasks[id])
}
function gallery(){
  return '<div class="bar">'+['全部',...cats].map((s,i)=>B(s,'go(2,'+(i-1)+')',filter===i-1?'current':'')).join('')+
    B('只看收藏','starred=!starred;render()',starred?'current':'outline','star')+
    '<input placeholder="搜索名称、标签、代表作…" value="'+E(q)+'" oninput="q=this.value;redrawGallery()"></div><div id="results">'+realCards(filtered())+'</div>'
}
function filtered(){return resultsList().filter(x=>(filter<0||filter===x.c)&&(!starred||x.favorite)&&match(x,q))}
function redrawGallery(){$('#results').innerHTML=realCards(filtered());lucide.createIcons()}
function realCards(list){
  if(!list.length)return empty
  return '<div class="cards">'+list.map(x=>'<article class="card"><button class="assetCover" data-cover="'+x.id+'" onclick="browse('+x.id+')">正在读取…</button><div class="info">'+
    '<div class="flex"><button class="title" onclick="detail('+x.id+')">'+E(x.name)+'</button>'+starButton(x)+'</div><div class="flex">'+tag(x)+'<small>'+(x.done!=null?fmt(x.done):x.paused?'已暂停':'进行中')+' · '+(elapsed(x)?duration(elapsed(x)):'未记录')+'</small>'+folderButton(x)+B('复用','create('+x.id+')','push','copy')+'</div>'+(x.feature?'<small class="featuredFile" title="'+E(x.feature)+'">代表作 · '+E(labelPath(x.feature))+'</small>':'')+'<div class="tagLine">'+tagBadges(x.tags,3)+'</div></div></article>').join('')+'</div>'
}
function best(x,files){
  if(x.feature){const chosen=files.find(f=>f.rel===x.feature);if(chosen)return chosen}
  function score(f){
    return (/^成果[\\/]/.test(f.rel)?100:0)+(f.type.startsWith('image/')?50:f.type.startsWith('video/')?40:f.type==='html'?30:f.type==='markdown'?20:f.type==='text'?10:0)
  }
  return files.reduce((a,b)=>!a||score(b)>score(a)?b:a,null)
}
function updateThumbnails(before,after){
  for(const el of document.querySelectorAll('[data-cover]')){
    const path=tasks[+el.dataset.cover]?.folder
    const a=before.items[path],b=after.items[path]
    if(a&&b&&(a.error!==b.error||a.history?.[0]?.seen!==b.history?.[0]?.seen)){
      el.token=null
      observer.observe(el)
    }
  }
}
const observer=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){
    const el=e.target
    observer.unobserve(el);el.dataset.loaded="1"
    const x=tasks[+el.dataset.cover]
    api('catalog',{folder:x.folder}).then(files=>{
      if(!el.isConnected)return
      if(x.feature&&!files.some(f=>f.rel===x.feature)){el.textContent='代表作已移除或不可用 · 点击重新选择';return}
      const item=best(x,files)
      if(item)return showAsset(el,x,item,true)
      el.textContent='暂无可展示文件'
    }).catch(()=>el.textContent='目录不可用 · 点击检查')
  }
})
function observeCards(){document.querySelectorAll('[data-cover]:not([data-loaded])').forEach(el=>observer.observe(el))}
new MutationObserver(records=>{
  for(const r of records)for(const node of r.removedNodes)node.querySelectorAll?.("[data-cover]").forEach(el=>observer.unobserve(el))
  if(records.some(r=>[...r.addedNodes].some(n=>n.querySelector?.('[data-cover]'))))observeCards()
}).observe($('main'),{childList:true,subtree:true})
function showText(el,text,md){
  const block=document.createElement('div')
  block.className='documentPreview'
  if(md){
    for(const line of text.slice(0,120000).split(/\r?\n/).slice(0,2000)){
      const tag=document.createElement(/^#{1,3} /.test(line)?'h3':'div')
      tag.textContent=line.replace(/^#{1,3} /,'').replace(/^[-*] /,'• ')||' '
      block.append(tag)
    }
  }else block.textContent=text
  el.replaceChildren(block)
}
async function showAsset(el,x,item,thumb=false){
  const token=Symbol()
  el.token=token
  el.textContent='读取中…'
  const busy=setTimeout(()=>{if(el.token===token)el.setAttribute('aria-busy','true')},300)
  try{
    const {rel,type}=item
    if(type==='other'){el.textContent=rel+' · 请在文件夹中查看';return}
    const res=await fetch('/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({folder:x.folder,rel})})
    if(!res.ok)throw Error((await res.json()).error)
    const data=type.includes('/')?await res.blob():await res.text()
    if(el.token!==token||!el.isConnected)return
    if(type.includes('/')){
      const video=type.startsWith('video/'),media=document.createElement(video?'video':'img')
      const url=URL.createObjectURL(data)
      const cleanup=new MutationObserver(()=>{
        if(!media.isConnected){URL.revokeObjectURL(url);cleanup.disconnect()}
      })
      cleanup.observe(document.body,{subtree:true,childList:true})
      if(video){media.controls=!thumb;media.muted=thumb;media.preload='metadata';media.playsInline=true}
      media.onerror=()=>{if(media.isConnected)el.textContent='浏览器无法解码此文件'}
      media.src=url+(video&&thumb?'#t=0.1':'')
      el.replaceChildren(media)
    }else if(type==='html'){
      const frame=document.createElement('iframe')
      frame.setAttribute('sandbox','')
      frame.title=rel;frame.tabIndex=thumb?-1:0
      // Only render inert markup. Strip navigation elements before attaching the document.
      const doc=document.implementation.createHTMLDocument('')
      doc.documentElement.innerHTML=data
      doc.querySelectorAll('script,meta,link,base,iframe,object,embed,form,template,svg,math').forEach(n=>n.remove())
      doc.querySelectorAll('*').forEach(n=>{
        for(const a of [...n.attributes])if(!['class','style','id','alt'].includes(a.name))n.removeAttribute(a.name)
      })
      frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \u0027none\u0027; style-src \u0027unsafe-inline\u0027">'+doc.documentElement.innerHTML
      el.replaceChildren(frame)
    }else showText(el,thumb?data.slice(0,400):data,type==='markdown')
    if(thumb){
      const title=document.createElement('span')
      title.textContent=labelPath(rel);el.setAttribute('aria-label','预览 '+labelPath(rel));el.title=rel
      if(!el.querySelector('.documentPreview'))el.append(title)
    }
  }catch(e){if(el.token===token)el.textContent=e.message}finally{clearTimeout(busy);if(el.token===token){el.removeAttribute('aria-busy');LoopFX.play(el,'preview')}}
}
function tree(files,choose=false){
  const top={dirs:new Map(),items:[]}
  files.forEach(({rel},i)=>{
    const segments=rel.split(/[\\/]/),name=segments.pop()
    let node=top
    for(const dir of segments){
      if(!node.dirs.has(dir))node.dirs.set(dir,{dirs:new Map(),items:[]})
      node=node.dirs.get(dir)
    }
    node.items.push(choose?'<label><input type="checkbox" value="'+E(rel)+'" onchange="countFiles()"> '+E(name)+'</label>':B(E(name),'selectAsset('+i+')','leaf','file'))
  })
  const renderNode=n=>[...n.dirs].map(([dir,sub])=>'<details open><summary>'+E(dir)+'</summary>'+renderNode(sub)+'</details>').join('')+n.items.join('')
  return renderNode(top)||empty
}
function browse(id,rel=null){run(async()=>{
  const x=tasks[id]
  modal(E(x.name),'<div id="browser">正在读取…</div>'+bottom(folderButton(x,true)+B('任务详情','detail('+id+')','outline')+B('复用','reusePreview('+id+')','outline')))
  dlg.classList.add('wide');LoopFX.shared(dlg)
  const view=$('#browser'),files=await api('catalog',{folder:x.folder})
  if(!view.isConnected)return
  currentAsset=id;openedFiles=files
  view.innerHTML='<div class="fileTree">'+tree(files)+'</div><section><div class="flex" id="assetName"></div><div id="assetView"></div></section>'
  const index=rel===null?files.indexOf(best(x,files)):files.findIndex(f=>f.rel===rel)
  if(index>=0)selectAsset(index)
  else if(rel!==null)$('#assetView').textContent='文件已移除或暂不可用，请选择其他文件。'
  lucide.createIcons()
})}
function reusePreview(id){
  const rel=$('#assetName')?.dataset.file
  create(id)
  if(rel)$('#reuseList').dataset.pick=rel
}
function selectAsset(i){
  const x=tasks[currentAsset],file=openedFiles[i]
  $('#assetName').dataset.file=file.rel
  $('#assetName').innerHTML='<span class="title" title="'+E(file.rel)+'">'+E(file.rel)+'</span>'+B(x.feature===file.rel?'已设代表作':'设为代表作','feature('+i+')',x.feature===file.rel?'current':'outline','pin')
  document.querySelectorAll('.leaf').forEach(b=>b.classList.toggle('current',b.getAttribute('onclick')==='selectAsset('+i+')'))
  showAsset($('#assetView'),x,file);lucide.createIcons()
}
async function feature(i){
  const x=tasks[currentAsset]
  return setFeature(x,x.feature===openedFiles[i].rel?null:openedFiles[i].rel)
}
async function setFeature(x,rel){
  x.feature=rel
  x.featureAt=rel?Date.now():null
  await save(rel?'已加入成果库 · '+cats[x.c]:x.done!=null?'已恢复自动选取':'已取消代表作，任务状态未变')
}
function reuseOptions(x){
  $('#dir').insertAdjacentHTML('afterend','<label id="fileCount">勾选复用文件 · 默认仅建目录</label><div id="reuseList" class="fileTree">正在读取…</div><small>保留相对路径，同名模板文件移入新目录的「原项目资料」。</small>')
  const el=$('#reuseList')
  api('catalog',{folder:x.folder}).then(files=>{
    el.innerHTML=tree(files,true)
    if(el.dataset.pick){
      const input=[...el.querySelectorAll('input')].find(b=>b.value===el.dataset.pick)
      if(input){input.checked=true;countFiles()}
      else if(el.isConnected)toast('所选文件已不可用，请重新选择')
    }
  }).catch(e=>el.textContent=e.message)
}
function countFiles(){$('#fileCount').textContent='已选 '+document.querySelectorAll('#reuseList input:checked').length+' 个文件'}
function selectedFiles(id){
  return {source:tasks[id]?.folder,files:[...document.querySelectorAll('#reuseList input:checked')].map(el=>el.value)}
}
