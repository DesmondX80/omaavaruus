// Revontulet-näkymä: arvio nyt, tuntiennuste, arvioon vaikuttavat tekijät ja Kp-kaavio.
import { state, el, json, hhmm, num, publish, row, dayLabel } from './core.js';
import { infoBtn } from './info.js';
import { placeLabel } from './places.js';
import { nearestCameras } from './cameras.js';

const LEVELS=['Epätodennäköinen','Mahdollinen','Hyvä','Erittäin hyvä'];
const KP_BIN=3*3600000, KP_DAYS=2;
// Värit NOAA:n tapaan: rauhallinen vihreä, Kp 4 levoton keltainen, myrsky (G1+, Kp ≥ 5) punainen.
const kpColor=kp=>kp>=5?'#ff6b6b':kp>=4?'#ffd75e':'#4ade80';

function svgEl(name,attrs,text) {
  const n=document.createElementNS('http://www.w3.org/2000/svg',name);
  for(const [k,v] of Object.entries(attrs)) n.setAttribute(k,v);
  if(text!==undefined) n.textContent=text;
  return n;
}

// Pylväskaavio kolmen tunnin Kp-arvoista: kaksi vuorokautta havaittuja ja kaksi ennustettuja.
// Ennustepylväät ovat himmeämpiä, ja pystyviiva erottaa menneen tulevasta.
function drawKp(svg,w) {
  const W=320, H=140, L=22, R=4, T=8, B=22, now=Date.now();
  const start=Math.floor(now/KP_BIN)*KP_BIN-KP_DAYS*8*KP_BIN, end=start+2*KP_DAYS*8*KP_BIN;
  const bins=new Map();
  for(const p of w.kp_forecast) bins.set(Date.parse(p.time_tag),p);
  for(const p of w.kp_history) bins.set(Date.parse(p.time_tag),p);
  const n=(end-start)/KP_BIN, bw=(W-L-R)/n, y=kp=>T+(9-kp)/9*(H-T-B), x=t=>L+(t-start)/KP_BIN*bw;
  svg.replaceChildren();
  for(const kp of [0,3,5,7,9]) {
    svg.append(svgEl('line',{x1:L,x2:W-R,y1:y(kp),y2:y(kp),stroke:kp===5?'#7a3340':'#1d2740','stroke-dasharray':kp===5?'4 3':'none'}));
    svg.append(svgEl('text',{x:L-4,y:y(kp)+3,fill:'#8b9ac0','font-size':9,'text-anchor':'end'},kp));
  }
  svg.append(svgEl('text',{x:W-R,y:y(5)-3,fill:'#ff8b8b','font-size':9,'text-anchor':'end'},'myrsky (G1)'));
  for(let t=start;t<end;t+=KP_BIN) {
    const p=bins.get(t); if(!p) continue;
    const future=p.kind!=='observed', h=Math.max(1.5,y(0)-y(p.kp));
    const bar=svgEl('rect',{x:x(t)+0.6,y:y(0)-h,width:bw-1.2,height:h,fill:kpColor(p.kp),opacity:future?0.45:0.9,rx:1});
    bar.append(svgEl('title',{},`${new Date(t).toLocaleString('fi-FI',{weekday:'short',hour:'2-digit',minute:'2-digit'})}: Kp ${num(p.kp,1)}${future?' (ennuste)':''}`));
    svg.append(bar);
  }
  // Päivämäärät paikallisen keskiyön kohdalle.
  const midnight=new Date(start); midnight.setHours(24,0,0,0);
  for(let t=midnight.getTime();t<end;t+=86400000) {
    svg.append(svgEl('line',{x1:x(t),x2:x(t),y1:T,y2:H-B,stroke:'#1d2740'}));
    svg.append(svgEl('text',{x:x(t)+3,y:H-8,fill:'#8b9ac0','font-size':9},new Date(t).toLocaleDateString('fi-FI',{weekday:'short',day:'numeric',month:'numeric'})));
  }
  svg.append(svgEl('line',{x1:x(now),x2:x(now),y1:T-6,y2:H-B,stroke:'#5ed6ff','stroke-width':1.2}));
  // Yläreunassa nyt-teksti ei osu päivämääriin, jotka ovat alareunassa.
  svg.append(svgEl('text',{x:x(now)+3,y:T+4,fill:'#5ed6ff','font-size':9},'nyt'));
}
const moonText=h=>`Kuu ${Math.round(h.moon_illumination*100)} % valaistu, ${h.moon_alt>0?'horisontin yläpuolella':'horisontin alapuolella'}`;
// Kuluva tunti on aikajanan ensimmäinen palkki. Sille näytetään nykyhetken arvio, joka on laskettu
// havaitusta pilvisyydestä, kuten Mistä arvio syntyy -kortissakin.
const isNow = h => !h || h.time_tag===hours[0]?.time_tag;
// Otsikossa pelkkä kellonaika ilman etunollaa, esim. 3.00.
const hourLabel = h => isNow(h) ? 'Nyt' : hhmm(h.time_tag).replace(/^0/,'');
const hourChance = h => (isNow(h) ? latest?.aurora_chance : h.chance) ?? 'ei Kp-ennustetta';
const hourTitle = h => `${hourLabel(h)}: ${hourChance(h)}`;
// Koko kuvaus palkin ruudunlukijanimeksi.
function hourDetail(h) {
  return [
    hourTitle(h),
    h.model==='OVATION'?'OVATION-malli':h.kp==null?null:`Kp ${num(h.kp,1)}`,
    h.cloud_cover==null?'pilvisyys ei tiedossa':`pilvisyys ${Math.round(h.cloud_cover)} %`,
    `${h.light.toLowerCase()} (Aurinko ${num(h.sun_alt)}°)`,
    moonText(h).replace('Kuu','kuu'),
    h.limits.length?`rajoittaa: ${h.limits.join(', ')}`:null,
  ].filter(Boolean).join(' · ');
}
// Tunnin palkin luokka: arvion taso ja katkoviiva liian valoisille tunneille.
export const hourClass = h => `hour l${h.chance==null?'x':LEVELS.indexOf(h.chance)}${h.light==='Valoisaa'?' day':''}`;
// Tuntipalkin tunnit ja valinta. Tunnin voi valita liu'uttamalla sormea tai hiirtä palkilla, napauttamalla tai näppäimistöllä.
let hours=[];
function selectHour(i) {
  const h=hours[i]; if(!h||h.time_tag===state.hour) return;
  state.hour=h.time_tag; renderSelection(h);
  [...el('hours').children].forEach((x,n)=>x.setAttribute('aria-pressed',String(n===i)));
}
function hourAt(e) {
  const r=el('hours').getBoundingClientRect();
  return Math.min(hours.length-1,Math.max(0,Math.floor((e.clientX-r.left)/r.width*hours.length)));
}
// Kosketus siepataan palkille, jotta liu'utus jatkuu, vaikka sormi valuisi palkin ylä- tai alapuolelle.
el('hours').addEventListener('pointerdown',e=>{el('hours').setPointerCapture(e.pointerId); selectHour(hourAt(e));});
el('hours').addEventListener('pointermove',e=>selectHour(hourAt(e)));
function hourly(w) {
  hours=w.hourly;
  el('hourly').hidden=!w.hourly.length;
  const b=w.best_window;
  el('best-window').textContent=b
    ? `Paras hetki: klo ${hhmm(b.start)}–${hhmm(b.end)} (${b.chance})`
    : 'Ei revontulille otollista hetkeä seuraavan 24 tunnin aikana';
  el('best-window').classList.toggle('none',!b);
  const selected=w.hourly.find(h=>h.time_tag===state.hour) ?? w.hourly.find(h=>h.time_tag===b?.start);
  renderSelection(selected);
  reserveHeadingHeight();
  el('hours').replaceChildren(...w.hourly.map(h=>{
    const btn=document.createElement('button'), bar=document.createElement('i'), label=document.createElement('small');
    const hour=new Date(h.time_tag).getHours();
    btn.type='button'; btn.className=hourClass(h);
    btn.setAttribute('aria-label',hourDetail(h)); btn.setAttribute('aria-pressed',String(h===selected));
    label.textContent=hour%3===0?String(hour).padStart(2,'0'):'';
    btn.append(bar,label);
    return btn;
  }));
  // Näppäimistö: Enter tai välilyönti kohdistetulla tunnilla tuottaa click-tapahtuman.
  [...el('hours').children].forEach((btn,i)=>btn.addEventListener('click',()=>selectHour(i)));
}
// Arvion taso väriksi: hyvä vihreä, mahdollinen keltainen, muu neutraali.
export const chanceTone = chance => ({'Hyvä':'good','Erittäin hyvä':'good','Mahdollinen':'mid'})[chance] ?? 'off';
const pill = (text, tone) => {const s=document.createElement('span'); s.className=`level ${tone==='good'?'':tone}`; s.textContent=text; return s;};

