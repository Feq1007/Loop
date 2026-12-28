const $=s=>document.querySelector(s),dlg=$('dialog'),E=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),I=n=>'<i data-lucide="'+n+'"></i>',B=(s,a,c='',i='')=>'<button class="'+c+'" onclick="'+a+'">'+(i?I(i):'')+s+'</button>', colors=['#377665','#596ab3','#b26828','#93599a'],cats=['开发','设计','内容','调研'],tools=window.localLoop?['']:['agy','Codex','VS Code'],names=['今天','排期','成果库','统计','灵感箱'],icons=['sun','calendar-days','layers','chart-no-axes-column','inbox'],week='一二三四五六日',key='loop-proto-v2',now=new Date(),date=d=>new Date(now.getFullYear(),now.getMonth(),now.getDate()+d),fmt=d=>(date(d).getMonth()+1)+' 月 '+date(d).getDate()+' 日',start=-((now.getDay()+6)%7),clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'),dur=m=>m<60?m+'m':m%60?Math.floor(m/60)+'h '+m%60+'m':m/60+'h',arr=n=>Array.from({length:n},(_,i)=>i)
let page=0,day=0,filter=-1,q='',offset=0,timer
let tasks=window.localLoop?.sqlite?[]:JSON.parse(localStorage.getItem(key)||'null')||(window.localLoop?[]:sample())
function sample(){return [
['Loop 快捷启动器开发',0,540,90],['整理独立开发者访谈',3,660,60],['山野徒步 App 首页设计',1,840,90],['录制 AI 工作流教程',2,900,90],['优化个人博客加载速度',0,null,60],['播客选题整理',2,600,60,1],['调研游戏物理引擎',3,780,120,2],
['山脊 · 户外探索网站',1,480,60,0,60],['Orbit 物理弹球游戏',0,600,150,-1,165],['黑胶唱片视觉特辑',2,540,120,-2,90],['个人知识库工具',0,720,180,-3,210],['城市漫游指南',1,540,90,-4,75],['播客封面生成器',0,540,60,-5,90],['做一个桌面白噪音小组件',0,null,60,0,null,true]
].map(([name,c,t,len,d=0,actual=null,idea=false],id)=>({id,name,c,t,len,d,actual,idea,tool:tools[id%3],art:id-7,done:actual!=null?d:null}))
}
const active=()=>tasks.filter(x=>!x.deleted&&!x.paused&&!x.idea&&x.done==null),done=()=>tasks.filter(x=>!x.deleted&&!x.paused&&x.done!=null).reverse().sort((a,b)=>b.done-a.done||a.id-b.id),ideas=()=>tasks.filter(x=>!x.deleted&&!x.paused&&x.idea),at=d=>active().filter(x=>x.d===d&&x.t!=null).sort((a,b)=>a.t-b.t),conf=(x,t=x.t,d=x.d,len=x.len)=>t==null?[]:at(d).filter(y=>y.id!==x.id&&y.t<t+len&&t<y.t+y.len),tag=x=>'<span class="tag" style="--c:'+colors[x.c]+'">'+cats[x.c]+'</span>',options=(a,v)=>a.map((s,i)=>'<option value="'+i+'" '+(v===i?'selected':'')+'>'+s+'</option>').join(''),empty='<div class="empty">这里暂时没有记录</div>'
const epoch=Math.floor(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000)
let shift=epoch-Number(localStorage.getItem(key+'-day')||epoch)
for(let x of tasks){x.d-=shift;if(x.done!=null)x.done-=shift}
function toast(s){$('#toast').textContent=s;$('#toast').className='show';clearTimeout(timer);timer=setTimeout(()=>$('#toast').className='',3000)}
async function save(msg){if(window.localLoop?.sqlite)return persist(msg);try{localStorage.setItem(key,JSON.stringify(tasks));localStorage.setItem(key+'-day',epoch)}catch{toast('浏览器存储失败，请勿刷新');return}dlg.close();render();toast(msg);return true}
function go(i,f=-1){page=i;filter=f;q='';offset=0;day=0;dlg.close();render();scrollTo(0,0)}
function landscape(id){
let seed=82,r=()=>((seed=seed*16807%2147483647)/2147483647)
let ridges=['#f3b382','#e98959','#c76240','#88483b','#374438'].map((c,i)=>{let y=120;return '<path fill="'+c+'" d="M0 210 '+arr(251).map(j=>{let x=j*4;y=118+i*21-x*.066+Math.sin(x*.016+i*1.5)*19+Math.cos(x*.037+i)*6+r()*4;return 'L'+x+' '+y+(i>2&&r()>.4?'l2 -'+(r()*13+2)+' 1 '+(r()*8+6):'')}).join(' ')+' V215H0Z"/>'}).join('')
return '<svg viewBox="0 0 1000 200" preserveAspectRatio="none"><defs><linearGradient id="fade'+id+'"><stop offset=".31" stop-color="#faf1e2"/><stop offset=".73" stop-color="#faf1e2" stop-opacity="0"/></linearGradient><filter id="grain'+id+'"><feTurbulence baseFrequency=".53" numOctaves="3" stitchTiles="stitch"/></filter></defs><rect width="1000" height="200" fill="#ffe6c8"/><circle cx="802" cy="79" r="54" fill="#ef6b38"/>'+ridges+'<path d="M656 43q5 -2 9 3q4 -7 10 -7M689 30q4 0 6 3q2 -5 7 -5M699 52q4 -1 7 3q3 -6 8 -6" stroke="#5c4537" fill="none" stroke-width="1.8"/><rect width="1000" height="200" filter="url(#grain'+id+')" opacity=".19"/><rect width="1000" height="200" fill="url(#fade'+id+')"/></svg>'}
function cover(x){let n=(x.art>=0?x.art:x.c)%6
return '<div class="cover"><svg viewBox="0 0 360 145" preserveAspectRatio="xMidYMid slice">'+[
'<rect width="360" height="145" fill="#dbe4cd"/><circle cx="275" cy="48" r="32" fill="#fbf5d7"/>'+['#9cae85','#627e69','#2c5748','#183c34'].map((c,i)=>'<path fill="'+c+'" d="M0 '+(45+i*24)+' Q65 '+(i*23)+' 126 '+(60+i*22)+'T240 '+(60+i*13)+'T360 '+(33+i*24)+' V150H0Z"/>').join('')+'<text x="23" y="69" font-size="43" font-family="Georgia" font-style="italic" fill="white">Ridgeline</text>',
'<rect width="360" height="145" fill="#22253d"/>'+arr(11).map(i=>'<ellipse cx="235" cy="76" rx="132" ry="'+(17+4*i)+'" transform="rotate('+(-32+i*3)+' 235 76)" stroke="#9992fb" stroke-width=".7" fill="none"/>').join('')+'<circle cx="240" cy="83" r="29" fill="#c2bbff"/><circle cx="306" cy="32" r="12" fill="#ff8854"/><text x="22" y="83" fill="white" font-size="39" font-weight="800" font-family="Arial">Orbit.</text>',
'<rect width="360" height="145" fill="#f3a56e"/><circle cx="269" cy="76" r="107" fill="#232323"/>'+arr(22).map(i=>'<circle cx="269" cy="76" r="'+(40+i*3)+'" fill="none" stroke="#454441"/>').join('')+'<circle cx="269" cy="76" r="33" fill="#f45a2a"/><circle cx="269" cy="76" r="5"/><text x="20" y="65" font-family="Georgia" font-size="39">Vinyl</text><text x="20" y="101" font-family="Georgia" font-size="39">Radio</text>',
...['#34576d','#946c59','#4c6252'].map((c,i)=>'<rect width="360" height="145" fill="'+c+'"/>'+arr(18).map(j=>'<rect x="'+(180-j*3)+'" y="'+(15-j)+'" width="140" height="140" transform="rotate('+(j*5)+' 250 90)" fill="none" stroke="#ffffff66"/>').join('')+'<text x="22" y="85" font-size="36" fill="white">'+['Notes','City','Studio'][i]+'</text>')][n]+'</svg></div>'}
function cards(list){if(window.localLoop?.assets)return realCards(list);return '<div class="cards">'+list.map(x=>B(cover(x)+'<div class="info"><div class="flex"><b class="title">'+E(x.name)+'</b>'+I('arrow-up-right')+'</div><div class="flex" style="margin-top:10px">'+tag(x)+'<small>'+fmt(x.done)+' · '+dur(x.actual)+'</small>'+folderButton(x)+B('复用','event.stopPropagation();create('+x.id+')','push','copy')+'</div></div>','detail('+x.id+')','card').replace(/^<button/,'<article tabindex="0" style="cursor:pointer" onkeydown="if(event.key===\'Enter\'&&event.target===this)this.click()"').replace(/<\/button>$/,'</article>')).join('')+'</div>'+(list.length?'':empty)}
function rows(list){return list.map(x=>'<div class="row" onclick="detail('+x.id+')">'+(x.idea?I('lightbulb'):x.done!=null?I('circle-check'):B('','event.stopPropagation();finish('+x.id+')','check').replace('<button','<button title="完成并归档"'))+'<span class="title">'+E(x.name)+'</span>'+tag(x)+(window.localLoop?.timer&&!x.idea&&x.done==null&&!x.paused?timeButton(x):'')+folderButton(x)+(x.idea?B('建目录','event.stopPropagation();create('+x.id+')','outline'):x.done!=null?dur(x.actual):B(x.t==null?'待排期':(x.d?fmt(x.d)+' ':'')+clock(x.t),'event.stopPropagation();plan('+x.id+')',conf(x).length?'warn':'time',conf(x).length?'triangle-alert':'clock-3'))+'</div>').join('')||empty}
function today(){let list=active().filter(x=>x.d<=0||x.t==null),ev=at(day),bad=ev.filter(x=>conf(x).length)
return '<div class="hero">'+landscape('top')+'<div class="label flex">'+I('sparkles')+' 快速创建</div><input id="idea" placeholder="有什么新灵感？记下来，或直接开工…" maxlength="90" onkeydown="if(event.key===\'Enter\'&&!event.isComposing)capture(event.ctrlKey)"><div class="flex"><select aria-label="模板" id="cat">'+options(cats.map(c=>c+'模板'),0)+'</select><select '+(window.localLoop?'hidden':'')+' id="tool" aria-label="工具">'+options(tools,0)+'</select>'+B('记灵感','capture(false)','outline','inbox')+B(window.localLoop?'新建目录':'预览建目录','capture(true)','primary','folder-plus')+'</div></div><div class="grid"><section class="panel"><h2>今日任务 <small>'+list.length+'</small>'+B('新增任务','create()','push','plus')+'</h2>'+rows(list)+'</section><section class="panel"><h2>日程概览'+B('查看排期 '+I('arrow-up-right'),'go(1)','push')+'</h2><div class="week">'+arr(7).map(i=>B('<small>'+week[i]+'</small>'+date(start+i).getDate(),'day='+(start+i)+';render()',day===start+i?'sel':'')).join('')+'</div>'+(bad.length?B('日程有冲突，点击调整 '+I('chevron-right'),'plan('+bad[0].id+')','warn','triangle-alert'):'')+ev.map(x=>B('<span class="time">'+clock(x.t)+'</span><span class="title" style="--c:'+colors[x.c]+'">'+E(x.name)+'</span><small>'+dur(x.len)+'</small>','plan('+x.id+')','event')).join('')+(ev.length?'':empty)+'</section></div><h2>最近成果'+B('全部成果 '+I('arrow-up-right'),'go(2)','push')+'</h2>'+cards(done().slice(0,3))}
function render(){
let draft=$('#idea')?.value,c=$('#cat')?.value,t=$('#tool')?.value
$('aside').innerHTML='<div class="brand"><svg viewBox="0 0 36 36"><path d="M18 18C6 -4 -4 27 10 26C18 26 20 9 27 10C40 11 31 40 18 18Z" stroke="#df582c" stroke-width="5" fill="none" transform="rotate(-24 18 18)"/></svg>Loop</div>'+names.map((n,i)=>B(n+(i===4?'<b>'+ideas().length+'</b>':''),'go('+i+')',page===i?'current':'',icons[i])).join('')+'<hr><small>成果分类</small>'+cats.map((s,i)=>B('<span class="dot" style="--c:'+colors[i]+'"></span>'+s+'<b>'+done().filter(x=>x.c===i).length+'</b>','go(2,'+i+')',page===2&&filter===i?'current':'')).join('')+'<div style="flex:1"></div>'+B(window.localLoop?'设置与备份':'原型说明','about()','','circle-help')+'<div class="profile"><span class="avatar">F</span><div>Feq<br><small>' + (window.localLoop?'本地工作台':'本地体验版')+'</small></div></div>'
$('main').innerHTML='<header><h1>'+names[page]+'</h1><span class="mut">'+(page===0?fmt(0)+' · 星期'+week[-start]:['','周视图','已归档 '+done().length+' 份成果',window.localLoop?.timer?'工时与复盘':'近 7 天','随手记录，随时开工'][page])+'</span>'+B('搜索 <kbd>Ctrl K</kbd>','search()','push mut','search')+(page!==0?B('新建任务','create()','primary','plus'):'')+'</header>'+[today,calendar,library,stats,()=>'<section class="panel">'+rows(ideas())+'</section>'][page]()
if(draft!=null&&$('#idea')){$('#idea').value=draft;$('#cat').value=c;$('#tool').value=t}
if(window.localLoop?.sqlite)workspaceNav();lucide.createIcons()}

