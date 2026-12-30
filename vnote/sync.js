// 账号内每条记录独立比较，数组顺序不参与冲突判定。
const VSync=(()=>{
  const arrays=['tasks','notes','releases']
  function normalize(doc){
    const out=structuredClone(doc||{tasks:[],notes:[],releases:[],reports:{}})
    for(const kind of arrays){
      const ids=new Set()
      for(const row of out[kind]){
        if(!row.id)row.id=crypto.randomUUID()
        if(typeof row.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(row.id)||ids.has(row.id))throw Error('记录标识重复或格式错误')
        ids.add(row.id)
      }
    }
    out.avatar=out.avatar||''
    return out
  }
  // 晨报以日期作为主键，头像独立于正文同步。
  function index(doc){
    const entries=new Map()
    for(const kind of arrays)for(const value of doc[kind])entries.set(kind+'/'+value.id,{kind,key:value.id,value})
    for(const [key,value] of Object.entries(doc.reports))entries.set('reports/'+key,{kind:'reports',key,value})
    entries.set('settings/avatar',{kind:'settings',key:'avatar',value:doc.avatar||''})
    return entries
  }
  function same(a,b){return JSON.stringify(a)===JSON.stringify(b)}
  function diff(base,doc){
    const before=index(base),after=index(doc),result=[]
    for(const [id,entry] of after)if(!same(before.get(id)?.value,entry.value))result.push(entry)
    for(const [id,entry] of before)if(!after.has(id))result.push({...entry,value:null})
    return result
  }
  // 删除与更新均按键定位，避免索引变化造成误删。
  function apply(doc,changes){
    const rows=index(doc)
    for(const entry of changes){
      const id=entry.kind+'/'+entry.key
      if(entry.value==null)rows.delete(id)
      else rows.set(id,entry)
    }
    const out={tasks:[],notes:[],releases:[],reports:{},avatar:''}
    for(const {kind,key,value} of rows.values()){
      if(arrays.includes(kind))out[kind].push(value)
      else if(kind==='reports'&&/^\d{4}-\d{2}-\d{2}$/.test(key))out.reports[key]=value
      else if(kind==='settings'&&key==='avatar')out.avatar=value
      else throw Error('未知的同步类型')
    }
    return normalize(out)
  }
  // 同一条目被双方改成不同内容时交由用户处理；重复提交视为已同步。
  function merge(base,local,server){
    const incoming=index(server),before=index(base),changes=[],conflicts=[]
    const releases=new Map(server.releases.map(r=>[JSON.stringify([r.project,r.version]),r]))
    for(const change of diff(base,local)){
      const id=change.kind+'/'+change.key,remote=incoming.get(id)?.value??null
      if(same(remote,change.value))continue
      // 两台设备独立新建同一项目版本会得到不同 ID，合并时沿用云端 ID。
      if(change.kind==='releases'&&change.value&&!before.has(id)){
        const other=releases.get(JSON.stringify([change.value.project,change.value.version]))
        if(other&&other.id!==change.key&&!before.has('releases/'+other.id)){
          const value={...change.value,id:other.id}
          if(!same(other,value))conflicts.push({...change,key:other.id,value})
          continue
        }
      }
      if(!same(remote,before.get(id)?.value??null))conflicts.push(change)
      else changes.push(change)
    }
    return {changes,conflicts,doc:apply(server,changes)}
  }
  return {normalize,diff,apply,merge}
})()
if(typeof module!=='undefined')module.exports=VSync
