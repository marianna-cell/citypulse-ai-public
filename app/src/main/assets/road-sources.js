(() => {
  const geo=window.CityPulseNav;
  const archiveUrl='https://dtp-stat.ru/opendata/';
  const coverage='Архив дорожных недостатков за 2025 год и январь 2026 года';
  const recent=new Map();
  let archive;
  const notePatterns=[
    ['road', /(?:ям[ауыо]|выбоин|провал(?:ился|илась| покрытия)|колейност|разбит.{0,14}дорог|плох.{0,14}(?:дорог|асфальт|покрыти)|pothole)/iu],
    ['works', /(?:перекрыт|ремонт дорог|ремонт моста|дорожные работы|road closed)/iu],
    ['light', /(?:не горят фонар|не работает освещен|отсутствует освещен)/iu],
    ['sidewalk', /(?:разбит.{0,12}тротуар|поврежд.{0,12}тротуар|нет тротуара)/iu],
    ['signal', /(?:не работает светофор|сломал.{0,10}светофор|нет разметки)/iu],
    ['transit', /(?:сломан.{0,16}остановк|поврежд.{0,16}остановк)/iu]
  ];
  async function loadArchive() {
    return archive??=fetch('/road-observations.json').then(response=>{
      if(!response.ok) throw new Error('Встроенный архив дорожных недостатков недоступен.');
      return response.json();
    }).then(entries=>entries.map(([id,lat,lon,date,address,defects])=>({
      key:'archive-'+id, id,lat,lon,date,address,title:defects[0][1],category:defects[0][0],defects,
      description:defects.map(([,text])=>text).join('. '),source:'Карта ДТП · данные Госавтоинспекции',
      kind:'archive',url:archiveUrl
    })));
  }
  function parseNotes(payload) {
    return (payload.features??[]).flatMap(feature=>{
      const props=feature.properties, coords=feature.geometry?.coordinates;
      if(props?.status!=='open'||!Number.isSafeInteger(props.id)||!coords?.every(Number.isFinite)) return [];
      const [lon,lat]=coords;
      const first=props.comments?.find(comment=>comment.action==='opened'&&comment.text);
      const text=first?.text?.replace(/https?:\/\/\S+/g,'').trim().slice(0,320);
      if(!text||/(?:уже (?:починили|отремонтировали)|устранен|исправлен|больше нет|закрыть заметку)/iu.test(text)) return [];
      const category=notePatterns.find(([,pattern])=>pattern.test(text))?.[0];
      if(!category) return [];
      return [{key:'osm-'+props.id,id:props.id,lat,lon,category,title:text.split(/\n/)[0].slice(0,110),
        description:text,address:'',date:(props.date_created??'').slice(0,10),kind:'note',
        source:'Открытая заметка OpenStreetMap',url:'https://www.openstreetmap.org/note/'+props.id}];
    });
  }
  async function fetchNotes(point) {
    const [lat,lon]=point;
    const centerLat=Math.round(lat*20)/20;
    const centerLon=Math.max(-179.92,Math.min(179.92,Math.round(geo.displayLon(lon,0)*10)/10));
    const key=centerLat+','+centerLon;
    const saved=recent.get(key);
    if(saved&&saved.expires>Date.now()) return saved.request;
    const bbox=[centerLon-.08,centerLat-.045,centerLon+.08,centerLat+.045].map(value=>value.toFixed(5)).join(',');
    const request=fetch('https://api.openstreetmap.org/api/0.6/notes.json?bbox='+bbox+'&closed=0&limit=100',
      {signal:AbortSignal.timeout(6000),credentials:'omit'})
      .then(response=>{if(!response.ok) throw new Error('OpenStreetMap не отвечает.');return response.json();})
      .then(parseNotes).catch(error=>{recent.delete(key);throw error;});
    recent.set(key,{request,expires:Date.now()+900000});
    if(recent.size>30) recent.delete(recent.keys().next().value);
    return request;
  }
  window.CityPulseSources={loadArchive,fetchNotes,parseNotes,coverage};
})();
