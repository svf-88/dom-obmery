'use strict'
const $=s=>document.querySelector(s),main=$('main'),foot=$('footer'),modal=$('dialog')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn=(a,t,c='',id='')=>`<button class="${c}" data-a="${a}" data-id="${esc(id)}">${t}</button>`
const file=(a,t,accept='.zip',cap='')=>`<label class="file">${t}<input type=file data-file="${a}" accept="${accept}" ${cap}></label>`
const row=(...x)=>'<div class=row>'+x.join('')+'</div>',box=s=>'<div class=card>'+s+'</div>'
const fold=(t,s,open=false)=>'<details '+(open?'open':'')+'><summary>'+t+'</summary>'+s+'</details>'
const line=(a,title,sub,id)=>btn(a,'<span>'+esc(title)+'<small>'+esc(sub)+'</small></span>›','line',id)
const field=(key,label,val='',type='text',ph='')=>`<label>${label}<input autocomplete="off" data-key="${key}" value="${esc(val)}" placeholder="${esc(ph)}" ${type==='num'?'class=num inputmode=decimal':'type='+type}></label>`
const uuid=()=>crypto.randomUUID(),date=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
let index={list:[]},v,p,tasks=[],by={},page='',room='1',urls=[],source,toast,offline=false,quota='',pending=0,failed=false,readyFile
const rooms=['1','2','4','3','5','6','7','8'],name=n=>p.layout.rooms[n-1].name
const rec=id=>v.records[id]||{},valid=x=>/^-?\d+([.,]\d+)?$/.test(x)&&Number.isFinite(num(x)),num=x=>Number(String(x).replace(',','.'))
const status=s=>$('#saved').textContent=s
function warn(s,stay=false){clearTimeout(toast);$('#alert').textContent=s;if(!stay)toast=setTimeout(()=>$('#alert').textContent='',4500)}
function error(e){console.error(e);warn(e.name==='QuotaExceededError'?'Место закончилось. Сохраните ZIP и освободите место.':e.message||String(e),true)}
function pop(s){modal.innerHTML=s+btn('close','Закрыть','wide');modal.showModal()}
function view(title,body,bar=''){
 urls.forEach(URL.revokeObjectURL);urls=[]
 main.innerHTML=(title?'<h1>'+esc(title)+'</h1>':'')+body
 foot.innerHTML=bar;window.scrollTo(0,0)
 for(let el of main.querySelectorAll('[data-img]'))loadImg(el)
}
async function loadImg(el){
 let b=await read(v.key+'/'+el.dataset.img)
 if(el.isConnected&&b){el.src=URL.createObjectURL(b);urls.push(el.src)}
}
async function quotaCheck(){
 let q=await navigator.storage?.estimate?.()
 if(q?.quota){
 let left=q.quota-q.usage;quota=Math.floor(left/1048576)+' МБ свободно'
 if(left<100*1048576||left<q.quota*.1)warn('Мало места · '+quota+'. Сохраните ZIP.',true)
 }
}
function persist(id,more=[]){
 const {records,...state}=v
 let list=[[v.key,state],...more]
 if(id)list.push([v.key+':'+id,records[id]])
 pending++;status('Запись…')
 return store(list).catch(e=>{failed=true;error(e);throw e}).finally(()=>{
 if(!--pending)status(failed?'Ошибка записи':'✓ Сохранено')
 })
}
function change(id,patch,more=[]){
 let r=rec(id),{history=[],...old}=r
 v.records[id]={...old,...(by[id]&&!id.includes("-X")?{field:{title:by[id].title,parent:by[id].parent,unit:by[id].unit}}:{}),...patch,history:[...history,{...old,at:Date.now()}]}
 return persist(id,more)
}
async function project(blob){
 assert(blob.size<16000000,'Проверьте тип проекта')
 let files=fflate.unzipSync(new Uint8Array(await blob.arrayBuffer()),{filter:f=>{assert(f.originalSize<12000000);return true}})
 let q=parseProject(files)
 assert(q.formulas.every(([,f])=>f.split(/\s*−\s*/).every(k=>q.base.some(t=>t.id===k))),'Неизвестный ID формулы')
 assert(q.layout.rooms.every(r=>typeof r.name==='string'&&r.v.every(x=>x.every(Number.isFinite))&&r.c.every(Number.isFinite)&&r.o.every(o=>o.a.every(Number.isFinite)&&o.b.every(Number.isFinite))),'Повреждён план')
 return {...q,files,baseIds:new Set(q.base.map(t=>t.id))}
}
async function create(blob,trial,data,imgs={}){
 const proj=await project(blob),key=uuid()
 let visit=data||{trial,meta:{date:date()},records:{},custom:[],trail:[],last:'',z:false}
 visit.key=key
 const {records,...state}=visit
 assert(visit.custom.every(t=>/^[1-8]-X[0-9]+(-[0-9]+)?$/.test(t.id)&&typeof t.title==='string'&&/^[1-8]$/.test(t.room)))
 let idx={list:[{key,label:(trial?'Пробный':'Выезд')+' · '+state.meta.date+' · '+(index.list.length+1)+(data?' · копия':'')},...index.list],active:key}
 let entries=[['index',idx],[key,state],[key+'/project.zip',blob]]
 for(let [id,r] of Object.entries(records)){
 assert(/^[а-яёa-z0-9-]+$/i.test(id)&&r&&typeof r==='object'&&(!r.photos||Array.isArray(r.photos))&&(!r.history||Array.isArray(r.history)))
 for(let field of ['value','repeat','section','note','reviewer','reason','from','to','surface'])assert(r[field]==null||typeof r[field]==='string')
 for(let path of r.photos||[])assert(path.startsWith('Фото/')&&imgs[path],'Нет фото '+path)
 entries.push([key+':'+id,r])
 }
 for(let [path,b] of Object.entries(imgs))if(path.startsWith('Фото/'))entries.push([key+'/'+path,b])
 let set=new Set([...buildFields(proj.base,proj.extra,records),...visit.custom].map(t=>t.id))
 assert(Array.isArray(visit.trail)&&(!visit.last||set.has(visit.last)),'Нет текущей карточки')
 await store(entries);index=idx;await activate(key,false)
}
async function activate(key,resume=true){
 let state=await read(key)
 source=await read(key+'/project.zip');p=await project(source)
 const records=await new Promise((ok,no)=>{
 let tx=db.transaction('files'),s=tx.objectStore('files'),range=IDBKeyRange.bound(key+':',key+':\uffff'),keys=s.getAllKeys(range),vals=s.getAll(range)
 tx.oncomplete=()=>ok(Object.fromEntries(keys.result.map((k,i)=>[k.slice(key.length+1),vals.result[i]])));tx.onabort=()=>no(tx.error)
 })
 v={...state,records};room=v.last?.[0]||"1";index.active=key;await store([['index',index]])
 status('✓ Сохранено');failed=false;rebuild()
 show(resume&&by[v.last]?(v.quick?'quick':'card'):'home')
}
function rebuild(){
 tasks=buildFields(p.base,p.extra,v.records)
 for(let c of v.custom){let pos=tasks.findLastIndex(t=>t.room===c.room);tasks.splice(pos+1,0,c)}
 by=Object.fromEntries(tasks.map(t=>[t.id,t]))
}
const children=t=>tasks.filter(x=>x.parent===t.id&&!x.hidden)
const completeMeta=()=>['date','author','device','surface','house','datum'].every(k=>v.meta[k]?.trim())&&rec('R').photos?.length
const section=t=>/^\d-[A-H]{2}$/.test(t.id)||t.base.includes(' / ')&&/^\d-[^-]+-[1-5]$/.test(t.id)
function missing(t,review=true){
 let r=rec(t.id),m=[]
 if(t.hidden&&/нет доступа|скрыт/i.test(t.hidden))return 'Нет доступа · повторный выезд'
 if(Object.hasOwn(v.drafts||{},t.id))return 'Незавершённый ввод'
 if(!t.hidden&&r.rule&&r.status==='Неприменимо')return 'Условия изменились · верните в работу'
 if(t.hidden||r.status==='Неприменимо')return r.status==='Неприменимо'&&r.reviewer?.trim()&&r.reason?.trim()&&(!t.hidden||r.rule===t.hidden)?'':'Проверить исключение'
 if(['Пропуск','Нет доступа'].includes(r.status))return r.status+' · '+r.reason
 if(t.group&&children(t).some(c=>missing(c,review)))m.push('не завершены подпункты')
 if(r.field&&r.field.title!==t.title)m.push('изменена привязка, проверьте запись')
 if(t.unit==='мм'){
 if(!valid(r.value))m.push('размер')
 if(!valid(r.repeat))m.push('повтор')
 if(valid(r.value)&&valid(r.repeat)&&num(r.value)!==num(r.repeat)&&!r.note?.trim())m.push('поясните разницу')
 if(section(t)&&!valid(r.section))m.push('высота сечения')
 }else if(!t.photoOnly&&!t.group&&!r.value?.trim())m.push('ответ')
 if(t.options&&!t.options.includes(r.value)&&!m.length)m.push('выберите вариант')
 if((t.unit==="мм"||p.baseIds.has(t.id))&&!t.photoOnly&&!t.options&&(!r.from?.trim()||!r.to?.trim()))m.push('откуда и куда')
 if((t.photoOnly||t.photo||p.baseIds.has(t.id))&&!r.photos?.length)m.push('фото')
 if(review){
 if(!completeMeta())m.push('реквизиты')
 if(!r.reviewer?.trim())m.push('проверяющий')
 if(r.status!=='Готово')m.push('подтвердить')
 }
 return m.join(', ')
}
function queue(){return tasks.filter(t=>!t.hidden&&(!v.z||t.unit==='мм'&&/Z/i.test(t.title)))}
function openCard(id,remember=true){
 if(!by[id])return
 if(remember&&v.last&&v.last!==id)v.trail.push(v.last)
 v.quick=false;v.last=id;room=by[id].room;if(!/Z/i.test(by[id].title))v.z=false;persist();show('card')
}
function next(){
 rebuild()
 let q=queue(),i=q.findIndex(t=>t.id===v.last)
 if(i<0){show('issues');return}
 let n=q.slice(i+1).find(t=>!['Готово','Неприменимо'].includes(rec(t.id).status)||missing(t,false))
 if(!n||!v.z&&n.room!==room){
 show('room')
 pop('<h2>Итог · №'+room+'</h2><p>Осталось проверить '+tasks.filter(t=>t.room===room&&missing(t)).length+'. Сохраните локальную копию.</p>'+btn('backup','Сделать ZIP','wide primary')+btn(n?'card':'issues',n?'Далее · №'+n.room:'К пропускам','wide',n?.id))
 }else openCard(n.id)
}
function photos(id){
 return '<div class=grid>'+(rec(id).photos||[]).map(k=>btn('zoom','<img class=thumb data-img="'+esc(k)+'" alt="Фото">','',k)).join('')+'</div>'
}
function attach(id){
 return photos(id)+row(file('camera','Камера','image/*','capture="environment"'),file('gallery','Из галереи','image/*','multiple'))+'<small>Если камера недоступна, снимите отдельно и выберите файл.</small>'
}
function issueList(){
 return tasks.map(t=>({id:t.id,reason:missing(t)})).filter(x=>x.reason)
}
function home(){
 let progress={},done=0,all=0
 let list=rooms.map(n=>{
 let a=p.base.filter(t=>t.room===n),k=a.filter(t=>!missing(by[t.id])).length
 progress[n]=k/a.length;done+=k
 return line('room',n+' · '+name(n),k+' / '+a.length+'   ·   '+p.layout.rooms[n-1].o.map(o=>o.id).join('   '),n)
 }).join('')
 let excluded=tasks.filter(t=>rec(t.id).status==="Неприменимо"&&!missing(t)).length,hidden=tasks.filter(t=>t.hidden||rec(t.id).status==='Неприменимо'),active=tasks.filter(t=>!p.baseIds.has(t.id)&&!t.hidden&&rec(t.id).status!=='Неприменимо')
 let repeat=tasks.filter(t=>['Нет доступа','Пропуск'].includes(rec(t.id).status)||/нет доступа/i.test(t.hidden))
 let count=Object.values(v.records).reduce((a,r)=>a+(r.photos?.length||0),0)
 let n=by[v.last]?.room||'1'
 view('',`<section class=hero><small>${v.trial?'ПРОБНЫЙ ВЫЕЗД':'ПОЛЕВОЙ ВЫЕЗД'}　·　${esc(v.meta.date)}</small>
 <div><span class=big>${done}</span> / 611 проверено</div><progress max=611 value="${done}"></progress>
 <p>Уточнений · ${active.length}<br>Скрыто до проверки · ${hidden.length-excluded}<br>Исключено · ${excluded}<br>Повторный выезд · ${repeat.length}</p>
 ${btn('resume','Продолжить　→　№'+n,'wide')}${esc(v.last)}　${esc(name(n))}</section>`+
 box('<div class=row><b>План И01</b><small>Без масштаба</small></div>'+housePlan(p.layout,n,progress)+'<small>Коснитесь комнаты, чтобы изменить порядок.</small>')+
 row(btn('ref','Лист И01'),btn('pdf','Альбом Т22'),btn('z','Все Z'))+
 '<h2 style="margin-top:22px">Маршрут</h2><p>ВХ → 1 → 2 → 1 → 4 → 3 → 4 → 1 → 5 → Т5 → 5 → 1 → 6 → 7 → 6 → 1 → 8 → 1</p>'+list+
 btn('setup','Реквизиты и репер R','wide')+btn('visits','Сменить выезд','wide'),btn('issues','Вопросы')+btn('gallery','Фото · '+count)+btn('backup','Копия ZIP','primary'))
}
function taskLine(t){
 let r=rec(t.id),why=missing(t)
 return line('card',t.id+' · '+t.title,(r.value||'')+' '+(why||'✓ Проверено'),t.id)
}
function checkLine(c){
 return fold(esc(c.kind)+' · '+(c.diff==null?esc(c.state):((c.diff>0?'+':'')+c.diff+' мм')),c.ids.map(id=>taskLine(by[id])).join(''))
}
function show(to){
 page=to;modal.close();document.body.classList.toggle('compact',to==='quick')
 if(!v||to==='visits'){
 page='visits'
 view('',`<div class=intro><span class=tag>ДОМ　/　2.0</span><h1>Обмеры дома</h1>
 <svg viewBox="0 0 320 144" aria-hidden="true"><rect width="320" height="144" rx="20" fill="#142d3c"/><g stroke="#99ebce" fill="none" stroke-width="2">
 <path d="M56 96V57L137 20 218 57V96H56M137 20V96M56 57H218M160 96V70H189V96M80 71H110V84H80Z"/><path stroke-dasharray="3 4" d="M56 100v28m162-28v28M137 20H268M218 96H268"/>
 <path stroke="#ffac74" d="M56 116H218m-156-5-6 5 6 5m150-10 6 5-6 5M255 20v76m-5-70 5-6 5 6m-10 64 5 6 5-6"/></g></svg></div>`+
 index.list.map(i=>line('visit',i.label,'Открыть выезд',i.key)).join('')+
 (v?row(btn('new','Новый выезд'),btn('trial','Пробный')):'')+
 box('<b>Загрузить с телефона</b><p>Откройте «Проект-Т23.zip» и выберите комнату. Для тренировки есть отдельный пробный обход.</p>'+file('new','Новый выезд')+file('trial','Пробный обход'))+
 file('restore','Восстановить копию ZIP')+'<p>Данные хранятся на этом устройстве. После очистки сайта понадобится копия.</p><small id=offline>'+offlineText()+'</small>')
 return
 }
 rebuild()
 let id=v.last,t=by[id],r=rec(id),meta=v.meta
 if(to==='home')return quickHome();if(to==='full')return home();if(to==='quick')return quickCard()
 if(to==='setup'){
 view(v.trial?'Пробный обход':'Подготовка выезда',
 '<span class=tag>611 заданий · 551 уточнение · 128 сверок</span>'+
 box(field('date','Дата',meta.date,'date')+field('author','Исполнитель',meta.author)+field('device','Дальномер / прибор',meta.device)+field('surface','Базовые поверхности',meta.surface,'text','Какое основание и какая грань')+field('house','Состав дома · сверьте 8 комнат и проёмы',meta.house)+btn('ref','Сверить с И01','wide'))+
 box('<b>Единый репер R</b><p>Начало в 1D. X к 1C, Y к П15, Z от R. Свяжите 1A и 1B через П15 с 5A и 5B. Снимите независимую 5C и обратный ход. Различайте основание, видимый потолок и низ конструкции. Чистовые уровни не подставляйте.</p>'+field('datum','Опишите репер',meta.datum)+attach('R'))+
 fold('Памятка Т22','<pre>'+esc(p.memo)+'</pre>'),btn('home','На план')+btn('start','Начать обход','primary'))
 }else if(to==='room'){
 let a=tasks.filter(x=>x.room===room),visible=a.filter(x=>!x.hidden)
 view('№'+room+' · '+name(room),'<p>'+esc(p.layout.rooms[room-1].o.map(o=>o.edge+' · '+o.id).join('　'))+'</p>'+
 row(btn('add','＋ Объект'),btn('z','Все Z'))+
 field('search','Найти по коду или названию')+'<div id=list>'+visible.map(taskLine).join('')+'</div>'+fold('Условно скрыты',a.filter(x=>x.hidden).map(taskLine).join('')),
 btn('home','План')+btn('issues','Вопросы')+btn('first','Начать','primary'))
 }else if(to==='issues'){
 let issues=issueList(),cs=checks(p,v),diff=cs.filter(c=>c.diff!==null&&!c.ok||!c.missing.length&&!c.ok)
 view('Перед уходом','<p class=warn>'+(issues.length||!completeMeta()||cs.some(c=>!c.ok)?'Открыто заданий · '+issues.length+'. Приёмка не завершена.':'Обход завершён. Требуется приёмка специалистом.')+'</p>'+
 (!completeMeta()?btn('setup','Заполнить реквизиты и R','wide'):'')+
 '<p>Специалисту передайте фото, диагонали, перенос R, исключения и все расхождения. Допуски не назначены.</p>'+
 fold('Повторный выезд',tasks.filter(t=>/нет доступа/i.test(t.hidden)||['Пропуск','Нет доступа'].includes(rec(t.id).status)).map(taskLine).join('')||'Нет отмеченных пропусков')+
 fold('Расхождения формул · '+diff.length,diff.map(checkLine).join('')+tasks.filter(t=>{let r=rec(t.id);return valid(r.value)&&valid(r.repeat)&&num(r.value)!==num(r.repeat)}).map(taskLine).join(''))+
 fold('128 сверок + 24 по центру',cs.map(checkLine).join(''))+
 rooms.map(n=>{
 let a=issues.filter(x=>by[x.id].room===n)
 return fold('№'+n+' · '+name(n)+'　'+a.length,a.map(x=>taskLine(by[x.id])).join(''))
 }).join(''),btn('home','План')+btn('backup','Копия ZIP','primary'))
 }else if(to==='gallery'){
 view('Фотографии',Object.entries(v.records).filter(([,r])=>r.photos?.length).map(([id])=>box(btn(id==='R'?'setup':'card',esc(id),'wide',id)+photos(id))).join('')||'Пока нет снимков',btn('home','К плану'))
 }else if(to==='backup'){
 view('Резервная копия',box('<b>'+esc(index.list.find(i=>i.key===v.key).label)+'</b><p>Полный ZIP включает проект, историю, снимки, CSV и отчёт для печати. Можно сохранить черновик.</p>'+btn('export','Подготовить ZIP','wide primary')+'<div id=download></div>')+
 box('<b>Восстановление</b><p>Копия откроется отдельным выездом.</p>'+file('restore','Выбрать ZIP'))+
 '<p>'+offlineText()+' · '+quota+'</p><p>Очистка данных сайта и нехватка памяти могут удалить записи. Храните ZIP в отдельной папке после каждой комнаты.</p>'+btn('visits','Все выезды','wide'),btn('home','К плану'))
 }else if(to==='card')card(t,r)
}
function card(t,r){
 let id=t.id,mm=t.unit==='мм',isBase=p.baseIds.has(id)
 let measure=(k,label)=>row(field(k,label,r[k],'num','—'),btn('sign','±','sign',k))
 let input=t.options?'<label>Выберите ответ<select data-key=value><option value="">Не указано</option>'+t.options.map(o=>'<option '+(o===r.value?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select></label>':
 mm?measure('value','Размер, мм')+measure('repeat','Независимый повтор, мм')+'<div id=delta></div>'+(section(t)?field('section','Высота сечения, мм',r.section,'num'):''):
 t.photoOnly?'':t.group?fold('Подпункты · '+children(t).length,children(t).map(taskLine).join('')):field('value','Описание',r.value)
 let same=tasks.find(x=>x.id!==t.id&&x.room===t.room&&x.base===t.base&&rec(x.id).photos?.length)
 let history=(r.history||[]).slice(-20).reverse().map(h=>'<p>'+new Date(h.at).toLocaleTimeString()+' · '+esc([h.value,h.repeat,h.note,h.status].filter(Boolean).join(' / '))+'</p>').join('')
 view('',`<div class=step>${v.trial?'ПРОБА　':''}${v.z?'Z　':''}№${t.room} · ${esc(name(t.room))}　/　${esc(id)}</div>
 <h2>${esc(t.title)}</h2>${miniPlan(p.layout,t)}
 <small>${esc(t.base)} · ${esc(t.condition||t.note||'Обход от A по часовой стрелке')}</small>`+
 (t.hidden?'<p class=warn>'+esc(t.hidden)+'</p>'+btn('origin','К условиям','wide'):'')+
 (r.status&&r.status!=='Готово'?'<p class=warn>'+esc(r.status+' · '+r.reason)+'</p>'+btn('return','Вернуть в работу','wide'):'')+
 input+(t.photoOnly?attach(id):'')+
 (same&&!t.photoOnly&&!r.photos?.length&&(isBase||t.photo)?btn('link','Те же точки · фото '+esc(same.id),'wide',rec(same.id).photos[0]):'')+
 (!t.options&&!t.photoOnly?row(field('from','Откуда',r.from),field('to','Куда',r.to))+field('surface','Поверхность',r.surface,'text',v.meta.surface):'')+
 field('note','Пояснение / отличие',r.note)+field('reviewer','Проверяющий',r.reviewer)+
 (t.photoOnly?'':fold(t.photo||isBase?'Фото · '+(r.photos?.length||0)+'　'+esc(t.photo):'Добавить фотографию',attach(id)+btn('reuse','Привязать снимок комнаты','wide'),!!r.photos?.length))+
 '<div id=validation></div>'+
 fold('Контроль и ориентиры','<p>'+esc(t.control||t.condition)+'</p><p>Смотрите на стену из комнаты. Неясное место отметьте касанием на снимке. Скрытые размеры оставьте открытыми.</p>'+row(btn('ref','И01'),btn('pdf','Т22'))+checks(p,v).filter(c=>c.ids.includes(id)).map(checkLine).join(''))+
 row(btn('room','Список'),btn('add','＋ Объект'),btn('undo','Отменить'))+
 fold('История · '+(r.history?.length||0),history||'Изменений нет'),
 btn('back','Назад')+btn('photo','Фото')+btn('skip','Пропустить')+btn('next','Далее','primary'))
 feedback()
}
function feedback(){
 let t=by[v.last],r=rec(v.last)
 $('#validation').textContent=missing(t)?'Осталось · '+missing(t):'✓ Проверено'
 if($('#delta'))$('#delta').textContent=valid(r.value)&&valid(r.repeat)?'Разница · '+Number((num(r.value)-num(r.repeat)).toPrecision(12))+' мм':''
}
async function advance(){
 rebuild()
 let t=by[v.last],id=t.id,r=rec(id)
 if(t.hidden)return skip()
 if(r.status==='Неприменимо'&&r.rule)return warn('Условия изменились. Верните запись в работу.')
 if(t.group){
 let list=children(t)
 await change(id,{value:list.map(x=>x.id+' = '+(rec(x.id).value||rec(x.id).status||'—')).join(' | ')})
 }
 if(t.photoOnly&&r.photos?.length&&!r.value)await change(id,{value:t.title})
 let why=missing(t,false)
 if(why){warn('Заполните или пропустите · '+why);feedback();return}
 if(r.status==='Неприменимо')return next()
 await change(id,{status:'Готово',reason:''})
 next()
}
function skip(){
 let t=by[v.last],r=rec(t.id)
 pop('<h2>Оставить вопрос</h2><select id=kind><option>Пропуск</option><option>Нет доступа</option>'+
 (/нет доступа|скрыт|нет ответа|не подтвержден/i.test(t.hidden)?'':'<option '+(t.hidden?'selected':'')+'>Неприменимо</option>')+'</select>'+
 '<label>Основание<input id=reason value="'+esc(t.hidden||r.reason)+'"></label><label>Проверяющий для исключения<input id=checker value="'+esc(r.reviewer)+'"></label><p id=err></p>'+btn('defer','Сохранить и продолжить','wide primary'))
}
async function restore(file){
 const f=await unpack(file)
 assert(f['visit.json']&&f['project.zip'],'Выберите резервную копию выезда')
 let data=JSON.parse(await f['visit.json'].text())
 for(let [path,b] of Object.entries(f))if(path.startsWith('Фото/')){
 let type=path.split('.').pop()
 assert(/^(jpeg|png|heic|heif|webp|avif|gif)$/.test(type))
 f[path]=b.slice(0,b.size,'image/'+type)
 }
 assert(data.version===1&&data.visit.records&&data.visit.meta&&Array.isArray(data.visit.custom))
 for(let path of data.paths)assert(f[path],'Нет файла '+path)
 await create(f['project.zip'],data.visit.trial,data.visit,f)
 warn('Копия восстановлена как отдельный выезд')
}
async function backup(){
 rebuild();let a=$('#download');a.textContent='Подготовка…'
 let original=structuredClone(v),snapshot=structuredClone(original)
 for(let t of tasks){
 let r=snapshot.records[t.id]
 if(!r)continue
 if(t.group)r.value=children(t).map(x=>x.id+' = '+(rec(x.id).value||rec(x.id).status||'—')).join(' | ')
 if(r.status==='Готово'&&missing(t))r.status='На проверку'
 }
 let files={'project.zip':source,...reports(p,snapshot,tasks,issueList())}
 let paths=new Set()
 for(let r of Object.values(snapshot.records))for(let entry of [r,...r.history||[]])for(let k of entry.photos||[])paths.add(k)
 for(let k of paths){files[k]=await read(snapshot.key+'/'+k);assert(files[k],'Не найден '+k)}
 files['visit.json']=JSON.stringify({version:1,visit:original,paths:Object.keys(files)})
 let blob=await pack(files)
 readyFile=new File([blob],'ДОМ-'+(original.trial?'Проба-':'')+date()+'-'+Date.now()+'.zip',{type:'application/zip'})
 let url=URL.createObjectURL(readyFile);urls.push(url)
 a.innerHTML='<a class=file download="'+readyFile.name+'" href="'+url+'">Скачать ZIP · '+(blob.size/1048576).toFixed(1)+' МБ</a>'+(navigator.canShare?.({files:[readyFile]})?btn('share','Сохранить в Файлы…','wide'):'')
}
async function addPhotos(files){
 let id=page==='setup'?'R':v.last,paths=[],entries=[]
 for(let b of files){
 assert(b.size&&/^image\/(jpeg|png|heic|heif|webp|avif|gif)$/i.test(b.type),'Выберите снимок JPEG, PNG, HEIC или WebP')
 let path='Фото/'+(id==='R'?'Репер':room)+'/'+id+'/'+uuid()+'.'+b.type.slice(6)
 paths.push(path);entries.push([v.key+'/'+path,b])
 }
 if(!paths.length)return
 let additional=files.reduce((s,f)=>s+f.size,0)
 let current=Object.values(v.records).flatMap(r=>r.photos||[])
 if(current.length&&v.bytes+additional>3800000000)throw Error('Сохраните ZIP и продолжайте в новом выезде. Архив близок к 4 ГБ.')
 v.bytes=(v.bytes||0)+additional
 let old=rec(id)
 try{await change(id,{status:'',reviewer:'',photos:[...old.photos||[],...paths]},entries)}
 catch(e){v.records[id]=old;v.bytes-=additional;throw e}
 show(page);quotaCheck();warn('Фото сохранено')
}
function custom(){
 pop('<h2>Новый объект · №'+room+'</h2><select id=type>'+['Окно','Проход','Ниша','Выступ','Перепад','Инженерный вывод'].map(s=>'<option>'+s+'</option>').join('')+'</select><label>Стена и отличие от И01<input id=where></label>'+btn('insert','Добавить задания','wide primary'))
}
async function insert(){
 let base=$('#where').value.trim(),label=$('#type').value
 if(!base)return $('#where').focus()
 let parent=room+'-X'+(v.custom.length+1)
 let fields=['Описание и назначение','X от 1D','Y от 1D','Z от R','Ширина или диаметр','Глубина','Высота','Доступ и препятствия','Фото']
 if(['Окно','Проход'].includes(label))fields.push('До первого края','Ширина внизу','Ширина вверху','Высота слева','Высота справа','Толщина стены','Открывание и секции')
 fields.forEach((s,i)=>v.custom.push({id:i?parent+'-'+i:parent,parent:i?parent:undefined,base,room,title:label+' · '+s,unit:[0,7,8,15].includes(i)?'описание':'мм',photoOnly:i===8}))
 await persist();rebuild();openCard(parent)
}
function offlineText(){return offline?'✓ Приложение доступно офлайн':'Офлайн-загрузка не подтверждена'}
async function zoom(k){
 let b=await read(v.key+'/'+k),url=URL.createObjectURL(b);urls.push(url)
 let marks=v.marks?.[k]||[]
 pop('<div style="position:relative" id=picture><img style="display:block;width:100%" id=full src="'+url+'">'+marks.map(([x,y])=>'<b style="position:absolute;left:'+Number(x)+'%;top:'+Number(y)+'%;transform:translate(-50%,-50%);border:3px solid white;box-shadow:0 0 0 3px #f46932;border-radius:50%;width:22px;height:22px"></b>').join('')+'</div><p>Коснитесь снимка, чтобы отметить место. Оригинал сохраняется.</p>'+btn('unmark','Отменить метку','wide',k))
 $('#full').onclick=async e=>{let b=e.target.getBoundingClientRect();v.marks??={};v.marks[k]=[...marks,[(e.clientX-b.left)*100/b.width,(e.clientY-b.top)*100/b.height]];await persist();zoom(k)}
}
async function action(a,k){
 let id=v?.last,t=by[id],r=v&&rec(id)
 if(a.startsWith('q')){modal.close();return qAction(a,k)}
 if(a==='full')return show('full')
 if(a==='room'&&page==='home')return qAction('qRoom',k)
 switch(a){
 case 'close':return modal.close()
 case 'home':case 'setup':case 'backup':case 'gallery':case 'issues':case 'visits':return show(a)
 case 'visit':return activate(k)
 case 'new':case 'trial':return create(source,a==='trial')
 case 'start':
 if(!completeMeta())return warn('Заполните реквизиты и добавьте фото R')
 navigator.storage?.persist?.().catch(()=>{})
 case 'resume':return openCard(t?id:queue()[0].id)
 case 'card':return openCard(k)
 case 'room':room=k||t?.room||room;v.z=false;persist();return show('room')
 case 'first':v.z=false;return openCard((queue().find(x=>x.room===room&&rec(x.id).status!=='Готово')||queue().find(x=>x.room===room)).id)
 case 'z':warn('Снимайте от одного положения прибора и единого R');v.z=true;return openCard((queue().find(x=>rec(x.id).status!=='Готово')||queue()[0]).id)
 case 'back':while(v.trail.length&&!by[v.trail.at(-1)])v.trail.pop();return v.trail.length?openCard(v.trail.pop(),false):show('room')
 case 'next':return advance()
 case 'photo':return pop(attach(id).replace(/<div class=grid>.*?<\/div>/,'')+btn('reuse','Привязать снимок комнаты','wide'))
 case 'zoom':return zoom(k)
 case 'unmark':v.marks?.[k]?.pop();await persist();return zoom(k)
 case 'reuse':{
 let paths=[...new Set(Object.values(v.records).flatMap(x=>x.photos||[]).filter(s=>s.startsWith('Фото/'+room+'/')))]
 pop('<p>Привязывайте снимок только при совпадении поверхностей и точек.</p><div class=grid>'+paths.map(s=>btn('link','<img class=thumb data-img="'+esc(s)+'">','',s)).join('')+'</div>')
 modal.querySelectorAll('[data-img]').forEach(loadImg);return
 }
 case 'link':await change(id,{status:'',reviewer:'',photos:[...new Set([...r.photos||[],k])]});return show(v.quick?'quick':'card')
 case 'origin':return openCard(tasks.find(x=>x.id.startsWith(id.split('-').slice(0,2).join('-')+'-')&&x.options&&!x.hidden)?.id||t.parent)
 case 'sign':{
 let el=$('[data-key='+k+']');el.value=el.value.startsWith('-')?el.value.slice(1):'-'+el.value;el.dispatchEvent(new Event('input',{bubbles:true}));el.focus();return
 }
 case 'skip':return skip()
 case 'defer':{
 let status=$('#kind').value,reason=$('#reason').value.trim(),reviewer=$('#checker').value.trim()
 if(!reason||status==='Неприменимо'&&!reviewer)return $('#err').textContent='Нужно основание, для исключения также проверяющий'
 await change(id,{status,reason,reviewer,rule:t.hidden||''})
 return t.hidden?show('issues'):next()
 }
 case 'return':await change(id,{status:'',reviewer:'',reason:'',rule:''});return show('card')
 case 'undo':{
 let h=r.history?.at(-1)
 if(!h)return warn('Нет правок для отмены')
 let {at,...prev}=h;v.records[id]={...prev,history:r.history.slice(0,-1)}
 await persist(id);return show('card')
 }
 case 'export':return backup()
 case 'share':return navigator.share({files:[readyFile]})
 case 'add':return custom()
 case 'insert':return insert()
 case 'ref':case 'pdf':{
 let pdf=a==='pdf',url=URL.createObjectURL(new Blob([p.files[pdf?'Т22/Т22-Обмеры.pdf':'И01.jpg']],{type:pdf?'application/pdf':'image/jpeg'}))
 urls.push(url)
 if(pdf)window.open(url,'_blank','noopener')
 else pop('<img alt="План И01" src="'+url+'"><a target="_blank" rel="noopener" class=file href="'+url+'">Увеличить</a>')
 }
 }
}
document.addEventListener('click',e=>{
 let b=e.target.closest('[data-a],[data-room]')
 if(!b)return
 if(b.disabled)return
 b.disabled=true
 action(b.dataset.room?'room':b.dataset.a,b.dataset.room||b.dataset.id).catch(e=>{if(e.name!=='AbortError')error(e)}).finally(()=>b.disabled=false)
})
document.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.matches('main input[data-key]')&&page==='card'){
 let inputs=[...main.querySelectorAll('input[data-key]')],next=inputs[inputs.indexOf(e.target)+1]
 e.preventDefault();if(next)next.focus();else e.target.blur()
 }
 if(e.target.dataset.room&&['Enter',' '].includes(e.key)){e.preventDefault();action('room',e.target.dataset.room)}})