function library(){if(window.localLoop?.assets)return gallery();return '<div class="bar">'+['全部',...cats].map((s,i)=>B(s,'go(2,'+(i-1)+')',filter===i-1?'current':'')).join('')+'<input placeholder="搜索成果名称、工具…" oninput="q=this.value;refreshCards()"></div><div id="results">'+cards(done().filter(x=>filter<0||x.c===filter))+'</div>'}
function refreshCards(){if(window.localLoop?.assets)return redrawGallery();$('#results').innerHTML=cards(done().filter(x=>(filter<0||x.c===filter)&&match(x,q)));lucide.createIcons()}
function stats(){if(window.localLoop?.timer)return timeReport();let list=done().filter(x=>x.done>=-6),sum=(a,k)=>a.reduce((s,x)=>s+x[k],0),total=sum(list,'actual')
return '<div class="metrics">'+['已完成','实记工时','预计工时','当前待排期'].map((s,i)=>'<div class="panel"><small>'+s+'</small><strong>'+[list.length,dur(total),dur(sum(list,'len')),active().filter(x=>x.t==null).length][i]+'</strong></div>').join('')+'</div><div class="grid"><section class="panel"><h2>分类工时</h2>'+cats.map((s,i)=>{let m=sum(list.filter(x=>x.c===i),'actual');return '<div class="flex">'+s+'<small class="push">'+dur(m)+'</small></div><div class="track"><div style="--c:'+colors[i]+';width:'+100*m/(total||1)+'%"></div></div>'}).join('')+'</section><section class="panel"><h2>完成趋势</h2>'+arr(7).map(i=>{let n=list.filter(x=>x.done===i-6).length;return '<div class="flex" style="height:32px"><small>'+fmt(i-6)+'</small><span style="background:#db7045;height:10px;border-radius:3px;width:'+n/(list.length||1)*65+'%"></span>'+n+'</div>'}).join('')+'</section></div><section class="panel"><h2>已完成任务</h2>'+rows(list)+'</section>'}
function calendar(){let a=start+offset
return '<div class="bar">'+B('','offset-=7;render()','outline','chevron-left')+'<b>'+fmt(a)+' — '+fmt(a+6)+'</b>'+B('','offset+=7;render()','outline','chevron-right')+B('本周','offset=0;render()','outline')+'<small>点击任务调整时间 · 拖动任务改期</small></div><div class="bar">待排期 '+(active().filter(x=>x.t==null).map(x=>B(E(x.name),'plan('+x.id+')','outline','grip-vertical').replace('<button','<button draggable="true" ondragstart="drag='+x.id+'"')).join('')||'暂无')+'</div><div class="panel calendar"><div></div>'+arr(7).map(i=>B(week[i]+' '+date(a+i).getDate(),'create(null,'+(a+i)+')',a+i===0?'current':'')).join('')+'<div>'+arr(14).map(i=>'<div class="time" style="height:60px">'+clock(480+i*60)+'</div>').join('')+'</div>'+arr(7).map(i=>'<div class="day" ondragover="event.preventDefault()" ondrop="event.preventDefault();plan(drag,'+(a+i)+',480+Math.floor((event.clientY-this.getBoundingClientRect().top)/15)*15)">'+at(a+i).map((x,j)=>{let overlaps=conf(x).length;return '<button draggable="true" ondragstart="drag='+x.id+'" class="slot" style="top:'+(x.t-480)+'px;height:'+x.len+'px;--c:'+(overlaps?'#c64221':colors[x.c])+';'+(overlaps?'width:49%;left:'+(j%2*50)+'%':'')+'" onclick="plan('+x.id+')">'+clock(x.t)+(overlaps?' 冲突':'')+'<br>'+E(x.name)+'</button>'}).join('')+'</div>').join('')+'</div>'}
let drag
function modal(title,html){dlg.classList.remove("wide");dlg.innerHTML='<h2>'+title+B('','dlg.close()','push','x')+'</h2>'+html;if(!dlg.open)dlg.showModal();lucide.createIcons()}
const bottom=h=>'<div class="actions">'+h+'</div>', input=(id,v)=>'<input id="'+id+'" maxlength="100" value="'+E(v)+'">', match=(x,v)=>(x.name+cats[x.c]+x.tool+(x.description||'')+(x.folder||'')+(x.tags||[]).join(' ')+(x.feature||'')).toLowerCase().includes(v.trim().toLowerCase())
function search(){modal('全局搜索','<input id="query" placeholder="搜索灵感、任务、成果" oninput="findAll()"><div id="found"></div>');findAll();$('#query').focus()}
function findAll(){$('#found').innerHTML=rows(tasks.filter(x=>!x.deleted&&match(x,$('#query').value)));lucide.createIcons()}
function capture(open){let n=$('#idea').value.trim();if(open)return create(null,null,n);if(!n){toast('先在上方写下一句话，再保存灵感');return $('#idea').focus()}add(n,+$('#cat').value,+$('#tool').value,true)}
async function add(name,c,t,idea=false,source=null,d=null,folder=null){if(!name.trim())return toast('请输入任务名称');let old=tasks[source],id=tasks.length,x={id,folder,name:name.trim(),c,tool:tools[t],idea,t:null,d:d??0,len:old?.len||60,estimate:old?.estimate??old?.len??60,source:old?.name,sourceId:old?.folder?old.id:null,art:old?.art??-1,done:null};if(old?.idea){x.id=source;tasks[source]=x}else tasks.push(x);if(!await save(idea?'已存入灵感箱':folder?'目录已创建':'已保存原型任务'))return;if($('#idea'))$('#idea').value='';if(!idea){if(d!=null)plan(x.id,d,arr(52).map(i=>540+i*15).find(t=>t+x.len<=1320&&!conf(x,t,d).length)??540);else if(folder)localDetail(x,'目录已创建');else detail(x.id,true)}}
const files=['src /　assets /','设计稿 /　导出 /','脚本 /　素材 /','资料 /　报告 /']
function create(id=null,d=null,n=''){let x=tasks[id];modal(x&&!x.idea?'基于成果新建':'新建任务','<label>任务目标</label>'+input('name',x?x.name+(x.idea?'':' · 副本'):n)+'<label>' + (window.localLoop?'文件夹模板':'文件夹模板与打开工具')+'</label><div class="flex"><select id="cc" onchange="preview()">'+options(cats,x?.c??+($('#cat')?.value||0))+'</select><select '+(window.localLoop?'hidden':'')+' id="tt">'+options(tools,x?tools.indexOf(x.tool):+($('#tool')?.value||0))+'</select></div><pre id="dir"></pre><small>' + (window.localLoop?'同名自动编号，创建时写入本机。':'原型仅模拟建目录与打开工具，不写入磁盘。')+''+(x&&!x.idea?' 继承分类、预估和目录结构，保留来源。':'')+'</small>'+bottom(B('创建并排期','submitTask(' +id+','+(d??0)+')','outline','calendar')+B(window.localLoop?'创建目录':'模拟创建并打开','submitTask('+id+',null)','primary','folder-open')));$('#name').oninput=()=>{$('#name').setCustomValidity('');preview()};preview();$('#name').focus();if(window.localLoop?.assets&&x?.folder)reuseOptions(x)}
function preview(){if(window.localLoop){const t=localLoop.templates[$("#cc").value];$("#dir").textContent=[localLoop.root+"/"+slug($("#name").value),...t.dirs.map(d=>"  📁 "+d),"  目标.md","  "+t.doc].join("\n");return}$('#dir').textContent=['D:/Loop/'+($('#name').value||'新任务')+'/','  ├─ 目标.md','  ├─ '+files[$('#cc').value],'  └─ 成果 /'].join('\n')}
async function submitTask(id,d){const field=$('#name'),n=field.value.trim();if(!n){field.setCustomValidity('请填写任务目标');field.reportValidity();return}if(window.localLoop){const c=+$('#cc').value;lock(true);notice('正在创建目录…');try{let r=await api("create",{name:n,c,revision:localLoop.revision,...(window.localLoop.assets?selectedFiles(id):{})});await add(n,c,0,false,id,d,r.folder)}catch(e){lock(false);notice(e.message)}return}add($('#name').value,+$('#cc').value,+$('#tt').value,false,id,d)}
function detail(id,open=false){let x=tasks[id];if(window.localLoop?.sqlite)return taskDetail(x);if(x.idea)return create(id);if(x.folder)return localDetail(x);modal(open?'模拟打开 · '+x.tool:E(x.name),(x.done!=null?cover(x):'')+'<p class="flex">'+tag(x)+E(x.tool)+' · '+(x.done!=null?'已归档 · '+dur(x.actual):x.t==null?'待排期':fmt(x.d)+' '+clock(x.t)+' — '+clock(x.t+x.len))+'</p><pre>D:/Loop/'+E(x.name)+'/\n  ├─ 目标.md\n  ├─ '+files[x.c]+'\n  └─ 成果 /</pre>'+(x.source?'<p>来源 · '+E(x.source)+'</p>':'')+'<small>目录与工具为模拟预览，未启动本机程序。</small>'+bottom(B('模拟打开','detail('+id+',true)','outline','folder-open')+(x.done!=null?B('基于它新建','create('+id+')','primary','copy'):B('排期','plan('+id+')','outline','calendar')+B('完成并归档','finish('+id+')','primary','check'))))}
function finish(id){if(window.localLoop?.timer)return completeDialog(id);let x=tasks[id];modal('完成并归档','<p>'+E(x.name)+'</p><label>实记工时（分钟，可修改预估值）</label><input type="number" min="0" id="minutes" required value="'+x.len+'">'+bottom(B('归档到成果库','archive('+id+')','primary','archive')))}
function archive(id){let m=$('#minutes');if(!m.value||!m.checkValidity())return m.reportValidity();Object.assign(tasks[id],{actual:+m.value,done:0});save('已归档 · 可在成果库中复用')}
function plan(id,d,t){let x=tasks[id];d=d??x.d;t=t??x.t??540;modal('安排时间','<p>'+E(x.name)+'</p><label>日期</label><select id="dd" onchange="check('+id+')">'+arr(57).map(i=>{let v=d+i-28;return '<option value="'+v+'" '+(v===d?'selected':'')+'>'+fmt(v)+' 星期'+week[(v-start+7000)%7]+'</option>'}).join('')+'</select><label>开始时间 · 时长</label><div class="flex"><select id="tm" onchange="check('+id+')">'+arr(56).map(i=>'<option value="'+(480+i*15)+'" '+(480+i*15===t?'selected':'')+'>'+clock(480+i*15)+'</option>').join('')+'</select><select id="ln" onchange="check('+id+')">'+arr(16).map(i=>'<option value="'+(i+1)*15+'" '+((i+1)*15===x.len?'selected':'')+'>'+dur((i+1)*15)+'</option>').join('')+'</select></div><div id="notice"></div><div class="actions" id="ok"></div>');check(id)}
function check(id){let d=+$('#dd').value,t=+$('#tm').value,l=+$('#ln').value,x=tasks[id],bad=conf(x,t,d,l),valid=t+l<=1320,next=arr(56).map(i=>480+i*15).filter(v=>v+l<=1320&&!conf(x,v,d,l).length).sort((a,b)=>Math.abs(a-t)-Math.abs(b-t))[0]
$('#notice').innerHTML='<p>'+clock(t)+' – '+clock(t+l)+'</p>'+(!valid?'<p>请在 08:00 至 22:00 内排期</p>':bad.length?bad.map(y=>'<p class="warn">与「'+E(y.name)+'」重叠 '+(Math.min(y.t+y.len,t+l)-Math.max(t,y.t))+' 分钟</p>').join(''):'<small>与 Loop 中的其他任务无冲突</small>')+((bad.length||!valid)&&next!=null?B('改到 '+clock(next)+' – '+clock(next+l),'suggest('+id+','+next+')','outline'):'')
$('#ok').innerHTML=B('移回待排','schedule('+[id,d,'null',l]+')','outline')+(valid?B(bad.length?'保留冲突并保存':'保存排期','schedule('+[id,d,t,l]+')','primary'):'')}
function suggest(id,t){$('#tm').value=t;check(id)}
function schedule(id,d,t,len){if(window.localLoop?.timer)tasks[id].estimate??=tasks[id].len;Object.assign(tasks[id],{d,t,len});save('排期已更新')}
function about(){if(window.localLoop?.sqlite)return settings();if(window.localLoop)return modal("Loop 本地版","任务目录："+E(localLoop.root)+"<p>任务索引存在当前浏览器。复用只继承模板，不复制文件。</p>");modal('Loop · 交互原型','<p>示例数据与新增记录保存在当前浏览器中。示例封面按分类生成。</p><p>目录创建、文件复用和外部工具启动仅作演示。周排期检查 08:00 至 22:00 内的 Loop 任务。</p><p>Ctrl + K 搜索，Enter 记灵感，Ctrl + Enter 进入创建预览。</p>')}
document.onkeydown=e=>{if(e.ctrlKey&&e.key==='k'){e.preventDefault();search()}}
if(!window.localLoop?.sqlite)render()


