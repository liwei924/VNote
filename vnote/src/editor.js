import {Editor} from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import {TableKit} from '@tiptap/extension-table'
import Picture from '@tiptap/extension-image'
import {TaskList,TaskItem} from '@tiptap/extension-list'
import Highlight from '@tiptap/extension-highlight'
import {TextStyle,Color} from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import {createLowlight,common} from 'lowlight'
import {watchDraft} from './draft'

const lowlight=createLowlight(common)
const languages=['plaintext','sql','java','javascript','typescript','bash','shell','json','python','xml','css','yaml','go','rust','cpp','csharp','php','markdown','diff']
const labels={plaintext:'纯文本',bash:'Bash',shell:'Shell',javascript:'JavaScript',typescript:'TypeScript',python:'Python',java:'Java',cpp:'C++',csharp:'C#'}
const safeImage=/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/
const safeLink=/^https?:\/\/[^\s]+$/i
// 旧笔记与剪贴板共用白名单，在惰性模板中剥离远程资源、脚本及任意样式。
export function clean(html){
 const t=document.createElement('template')
 t.innerHTML=html
 for(const el of t.content.querySelectorAll('*')){
   const tag=el.tagName,src=el.getAttribute('src')
   if(!/^(P|DIV|H[123]|SPAN|STRONG|B|EM|I|U|S|DEL|MARK|A|OL|UL|LI|LABEL|BLOCKQUOTE|PRE|CODE|BR|HR|TABLE|TBODY|THEAD|TR|TH|TD|IMG)$/.test(tag)){
     if(/^(SCRIPT|STYLE|SVG|IFRAME|OBJECT|TEMPLATE)$/.test(tag))el.remove()
     else el.replaceWith(...el.childNodes)
     continue
   }
   if(tag==='IMG'&&!safeImage.test(src)){el.remove();continue}
   const {color,backgroundColor,textAlign,fontWeight,fontStyle,textDecorationLine}=el.style
   for(const {name,value} of [...el.attributes]){
     if(tag==='IMG'&&(name==='src'||name==='alt'||name==='width'&&/^\d{1,4}$/.test(value)))continue
     if(tag==='A'&&name==='href'&&safeLink.test(value))continue
     if(tag==='CODE'&&name==='class'&&/^language-[\w+-]+$/.test(value))continue
     if(['TH','TD'].includes(tag)&&['rowspan','colspan'].includes(name)&&/^[1-9]\d?$/.test(value))continue
     if(name==='data-type'&&['taskList','taskItem'].includes(value)||name==='data-checked'&&tag==='LI')continue
     if(tag==='MARK'&&name==='data-color'&&/^#[\da-f]{6}$/i.test(value))continue
     el.removeAttribute(name)
   }
   Object.assign(el.style,{color,textAlign,fontWeight,fontStyle,textDecorationLine})
   if(tag==='MARK')el.style.backgroundColor=backgroundColor
 }
 return t.innerHTML
}
function content(note){
 if(note?.html)return clean(note.html)
 const p=document.createElement('p')
 p.textContent=note?.body||''
 return p.outerHTML.replace(/\r?\n/g,'<br>')
}
const tools={
 undo:['撤销 Ctrl+Z','↶','undo'],redo:['重做 Ctrl+Y','↷','redo'],
 bold:['粗体 Ctrl+B','<b>B</b>','toggleBold'],italic:['斜体 Ctrl+I','<i>I</i>','toggleItalic'],
 underline:['下划线 Ctrl+U','<u>U</u>','toggleUnderline'],strike:['删除线','<s>S</s>','toggleStrike'],
 code:['行内代码','&lt;/&gt;','toggleCode'],clear:['清除格式','Tₓ'],
 bulletList:['项目符号','• ≡','toggleBulletList'],orderedList:['编号','1 ≡','toggleOrderedList'],
 taskList:['任务列表','☑','toggleTaskList'],blockquote:['引用','❞','toggleBlockquote'],
 codeBlock:['代码块','{ }','toggleCodeBlock'],link:['链接','链接'],image:['插入图片','图片'],table:['插入表格','表格'],
 rule:['分隔线','―','setHorizontalRule'],full:['切换专注模式','⛶'],
 copy:['复制代码'],copyLink:['复制链接'],preview:['查看原图'],unlink:['移除链接','取消链接','unsetLink'],
 addRowBefore:['上方插行'],addRowAfter:['下方插行'],addColumnBefore:['左侧插列'],addColumnAfter:['右侧插列'],
 deleteRow:['删除行'],deleteColumn:['删除列'],mergeCells:['合并单元格'],splitCell:['拆分单元格'],
 toggleHeaderRow:['切换表头'],deleteTable:['删除表格'],
 h1:['一级标题'],h2:['二级标题'],h3:['三级标题'],paragraph:['正文']
}
const tableActions='addRowBefore addRowAfter addColumnBefore addColumnAfter mergeCells splitCell toggleHeaderRow deleteRow deleteColumn deleteTable'
const blocks='paragraph h1 h2 h3 bulletList orderedList taskList blockquote codeBlock table image rule'
function buttons(keys,menu=false){
 return keys.split(' ').map(k=>{
   const [title,icon]=tools[k]
   return '<button type="button" data-format="'+k+'" aria-label="'+title+'" title="'+title+'">'+(menu?title:icon||title)+'</button>'
 }).join('')
}
const options=(keys,label)=>keys.map(k=>'<option value="'+k+'">'+label(k)+'</option>').join('')
export function noteEditor(){
 return '<div class="writer"><div class="tools" role="toolbar" aria-label="正文排版">'+buttons('undo redo')+
 '<select aria-label="段落样式" class="blockType">'+options(['paragraph','h1','h2','h3'],k=>tools[k][0])+'</select>'+
 '<span>'+buttons('bold italic underline strike code')+
 '<label title="文字颜色">A<input type="color" aria-label="文字颜色" value="#235aca"></label>'+
 '<label title="高亮颜色">▧<input type="color" aria-label="高亮颜色" value="#ffe38a"></label>'+buttons('clear')+'</span>'+
 '<span>'+buttons('bulletList orderedList taskList blockquote')+
 '<select aria-label="对齐方式"><option value="left">左对齐</option><option value="center">居中</option><option value="right">右对齐</option><option value="justify">两端对齐</option></select></span>'+
 '<span>'+buttons('codeBlock link image table rule')+'</span>'+buttons('full')+
 '</div><div class="contextBar" hidden></div><div class="pageBody"></div>'+
 '<div class="writerFoot"><span class="count"></span><span class="draftStatus"></span><span>输入 / 插入内容　Ctrl+S 保存</span></div>'+
 '<div role="alert"></div><input type="file" hidden accept="image/jpeg,image/png,image/webp" id="picture">'+
 '<div class="pop" hidden></div><dialog class="lightbox" aria-label="图片预览"></dialog></div>'
}
export function bind(root,note,key,files,changed,confirmDelete){
 const box=root.querySelector('.writer'),form=box.closest('form'),q=s=>box.querySelector(s)
 const pop=q('.pop'),bar=q('.contextBar'),error=q('[role=alert]'),file=q('#picture')
 const abort=new AbortController(),listen=(el,type,fn)=>el.addEventListener(type,fn,{signal:abort.signal})
 let mode='',matches=[],index=0,slashRange,context='',busy=false
 const editor=new Editor({
   element:q('.pageBody'),content:content(note),injectCSS:false,
   extensions:[StarterKit.configure({codeBlock:false,heading:{levels:[1,2,3]},link:{openOnClick:false,autolink:false,linkOnPaste:false,isAllowedUri:url=>safeLink.test(url)}}),
    TaskList,TaskItem.configure({nested:true}),Highlight.configure({multicolor:true}),TextStyle,Color,
    TextAlign.configure({types:['heading','paragraph']}),TableKit,Picture.configure({allowBase64:true}),
    CodeBlockLowlight.configure({lowlight,defaultLanguage:'plaintext'})],
   editorProps:{attributes:{class:'rich',role:'textbox','aria-label':'记录正文','aria-multiline':'true'},
    transformPastedHTML:clean,handleKeyDown:(_,event)=>menuKey(event),
    handlePaste:(_,e)=>insertFile(e.clipboardData),handleDrop:(_,e,__,moved)=>!moved&&insertFile(e.dataTransfer)},
 })
 const rich=q('.rich'),block=q('.blockType'),align=q('[aria-label="对齐方式"]')
 const html=()=>editor.getHTML()
 const text=()=>editor.getText({blockSeparator:'\n'}).trim()
 function hide(){mode='';pop.hidden=true;pop.replaceChildren()}
 function show(type,markup,x,y,above=false){
   mode=type;pop.className='pop '+type;pop.innerHTML=markup;pop.hidden=false
   const {offsetWidth:w,offsetHeight:h}=pop
   pop.style.left=Math.max(6,Math.min(x-(above?w/2:0),innerWidth-w-8))+'px'
   pop.style.top=Math.max(6,Math.min(above?y-h-8:y+h>innerHeight?y-h-24:y+6,innerHeight-h-8))+'px'
 }
 function menuKey(e){
   if(mode!=='slash'||e.isComposing)return false
   if(e.key==='Enter'){run(matches[index]);return true}
   if(e.key==='Escape'){hide();return true}
   if(!['ArrowDown','ArrowUp'].includes(e.key))return false
   index=(index+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length
   highlight()
   return true
 }
 function highlight(){
   for(const [i,b] of [...pop.children].entries())b.classList.toggle('active',i===index)
   pop.children[index]?.scrollIntoView({block:'nearest'})
 }
 function selection(){
   hide()
   if(!editor.isFocused)return
   const {from,to,empty,$from}=editor.state.selection
   if(editor.isActive('codeBlock'))return
   if(!empty&&editor.state.doc.textBetween(from,to).trim()&&!editor.state.selection.$anchorCell){
     const a=editor.view.coordsAtPos(from),b=editor.view.coordsAtPos(to)
     show('bubble',buttons('bold italic underline strike code link clear'),(a.left+b.left)/2,a.top,true)
   }else if(empty&&$from.parent.isTextblock){
     const part=$from.parent.textBetween(0,$from.parentOffset,undefined,' ').match(/(?:^|\s)\/([^\s/]{0,18})$/u)
     if(!part)return
     matches=blocks.split(' ').filter(k=>(tools[k][0]+k).toLowerCase().includes(part[1].toLowerCase()))
     if(!matches.length)return
     slashRange={from:from-part[1].length-1,to:from};index=0
     const a=editor.view.coordsAtPos(from)
     show('slash',buttons(matches.join(' '),true),a.left,a.bottom);highlight()
   }
 }
 function contextBar(){
   const kind=['image','codeBlock','table','link'].find(k=>editor.isActive(k))||''
   if(kind!==context){
     context=kind;bar.hidden=!kind
     if(kind==='table')bar.innerHTML=buttons(tableActions)
     else if(kind==='image')bar.innerHTML='图片宽度 <input type="range" min="64" max="1440" aria-label="图片宽度">'+buttons('preview')
     else if(kind==='codeBlock')bar.innerHTML='<select aria-label="代码语言">'+options(languages,k=>labels[k]||k.toUpperCase())+'</select>'+buttons('copy')
     else bar.innerHTML=kind==='link'?buttons('link copyLink unlink'):''
   }
   if(kind==='codeBlock')bar.querySelector('select').value=editor.getAttributes(kind).language||'plaintext'
   if(kind==='image')bar.querySelector('input').value=editor.getAttributes(kind).width||editor.view.nodeDOM(editor.state.selection.from)?.clientWidth||640
   if(kind==='table')for(const b of bar.children)b.disabled=!editor.can()[b.dataset.format]()
 }
 function refresh(){
   contextBar()
   block.value=editor.isActive('heading')?'h'+editor.getAttributes('heading').level:'paragraph'
   align.value=editor.getAttributes('paragraph').textAlign||editor.getAttributes('heading').textAlign||'left'
   for(const b of box.querySelectorAll('.tools [data-format],.bubble [data-format]')){
     const k=b.dataset.format
     if(editor.schema.marks[k]||['bulletList','orderedList','taskList','blockquote','codeBlock'].includes(k))b.setAttribute('aria-pressed',editor.isActive(k))
   }
 }
 function count(){
   const s=text()
   q('.count').textContent=Array.from(s.replace(/\s/g,'')).length+' 字符 · '+(s.match(/[\u3400-\u9fff]|[a-zA-Z0-9]+|[^\s\p{P}\p{S}]/gu)||[]).length+' 词'
 }
 function zoom(img){
   const d=q('.lightbox'),pic=document.createElement('img')
   pic.src=img;pic.alt='图片预览';d.replaceChildren(pic);d.showModal();d.onclick=()=>d.close()
 }
 function link(){
   const d=document.createElement('dialog')
   d.className='vn-tools'
   d.innerHTML='<form><header><h2>编辑链接</h2></header><input type="url" required pattern="https?://.+" placeholder="https://…" aria-label="链接地址" style="width:100%;padding:10px"><div class="tool-bar"><button type="button">取消</button><button class="primary">应用</button></div></form>'
   document.body.append(d)
   const input=d.querySelector('input')
   input.value=editor.getAttributes('link').href||''
   d.querySelector('button').onclick=()=>d.close()
   d.onclose=()=>{d.remove();if(!editor.isDestroyed)editor.commands.focus()}
   d.onsubmit=e=>{
     e.preventDefault()
     const href=input.value.trim()
     if(!safeLink.test(href))return
     d.close()
     const chain=editor.chain().focus()
     if(editor.state.selection.empty&&!editor.isActive('link'))chain.insertContent({type:'text',text:href,marks:[{type:'link',attrs:{href}}]}).run()
     else chain.extendMarkRange('link').setLink({href}).run()
   }
   d.showModal();input.focus()
 }
 function run(k){
   const range=mode==='slash'?slashRange:null
   hide();error.textContent=''
   if(range)editor.commands.deleteRange(range)
   if(k==='image')return file.click()
   if(k==='link')return link()
   if(k==='preview')return zoom(editor.getAttributes('image').src)
   if(k==='copy'||k==='copyLink'){
     if(!navigator.clipboard)return error.textContent='无法访问剪贴板，请手动复制'
     const code=k==='copyLink'?editor.getAttributes('link').href:editor.state.selection.$from.parent.textContent
     return navigator.clipboard.writeText(code).then(()=>{error.textContent=k==='copy'?'已复制代码':'已复制链接'},()=>{error.textContent='复制失败，请手动复制'})
   }
   if(k==='full'){
     const full=form.classList.toggle('focusNote')
     q('[data-format=full]').setAttribute('aria-pressed',full)
     editor.commands.focus();return
   }
   const c=editor.chain().focus()
   if(k==='clear'){
     c.unsetAllMarks()
     if(!editor.isActive('table'))c.clearNodes()
     else c.unsetTextAlign()
     c.run()
   }
   else if(k==='table')c.insertTable({rows:3,cols:3,withHeaderRow:true}).run()
   else if(/^h[123]$/.test(k))c.setHeading({level:Number(k[1])}).run()
   else if(k==='paragraph')c.setParagraph().run()
   else c[tools[k][2]||k]().run()
   refresh()
 }

 // 转换截图后沿用原来的本地 data URL 与私有附件同步协议。
 function insertFile(data){
   const blob=data?.files[0]
   if(!blob)return false
   picture(blob);return true
 }
 async function picture(blob){
   if(!blob||busy)return
   const submit=form.querySelector('button.solid')
   busy=true;submit.disabled=true;error.textContent=''
   try{
     if(!['image/png','image/jpeg','image/webp'].includes(blob.type)||blob.size>8388608)throw Error('请选择 8 MiB 以内的 PNG、JPEG 或 WebP 图片')
     const bmp=await createImageBitmap(blob),canvas=document.createElement('canvas')
     const ratio=Math.min(1,1920/Math.max(bmp.width,bmp.height))
     canvas.width=Math.max(1,Math.round(bmp.width*ratio));canvas.height=Math.max(1,Math.round(bmp.height*ratio))
     canvas.getContext('2d').drawImage(bmp,0,0,canvas.width,canvas.height);bmp.close()
     if(!editor.isDestroyed)editor.chain().focus().setImage({src:canvas.toDataURL('image/webp',.92),alt:'笔记图片'}).run()
   }catch(e){error.textContent='无法插入图片。'+e.message}
   finally{busy=false;submit.disabled=false;file.value=''}
 }
 file.onchange=()=>picture(file.files[0])
 // 工具按钮不接管焦点，命令始终作用于 ProseMirror 选区。
 box.onmousedown=e=>{if(e.target.closest('[data-format]'))e.preventDefault()}
 box.onclick=e=>{
   if(e.target.closest('a'))e.preventDefault()
   const b=e.target.closest('[data-format]')
   if(b)run(b.dataset.format)
 }
 block.onchange=()=>run(block.value)
 align.onchange=()=>editor.chain().focus().setTextAlign(align.value).run()
 q('[aria-label="文字颜色"]').onchange=e=>editor.chain().focus().setColor(e.target.value).run()
 q('[aria-label="高亮颜色"]').onchange=e=>editor.chain().focus().setHighlight({color:e.target.value}).run()
 bar.onchange=e=>{
   if(e.target.matches('select'))editor.chain().focus().updateAttributes('codeBlock',{language:e.target.value}).run()
 }
 bar.oninput=e=>{if(e.target.type==='range')editor.commands.updateAttributes('image',{width:Number(e.target.value)})}
 rich.ondblclick=e=>{if(e.target.matches('img'))zoom(e.target.src)}
 rich.oncontextmenu=e=>{
   if(!e.target.closest('td,th'))return
   e.preventDefault()
   if(!editor.state.selection.$anchorCell){
     const point=editor.view.posAtCoords({left:e.clientX,top:e.clientY})
     if(point)editor.commands.setTextSelection(point.pos)
   }
   show('cells',buttons(tableActions),e.clientX,e.clientY)
   for(const b of pop.children)b.disabled=!editor.can()[b.dataset.format]()
 }
 listen(document,'mousedown',e=>{if(!pop.contains(e.target))hide()})
 const reposition=()=>{if(mode==='slash'||mode==='bubble')selection();else hide()}
 listen(window,'resize',hide);listen(window,'scroll',reposition);listen(rich,'scroll',reposition)
 listen(form,'keydown',e=>{
   if(e.key==='Escape'&&!q('dialog').open){
     if(mode)hide()
     else if(form.classList.contains('focusNote'))run('full')
   }
   if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='s'){
     e.preventDefault()
     if(!form.querySelector('button.solid').disabled)form.requestSubmit()
   }
 })
 const draft=watchDraft({form,key,files,changed,html,restore:value=>editor.commands.setContent(clean(value)),confirmDelete,listen})
 editor.on('selectionUpdate',()=>{selection();refresh()})
 editor.on('update',()=>{count();refresh();draft.schedule()})
 count();refresh()
 return {html,text,discard:draft.discard,destroy(){abort.abort();draft.stop();editor.destroy()}}
}