// Yksi arvioon vaikuttava tekijä: nimi ja arvo, tarkenne ja oikealla sen vaikutus arvioon.
function factor(title, detail, level, info) {
  const row=document.createElement('div'), b=document.createElement('b'), small=document.createElement('small');
  row.className='factor'; b.append(title); if(info) b.append(' ',infoBtn(info));
  small.textContent=detail; row.append(b,small); if(level) row.append(level);
  return row;
}

// Pilvisyys, valoisuus ja Kuu ovat samat tekijät nyt ja ennustetuilla tunneilla.
function cloudFactor(cloud, detail) {
  return cloud==null
    ? factor('Pilvisyys', 'Pilvisyystietoa ei saatu, joten arvio ei huomioi pilviä', pill('Ei tietoa','off'), 'clouds')
    : factor(`Pilvisyys ${Math.round(cloud)} %`, detail, cloud>90?pill('Estää','bad'):cloud>30?pill('Heikentää','mid'):pill('Ei haittaa','good'), 'clouds');
}
const lightFactor = (light, sunAlt) =>
  factor('Valoisuus', `${light} (Aurinko ${num(sunAlt)}°)`, light==='Valoisaa'?pill('Liian valoisaa','bad'):light==='Hämärää'?pill('Heikentää','mid'):pill('Pimeää','good'), 'light');
