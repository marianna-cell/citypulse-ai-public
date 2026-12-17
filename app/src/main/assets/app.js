'use strict';
const $=selector=>document.querySelector(selector);
const dialog=$('#dialog');
const modal=$('#dialog-content');
const mapSection=$('#map-screen');
const section=$('#section-screen');
const center=[55.9342,37.5074];
const trips=window.CityPulseTrip;
const pages={
  map:['⌖','Карта дорожных проблем','Городская инфраструктура','Найдите дорожные проблемы или добавьте обращение.'],
  mine:['▤','Мои обращения','Личный кабинет','Статусы, решения модератора и история обращений.'],
  moderation:['◈','Модерация','Проверка обращений','Проверьте описание, фото и подсказки перед публикацией.'],
  service:['⚒','Панель службы','Работа с обращениями','Назначайте исполнителей, планируйте работы и подтверждайте результат.'],
  analytics:['▥','Аналитика','Показатели работы','Сводка по опубликованным обращениям и срокам решения.'],
  lab:['∿','Тест алгоритмов','Проверка CityPulse AI','Результаты воспроизводимого теста на учебных данных.']
};
const state={config:null,page:'map',rows:[],nearby:null,map:null,group:null,online:null,geo:null,picking:false,
  draft:null,modalBusy:false,request:0,moderationMode:'queue',visionTimer:null,currentReport:null,filters:{}};
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const time=value=>new Intl.DateTimeFormat('ru',{dateStyle:'short',timeStyle:'short'}).format(new Date(value));
const pct=value=>Math.round(value*100)+'%';
const info=id=>state.config.categories[id]??{label:'Другое',icon:'?',color:'#64667d'};
const role=()=>state.config?.user?.role;
const available=page=>page==='map'||page==='mine'&&!!role()||
  page==='moderation'&&role()==='moderator'||page==='service'&&role()==='service'||
  page==='analytics'&&['moderator','service'].includes(role());
const label=id=>esc(state.config.statuses[id]??id);
const idLabel=id=>'CP-'+String(id).padStart(4,'0');
const flag=(text,extra='')=>'<span class="pill '+extra+'">'+text+'</span>';
const status=row=>flag(label(row.status),esc(row.status));
const glyph=category=>'<span class="glyph" aria-hidden="true" style="--category:'+info(category).color+'">'+esc(info(category).icon)+'</span>';
const titleOf=row=>esc(row.title);
const place=row=>esc(row.address||row.district)+' · '+esc(row.code);
const photoUrl=(row,original=false)=>esc((original?row.privatePhoto:null)||row.photo);
const option=(value,text,selected='')=>'<option value="'+esc(value)+'"'+(selected===value?' selected':'')+'>'+esc(text)+'</option>';
const categoryOptions=selected=>Object.entries(state.config.categories).map(([id,item])=>option(id,item.label,selected)).join('');
const statusOptions=selected=>state.config.serviceFlow.map(id=>option(id,state.config.statuses[id],selected)).join('');
const btn=(action,text,{data='',kind='subtle',small=false}={})=>'<button type="button" class="button '+kind+(small?' small':'')+
  '" data-action="'+action+'"'+(data?' '+data:'')+'>'+esc(text)+'</button>';
const rowButtons=(...buttons)=>'<div class="buttons">'+buttons.join('')+'</div>';
const stat=(icon,count,caption)=>'<div class="stat"><span class="glyph" aria-hidden="true">'+icon+
  '</span><div><strong>'+esc(count)+'</strong><span>'+esc(caption)+'</span></div></div>';
const empty=text=>'<p class="empty">'+esc(text)+'</p>';

const api = window.CityPulseOffline;
function notice(text,error=false) {
  const node=$('#notice');
  node.textContent=text;
  node.classList.toggle('error',error);
  node.hidden=!text;
}
function openModal(title,content,hint='') {
  modal.innerHTML='<header class="dialog-top"><div><h2 id="modal-title">'+esc(title)+'</h2>'+
    (hint?'<p>'+esc(hint)+'</p>':'')+'</div>'+btn('close','Закрыть',{small:true})+'</header>'+content;
  if (!dialog.open) dialog.showModal();
}
function modalError(text) {
  const message=modal.querySelector('.form-error');
  if (message) message.textContent=text;
  else notice(text,true);
}
function closeModal() {
  if (dialog.open && !state.modalBusy) dialog.close();
}
function formBusy(value) {
  state.modalBusy=value;
  for (const control of modal.querySelectorAll('button')) control.disabled=value;
}
dialog.addEventListener('cancel',event=>{if(state.modalBusy) event.preventDefault();});
const errorBox='<p class="form-error" role="alert"></p>';
const submitButton=text=>'<button type="submit" class="button primary">'+esc(text)+'</button>';

