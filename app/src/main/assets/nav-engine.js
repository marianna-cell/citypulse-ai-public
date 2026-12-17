(() => {
  const localBounds=[55.926,37.493,55.9432,37.522];
  const localId='565614';
  const fallback={id:localId,name:'Долгопрудный',lat:55.94958,lon:37.50183,population:68259,aliases:['Долгопрудный']};
  const normalize=value=>String(value??'').toLocaleLowerCase('ru').replaceAll('ё','е')
    .replace(/[^а-яa-z0-9]+/g,' ').trim();
  let cityData;
  function cities() {
    return cityData??=fetch('/russia-cities.json').then(response=>{
      if(!response.ok) throw new Error('Справочник городов недоступен.');
      return response.json();
    }).then(data=>data.map(([id,name,lat,lon,,population,latin,alternate])=>({
      id,name,lat,lon,population,aliases:[...new Set([name,latin,...alternate].map(normalize))]
    }))).catch(()=>[fallback]);
  }
  const cityPos=city=>city.id===localId?[55.9342,37.5074]:[city.lat,city.lon];
  const displayLon=(lon,center=95)=>center+((lon-center+540)%360+360)%360-180;
  function distance(a,b) {
    const rad=Math.PI/180, lat=(b[0]-a[0])*rad, lon=(b[1]-a[1])*rad;
    const h=Math.sin(lat/2)**2+Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin(lon/2)**2;
    return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
  }
  function nearestCity(list,point,maxMetres=23000) {
    let best=null, nearest=maxMetres;
    for(const city of list) {
      if(Math.abs(city.lat-point[0])>maxMetres/105000) continue;
      const metres=distance([city.lat,city.lon],point);
      if(metres<nearest) {nearest=metres;best=city;}
    }
    return best;
  }
  async function searchCities(text) {
    const query=normalize(text);
    const list=await cities();
    if(query.length<2) return list.slice(0,8);
    return list.map(city=>({city,score:Math.max(...city.aliases.map(alias=>
      alias===query?100:alias.startsWith(query)?45:alias.includes(query)?20:0))}))
      .filter(item=>item.score).sort((a,b)=>b.score-a.score||b.city.population-a.city.population).slice(0,12)
      .map(item=>item.city);
  }
  function cityFromSpeech(list,phrase) {
    const input=normalize(phrase);
    const place=/(?:^| )(?:в|во|по|для|городе|город) (.+)$/.exec(input)?.[1]??input;
    const trimEnd=value=>value.replace(/(ами|ями|ому|ыми|ими|ах|ях|ом|ем|ой|ая|ый|ое|ую|ю|е|и|ы|а|у|ь)$/u,'');
    const words=place.split(' ');
    let best=null, rank=0;
    for(const city of list) for(const alias of city.aliases) {
      if(alias.length<3||!/[а-я]/.test(alias)) continue;
      const cityWords=alias.split(' ');
      const candidate=words.slice(0,cityWords.length);
      const exact=cityWords.join(' ')===candidate.join(' ');
      const likely=cityWords.every((word,i)=>candidate[i]&&(word===candidate[i]||
        word.length>=4&&trimEnd(word)===trimEnd(candidate[i])));
      const score=(exact?100:likely?50:0)+cityWords.length*6+Math.log10(1+city.population)*.1;
      if((exact||likely)&&score>rank) {rank=score;best=city;}
    }
    return best;
  }
  window.CityPulseNav={cities,searchCities,nearestCity,cityFromSpeech,cityPos,localId,localBounds,fallback,distance,displayLon,normalize};
})();