async function api(action,data){
  let res;try{res=await fetch('/'+action,{signal:AbortSignal.timeout(16000),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})}catch{throw Error('未收到本地服务响应。请检查 Start-Loop.cmd 是否运行，核对目录后再重试。')}
  const result=await res.json()
  if(!res.ok)throw Error(result.error)
  return result
}
function lock(on){dlg.querySelectorAll('button,input,select').forEach(el=>el.disabled=on)}
function notice(msg){if($('#dir'))$('#dir').textContent=msg;else toast(msg)}
function localDetail(x,status=''){
  if(window.localLoop?.sqlite)return taskDetail(x,status)
  modal(E(x.name),'<pre id="dir">'+E(x.folder)+'</pre><p id="launchStatus">'+E(status)+'</p>'+bottom(
    folderButton(x,true)+B('启动 agy','openFolder('+x.id+')','outline','terminal')+
    (x.done!=null?B('基于它新建','create('+x.id+')','outline'):B('排期','plan('+x.id+')','outline')+B('完成并归档','finish('+x.id+')','outline'))))
}
async function openFolder(id){
  const x=tasks[id]
  localDetail(x,'正在启动 agy…')
  lock(true)
  const status=$('#launchStatus')
  try{await api('open',{folder:x.folder});status.textContent='已启动 agy，请查看终端窗口。'}
  catch(e){status.textContent=e.message}
  finally{if(status.isConnected)lock(false)}
}

function folderButton(x,full=false){
  if(!x.folder)return ''
  return B(full?'打开文件夹':'','event.stopPropagation();showDirectory('+x.id+',this)',full?'primary':'mut','folder-open')
    .replace('<button','<button title="在文件资源管理器中打开" aria-label="打开文件夹"')
}
async function showDirectory(id,button){
  const status=button.closest('dialog')?.querySelector('#launchStatus')
  button.disabled=true
  let msg='已请求打开文件夹'
  try{
    if(!window.localLoop?.explorer)throw Error('请重启 Start-Loop.cmd 并刷新页面')
    await api('explore',{folder:tasks[id].folder})
  }catch(err){msg=err.message}
  finally{button.disabled=false}
  if(status)status.textContent=msg
  else if(dlg.open)button.after(document.createTextNode(msg))
  else toast(msg)
}
