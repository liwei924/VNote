// 本机账号和已验证的邮箱账号分开管理。服务端只接受同源请求。
function accountClient(root,esc,btn){
  let staged=null,email='',version=0,busy=false,dirty=false,conflict=false,timer
  const native=window.__TAURI__?.core.invoke
  const hosted=!!native||location.protocol!=='file:'
  const origin=native?localStorage.getItem('vnote.server')||'':location.origin
  const space=native?'vnote.pending@'+origin:'vnote.cloud.pending'
  const last='vnote.last@'+origin
  let base=VSync.normalize(),draft,reason='',authenticated=false,resolution=null
  // 保存前由桌面主进程校验，和后续请求使用相同规则。
  function configure(){
    root.classList.add('auth')
    root.innerHTML='<div class="gate"><img src="vnote.svg" width="52" alt=""><h1>VNote 微记</h1><form><h2>连接服务端</h2><label>服务器地址<input type="url" required placeholder="https://notes.example.com" value="'+esc(origin)+'"></label><small role="status">支持 HTTPS，也可用本机或局域网 HTTP 地址，如 http://192.168.1.10:8160。HTTP 未加密，仅限可信网络。</small><button class="solid">保存并连接</button></form><button class="offline">返回</button></div>'
    root.querySelector('.offline').onclick=()=>location.reload()
    root.querySelector('form').onsubmit=async e=>{
      e.preventDefault();e.stopPropagation()
      try{
        const address=await native('validate_server',{origin:e.target.querySelector('input').value.trim()})
        localStorage.setItem('vnote.server',address);location.reload()
      }catch(error){root.querySelector('[role=status]').textContent=String(error)}
    }
  }
  // 统一处理网络故障、验证码错误及版本冲突。
  async function request(path,body,method=body?'POST':'GET'){
    if(native){
      let reply
      try{reply=await native('api',{origin,path,method,account:email,body:body??null})}
      catch(message){throw Error(String(message))}
      if(reply.status<200||reply.status>=300)throw Object.assign(Error(reply.data.message||'请求失败'),{status:reply.status})
      return reply.data
    }
    const res=await fetch('/api/'+path,{method,credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json','X-VNote':'1','X-VNote-Account':email},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)})
    const result=await res.json().catch(()=>({}))
    if(!res.ok){
      const e=Error(result.message||(res.status===413?'单次备份不能超过 16 MB':'请求失败，请检查服务状态'))
      e.status=res.status;throw e
    }
    return result
  }
  // 默认头像使用账号首字和稳定的灰阶底色，无需访问第三方服务。
  function avatar(name,src,size=32){
    const initial=Array.from(name)[0]?.toUpperCase()||'V'
    const shade=28+Array.from(name).reduce((n,c)=>n+c.codePointAt(0),0)%67
    const image=/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src||'')?'<img src="'+esc(src)+'" alt="自定义头像">':esc(initial)
    return `<span class="portrait" style="--size:${size}px;--shade:rgb(${shade},${shade},${shade})">${image}</span>`
  }
  // 登录注册表单独立处理，离线账号入口始终保留。
  function auth(local,enter,register=false,address='',message=''){
    root.classList.add('auth')
    root.innerHTML=`<div class="gate"><img src="vnote.svg" alt="" width="52"><h1>VNote <small>微记</small></h1>
    <form><h2>${register?'注册邮箱账号':'登录 VNote'}</h2>
    <label>邮箱<input type="email" name="email" autocomplete="email" placeholder="name@example.com" required maxlength="254" value="${esc(address)}"></label>
    ${register?'<label>邮箱验证码<div class="otp"><input name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" required maxlength="6" placeholder="6 位数字"><button type="button" class="outline send">发送验证码</button></div></label>':''}
    <label>密码<input type="password" name="password" minlength="8" maxlength="128" autocomplete="${register?'new-password':'current-password'}" placeholder="至少 8 位" required></label>
    <small role="status">${esc(message)}</small>
    <button class="solid">${register?'验证并注册':'登录'}</button>
    <button type="button" class="link toggle">${register?'已有账号，去登录':'使用邮箱注册'}</button></form>
    <button class="offline" type="button">使用本机账号</button></div>`
    if(native){
      root.querySelector('.gate').insertAdjacentHTML('beforeend','<button type="button" class="link server"></button>')
      const server=root.querySelector('.server')
      server.textContent=origin||'设置服务器地址';server.onclick=configure
      const remembered=localStorage.getItem(last)
      if(remembered){
        const reopen=document.createElement('button')
        reopen.className='link';reopen.textContent='离线打开 · '+remembered
        reopen.onclick=()=>connect(remembered,enter,true).catch(e=>root.querySelector('[role=status]').textContent=e.message)
        server.before(reopen)
      }
    }
    const f=root.querySelector('form'),status=f.querySelector('[role=status]'),send=f.querySelector('.send')
    root.querySelector('.offline').onclick=()=>{root.classList.remove('auth');local()}
    f.querySelector('.toggle').onclick=()=>auth(local,enter,!register,f.elements.email.value)
    if(send)send.onclick=async()=>{
      if(!f.elements.email.reportValidity())return
      send.disabled=true;status.textContent='发送中…'
      try{
        status.textContent=(await request('code',{email:f.elements.email.value.trim()})).message
        let left=60
        const clock=setInterval(()=>{
          if(!send.isConnected||--left<=0){clearInterval(clock);send.disabled=false;send.textContent='重新发送'}
          else send.textContent=left+' 秒'
        },1000)
      }catch(e){status.textContent=e.message;send.disabled=false}
    }
    f.onsubmit=async e=>{
      e.preventDefault();e.stopPropagation()
      root.inert=true
      try{
        const result=await request(register?'register':'login',Object.fromEntries(new FormData(f)))
        await connect(result.email,enter)
      }catch(err){status.textContent=err.message}
      finally{root.inert=false}
    }
  }
  // 恢复会话时不把本机账号列表发送给服务端。
  async function start(local,enter,manual=false){
    if(!hosted||native&&!origin){local();return}
    try{
      if(!manual){
        const session=await request('session')
        if(session.email)return await connect(session.email,enter)
      }
      auth(local,enter)
    }catch(e){auth(local,enter,false,'','连接失败，'+e.message)}
  }
  // 本机缓存保存同步基线和待提交副本，网络恢复后可以进行三方合并。
  async function checkpoint(doc,original,revision,pending){
    const id=crypto.randomUUID(),cache=await openProfiles(space)
    await cache.stage(email,{id,base:revision,original,doc,pending},staged)
    staged=id;draft=doc;base=original;version=revision;dirty=pending
  }
  async function connect(name,enter,offline=false){
    email=name
    const cache=await openProfiles(space)
    const waiting=(await cache.read(email))?.data
    cache.close();staged=waiting?.id??null
    if(offline&&!waiting)throw Error('没有可用的离线副本')
    authenticated=!offline;conflict=false;reason='';resolution=null
    if(waiting?.original){
      base=waiting.original;draft=waiting.doc;version=waiting.base;dirty=!!waiting.pending
      if(!offline)await synchronize()
    }else{
      const snapshot=await VFiles.transfer(await request('sync'),request)
      const original=VSync.normalize(snapshot.data)
      // 旧版待上传快照没有基线，版本不同则保留草稿等待人工选择。
      if(waiting){
        draft=VSync.normalize(waiting.doc);dirty=true;version=waiting.base
        conflict=version!==snapshot.revision;base=original
        if(conflict)reason='旧版待同步资料存在冲突，请先导出副本'
      }else await checkpoint(original,original,snapshot.revision,false)
    }
    if(native)localStorage.setItem(last,email)
    root.classList.remove('auth')
    enter({name:email,revision:version,data:structuredClone(draft)})
    if(authenticated)queue()
  }
  // 先提交本机事务，网络错误不会阻断后续编辑。
  async function upload(doc){
    if(conflict)throw Error('存在冲突，请先导出本机副本或选择服务端版本')
    const local=VSync.normalize(doc)
    await checkpoint(local,base,version,true)
    for(const kind of ['tasks','notes','releases'])local[kind].forEach((r,i)=>{doc[kind][i].id=r.id})
    if(authenticated)queue(350)
  }
  // 请求成功后再次检查本机队列版本，防止网络响应覆盖刚录入的内容。
  async function synchronize(canApply=()=>true){
    if(busy||conflict||!authenticated)return
    busy=true
    const token=staged
    try{
      const result=await VFiles.transfer(await request('sync?after='+version),request)
      if(staged!==token||!canApply())return
      if(result.revision===version&&!dirty){reason='';return}
      const server=result.data?VSync.normalize(result.data):VSync.apply(base,result.changes)
      const merged=VSync.merge(base,draft,server)
      if(merged.conflicts.length){
        resolution={merged,server,revision:result.revision}
        conflict=true;reason='有 '+merged.conflicts.length+' 条记录在两端同时修改，请先导出本机副本'
        return
      }
      let rev=result.revision
      if(merged.changes.length){
        const batch=await VFiles.transfer({revision:rev,changes:merged.changes},request,true)
        const ack=await request('sync',batch,'PUT')
        rev=ack.revision
      }
      if(staged!==token||!canApply())return
      const changed=VSync.diff(draft,merged.doc).length>0
      // 仅本机提交的极短时间内锁住界面，网络等待不会阻断输入。
      const inert=root.inert
      root.inert=true
      try{await checkpoint(merged.doc,merged.doc,rev,false)}
      finally{root.inert=inert}
      reason=''
      return changed?structuredClone(merged.doc):null
    }catch(e){
      if(e.status===401)authenticated=false
      reason=e.status===401?'登录已过期，请重新登录':e.status===409?'其他设备已提交，稍后重新合并':e.message
    }finally{busy=false;if(authenticated&&!conflict)queue()}
  }
  // 选择只影响冲突项，另一端的无冲突新增始终保留。
  async function resolve(choice){
    if(!resolution||!['local','server'].includes(choice))throw Error('请重新加载冲突')
    const {merged,server,revision}=resolution
    const doc=choice==='local'?VSync.apply(merged.doc,merged.conflicts):merged.doc
    await checkpoint(doc,server,revision,VSync.diff(server,doc).length>0)
    resolution=null;conflict=false;reason='';queue(100)
    return structuredClone(doc)
  }
  function queue(delay=15000){
    clearTimeout(timer)
    timer=setTimeout(()=>root.dispatchEvent(new Event('retry-cloud')),delay)
  }
  window.addEventListener('online',()=>{if(authenticated)queue(150)})
  function state(){
    return reason||(!authenticated?'离线模式 · 重新登录后同步':dirty?'已保存到本机 · 待同步':'已同步至版本 '+version)
  }
  async function logout(){
    if(busy)throw Error('正在同步，请稍后退出')
    if(dirty)throw Error('还有未同步的更改，请先完成同步')
    if(authenticated)await request('logout',{})
    localStorage.removeItem(last)
    await (await openProfiles(space)).stage(email,null,staged)
    location.reload()
  }
  // 显式下载本机副本后再切换到远端版本。
  function download(doc){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(doc)],{type:'application/json'}))
    a.download='VNote-'+Date.now()+'.json';a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
  // 取消冲突保留的待提交快照，下次从服务端读取。
  async function discard(){
    await (await openProfiles(space)).stage(email,null,staged);staged=null
    location.reload()
  }
  // 头像裁剪为居中正方形，重新编码后与账号数据一并保存。
  async function crop(file){
    if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5242880)throw Error('请选择 5 MB 以内的 PNG、JPEG 或 WebP 图片')
    const bmp=await createImageBitmap(file)
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256
    const ctx=canvas.getContext('2d'),n=Math.min(bmp.width,bmp.height)
    ctx.fillStyle='#fff';ctx.fillRect(0,0,256,256)
    ctx.drawImage(bmp,(bmp.width-n)/2,(bmp.height-n)/2,n,n,0,0,256,256);bmp.close()
    return canvas.toDataURL('image/jpeg',.88)
  }
  // 头像与资料操作入口。空账号才能导入旧版，避免误覆盖。
  function panel(name,doc,remote){
    return `<div class="row identity">${avatar(name,doc.avatar,66)}<div><h2>${esc(name)}</h2><small>${remote?'邮箱账号 · '+esc(state()):native?'本机账号 · SQLite':'本机账号 · 仅此浏览器'}</small></div>
    <div class="row end"><input id="avatar-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>${btn('picture','上传头像','outline')}${doc.avatar?btn('reset-photo','恢复默认','link'):''}</div></div>
    <div class="row actions">${btn('backup','导出资料','outline')}
    ${remote?`${!version?btn('import-doc','导入本机资料','outline')+'<input id="doc-file" type="file" accept=".json" hidden>':''}${btn('logout','退出登录','solid end')}`:hosted?btn('signin','登录 / 注册','solid end'):'<a class="end" href="http://127.0.0.1:8160/" target="_blank" rel="noopener">打开服务端登录 / 注册 ↗</a>'}</div>
    ${native&&!remote?btn('server','设置服务器地址','outline'):''}
    ${!hosted?'<small>请先启动 VNote 服务端。当前本机资料不会自动上传。</small>':''}`
  }
  return {start,upload,configure,synchronize,queue,state,logout,resolve,get version(){return version},get origin(){return origin},get resolvable(){return !!resolution},get authenticated(){return authenticated},crop,avatar,panel,download,discard,request,get conflict(){return conflict},get dirty(){return dirty}}
}