document.addEventListener('input',e=>{
 if(e.target.id==='qText')return draft(e.target.value)
 let k=e.target.dataset.key,x=e.target.value
 if(!k)return
 if(k==='search'){
 for(let b of $('#list').children)b.hidden=!b.textContent.toLowerCase().includes(x.toLowerCase())
 return
 }
 if(page==='setup'){v.meta[k]=x;persist().catch(()=>{});return}
 let id=v.last
 if(v.drafts)delete v.drafts[id]
 let edited=rec(id).status==='Готово'&&k!=='reviewer'
 if(edited&&$('[data-key=reviewer]'))$('[data-key=reviewer]').value=''
 change(id,{[k]:x,status:'',...(edited?{reviewer:''}:{}),...(k==='value'&&rec(id).status==='Готово'&&by[id].unit==='мм'?{repeat:''}:{})}).catch(()=>{})
 if(k==='value'&&$('[data-key=repeat]'))$('[data-key=repeat]').value=rec(id).repeat||''
 feedback()
})
document.addEventListener('change',async e=>{
 let input=e.target,a=input.dataset.file
 if(!a||!input.files.length)return
 let files=[...input.files];input.value=''
 try{
 if(a==='restore')await restore(files[0])
 else if(a==='new'||a==='trial')await create(files[0],a==='trial')
 else await addPhotos(files)
 }catch(e){modal.close();error(e)}
})
if(window.visualViewport){
 const adjust=()=>foot.style.bottom=Math.max(0,innerHeight-visualViewport.height-visualViewport.offsetTop)+'px'
 visualViewport.addEventListener('resize',adjust);visualViewport.addEventListener('scroll',adjust)
}
async function boot(){
 if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{offline=true;if($('#offline'))$('#offline').textContent=offlineText()}).catch(error)
 await openDB();index=await read('index')||index
 if(index.active)await activate(index.active)
 else{status('Локально');show('visits')}
 quotaCheck()
}
boot().catch(error)


