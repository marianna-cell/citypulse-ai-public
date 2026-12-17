/* Offline implementation of the CityPulse application API for Android. */
(() => {
  const {categories,statuses,priorities,serviceFlow,roles,classify,compare,evaluate}=window.CityPulseDomain;
  const reviewEngine=window.CityPulseReview;
  // Demo identities must never be available in a production build.
  const PRODUCTION_MODE = true;
  const demoUsers = PRODUCTION_MODE ? [] : [
    {id:1,login:'demo.resident',name:'Анна Орлова',role:'resident'},
    {id:2,login:'demo.moderator',name:'Елена Смирнова',role:'moderator'},
    {id:3,login:'demo.service',name:'Илья Соколов',role:'service'}
  ];
  const error=text=>{throw new Error(text);};
  const isPublic=status=>serviceFlow.includes(status);
  const district=(lat,lon)=>lat>=55.926&&lat<=55.9432&&lon>=37.493&&lon<=37.522?'Долгопрудный':'Другой район';
  const code=id=>'CP-'+String(id).padStart(4,'0');
  const hex=buffer=>Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,'0')).join('');
  const encode=text=>new TextEncoder().encode(text);
  const now=()=>Date.now();
  function initialState() {
    return {active:null,users:demoUsers.map(user=>({...user})),notices:[],complaints:[],
      nextReport:8,nextUser:4,nextNotice:1,nextComplaint:1,reports:[]};
  }
  const database = new Promise((resolve,reject)=>{
    const request=indexedDB.open('citypulse-android',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('data');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  async function access(mode,action) {
    const db=await database;
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('data',mode);
      const request=action(tx.objectStore('data'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onerror=()=>reject(tx.error);
      tx.onabort=()=>reject(tx.error);
    });
  }
  let pending = access('readonly',store=>store.get('state')).then(async state=>{
    if(state) {
      const byId=new Set(state.reports.filter(row=>row.demo&&row.id<8).map(row=>row.id));
      let changed=byId.size>0;
      for(const row of state.reports) for(const entry of row.history??[]) {
        if(entry.note==='Обращение принято системой') {
          entry.note='Сохранено на этом устройстве; не отправлено на сервер';
          changed=true;
        }
      }
      if(changed) {
        state.reports=state.reports.filter(row=>!byId.has(row.id));
        state.complaints=state.complaints.filter(item=>!byId.has(item.report_id));
        await access('readwrite',store=>store.put(state,'state'));
      }
      return state;
    }
    const fresh=initialState();
    await access('readwrite',store=>store.put(fresh,'state'));
    return fresh;
  });
  let sequence=Promise.resolve();
  function run(action,write) {
    const operation=sequence.then(async()=>{
      const current=await pending;
      const working=write?structuredClone(current):current;
      const result=await action(working);
      if(write) {
        await access('readwrite',store=>store.put(working,'state'));
        pending=Promise.resolve(working);
      }
      return result;
    });
    sequence=operation.catch(()=>{});
    return operation;
  }
  const currentUser=state=>state.users.find(user=>user.id===state.active);
  const safeUser=user=>user?{id:user.id,role:user.role,name:user.name}:null;
  function role(user,...roles) {
    if(!user) error('Войдите в аккаунт.');
    if(roles.length&&!roles.includes(user.role)) error('Для этого действия нужна другая роль.');
  }
  function clean(value,min,max,message) {
    const data=typeof value==='string'?value.trim().slice(0,max):'';
    if(data.length<min) error(message);
    return data;
  }
  async function password(value,salt) {
    const key=await crypto.subtle.importKey('raw',encode(value),'PBKDF2',false,['deriveBits']);
    return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encode(salt),iterations:180000},key,256));
  }
  function report(state,id) {
    const row=state.reports.find(row=>row.id===id);
    if(!row) error('Обращение не найдено.');
    return row;
  }
  function serialize(row,user) {
    const owner=user?.id===row.userId, moderator=user?.role==='moderator', priv=owner||moderator;
    const {id,title,description,category,lat,lon,address,district,status,priority,department,created,updated,due,demo}=row;
    return {id,code:code(id),title,description,category,lat,lon,address,district,status,priority,department,created,updated,due,demo,owner,
      assignee:priv||user?.role==='service'?row.assignee:null,parent:priv?row.parent:null,
      confirmCount:row.votes.length,confirmed:row.votes.includes(user?.id),
      photo:row.publicPhoto||(priv?row.photo:null),privatePhoto:moderator?row.photo:null,photoPublic:!!row.publicPhoto,
      history:row.history.filter(change=>priv||isPublic(change.status)||change.note==='Возвращено на проверку')};
  }
  function notify(state,userId,row,message) {
    state.notices.push({id:state.nextNotice++,userId,report_id:row.id,message:code(row.id)+' · '+message,created:now(),seen:null});
  }
  function transition(state,row,stage,note,fields={}) {
    Object.assign(row,fields,{status:stage,updated:now()});
    row.history.push({status:stage,note,time:row.updated});
    notify(state,row.userId,row,statuses[stage]);
  }
  function allow(row,stages) {
    if(!stages.includes(row.status)) error('Действие недоступно для текущего статуса. Обновите список.');
  }
  function suggestions(state,row) {
    const matches=compare(row,state.reports.filter(other=>!['rejected','merged'].includes(other.status) &&
      (Math.abs(other.created-row.created)<=2592000000||row.sha && row.sha===other.sha)));
    const alerts=[];
    if(matches.some(match=>match.samePhoto&&match.metres>100)) alerts.push('Одинаковое фото приложено к обращениям в разных местах.');
    if(row.text&&row.text.category!==row.category) alerts.push('Категория в форме отличается от подсказки по тексту.');
    if(row.vision?.[0]?.score>=0.45&&row.vision[0].category!==row.category) alerts.push('Фото и выбранная категория могут не совпадать.');
    if(row.vision?.[0]?.score>=0.45&&row.text&&row.text.category!==row.vision[0].category)
      alerts.push('Подсказки по фото и тексту различаются.');
    if(row.district==='Другой район') alerts.push('Точка находится вне области локальной карты.');
    return {text:row.text,vision:row.vision,visionState:row.visionState,matches:matches.slice(0,12),alerts,review:reviewEngine.check(row,state.reports,matches)};
  }
  function metrics(state) {
    const published=state.reports.filter(row=>isPublic(row.status));
    const solved=published.filter(row=>row.status==='solved');
    return {counts:Object.fromEntries(Object.keys(categories).map(id=>[id,published.filter(row=>row.category===id).length])),
      byStatus:Object.fromEntries(serviceFlow.map(id=>[id,published.filter(row=>row.status===id).length])),
      total:published.length,active:published.length-solved.length,solved:solved.length,
      review:state.reports.filter(row=>['new','review'].includes(row.status)).length,
      hours:solved.length?Math.round(solved.reduce((sum,row)=>sum+row.updated-row.created,0)/solved.length/360000)/10:null};
  }
  async function imageBitmap(src) {
    const img=new Image();
    img.src=src;
    await img.decode();
    return img;
  }
  async function photoSignatures(photo) {
    if(!photo) return {};
    if(!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(photo)||photo.length>3800000) error('Не удалось обработать фото.');
    const img=await imageBitmap(photo);
    const canvas=Object.assign(document.createElement('canvas'),{width:9,height:8});
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0,9,8);
    const {data}=ctx.getImageData(0,0,9,8);
    const brightness=i=>299*data[i*4]+587*data[i*4+1]+114*data[i*4+2];
    let hash=0n;
    for(let y=0;y<8;y++) for(let x=0;x<8;x++) hash=(hash<<1n)|BigInt(Number(brightness(y*9+x)>brightness(y*9+x+1)));
    return {sha:hex(await crypto.subtle.digest('SHA-256',encode(photo))),dhash:hash.toString(16).padStart(16,'0')};
  }
  async function publishPhoto(photo,input) {
    if(!photo||input.photoMode==='hide') return null;
    if(input.photoMode!=='show') error('Укажите, можно ли публиковать фото.');
    const masks=input.masks??[];
    if(!masks.length) return photo;
    const img=await imageBitmap(photo);
    const canvas=Object.assign(document.createElement('canvas'),{width:img.naturalWidth,height:img.naturalHeight});
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0);
    ctx.fillStyle='#131327';
    for(const [x0,y0,x1,y1] of masks) ctx.fillRect(x0*canvas.width,y0*canvas.height,(x1-x0)*canvas.width,(y1-y0)*canvas.height);
    return canvas.toDataURL('image/jpeg',.84);
  }
  let workingOn=null;
  function launchVision(state) {
    if(workingOn!==null) return;
    const row=state.reports.find(row=>row.visionState==='queued');
    if(!row) return;
    workingOn=row.id;
    // Android WebView serves bundled model files through the activity's request handler.
    // Load the model module from the document so its fetches retain that handler.
    setTimeout(async()=>{
      let vision=null;
      try {
        const {analyzePhoto}=await import('/mobile-vision.js');
        vision=await analyzePhoto(row.photo);
      } catch(error) { console.error('CityPulse photo analysis:', error.message); }
      try {
        await run(state=>{
          const current=report(state,row.id);
          current.vision=vision;
          current.visionState=vision?'done':'error';
        },true);
      } finally {
        workingOn=null;
        run(launchVision,false);
      }
    },80);
  }
  async function login(state,input) {
    if(!PRODUCTION_MODE && Object.hasOwn(roles,input.demo)) {
      state.active=demoUsers.find(user=>user.role===input.demo).id;
      return safeUser(currentUser(state));
    }
    if(PRODUCTION_MODE && input.demo) error('Демонстрационный вход отключён в production-сборке.');
    const name=typeof input.login==='string'?input.login.trim().toLowerCase():'';
    const value=typeof input.password==='string'?input.password.trim().slice(0,130):'';
    const existing=state.users.find(user=>user.login===name);
    if(input.register) {
      state.registrations=(state.registrations??[]).filter(time=>time>now()-1800000);
      if(state.registrations.length>=4) error('Слишком много регистраций. Попробуйте позже.');
      if(!/^[a-z0-9._-]{3,48}$/.test(name)||name.startsWith('demo.')) error('Логин от 3 символов на латинице.');
      if(value.length<10) error('Пароль должен содержать не меньше 10 символов.');
      if(existing) error('Логин уже занят.');
      const display=clean(input.name,2,64,'Укажите имя.');
      const salt=hex(crypto.getRandomValues(new Uint8Array(16)));
      const user={id:state.nextUser++,role:'resident',name:display,login:name,salt,secret:await password(value,salt)};
      state.users.push(user);
      state.registrations.push(now());
      state.active=user.id;
      return safeUser(user);
    }
    if(!existing?.secret||existing.secret!==await password(value,existing.salt)) error('Проверьте логин и пароль.');
    state.active=existing.id;
    return safeUser(existing);
  }
  async function submit(state,user,input) {
    role(user,'resident');
    const {lat,lon,category}=input;
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85||Math.abs(lon)>180) error('Выберите точку.');
    if(!Object.hasOwn(categories,category)) error('Выберите категорию.');
    if(input.permission!==true) error('Подтвердите передачу данных на проверку.');
    const title=clean(input.title,5,86,'Добавьте заголовок от 5 символов.');
    const description=clean(input.description,12,1000,'Добавьте описание от 12 символов.');
    const photo=input.photo??null;
    const created=now();
    reviewEngine.guard({description,lat,lon},user,state.reports,created);
    const row={...await photoSignatures(photo),id:state.nextReport++,userId:user.id,title,description,category,lat,lon,
      address:clean(input.address,0,140,''),district:district(lat,lon),status:'new',priority:'normal',parent:null,
      created,updated:created,demo:false,department:null,assignee:null,due:null,votes:[],
       history:[{status:'new',time:created,note:'Сохранено на этом устройстве; не отправлено на сервер'}],photo,publicPhoto:null,
      text:classify(description),vision:null,visionState:photo?'queued':'none'};
    state.reports.unshift(row);
    return serialize(row,user);
  }
  async function moderation(state,user,row,input) {
    role(user,'moderator');
    if(input.action==='review') {
      allow(row,['new']);
      return transition(state,row,'review','Модератор начал проверку');
    }
    allow(row,['review']);
    if(input.action==='reject') return transition(state,row,'rejected',clean(input.note,5,280,'Укажите причину отклонения.'));
    if(input.action==='merge') {
      const parent=report(state,Number(input.target));
      if(parent.id===row.id||!isPublic(parent.status)) error('Выберите другое опубликованное обращение.');
      return transition(state,row,'merged','Основное обращение '+code(parent.id),{parent:parent.id});
    }
    if(input.action!=='publish') error('Неизвестное действие.');
    const category=Object.hasOwn(categories,input.category)?input.category:row.category;
    const priority=Object.hasOwn(priorities,input.priority)?input.priority:row.priority;
    const publicPhoto=await publishPhoto(row.photo,input);
    transition(state,row,'published',clean(input.note,0,280,'')||'Модератор проверил и опубликовал обращение',
      {category,priority,department:categories[category].department,publicPhoto});
  }
  function service(state,user,row,input) {
    role(user,'service');
    const index=serviceFlow.indexOf(row.status);
    if(index<0||index>=serviceFlow.length-1||input.current!==row.status) error('Статус изменился. Обновите список.');
    const next=input.rework&&row.status==='check'?'working':serviceFlow[index+1];
    const fields={};
    if(next==='assigned') {
      fields.department=clean(input.department,3,100,'Укажите подразделение.');
      fields.assignee=clean(input.assignee,2,100,'Укажите исполнителя.');
    }
    if(next==='scheduled') {
      fields.due=clean(input.due,0,10,'');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(fields.due)||!Number.isFinite(Date.parse(fields.due))||
        new Date(fields.due).toISOString().slice(0,10)!==fields.due) error('Укажите дату работ.');
    }
    const note=clean(input.note,['check','solved'].includes(next)||input.rework?5:0,280,
      'Опишите выполненные работы или результат проверки.');
    transition(state,row,next,note,fields);
  }
  function decideComplaint(state,user,id,input) {
    role(user,'moderator');
    if(!['dismiss','return'].includes(input.action)) error('Выберите решение.');
    const complaint=state.complaints.find(complaint=>complaint.id===id&&!complaint.decision);
    if(!complaint) error('Жалоба уже закрыта.');
    const row=report(state,complaint.report_id);
    if(input.action==='return') {
      allow(row,serviceFlow);
      transition(state,row,'review','Возвращено на проверку',{publicPhoto:null});
      for(const item of state.complaints.filter(item=>item.report_id===row.id&&!item.decision)) {
        item.decision='return';
        notify(state,item.userId,row,'Жалоба рассмотрена');
      }
    } else {
      complaint.decision='dismiss';
      notify(state,complaint.userId,row,'Жалоба рассмотрена');
    }
  }
  function complaint(state,user,row,input) {
    role(user,'resident');
    allow(row,serviceFlow);
    const reason=clean(input.reason,5,280,'Опишите, что нужно проверить.');
    if(state.complaints.some(item=>item.report_id===row.id&&item.userId===user.id&&!item.decision)) {
      error('Жалоба на это обращение уже рассматривается.');
    }
    state.complaints.push({id:state.nextComplaint++,report_id:row.id,userId:user.id,reason,created:now(),decision:null});
  }
  function list(state,user,view) {
    let rows;
    if(view==='mine') {
      role(user);
      rows=state.reports.filter(row=>row.userId===user.id);
    } else if(view==='moderation') {
      role(user,'moderator');
      rows=state.reports.filter(row=>['new','review'].includes(row.status)).sort((a,b)=>a.created-b.created);
    } else if(view==='service') {
      role(user,'service');
      rows=state.reports.filter(row=>isPublic(row.status)).sort((a,b)=>b.updated-a.updated);
    } else rows=state.reports.filter(row=>isPublic(row.status));
    const result=rows.map(row=>({...serialize(row,user),...(view==='moderation'?{ai:suggestions(state,row)}:{})}));
    if(view==='moderation') result.sort((a,b)=>b.ai.review.score-a.ai.review.score||a.created-b.created);
    return result;
  }
  async function route(state,url,input) {
    const user=currentUser(state),path=url.pathname,write=input!==undefined;
    if(path==='/bootstrap') return {user:safeUser(user),categories,statuses,priorities,serviceFlow,roles,localRoles:true,vision:true,
      tiles:'https://tile.openstreetmap.org/{z}/{x}/{y}.png'};
    if(path==='/evaluate') return evaluate();
    if(path==='/metrics') {role(user,'moderator','service');return metrics(state);}
    if(path==='/session'&&write) return login(state,input);
    if(path==='/logout'&&write) {state.active=null;return {ok:true};}
    if(path==='/reports') return write?submit(state,user,input):list(state,user,url.searchParams.get('view'));
    if(path==='/notifications') {
      role(user);
      const rows=state.notices.filter(row=>row.userId===user.id).reverse().slice(0,100);
      if(!write) return rows;
      for(const row of state.notices) if(row.userId===user.id&&!row.seen) row.seen=now();
      return {ok:true};
    }
    if(path==='/complaints'&&!write) {
      role(user,'moderator');
      return state.complaints.filter(item=>!item.decision).map(item=>({...item,title:report(state,item.report_id).title}));
    }
    const decision=/^\/complaints\/(\d+)$/.exec(path);
    if(decision&&write) {decideComplaint(state,user,Number(decision[1]),input);return {ok:true};}
    const match=/^\/reports\/(\d+)(?:\/([a-z]+))?$/.exec(path);
    if(!match) error('Действие не найдено.');
    const row=report(state,Number(match[1])),action=match[2];
    if(!write&&!action) {
      if(!isPublic(row.status)&&row.userId!==user?.id&&user?.role!=='moderator') error('Обращение не найдено.');
      return serialize(row,user);
    }
    if(!write) error('Действие не найдено.');
    if(action==='moderation') await moderation(state,user,row,input);
    else if(action==='service') service(state,user,row,input);
    else if(action==='complaint') complaint(state,user,row,input);
    else if(action==='vision') {
      role(user,'moderator');
      if(row.photo&&row.visionState!=='queued') row.visionState='queued';
    } else if(action==='confirm') {
      role(user,'resident');
      allow(row,serviceFlow.slice(0,-1));
      if(row.userId===user.id) error('Своё обращение подтверждает другой житель.');
      if(!row.votes.includes(user.id)) row.votes.push(user.id);
    } else error('Действие не найдено.');
    return {ok:true};
  }
  window.CityPulseOffline = (path,input)=>{
    const operation=run(state=>route(state,new URL(path,location.origin),input),input!==undefined);
    if(['/bootstrap','/reports'].includes(path)||path.endsWith('/vision')) operation.then(()=>run(launchVision,false)).catch(()=>{});
    return operation;
  };
})();

