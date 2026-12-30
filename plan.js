// Coordinates belong to the imported schematic. They never enter measurement fields.
(() => {
  const ink='#142d3c', green='#007865', mint='#d6f5e8', hot='#f46932', pale='#eff5f5', white='#fff'
  const abc='ABCDEFGH', esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
  const line=([x,y],[a,b],clr=ink,w=2,dash='')=>
    `<line x1="${+x}" y1="${+y}" x2="${+a}" y2="${+b}" stroke="${clr}" stroke-width="${w}" stroke-dasharray="${dash||'none'}"/>`
  const dot=([x,y],r,fill=white,stroke='none',w=1)=>
    `<circle cx="${+x}" cy="${+y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`
  const label=([x,y],t,size=12,color=ink)=>
    `<text x="${+x}" y="${+y}" dy=".35em" text-anchor="middle" font-family="system-ui,sans-serif" font-size="${size}" font-weight="700" fill="${color}">${esc(t)}</text>`
  const shape=(pts,fill,stroke=ink,w=2)=>
    `<polygon points="${pts.map(([x,y])=>[+x,+y]).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round"/>`
  const arrow=([x,y],[u,v],clr=hot)=>{
    const d=Math.hypot(u-x,v-y)
    if(!d)return dot([x,y],4,clr)
    const a=(u-x)/d,b=(v-y)/d,h=Math.min(8,d*.5)
    return line([x,y],[u-h*.55*a,v-h*.55*b],clr,3)+dot([x,y],3.1,clr,white,1)
      +shape([[u,v],[u-a*h-b*h*.55,v-b*h+a*h*.55],[u-a*h+b*h*.55,v-b*h-a*h*.55]],clr,clr,.6)
  }
  const diagram=(vb,body,aria,style='')=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="100%" aria-label="${esc(aria)}" style="display:block;${style}">${body}</svg>`
  function gap(a,b,key,w){
    const isWindow=key.startsWith('О')
    return line(a,b,white,w+2)+line(a,b,isWindow?'#147c9e':green,isWindow?w:1.6,isWindow?'':'5 3')+
      (isWindow?line(a,b,white,w*.4):'')
  }
  window.housePlan=(layout,selectedRoom,progress={})=>{
    if(!layout?.rooms)return 'Загрузите проект со схемой Т22'
    let walls='',holes='',buttons=''
    layout.rooms.forEach(({name,v,c,o},i)=>{
      const n=i+1, current=+selectedRoom===n, ratio=Math.min(1,Math.max(0,+progress[n]||0))
      const [x,y]=c.map(Number)
      walls+=`<g data-room="${n}" style="cursor:pointer">${shape(v,current?mint:ratio===1?'#e4f6ed':pale,current?green:ink,6)}</g>`
      holes+=o.map(t=>gap(t.a,t.b,t.id,7)).join('')
      buttons+=`<g data-room="${n}" tabindex="0" role="button" aria-label="№${n} · ${esc(name)}, ${Math.round(ratio*100)}%" style="cursor:pointer;outline-offset:-6px">
      <rect x="${x-51}" y="${y-51}" width="102" height="102" rx="18" fill="transparent"/>
      ${dot(c,27,current?green:white,current?green:'#c6d9db',2)}
      <circle cx="${x}" cy="${y}" r="31" pathLength="100" stroke="${green}" stroke-width="5" stroke-dasharray="${ratio*100} 100" transform="rotate(-90 ${x} ${y})" fill="none"/>
      ${label(c,n,32,current?white:ink)}</g>`
    })
    const entrance=layout.rooms.flatMap(r=>r.o).find(t=>t.id==='ВХ')
    if(entrance){
      const x=(+entrance.a[0]+ +entrance.b[0])/2,y=+entrance.a[1]
      holes+=shape([[x,y+8],[x-11,y+25],[x+11,y+25]],hot,hot)+label([x,y+44],'ВХ',22)
    }
    return diagram('0 12 585 523',walls+'<g pointer-events="none">'+holes+'</g>'+buttons,'И01 · Выберите комнату. Схема без масштаба','max-height:42vh;touch-action:manipulation')
  }

  // Elevation as seen when facing the wall from inside the room.
  function opening(o,code,title){
    const outside=/снаружи|наружн.*проёма|наружн.*порога|площадки|наружный вид/i.test(title)
    const [l,r]=outside?[...o.edge].reverse():o.edge
    const widths={2:73,3:50,4:27}
    const basic={
      1:[5,50,33,50,`Угол ${l} → левый край ${o.id}. Считайте от угла даже при двух проёмах.`],
      5:[99,50,127,50,`Правый край ${o.id} → угол ${r}. Считайте до угла стены.`],
      6:[33,83,33,17,'По левой грани снизу вверх до перемычки.'],
      7:[99,83,99,17,'По правой грани снизу вверх до перемычки.'],
      13:[42,50,90,50,'Между препятствиями в свету при рабочем положении.']
    }
    const axes=/^Z\s/i.test(title)
    let spec=basic[code],side=false
    if(widths[code]) spec=[33,widths[code],99,widths[code],'Между боковыми гранями проёма. Укажите уровень сечения.']
    if(code===8||code===9||code===12||/глубин|вылет|вынос|толщина|препятствия для штор/i.test(title)){
      side=true
      spec=code===8?[68,78,68,22,'Поперёк стены между доступными поверхностями.']:
        code===9||/откоса/i.test(title)?[68,78,68,45,`От плоскости стены до блока · ${code===9?'левый откос':/прав/i.test(title)?'правый откос':'верхний откос'}.`]:
        /толщина/i.test(title)?[68,58,68,43,'Между двумя гранями полотна.']:
        /площадки/i.test(title)?[68,87,68,30,'От порога по направлению выхода до края площадки.']:
        [68,58,68,87,'От опорной плоскости до крайней точки. Укажите обе грани.']
    }else if(axes||code===10){
      const y=/верх.*проём/i.test(title)?17:83
      spec=[66,52,66,y,'От репера R со знаком. Сверьте основание и точку по месту.']
    }else if(!spec){
      if(/Диагональ/.test(title))spec=/слева/.test(title)?[33,83,99,17,'Левый низ → правый верх.']:[99,83,33,17,'Правый низ → левый верх.']
      else if(/до низа потол/i.test(title))spec=[66,23,66,5,'От верхней грани блока до низа конструкции.']
      else if(/просвет снизу/i.test(title))spec=[66,77,66,95,'От низа полотна до местного основания.']
      else if(/от основания|до верха порога/i.test(title))spec=[66,95,66,/ручки/i.test(title)?50:83,'От местного основания вверх по вертикали.']
      else if(/ширина проёма снаружи/i.test(title)){
        const h=/внизу/i.test(title)?73:/вверху/i.test(title)?27:50
        spec=[33,h,99,h,'Между боковыми гранями проёма. Укажите уровень сечения.']
      }else if(/высота снаружи/i.test(title)){
        const x=/слева/i.test(title)?33:/справа/i.test(title)?99:66
        spec=[x,83,x,17,'От нижней грани до перемычки по вертикали.']
      }
      else if(/высот/i.test(title))spec=/посередине/.test(title)?[66,83,66,17,'В центре проёма по одной вертикали.']:[66,77,66,23,'Снизу вверх по видимым граням элемента.']
      else if(/ширина/i.test(title))spec=[39,50,93,50,'Слева направо по видимым граням элемента.']
      else if(/импоста/i.test(title))spec=/вертикального/.test(title)?[39,50,66,50,'От левой грани рамы до оси импоста.']:[66,77,66,50,'От нижней грани рамы до оси импоста.']
      else if(/наличника|то же справа/i.test(title))spec=/справа/.test(title)?[99,50,119,50,'От края до внешней грани справа.']:[33,50,13,50,'От края до внешней грани слева.']
    }
    const rect=(x,y,w,h,fill,stroke=ink)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`
    let body=side?rect(15,22,32,56,pale)+rect(89,22,32,56,pale)+rect(47,43,42,15,mint,green)+label([66,9],'Сечение',11):
      rect(5,5,122,90,pale,'#b1c6c6')+rect(33,17,66,66,white)+label([16,83],l)+label([116,83],r)
    if(!side&&(code===13||/створки|полотна|коробки|части|в свету|рамы|импоста|ручки/i.test(title)))body+=rect(39,23,54,54,mint,green)
    if(axes||code===10)body+=line([6,52],[126,52],green,1.3,'4 3')+label([18,42],'R',12,green)
    if(spec)body+=arrow(spec.slice(0,2),spec.slice(2,4))
    return [body,spec?.[4]||(code===11||/петли/i.test(title)?'Отметьте положение и направление открывания на фото.':'Проверьте по месту. Отметьте границы на фото.'),outside]
  }
  function vertical(k){
    const level=[85,15,15][k]
    return [
      line([5,85],[127,85],ink,4)+line([5,15],[127,15],ink,4)+
      label([66,5],'Конструкция',11)+label([66,94],'Основание',11)+
      (k===2?'':line([5,50],[127,50],green,1.4,'4 3')+label([19,40],'R',13,green))+
      arrow([66,k===2?85:50],[66,level]),
      ['R → основание. Выше R ставьте плюс, ниже — минус.','R → низ конструкции. Укажите, что видно.','От основания до низа конструкции по одной вертикали.'][k]
    ]
  }
  // Keep the orientation of the source sheet, including concave rooms.
  window.miniPlan=(layout,task)=>{
    const r=layout?.rooms?.[Number(task.room)-1]
    if(!r)return ''
    const {v,o}=r, {id,title='',base=''}=task
    const xs=v.map(p=>+p[0]),ys=v.map(p=>+p[1])
    const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y
    const size=Math.min(116/w,76/h)
    const pos=([u,z])=>[68+(u-x-w/2)*size,50+(z-y-h/2)*size]
    const pts=v.map(pos), xy=k=>pts[abc.indexOf(k)]
    const [,key,field,extra]=id.split('-')
    const element=o.find(t=>t.id===key)||o.find(t=>base===t.edge+' / '+t.id)
    const point=/^[A-HM]$/.test(key)&&/^[012]$/.test(field)
    const pair=key.match(/^D?([A-H]{2})$/)?.[1]||(/^[A-H]{2}$/.test(base)?base:'')
    let active=element?.edge||pair, section='',hint='',focus=''
    let map=shape(pts,pale,ink,2.4)+o.map(t=>gap(pos(t.a),pos(t.b),t.id,3)).join('')
    if(element){
      map+=line(pos(element.a),pos(element.b),hot,5)
      const a=pos(element.a),b=pos(element.b),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2]
      const n=extra||key!==element.id?0:Number(field)
      let outside
      ;[section,hint,outside]=opening(element,n,title)
      const start=[mid[0]-Math.sign(b[1]-a[1])*19,mid[1]+Math.sign(b[0]-a[0])*19]
      map+=outside?arrow(mid,start,green):arrow(start,mid,green)
      focus=outside?`С улицы к ${element.id} · `:`Из №${task.room} к ${element.id} · `
      if(element.id==='П15'&&(n===1||n===5))hint='Проверьте грани. Не подставляйте ноль при отсутствии простенка.'
    }else if(point){
      // M is a measurement point to identify in the field, not a measured centre.
      const p=key==='M'?pos(r.c):xy(key)
      map+=dot(p,10,hot)+label(p,key,13,ink)
      ;[section,hint]=vertical(Number(field))
      focus=`Точка ${key} · `
    }else if(active&&xy(active[0])&&xy(active[1])){
      const [a,b]=active
      map+=arrow(xy(a),xy(b))
      const diag=key.length===3
      section=label([18,48],a,19)+arrow([32,48],[100,48])+label([115,48],b,19)
        +label([66,77],diag?'Диагональ':'По стене',12,green)
      hint=diag?'Напрямую от угла до угла в одной плоскости.':/Длина напрямую/.test(title)?
        'Вся стена от угла до угла на одной высоте.':`Проверьте стену по ходу ${a} → ${b}.`
      if(/вертикал/i.test(title)){
        section=line([57,12],[57,90],green,1.4,'4 3')+line([82,12],[57,90],ink,4)+arrow([57,16],[82,16])
        hint='Зафиксируйте метод и направление отклонения.'
      }else if(/плоскост/i.test(title)){
        section=line([15,40],[117,40],ink,4)+line([15,42],[66,67],green)+line([66,67],[117,42],green)+arrow([66,41],[66,67])
        hint='Отметьте место наибольшего просвета и метод проверки.'
      }
    }else if(key==='S1'&&(field==='back'||field==='front')){
      // Entry opening follows the intended field route. A camera icon marks the viewpoint.
      const door=o.find(t=>t.id==='ВХ')||o.find(t=>/^Д1|^П/.test(t.id))||o.find(t=>t.id.startsWith('Д'))
      if(door){
        const a=pos(door.a),b=pos(door.b),back=field==='back'
        const dx=-Math.sign(b[1]-a[1]),dy=Math.sign(b[0]-a[0])
        const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2]
        const inside=[mid[0]+dx*21,mid[1]+dy*21]
        map+=line(a,b,green,5)+(back?arrow(inside,mid):arrow(mid,inside))
        section='<rect x="44" y="23" width="44" height="32" fill="'+mint+'" stroke="'+ink+'" stroke-width="2" rx="6"/>'+
          '<rect x="55" y="17" width="22" height="6" fill="'+ink+'" rx="2"/>'+dot([66,39],10,green,ink,2)+dot([66,39],4,white)+
          label([66,78],(back?'К входу · ':'От входа · ')+door.id)
        hint=back?'Встаньте напротив входа. Снимите проём и соседние стены.':'От входа снимите общий вид, углы и репер R.'
      }
    }else if(key==='U2'&&task.room==5&&xy('H')){
      map+=['EF','FG','GH'].map(([a,b])=>line(xy(a),xy(b),hot,4)).join('')
      const code=Number(field)
      if([1,2,3,6,7].includes(code)){
        ;[section,hint]=opening({edge:'EH'},code<4?code+1:code,title)
        hint=code<4?'Между боковыми гранями ниши. Укажите сечение.':'От основания до верха ниши на выбранной стороне.'
      }else if([4,5].includes(code)){
        active=code===4?'EF':'HG'
        section=label([20,48],active[0],17)+arrow([34,48],[100,48])+label([115,48],active[1],17)
        hint='От передней к задней грани ниши по боковой стенке.'
      }else hint='Ниша камина между О5а и О5б. Покажите точки на фото.'
    }else{
      const corner=title.match(/^([1-8])([A-H])\s·/),origin=corner?.[1]==task.room?corner[2]:base.match(/(?:От |\/ )\d?([A-H])\b/)?.[1]
      if(xy(origin))map+=dot(xy(origin),9,hot)+label(xy(origin),origin,12)
      if(/\bZ\b/.test(title)){
        section=label([22,68],'R',14,green)+line([8,80],[120,80],green,1.6,'4 3')+arrow([66,80],[66,21])+label([90,22],'± Z',14)
        hint='Укажите знак относительно R и покажите точку на фото.'
      }else if(key==='S7'||/\b[XY] /.test(title)){
        section=label([26,88],'1D')+arrow([26,74],[100,74],/\bY /.test(title)?green:hot)+arrow([26,74],[26,18],/\bX /.test(title)?green:hot)+label([104,88],'X · 1C')+label([62,17],'Y · П15')
        hint=key==='S7'?'Перенос через П15. Запишите прямой и обратный ход отдельно.':'По выбранной оси от общей базы. Отметьте точку на фото.'
      }else{
        const wall=base.match(/\b([A-H]{2})\b/)?.[1]
        if(wall&&xy(wall[0])&&xy(wall[1])&&/по |вдоль /.test(base)){
          active=wall
          map+=arrow(xy(wall[0]),xy(wall[1]))
        }
        hint='Уточните положение на месте. Отметьте грани на фото.'
      }
    }
    if(!section)section=label([66,42],'№ '+task.room,23,green)+label([66,68],'По месту',12)
    if(active)for(const letter of active){
      const p=xy(letter)
      if(!p)continue
      const other=xy(active[0]===letter?active[1]:active[0])
      const close=other&&Math.hypot(p[0]-other[0],p[1]-other[1])<16
      const q=[p[0]+(close&&other[0]!==p[0]?Math.sign(p[0]-other[0])*7:p[0]<68?-7:7),
        p[1]+(close&&other[1]!==p[1]?Math.sign(p[1]-other[1])*7:p[1]<50?-7:7)]
      map+=label(q,letter,12)
    }
    const cap=focus+hint
    const body=map+line([139,8],[139,92],'#c6d9db',1)+'<g transform="translate(145 0)">'+section+'</g>'
    return '<div style="font-size:13px;line-height:1.28;color:'+ink+';text-align:center;background:#fff;border-radius:14px;padding:4px 5px 7px">'+
      diagram('-5 -4 287 108',body,'Без масштаба · '+cap,'height:96px')+esc(cap)+'</div>'
  }
})()