// Обход 2.0. Однократный ввод не подтверждает полную ведомость Т23.
const stages=['Основной','Детальный','Инженерный']
function basic(t){
 return /^\d-(?:[A-H]{2}|D[A-H]{2}|M-2)$/.test(t.id)||
 /^\d-[^-]+-1-kind$/.test(t.id)||
 (p.baseIds.has(t.id)&&t.base.includes(' / ')&&/-[13567]$/.test(t.id))
}
function quickList(){
 return tasks.filter(t=>!t.hidden&&!t.group&&!t.photoOnly&&rec(t.id).status!=='Неприменимо'&&
 (basic(t)?0:/^\d-S[3-6](?:-|$)/.test(t.id)?2:1)===(v.stage||0))
}
function taken(t){
 let r=rec(t.id)
 return !['Пропуск','Нет доступа'].includes(r.status)&&!Object.hasOwn(v.drafts||{},t.id)&&
 (t.options?t.options.includes(r.value):t.unit==='мм'?valid(r.value):!!r.value?.trim())
}
function labelQuick(t){
 let [n,k,f]=t.id.split('-')
 if(!basic(t))return t.title
 if(t.options)return 'Что здесь установлено?'
 if(k==='M')return 'Высота в центре комнаты'
 if(!f)return k.length===3?'Диагональ '+t.base:'Длина стены '+k
 return ({1:'От угла до проёма',3:'Ширина проёма посередине',5:'От проёма до угла',6:'Высота проёма слева',7:'Высота проёма справа'})[f]||t.title
}
function quickProblems(){
 return checks(p,v).flatMap(c=>{
 if(c.ids.some(id=>!taken(by[id])))return []
 if(c.diff!=null)return c.ok?[]:[c]
 if(c.ids.length!==4||!c.state.includes('сечения'))return []
 let values=c.ids.map(id=>num(rec(id).value))
 let diff=Number(values.reduce((a,b)=>a-b).toFixed(6))
 return diff?[{...c,diff,kind:'Если мерили на одной высоте, стена и сумма частей отличаются'}]:[]
})
}
function quickLine(t){
 return line('qGo',labelQuick(t),t.base+' · '+(taken(t)?rec(t.id).value+(t.unit==='мм'?' мм':''):rec(t.id).status||'Осталось снять'),t.id)
}
function quickHome(summary=false){
 let list=quickList(),left=list.filter(t=>!taken(t)),skips=left.filter(t=>rec(t.id).status==='Пропуск'),problems=quickProblems()
 let ratios={},done=0
 let rows=rooms.map(n=>{
 let all=list.filter(t=>t.room===n),k=all.filter(taken).length
 ratios[n]=all.length?k/all.length:0;if(k===all.length&&k)done++
 return line('qRoom',(ratios[n]===1?'✓ ':'')+name(n),k+' из '+all.length,n)
 }).join('')
 let target=left.find(t=>t.id===v.last)||left.find(t=>rec(t.id).status!=='Пропуск')||left[0]
 let actions=target?btn('qGo',(list.length===left.length&&!v.last?'Начать':'Продолжить')+' · '+esc(name(target.room))+' →','wide primary',target.id):btn('backup','Сохранить ZIP','wide primary')
 let menu=fold('Настройки и полный журнал',btn('qStage','Сменить этап','wide')+btn('setup','Реквизиты выезда','wide')+btn('full','Все задания и проверка','wide')+btn('gallery','Фотографии','wide')+btn('visits','Сменить выезд','wide'))
 let head='<div class=step>'+(v.trial?'ПРОБА · ':'')+stages[v.stage||0]+' обход</div><h1>'+(summary?'Итоги обхода':done+' из 8 комнат')+'</h1><progress max="'+list.length+'" value="'+(list.length-left.length)+'"></progress><p>Записано '+(list.length-left.length)+' · Пропущено '+skips.length+'</p>'
 let checksUI=problems.map(c=>fold(esc(c.kind)+' · '+(c.diff>0?'+':'')+c.diff+' мм',c.ids.map(i=>line('qGo',name(by[i].room)+' · '+labelQuick(by[i]),rec(i).value+' мм',i)).join(''))).join('')
 if(summary)return view('',head+'<p>Один ввод — предварительный результат. Сверка цепей требует одинаковой высоты сечения. Для приёмки откройте полный журнал.</p>'+btn('backup','Сохранить результаты','wide primary')+checksUI+rooms.map(n=>{
 let l=left.filter(t=>t.room===n)
 return l.length?fold(esc(name(n))+' · осталось '+l.length,l.map(quickLine).join('')):''
 }).join('')+menu,btn('home','На план')+btn('qStage','Другой этап'))
 view('',head+actions+(problems.length?btn('qSummary','Перепроверить · '+problems.length,'wide warn'):'')+
 box('<b>Выберите комнату</b>'+housePlan(p.layout,target?.room||room,ratios)+'<small>Оранжевая стрелка в задании покажет направление замера.</small>')+rows+menu,
 btn('qStage','Этапы')+btn('qSummary','Итоги')+btn('backup','Сохранить','primary'))
}
function quickCard(){
 let t=by[v.last],list=quickList().filter(x=>x.room===room),r=rec(v.last)
 if(!t||!list.includes(t))return show('home')
 let value=v.drafts?.[t.id]??r.value??''
 let keyboard='<div class=pad>'+['1','2','3','4','5','6','7','8','9',',','0','⌫'].map(x=>btn('qKey',x,'',x)).join('')+'</div>'
 let control=t.options?t.options.length<=7?'<div class=choices>'+t.options.map(o=>btn('qChoice',esc(o),o===value?'primary':'',o)).join('')+'</div>':
 '<label>Количество<select id=qText><option value="">Выберите</option>'+t.options.map(o=>'<option '+(o===value?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select></label>':
 t.unit==='мм'?'<div class=reading>'+btn('qKey','±','','±')+'<input id=qText inputmode=none aria-label="Размер в мм" placeholder="—" value="'+esc(value)+'"><b>мм</b></div>'+keyboard:
 '<textarea id=qText placeholder="Короткий ответ">'+esc(value)+'</textarea>'
 view('', '<div class=quick><div class=row>'+btn('home','План')+btn('qList',esc(name(room))+' ▾')+'<b>'+(list.indexOf(t)+1)+' / '+list.length+'</b></div>'+
 '<h2>'+esc(labelQuick(t))+'</h2>'+miniPlan(p.layout,t)+'<small>'+esc(t.base)+(v.trial?' · Проба':'')+'</small>'+control+
 fold('Ещё · '+esc(t.id),btn('qUndo','Отменить ввод','wide')+btn('qDetail','Повтор, сечение и заметки','wide')+photos(t.id))+'</div>',
 btn('qPrev','Назад')+btn('photo','Фото'+(r.photos?.length?' ✓':''))+btn('qSkip','Пропуск')+btn('qNext','Далее','primary'))
}
function draft(x){
 let t=by[v.last]
 if(t.unit==='мм'&&!/^-?\d{0,9}([.,]\d{0,4})?$/.test(x))return
 v.drafts??={};v.drafts[t.id]=x
 persist().catch(()=>{})
}
function qGo(id){
 if(!by[id])return show('home')
 v.last=id;room=by[id].room;v.quick=true;v.z=false
 persist();show('quick')
}
async function qAction(a,k){
 let id=v.last,t=by[id],r=rec(id),list=quickList(),local=list.filter(x=>x.room===room)
 switch(a){
 case 'qStage':return pop('<h2>Что измеряем?</h2>'+['Стены, проёмы, диагонали и высота','Откосы, отметки, ниши и прочие детали','Вода, отопление, воздух и электрика'].map((s,i)=>line('qMode',stages[i],s,i)).join(''))
 case 'qMode':v.stage=+k;await persist();return show('home')
 case 'qSummary':page='summary';document.body.classList.remove('compact');return quickHome(true)
 case 'qList':return pop('<h2>'+esc(name(room))+'</h2>'+local.map(quickLine).join(''))
 case 'qRoom':{
 room=k;let items=list.filter(x=>x.room===k),first=items.find(x=>!taken(x)&&rec(x.id).status!=='Пропуск')||items.find(x=>!taken(x))
 return first?qGo(first.id):pop(items.map(quickLine).join('')||'Здесь нет заданий этого этапа')
 }
 case 'qGo':return qGo(k)
 case 'qPrev':return local.indexOf(t)>0?qGo(local[local.indexOf(t)-1].id):show('home')
 case 'qUndo':if(v.drafts)delete v.drafts[id];await persist();return quickCard()
 case 'qDetail':if(Object.hasOwn(v.drafts||{},id))return warn('Сначала нажмите «Далее» или отмените ввод');return openCard(id)
 case 'qKey':{
 let el=$('#qText'),x=el.value
 if(!Object.hasOwn(v.drafts||{},id)&&/\d/.test(k))x=''
 draft(k==='⌫'?x.slice(0,-1):k==='±'?x.startsWith('-')?x.slice(1):'-'+x:x+k)
 el.value=v.drafts?.[id]??r.value??'';return
 }
 }
 let value=a==='qChoice'?k:($('#qText')?.value.trim()??r.value??'')
 let skip=a==='qSkip'
 if(a==='qConfirm')value=k;if(a==='qDefer')skip=true
 if(!skip&&(t.options?!t.options.includes(value):t.unit==='мм'?!valid(value):!value))return warn('Введите ответ или нажмите «Пропуск»')
 if((skip||value!==r.value)&&r.value&&a!=='qConfirm'&&a!=='qDefer'){
 return pop('<h2>Изменить запись?</h2><p>Было '+esc(r.value)+' · '+(skip?'пропустить':'новое значение '+esc(value))+'. Предыдущая запись останется в истории.</p>'+btn(skip?'qDefer':'qConfirm','Подтвердить','wide primary',value))
 }
 modal.close()
 if(v.drafts)delete v.drafts[id]
 if(skip)await change(id,{status:'Пропуск',reason:'Вернуться при обходе',reviewer:''})
 else if(value!==r.value||r.status==='Пропуск')await change(id,{value,status:'Черновик',repeat:'',reviewer:'',reason:'',rule:''})
 else await persist()
 rebuild()
 let updated=quickList(),pos=updated.findIndex(x=>x.id===id)
 let next=updated.slice(pos+1).find(x=>!taken(x)&&rec(x.id).status!=='Пропуск')
 let proceed=()=>next?.room===room?qGo(next.id):show('home')
 let issue=quickProblems().find(c=>c.ids.includes(id))
 if(issue){
 proceed()
 return pop('<h2>Проверьте размер</h2><p>'+esc(issue.kind)+' · разница '+issue.diff+' мм</p>'+btn('qGo','Перемерить','wide primary',id)+btn('close','Отложить','wide'))
 }
 return proceed()
}





