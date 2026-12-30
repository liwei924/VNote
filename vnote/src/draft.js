// 草稿与正式笔记隔离，按服务地址、账号和记录标识分区。串行写入并检查旧版本，避免覆盖另一窗口。
const space='vnote.writer.drafts'
let queue=Promise.resolve()
export function watchDraft({form,key,files,changed,html,restore,confirmDelete,listen}){
 const status=form.querySelector('.draftStatus')
 let id=null,timer,stopped=false,blocked=false
 const say=s=>status.textContent=s
 function enqueue(fn){
   queue=queue.then(fn).catch(e=>{
     blocked=true
     say('草稿存储失败，请手动保存')
     console.error('草稿读写失败',e.message)
   })
   return queue
 }
 function write(value){
   clearTimeout(timer)
   return enqueue(async()=>{
     if(blocked||!value&&!id)return
     const store=await openProfiles(space)
     await store.stage(key,value,id)
     id=value?.id??null
     if(!timer)say(value?'本机草稿已保存':'')
   })
 }
 function flush(){
   clearTimeout(timer);timer=null
   if(stopped||blocked)return
   if(!changed())return write(null)
   const f=new FormData(form)
   return write({id:crypto.randomUUID(),title:f.get('title'),starred:f.has('starred'),cat:f.get('cat'),html:html(),files:files.slice()})
 }
 function schedule(){
   if(stopped||blocked)return
   clearTimeout(timer)
   say('待保存草稿…')
   timer=setTimeout(flush,900)
 }
 function stop(){stopped=true;clearTimeout(timer)}
 function discard(){stop();return write(null)}
 enqueue(async()=>{
   const store=await openProfiles(space)
   let data
   try{data=(await store.read(key))?.data}finally{store.close()}
   if(!data||stopped)return
   id=data.id
   if(!VFiles.valid(data.files)||typeof data.html!=='string')throw Error('草稿数据异常')
   blocked=true;clearTimeout(timer)
   const d=document.createElement('dialog')
   d.className='vn-tools vn-leave'
   d.innerHTML='<header><h2>发现未提交的本机草稿</h2></header><p></p><div class="tool-bar"><button>删除草稿</button><button class="primary" autofocus>恢复草稿</button></div>'
   d.querySelector('p').textContent=(data.title||'未命名')+'。恢复会替换当前编辑内容，手动保存后才会同步。'
   d.oncancel=e=>e.preventDefault()
   document.body.append(d);d.showModal()
   d.querySelector('.primary').onclick=()=>{
     d.close();d.remove()
     for(const k of ['title','cat'])form.elements.namedItem(k).value=data[k]
     if(typeof data.starred==='boolean')form.elements.namedItem('starred').checked=data.starred
     files.splice(0,files.length,...data.files)
     form.dispatchEvent(new Event('refreshfiles'))
     restore(data.html)
     blocked=false;say('已恢复本机草稿')
   }
   d.querySelector('button').onclick=async()=>{
     if(!await confirmDelete('草稿','删除本机草稿后无法恢复，正式记录不受影响。'))return
     d.close();d.remove();blocked=false;write(null)
   }
 })
 listen(form,'input',e=>{if(e.target.name)schedule()})
 listen(form,'filechange',schedule)
 listen(document,'visibilitychange',()=>{if(document.hidden&&timer)flush()})
 return {schedule,stop,discard}
}
