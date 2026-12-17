(() => {
  const geo=window.CityPulseNav;
  const sources=window.CityPulseSources;
  let catalog=[],city=null,gps=null,pendingGps=null,cityMatches=[],citySearch=0;
  let overview,labels,issues,answerPins,archive=[],notes=[],archiveReady=false,useOnline=false,tileWarned=false;
  let listening=false,activeTurn=0,last=[],lastReply='';
  let greetingTimeout=0, voiceTurn=false, browserMic=null;
  const cityKey='citypulse.city.v3';
  const categories=[
    ['road',/(?:^| )(?:ям[ауыо]?|ямк\S*|выбоин\S*|покрыти\S*|асфальт\S*|обочин\S*)(?: |$)/iu],
    ['light',/фонар|освещен/iu],['sidewalk',/тротуар|пешеходн/iu],
    ['signal',/светофор|разметк|дорожн.{0,6}знак/iu],
    ['works',/перекрыт|ремонт (?:дорог|покрыти|тротуар|улиц|мост)|дорожн.{0,6}работ/iu],['transit',/остановк/iu]
  ];
  const cityText=()=>city?.name??'Вся Россия';
  const mapPoint=(lat,lon)=>[lat,geo.displayLon(lon,state.map?.getCenter().lng??95)];
  const currentPlace=()=>{const p=state.map.getCenter();return [p.lat,geo.displayLon(p.lng,0)];};
  const realRows=rows=>rows.filter(row=>!row.demo);
  const inside=row=>state.map.getBounds().contains(mapPoint(row.lat,row.lon));

  async function restore() {
    catalog=await geo.cities();
    city=catalog.find(item=>item.id===localStorage.getItem(cityKey))??null;
  }
  function caption() {
    $('#map-heading').textContent=cityText();
    $('#city-name').textContent=cityText();
    $('#selected-city').textContent=cityText();
    $('#map-caption').textContent=useOnline?'Подложка OpenStreetMap':'Встроенная обзорная карта России';
    $('#tile-mode').textContent=useOnline?'Встроенная карта':'Онлайн-карта';
  }
  function layers() {
    const map=state.map;
    overview?.addTo(map);
    if(useOnline) {
      labels?.remove(); state.geo?.remove();
      if(!state.online) {
        state.online=L.tileLayer(state.config.tiles,{maxZoom:19,updateWhenIdle:true,keepBuffer:1});
        state.online.on('tileload',()=>{tileWarned=false;});
        state.online.on('tileerror',()=>{
          if(tileWarned||!useOnline) return;
          tileWarned=true;
          notice('Часть онлайн-карты не загрузилась. На этих участках показана встроенная подложка.',true);
        });
      }
      state.online.addTo(map);
    } else {
      state.online?.remove(); labels?.addTo(map); state.geo?.addTo(map);
    }
    caption();
    drawLayers();
  }
  function recenter() {
    if(!state.map) return;
    state.map.invalidateSize();
    if(city) {
      const [lat,lon]=geo.cityPos(city);
      state.map.setView([lat,geo.displayLon(lon)],city.id===geo.localId?14:12,{animate:false});
    } else {
      state.map.fitBounds([[41,19],[80,191]],{padding:[10,10],maxZoom:4,animate:false});
    }
    renderMap();
  }
  async function startup() {
    useOnline=localStorage.getItem('citypulse.tiles.v3')==='online';
    labels=L.layerGroup();
    issues=L.layerGroup().addTo(state.map);
    answerPins=L.layerGroup().addTo(state.map);
    state.map.createPane('overview').style.zIndex='180';
    state.map.on('moveend',drawLayers);
    layers();
    recenter();
    const results=await Promise.allSettled([
      fetch('/country.geojson').then(response=>{
        if(!response.ok) throw new Error('Встроенная подложка недоступна.');
        return response.json();
      }),
      sources.loadArchive()
    ]);
    if(results[0].status==='fulfilled') {
      overview=L.geoJSON(results[0].value,{pane:'overview',renderer:L.canvas({pane:'overview'}),
        interactive:false,style:{color:'#9cabb8',fillColor:'#f1eee1',fillOpacity:1,weight:1}});
    }
    if(results[1].status==='fulfilled') {archive=results[1].value;archiveReady=true;}
    if(results.some(result=>result.status==='rejected')) notice('Часть встроенных данных не загрузилась.',true);
    layers();
  }
  function drawLayers() {
    if(!issues) return;
    const map=state.map,zoom=map.getZoom();
    issues.clearLayers();
    labels.clearLayers();
    if(!useOnline) {
      const names=catalog.filter(city=>inside(city)).slice(0,zoom<5?33:zoom<8?48:zoom<11?65:100);
      const positions=[];
      for(const item of names) {
        const point=mapPoint(item.lat,item.lon);
        const pixel=map.latLngToContainerPoint(point);
        if(positions.some(previous=>Math.abs(previous.x-pixel.x)<75&&Math.abs(previous.y-pixel.y)<15)) continue;
        positions.push(pixel);
        L.marker(point,{keyboard:true,title:item.name,icon:L.divIcon({
          className:'country-city',html:esc(item.name),iconSize:[0,0]
        })}).on('click',()=>setCity(item)).addTo(labels);
      }
    }
    const cells=new Map();
    for(const row of [...notes,...archive]) {
      if(!inside(row)) continue;
      const pos=mapPoint(row.lat,row.lon);
      const pixel=map.project(pos);
      const grid=zoom<9?31:zoom<13?24:15;
      const id=Math.floor(pixel.x/grid)+':'+Math.floor(pixel.y/grid);
      const found=cells.get(id);
      if(found) found.count++;
      else cells.set(id,{row,pos,count:1});
    }
    for(const {row,pos,count} of Array.from(cells.values()).slice(0,360)) {
      const color=row.kind==='note'?'#9b4800':'#6653c3';
      const pin=L.circleMarker(pos,{radius:count>1?Math.min(11,5+Math.log2(count)):5,color:'#fff',
        weight:1.5,fillColor:color,fillOpacity:.89}).addTo(issues);
      pin.bindTooltip(esc(count>1?count+' записей в этой части карты':row.title));
      pin.on('click',()=>count>1&&zoom<15?map.setView(pos,Math.min(15,zoom+3)):detail(row));
    }
  }
  function setCity(item) {
    city=item;
    if(item) localStorage.setItem(cityKey,item.id);
    else localStorage.removeItem(cityKey);
    caption();
    recenter();
  }
  function showCities(matches) {
    cityMatches=matches;
    const box=$('#city-options');
    if(!box) return;
    box.innerHTML=matches.map((item,index)=>
      '<button class="option-row" type="button" data-action="pick-city" data-index="'+index+'"><strong>'+
      esc(item.name)+'</strong><span>'+item.lat.toFixed(2)+', '+item.lon.toFixed(2)+'</span></button>').join('')||
      '<p class="muted">Город не найден. Можно выбрать район прямо на карте.</p>';
  }
  async function cityDialog() {
    openModal('Город или область карты','<div class="stack">'+
      rowButtons(btn('detect-city','Моё местоположение',{kind:'primary'}),btn('open-country','Вся Россия'))+
      '<label class="field">Найти город<input id="city-search" type="search" placeholder="Например, Казань" autocomplete="off"></label>'+
      '<div class="option-list" id="city-options"></div>'+errorBox+'</div>');
    showCities(await geo.searchCities(''));
  }
  function requestGps() {
    if(pendingGps) return pendingGps;
    pendingGps=new Promise((resolve,reject)=>{
      if(window.CityPulseAndroid) {
        const handle=event=>{
          clearTimeout(timer);
          if(event.detail.error) reject(new Error(event.detail.error)); else resolve([event.detail.lat,event.detail.lon]);
        };
        const timer=setTimeout(()=>{
          window.removeEventListener('citypulse-location',handle);
          reject(new Error('Геолокация недоступна.'));
        },45000);
        window.addEventListener('citypulse-location',handle,{once:true});
        window.CityPulseAndroid.locate();
      } else if(navigator.geolocation) navigator.geolocation.getCurrentPosition(
        ({coords})=>resolve([coords.latitude,coords.longitude]),()=>reject(new Error('Геолокация недоступна.')),
        {enableHighAccuracy:true,maximumAge:60000,timeout:14000});
      else reject(new Error('Геолокация недоступна.'));
    }).then(point=>{gps=point;return point;}).finally(()=>{pendingGps=null;});
    return pendingGps;
  }
  async function locate(draftMode=false) {
    const point=await requestGps();
    if(draftMode&&state.draft) {
      saveDraft();
      choosePoint(...point);
      return;
    }
    const nearbyCity=geo.nearestCity(catalog,point);
    if(nearbyCity) setCity(nearbyCity);
    state.nearby=point;
    state.position?.remove();
    state.position=L.circleMarker(mapPoint(...point),{radius:7,color:'#fff',weight:2,fillColor:'#294ac1',fillOpacity:1})
      .addTo(state.map).bindTooltip('Ваше примерное местоположение');
    state.map.setView(mapPoint(...point),14);
    renderMap();
    return point;
  }
  function detail(row) {
    if(row.kind==='resident') {showReport(row.id).catch(error=>notice(error.message,true));return;}
    const wording=row.kind==='archive'?
      'Архивная отметка о недостатке дороги при оформлении ДТП. Текущее состояние участка неизвестно.':
      'Открытая заметка участника карты. Актуальность не подтверждена.';
    openModal(row.title,'<div class="stack"><p>'+esc(row.description)+'</p>'+
      '<p>'+esc([row.address,row.date].filter(Boolean).join(' · '))+'</p>'+
      '<p class="muted">'+esc(wording)+'</p>'+
      '<p><a href="'+esc(row.url)+'" target="_blank" rel="noopener">'+esc(row.source)+'</a>'+
      (row.kind==='archive'?' · запись № '+esc(row.id):'')+'</p>'+
      rowButtons(btn('focus-issue','Показать на карте',{data:'data-lat="'+row.lat+'" data-lon="'+row.lon+'"'}))+'</div>');
  }
  const assistant=()=>$('#assistant');
  const idleMessage='Нажми, чтобы задать вопрос';
  const phases={
    idle:idleMessage, permission:'Разреши доступ к микрофону',
    starting:'Включаю микрофон…', listening:'Слушаю тебя…',
    processing:'Распознаю голос…', thinking:'Смотрю, что есть на карте…', speaking:'Отвечаю…'
  };
  function voiceStatus(phase,message=phases[phase]) {
    assistant().dataset.phase=phase;
    $('#assistant-status').textContent=message;
    $('#assistant-mic-label').textContent=phase==='listening'?'Завершить':'Говорить';
    $('#assistant-mic').setAttribute('aria-pressed',String(phase==='listening'));
    $('#assistant-mic').disabled=['permission','starting','processing'].includes(phase);
    if(phase!=='listening') assistant().style.removeProperty('--voice-level');
  }
  function transcript(text='') {
    $('#assistant-transcript').textContent=text;
    $('#assistant-transcript').hidden=!text;
  }
  function speak(text,id='reply') {
    voiceStatus('speaking');
    if(window.CityPulseAndroid?.speak) {
      window.CityPulseAndroid.speak(text,id);
      return;
    }
    if(!window.speechSynthesis) {
      window.dispatchEvent(new CustomEvent('citypulse-tts',{detail:{id,error:'Озвучивание недоступно.'}}));
      return;
    }
    window.speechSynthesis.cancel();
    const utterance=new SpeechSynthesisUtterance(text);
    utterance.lang='ru-RU';
    utterance.rate=.94;
    utterance.onend=()=>window.dispatchEvent(new CustomEvent('citypulse-tts',{detail:{id,done:true}}));
    utterance.onerror=()=>window.dispatchEvent(new CustomEvent('citypulse-tts',{detail:{id,error:'Озвучивание недоступно.'}}));
    window.speechSynthesis.speak(utterance);
  }
  function reply(text,voice=true,id='reply') {
    lastReply=text;
    $('#assistant-reply').textContent=text;
    $('#assistant-repeat').hidden=false;
    if(voice) speak(text,id);
  }
  function listen() {
    if(listening||assistant().hidden) return;
    clearTimeout(greetingTimeout);
    greetingTimeout=0;
    ++activeTurn;
    voiceTurn=false;
    listening=true;
    transcript();
    voiceStatus('starting');
    if(window.CityPulseAndroid) {window.CityPulseAndroid.listen();return;}
    const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Recognition) {receiveSpeech({error:'Распознавание речи недоступно.'});return;}
    try {
      const app=new Recognition();
      browserMic=app;
      app.lang='ru-RU';
      app.interimResults=true;
      window.speechSynthesis?.cancel();
      app.onstart=()=>receiveSpeech({phase:'listening'});
      app.onspeechend=()=>receiveSpeech({phase:'processing'});
      app.onresult=event=>{
        const result=event.results[event.resultIndex];
        receiveSpeech(result.isFinal?{text:result[0].transcript}:{partial:result[0].transcript});
      };
      app.onerror=()=>receiveSpeech({error:'Речь не распознана.'});
      app.onend=()=>{if(listening) finishListening();};
      app.start();
    } catch {receiveSpeech({error:'Распознавание речи недоступно.'});}
  }
  function finishListening() {
    listening=false;
    browserMic=null;
    transcript();
    voiceStatus('idle');
  }
  function cancelListening() {
    if(listening) {
      window.CityPulseAndroid?.cancelListening?.();
      browserMic?.abort();
      finishListening();
    }
  }
  function microphone() {
    if(!listening) {listen();return;}
    if(assistant().dataset.phase!=='listening') return;
    voiceStatus('processing');
    window.CityPulseAndroid?.stopListening?.();
    browserMic?.stop();
  }
  function receiveSpeech(data) {
    if(!listening||assistant().hidden) return;
    if(data.phase) {voiceStatus(data.phase);return;}
    if(Number.isFinite(data.level)) {
      assistant().style.setProperty('--voice-level',Math.max(0,Math.min(1,data.level)));
      return;
    }
    if(data.partial) {transcript(data.partial);return;}
    finishListening();
    if(data.error) {voiceStatus('idle',data.error);return;}
    if(!data.text) return;
    $('#assistant-query').value=data.text;
    answer(data.text,true);
  }
  async function openAssistant() {
    if(state.page!=='map') await selectPage('map');
    const card=assistant();
    if(!card.hidden) {card.scrollIntoView({block:'nearest'});listen();return;}
    card.hidden=false;
    $('#assistant-launch').hidden=true;
    card.scrollIntoView({block:'nearest'});
    greetingTimeout=setTimeout(()=>listen(),7500);
    reply('Привет! Могу показать дорожные проблемы рядом или в другом городе. Что посмотреть?',true,'hello');
  }
  function showResults(rows) {
    last=rows;
    answerPins.clearLayers();
    for(const row of rows.slice(0,12)) {
      L.circleMarker(mapPoint(row.lat,row.lon),{radius:8,color:'#bd4b0d',weight:2,fill:false})
        .bindTooltip(esc(row.title)).on('click',()=>detail(row)).addTo(answerPins);
    }
    const result=$('#assistant-results');
    result.innerHTML=rows.slice(0,12).map((row,index)=>
      '<li>'+btn('assistant-issue',row.title,{small:true,data:'data-index="'+index+'"'})+
      '<small>'+esc([row.address,row.date,row.kind==='archive'?'архив':row.source].filter(Boolean).join(' · '))+'</small></li>'
    ).join('');
    result.hidden=!rows.length;
    $('#assistant-map').hidden=!rows.length;
  }

  function placeForVoice(row,full=false) {
    const parts=String(row.address||'').split(',').map(part=>part.trim());
    const street=parts.find(part=>/^(ул(?:ица)?|пр(?:оспект)?|пер(?:еулок)?|бульвар|шоссе|набережная)(?:[. -]|$)/iu.test(part));
    if(!street) return full?row.address:'';
    const name=street.replace(/^ул(?:ица)?[. ]+/i,'улица ')
      .replace(/^пр(?:оспект)?[. -]+/i,'проспект ')
      .replace(/^пер(?:еулок)?[. ]+/i,'переулок ');
    const number=parts[parts.indexOf(street)+1];
    return name+(full&&/^\d+[а-я]?(?:\/\d+)?$/iu.test(number??'')?', дом '+number:'');
  }
  function issueForVoice(row,full=false) {
    const title=row.title;
    let subject=title;
    if(/дорожных знаков/i.test(title)) subject=title.includes('Отсутствие')?'Не хватало дорожных знаков':'Были проблемы с дорожными знаками';
    else if(/разметк/i.test(title)&&row.kind==='archive') subject='Разметку было плохо видно';
    else if(/освещен/i.test(title)&&row.kind==='archive') subject='Были проблемы с освещением';
    const place=placeForVoice(row,full);
    return [subject,place].filter(Boolean).join(' — ');
  }
  function sayDate(text) {
    const date=new Date(text+'T12:00:00Z');
    return Number.isNaN(date.valueOf())?text:new Intl.DateTimeFormat('ru',{
      day:'numeric',month:'long',year:'numeric',timeZone:'UTC'
    }).format(date).replace(/\sг\.$/u,' года');
  }
  function showOnMap() {
    if(!last.length) return;
    state.map.fitBounds(L.latLngBounds(last.slice(0,12).map(row=>mapPoint(row.lat,row.lon))).pad(.15),{maxZoom:15,animate:false});
    $('#map').scrollIntoView({block:'nearest'});
  }
  async function inspect(point,radius,category,turn) {
    let sourceFailed=false;
    if(navigator.onLine) {
      try {
        const found=await sources.fetchNotes(point);
        if(turn!==activeTurn) return;
        const byId=new Map(notes.map(row=>[row.key,row]));
        for(const row of found) byId.set(row.key,row);
        notes=Array.from(byId.values()).slice(-800);
      } catch {sourceFailed=true;}
    }
    if(turn!==activeTurn) return;
    if(!archiveReady) {
      try {archive=await sources.loadArchive();archiveReady=true;} catch {}
    }
    if(turn!==activeTurn) return;
    const own=realRows(state.rows).filter(row=>row.status!=='solved').map(row=>({...row,kind:'resident',
      key:'resident-'+row.id,source:'Обращение CityPulse',date:new Date(row.created).toISOString().slice(0,10)}));
    const unique=new Set();
    const list=[...own,...notes,...archive].flatMap(row=>{
      const distance=geo.distance(point,[row.lat,row.lon]);
      if(distance>radius||category&&(row.defects?!row.defects.some(([kind])=>kind===category):row.category!==category)) return [];
      const match=category&&row.defects?.find(([key])=>key===category);
      return [{...row,distance,title:match?match[1]:row.title}];
    }).sort((a,b)=>(a.kind==='archive')-(b.kind==='archive')||a.distance-b.distance);
    const matches=list.filter(row=>{
      const key=[Math.round(row.lat*800),Math.round(row.lon*450),row.title].join(':');
      if(unique.has(key)) return false;
      unique.add(key);return true;
    });
    return {matches,sourceFailed};
  }
  let context=null;
  async function answer(text,byVoice=false) {
    const phrase=geo.normalize(text);
    if(!phrase) return;
    const turn=++activeTurn;
    voiceTurn=byVoice;
    delete assistant().dataset.sourceStatus;
    voiceStatus('idle');
    if(/^(?:повтори|повторите|еще раз)/.test(phrase)&&lastReply) {speak(lastReply);return;}
    if(/^(?:закрой|выход|пока|стоп)$/.test(phrase)) {closeAssistant();return;}
    const numbered=/^(?:расскажи про |покажи )?(?:номер )?(первая|первую|вторая|вторую|третья|третью|[123])$/.exec(phrase)?.[1];
    if(numbered&&last.length) {
      const index=/^пер/.test(numbered)?0:/^вт/.test(numbered)?1:/^трет/.test(numbered)?2:Number(numbered)-1;
      const item=last[index];
      if(item) {
        focus(item);
        reply(issueForVoice(item,true)+'. '+(item.kind==='archive'?'Это архивная отметка от '+sayDate(item.date)+'.':
          'Источник — '+item.source+'.'));
      } else reply('В подборке нет записи с таким номером.');
      return;
    }
    if(/^(?:где|покажи (?:на карте|их)|где они|покажи их на карте)$/.test(phrase)&&last.length) {
      showOnMap();
      reply('Показываю места на карте.');
      return;
    }
    if(/^(?:привет|здравствуй|что ты умеешь|помоги)/.test(phrase)) {
      reply('Могу показать, где сообщали о ямах, плохом освещении или ремонте. Например, спроси: «Какие проблемы в Казани?»');
      return;
    }
    if(/^(?:спасибо|благодарю)(?: тебе| большое)?$/.test(phrase)) {
      reply('Пожалуйста! Если понадобится, могу посмотреть другой район.');
      return;
    }
    const explicitCity=geo.cityFromSpeech(catalog,phrase);
    const category=categories.find(([,pattern])=>pattern.test(phrase))?.[0];
    const here=/(?:здесь|рядом|поблизости|вокруг меня|возле меня)/.test(phrase);
    const placeRequested=/(?:^| )(?:в|во|городе) [а-я]/.test(phrase);
    const sameTopic=category||/проблем|дорож|дорог|городск.{0,8}инфраструктур|обращен|сводк/.test(phrase);
    const locationOnly=/^(?:а )?(?:здесь|рядом|поблизости|(?:в|во) [а-я]+(?: [а-я]+){0,2})$/.test(phrase);
    const unrelated=/погод|температур|рецепт|анекдот|переведи|стих|кафе|ресторан|кулинари|сколько будет|расскажи сказк|холодильник|в спальне/.test(phrase);
    if(unrelated||!sameTopic&&!(locationOnly&&(context||here))) {
      reply('Я помогаю с дорогами и городской инфраструктурой. Могу показать проблемы рядом или в другом городе.');
      return;
    }
    if(placeRequested&&!explicitCity&&!here&&!/в этом (?:городе|районе)|в этом месте/.test(phrase)) {
      reply('Не нашёл этот город. Назови его отдельно или выбери через поиск городов.');
      return;
    }
    if(explicitCity) setCity(explicitCity);
    const nearby=/(?:рядом со мной|вокруг меня|возле меня)/.test(phrase)||
      !explicitCity&&here&&state.map.getZoom()<8;
    let point=explicitCity?geo.cityPos(explicitCity):here?currentPlace():context?.point??(city?geo.cityPos(city):currentPlace());
    if(nearby) {
      try {point=await locate();} catch {
        if(turn===activeTurn) reply('Не удалось получить геопозицию. Приблизь нужное место на карте и скажи «Покажи проблемы здесь».');
        return;
      }
    }
    if(turn!==activeTurn) return;
    if(!explicitCity&&!nearby&&state.map.getZoom()<8&&!context) {
      reply('Сейчас открыта карта всей России. Назови город или приблизь нужное место на карте.');
      return;
    }
    const radius=nearby?2500:explicitCity||!here?13000:4000;
    context={point};
    if(here&&!nearby||!explicitCity&&state.map.getZoom()<11) state.map.setView(mapPoint(...point),13);
    voiceStatus('thinking');
    const result=await inspect(point,radius,category,turn);
    if(!result||turn!==activeTurn) return;
    const {matches,sourceFailed}=result;
    const sourceStatus=sourceFailed?'Заметки OpenStreetMap сейчас недоступны.':!navigator.onLine?
      'Сейчас показаны сохранённые данные.':'';
    if(sourceStatus) assistant().dataset.sourceStatus=sourceStatus;
    else delete assistant().dataset.sourceStatus;
    drawLayers();
    showResults(matches);
    if(!matches.length) {
      reply(archiveReady?'Я пока не нашёл записей в этой области. Могу посмотреть соседний район.':
        'Сейчас доступна только часть источников. По запросу записей нет.');
      return;
    }
    const active=matches.filter(row=>row.kind!=='archive');
    const examples=[...new Set((active.length?active:matches).slice(0,8).map(row=>issueForVoice(row)))].slice(0,2);
    const heading=active.length?'Посмотри, что отмечено в этой области.':'Нашёл архивные записи. С тех пор дорогу могли отремонтировать.';
    reply(heading+'\n'+examples.join('. ')+'. Остальные места есть на карте.');
  }
  function focus(row) {
    state.map.setView(mapPoint(row.lat,row.lon),16,{animate:false});
    state.highlight?.remove();
    state.highlight=L.circleMarker(mapPoint(row.lat,row.lon),{radius:11,color:'#bd4b0d',weight:3,fill:false}).addTo(state.map);
  }
  function closeAssistant() {
    ++activeTurn;
    assistant().hidden=true;
    $('#assistant-launch').hidden=false;
    clearTimeout(greetingTimeout);
    greetingTimeout=0;
    voiceTurn=false;
    cancelListening();
    answerPins?.clearLayers();
    window.CityPulseAndroid?.stopSpeech?.();
    window.speechSynthesis?.cancel();
  }
  window.addEventListener('citypulse-speech',event=>receiveSpeech(event.detail));
  window.addEventListener('citypulse-tts',event=>{
    if(assistant().hidden) return;
    const {id,error,done,phase}=event.detail;
    if(phase==='speaking'&&!listening) voiceStatus('speaking');
    if(error||done) voiceStatus('idle',error||assistant().dataset.sourceStatus||idleMessage);
    if(id==='hello'&&greetingTimeout&&(done||error)) {
      clearTimeout(greetingTimeout);
      greetingTimeout=0;
      listen();
    } else if(id==='reply'&&done&&voiceTurn&&$('#assistant-continuous').checked) {
      voiceTurn=false;
      listen();
    }
  });
  document.addEventListener('input',async event=>{
    if(event.target.id!=='city-search') return;
    const stamp=++citySearch;
    const matches=await geo.searchCities(event.target.value);
    if(stamp===citySearch) showCities(matches);
  });
  document.addEventListener('submit',event=>{
    if(event.target.id!=='assistant-form') return;
    event.preventDefault();
    cancelListening();
    clearTimeout(greetingTimeout);
    greetingTimeout=0;
    answer($('#assistant-query').value);
  });
  window.CityPulseTrip={restore,startup,cityRows:realRows,cityText,caption,locate,recenter,displayPoint:mapPoint,
    dismissAssistant:()=>{if(assistant().hidden)return false;closeAssistant();return true;},
    toggleMap:()=>{useOnline=!useOnline;localStorage.setItem('citypulse.tiles.v3',useOnline?'online':'local');layers();},
    actions:{
      'cities':cityDialog,'detect-city':async()=>{await locate();closeModal();},
      'open-country':()=>{setCity(null);context=null;closeModal();},
      'pick-city':button=>{setCity(cityMatches[Number(button.dataset.index)]);context=null;closeModal();},
      'assistant':openAssistant,'assistant-close':closeAssistant,'assistant-listen':microphone,'assistant-map':showOnMap,
      'assistant-repeat':()=>{if(lastReply)speak(lastReply);},
      'assistant-issue':button=>{const row=last[Number(button.dataset.index)];if(row){focus(row);detail(row);}},
      'assistant-here':()=>{assistant().hidden=false;$('#assistant-launch').hidden=true;assistant().scrollIntoView({block:'nearest'});answer('Покажи проблемы здесь');},
      'focus-issue':button=>{closeModal();focus({lat:Number(button.dataset.lat),lon:Number(button.dataset.lon)});}
    }};
})();
