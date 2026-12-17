/* Evidence shown to a human reviewer. Scores prioritize review, not truth. */
(() => {
  const {distance}=window.CityPulseDomain;
  const normalize=text=>String(text??'').normalize('NFKC').toLowerCase().replaceAll('ё','е')
    .replace(/[^\p{L}\d]+/gu,' ').trim();
  const interval=10*60*1000;
  const bucketedDate=now=>now-interval;
  function check(row,reports,matches) {
    const signals=[], add=(key,weight,text)=>signals.push({key,weight,text});
    const sameFar=matches.find(item=>item.samePhoto&&item.metres>150);
    const nearby=matches.find(item=>item.metres<=90);
    if(sameFar) add('photo_reused',45,'Тот же снимок прикреплён к заявке в '+sameFar.metres+' м от этой точки.');
    else if(nearby) add('possible_duplicate',24,'Есть похожая заявка в '+nearby.metres+' м. Сравните места и снимки.');
    const image=row.vision?.[0], alternative=row.vision?.[1];
    if(image&&image.score>=.42&&image.score-(alternative?.score??0)>=.12&&
      image.category!==(row.text?.score>=.55?row.text.category:row.category)) {
      add('mismatch',29,'Уверенные подсказки для фото и текста или выбранной категории различаются.');
    } else if(row.text && row.text.score>=.62 && row.text.category!==row.category) {
      add('category',14,'Классификатор текста предлагает другую категорию.');
    }
    const before=reports.filter(item=>item.userId===row.userId&&item.id>7&&item.id!==row.id&&
      item.created<=row.created&&item.created>=bucketedDate(row.created));
    if(before.length>=2) add('burst',32,'За десять минут автор уже отправил '+before.length+' заявок.');
    const words=normalize(row.description).split(/\s+/).filter(Boolean);
    if(words.length>=6&&new Set(words).size<=Math.max(2,Math.floor(words.length*.34)))
      add('repeated_text',23,'В описании многократно повторяются одни и те же слова.');
    if((row.description.match(/https?:\/\/|www\./gi)??[]).length>=2)
      add('links',24,'В тексте несколько внешних ссылок. Проверьте, относятся ли они к проблеме.');
    if(!row.photo) add('no_photo',10,'Фото отсутствует. Для проверки используйте описание и место.');
    if(row.votes.length) add('confirmations',0,'Подтверждения на этом устройстве: '+row.votes.length+'.');
    const score=Math.min(100,signals.reduce((sum,signal)=>sum+signal.weight,0));
    return {score,level:score>=45?'priority':score>=20?'review':'regular',signals};
  }
  function guard(input,user,reports,now) {
    const recent=reports.filter(row=>row.id>7&&row.created>=bucketedDate(now));
    const own=recent.filter(row=>row.userId===user.id);
    const copy=own.find(row=>normalize(row.description)===normalize(input.description)&&distance(row,input)<=65);
    if(copy) {
      throw new Error('Похожая заявка уже отправлена: CP-'+String(copy.id).padStart(4,'0')+'. Проверьте раздел «Мои обращения».');
    }
    const last=own.reduce((time,row)=>Math.max(time,row.created),0);
    if(last&&now-last<15000) throw new Error('Подождите 15 секунд между заявками.');
    if(own.length>=4) throw new Error('С одного профиля можно отправить до 4 заявок за 10 минут.');
    if(recent.length>=12) throw new Error('Устройство достигло лимита отправок. Попробуйте через несколько минут.');
  }
  window.CityPulseReview={check,guard};
})();
