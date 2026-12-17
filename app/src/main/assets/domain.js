const categories = {
  road: {label:'Дороги', icon:'≋', color:'#7046df', department:'Дорожная служба'},
  light: {label:'Освещение', icon:'☼', color:'#a15e08', department:'Горсвет'},
  signal: {label:'Светофоры', icon:'⋮', color:'#b83d4f', department:'Центр организации движения'},
  works: {label:'Городские работы', icon:'⚒', color:'#ae4a22', department:'Дирекция городских работ'},
  sidewalk: {label:'Тротуары', icon:'▤', color:'#2465b1', department:'Служба благоустройства'},
  transit: {label:'Транспорт', icon:'▣', color:'#315f9d', department:'Транспортная служба'},
  waste: {label:'Чистота', icon:'♻', color:'#087b64', department:'Служба уборки'}
};
const statuses = {
  new:'Новое', review:'На проверке', published:'Опубликовано', received:'Получено службой',
  assigned:'Назначено исполнителю', scheduled:'Запланировано', working:'В работе',
  check:'Ожидает проверки результата', solved:'Решено', rejected:'Отклонено', merged:'Объединено'
};
const serviceFlow = ['published','received','assigned','scheduled','working','check','solved'];
const roles = {resident:'Житель', moderator:'Модератор', service:'Городская служба'};
const priorities = {normal:'Обычный', important:'Повышенный', urgent:'Срочный'};
const texts = {
  road: [
    'глубокая яма на дороге возле перекрестка', 'трещина на асфальте вдоль дороги',
    'разбит асфальт на проезжей части', 'опасная выбоина посреди полосы',
    'провалилось дорожное покрытие рядом с переходом', 'яма на дороге после ремонта',
    'крупная выбоина возле двора', 'на дороге большая яма и трещина'
  ],
  light: [
    'у перехода не горит фонарь', 'улица темная сломался фонарь',
    'у школы погасли фонари и темно', 'не работает уличное освещение',
    'вечером вдоль тротуара не горят фонари', 'мерцает лампа на столбе',
    'светильник на опоре перегорел', 'фонарь у дороги не горит второй вечер'
  ],
  signal: [
    'светофор сломался на перекрестке', 'светофор мигает желтым', 'зеленый сигнал светофора не включается',
    'погас красный сигнал для автомобилей', 'на переходе завис сигнал светофора',
    'не работает кнопка пешеходного светофора', 'отключились оба светофора на перекрестке',
    'светофор показывает одновременно красный и зеленый'
  ],
  works: [
    'ремонт дороги закрыли проезд', 'строители выставили ограждение около дома',
    'раскопали дорогу коммунальные работы', 'объезд участка из за ремонта',
    'перекрытие улицы для замены труб', 'ограждение ремонтной зоны упало',
    'временные дорожные работы перекрыли движение', 'канава после земляных работ без ограждения'
  ],
  sidewalk: [
    'разбита плитка на тротуаре', 'поврежден бордюр пешеходной дорожки', 'тротуар перекрыт препятствием',
    'из тротуара торчит плитка', 'на пешеходной дорожке провалилось покрытие',
    'узкий проход у бордюра и высокий порог', 'на тротуаре ступенька провалилась',
    'неудобный съезд с тротуара нет пандуса'
  ],
  transit: [
    'сломана крыша автобусной остановки', 'отсутствует табличка расписания на остановке',
    'поврежден павильон остановки общественного транспорта', 'сиденье на остановке сломано',
    'автобусная остановка без указателя маршрутов', 'не работает электронное табло прибытия автобусов',
    'разбито стекло павильона остановки', 'расписание транспорта на остановке оторвано'
  ],
  waste: [
    'контейнер переполнен мусор лежит вокруг', 'около остановки куча мусора',
    'переполненные баки во дворе', 'у площадки разбросаны пакеты с отходами',
    'не вывезли мусор из контейнера', 'возле дома стихийная свалка отходов',
    'контейнер для мусора забит', 'в парке переполнена урна и мусор на земле'
  ]
};

const tokenize = text => text.toLowerCase().replaceAll('ё','е').match(/[а-яa-z]{3,}/g) ?? [];
const vocabulary = new Set();
const model = Object.entries(texts).map(([category, examples]) => {
  const count = new Map();
  const words = examples.flatMap(tokenize);
  for (const word of words) {
    vocabulary.add(word);
    count.set(word, (count.get(word) ?? 0) + 1);
  }
  return {category, count, size:words.length};
});

function classify(text) {
  const words = tokenize(text).filter(word => vocabulary.has(word));
  if (!words.length) return null;
  const ranking = model.map(row => ({
    category:row.category,
    score:words.reduce((sum, word) => sum + Math.log(((row.count.get(word) ?? 0) + 1) /
      (row.size + vocabulary.size)), 0)
  })).sort((a,b) => b.score - a.score);
  const confidence = 1 / ranking.reduce((sum, row) => sum + Math.exp(row.score - ranking[0].score), 0);
  return confidence < 0.48 ? null : {category:ranking[0].category, score:confidence};
}

