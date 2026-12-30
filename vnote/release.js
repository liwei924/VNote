// 发版工作区与记事本共用存储，独立管理筛选和当前版本。
function createReleases({data,backButton,btn,icon,esc,key,save,render,remove,deleteButton,confirmDelete,confirmLeave}) {
  let returnScroll=0
  let chosen=0, filter='pending', project='', mode='view', copying=''
  // 未提供发版列表的旧账号按空列表初始化。
  if(!Array.isArray(data.releases))data.releases=[]
  const rows=data.releases
  // 仅根据名称选色，使列表、详情和历史版本在筛选或排序后保持一致。
  function tone(name){
    let hash=0
    for(const ch of name.trim().toLowerCase())hash=(hash*33+ch.codePointAt(0))>>>0
    return 'tone-'+(hash%5)
  }
  // 标签与日志使用相同的模块分隔规则，不改变用户录入的原文。
  function splitModules(value){
    return value.split(/[,，、/\s]+/).filter(Boolean)
  }
  // 支持复合模块名，去重后保留首次出现顺序。
  function modules(r){
    return [...new Set(r.changes.flatMap(([m])=>splitModules(m)))]
  }
  // 只拼接可对外展示的字段，不包含内部备注。
  function log(r){
    return [r.project+'项目本周发版内容如下，请相关同事核对 @所有人',
      '1、版本号：'+r.version,'2、主要升级内容：'+(r.changes.length?'':'暂无变更'),
      ...r.changes.map(([m,c],i)=>'    '+(i+1)+'）'+m+'：'+c.replace(/[；;。]+$/,'')+(i===r.changes.length-1?'。':'；')),
      '3、影响范围：'+(r.changes.length?'涉及'+modules(r).join('、')+'，主要影响范围：':'')+(r.impact||'无'),
      '4、注意事项：'+(r.attention||'无')].join('\n')
  }
  // 草稿只存在于表格中，保存时才写入当前版本。新增行放在表头下。
  let lineIndex=-1
  // 保留服务端要求的 [模块, 内容] 结构，独立发布标记与明细同序增删。
  function flags(r){
    return r.changes.map((_,i)=>Array.isArray(r.published)&&r.published[i]===true)
  }
  function statusSelect(done,i){
    const attrs=i===undefined?'name="published" aria-label="本条变更发布状态"':
      `data-publish="${i}" aria-label="变更 ${i+1} 发布状态" ${mode==='line'?'disabled':''}`
    return `<select class="publish" ${attrs}><option value="pending">待发布</option><option value="done" ${done?'selected':''}>已发布</option></select>`
  }
  function publish(i,done){
    const r=rows[chosen]
    if(mode!=='view'||!r?.changes[i])return
    r.published=flags(r)
    r.published[i]=done
    save()
  }
  function line([m,c]=['',''],done=false){
    // 图标按钮共用操作列，提示文字不挤占表格宽度。
    const glyph=path=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
    return `<form class="change">
      <input required aria-label="模块" placeholder="如 etf / web" name="module" value="${esc(m)}">
      <textarea required rows="2" name="content" aria-label="修改内容" placeholder="具体修改内容">${esc(c)}</textarea>
      ${statusSelect(done)}
      <div class="change-actions">
        <button class="solid" type="submit" title="保存变更" aria-label="保存变更">${glyph('M4 12l5 5L20 6')}</button>
        <button type="button" data-do="r-back" title="取消" aria-label="取消">${glyph('M6 6l12 12M18 6L6 18')}</button>
        ${lineIndex<0?'':deleteButton('r-remove','删除变更')}
      </div>
      <small class="warn" role="alert"></small>
    </form>`
  }
  function changeRows(r){
    const editing=mode==='line'
    const published=flags(r)
    const items=r.changes.map(([m,c],i)=>editing&&lineIndex===i?line([m,c],published[i]):
      `<div class="grid"><div class="module-tags">${splitModules(m).map(name=>`<code class="${tone(name)}">${esc(name)}</code>`).join('')}</div><span>${esc(c)}</span>${statusSelect(published[i],i)}<div class="change-actions">${btn('r-line:'+i,icon(7),'link','编辑变更 '+(i+1))}${editing?'':deleteButton('r-remove:'+i,'删除变更 '+(i+1))}</div></div>`)
    if(editing&&lineIndex<0)items.unshift(line())
    return items.join('')||'<p class="no-changes">暂无变更，可点击「添加变更」逐条补充。</p>'
  }
  // 复用已有项目名称，同时允许直接新建项目。
  function editor(r,names){
    return `<form class="releaseForm"><div class="row">${backButton()}<h2>${r?'编辑':'新建'}版本</h2></div>
      <div class="pair"><label>项目<input required name="project" list="projects" placeholder="选择或输入项目名称" value="${esc(r?.project??project)}"></label>
      <datalist id="projects">${names.map(n=>'<option value="'+esc(n)+'"></option>').join('')}</datalist>
      <label>版本号<input required name="version" maxlength="128" placeholder="如 NBSW_20261231_v3.0.7" value="${esc(r?.version||'')}"></label></div>
      <label>主要影响范围<input name="impact" value="${esc(r?.impact||'')}" placeholder="涉及模块自动汇总，可补充影响的业务范围"></label>
      <label>注意事项<textarea rows="2" name="attention">${esc(r?.attention||'')}</textarea></label>
      <label>内部备注（不写入日志）<textarea rows="2" name="memo">${esc(r?.memo||'')}</textarea></label>
      <div class="warn" role="alert"></div><div class="row">${r?btn('r-delete','删除版本','warn'):''}${btn('r-back','取消','end outline')}<button class="solid">保存版本</button></div></form>`
  }
  // 版本详情与日志预览使用同一份变更记录。
  function detail(r){
    if(!r)return '<div class="empty">当前筛选下没有版本</div>'
    if(mode==='log')return `<div class="row"><h2>发版日志预览</h2>${btn('r-back','返回详情','end outline')}${btn('r-copy',icon(8)+'复制日志','solid')}</div>
      <textarea class="log" aria-label="发版日志" readonly rows="15">${esc(log(r))}</textarea><small role="status">${copying||'仅生成文本，不会发送消息或改变发版状态。'}</small>`
    return `<div class="row"><h1 class="${tone(r.project)}">${esc(r.project)}</h1><span class="state ${r.date?'released':''}">${r.date?'已发版':'待发版'}</span>${r.demo?'<small>示例</small>':''}
      ${btn('r-edit',icon(7)+'编辑','end outline')}${btn('r-log',icon(3)+'生成发版日志','solid')}</div>
      <div class="version">${esc(r.version)}</div>
      <div class="row sub"><h2>变更明细</h2><small>${modules(r).length} 个模块 · ${r.changes.length} 项变更</small>${mode==='line'?'':btn('r-add',icon(6)+'添加变更','end outline')}</div>
      <div class="grid tablehead"><span>模块</span><span>具体修改内容</span><span>状态</span><span>操作</span></div>
      ${changeRows(r)}
      <dl>${[['影响范围',r.impact],['注意事项',r.attention],['内部备注',r.memo]].map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v||'无')+'</dd>').join('')}</dl>
      <div class="row bottom"><small>${r.date?'发版日期 · '+esc(r.date):'仅更新记录，不执行部署'}</small>${btn('r-status',r.date?'撤回发版标记':'标记为已发版','end outline')}${mode==='line'?'':deleteButton('r-delete','删除版本')}</div>`
  }
  // 筛选后自动选中列表中仍有效的版本。
  function view(){
    const names=[...new Set(rows.map(r=>r.project))]
    if(project&&!names.includes(project))project=''
    if(mode==='new'||mode==='edit')return editor(mode==='edit'?rows[chosen]:null,names)
    const group=rows.filter(r=>!project||project===r.project)
    const list=group.filter(r=>filter==='all'||Boolean(r.date)===(filter==='done'))
    if(!list.includes(rows[chosen]))chosen=rows.indexOf(list[0])
    return `<div class="row title">${mode==='line'?backButton():''}<h1>项目发版</h1>${btn('r-new',icon(6)+'新建版本','solid end')}</div>
      <div class="row filters">${[['pending','待发版',group.filter(r=>!r.date).length],['done','已发版',group.filter(r=>r.date).length],['all','全部',group.length]].map(([k,t,n])=>btn('r-filter:'+k,t+' '+n,filter===k?'active':'')).join('')}
      <select class="end" aria-label="筛选项目" id="projectFilter"><option value="">全部项目</option>${names.map(n=>`<option ${project===n?'selected':''}>${esc(n)}</option>`).join('')}</select></div>
      <div class="workspace"><div class="versions">${list.map(r=>btn('r-open:'+rows.indexOf(r),`<span class="row"><strong>${esc(r.project)}</strong><i class="end led ${r.date?'released':''}"></i></span><span class="version">${esc(r.version)}</span><small>${r.date?esc(r.date):'待发版'} · ${r.changes.length} 项变更</small>`,tone(r.project)+(r===rows[chosen]?' picked':''))).join('')||'<small>暂无版本</small>'}</div>
      <section class="detail">${detail(rows[chosen])}</section></div>`
  }
  // 提交前检查项目内版本唯一性，编辑时保留原来的发版状态。
  function submit(form){
    const f=new FormData(form),error=form.querySelector('[role=alert]')
    if(mode==='line'){
      const change=[f.get('module').trim(),f.get('content').trim()]
      if(!splitModules(change[0]).length||!change[1])return error.textContent='请填写模块和修改内容'
      const r=rows[chosen]
      r.published=flags(r)
      r.published[lineIndex<0?r.changes.length:lineIndex]=f.get('published')==='done'
      if(lineIndex<0)r.changes.push(change)
      else r.changes[lineIndex]=change
      mode='view';save();render();return
    }
    // 修改基本信息不重建明细，允许先创建空版本。
    const r=mode==='edit'?{...rows[chosen]}:{date:'',changes:[]}
    for(const k of ['project','version','impact','attention','memo'])r[k]=f.get(k).trim()
    if(!r.project||!r.version)return error.textContent='项目和版本号不能为空'
    if(rows.some((x,i)=>(mode!=='edit'||i!==chosen)&&x.project===r.project&&x.version===r.version))return error.textContent='该项目已存在相同版本号'
    if(mode==='edit')rows[chosen]=r
    else{rows.unshift(r);chosen=0}
    if(project)project=r.project
    finish(r)
  }
  // 变更后定位到对应的状态分组。
  function finish(r){
    filter=r?.date?'done':'pending';mode='view';save();render()
  }
  // 剪贴板被禁用时选中全文，保留手动复制入口。
  async function copyLog(){
    const box=document.querySelector('#vnote .log'),status=box.nextElementSibling
    try{await navigator.clipboard.writeText(box.value);status.textContent='日志已复制'}
    catch{box.select();status.textContent='请按 Ctrl+C 复制选中的日志'}
  }
  // 行编辑直接保留现有表单内容，切换页面才重新渲染。
  async function click(a,id){
    const r=rows[chosen]
    if(mode==='line'&&a!=='r-back'&&a!=='r-remove'){
      const target={'r-new':'新建版本','r-edit':'编辑版本','r-filter':'版本筛选','r-log':'发版日志',
        'r-line':'其他变更','r-open':rows[id]?.version,'r-status':'版本状态'}
      if(!await confirmLeave(target[a]||'版本详情'))return
    }
    if(['r-new','r-edit','r-line','r-add'].includes(a))returnScroll=window.scrollY
    switch(a){
      case 'r-new':mode='new';break
      case 'r-edit':mode='edit';break
      case 'r-back':mode='view';break
      case 'r-open':chosen=Number(id);mode='view';break
      case 'r-filter':filter=id;mode='view';break
      case 'r-log':mode='log';break
      case 'r-copy':return copyLog()
      case 'r-status':r.date=r.date?'':key();return finish(r)
      case 'r-delete':return remove('releases',chosen)
      case 'r-add':
      case 'r-line':
        lineIndex=a==='r-add'?-1:Number(id)
        mode='line';render()
        document.querySelector('.detail .change input').focus()
        return
      case 'r-remove':{
        const index=id===undefined?lineIndex:Number(id)
        const item=r.changes[index]
        if(!item||!await confirmDelete('变更明细',`删除后无法从回收站恢复。\n「${item[0]}」${item[1]}`))return
        // 发布标记与对应的明细一起移除，保留同版本中其他行的状态。
        r.published=flags(r)
        r.published.splice(index,1)
        r.changes.splice(index,1)
        mode='view';save();break
      }
    }
    render()
    if(mode==='new'||mode==='edit')window.scrollTo(0,0)
  }
  // 保留版本筛选与当前选中项，只有确实修改过表单才询问。
  async function back(){
    if(!await confirmLeave(mode==='new'?'项目发版':'版本详情'))return
    leave();render();window.scrollTo(0,returnScroll)
  }
  // 由主导航统一确认离开，只读日志预览没有草稿。
  function leave(){mode='view'}
  // 项目切换后返回详情。
  async function select(value){
    if(mode==='line'){
      document.getElementById('projectFilter').value=project
      if(!await confirmLeave(value||'全部项目'))return
    }
    project=value;mode='view';render()
  }
  // 全文搜索直接定位到对应的项目版本。
  function open(index){chosen=index;filter=rows[index].date?'done':'pending';project='';mode='view'}
  return {view,submit,click,back,leave,select,publish,open,
    get editing(){return mode!=='view'}}
}