function renderNav() {
  $('#nav').innerHTML=Object.entries(pages).filter(([page])=>available(page)).map(([page,[icon,title]])=>
    '<button type="button" class="rail-link" data-action="navigate" data-page="'+page+'"'+(page===state.page?' aria-current="page"':'')+
    '><span aria-hidden="true">'+icon+'</span>'+title+'</button>').join('');
  const user=state.config.user;
  $('#account-label').innerHTML=user?esc(user.name)+'<small>'+esc(state.config.roles[user.role])+'</small>':'Войти';
  $('#avatar').textContent=user?user.name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase():'Г';
  $('#create').hidden=!!user && user.role!=='resident';
  $('#bell').hidden=!user;
  $('#city-mode').textContent='Карта и обращения';
}
async function refreshBadge() {
  if(!state.config.user) return;
  const userId=state.config.user.id;
  const notices=await api('/notifications');
  if(state.config.user?.id!==userId) return;
  const unread=notices.filter(row=>!row.seen).length;
  $('#unread').hidden=unread===0;
  $('#unread').textContent=unread;
}
function filtersInit() {
  $('#category-filter').innerHTML=option('','Все категории')+categoryOptions('');
  $('#status-filter').innerHTML=option('','Все статусы')+statusOptions('');
}
function selectPage(page) {
  const next=available(page)?page:'map';
  if(next!=='map') trips.dismissAssistant();
  if (location.hash!=='#'+next) history.replaceState(null,'','#'+next);
  state.page=next;
  state.picking=false;
  clearTimeout(state.visionTimer);
  const [,title,context,subtitle]=pages[next];
  $('#page-title').textContent=title;
  $('#trail-page').textContent=title;
  $('#context').textContent=context.toUpperCase();
  $('#subtitle').textContent=subtitle;
  mapSection.hidden=next!=='map';
  section.hidden=next==='map';
  if(next==='map') requestAnimationFrame(()=>state.map?.invalidateSize());
  renderNav();
  return refresh();
}
async function refresh() {
  const request=++state.request;
  const page=state.page;
  try {
    if(page==='analytics') {
      const data=await api('/metrics');
      if(request===state.request) renderAnalytics(data);
      return;
    }
    if(page==='lab') {
      const data=await api('/evaluate');
      if(request===state.request) renderLab(data);
      return;
    }
    if(page==='moderation' && state.moderationMode==='complaints') {
      const data=await api('/complaints');
      if(request===state.request) renderComplaints(data);
      return;
    }
    const rows=await api('/reports?view='+page);
    if(request!==state.request) return;
    state.rows=rows;
    if(page==='map') renderMap();
    else renderWorkspace();
    if(page==='moderation' && rows.some(row=>row.ai?.visionState==='queued')) {
      clearTimeout(state.visionTimer);
      state.visionTimer=setTimeout(()=>{if(!dialog.open) refresh();},2200);
    }
    refreshBadge().catch(()=>{});
  } catch(error) {
    if(request===state.request) notice(error.message,true);
  }
}
function searchable(row,query) {
  return [row.title,row.address,row.district,row.code,row.description].some(value=>
    value.toLowerCase().replaceAll('ё','е').includes(query.toLowerCase().replaceAll('ё','е')));
}
function renderMap() {
  const query=$('#search').value.trim(), cat=$('#category-filter').value, filter=$('#status-filter').value;
  const cityData=trips.cityRows(state.rows);
  const rows=cityData.filter(row=>(!cat||row.category===cat)&&(!filter||row.status===filter)&&searchable(row,query))
    .sort((a,b)=>state.nearby?state.map.distance(state.nearby,[a.lat,a.lon])-state.map.distance(state.nearby,[b.lat,b.lon]):b.created-a.created);
  $('#result-count').textContent=rows.length;
  $('#map-list').innerHTML=rows.map(row=>'<button type="button" class="report-item" data-action="report" data-id="'+row.id+'">'+
    glyph(row.category)+'<span><strong>'+titleOf(row)+'</strong><small>'+place(row)+'</small>'+status(row)+'</span></button>')
    .join('')||empty(cityData.length?'По этим фильтрам обращений нет.':'Здесь пока нет опубликованных обращений CityPulse.');
  if(!state.group) return;
  state.group.clearLayers();
  for (const row of rows) {
    const category=info(row.category);
    const icon=L.divIcon({className:row.id===state.currentReport?'selected':'',iconSize:[32,32],
      html:'<span class="map-marker" style="--category:'+category.color+'">'+esc(category.icon)+'</span>'});
    L.marker(trips.displayPoint(row.lat,row.lon),{icon,title:row.title,alt:row.title,keyboard:true})
      .on('click',()=>{if(state.picking) choosePoint(row.lat,row.lon);else showReport(row.id).catch(error=>notice(error.message,true));})
      .addTo(state.group);
  }
}
const geoStyles={
  water:{fillColor:'#c4dbed',color:'#b8d5e7',fillOpacity:1,weight:1},
  park:{fillColor:'#d8ebdc',color:'#ccdfd0',fillOpacity:1,weight:.5},
  building:{fillColor:'#d7d6e1',color:'#c6c7d5',fillOpacity:.84,weight:.42},
  stream:{color:'#bbd9ec',weight:5,opacity:1},
  rail:{color:'#9695ad',weight:1.55,dashArray:'5 4',opacity:.8},
  walk:{color:'#f9f9ff',weight:1.5,opacity:.9},
  road:{color:'#fff',weight:3.4,opacity:1},
  main:{color:'#fff',weight:5.5,opacity:1}
};
async function initMap() {
  const map=state.map=L.map('map',{minZoom:1,maxZoom:19,zoomSnap:.25,preferCanvas:true}).setView(center,15);
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a> · <a href="https://www.geonames.org/" target="_blank" rel="noopener">GeoNames</a>');
  L.control.scale({imperial:false}).addTo(map);
  state.group=L.layerGroup().addTo(map);
  map.on('click',event=>{if(state.picking) {const point=event.latlng.wrap();choosePoint(point.lat,point.lng);}});
  const data=await fetch('/district.geojson').then(res=>{if(!res.ok) throw new Error('Встроенная карта недоступна');return res.json();}).catch(error=>{notice(error.message,true);return {type:'FeatureCollection',features:[]};});
  const labels=L.layerGroup();
  for (const feature of data.features.filter(feature=>feature.properties.k==='label')) {
    if (!['main','park','water'].includes(feature.properties.for)) continue;
    const [lon,lat]=feature.geometry.coordinates;
    const labelText=feature.properties.name.replace('улица ','ул. ');
    L.marker([lat,lon],{interactive:false,keyboard:false,icon:L.divIcon({
      className:'map-label '+feature.properties.for,html:esc(labelText),iconSize:[0,0]
    })}).addTo(labels);
  }
  state.geo=L.layerGroup([L.geoJSON(data,{
    filter:feature=>feature.properties.k!=='label',
    renderer:L.canvas({padding:0.3}),
    interactive:false,
    style:feature=>geoStyles[feature.properties.k]??{}
  }),labels]).addTo(map);
  state.group.clearLayers();
  if(state.page==='map') renderMap();
  function arrangeLabels() {
    const occupied=[];
    for (const marker of labels.getLayers()) {
      const element=marker.getElement();
      if(!element) continue;
      const p=map.latLngToContainerPoint(marker.getLatLng());
      const width=element.scrollWidth || element.textContent.length*5.7;
      const rect=[p.x-3,p.y-2,p.x+width+4,p.y+13];
      const overlaps=occupied.some(([x0,y0,x1,y1])=>rect[0]<x1 && rect[2]>x0 && rect[1]<y1 && rect[3]>y0);
      element.style.visibility=overlaps?'hidden':'visible';
      if(!overlaps) occupied.push(rect);
    }
  }
  map.on('moveend',arrangeLabels);
  requestAnimationFrame(arrangeLabels);
  map.on('zoomend',()=>{
    if(map.getZoom()>=15 && map.hasLayer(state.geo) && !map.hasLayer(labels)) labels.addTo(map);
    else if(map.getZoom()<15 && map.hasLayer(labels)) labels.remove();
    arrangeLabels();
  });
}
function card(row,content='') {
  return '<article class="card work-card" data-card="'+row.id+'"><header>'+glyph(row.category)+'<div><div class="row">'+
    status(row)+(row.demo?flag('Учебное','demo'):'')+'</div><h3>'+titleOf(row)+'</h3><p class="muted">'+place(row)+
    '</p></div></header>'+content+'</article>';
}
function overview(row) {
  return '<div class="row">'+status(row)+flag(esc(info(row.category).label))+
    (row.demo?flag('Учебное обращение','demo'):'')+'</div><p class="description">'+esc(row.description)+'</p>'+
    '<p class="map-place">'+esc(row.address||row.district)+' · '+row.lat.toFixed(5)+', '+row.lon.toFixed(5)+'</p>'+
    (row.photo?'<img class="report-photo" src="'+photoUrl(row)+'" alt="Фото места проблемы">':'')+
    (row.department?'<p class="muted">'+esc(row.department)+(row.assignee?' · '+esc(row.assignee):'')+
      (row.due?' · дата работ '+esc(row.due):'')+'</p>':'')+
    (row.parent?'<p class="muted">Основное обращение '+idLabel(row.parent)+'</p>':'');
}
function timeline(row) {
  return '<div><h3>История</h3><ol class="timeline">'+row.history.map(entry=>'<li><strong>'+label(entry.status)+
    '</strong><small>'+time(entry.time)+(entry.note?' · '+esc(entry.note):'')+'</small></li>').join('')+'</ol></div>';
}
async function showReport(id) {
  const row=await api('/reports/'+id);
  state.currentReport=row.id;
  if(state.page==='map') renderMap();
  const published=state.config.serviceFlow.includes(row.status);
  const localOnly=row.owner&&row.status==='new'?'<div class="inset" role="note"><strong>Только локальная копия</strong><p>Эта запись хранится на устройстве и не отправлена в администрацию.</p></div>':'';
  const controls=[];
  if (published) controls.push(btn('point','На карте',{data:'data-id="'+id+'"'}));
  if (published && (role()==='resident'||!role())) {
    if (!row.owner && !row.confirmed && row.status!=='solved') controls.push(btn('confirm','Подтвердить наличие',{data:'data-id="'+id+'"'}));
    controls.push(btn('complaint','Сообщить о неточности',{data:'data-id="'+id+'"'}));
  }
  openModal(row.title,localOnly+overview(row)+(published?'<p class="muted">Подтверждения жителей: '+row.confirmCount+
    (row.confirmed?' · Вы подтвердили':'')+'</p>':'')+rowButtons(...controls)+timeline(row),row.code);
}