const moonFactor = (illumination, alt) =>
  factor(`Kuu ${Math.round(illumination*100)} %`, alt>0?'Horisontin yläpuolella':'Horisontin alapuolella', alt>0&&illumination>=0.5?pill('Himmentää','mid'):pill('Ei häiritse','good'));
const ovationFactor = (w, chance) =>
  factor('OVATION-malli', `Yläpuolella ${w.ovation.probability} %, lähistöllä ${w.ovation.nearby} %`, pill(chance,chanceTone(chance)), 'ovation');

// Arvion tekijät aikajanalta valitulle tunnille. Kuluva tunti näyttää nykyhetken havainnot,
// tulevat tunnit Kp- ja pilvisyysennusteen. Aurinkotuulesta ei ole ennustetta, joten siitä näytetään nykyarvo.
function factors(w, h) {
  const where=state.place?state.place.name:state.gps?`oma sijainti (±${Math.round(state.gps.accuracy)} m)`:'oletussijainti';
  if(!h || h.time_tag===w.hourly[0]?.time_tag) return [
    w.ovation && ovationFactor(w, w.aurora_chance_geomagnetic),
    factor(`Kp-indeksi ${num(w.kp_now,1)}`, `${w.g_label} · pelkän Kp:n perusteella: ${w.aurora_chance_kp.toLowerCase()}`, pill(w.aurora_chance_kp,chanceTone(w.aurora_chance_kp)), 'kp'),
    cloudFactor(w.cloud_cover_pct, `${w.cloud_label} · ${where} · ${w.cloud_provider}`),
    lightFactor(w.light, w.sun_alt),
    moonFactor(w.moon_illumination, w.moon_alt),
    factor(`Aurinkotuuli ${w.solar_wind_speed_kms ?? '–'} km/s`, `Bz ${w.bz_nt ?? '–'} nT`, w.bz_nt==null?null:w.bz_nt<0?pill('Bz etelään','good'):pill('Bz pohjoiseen','off'), 'bz'),
  ].filter(Boolean);
  const byKp=h.model==='Kp';
  return [
    h.model==='OVATION' && w.ovation && ovationFactor(w, h.chance_geomagnetic),
    h.kp==null
      ? h.model!=='OVATION' && factor('Kp-ennuste', 'Tälle tunnille ei ole Kp-ennustetta', pill('Ei tietoa','off'), 'kp')
      : factor(`Kp-ennuste ${num(h.kp,1)}`, byKp?`NOAA:n kolmen tunnin ennuste · pelkän Kp:n perusteella: ${h.chance_geomagnetic.toLowerCase()}`:'NOAA:n kolmen tunnin ennuste',
          byKp?pill(h.chance_geomagnetic,chanceTone(h.chance_geomagnetic)):null, 'kp'),
    cloudFactor(h.cloud_cover, `Ennuste · ${where} · ${w.cloud_provider}`),
    lightFactor(h.light, h.sun_alt),
    moonFactor(h.moon_illumination, h.moon_alt),
    factor('Aurinkotuuli', `Ei ennustetta · nyt ${w.solar_wind_speed_kms ?? '–'} km/s, Bz ${w.bz_nt ?? '–'} nT`, null, 'bz'),
  ].filter(Boolean);
}
let latest=null, selectedHour=null;
// Otsikko, sen väri ja rajoitteet omalla rivillään aikajanalta valitulle tunnille.
function renderHeading(h) {
  const w=latest, chance=hourChance(h), limits=isNow(h)?w.aurora_limits:h.limits;
  const b=document.createElement('b'); b.textContent=chance;
  el('aurora').replaceChildren(`${hourLabel(h)}: `,b);
  el('aurora-verdict').className=`verdict ${chanceTone(chance)}`;
  el('aurora-eyebrow').textContent=`Revontuliarvio · ${placeLabel()}`;
  el('aurora-limits').textContent=limits.length?`Rajoittaa: ${limits.join(', ')}`:'';
}
// Otsikko ja Mistä arvio syntyy -kortti seuraavat aikajanalta valittua tuntia.
function renderSelection(h) {
  if(!latest) return;
  selectedHour=h;
  renderHeading(h);
  const now=isNow(h);
  el('factors-title').textContent=now?'Mistä arvio syntyy nyt':`Mistä arvio syntyy klo ${hhmm(h.time_tag)}`;
  el('factors').replaceChildren(...factors(latest,now?null:h));
}
// Otsikko ja rajoitteet ovat aikajanan yläpuolella, joten niiden korkeus varataan pisimmän tunnin mukaan:
// muuten aikajana hyppisi sormen alla, kun teksti vaihtuu liu'utettaessa yhdeltä riviltä kahdelle.
function reserveHeadingHeight() {
  const parts=[el('aurora-limits'),el('aurora')];
  if(!latest||!hours.length||!parts[1].offsetParent) return;
  for(const p of parts) p.style.minHeight='';
  const max=parts.map(()=>0);
  for(const h of hours) {renderHeading(h); parts.forEach((p,i)=>{max[i]=Math.max(max[i],p.offsetHeight);});}
  renderHeading(selectedHour);
  parts.forEach((p,i)=>{p.style.minHeight=`${max[i]}px`;});
}
addEventListener('resize',reserveHeadingHeight);
document.addEventListener('viewchange',e=>{if(e.detail==='revontulet') reserveHeadingHeight();});

