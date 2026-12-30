// 本机账号使用独立的 IndexedDB 记录，图片随笔记一起原子提交。
async function openProfiles(database='vnote.local.profiles'){
  // 桌面应用只访问当前系统用户的 SQLite，浏览器继续沿用 IndexedDB。
  const invoke=window.__TAURI__?.core.invoke
  if(invoke){
    const run=(op,name='',data=null,expected=null)=>invoke('profile',{space:database,op,name,data,expected})
      .catch(message=>{throw Error(String(message))})
    return {names:()=>run('names'),read:name=>run('read',name),add:(name,data)=>run('add',name,data),
      write:(name,revision,data)=>run('write',name,data,revision),
      stage:(name,data,expected)=>run('stage',name,data,expected),close(){}}
  }
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(database,1)
    req.onupgradeneeded=()=>req.result.createObjectStore('profiles',{keyPath:'name'})
    req.onerror=()=>reject(req.error)
    req.onblocked=()=>reject(Error('请关闭其他 VNote 窗口后重试'))
    req.onsuccess=()=>resolve(req.result)
  })
  db.onversionchange=()=>db.close()
  // 等事务提交后才报告成功，避免把请求成功当成落盘成功。
  function transact(mode,run){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('profiles',mode)
      let result,conflict=false
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject(conflict?Error('其他窗口已更新该账号，请先保留草稿并刷新页面'):tx.error||Error('本机存储失败'))
      run(tx.objectStore('profiles'),value=>{result=value},()=>{conflict=true;tx.abort()})
    })
  }
  // 获取账号名称列表，不读取其他账号正文。
  function names(){
    return transact('readonly',(store,done)=>{
      const req=store.getAllKeys()
      req.onsuccess=()=>done(req.result)
    })
  }
  // 切换时从磁盘读取最新版本。
  function read(name){
    return transact('readonly',(store,done)=>{
      const req=store.get(name)
      req.onsuccess=()=>done(req.result)
    })
  }
  // 新账号只允许新增，同名或并发创建不会覆盖原账号。
  function add(name,data){
    return transact('readwrite',(store,done)=>{
      const row={name,data,revision:1}
      store.add(row);done(row)
    })
  }
  // 同一账号跨窗口修改时检查版本，防止旧页面覆盖新记录。
  function write(name,revision,data){
    return transact('readwrite',(store,done,conflict)=>{
      const req=store.get(name)
      req.onsuccess=()=>{
        if(req.result?.revision!==revision)return conflict()
        const row={name,data,revision:revision+1}
        store.put(row);done(row.revision)
      }
    })
  }
  // 待上传副本单独存储，事务提交后关闭临时连接。
  async function stage(name,data,expected){
    try{
      return await transact('readwrite',(store,done,conflict)=>{
        const req=store.get(name)
        req.onsuccess=()=>{
          if((req.result?.data.id??null)!==expected)return conflict()
          if(data)store.put({name,data})
          else store.delete(name)
          done(true)
        }
      })
    }finally{db.close()}
  }
  return {names,read,add,write,stage,close:()=>db.close()}
}
