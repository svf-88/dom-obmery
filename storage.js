const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true})
const assert=(ok,msg='Архив повреждён или несовместим')=>{if(!ok)throw Error(msg)}
let db
async function openDB(){
 db=await new Promise((ok,no)=>{
 let q=indexedDB.open('dom-survey',1)
 q.onupgradeneeded=()=>q.result.createObjectStore('files')
 q.onsuccess=()=>ok(q.result); q.onerror=()=>no(q.error)
 })
 db.onversionchange=()=>db.close()
}
function store(entries){
 return new Promise((ok,no)=>{
 let tx=db.transaction('files','readwrite')
 tx.oncomplete=ok;tx.onabort=()=>no(tx.error)
 try{for(let [k,v] of entries)tx.objectStore('files').put(v,k)}catch(e){tx.abort();no(e)}
 })
}
function read(k){
 return new Promise((ok,no)=>{
 let q=db.transaction('files').objectStore('files').get(k)
 q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)
 })
}
function parseProject(files){
 function table(path,count,keys){
 let a=dec.decode(files[path]).trim().split(/\r?\n/).map(line=>line.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(s=>s.replace(/^"|"$/g,'').replaceAll('""','"')))
 let h=a.shift()
 assert(a.length===count&&a.every(r=>r.length===h.length)&&h.length===keys.length,path+' · нарушено число строк или столбцов')
 return [h,a.map(r=>Object.fromEntries(keys.map((k,i)=>[k,r[i]])))]
 }
 let [header,base]=table('Т23/Для-выезда.csv',611,['id','room','base','title','unit','photo','control',...Array.from({length:14},(_,i)=>'c'+i)])
 let [,extra]=table('Т23/Мастер/Уточнения.csv',551,['id','parent','base','condition','title','unit'])
 let [h,f]=table('Т23/Проверки-до-выезда.csv',128,['kind','formula','delta','state','missing'])
 let ids=new Set()
 for(let t of [...base,...extra]){
 assert(/^[а-яёa-z0-9-]+$/i.test(t.id)&&!ids.has(t.id),'Пустой, неверный или повторный ID '+t.id)
 ids.add(t.id)
 }
 for(let t of extra)assert(base.some(b=>b.id===t.parent),'Нет родителя '+t.parent)
 assert(header[0]==='ID'&&base.every(t=>/^[1-8]$/.test(t.room))&&files['И01.jpg']&&files['Т22/Т22-Обмеры.pdf'])
 assert(files['layout.json'],'Выберите Проект-Т23.zip с подготовленным SVG-планом')
 const layout=JSON.parse(dec.decode(files['layout.json']))
 assert(layout.rooms.length===8)
 return {header,base,extra,formulas:f.map(x=>Object.values(x)),layout,memo:dec.decode(files['Т22/памятка.md'])}
}
// ZIP32 STORE. Process one image at a time, keeping the large payloads as Blob slices.
const crcTable=Uint32Array.from({length:256},(_,c)=>{for(let i=8;i--;)c=c&1?0xedb88320^(c>>>1):c>>>1;return c})
async function crc(blob){
 let c=-1
 for(let i=0;i<blob.size;i+=1048576)for(let b of new Uint8Array(await blob.slice(i,i+1048576).arrayBuffer()))c=crcTable[(c^b)&255]^(c>>>8)
 return (~c)>>>0
}
function bytes(...values){
 let a=[]
 for(let n of values)Array.isArray(n)?a.push(n[0]&255,n[0]>>>8&255,n[0]>>>16&255,n[0]>>>24&255):a.push(n&255,n>>>8&255)
 return Uint8Array.from(a)
}
async function pack(files){
 let data=[],dir=[],offset=0,size=0,n=Object.keys(files).length
 for(let [key,b] of Object.entries(files)){
 let name=enc.encode(key),file=b instanceof Blob?b:new Blob([b]),len=file.size
 let header=bytes(20,2048,0,0,33,[await crc(file)],[len],[len],name.length,0)
 data.push(bytes([0x04034b50]),header,name,file)
 dir.push(bytes([0x02014b50],20),header,bytes(0,0,0,[0],[offset]),name)
 offset+=30+name.length+len;size+=46+name.length
 }
 assert(offset+size<4294967295&&n<65535,'Превышен предел ZIP32. Сохраните копию до 4 ГБ.')
 return new Blob([...data,...dir,bytes([0x06054b50],0,0,n,n,[size],[offset],0)],{type:'application/zip'})
}
async function unpack(file){
 const view=async(i,n)=>new DataView(await file.slice(i,i+n).arrayBuffer())
 let end=await view(file.size-22,22)
 assert(end.getUint32(0,true)===0x06054b50)
 let pos=end.getUint32(16,true),files=Object.create(null)
 for(let i=0;i<end.getUint16(10,true);i++){
 let d=await view(pos,46),u=k=>d.getUint16(k,true),v=k=>d.getUint32(k,true)
 assert(v(0)===0x02014b50&&u(10)===0)
 let name=dec.decode(await file.slice(pos+46,pos+46+u(28)).arrayBuffer())
 assert(!files[name]&&!name.includes('..')&&!name.startsWith('/'))
 let start=v(42)+30+u(28),b=file.slice(start,start+v(24))
 assert(b.size===v(24)&&await crc(b)===v(16),'Повреждён файл '+name)
 files[name]=b;pos+=46+u(28)+u(30)+u(32)
 }
 return files
}
