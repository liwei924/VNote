// 桌面辅助功能独立于业务编辑器，弹窗关闭后保留当前页面。
function createWorkspace({data,cloud,esc,context,go,replace,validate}){
 const native=window.__TAURI__?.core.invoke
 const dialog=document.createElement('dialog')
 dialog.className='vn-tools'
 document.body.append(dialog)
 let history,active='',items=[],query=''
 const kinds={tasks:'待办',notes:'笔记',reports:'晨报',releases:'发版'}
 const titles={find:'全文搜索',history:'回收站',backup:'备份与恢复',sync:'同步中心',settings:'偏好设置'}
 const command=(id,title,primary=false)=>'<button type="button" data-action="'+id+'" class="'+(primary?'primary':'')+'">'+esc(title)+'</button>'
 const row=(title,detail,action)=>'<div class="tool-row"><div><strong>'+esc(title)+'</strong><small>'+esc(detail)+'</small></div>'+action+'</div>'
 const stamp=t=>new Date(t).toLocaleString('zh-CN',{hour12:false})
 const alert=msg=>{const target=dialog.querySelector('[role=status]');if(target)target.textContent=msg}
 // 每个账号在当前设备独立保存回收站和备份，不上传已删除正文。
 async function read(){
   const user=context()
   const key=JSON.stringify([user.remote?cloud.origin:null,user.name])
   const db=await openProfiles('vnote.history')
   try{return {key,...(await db.read(key))}}finally{db.close()}
 }
 async function write(record,value){
   const db=await openProfiles('vnote.history')
   try{
     if(record.revision)await db.write(record.key,record.revision,value)
     else await db.add(record.key,value)
   }finally{db.close()}
 }
 async function archive(kind,value,label){
   const record=await read()
   const all=record.data||{trash:[],backups:[]}
   const target=kind==='snapshot'?all.backups:all.trash
   target.unshift({kind,value:structuredClone(value),label,time:Date.now()})
   target.length=Math.min(target.length,kind==='snapshot'?5:30)
   await write(record,all)
 }
 // 搜索仅遍历可见文本与文件名，忽略大段图片编码。
 function find(){
   items=[]
   const terms=query.trim().toLowerCase().split(/\s+/)
   for(const kind of Object.keys(kinds))for(const [key,v] of Object.entries(data[kind])){
     const title=v.title||v.project&&v.project+' · '+v.version||key
     const text=[title,v.date,v.memo,v.body,v.impact,v.attention,...(v.changes||[]).flat(),
       ...(v.attachments||[]).map(f=>f.name),...(kind==='reports'?v:[])].filter(Boolean).join(' ')
     if(terms.every(q=>text.toLowerCase().includes(q)))items.push({kind,key,title,text})
   }
   dialog.querySelector('.tool-list').innerHTML=items.slice(0,100).map((item,i)=>row(item.title,
     kinds[item.kind]+' · '+item.text.slice(0,110),command('open:'+i,'打开'))).join('')||'<p>没有匹配的内容</p>'
   alert(items.length+' 条结果'+(items.length>100?'，显示前 100 条':''))
 }
 function settings(){
   return '<p>快捷键仅在微记窗口内生效</p>'+row('全文搜索','Ctrl + K','')+row('新建待办 / 新建笔记','Ctrl + T / Ctrl + N','')+
    row('立即同步 / 偏好设置','Ctrl + Shift + S / Ctrl + ,','')+
    row('界面主题','跟随系统或指定浅色、深色','<select aria-label="主题"><option value="normal">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select>')+
    (native?row('关闭后留在托盘','可从托盘菜单退出','<input type="checkbox" data-pref="tray">')+row('登录 Windows 时启动','只影响当前系统用户','<input type="checkbox" data-pref="startup">'):'')+
    '<p>VNote 微记 · 1.2.2</p>'
 }
 function theme(){
   const value=localStorage.getItem('vnote.theme')||'normal'
   document.documentElement.style.colorScheme=value==='normal'?'light dark':value
   return value
 }
 theme()
 if(native&&localStorage.getItem('vnote.tray')==='true')native('preferences',{tray:true,startup:null}).catch(()=>localStorage.removeItem('vnote.tray'))
 async function show(mode,previous){
   if(!titles[mode])return
   active=mode
   dialog.innerHTML='<header><h2>'+titles[mode]+'</h2>'+command('close','关闭')+'</header><div class="tool-body"></div><p role="status"></p>'
   if(!dialog.open)dialog.showModal()
   const body=dialog.querySelector('.tool-body')
   if(mode==='find'){
     query=previous?.query??''
     body.innerHTML='<input type="search" aria-label="全文搜索" placeholder="搜索标题、正文、备注、模块、附件名…"><div class="tool-list"></div>'
     const search=body.querySelector('input')
     search.value=query
     search.oninput=()=>{query=search.value;find()};find();search.focus()
     body.querySelector('.tool-list').scrollTop=previous?.scroll??0
   }else if(mode==='settings'){
     body.innerHTML=settings()
     const select=body.querySelector('select');select.value=theme()
     select.onchange=()=>{localStorage.setItem('vnote.theme',select.value);theme()}
     if(native){
       const prefs=await native('preferences',{tray:null,startup:null})
       for(const input of body.querySelectorAll('[data-pref]')){
         const key=input.dataset.pref
         input.checked=prefs[key]
         input.onchange=async()=>{
           try{await native('preferences',{tray:null,startup:null,[key]:input.checked})
             if(key==='tray')localStorage.setItem('vnote.tray',String(input.checked))
           }catch(e){input.checked=!input.checked;alert(String(e))}
         }
       }
     }
   }else if(mode==='sync'){
     const user=context()
     if(!user.remote){body.innerHTML='<p>本机账号仅在当前设备保存。请在账号设置中登录邮箱账号后开启同步。</p>'+command('account','账号设置',true);return}
     body.innerHTML=row(user.name,cloud.state(),command('refresh','立即同步',true))+row('服务端',cloud.origin+' · 版本 '+cloud.version,'')+'<h3>已登录设备</h3>'
     if(!cloud.authenticated){alert('当前离线，重新登录后可查看设备');return}
     const list=await cloud.request('devices')
     for(const d of list)body.insertAdjacentHTML('beforeend',row(d.name+(d.current?' · 本机':''),'最近活动 '+stamp(d.lastSeen),d.current?'':command('revoke:'+d.id,'下线')))
   }else{
     history=await read()
     if(mode==='backup')body.innerHTML='<p>保留最近 5 个本机还原点。恢复前先自动保存当前资料。导出的 JSON 包含图片和附件，请妥善保管。</p><div class="tool-bar">'+command('point','创建还原点',true)+command('download','导出 JSON')+command('import','从文件恢复')+'<input type="file" accept=".json" hidden></div>'
     else body.innerHTML='<p>仅保留此设备当前账号最近删除的 30 条记录。</p>'
     const list=(mode==='backup'?history.data?.backups:history.data?.trash)||[]
     body.insertAdjacentHTML('beforeend',list.map((x,i)=>row(x.label,(kinds[x.kind]||'完整备份')+' · '+stamp(x.time),command('restore:'+i,'恢复')+command('remove:'+i,'移除'))).join('')||'<p>暂无内容</p>')
     const picker=body.querySelector('input')
     if(picker)picker.onchange=async()=>{
       try{
         const f=picker.files[0];if(!f)return
         if(f.size>128*1024*1024)throw Error('备份文件超过 128 MiB')
         const doc=validate(JSON.parse(await f.text()))
         if(confirm('将替换当前账号资料，并保留一个还原点。继续吗？'))await restore(doc)
       }catch(e){alert(e.message)}finally{picker.value=''}
     }
   }
 }
 async function restore(doc){
   await archive('snapshot',data,'恢复前自动备份')
   await replace(doc)
   dialog.close()
 }
 // 先提交业务数据，再移除回收站条目。失败时仍可从原副本恢复。
 async function act(action,button){
   const [op,id]=action.split(':')
   if(op==='close')return dialog.close()
   if(op==='open'){
     const search={query,scroll:dialog.querySelector('.tool-list').scrollTop}
     dialog.close();return go(items[id].kind,items[id].key,search)
   }
   if(op==='account'){dialog.close();return go('account')}
   if(op==='download')return cloud.download(data)
   if(op==='import')return dialog.querySelector('input[type=file]').click()
   if(op==='point'){await archive('snapshot',data,'手动备份');return show(active)}
   if(op==='refresh'){dialog.close();await go('sync');if(!cloud.conflict)await show('sync');return}
   if(['restore','remove','revoke'].includes(op)){
     if(!button.dataset.confirm){button.dataset.confirm='1';button.textContent='点击确认';return}
     if(op==='revoke'){await cloud.request('devices/revoke',{id});return show(active)}
     const list=active==='backup'?history.data.backups:history.data.trash
     const entry=list[id]
     if(op==='restore'){
       if(entry.kind==='snapshot')return restore(validate(structuredClone(entry.value)))
       const doc=structuredClone(data),value=structuredClone(entry.value)
       if(entry.kind==='releases'&&doc.releases.some(r=>r.project===value.project&&r.version===value.version))throw Error('项目版本已存在，请先修改现有版本号')
       // 晨报以日期为键，恢复时不得覆盖同一天新保存的快照。
       if(entry.kind==='reports'){
         if(doc.reports[value.date])throw Error('该日已有晨报快照，请先处理现有快照')
         doc.reports[value.date]=value.parts
       }else{
         if(!value.id||doc[entry.kind].some(v=>v.id===value.id))value.id=crypto.randomUUID()
         doc[entry.kind].unshift(value)
       }
       await replace(doc)
     }
     list.splice(Number(id),1);await write(history,history.data);await show(active)
   }
 }
 dialog.onclick=async e=>{
   const button=e.target.closest('[data-action]');if(!button||dialog.inert)return
   if(button.dataset.action==='import'){dialog.querySelector('input[type=file]').click();return}
   button.disabled=true
   try{await act(button.dataset.action,button)}catch(e){alert(e.message||String(e))}finally{button.disabled=false}
 }
 return {archive,show:(mode,previous)=>show(mode,previous).catch(e=>alert(e.message||String(e))),get open(){return dialog.open}}
}
