// 离线中国大陆节假日。节日本日、法定放假日、整段假期和补班分开记录。
// 国务院办公厅 2025、2026、2027 年放假通知，来源链接见安装手册。
const VCalendar=(()=>{
 const schedules={
   2025:{days:['0101','0129','0404','0501','0531','1006','1001'],breaks:['0101','0128-0204','0404-0406','0501-0505','0531-0602','1001-1008'],work:['0126','0208','0427','0928','1011']},
   2026:{days:['0101','0217','0405','0501','0619','0925','1001'],breaks:['0101-0103','0215-0223','0404-0406','0501-0505','0619-0621','0925-0927','1001-1007'],work:['0104','0214','0228','0509','0920','1010']},
   2027:{days:['0101','0206','0405','0501','0609','0915','1001'],breaks:['0101-0103','0205-0213','0403-0405','0501-0505','0609','0915','1001-1007'],work:['0131','0214','0508','0926','1009']}
 }
 const names=['元旦','春节','清明节','劳动节','端午节','中秋节','国庆节']
 const pad=n=>String(n).padStart(2,'0')
 // 用公历日序号计算天数，避免本机夏令时和时分秒产生舍入误差。
 const ms=86400000,num=iso=>Date.parse(iso+'T00:00:00Z')/ms
 const iso=n=>new Date(n*ms).toISOString().slice(0,10)
 const date=(y,md)=>num(y+'-'+md.slice(0,2)+'-'+md.slice(2))
 const festivals=new Map(),legal=new Map(),off=new Map(),work=new Set()
 for(const [y,s] of Object.entries(schedules)){
   s.days.forEach((md,i)=>{
     const d=date(y,md)
     festivals.set(d,names[i])
     const offsets=[[0],[-1,0,1,2],[0],[0,1],[0],[0],[0,1,2]][i]
     for(const offset of offsets)legal.set(d+offset,offset===-1?'除夕':names[i])
   })
   for(const range of s.breaks){
     const [a,b=a]=range.split('-'),start=date(y,a),end=date(y,b)
     for(let d=start;d<=end;d++)off.set(d,{start,end})
   }
   for(const md of s.work)work.add(date(y,md))
 }
 // 按香港天文台对照表列出各月初一，避开不同 WebView2 版本的农历偏差。
 const starts=[
  [2024,'1231',12],
  ...['0129','0228','0329','0428','0527','0625','0725','0823','0922','1021','1120','1220'].map((md,i)=>[2025,md,i===6?-6:i>6?i:i+1]),
  ...['0119','0217','0319','0417','0517','0615','0714','0813','0911','1010','1109','1209'].map((md,i)=>[2026,md,i||12]),
  ...['0108','0206','0308','0407','0506','0605','0704','0802','0901','0930','1029','1128','1228'].map((md,i)=>[2027,md,i||12])
 ].map(([y,md,m])=>[date(y,md),m]).reverse()
 const months='正 二 三 四 五 六 七 八 九 十 冬 腊'.split(' ')
 const digits='一二三四五六七八九十'
 const lunarDay=d=>d===20?'二十':d===30?'三十':['初','十','廿'][Math.floor((d-1)/10)]+digits[(d-1)%10]
 const intl=new Intl.DateTimeFormat('zh-CN-u-ca-chinese',{timeZone:'Asia/Shanghai',month:'long',day:'numeric'})
 function lunar(n){
   if(schedules[iso(n).slice(0,4)]){
     const [first,m]=starts.find(([d])=>d<=n)
     return [(m<0?'闰':'')+months[Math.abs(m)-1]+'月',lunarDay(n-first+1)]
   }
   if(intl.resolvedOptions().calendar!=='chinese')return ['','']
   const parts=intl.formatToParts(new Date(n*ms))
   const part=k=>parts.find(p=>p.type===k)?.value
   return [part('month'),lunarDay(Number(part('day')))]
 }
 function countdown(today){
   const n=num(today),year=Number(today.slice(0,4))
   // 不猜测未收录的调休日。国庆之后下一节日必为元旦。
   const days=[...festivals].filter(([d])=>d>=n).sort(([a],[b])=>a-b)
   if(!days.length&&today.slice(5)>'10-01'&&year<9999)days.push([date(year+1,'0101'),'元旦'])
   if(!schedules[year]&&today.slice(5)<='10-01')return {target:today,label:'查看节假日日历'}
   const [d,name]=days[0]||[]
   return name?{target:iso(d),label:d===n?'今天是'+name:'距离'+name+'还剩 '+(d-n)+' 天'}:{target:today,label:'查看节假日日历'}
 }
 const clock=now=>[now.getHours(),now.getMinutes(),now.getSeconds()].map(pad).join(':')
 function tick(root,today){
   const time=root.querySelector('.banner-time')
   if(!time)return
   time.textContent=clock(new Date())
   if(time.dataset.date===today)return
   time.dataset.date=today
   const next=countdown(today),button=root.querySelector('.holiday-trigger')
   button.querySelector('span').textContent=next.label
 }
 function banner(){
   return '<div class="banner-clock"><time class="banner-time" aria-label="本地时间"></time><button type="button" class="holiday-trigger" data-do="calendar" aria-haspopup="dialog" title="查看节假日与调休日历"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/></svg><span></span>›</button></div>'
 }
 function info(n){
   const f=festivals.get(n)|| (legal.get(n)==='除夕'?'除夕':'')
   const [month,day]=lunar(n)
   const schedule=off.get(n),known=!!schedules[iso(n).slice(0,4)]
   const status=work.has(n)?'调休上班':legal.has(n)?'法定节假日':schedule?'假期休息':!known?'未收录调休安排':[0,6].includes(new Date(n*ms).getUTCDay())?'周末':'工作日'
   return {f,month,day,status,schedule,known}
 }
 function open(key,choose){
   // 每次打开都重新读取本地今天，独立于工作日期及倒计时目标。
   let selected=num(key())
   const dialog=document.createElement('dialog')
   dialog.className='vn-tools holiday-calendar'
   dialog.setAttribute('aria-label','节假日日历')
   document.body.append(dialog)
   dialog.onclose=()=>dialog.remove()
   function draw(){
     const value=iso(selected),y=Number(value.slice(0,4)),m=Number(value.slice(5,7))
     const first=num(value.slice(0,8)+'01'),start=first-(new Date(first*ms).getUTCDay()+6)%7
     const cells=Array.from({length:42},(_,i)=>{
       const n=start+i,d=iso(n)
       if(n<first||d.slice(0,7)!==value.slice(0,7))return '<span></span>'
       const {f,month,day,status,schedule}=info(n)
       const badge=work.has(n)?'班':schedule?'休':''
       const title=[d,month+day,f,status].filter(Boolean).join(' ')
       return '<button type="button" data-day="'+d+'" title="'+title+'" aria-label="'+title+'" aria-pressed="'+(n===selected)+'" class="'+(badge==='班'?'on-duty':badge?'day-off':'')+'" '+(d===key()?'aria-current="date"':'')+'><strong>'+Number(d.slice(8))+'</strong><small>'+(f||(day==='初一'?month:day))+'</small>'+(badge?'<b>'+badge+'</b>':'')+'</button>'
     }).join('')
     const {f,month,day,status,schedule,known}=info(selected)
     const short=n=>Number(iso(n).slice(5,7))+'月'+Number(iso(n).slice(8))+'日'
     const span=schedule?' · '+(schedule.start===schedule.end?'放假 1 天':short(schedule.start)+'至'+short(schedule.end)+'放假'):''
     dialog.innerHTML='<header><h2>'+y+'年 '+m+'月</h2><button data-nav="-1" aria-label="上个月">‹</button><button data-nav="0">今天</button><button data-nav="1" aria-label="下个月">›</button><button data-close aria-label="关闭日历">×</button></header>'+
       '<div class="month-grid">'+[...'一二三四五六日'].map(x=>'<span>周'+x+'</span>').join('')+cells+'</div>'+
       '<div class="calendar-detail"><strong>'+short(selected)+'　'+(month?'农历'+month+day:'')+'　'+f+'</strong><p>'+status+span+'</p></div>'+
       '<div class="calendar-end"><small>'+(known?'中国大陆 · 休 放假　班 调休上班':'此年份未收录官方排班，仅供查阅日期')+'</small><button class="primary" data-choose>查看当天</button></div>'
     dialog.querySelector('[data-nav="-1"]').disabled=y===1900&&m===1
     dialog.querySelector('[data-nav="1"]').disabled=y===9999&&m===12
   }
   dialog.onclick=e=>{
     const b=e.target.closest('button')
     if(!b)return
     if(b.hasAttribute('data-close'))return dialog.close()
     if(b.hasAttribute('data-choose')){dialog.close();choose(iso(selected));return}
     const {nav,day}=b.dataset
     if(day)selected=num(day)
     else if(nav==='0')selected=num(key())
     else{
       const d=new Date(selected*ms)
       selected=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+Number(nav),1)/ms
     }
     draw()
     dialog.querySelector(day?'[aria-pressed=true]':'[data-nav="'+nav+'"]')?.focus({preventScroll:true})
   }
   draw();dialog.showModal()
 }
 return {banner,tick,open,countdown,info,clock}
})()
if(typeof module!=='undefined')module.exports=VCalendar
