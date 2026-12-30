const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const sync=require('../sync.js')
const task=(id,title)=>({id,title,date:'2026-12-29',cat:0})
const empty=()=>sync.normalize()
const clone=structuredClone

test('两台设备分别新建相同的项目版本时只保留一个版本',()=>{
  const a=empty(),b=empty()
  a.releases.push({id:'a',project:'项目甲',version:'1.0',changes:[['web','本机']]})
  b.releases.push({id:'b',project:'项目甲',version:'1.0',changes:[['web','云端']]})
  const merged=sync.merge(empty(),a,b)
  assert.equal(merged.conflicts.length,1)
  assert.deepEqual(sync.apply(merged.doc,merged.conflicts).releases,[{...a.releases[0],id:'b'}])
})

test('富文本图片和附件独立存储，下载后还原正文',async()=>{
  const files=require('../files.js'),cache=[]
  const request=async(path,body)=>{
    if(body){cache.push(body);return {id:String(cache.length).padStart(64,'0')}}
    return cache[Number(path.slice(6))-1]
  }
  const note={html:'<p>正文</p><img src="data:image/png;base64,YQ==" alt="图片">',
    attachments:[{name:'说明.txt',content:'data:application/octet-stream;base64,Yg=='}]}
  const batch={changes:[{kind:'notes',key:'a',value:note}]}
  const saved=await files.transfer(batch,request,true)
  assert.equal(cache.length,2)
  assert.ok(!JSON.stringify(saved).includes('base64'))
  assert.deepEqual(await files.transfer(saved,request),batch)
})

test('全业务变更可拼回原文，删除会传递空值',()=>{
  const base=empty()
  base.tasks=[task('old','旧任务')]
  const next=empty()
  next.notes=[{...task('new','日志'),html:'<pre>return 1</pre>'}]
  next.releases=[{id:'release',project:'项目甲',version:'v1',changes:[['web','更新']]}]
  next.reports['2026-12-29']=['Y','T']
  next.avatar='data:image/jpeg;base64,YQ=='
  const delta=sync.diff(base,next)
  assert.equal(delta.length,5)
  assert.ok(delta.some(c=>c.key==='old'&&c.value===null))
  assert.deepEqual(sync.apply(base,delta),next)
})
test('同条修改冲突，其他条目继续保留，重复应答幂等',()=>{
  const base=empty()
  base.tasks=[task('a','原文'),task('b','第二条')]
  const local=clone(base),server=clone(base)
  local.tasks[0].title='本机修改'
  local.tasks[1].title='不同记录'
  server.tasks.shift()
  server.notes.push(task('c','其他设备'))
  const merged=sync.merge(base,local,server)
  assert.equal(merged.conflicts.length,1)
  assert.equal(merged.doc.tasks[0].title,'不同记录')
  assert.equal(sync.apply(merged.doc,merged.conflicts).notes[0].title,'其他设备')
  assert.equal(sync.merge(base,local,local).changes.length,0)
})
test('重复 ID 禁止进入同步队列',()=>{
  const d=empty()
  d.tasks=[task('one','重复'),task('one','重复')]
  assert.throws(()=>sync.normalize(d))
})

// 模拟同一账号的持久缓存和远端服务，重建客户端模拟应用重启。
function fixture(){
  const db=new Map()
  let revision=0,server=empty(),offline=false
  const localStorage={getItem:()=>null,setItem(){},removeItem(){}}
  async function fetch(url,{body}){
    if(offline)throw Error('网络离线')
    let result
    if(url==='/api/session')result={email:'test@example.org'}
    else if(body){
      const batch=JSON.parse(body)
      assert.equal(batch.revision,revision)
      server=sync.apply(server,batch.changes)
      result={revision:++revision}
    }else result={revision,data:clone(server),changes:[]}
    return {ok:true,json:async()=>result}
  }
  async function openProfiles(){
    return {read:async name=>clone(db.get(name)),close(){},
      stage:async(name,data,id)=>{
        assert.equal(db.get(name)?.data?.id??null,id)
        db.set(name,{data:clone(data)})
      }}
  }
  async function boot(){
    const context=vm.createContext({location:{protocol:'https:',origin:'https://demo'},window:{addEventListener(){}},
      crypto,AbortSignal,fetch,openProfiles,localStorage,structuredClone:clone,VSync:sync,VFiles:require('../files.js'),setTimeout(){},clearTimeout(){}})
    const code=fs.readFileSync(path.join(__dirname,'../account.js'),'utf8')
    const factory=vm.runInContext(code+'; accountClient',context)
    const client=factory({classList:{remove(){}}})
    let doc
    await client.start(()=>{},row=>{doc=row.data})
    return {client,doc}
  }
  return {boot,network:value=>{offline=!value},get server(){return server},
    update:fn=>{fn(server);revision++}}
}
test('离线连续写入、重启恢复、异端新增自动合并',async()=>{
  const f=fixture(),a=await f.boot()
  f.network(false)
  a.doc.tasks.push(task('a','一'))
  await a.client.upload(a.doc)
  await a.client.synchronize()
  a.doc.tasks[0].title='二'
  await a.client.upload(a.doc)
  assert.equal(a.client.dirty,true)
  f.update(s=>s.notes.push(task('b','远端笔记')))
  f.network(true)
  const b=await f.boot()
  assert.equal(b.doc.tasks[0].title,'二')
  assert.equal(b.doc.notes[0].title,'远端笔记')
  assert.equal(b.client.dirty,false)
  assert.equal(f.server.tasks.length,1)
})
for(const choice of ['local','server'])test('两端同时修改，按选择保留冲突项 '+choice,async()=>{
  const f=fixture()
  f.update(s=>s.tasks.push(task('a','原始任务')))
  const a=await f.boot()
  a.doc.tasks[0].title='本机'
  a.doc.notes.push(task('other','新增笔记'))
  await a.client.upload(a.doc)
  f.update(s=>s.tasks[0].title='云端')
  await a.client.synchronize()
  assert.ok(a.client.conflict)
  await a.client.resolve(choice)
  await a.client.synchronize()
  assert.equal(f.server.tasks[0].title,choice==='local'?'本机':'云端')
  assert.equal(f.server.notes[0].title,'新增笔记')
})

test('旧笔记加星和取消收藏均能增量同步，正文与日期不变',()=>{
  let base=empty()
  base.notes=[{...task('old','旧笔记'),html:'<p>原文</p>'}]
  for(const starred of [true,false]){
    const next=clone(base)
    next.notes[0].starred=starred
    const changes=sync.diff(base,next)
    assert.equal(changes.length,1)
    base=sync.apply(base,changes)
    assert.deepEqual(base,next)
  }
})
