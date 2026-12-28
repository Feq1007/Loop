// Loop Motion Lab. The registry owns effect names, compatible alternatives and triggers.
// Durations and curves come from the original css/tokens.css.
const LoopFX=(()=>{
  const html=document.documentElement,reduce=matchMedia('(prefers-reduced-motion: reduce)')
  const settingsKey='loop-motion-v2'
  let prefs={},lastHit=null,previewKey='primary',tipTimer,previousTip=0
  try{prefs=JSON.parse(localStorage.getItem(settingsKey))||{}}catch{}
  const groups={
    primary:['主操作按钮','button.primary','ripple','magnetic','press'],
    control:['通用按钮','button','press','ripple','lift'],
    nav:['侧栏与底部导航','aside button','slide','fade','lift'],
    tabs:['分段与日期选择','.bar button,.week button,.dayHead button','slide','bounce','fade'],
    field:['输入框与文本域','input:not([type=checkbox]),textarea','focus','lift','fade'],
    select:['下拉与日期控件','select,input[type=date],input[type=datetime-local]','expand','focus','bounce'],
    check:['勾选与开关','input[type=checkbox],.check','bounce','pulse','press'],
    icons:['操作图标','button svg.lucide','turn','bounce','fade'],
    card:['成果卡片','.card','tilt','lift','glow'],
    panel:['面板与快速创建','.panel,.hero,.reviewNote','rise','fade','glow'],
    list:['任务列表与工具行','.row,.toolRow,.event,.timeRow','flip','rise','fade'],
    tag:['标签与状态','.tag,.dot,#badge,#bell,.tagPill','bounce','fade','expand'],
    tree:['目录展开','details,summary','fold','fade','rise'],
    preview:['文件与媒体预览','#assetView,.assetCover,.documentPreview','fade','expand','rise'],
    shared:['成果详情','#browser','shared','expand','fade'],
    calendar:['排期块与月格','.slot,.monthCell','settle','rise','fade'],
    chart:['时长条与日趋势','.daily i,.track>div','grow','fade','expand'],
    number:['统计数字','.metrics strong','roll','rise','fade'],
    clock:['计时器与时间胶囊','[data-elapsed],.clockbar,.taskClock','tick','fade','pulse'],
    page:['页面切换','main','scene','fade','rise'],
    dialog:['弹窗与确认框','dialog','expand','drawer','fade'],
    tooltip:['提示气泡','[data-hint]','hint','fade','rise'],
    toast:['操作反馈','#toast','rise','bounce','fade'],
    error:['校验与冲突','#problem,.warn','shake','pulse','fade'],
    loading:['等待状态','[aria-busy=true]','skeleton','pulse','fade'],
    empty:['空白状态','.empty','fade','rise','expand']
  }
  const names={off:'关闭',press:'按压回弹',lift:'悬停',magnetic:'磁吸按钮',ripple:'点击涟漪',slide:'标签切换',fade:'淡入',focus:'焦点光圈',expand:'缩放展开',bounce:'弹性反馈',pulse:'局部光晕',turn:'图标微动效',tilt:'倾斜卡片',glow:'光标聚光灯',rise:'上浮显现',flip:'布局过渡',fold:'折叠展开',shared:'共享元素转场',settle:'排期落位',grow:'时长条生长',roll:'数字滚动',tick:'时间胶囊',scene:'页面转场',drawer:'抽屉',hint:'提示气泡',shake:'错误反馈',skeleton:'骨架屏'}
  const additions=['settle','focus','tick','press']
  if(!prefs||typeof prefs!=='object'||Array.isArray(prefs))prefs={}
  const mode=()=>reduce.matches?'off':prefs.mode||'full'
  const effect=k=>mode()==='off'?'off':groups[k].slice(2).concat('off').includes(prefs[k])?prefs[k]:groups[k][2]
  const ms=n=>parseFloat(getComputedStyle(html).getPropertyValue('--time-'+n))*(mode()==='soft'?.5:mode()==='off'?0:1)
  function sync(){
    html.dataset.motion=mode()
    for(const k in groups)html.dataset['fx'+k]=effect(k)
    if(mode()==='off')document.getAnimations().filter(a=>a.id?.startsWith('loop-')).forEach(a=>a.cancel())
  }
  function save(){sync();try{localStorage.setItem(settingsKey,JSON.stringify(prefs))}catch{toast('动效偏好仅本次生效')}}
  reduce.addEventListener('change',sync);sync()
  function animate(el,frames,n=3,curve='out',delay=0){
    if(!el||!el.isConnected||!ms(n))return
    const a=el.animate(frames,{id:'loop-'+n,duration:ms(n),easing:getComputedStyle(html).getPropertyValue('--ease-'+curve).trim(),delay,fill:delay?'backwards':'none'})
    return a
  }
  const frames={
    lift:[{translate:'0 0'},{translate:'0 -2px'},{translate:'0 0'}],
    press:[{scale:1},{scale:.955},{scale:1}],
    fade:[{opacity:.25},{opacity:1}],
    expand:[{scale:.94,opacity:.35},{scale:1,opacity:1}],
    rise:[{translate:'0 9px',opacity:.1},{translate:'0 0',opacity:1}],
    hint:[{translate:'0 4px',scale:.95,opacity:0},{translate:'0 0',scale:1,opacity:1}],
    turn:[{rotate:'-14deg',scale:.86},{rotate:'0deg',scale:1}],
    bounce:[{scale:.85,opacity:.45},{scale:1,opacity:1}],
    shake:[0,-5,4,-3,2,0].map(x=>({translate:x+'px 0'})),
    pulse:[{opacity:1},{opacity:.55},{opacity:1}],
    settle:[{translate:'0 -5px',scale:.97,opacity:.4},{translate:'0 0',scale:1,opacity:1}],
    slide:[{translate:'-10px 0',opacity:.45},{translate:'0 0',opacity:1}],
    drawer:[{translate:'32px 0',opacity:.1},{translate:'0 0',opacity:1}],
    roll:[{translate:'0 .54em',opacity:.15},{translate:'0 0',opacity:1}],
    tick:[{translate:'0 3px',opacity:.66},{translate:'0 0',opacity:1}],
    skeleton:[{backgroundPosition:'100% 0'},{backgroundPosition:'0 0'}],
    fold:[{transformOrigin:'top',scale:'1 .8',opacity:.2},{scale:'1 1',opacity:1}],
    focus:[{boxShadow:'0 0 0 0 #db582c66'},{boxShadow:'0 0 0 6px #db582c00'}],
    glow:[{boxShadow:'inset 0 0 24px #e9803933'},{boxShadow:'inset 0 0 0 transparent'}],
    tilt:[{transform:'perspective(600px) rotateY(-6deg)'},{transform:'none'}],
    magnetic:[{translate:'4px -3px'},{translate:'0 0'}]
  }
  function play(el,k,ctx={}){
    let fx=effect(k)
    if(ctx.drawer&&fx==='expand')fx='drawer'
    if(!el||fx==='off'||!el.isConnected)return
    const delay=ctx.delay||0
    if(mode()==='soft')return animate(el,frames.fade,2)
    if(fx==='roll')return rollDigits(el)
    if(fx==='ripple'){
      const r=el.getBoundingClientRect(),dot=document.createElement('span')
      const size=Math.hypot(r.width,r.height)*2
      dot.className='fxRipple'
      dot.style.cssText='width:'+size+'px;height:'+size+'px;left:'+((ctx.x??r.left+r.width/2)-r.left-size/2)+'px;top:'+((ctx.y??r.top+r.height/2)-r.top-size/2)+'px'
      el.append(dot)
      const a=animate(dot,[{transform:'scale(0)',opacity:.36},{transform:'scale(1)',opacity:0}],4)
      a?.finished.catch(()=>{}).finally(()=>dot.remove());return
    }
    if(fx==='slide'&&ctx.from&&el.id!=='sampleFX'){
      const r=el.getBoundingClientRect(),a=ctx.from
      if(!r.width||!r.height||Math.abs(a.left-r.left)+Math.abs(a.top-r.top)<1)return
      const bg=getComputedStyle(el).backgroundColor
      const pill=document.createElement('span')
      pill.className='fxIndicator'
      pill.style.background=bg
      el.prepend(pill)
      el.classList.add('fxSliding')
      const slide=animate(pill,[{transform:'translate('+(a.left-r.left)+'px,'+(a.top-r.top)+'px) scaleX('+a.width/r.width+')'},{transform:'none'}],3)
      slide?.finished.catch(()=>{}).finally(()=>{pill.remove();el.classList.remove('fxSliding')})
      return
    }
    if(fx==='shared'||fx==='flip'){
      const a=ctx.from,b=el.getBoundingClientRect()
      if(a&&b.width&&b.height){
        const dx=a.left-b.left,dy=a.top-b.top
        if(fx==='flip'&&Math.abs(dx)+Math.abs(dy)<1)return
        return animate(el,[{translate:dx+'px '+dy+'px',scale:fx==='shared'?Math.max(.35,Math.min(1,a.width/b.width)):1,opacity:fx==='shared'?.3:1},{translate:'0 0',scale:1,opacity:1}],fx==='shared'?4:3,'out')
      }
      fx='rise'
    }
    if(fx==='grow')return animate(el,[{scale:el.matches('.track>div')?'0 1':'1 0'},{scale:'1 1'}],5,'out',delay)
    if(fx==='scene')fx='rise'
    if(fx==='expand'&&el.matches('dialog')&&lastHit){
      const r=el.getBoundingClientRect()
      el.style.transformOrigin=Math.min(r.width,Math.max(0,lastHit.x-r.left))+'px '+Math.min(r.height,Math.max(0,lastHit.y-r.top))+'px'
    }
    return animate(el,frames[fx],k==='page'?4:fx==='roll'?5:['press','turn','hint','tick','focus','lift'].includes(fx)?2:3,['bounce','turn','settle'].includes(fx)?'spring':'out',delay)
  }
  const family=b=>b.matches('.primary')?'primary':b.matches('.check')?'check':b.matches(groups.nav[1])?'nav':b.matches(groups.tabs[1])?'tabs':b.matches('.slot')?'calendar':'control'
  const tangible='button,summary,input,textarea,select'
  document.addEventListener('close',clearHint,true)
  function first(el){return el?.closest?.(tangible)}
  let tip,tipTarget
  function clearHint(){
    clearTimeout(tipTimer)
    if(tip?.isConnected){tip.remove();previousTip=Date.now()}
  }
  function hint(b){
    if(!b?.dataset.hint)return
    clearHint();tipTarget=b
    tipTimer=setTimeout(()=>{
      if(!b.isConnected||b!==tipTarget||b.closest('dialog:not([open])'))return
      const r=b.getBoundingClientRect()
      tip=document.createElement('span');tip.className='fxTip';tip.textContent=b.dataset.hint
      tip.setAttribute('popover','manual');document.body.append(tip);tip.showPopover?.()
      tip.style.left=Math.max(6,Math.min(innerWidth-tip.offsetWidth-6,r.left+(r.width-tip.offsetWidth)/2))+'px'
      tip.style.top=(r.top>tip.offsetHeight+10?r.top-tip.offsetHeight-6:r.bottom+6)+'px'
      play(tip,'tooltip')
    },Date.now()-previousTip<500?20:400)
  }
  document.addEventListener('pointerdown',e=>{
    clearHint()
    const b=first(e.target)
    lastHit={x:e.clientX,y:e.clientY,rect:(e.target.closest('.card')||b||e.target).getBoundingClientRect()}
    if(!b||b.id==='sampleFX'||b.disabled||e.button!==0||!b.matches('button'))return
    const k=family(b)
    if(['primary','control','check'].includes(k)&&effect(k)!=='lift'&&effect(k)!=='magnetic')play(b,k,lastHit)
  },true)
  document.addEventListener('pointerover',e=>{
    if(e.pointerType!=='mouse')return
    const b=first(e.target)
    if(b&&!b.contains(e.relatedTarget)){
      hint(b)
      if(b.matches('button')){play(b.querySelector('.lucide'),'icons');if(family(b)==='control'&&effect('control')==='lift')play(b,'control')}
    }
  })
  document.addEventListener('pointermove',e=>{
    if(mode()!=='full'||e.pointerType!=='mouse')return
    const el=e.target.closest('#sampleFX,.primary,.card,.panel,.hero')
    if(!el)return
    const fx=effect(el.id==='sampleFX'?previewKey:el.matches('.primary')?'primary':el.matches('.card')?'card':'panel')
    if(!['magnetic','tilt','glow'].includes(fx))return
    const r=el.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5
    el.style.setProperty('--mx',100*x+50+'%');el.style.setProperty('--my',100*y+50+'%')
    if(fx==='magnetic'){
      const clamp=(v,max)=>Math.max(-max,Math.min(max,v))
      const dx=x*r.width*.35,dy=y*r.height*.35
      el.style.translate=clamp(dx,16)+'px '+clamp(dy,12)+'px'
      el.style.setProperty('--inner-x',clamp(dx*.45,7)+'px')
      el.style.setProperty('--inner-y',clamp(dy*.45,5)+'px')
    }
    if(fx==='tilt')el.style.transform='perspective(900px) rotateX('+(-y*16)+'deg) rotateY('+x*16+'deg) translateY(-2px)'
    el.dataset.hoverfx=fx
  })
  document.addEventListener('pointerout',e=>{
    if(tipTarget?.contains(e.target)&&!tipTarget.contains(e.relatedTarget))clearHint()
    const el=e.target.closest('[data-hoverfx]')
    if(el&&!el.contains(e.relatedTarget)){
      el.style.transform='';el.style.translate='';delete el.dataset.hoverfx
    }
  })
  document.addEventListener('focusin',e=>{
    const b=first(e.target)
    if(!b)return
    if(b.matches('select,input[type=date],input[type=datetime-local]'))play(b,'select')
    else if(b.matches('input,textarea'))play(b,b.type==='checkbox'?'check':'field')
    else if(b.matches(':focus-visible'))hint(b)
  })
  document.addEventListener('focusout',clearHint)
  document.addEventListener('scroll',clearHint,true)
  document.addEventListener('invalid',e=>play(e.target,'error'),true)
  document.addEventListener('toggle',e=>{if(e.target.matches('details[open]'))play(e.target,'tree')},true)
  document.addEventListener('keydown',e=>{
    const r=e.target
    if(r.matches('.row[onclick]')&&['Enter',' '].includes(e.key)){e.preventDefault();r.click()}
    if(e.key==='Escape')clearHint()
  })
  function mark(root){
    for(const b of root.querySelectorAll('button[title],button[aria-label],button:has(.lucide-x),.row[onclick],button:has(.lucide-chevron-left),button:has(.lucide-chevron-right)')){
      if(b.matches('div.row')){b.tabIndex=0;b.setAttribute('role','button');continue}
      const title=b.title||b.getAttribute('aria-label')||(!b.textContent.trim()?(b.querySelector('.lucide-x')?'关闭':b.querySelector('.lucide-chevron-left')?'上一页':'下一页'):'')
      if(!title)continue
      b.dataset.hint=title;b.setAttribute('aria-label',title);b.removeAttribute('title')
    }
    for(const el of root.querySelectorAll('button.check'))el.setAttribute('aria-label','完成并归档')
    for(const l of root.querySelectorAll('label:not([for])')){
      const field=l.nextElementSibling
      if(field?.matches('input,select,textarea')&&field.id)l.htmlFor=field.id
    }
    for(const field of root.querySelectorAll('input[placeholder]:not([aria-label])'))field.setAttribute('aria-label',field.placeholder)
  }
  let prevPage=-1,oldRows,oldNav,oldTab,oldFocus
  function before(){
    oldRows=new Map([...document.querySelectorAll('main .row[onclick]')].map(r=>[r.getAttribute('onclick'),r.getBoundingClientRect()]))
    oldNav=document.querySelector('aside button.current')?.getBoundingClientRect()
    oldTab=document.querySelector('main .bar button.current,.week .sel')?.getBoundingClientRect()
    oldFocus=document.activeElement?.getAttribute('onclick')
    clearHint()
  }
  function painted(){
    mark(document)
    const change=prevPage!==page
    if(change){
      let sections=[...document.querySelectorAll('main>header,main>.hero,main>.grid,main>.panel,main>#results,main>.bar,main>.cards,main>#timeReport,main>.monthGrid,main>.deskZone,main>.intro')]
      sections.forEach((el,i)=>play(el,'page',{delay:Math.min(i,5)*45}))
    }
    const nav=document.querySelector('aside button.current'),tab=document.querySelector('main .bar button.current,.week .sel')
    if(nav){nav.setAttribute('aria-current','page');if(oldNav)play(nav,'nav',{from:oldNav})}
    if(!change&&tab&&oldTab)play(tab,'tabs',{from:oldTab})
    for(const k of ['list','tag','calendar','number','chart','panel','empty']){
      const els=document.querySelectorAll('main '+groups[k][1].replaceAll(',',',main '))
      ;[...els].slice(0,36).forEach((el,i)=>{
        if(k==='panel'&&!change||k==='list'&&!el.matches('.row[onclick]')&&!change)return
        play(el,k,{from:!change&&oldRows?.get(el.getAttribute('onclick')),delay:Math.min(i,6)*24})
      })
    }
    if(oldFocus&&document.activeElement===document.body){
      const found=[...document.querySelectorAll('aside button,main button')].find(b=>b.getAttribute('onclick')===oldFocus)
      found?.focus({preventScroll:true})
    }
    prevPage=page
  }
  function opened(d,wasOpen){
    clearHint()
    d.scrollTop=0
    mark(d)
    if(!wasOpen)play(d,'dialog',{drawer:!!d.querySelector('.projectSheet')})
    else play(d.querySelector('h2'),'dialog')
    requestAnimationFrame(()=>{if(d.open)mark(d)})
  }
  function success(label){
    const svg='<svg viewBox="0 0 24 24" fill="none" width="19" height="19" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M4 12l5 5L20 6" pathLength="1"/></svg>'
    label.insertAdjacentHTML('afterbegin',svg)
    if(effect('toast')!=='off'&&mode()==='full')animate(label.querySelector('path'),[{strokeDasharray:'1',strokeDashoffset:'1'},{strokeDasharray:'1',strokeDashoffset:'0'}],3)
  }
  function notify(text){
    let el=document.querySelector('#toast')
    el.setAttribute('role','status')
    if(el.parentElement!==document.body)document.body.append(el)
    el.textContent=text;el.className='show'
    if(/^已(保存|恢复|导入|启动|创建|归档|设置|取消|更新|收藏|确认|清除|设为)|目录已创建|排期已/.test(text))success(el)
    if(el.showPopover){el.setAttribute('popover','manual');if(!el.matches(':popover-open'))el.showPopover()}
    play(el,'toast')
    clearTimeout(timer)
    timer=setTimeout(()=>{el.className='';if(el.matches(':popover-open'))el.hidePopover()},3200)
  }
  function dialogConfirm(text){
    return new Promise(resolve=>{
      const box=document.createElement('dialog')
      box.className='confirmBox'
      box.innerHTML='<h2>确认操作</h2><p></p><div class="actions"><button class="outline" autofocus>取消</button><button class="primary">确认</button></div>'
      box.querySelector('p').textContent=text
      box.querySelector('.outline').onclick=()=>box.close()
      box.querySelector('.primary').onclick=()=>box.close('yes')
      box.onclose=()=>{box.remove();resolve(box.returnValue==='yes')}
      document.body.append(box);box.showModal();play(box,'dialog')
    })
  }
function sample(k){
    const examples={
      primary:I('folder-plus')+' 新建目录',control:I('copy')+' 复用',
      nav:I('layers')+' 成果库',tabs:'本周',field:'记录一个新灵感…',select:'开发模板　'+I('chevron-down'),
      check:I('circle-check')+' 完成并归档',icons:I('play'),
      card:'<span class="fxCover"></span><b>山野徒步指南</b><small>设计 · 2h 30m</small>',
      panel:'<b>今日任务</b><span class="fxLine"></span><span class="fxLine"></span>',
      list:I('circle')+' 整理拍摄素材　<small>14:00</small>',tag:'开发',tree:I('folder-open')+' 成果 / <br><small>　　设计简报.md</small>',
      preview:I('file-text')+' 拍摄手册.md',shared:'<span class="fxCover"></span>项目详情',
      calendar:'<b>09:00 – 10:30</b>　设计首页',chart:[32,56,40,94,72,45,83].map(h=>'<span style="height:'+h+'%"></span>').join(''),number:'128',clock:I('timer')+' 01:24:36',
      page:'<b>今天</b><span class="fxLine"></span><span class="fxLine"></span>',
      dialog:'<b>新建任务</b><span class="fxLine"></span><small>选择模板并创建</small>',
      tooltip:'打开文件夹',toast:I('check')+' 已保存修改',error:I('triangle-alert')+' 请填写任务名称',
      loading:'<span class="fxLine"></span><span class="fxLine"></span>',empty:I('inbox')+' 暂无记录'
    }
    return '<button type="button" data-sample="'+k+'" id="sampleFX">'+examples[k]+'</button>'
  }
  // Restore the original digit-strip effect without replacing the semantic value.
  function rollDigits(el){
    const value=el.textContent
    if(!/\d/.test(value))return animate(el,frames.roll,3)
    const strip=document.createElement('span')
    strip.className='fxDigits';strip.ariaHidden='true'
    for(const ch of value){
      if(!/\d/.test(ch)){const sep=document.createElement("i");sep.dataset.mark=ch;strip.append(sep);continue}
      const digit=document.createElement('span')
      const rack=document.createElement('span')
      rack.dataset.digits='0123456789'.split('').join('\n')
      digit.append(rack);strip.append(digit)
    }
    el.classList.add('fxRolling');el.append(strip)
    const rolls=[...strip.querySelectorAll('span>span>span')].filter(n=>n.parentNode.parentNode===strip)
    const digits=value.match(/\d/g)
    const actions=rolls.map((rack,i)=>animate(rack,[{transform:'translateY(0)'},{transform:'translateY(-'+digits[i]+'em)'}],5,'out'))
    Promise.allSettled(actions.map(a=>a?.finished)).then(()=>{strip.remove();el.classList.remove('fxRolling')})
  }
  function lab(){
    modal('动效图谱','<div class="motionBar"><small>旧版节奏 · '+Object.keys(groups).length+' 类组件</small><select aria-label="动效强度" id="intensity">'+['full','soft','off'].map((v,i)=>'<option value="'+v+'" '+((prefs.mode||'full')===v?'selected':'')+'>'+['完整','轻量','关闭'][i]+'</option>').join('')+'</select>'+B('恢复默认','LoopFX.reset()','outline')+'</div><div class="motionLab"><nav></nav><section id="stage"></section></div><small>'+(reduce.matches?'系统已启用减少动态效果，当前暂停动画。':'按组件选择动效，立即生效，保存在当前浏览器。')+'</small>')
    dlg.classList.add('wide')
    $('#intensity').onchange=e=>{prefs.mode=e.target.value;save();choose(previewKey)}
    choose(previewKey)
  }
  function choose(k){
    previewKey=k
    const [label,sel,...choices]=groups[k]
    const sidebar=$('.motionLab nav'),y=sidebar.scrollTop,x=sidebar.scrollLeft
    sidebar.innerHTML=Object.entries(groups).map(([id,[name]])=>'<button data-group="'+id+'" class="'+(id===k?'current':'')+'">'+name+'</button>').join('')
    sidebar.scrollTop=y;sidebar.scrollLeft=x
    sidebar.onclick=e=>{if(e.target.dataset.group)choose(e.target.dataset.group)}
    const fx=prefs[k]||choices[0]
    $('#stage').innerHTML='<h3>'+label+'</h3><div class="fxStage">'+sample(k)+'</div><div class="fxChoices">'+[...choices,'off'].map(v=>'<button data-pick="'+v+'" aria-pressed="'+(v===fx)+'" class="'+(v===fx?'current':'outline')+'">'+names[v]+'</button>').join('')+'</div><div class="flex"><small>'+(fx==='off'?'本组动效已关闭':additions.includes(fx)?'新增 · 沿用旧版节奏':'来自旧版图谱')+'</small>'+B('重播','LoopFX.replay()','push','rotate-ccw')+'</div>'
    $('.fxChoices').onclick=e=>{const value=e.target.dataset.pick;if(value){prefs[k]=value;save();choose(k)}}
    $('#sampleFX').onclick=replay
    lucide.createIcons();replay()
  }
  function replay(){
    const el=$('#sampleFX')
    el.getAnimations({subtree:true}).forEach(a=>a.cancel())
    el.querySelector('.fxDigits')?.remove()
    el.classList.remove('fxRolling')
    if(previewKey==='loading')el.setAttribute('aria-busy','true')
    play(el,previewKey)
  }
  return {before,painted,opened,notify,play,mark,lab,replay,mode,confirm:dialogConfirm,reset(){prefs={};save();lab()},shared(el){play(el,'shared',{from:lastHit?.rect})}}
})()