export async function weather() {
  try {
    const w = await json(`/api/spaceweather?lat=${state.lat}&lon=${state.lon}`);
    latest=w;
    hourly(w);
    drawKp(el('kp-chart'),w);
    publish('weather',{...w, fetched:Date.now()});
  } catch(e) {el('aurora').textContent=e.message;}
}

// Lähimmät revontulikamerat valitusta paikasta. Lista on kiinteä, joten se piirretään heti paikan vaihtuessa.
export function renderCameras() {
  el('cameras').replaceChildren(...nearestCameras({lat:state.lat, lon:state.lon}).map(c=>{
    const node=row({tag:'a', href:c.url, iconName:'eye', title:c.name, details:[c.operator],
      when:`${num(Math.round(c.km/10)*10)} km`, whenSub:c.km<20 ? 'aivan lähellä' : c.direction});
    node.target='_blank'; node.rel='noopener noreferrer';
    node.setAttribute('aria-label',`${c.name}: avaa kameran kuva (${num(Math.round(c.km/10)*10)} km ${c.direction})`);
    return node;
  }));
}

// Auringon tilanne: Maahan suuntautuvat CME:t (NASA DONKI, WSA-Enlil) ja viimeaikaiset M- ja X-luokan purkaukset (NOAA).
export async function sunStatus() {
  try {
    const s=await json('/api/sun');
    publish('sun',s);
    const when=t=>`${dayLabel(t)} klo ${hhmm(t)}`;
    const empty=text=>Object.assign(document.createElement('div'),{className:'muted',textContent:text});
    el('sun-cmes').replaceChildren(...(s.cmes===null ? [empty(`CME-ennustetta ei saatu (${s.cmes_error}).`)]
      : s.cmes.length ? s.cmes.map(c=>row({kind:c.glancing ? '' : 'launch', iconName:'sun',
          title:c.glancing ? 'CME, sivuosuma Maahan' : 'CME osuu Maahan',
          details:[
            `Saapuu arviolta ${when(c.arrival)} (± ${s.arrival_uncertainty_h} h)`,
            c.kp_max==null ? null : `Mallin Kp-arvio ${c.kp_min===c.kp_max ? num(c.kp_max) : `${num(c.kp_min)}–${num(c.kp_max)}`}`,
            c.start && `Lähti Auringosta ${when(c.start)}${c.speed ? ` · ${num(c.speed)} km/s` : ''}`,
          ],
          when:dayLabel(c.arrival), whenSub:`klo ${hhmm(c.arrival)}`}))
      : [empty('Ei Maahan suuntautuvia koronan massapurkauksia (CME) NASA:n ennusteessa.')]));
    el('sun-flares').replaceChildren(...(s.flares===null ? [empty(`Purkauslistaa ei saatu (${s.flares_error}).`)]
      : s.flares.length ? s.flares.map(f=>Object.assign(document.createElement('span'),{className:`chip flare-${f.class[0].toLowerCase()}`, textContent:`${f.class} · ${when(f.peak)}`}))
      : [empty('Ei M- tai X-luokan purkauksia kolmeen vuorokauteen.')]));
    el('sun-meta').textContent='CME:t: NASA DONKI (WSA-Enlil-malli). Purkaukset: NOAA SWPC (GOES), M- ja X-luokka kolmelta vuorokaudelta.';
  } catch(e) {el('sun-cmes').textContent=e.message;}
}