let installEvent;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installEvent=event;
  $('#install').hidden=false;
});
const blankDraft=()=>({title:'',description:'',category:'',address:'',lat:'',lon:'',permission:false,photo:null,fileName:''});
function saveDraft() {
  const form=$('#new-form');
  if (!form || !state.draft) return;
  const data=new FormData(form);
  for (const key of ['title','description','category','address','lat','lon']) state.draft[key]=String(data.get(key)??'');
  state.draft.permission=data.has('permission');
}
function openDraft() {
  const draft=state.draft??=blankDraft();
  const field=(title,key,attrs='')=>'<label class="field">'+title+'<input name="'+key+'" value="'+esc(draft[key])+'" '+attrs+'></label>';
  openModal('Сообщить о проблеме','<form data-form="create" id="new-form">'+field('Заголовок','title','required minlength="5" maxlength="86"')+
    '<label class="field">Категория<select name="category" required>'+option('','Выберите категорию')+categoryOptions(draft.category)+'</select></label>'+
    '<label class="field">Описание<textarea name="description" rows="3" required minlength="12" maxlength="1000">'+esc(draft.description)+
    '</textarea></label>'+field('Адрес или ориентир','address','maxlength="140" placeholder="Например, у подъезда со стороны двора"')+
    '<div class="fields two">'+field('Широта','lat','type="number" step="any" min="-85" max="85" required')+
    field('Долгота','lon','type="number" step="any" min="-180" max="180" required')+'</div>'+
    rowButtons(btn('pick','Выбрать точку на карте'),btn('draft-gps','Моя геопозиция'))+
    '<label class="field">Фото места<input type="file" id="upload" accept="image/jpeg,image/png,image/webp"></label>'+
    '<div id="draft-photo">'+draftPhoto(draft)+'</div><label class="checkline"><input type="checkbox" name="permission" required'+
    (draft.permission?' checked':'')+'> <span>Разрешаю сохранить описание, фото и точку на этом устройстве. В этой версии данные не отправляются модератору и не публикуются на карте.</span></label>'+
    errorBox+submitButton('Сохранить на устройстве')+'</form>',
    'Отметьте место проблемы. Снимайте только из безопасного места. Приложение не заменяет экстренные службы.');
}
function draftPhoto(draft) {
  return draft.photo?'<p class="muted">'+esc(draft.fileName)+' '+btn('remove-photo','Убрать',{small:true})+
    '</p><img class="report-photo" src="'+esc(draft.photo)+'" alt="Предпросмотр фотографии">':'';
}
function choosePoint(lat,lon) {
  if(!state.draft) return;
  state.draft.lat=lat.toFixed(6);
  state.draft.lon=lon.toFixed(6);
  state.picking=false;
  $('#map').style.cursor='';
  trips.caption();
  notice('');
  openDraft();
}
async function fromFile(file) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)
    throw new Error('Выберите JPEG, PNG или WebP до 15 МБ.');
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1440/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.84);
  } finally { bitmap.close(); }
}