function distance(a, b) {
  const toRadians = Math.PI / 180;
  const h = Math.sin((b.lat-a.lat)*toRadians/2)**2 +
    Math.cos(a.lat*toRadians)*Math.cos(b.lat*toRadians)*Math.sin((b.lon-a.lon)*toRadians/2)**2;
  return Math.round(12742000 * Math.asin(Math.sqrt(Math.min(1, h))));
}

function textSimilarity(left, right) {
  const a = new Set(tokenize(left));
  const b = new Set(tokenize(right));
  let common = 0;
  for (const word of a) if (b.has(word)) common++;
  return common / (a.size + b.size - common || 1);
}

function hashDistance(left, right) {
  if (!left || !right) return null;
  let bits = BigInt('0x' + left) ^ BigInt('0x' + right);
  let count = 0;
  while (bits) {
    bits &= bits - 1n;
    count++;
  }
  return count;
}

function compare(report, others) {
  const result = [];
  for (const row of others) {
    if (row.id === report.id) continue;
    const metres = distance(report, row);
    const similarity = textSimilarity(report.description, row.description);
    const samePhoto = Boolean(report.sha && report.sha === row.sha);
    const photoDistance = hashDistance(report.dhash, row.dhash);
    const similarPhoto = photoDistance !== null && photoDistance <= 7 && metres <= 250;
    const similarReport = report.category === row.category && metres <= 90 && similarity >= 0.22;
    if (samePhoto || similarPhoto || similarReport) result.push({
      id:row.id, title:row.title, status:row.status, metres, similarity, samePhoto, photoDistance,
      reason:samePhoto ? 'Повторно загруженное фото' : similarPhoto ? 'Похожее фото поблизости' : 'Близкая точка и похожий текст'
    });
  }
  return result.sort((a,b) => Number(b.samePhoto)-Number(a.samePhoto) ||
    b.similarity-a.similarity || a.metres-b.metres);
}

function evaluate() {
  const phrases = [
    ['road','у въезда глубокая яма на проезжей части'], ['road','у моста провалилось покрытие'],
    ['road','колесо попало в углубление возле бордюра'], ['light','лампа на столбе мигает ночью'],
    ['light','на аллее совсем темно и погасли фонари'], ['light','вдоль набережной потухли светильники'],
    ['signal','светофор у выезда постоянно показывает красный сигнал'], ['signal','у перехода сломалась кнопка светофора'],
    ['signal','на перекрестке вышло из строя устройство регулировки'],
    ['works','рабочие раскопали улицу и выставили ограждение'], ['works','перекрытие дороги из за ремонта труб'],
    ['works','ночью техника установила барьеры у траншеи'],
    ['sidewalk','на тротуаре шатается плитка'], ['sidewalk','бордюр поврежден и не хватает пандуса'],
    ['sidewalk','на пешеходной дорожке провалилось несколько плит'],
    ['transit','на автобусной остановке поврежден павильон'], ['transit','табло прибытия автобусов перестало работать'],
    ['transit','сломана скамья под навесом'], ['waste','переполнена урна около скамейки'],
    ['waste','баки забиты и рядом валяется мусор'], ['waste','под лавкой навалены бутылки']
  ];
  const base = {id: 1, title:'Яма возле школы', status:'published', category:'road',
    description:'глубокая яма на дороге возле школы', lat:55.935, lon:37.507, sha:'same', dhash:'1234567890abcdef'};
  const pairs = [
    [true,0.00015,'road','глубокая яма на дороге у школы'],
    [true,0.0005,'road','на дороге глубокая яма возле школы'],
    [false,0.0014,'road','глубокая яма на дороге возле школы'],
    [false,0.0002,'light','у школы не горит фонарь'],
    [false,0.0003,'road','крошится бордюр у торгового центра'],
    [true,0.0002,'road','рядом с учебным корпусом выбоина'],
    [false,0.0004,'road','глубокая яма на соседней дороге возле школы'],
    [true,0.002,'road','повторная загрузка снимка','same'],
    [true,0.0006,'road','новый ракурс рядом с переходом',null,'1234567890abcded'],
    [false,0.004,'road','другой участок с похожим изображением',null,'1234567890abcded']
  ];
  return {
    text:phrases.map(([expected, description]) => ({expected,description,predicted:classify(description)?.category ?? null})),
    duplicates:pairs.map(([expected,shift,category,description,sha,dhash]) => {
      const report = {id:2, category, description, lat:base.lat+shift, lon:base.lon, sha, dhash};
      return {expected, description, metres:distance(report,base), rule:compare(report,[base])[0]?.reason ?? null};
    })
  };
}

window.CityPulseDomain = {categories,statuses,serviceFlow,roles,priorities,classify,distance,compare,evaluate};
