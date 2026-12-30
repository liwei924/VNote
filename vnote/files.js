// 本机副本始终保存原文件，跨设备同步时只传递私有对象引用。
const VFiles=(()=>{
  const limit=8*1024*1024
  const image=/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/
  const file=/^data:application\/octet-stream;base64,[a-zA-Z0-9+/=]+$/
  const reference=/^vnote-file:([0-9a-f]{64})$/
  // 编辑器限制单条笔记附件总量，拒绝未验证的下载链接。
  function valid(files){
    return files==null||Array.isArray(files)&&files.every(f=>typeof f?.name==='string'&&typeof f.content==='string'&&file.test(f.content))
  }
  function bind(root,note,esc,confirmDelete){
    const list=structuredClone(note?.attachments||[])
    const box=root.querySelector('.writer')
    box.insertAdjacentHTML('beforeend','<div class="file-list"></div><label class="pick-file">＋ 添加附件 · 单个最多 8 MiB<input type="file" hidden></label>')
    const input=box.querySelector('.pick-file input'),area=box.querySelector('.file-list')
    const form=box.closest('form')
    form.addEventListener('refreshfiles',()=>render(false))
    function render(notify=true){
      if(notify)form.dispatchEvent(new Event('filechange'))
      area.innerHTML=list.map((f,i)=>'<div class="row"><button type="button" data-attachment="'+i+'">'+esc(f.name)+'</button><button class="end" type="button" data-remove="'+i+'">移除</button></div>').join('')
    }
    area.onclick=async e=>{
      const {attachment,remove}=e.target.dataset
      if(attachment!=null){
        const f=list[Number(attachment)]
        if(!file.test(f.content))return
        const a=document.createElement('a');a.download=f.name;a.href=f.content;a.click()
      }
      if(remove!=null&&await confirmDelete('附件','将从记录中移除「'+list[remove].name+'」，保存记录后生效。')){
        list.splice(Number(remove),1);render()
      }
    }
    input.onchange=async e=>{
      e.stopPropagation()
      const f=input.files[0];if(!f)return
      const submit=box.closest('form').querySelector('button.solid')
      submit.disabled=true
      try{
        if(!f.size||f.size>limit)throw Error('请选择 1 字节到 8 MiB 的文件')
        const bytes=new Uint8Array(await f.arrayBuffer())
        let text=''
        for(let i=0;i<bytes.length;i+=32768)text+=String.fromCharCode(...bytes.subarray(i,i+32768))
        list.push({name:f.name,content:'data:application/octet-stream;base64,'+btoa(text)})
        render()
      }catch(err){box.querySelector('[role=alert]').textContent=err.message}
      finally{submit.disabled=false;input.value=''}
    }
    render(false)
    return list
  }
  // 图片和普通附件均由认证接口上传，响应不允许携带任意 URL。
  async function convert(note,request,upload){
    const copy=structuredClone(note)
    const swap=async (src,pattern)=>{
      if(upload&&pattern.test(src)){
        const {id}=await request('files',{content:src})
        if(!reference.test('vnote-file:'+id))throw Error('附件上传失败')
        return 'vnote-file:'+id
      }
      if(!upload&&reference.test(src)){
        const {content}=await request('files/'+src.slice(11))
        if(!pattern.test(content))throw Error('附件类型不匹配')
        return content
      }
      return src
    }
    if(copy.html){
      const matches=[...copy.html.matchAll(/<img\b[^>]*?\bsrc="([^"]+)"/gi)]
      for(const [tag,src] of matches){
        const value=await swap(src,image)
        if(value!==src)copy.html=copy.html.replace(tag,()=>tag.replace(src,()=>value))
      }
    }
    for(const f of copy.attachments||[])f.content=await swap(f.content,file)
    return copy
  }
  // 支持首份全量数据和游标后的增量数据。
  async function transfer(batch,request,upload=false){
    const copy=structuredClone(batch)
    if(copy.data?.notes)for(const [i,row] of copy.data.notes.entries())copy.data.notes[i]=await convert(row,request,upload)
    for(const c of copy.changes||[])if(c.kind==='notes'&&c.value)c.value=await convert(c.value,request,upload)
    return copy
  }
  return {bind,valid,transfer}
})()
if(typeof module!=='undefined')module.exports=VFiles