function openAccount(register=false,after='') {
  if(state.config.user) {
    const user=state.config.user;
    const demoSection=state.config.localRoles?'<div class="inset"><h3>Локальные роли</h3><div class="buttons">'+
      demoButtons(after)+'</div></div>':'';
    return openModal('Профиль','<p><strong>'+esc(user.name)+'</strong> · '+esc(state.config.roles[user.role])+
      '</p>'+demoSection+rowButtons(btn('logout','Выйти'))+errorBox);
  }
  openModal(register?'Создать аккаунт':'Войти','<form data-form="login" data-register="'+register+'" data-after="'+esc(after)+'">'+
    (register?'<label class="field">Имя<input name="name" autocomplete="name" required minlength="2" maxlength="64"></label>':'')+
    '<label class="field">Логин<input name="login" autocomplete="username" required maxlength="48"></label>'+
    '<label class="field">Пароль<input name="password" type="password" autocomplete="'+(register?'new-password':'current-password')+
    '" required maxlength="130"></label>'+errorBox+submitButton(register?'Создать аккаунт':'Войти')+'</form>'+
    btn(register?'login':'register',register?'Уже есть аккаунт':'Создать аккаунт',{data:'data-after="'+esc(after)+'"'})+
    (state.config.localRoles?'<div class="inset"><h3>Продолжить с локальной ролью</h3><p>Для вкладок модерации и службы можно выбрать роль на этом устройстве.</p>'+
      '<div class="buttons">'+demoButtons(after)+'</div></div>':''));
}
function demoButtons(after) {
  return Object.entries(state.config.roles).map(([id,name])=>btn('demo',name,{small:true,
    data:'data-role="'+id+'" data-after="'+esc(after)+'"'})).join('');
}
async function signedIn(user,after) {
  state.config.user=user;
  state.modalBusy=false;
  closeModal();
  state.filters={};
  if(after==='create' && user.role==='resident') {
    await selectPage('map');
    openDraft();
  } else {
    await selectPage(user.role==='moderator'?'moderation':user.role==='service'?'service':'map');
    notice('Вы вошли как '+state.config.roles[user.role].toLowerCase()+'.');
  }
}
function sectionFilters() {
  const saved=state.filters[state.page]??{};
  return '<div class="filters card inner"><label class="sr" for="work-search">Поиск</label><input id="work-search" placeholder="Поиск по адресу или номеру" value="'+esc(saved.q??'')+
    '"><select id="work-category" aria-label="Категория">'+option('','Все категории',saved.cat??'')+categoryOptions(saved.cat??'')+
    '</select><select id="work-status" aria-label="Статус">'+option('','Все статусы',saved.status??'')+
    option('new','Новое',saved.status??'')+option('review','На проверке',saved.status??'')+statusOptions(saved.status??'')+
    option('rejected','Отклонено',saved.status??'')+option('merged','Объединено',saved.status??'')+'</select>'+
    '<select id="work-district" aria-label="Район">'+option('','Все районы',saved.district??'')+
    option('Долгопрудный','Долгопрудный',saved.district??'')+option('Другой район','Другой район',saved.district??'')+
    '</select><select id="work-priority" aria-label="Срочность">'+option('','Любая срочность',saved.priority??'')+
    Object.entries(state.config.priorities).map(([id,value])=>option(id,value,saved.priority??'')).join('')+'</select></div>';
}
function moderationTabs() {
  return rowButtons(btn('moderation-tab','Очередь',{kind:state.moderationMode==='queue'?'primary':'subtle',data:'data-mode="queue"'}),
    btn('moderation-tab','Жалобы',{kind:state.moderationMode==='complaints'?'primary':'subtle',data:'data-mode="complaints"'}));
}
function renderWorkspace() {
  section.innerHTML='<div class="stack">'+(state.page==='moderation'?moderationTabs():'')+
    sectionFilters()+'<div class="workspace-grid" id="workspace-list"></div></div>';
  renderWorkspaceList();
}
function renderWorkspaceList() {
  const saved=state.filters[state.page]??{};
  const rows=state.rows.filter(row=>(!saved.q||searchable(row,saved.q))&&(!saved.cat||row.category===saved.cat)&&
    (!saved.status||row.status===saved.status)&&(!saved.district||row.district===saved.district)&&
    (!saved.priority||row.priority===saved.priority));
  $('#workspace-list').innerHTML=rows.map(row=>{
    const data='data-id="'+row.id+'"';
    if(state.page==='moderation') return card(row,'<div class="row">'+
      flag(row.ai.review.level==='priority'?'Приоритетная проверка':row.ai.review.level==='review'?'Есть вопросы':'Обычная проверка',
        row.ai.review.level==='priority'?'working':'')+'</div><p class="muted">'+(row.ai.matches.length?
      'Возможных повторов: '+row.ai.matches.length:'Повторы не найдены')+'</p>'+
      rowButtons(btn('review',row.status==='new'?'Взять на проверку':'Продолжить проверку',{kind:'primary',data})));
    if(state.page==='service') return card(row,'<p class="muted">'+esc(row.department||'Подразделение не назначено')+
      ' · '+esc(state.config.priorities[row.priority])+'</p>'+
      rowButtons(btn('report','Карточка',{data}),row.status==='solved'?'':btn('advance','Обработать',{kind:'primary',data})));
    const localOnly=row.owner&&row.status==='new'?'<div class="inset" role="note"><strong>Сохранено только на этом устройстве</strong><p>Обращение не отправлено в администрацию. Оно не появится у модератора.</p></div>':'';
    return card(row,localOnly+rowButtons(btn('report','Открыть историю',{data})));
  }).join('')||'<div class="card">'+empty('Обращений по этим фильтрам нет.')+'</div>';
}
function renderComplaints(complaints) {
  section.innerHTML='<div class="stack">'+moderationTabs()+(complaints.map(item=>
    '<article class="card inner stack"><div><h3>'+esc(item.title)+'</h3><p class="muted">'+idLabel(item.report_id)+
    ' · '+time(item.created)+'</p></div><p class="description">'+esc(item.reason)+'</p>'+
    rowButtons(btn('report','Карточка',{data:'data-id="'+item.report_id+'"'}),
      btn('complaint-decision','Вернуть на проверку',{data:'data-id="'+item.id+'" data-decision="return"',kind:'primary'}),
      btn('complaint-decision','Отклонить жалобу',{data:'data-id="'+item.id+'" data-decision="dismiss"'}))+'</article>').join('')||
    '<div class="card">'+empty('Открытых жалоб нет.')+'</div>')+'</div>';
}
let masks=[];
function moderationForm(row) {
  masks=[];
  const ai=row.ai;
  const desc=ai.text?'По описанию — '+esc(info(ai.text.category).label)+' ('+pct(ai.text.score)+')':'По описанию — модель воздержалась';
  const visionStatus={none:'Фото отсутствует',ready:'Модель фото не установлена',queued:'Фото обрабатывается',error:'Фото не удалось обработать'};
  const vision=ai.vision?.length?ai.vision.map(item=>esc(info(item.category).label)+' '+pct(item.score)).join(', '):
    esc(visionStatus[ai.visionState]??'Ожидает обработки');
  const reviewLabel=ai.review.level==='priority'?'Приоритетная проверка':ai.review.level==='review'?'Есть вопросы':'Обычная проверка';
  const reviewPanel='<div class="inset"><h3>Проверка достоверности</h3><div class="row">'+flag(reviewLabel,
    ai.review.level==='priority'?'working':'')+'</div>'+
    (ai.review.signals.length?'<ul>'+ai.review.signals.map(item=>'<li>'+esc(item.text)+'</li>').join('')+'</ul>':
    '<p>Заметных сигналов риска не найдено.</p>')+
    '<p class="muted">Сигналы помогают расставить приоритеты. Наличие проблемы проверяет модератор.</p></div>';
  const matches=ai.matches.map(item=>'<li><strong>'+idLabel(item.id)+' · '+esc(item.title)+'</strong><br>'+
    esc(item.reason)+' · '+item.metres+' м · текст '+pct(item.similarity)+'</li>').join('');
  const publicMatches=ai.matches.filter(item=>state.config.serviceFlow.includes(item.status));
  openModal(row.title,'<p class="description">'+esc(row.description)+'</p><p class="muted">'+place(row)+' · '+
    row.lat.toFixed(5)+', '+row.lon.toFixed(5)+' '+btn('inspect-point','Проверить точку на карте',{small:true,data:'data-id="'+row.id+'"'})+'</p>'+
    reviewPanel+'<div class="inset"><h3>Подсказки ИИ</h3><p>'+desc+'</p><p>По фото — '+vision+'</p>'+
    (ai.alerts.length?'<ul>'+ai.alerts.map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>':'')+
    (matches?'<details open><summary>Возможные повторы ('+ai.matches.length+')</summary><ul>'+matches+'</ul></details>':'')+
    (row.photo && ai.visionState==='queued'?btn('reload-review','Обновить подсказки',{small:true,data:'data-id="'+row.id+'"'}):'')+
    (row.photo && ai.visionState==='error' && state.config.vision?btn('retry-vision','Повторить анализ фото',{small:true,data:'data-id="'+row.id+'"'}):'')+'</div>'+
    '<form data-form="moderate" data-id="'+row.id+'"><div class="fields two"><label class="field">Категория<select name="category">'+
    categoryOptions(row.category)+'</select></label><label class="field">Срочность<select name="priority">'+
    Object.entries(state.config.priorities).map(([id,value])=>option(id,value,row.priority)).join('')+'</select></label></div>'+
    (row.photo?'<div class="stack"><h3>Публикация фотографии</h3><p class="muted">Обведите лица, номера или другие чувствительные детали. Или опубликуйте карточку без фото.</p>'+
      '<div class="photo-mask" id="photo-mask"><img class="report-photo" src="'+photoUrl(row,true)+'" alt="Фото для проверки"></div>'+
      rowButtons(btn('clear-masks','Сбросить маски',{small:true}))+
      '<label class="field">Видимость фото<select name="photoMode">'+option('hide','Скрыть фото')+option('show','Показать проверенное фото')+'</select></label></div>':'')+
    '<label class="field">Комментарий или причина отклонения<textarea name="note" maxlength="280" rows="2"></textarea></label>'+
    (publicMatches.length?'<label class="field">Объединить с обращением<select name="target">'+
    publicMatches.map(item=>option(item.id,idLabel(item.id)+' · '+item.title)).join('')+'</select></label>':'')+
    errorBox+'<div class="buttons"><button class="button primary" name="action" value="publish">Опубликовать</button>'+
    '<button class="button danger" name="action" value="reject">Отклонить</button>'+
    (publicMatches.length?'<button class="button subtle" name="action" value="merge">Объединить</button>':'')+'</div></form>',row.code);
  const surface=$('#photo-mask');
  if(surface) attachMasks(surface);
}
function attachMasks(surface) {
  let start;
  const position=event=>{
    const box=surface.getBoundingClientRect();
    return [Math.max(0,Math.min(1,(event.clientX-box.left)/box.width)),Math.max(0,Math.min(1,(event.clientY-box.top)/box.height))];
  };
  surface.addEventListener('pointerdown',event=>{
    if(event.button!==0||masks.length>=16) return;
    start=position(event);
    surface.setPointerCapture(event.pointerId);
  });
  const boxAt=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];
  surface.addEventListener('pointermove',event=>{if(start) drawMasks(boxAt(start,position(event)));});
  surface.addEventListener('pointerup',event=>{
    if(!start) return;
    const box=boxAt(start,position(event));
    start=null;
    if(box[2]-box[0]>.015 && box[3]-box[1]>.015) masks.push(box);
    drawMasks();
  });
  surface.addEventListener('pointercancel',()=>{start=null;drawMasks();});
}
function drawMasks(draft) {
  const surface=$('#photo-mask');
  if(!surface) return;
  for(const node of surface.querySelectorAll('span')) node.remove();
  for(const [x0,y0,x1,y1] of draft?[...masks,draft]:masks) {
    const node=document.createElement('span');
    Object.assign(node.style,{left:x0*100+'%',top:y0*100+'%',width:(x1-x0)*100+'%',height:(y1-y0)*100+'%'});
    surface.append(node);
  }
}
function offerNext(row) {
  const next=state.config.serviceFlow[state.config.serviceFlow.indexOf(row.status)+1];
  if(!next) return;
  const nextNames={received:'Принять в службу',assigned:'Назначить исполнителя',scheduled:'Запланировать работы',
    working:'Начать работы',check:'Передать на проверку',solved:'Подтвердить решение'};
  openModal(nextNames[next],'<div class="row">'+status(row)+'<span aria-hidden="true">→</span>'+flag(label(next))+'</div>'+
    '<form data-form="advance" data-id="'+row.id+'" data-current="'+esc(row.status)+'">'+
    (next==='assigned'?'<label class="field">Подразделение<input name="department" required maxlength="100" value="'+esc(row.department??'')+'"></label>'+
      '<label class="field">Исполнитель<input name="assignee" required maxlength="100"></label>':'')+
    (next==='scheduled'?'<label class="field">Дата работ<input type="date" name="due" required value="'+esc(row.due??'')+'"></label>':'')+
    '<label class="field">Комментарий'+(['check','solved'].includes(next)?' о результате':'')+
    '<textarea name="note" maxlength="280" rows="3"></textarea></label>'+errorBox+
    '<div class="buttons"><button class="button primary" name="action" value="next">'+esc(nextNames[next])+'</button>'+
    (row.status==='check'?'<button class="button subtle" name="action" value="rework">Вернуть в работу</button>':'')+
    '</div></form>',row.code+' · '+row.title);
}
function renderAnalytics(data) {
  const max=Math.max(1,...Object.values(data.counts));
  section.innerHTML='<div class="stats four">'+stat('⌖',data.total,'На карте')+stat('◷',data.active,'Открытые')+
    stat('✓',data.solved,'Решены')+stat('∿',data.hours??'—','Часов до решения, среднее')+
    '</div><div class="workspace-grid"><article class="card inner"><h2 class="panel-title">По категориям</h2>'+
    Object.entries(data.counts).map(([id,count])=>'<div class="bar-row"><span>'+esc(info(id).label)+'</span><progress max="'+max+
    '" value="'+count+'" aria-label="'+esc(info(id).label)+'"></progress><strong>'+count+'</strong></div>').join('')+
    '</article><article class="card inner stack"><h2>По статусам</h2><p class="muted">В очереди модерации: '+data.review+'</p>'+
    Object.entries(data.byStatus).map(([id,count])=>'<div class="row between">'+flag(label(id),esc(id))+'<strong>'+count+'</strong></div>').join('')+
    '</article></div>';
}
function renderLab(data) {
  const correct=data.text.filter(row=>row.predicted===row.expected).length;
  const tp=data.duplicates.filter(row=>row.expected&&row.rule).length;
  const fp=data.duplicates.filter(row=>!row.expected&&row.rule).length;
  const p=data.duplicates.filter(row=>row.expected).length;
  section.innerHTML='<div class="stack"><article class="card inner stack"><h2>Категория по описанию</h2><p class="muted">Верно '+correct+
    ' из '+data.text.length+' · '+pct(correct/data.text.length)+'. Обучающие фразы отделены от тестовых.</p>'+
    '<div class="scroll"><table class="audit"><thead><tr><th>Текст</th><th>Разметка</th><th>Подсказка</th></tr></thead><tbody>'+
    data.text.map(row=>'<tr><td>'+esc(row.description)+'</td><td>'+esc(info(row.expected).label)+'</td><td>'+
      (row.predicted?esc(info(row.predicted).label):'Воздержание')+'</td></tr>').join('')+'</tbody></table></div></article>'+
    '<article class="card inner stack"><h2>Возможные повторы</h2><p class="muted">Найдено '+tp+' из '+p+' повторов · ложных подсказок '+fp+
    '. Исходная карточка — «Глубокая яма на дороге возле школы».</p><div class="scroll"><table class="audit"><thead>'+
    '<tr><th>Текст</th><th>Расстояние</th><th>Повтор</th><th>Причина подсказки</th></tr></thead><tbody>'+
    data.duplicates.map(row=>'<tr><td>'+esc(row.description)+'</td><td>'+row.metres+' м</td><td>'+
      (row.expected?'Да':'Нет')+'</td><td>'+esc(row.rule??'—')+'</td></tr>').join('')+'</tbody></table></div></article>'+
    '<article class="card inner stack"><h2>Классификация фото</h2><p class="muted">'+
    (state.config.vision?'CLIP установлен. Подсказка появится после отправки фото в очередь модерации.':'Модель CLIP обрабатывает фотографии на устройстве.')+
    ' Для оценки точности нужен размеченный корпус реальных фото.</p></article></div>';
}

