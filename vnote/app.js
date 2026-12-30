(()=>{
const root=document.getElementById('vnote'),cats=['工作','学习','生活'],colors=['work','study','life'],pages=['我的一天','每日待办','YT 晨报','笔记',...cats],nl=String.fromCharCode(10)
const paths=['M3 10L12 3L21 10V21H15V14H9V21H3Z','M9 5H21M9 12H21M9 19H21M2 5L4 7L7 3M2 12L4 14L7 10M2 19L4 21L7 17','M2 18H22M5 22H19M6 15A6 6 0 0 1 18 15M12 2V6M3 7L6 10M21 7L18 10M2 15H3M21 15H22','M4 3H20V21H4ZM8 3V21M11 8H17M11 12H16','M15 6L9 12L15 18','M9 6L15 12L9 18','M5 12H19M12 5V19','M4 20L9 19L21 7L17 3L5 15ZM14 6L18 10','M9 8H21V22H9ZM15 5V2H3V16H6']
// 绘制共用线性图标。
const icon=i=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[i]}"/></svg>`
// 以本地日历计算前后日期，跨月和夏令时均按自然日处理。
function key(offset=0,base=new Date()){
 const d=new Date(base);d.setDate(d.getDate()+offset)
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
let day=key(),page=7,edit=null,notice=''
const data={tasks:[],notes:[],reports:{}}
// 首次打开保留旧版本地快照，迁入默认账号，不改写原存储键。
const lastAccount='vnote.current.local'
let attachments=[],writer=null
let remote=false,profiles,current='',revision=0,names=[],pending=false,unsaved=false,releases
// 切换账号时重建发版工作区，避免复用前一账号的数组引用。
function activate(row){
 current=row.name;revision=row.revision
 Object.assign(data,{avatar:''},row.data)
 releases=releaseWorkspace()
 day=key();page=0;edit=null;notice=''
 try{if(!remote)localStorage.setItem(lastAccount,current)}catch{notice='无法记住本次选择，下次将打开默认账号'}
 render()
}
// 默认账号沿用旧数据，新账号使用空白记录。
async function boot(){
 try{
  profiles=await openProfiles()
  names=await profiles.names()
  if(!names.length){
   const raw=localStorage.getItem('daynote.demo.v1')
   if(raw){
    const old=JSON.parse(raw)
    if(!Array.isArray(old?.tasks)||!Array.isArray(old?.notes)||!old?.reports)throw Error('旧版数据格式异常，未覆盖原记录')
    Object.assign(data,old)
   }
   // 新安装从空白工作区开始，已有账号内容不变。
   data.releases??=[]
   await profiles.add('默认账号',data)
   names=await profiles.names()
  }
  let saved=''
  try{saved=localStorage.getItem(lastAccount)}catch{saved='默认账号'}
  activate(await profiles.read(names.includes(saved)?saved:'默认账号'))
 }catch(e){root.textContent='无法打开本机数据，请检查浏览器存储权限并刷新。'+e.message}
}
// 保存期间暂停切换账号，失败时保留内存内容并提供重试。
async function save(){
 if(pending)return false
 pending=true;root.inert=true
 try{
  if(remote){await cloud.upload(data);updateSync()}
  else revision=await profiles.write(current,revision,data)
  unsaved=false;notice=''
  return true
 }catch(e){
  unsaved=true;notice=(remote?'同步未完成，请保留副本。':'未保存到本机，请勿关闭页面。')+e.message
  return false
 }finally{
  pending=false;root.inert=false
  const status=root.querySelector('[role=status]')
  if(status)status.textContent=notice
  const retry=root.querySelector('[data-do=retry]')
  if(retry)retry.hidden=!unsaved||cloud.conflict
  const recovery=root.querySelector('.recovery')
  if(recovery)recovery.hidden=!remote||!unsaved
  if(page===8&&!unsaved)render()
 }
}
// 账号仅用于区分本机资料，不提供密码保护。
function accounts(){
 const heading='<section class="accounts"><h1>账号设置</h1>'+cloud.panel(current,data,remote)
 if(remote)return heading+'<p>先保存到本机，再同步到服务端。正在编辑时会推迟拉取，避免覆盖草稿。</p>'+btn('sync-now','立即同步','outline')+(!cloud.authenticated?btn('reauth','重新登录','link'):'')+'</section>'
 return heading+`<h2>切换本机账号</h2><p>不同账号分别保存待办、晨报、笔记和版本。使用此浏览器的人可以切换账号。</p>
 ${names.map((name,i)=>`<div class="row account"><b>${esc(name)}</b>${name===current?'<span class="end tag">当前账号</span>':btn('switch:'+i,'切换','outline end')}</div>`).join('')}
 <form><label>新账号名称<input required maxlength="30" placeholder="例如：个人、工作" name="username"></label><button class="solid">创建并切换</button></form>
 <small>${window.__TAURI__?"资料保存在当前系统用户的 SQLite 数据库中，请定期导出。":"数据仅保存在当前浏览器配置中。清除站点数据可能丢失记录。"}</small></section>`
}
// 创建或读取目标账号成功后再替换当前工作区。
async function switchTo(name,create=false){
 if(pending||unsaved)return
 if(!name||create&&names.includes(name)){notice='请输入未使用的账号名称';render();return}
 pending=true;root.inert=true
 try{
  const row=create?await profiles.add(name,{tasks:[],notes:[],reports:{},releases:[]}):await profiles.read(name)
  names=await profiles.names()
  activate(row)
 }catch(e){notice='切换失败，请检查账号名称与存储空间。'+e.message;render()}
 finally{pending=false;root.inert=false}
}
// 关闭页面之前提示尚未写入的操作。
window.addEventListener('beforeunload',e=>{if(pending||unsaved){e.preventDefault();e.returnValue=true}})
// 对用户输入进行 HTML 转义。
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
// 操作按钮统一交给根节点处理。
const btn=(act,label,cls='',aria='')=>`<button type="button" class="cursor-interaction ${cls}" data-do="${act}" ${aria?'aria-label="'+aria+'"':''}>${label}</button>`
// 所有业务列表使用独立的删除按钮，避免触发同行的编辑操作。
function deleteButton(action,label){
 return `<button type="button" class="delete-entry" data-do="${action}" title="${esc(label)}" aria-label="${esc(label)}"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button>`
}
// 内容页只保留一次入口，返回时恢复原列表，而不使用 WebView 的浏览历史。
function backButton(){
 return btn('editor-back','<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>返回','editor-back')
}
function origin(search){
 return {page,day,scroll:window.scrollY,sidebar:root.querySelector('aside').scrollTop,search}
}
function startEdit(type,index,from=origin()){
 edit={type,index,from}
 render()
 window.scrollTo(0,0)
 root.querySelector('main form input:not([type=hidden]),main form textarea')?.focus({preventScroll:true})
}
async function goBack(){
 if(page===7&&releases.editing)return releases.back()
 if(!edit)return
 const from=edit.from
 const destination=from.search?'全文搜索':pages[from.page]??(from.page===7?'项目发版':'账号设置')
 if(!await confirmLeave(destination))return
 await writer?.discard()
 edit=null;day=from.day;page=from.page
 render()
 root.querySelector('aside').scrollTop=from.sidebar
 window.scrollTo(0,from.scroll)
 if(from.search)await tools.show('find',from.search)
}
function releaseWorkspace(){
 return createReleases({data,backButton,btn,icon,esc,key,save,render,remove:removeEntry,deleteButton,confirmDelete,confirmLeave})
}
// 分类标签与侧栏色标保持一致。
const tag=c=>`<span class="tag" style="color:var(--${colors[c]})">${cats[c]}</span>`
// 等距曲线构成单色背景，适配浅色和深色主题。
const scene='<svg class="scene" viewBox="0 0 620 150" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width=".85" aria-hidden="true">'+Array.from({length:38},(_,i)=>`<path d="M0 ${55+i*3} C 190 ${-118+i*7} 220 ${315-i*4} 405 ${88-i*2} S 560 ${110+i*4} 650 ${20+i*2}"/>`).join('')+'</svg>'
const cloud=accountClient(root,esc,btn)
// 云端快照只使用受支持的资料字段，防止跨账号残留。
function enter(row){
 row.data=validateBackup(row.data)
 remote=true
 activate(row)
}
// 资料导入仅复制业务字段，拒绝异常结构、日期和分类。
function validateBackup(doc){
 const items=v=>Array.isArray(v)&&v.every(x=>x&&typeof x.title==='string'&&[0,1,2].includes(x.cat)&&/^\d{4}-\d{2}-\d{2}$/.test(x.date))
 if(!doc||!items(doc.tasks)||!items(doc.notes)||!doc.notes.every(n=>VFiles.valid(n.attachments))||!doc.tasks.every(t=>[undefined,0,1,2].includes(t.priority))
    ||!Array.isArray(doc.releases)||!doc.releases.every(r=>typeof r.project==='string'&&typeof r.version==='string'&&Array.isArray(r.changes)&&r.changes.every(c=>Array.isArray(c)&&c.length===2&&c.every(v=>typeof v==='string')))
    ||!doc.reports||Array.isArray(doc.reports)||typeof doc.reports!=='object'||!Object.values(doc.reports).every(r=>Array.isArray(r)&&r.length===2&&r.every(v=>typeof v==='string')))throw Error('无法识别该备份格式')
 return {tasks:doc.tasks,notes:doc.notes,reports:doc.reports,releases:doc.releases,avatar:doc.avatar||''}
}
const levels=['低','中','高']
// 先区分完成状态，同组内高优先级在前，排序稳定。
function compareTasks(a,b){
 return Number(a.done)-Number(b.done)||(b.priority??1)-(a.priority??1)
}
// 获取当前选中日期的待办。
// 已完成的旧版任务以计划日为完成日。跨日只扩展可见范围，不复制待办。
const finished=t=>t.done?(t.finished||t.date):''
const tasks=()=>data.tasks.filter(t=>t.date<=day&&(!finished(t)||finished(t)>=day))
// 将昨日完成与今日计划分别编号。
function report(){
 const yesterday=key(-1,day+'T12:00:00')
 return [data.tasks.filter(t=>finished(t)===yesterday),tasks()].map(list=>list.filter(t=>t.cat===0).map((t,i)=>(i+1)+'. '+t.title).join(nl))
}
// 展示任务清单，已完成项下沉。
function list(){
 const all=tasks().sort(compareTasks)
 return `<section class="tasks"><div class="row head">${icon(1)}<h2>每日待办</h2><small class="completion">${all.filter(t=>t.done).length} / ${all.length}</small>${btn('task',icon(6)+'添加','end link')}</div>`+all.map(t=>{const index=data.tasks.indexOf(t);return `<div class="item"><input type="checkbox" aria-label="${esc(t.title)}" data-check="${index}" ${t.done?(finished(t)>day?'checked disabled':'checked'):''}>${btn('task:'+index,`<span>${esc(t.title)}${t.date<day?'<small class="carry">转入 · 原计划 '+esc(t.date)+'</small>':''}${finished(t)>day?'<small class="carry">完成于 '+esc(finished(t))+'</small>':''}${t.memo?'<span class="body">'+esc(t.memo)+'</span>':''}</span>`,t.done?'done':'')}<span class="priority p${t.priority??1}">${levels[t.priority??1]}</span>${tag(t.cat)}${deleteButton('delete-task:'+index,'删除待办')}</div>`}).join('')+(all.length?'':'<p class="muted">还没有待办，添加第一件事吧。</p>')+'</section>'
}
// 已保存的晨报保留快照，避免修改任务后改变历史文字。
function summary(){
 const r=data.reports[day]||report()
 return `<section class="yt"><div class="row head">${icon(2)}<h2>YT 晨报</h2>${btn('report',icon(7),'end link','编辑晨报')}${data.reports[day]?deleteButton('delete-report','删除晨报快照'):''}</div>${r.map((v,i)=>`<div class="row"><b class="${i?'':'y'}">${i?'T':'Y'}</b><strong>${i?'今日计划':'昨日完成'}</strong></div><div class="lines">${esc(v)||'暂无工作事项'}</div>`).join('')}<div class="row"><small>${data.reports[day]?'已保存快照':'自动汇总 · 仅工作'}</small>${btn('copy',icon(8)+'复制','link end')}</div></section>`
}
// 笔记只按收藏或分类筛选，创建日期仅用于排序和兼容旧备份。
const starIcon='<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 3.1 6.4 7 .99-5.06 4.94 1.2 6.97L12 18l-6.24 3.3 1.2-6.97L1.9 9.39l7-.99Z"/></svg>'
function notes(){
 const home=page===0
 const items=data.notes.map((n,index)=>({n,index})).filter(({n})=>home?n.starred===true:page===3||n.cat===page-4)
   .sort(({n:a},{n:b})=>(b.date+b.time).localeCompare(a.date+a.time))
 const title=home?'收藏笔记':page===3?'全部笔记':cats[page-4]+'笔记'
 const head='<div class="row head">'+(home?starIcon:icon(3))+'<h2>'+title+'</h2><small>'+items.length+' 篇</small>'+
   (home?btn('page:3','全部笔记 '+icon(5),'link end'):'')+'</div>'
 const rows=items.map(({n,index})=>{
   const starred=n.starred===true,label=starred?'取消收藏':'收藏笔记'
   const star='<button type="button" class="star-note" data-do="star:'+index+'" aria-pressed="'+starred+'" title="'+label+'" aria-label="'+label+' · '+esc(n.title)+'">'+starIcon+'</button>'
   return '<div class="note-row">'+btn('note:'+index,tag(n.cat)+'<span>'+esc(n.title)+'</span>','note')+star+deleteButton('delete-note:'+index,'删除笔记')+'</div>'
 }).join('')
 const empty=home?'还没有收藏笔记，点击笔记旁的星标即可收藏。':'暂无笔记，点击「新建笔记」开始记录。'
 return '<section class="notes'+(home?' favorites':'')+'">'+head+(rows||'<p class="muted">'+empty+'</p>')+'</section>'
}
// 按类型切换编辑器，晨报只在主动重新提取时替换草稿。
function editor(){
 const {type,index}=edit,yt=type==='report',note=type==='note',v=data[type+'s']?.[index]||{},r=data.reports[day]||report()
 return `<form><h2>${yt?day+' · YT 晨报':(v.title?'编辑':'新增')+(note?'笔记':'待办')}</h2>`+(yt?`<small>默认只提取工作待办。保存后保留独立快照。</small>${r.map((s,i)=>`<label>${i?'T · 今日计划':'Y · 昨日完成'}<textarea name="part${i}" rows="4">${esc(s)}</textarea></label>`).join('')}${btn('refresh','重新提取工作待办','link')}`:`<label>标题<input name="title" maxlength="120" required pattern=".*\\S.*" value="${esc(v.title||'')}"></label><div class="row"><label>分类<select name="cat">${cats.map((c,i)=>`<option value="${i}" ${i===(v.cat??Math.max(0,page-4))?'selected':''}>${c}</option>`).join('')}</select></label>${note?`<label class="star-field"><input type="checkbox" name="starred" ${v.starred===true?'checked':''}>${starIcon} 收藏笔记</label>`:`<label>优先级<select name="priority">${[2,1,0].map(i=>`<option value="${i}" ${i===(v.priority??1)?'selected':''}>${levels[i]}</option>`).join('')}</select></label><label>日期<input name="date" type="date" required min="1900-01-01" max="9999-12-31" value="${v.date||day}"></label>`}</div>${note?VEditor.noteEditor():`<label>备注<textarea rows="4" name="memo" placeholder="补充进展、阻塞原因或下一步…">${esc(v.memo||'')}</textarea></label>`}`)+`<div class="row">${(yt?data.reports[day]:v.title)?btn('delete','删除','warn'):''}${btn('cancel','取消','end')}<button class="solid cursor-interaction">保存</button></div></form>`
}
// 区分有剩余、全部完成和空清单，避免空白日期显示为已完成。
function dateSummary(total,left){
 const label=day===key()?'今天':'当日'
 if(!total)return label+'暂无待办'
 return left?`${label}还有 <strong class="remaining">${left}</strong> 项待办`:`<span class="complete">${label}待办已全部完成</span>`
}
// 渲染导航与当前工作区。
function render(){
 writer?.destroy();writer=null
 const d=new Date(day+'T12:00:00'),all=tasks(),left=all.filter(t=>!t.done).length
 root.innerHTML=`<aside><div class="brand"><img src="vnote.svg" alt="">VNote <small>微记</small></div>${btn('tools:find',icon(3)+'全文搜索 <small class="end">Ctrl K</small>','search-entry')}${pages.map((p,i)=>(i===4?btn('page:7','<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 2L22 7 12 12 2 7Z M2 12L12 17 22 12 M2 17L12 22 22 17"/></svg>项目发版',page===7?'active':'')+'<div class="caption">笔记分类</div>':'')+btn('page:'+i,(i<4?icon(i):`<span class="dot" style="color:var(--${colors[i-4]})"></span>`)+p,i===page?'active':'')).join('')}<div class="utilities" style="margin-top:auto">${btn('tools:sync','同步中心')}${btn('tools:history','回收站')}${btn('tools:backup','备份恢复')}${btn('tools:settings','偏好设置')}</div><div class="caption foot">${remote?'':'本机账号'}</div>${btn('page:8',cloud.avatar(current,data.avatar)+'<span>'+esc(current)+'</span>',page===8?'active user':'user','账号设置 · '+esc(current))}<div class="recovery" hidden>${btn('backup','导出当前副本','outline')}${btn('reload-cloud','使用服务端版本','outline')}${btn('reauth','重新登录','link')}</div><button type="button" class="warn" data-do="retry" ${unsaved?'':'hidden'}>重试保存</button></aside><main>${page===8?`<div role="status" class="warn">${esc(notice)}</div>${accounts()}`:page===7?`<div role="status" class="warn">${esc(notice)}</div>${releases.view()}`:`<div class="row">${edit?backButton():''}<h2>${pages[page]}</h2>${edit?'':btn(page===2?'report':page===1?'task':'note',icon(page===2?7:6)+(page===2?'编辑晨报':page===1?'新建待办':'新建笔记'),'solid end')}</div><div role="status" class="warn">${esc(notice)}</div>${edit?editor():`${page<3?`<div class="hero">${scene}<h1>${d.getMonth()+1}月${d.getDate()}日<small>星期${'日一二三四五六'[d.getDay()]}</small></h1><p>${dateSummary(all.length,left)}</p>${VCalendar.banner()}</div><div class="row" style="margin:-12px 0 16px">${btn('prev',icon(4),'nav','前一天')}<input type="date" class="date" aria-label="选择日期" min="1900-01-01" max="9999-12-31" value="${day}">${btn('next',icon(5),'nav','后一天')}${btn('today','今天','link')}</div>`:''}${page===0?'<div class="cols">'+list()+summary()+'</div>'+notes():page===1?list():page===2?summary():notes()}`}`}</main>`
 if(edit?.type==='note'){
   const note=data.notes[edit.index]
   root.querySelector('.writer .tools').insertAdjacentHTML('afterbegin',backButton())
   attachments=VFiles.bind(root,note,esc,confirmDelete)
   const draftKey=JSON.stringify([remote?cloud.origin:null,current,note?.id||(note?[note.date,note.time,note.title]:'new')])
   writer=VEditor.bind(root,note,draftKey,attachments,changed,confirmDelete)
 }
 VCalendar.tick(root,key())
 initialDraft=draftValues()
 updateSync()
}
// 复制权限受限时提供手动复制文本。
async function copy(){
 // 仅精简复制标题，保留晨报正文中的编号、标点和换行。
 const [y,t]=data.reports[day]||report(),s=['Y：',y,'T：',t].join(nl)
 try{await navigator.clipboard.writeText(s);root.querySelector('[role=status]').textContent='已复制晨报'}
 catch{const box=document.createElement('textarea');box.value=s;box.rows=7;box.setAttribute('aria-label','晨报全文');const target=root.querySelector('[role=status]');target.textContent='请按 Ctrl+C 复制';target.append(box);box.select()}
}
// 对比实际保存的表单值，忽略焦点、选区、临时文件选择器和撤销后的空行占位。
let initialDraft=null
function draftValues(){
 const form=root.querySelector('main form')
 if(!form)return null
 const fields=Array.from(new FormData(form),([key,value])=>[key,typeof value==='string'?value.trim():value.name])
 const rich=form.querySelector('.rich')
 return {fields:JSON.stringify(fields),html:writer?.html()||'',
   files:rich?attachments.slice():[]}
}
function changed(){
 const now=draftValues()
 if(!now||!initialDraft)return false
 const before=initialDraft
 return now.fields!==before.fields||now.html!==before.html||now.files.length!==before.files.length||
   now.files.some((file,i)=>file.name!==before.files[i].name||file.content!==before.files[i].content)
}
// 弹窗打开期间冻结同步替换和快捷键，取消或 Esc 不改动任何数据。
let confirming=false
function ask(title,message,deleting=false){
 if(confirming)return Promise.resolve(false)
 const dialog=document.createElement('dialog')
 dialog.className='vn-tools vn-leave'+(deleting?' vn-delete':'')
 dialog.setAttribute('aria-labelledby','leave-title')
 dialog.setAttribute('aria-describedby','leave-description')
 dialog.innerHTML=`<h2 id="leave-title">${esc(title)}</h2>
   <p id="leave-description">${esc(message)}</p>
   <footer>${deleting?'<button value="stay" autofocus>取消</button><button class="danger" value="delete">确认删除</button>':
     '<button value="discard">放弃并切换</button><button class="primary" value="stay" autofocus>继续编辑</button>'}</footer>`
 dialog.onclick=e=>{
   const button=e.target.closest('button')
   if(button)dialog.close(button.value)
 }
 return new Promise(resolve=>{
   dialog.onclose=()=>{
     dialog.remove();confirming=false
     resolve(dialog.returnValue===(deleting?'delete':'discard'))
   }
   document.body.append(dialog)
   dialog.showModal()
   confirming=true
 })
}
function confirmDelete(kind,message){
 return ask('删除'+kind+'？',message,true)
}
function confirmLeave(destination){
 return !changed()||ask('放弃本次编辑？',`切换到「${destination}」后，未保存的修改将丢失。`)
}
async function navigate(target){
 const destination=pages[target]??(target===7?'项目发版':'账号设置')
 if(!await confirmLeave(destination))return
 await writer?.discard()
 if(page===7)releases.leave()
 page=target;edit=null;render()
}
// 编辑期间仅在明确操作后丢弃草稿。
root.onclick=async e=>{
 const b=e.target.closest('[data-do]');if(!b)return
 const [a,id]=b.dataset.do.split(':')
 if(a==='tools'){
   if(pending||unsaved||cloud.conflict)return
   if(edit||releases.editing){root.querySelector('main [role=status]').textContent='请先保存或取消编辑';return}
   return tools.show(id)
 }
 if(a==='backup')return cloud.download(data)
 if(a==='server')return cloud.configure()
 if(a==='sync-now')return syncNow()
 if(a==='resolve'){
   if(!b.dataset.confirm){b.dataset.confirm='1';b.textContent='确认按此选择合并？';return}
   if(pending)return
   pending=true;root.inert=true
   return cloud.resolve(id).then(doc=>{
     if(doc)applyCloud(doc)
     unsaved=false;notice='';render()
   }).catch(e=>{notice=e.message;render()}).finally(()=>{pending=false;root.inert=false})
 }
 if(a==='reauth')return location.reload()
 if(a==='reload-cloud'){
   if(!b.dataset.confirm){b.dataset.confirm='1';b.textContent='确认放弃本机更改？';return}
   return cloud.discard().catch(e=>root.querySelector('[role=status]').textContent=e.message)
 }
 if(a==='retry')return save()
 if(pending||unsaved||remote&&cloud.conflict)return
 notice=''
 if(a==='picture')return root.querySelector('#avatar-file').click()
 if(a==='reset-photo'){if(!await confirmDelete('自定义头像','删除后将恢复默认头像。'))return;data.avatar='';return save()}
 if(a==='import-doc')return root.querySelector('#doc-file').click()
 if(a==='signin')return window.__TAURI__&&!localStorage.getItem('vnote.server')?cloud.configure():cloud.start(boot,enter,true)
 if(a==='logout')return cloud.logout().catch(e=>root.querySelector('[role=status]').textContent=e.message)
 if(a==='switch')return switchTo(names[Number(id)])
 if(a==='calendar')return VCalendar.open(key,date=>{day=date;render()})
 if(a==='editor-back')return goBack()
 if(a.startsWith('r-'))return releases.click(a,id)
 if(a==='page')return navigate(Number(id))
 if(a==='copy')return copy()
 if(a==='delete-task')return removeEntry('tasks',Number(id))
 if(a==='star'){
   const note=data.notes[Number(id)]
   if(!note)return
   note.starred=note.starred!==true
   save();render();return
 }
 if(a==='delete-note')return removeEntry('notes',Number(id))
 if(a==='delete-report')return removeEntry('reports',day)
 if(a==='delete')return removeEntry(edit.type+'s',edit.type==='report'?day:Number(edit.index))
 if(a==='refresh'){
   if(!b.dataset.confirm){b.dataset.confirm='1';b.textContent='确定覆盖草稿？';return}
   root.querySelectorAll('textarea').forEach((el,i)=>el.value=report()[i])
   b.textContent='重新提取工作待办';delete b.dataset.confirm;return
 }
 if(a==='cancel'){await writer?.discard();edit=null}
 if(a==='today')day=key()
 if(a==='next'||a==='prev'){const next=key(a==='next'?1:-1,day+'T12:00:00');if(next.length===10&&next>='1900-01-01')day=next}
 if(['task','note','report'].includes(a))return startEdit(a,id)
 render()

}
// 勾选记在所选日，支持补录历史完成项。
root.onchange=async e=>{
 if(pending||unsaved||remote&&cloud.conflict){render();return}
 const el=e.target
 if(['avatar-file','doc-file'].includes(el.id)){
   const file=el.files[0];if(!file)return
   root.inert=true
   try{
    if(el.id==='avatar-file')data.avatar=await cloud.crop(file)
    else{
     if(file.size>16777000)throw Error('备份文件超过 16 MB')
     Object.assign(data,validateBackup(JSON.parse(await file.text())))
     releases=releaseWorkspace()
    }
    await save()
   }catch(e){root.querySelector('[role=status]').textContent=e.message}
   finally{root.inert=false;el.value=''}
   return
 }
 if(el.id==="projectFilter")return releases.select(el.value)
 if(el.matches('select[data-publish]'))return releases.publish(Number(el.dataset.publish),el.value==='done')
 if(el.matches('.date')&&el.value&&el.validity.valid)day=el.value
 else if(el.hasAttribute('data-check')){const t=data.tasks[el.dataset.check];t.done=el.checked;t.finished=el.checked?day:'';save()}
 else return
 render()
}
// 保存记录后跳到目标日期或目标分类。
root.onsubmit=async e=>{
 e.preventDefault()
 if(pending||unsaved||remote&&cloud.conflict)return
 if(page===8)return switchTo(new FormData(e.target).get('username').trim(),true)
 if(page===7)return releases.submit(e.target)
 const f=new FormData(e.target),{type,index}=edit
 if(type==='report')data.reports[day]=[f.get('part0').trim(),f.get('part1').trim()]
 else{
 const arr=data[type+'s'],old=arr[index],cat=Number(f.get('cat'))
 const previousDay=day
 if(type==='task')day=f.get('date')
 if(type==='task'&&old?.done&&day>finished(old)){
   day=previousDay
   root.querySelector('[role=status]').textContent='计划日不能晚于完成日，请先取消完成状态。'
   return
 }
 const item={id:old?.id||crypto.randomUUID(),date:type==='note'?(old?.date||key()):day,cat,title:f.get('title').trim()}
 if(type==='note'){
   item.starred=f.has('starred')
   item.attachments=attachments;item.html=writer.html();item.body=writer.text()
   item.time=old?.time||new Date().toTimeString().slice(0,5)
   if(page>=4)page=cat+4
   if(page===0&&!old&&!item.starred)page=3
 }
 else {item.memo=f.get('memo').trim();item.done=old?.done||false
 if(item.done)item.finished=finished(old)
 if(old&&old.date===item.date)day=previousDay
 item.priority=Number(f.get("priority"))}
 if(old)arr[index]=item;else arr.unshift(item)
 }
 if(writer){
   const savedWriter=writer
   if(await save())await savedWriter.discard()
 }else save()
 edit=null;render()
}
// 停留在今天时自动跨日，浏览历史日期或编辑草稿时不强制跳转。
let today=key()
function checkDay(){
 const now=key()
 if(root.classList.contains("auth")||!current||now===today||confirming||root.inert||edit||page>=7||pending||unsaved)return
 if(day===today){day=now;render()}
 today=now
}
window.addEventListener('focus',checkDay)
// 秒钟仅更新文本，跨日时沿用现有页面刷新保护。
function tickClock(){
 if(!root.querySelector('.banner-time'))return
 checkDay()
 VCalendar.tick(root,key())
}
setInterval(tickClock,1000)
setInterval(checkDay,30000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tickClock()})
// 网络响应不能替换用户正在编辑的表单。
function ready(){return remote&&!confirming&&!tools.open&&!pending&&!unsaved&&!edit&&!root.inert&&!root.querySelector('main form,main textarea')}
function applyCloud(doc){
 Object.assign(data,validateBackup(doc))
 releases=releaseWorkspace()
}
function updateSync(){
 if(!remote)return
 const label=root.querySelector('.caption.foot')
 if(label){
   const state=cloud.state()
   label.hidden=state.startsWith('已同步至版本')
   label.textContent=label.hidden?'':state
   label.dataset.synced=String(label.hidden)
 }
 const recovery=root.querySelector('.recovery')
 if(!recovery)return
 recovery.hidden=!cloud.conflict&&!unsaved&&cloud.authenticated
 if(cloud.conflict&&cloud.resolvable)recovery.innerHTML=btn('backup','导出当前副本','outline')+btn('resolve:local','冲突项用本机','outline')+btn('resolve:server','冲突项用云端','outline')
}
async function syncNow(){
 if(!ready()){if(remote&&cloud.authenticated)cloud.queue();return}
 try{
   const doc=await cloud.synchronize(ready)
   if(doc){applyCloud(doc);render()}
   else if(page===8&&ready())render()
   updateSync()
 }catch(e){notice=e.message;updateSync()}
}
root.addEventListener('retry-cloud',syncNow)
// 删除成功前必须先持久化本机回收副本。
async function removeEntry(kind,index){
 const entry=data[kind][index]
 if(!entry||pending)return
 const names={tasks:'待办',notes:'笔记',reports:'晨报快照',releases:'项目版本'}
 const report=kind==='reports'
 const label=report?index+' 晨报':kind==='releases'?entry.project+' · '+entry.version:entry.title
 const effect=report?'将恢复按工作待办自动汇总，不会删除待办。':kind==='releases'?'版本内的变更明细将一并移入回收站。':'将移入本机回收站。'
 if(!await confirmDelete(names[kind],`「${label}」${effect}`))return
 if(pending||unsaved||cloud.conflict||data[kind][index]!==entry)return
 root.inert=true
 try{
   await tools.archive(kind,report?{date:index,parts:entry}:entry,label)
 }catch(e){
   root.inert=false
   root.querySelector('main [role=status]').textContent='回收站写入失败，原记录已保留。'+e.message
   return
 }
 if(report)delete data.reports[index]
 else data[kind].splice(index,1)
 if(kind==='releases')releases.leave()
 await writer?.discard()
 edit=null
 await save();render()
}
const tools=createWorkspace({data,cloud,esc,validate:validateBackup,context:()=>({name:current,remote}),
 async replace(doc){
   if(pending||cloud.conflict)throw Error('请先处理待完成的更改')
   applyCloud(structuredClone(doc))
   const ok=await save();render()
   if(!ok)throw Error(notice)
 },
 go(kind,index,search){
   const from=origin(search)
   if(kind==='sync')return syncNow()
   if(kind==='account')page=8
   else if(kind==='releases'){page=7;releases.open(Number(index))}
   else if(kind==='reports'){page=2;day=index;return startEdit('report',undefined,from)}
   else{
     page=kind==='tasks'?1:3
     if(kind==='tasks'&&index!=null)day=data[kind][index].date
     return startEdit(kind==='tasks'?'task':'note',index,from)
   }
   render()
 }
})
// 快捷键只在业务窗口内触发，避免覆盖正在编辑的草稿。
window.addEventListener('keydown',event=>{
 if(!current||root.classList.contains('auth')||tools.open||document.querySelector(".holiday-calendar[open]")||confirming||root.inert||pending||unsaved||cloud.conflict||!event.ctrlKey)return
 const k=event.key.toLowerCase()
 if(!['k','t','n',','].includes(k)&&!(k==='s'&&event.shiftKey))return
 event.preventDefault()
 if(edit||releases.editing||changed())return
 if(k==='k'||k===',')return tools.show(k==='k'?'find':'settings')
 if(k==='s')return syncNow()
 const from=origin()
 page=k==='t'?1:3;if(k==='t')day=key()
 startEdit(k==='t'?'task':'note',undefined,from)
})
cloud.start(boot,enter)
})()