// Viime yöt: arvio jälkikäteen havaitusta Kp:stä, toteutuneesta pilvisyydestä ja valoisuudesta (palvelin laskee, ks. history.ts).
export async function auroraHistory() {
  try {
    const h=await json(`/api/aurora/history?lat=${state.lat}&lon=${state.lon}`);
    el('history').replaceChildren(...[...h.nights].reverse().map(n=>{
      const row=document.createElement('div'), day=document.createElement('span'), detail=document.createElement('small');
      row.className='night'; day.className='day';
      day.textContent=new Date(`${n.night}T12:00:00`).toLocaleDateString('fi-FI',{weekday:'short',day:'numeric',month:'numeric'});
      detail.textContent=n.dark_hours ? [
        n.kp_max==null ? 'Kp ei tiedossa' : `Kp ${num(n.kp_max,1)}`,
        n.cloud_mean==null ? null : `pilviä ${n.cloud_mean} %`,
        n.best && n.best!=='Epätodennäköinen' ? `klo ${hhmm(n.best_time)}` : null,
      ].filter(Boolean).join(' · ') : 'Ei pimeää';
      row.append(day,detail,pill(n.best ?? '–',n.best ? chanceTone(n.best) : 'off'));
      return row;
    }));
    el('history-meta').textContent=`Kp: NOAA SWPC (havaitut). ${h.clouds ? 'Pilvisyys: Open-Meteo (toteutunut).' : 'Pilvisyystietoa ei saatu, joten arvio ei huomioi pilviä.'} Yö = hämärästä aamuun, kun Aurinko on yli 12° horisontin alla.`;
  } catch(e) {el('history').textContent=e.message;}
}

// Kaavion valinta: ovaali, Kp tai aurinkotuuli, yksi kerrallaan.
el('aurora-seg').addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b) return;
  for(const x of el('aurora-seg').children) {x.setAttribute('aria-pressed',String(x===b)); el(`pane-${x.dataset.pane}`).hidden=x!==b;}
});