async function roleAction(action,id,data) {
  await api('/reports/'+id+'/'+action,data);
  await refresh();
}
const actions={
  ...trips.actions,
  navigate:button=>{notice('');return selectPage(button.dataset.page);},
  refresh:()=>refresh(),
  account:()=>openAccount(),
  login:button=>openAccount(false,button.dataset.after??''),
  register:button=>openAccount(true,button.dataset.after??''),
  demo:async button=>{
    formBusy(true);
    try { await signedIn(await api('/session',{demo:button.dataset.role}),button.dataset.after); }
    finally { formBusy(false); }
  },
  logout:async()=>{
    await api('/logout',{});
    state.config.user=null;
    state.draft=null;
    state.filters={};
    closeModal();
    await selectPage('map');
    notice('Вы вышли из аккаунта.');
  },
  close:()=>closeModal(),
  create:()=>role()==='resident'?openDraft():openAccount(false,'create'),
  report:button=>showReport(Number(button.dataset.id)),
  pick:async()=>{
    saveDraft();
    closeModal();
    await selectPage('map');
    state.picking=true;
    $('#map').style.cursor='crosshair';
    $('#map-caption').textContent='Нажмите на место проблемы, чтобы поставить точку';
    notice('Выберите точку проблемы на карте. Форма откроется снова.');
    $('#map').scrollIntoView({block:'nearest'});
  },
  'draft-gps':()=>trips.locate(true),
  'remove-photo':()=>{
    if(!state.draft) return;
    state.draft.photo=null;
    state.draft.fileName='';
    $('#upload').value='';
    $('#draft-photo').textContent='';
  },
  online:()=>trips.toggleMap(),
  locate:()=>trips.locate(),
  recenter:()=>trips.recenter(),
  point:async button=>{
    const row=await api('/reports/'+button.dataset.id);
    closeModal();
    await selectPage('map');
    state.map.setView([row.lat,row.lon],16);
    state.currentReport=row.id;
    renderMap();
  },
  'inspect-point':async button=>{
    const row=state.rows.find(item=>item.id===Number(button.dataset.id));
    if(!row) return;
    closeModal();
    await selectPage('map');
    state.map.setView([row.lat,row.lon],17);
    state.inspection?.remove();
    state.inspection=L.circleMarker([row.lat,row.lon],{radius:10,color:'#6e47db',weight:3,fillOpacity:.2}).addTo(state.map);
    notice('Точка обращения '+row.code+' · отображается для проверки.');
  },
  confirm:async button=>{
    if(!role()) return openAccount();
    const id=Number(button.dataset.id);
    await roleAction('confirm',id,{});
    await showReport(id);
  },
  complaint:button=>{
    if(!role()) return openAccount();
    return openModal('Сообщить о неточности','<form data-form="complaint" data-id="'+Number(button.dataset.id)+'">'+
      '<label class="field">Что проверить<textarea name="reason" minlength="5" maxlength="280" required></textarea></label>'+
      errorBox+submitButton('Отправить модератору')+'</form>');
  },
  review:async button=>{
    const id=Number(button.dataset.id);
    const row=state.rows.find(item=>item.id===id);
    if(row.status==='new') {
      await roleAction('moderation',id,{action:'review'});
      await refresh();
    }
    const latest=state.rows.find(item=>item.id===id);
    if(latest) moderationForm(latest);
    else notice('Не удалось обновить обращение. Обновите список вручную.',true);
  },
  'reload-review':async button=>{
    await refresh();
    const row=state.rows.find(item=>item.id===Number(button.dataset.id));
    if(row) moderationForm(row);
  },
  'retry-vision':async button=>{
    await roleAction('vision',Number(button.dataset.id),{});
    const row=state.rows.find(item=>item.id===Number(button.dataset.id));
    if(row) moderationForm(row);
  },
  'clear-masks':()=>{masks=[];drawMasks();},
  advance:button=>offerNext(state.rows.find(item=>item.id===Number(button.dataset.id))),
  'moderation-tab':button=>{state.moderationMode=button.dataset.mode;return refresh();},
  'complaint-decision':async button=>{
    await api('/complaints/'+button.dataset.id,{action:button.dataset.decision});
    await refresh();
    notice('Решение по жалобе сохранено.');
  },
  notifications:async()=>{
    const rows=await api('/notifications');
    openModal('Уведомления',(rows.some(row=>!row.seen)?btn('read-notices','Отметить всё прочитанным',{small:true}):'')+
      '<div>'+rows.map(item=>'<div class="notice-row'+(item.seen?'':' unseen')+'"><strong>'+esc(item.message)+
        '</strong><p class="muted">'+time(item.created)+'</p></div>').join('')+'</div>'+
      (rows.length?'':empty('Уведомлений пока нет.')));
  },
  'read-notices':async()=>{await api('/notifications',{});await refreshBadge();return actions.notifications();},
  install:async()=>{
    if(!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    installEvent=null;
    $('#install').hidden=true;
  },
  'privacy':()=>openModal('Политика конфиденциальности CityPulse AI',
    '<div class="stack"><p>Локальные профили, фото, настройки и обращения хранятся на устройстве. CityPulse не отправляет их на сервер проекта.</p>'+
    '<p>По твоей команде Android определяет местоположение. Для загрузки онлайн-карты и открытых заметок OpenStreetMap получает сетевой запрос с областью карты. При голосовом вводе выбранный в Android сервис распознавания речи обрабатывает команду по своим правилам. Можно пользоваться картой вручную и вводить вопросы текстом.</p>'+
    '<p>Данные хранятся до удаления. Очистка данных удаляет все локальные профили, обращения, фото и настройки CityPulse с этого устройства.</p>'+
    (window.CityPulseData?rowButtons(btn('clear-local-data','Удалить локальные данные',{kind:'danger'})):'')+'</div>'),
  'clear-local-data':()=>window.CityPulseData?.clearLocalData(),
  help:()=>openModal('Как работает CityPulse AI',
    '<ol class="timeline"><li><strong>Житель</strong><small>Ставит точку, добавляет описание и фото, проверяет статус в личном кабинете.</small></li>'+
    '<li><strong>Модератор</strong><small>Сверяет категорию и фото, рассматривает подсказку о повторах, проверяет публикацию и жалобы.</small></li>'+
    '<li><strong>Городская служба</strong><small>Принимает обращение, назначает исполнителя, планирует работы и подтверждает результат.</small></li></ol>'+
    '<p class="muted">Обращения CityPulse хранятся на этом телефоне. Для карты доступны открытые сведения о дорогах и заметки OpenStreetMap.</p>'+
    '<p class="muted">Карта © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">участники OpenStreetMap</a>.</p>')
};
document.addEventListener('click',async event=>{
  const button=event.target.closest('button[data-action]');
  if(!button || button.disabled || !actions[button.dataset.action] || !state.config) return;
  if(button.dataset.action!=='close'){notice('');modalError('');}
  try { await actions[button.dataset.action](button); }
  catch(error) { if(dialog.open && modal.querySelector('.form-error')) modalError(error.message); else notice(error.message,true); }
});
document.addEventListener('input',event=>{
  if(event.target.id==='search') renderMap();
  if(event.target.id==='work-search') updateWorkFilters();
});
function updateWorkFilters() {
  const values={q:$('#work-search').value,cat:$('#work-category').value,status:$('#work-status').value,
    district:$('#work-district').value,priority:$('#work-priority').value};
  state.filters[state.page]=values;
  renderWorkspaceList();
}
document.addEventListener('change',async event=>{
  const input=event.target;
  if(['category-filter','status-filter'].includes(input.id)) renderMap();
  if(['work-category','work-status','work-district','work-priority'].includes(input.id)) updateWorkFilters();
  if(input.id==='upload' && input.files[0] && state.draft) {
    modalError('');
    formBusy(true);
    try {
      state.draft.photo=await fromFile(input.files[0]);
      state.draft.fileName=input.files[0].name;
      $('#draft-photo').innerHTML=draftPhoto(state.draft);
    } catch(error) { input.value='';modalError(error.message); }
    finally { formBusy(false); }
  }
});
document.addEventListener('submit',async event=>{
  const form=event.target;
  if(!form.dataset.form) return;
  event.preventDefault();
  if(state.modalBusy) return;
  const data=Object.fromEntries(new FormData(form,event.submitter));
  modalError('');
  formBusy(true);
  try {
    if(form.dataset.form==='login') {
      const user=await api('/session',{...data,register:form.dataset.register==='true'});
      await signedIn(user,form.dataset.after);
      return;
    }
    const id=Number(form.dataset.id);
    let next=state.page, message;
    if(form.dataset.form==='create') {
      saveDraft();
      const {lat,lon,photo,permission,title,description,category,address}=state.draft;
      const row=await api('/reports',{lat:Number(lat),lon:Number(lon),photo,permission,title,description,category,address});
      state.draft=null;
      next='mine';
      message=row.code+' сохранено на этом устройстве. Обращение не отправлено в администрацию.';
    } else if(form.dataset.form==='moderate') {
      await roleAction('moderation',id,{...data,masks});
      message='Решение сохранено.';
    } else if(form.dataset.form==='advance') {
      await roleAction('service',id,{...data,current:form.dataset.current,rework:data.action==='rework'});
      message='Статус обращения изменён.';
    } else if(form.dataset.form==='complaint') {
      await roleAction('complaint',id,{reason:data.reason});
      message='Жалоба отправлена модератору.';
    }
    formBusy(false);
    closeModal();
    if(next!==state.page) await selectPage(next);
    notice(message);
  } catch(error) { modalError(error.message); }
  finally { formBusy(false); }
});
window.addEventListener('hashchange',()=>{if(state.config) selectPage(location.hash.slice(1));});
(async()=>{
  try {
    state.config=await api('/bootstrap');
    filtersInit();
    await trips.restore();
    await Promise.all([selectPage(location.hash.slice(1)||'map'),initMap()]);
    await trips.startup();
    
  } catch(error) {
    notice('Не удалось запустить приложение. '+error.message,true);
  }
})();




