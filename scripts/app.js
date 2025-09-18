
const DOMAIN_COLORS = { PF:'#2563eb', PI:'#ef4444', F:'#8b5cf6', A:'#f59e0b', D:'#10b981', SR:'#db2777' };
const DOM = s => document.querySelector(s);
const surveyScreen = DOM('#survey-screen');
const resultsScreen = DOM('#results-screen');
const qText = DOM('#qtext');
const answers = DOM('#answers');
const progress = DOM('#progress');
const scoreRows = DOM('#scoreRows');
const completedOn = DOM('#completedOn');
const barsDiv = DOM('#bars');
const trendDiv = DOM('#trend');
const trendLegend = DOM('#trendLegend');
const tip = DOM('#tip');

function fmt1(x){ return (Math.round(x*10)/10).toFixed(1); }

const DOMAINS = [
  {key:'PF', name:'Physical Function', positive:true},
  {key:'PI', name:'Pain Interference', positive:false},
  {key:'F',  name:'Fatigue', positive:false},
  {key:'A',  name:'Anxiety', positive:false},
  {key:'D',  name:'Depression', positive:false},
  {key:'SR', name:'Ability to Participate in Social Roles', positive:true},
];

const BANK = [
  {d:'PF', t:'Are you able to go up and down stairs at a normal pace?'},
  {d:'PF', t:'Are you able to carry a laundry basket up a flight of stairs?'},
  {d:'PI', t:'In the past 7 days, how much did pain interfere with your day-to-day activities?'},
  {d:'PI', t:'In the past 7 days, how much did pain interfere with your enjoyment of social activities?'},
  {d:'F',  t:'In the past 7 days, how fatigued did you feel?'},
  {d:'F',  t:'In the past 7 days, did you run out of energy?'},
  {d:'F',  t:'In the past 7 days, I felt tired.'},
  {d:'A',  t:'In the past 7 days, I felt fearful.'},
  {d:'A',  t:'In the past 7 days, I felt uneasy.'},
  {d:'A',  t:'In the past 7 days, I felt nervous.'},
  {d:'D',  t:'In the past 7 days, I felt hopeless.'},
  {d:'D',  t:'In the past 7 days, I felt depressed.'},
  {d:'D',  t:'In the past 7 days, I felt sad.'},
  {d:'SR', t:'I was able to participate in work or school responsibilities as needed.'},
  {d:'SR', t:'I was able to keep up with my usual social responsibilities.'}, // router
  {d:'SR', t:'I could participate fully in my usual roles at work or school.'} // router
];

const CHOICES = {
  PF: [ {label:'Cannot do',v:1},{label:'A lot of difficulty',v:2},{label:'Some difficulty',v:3},{label:'A little difficulty',v:4},{label:'No difficulty',v:5} ],
  PI: [ {label:'Not at all',v:5},{label:'A little bit',v:4},{label:'Somewhat',v:3},{label:'Quite a bit',v:2},{label:'Very much',v:1} ],
  F:  [ {label:'Not at all',v:1},{label:'A little',v:2},{label:'Somewhat',v:3},{label:'Quite a bit',v:4},{label:'Very much',v:5} ],
  A:  [ {label:'Never',v:1},{label:'Rarely',v:2},{label:'Sometimes',v:3},{label:'Often',v:4},{label:'Always',v:5} ],
  D:  [ {label:'Never',v:1},{label:'Rarely',v:2},{label:'Sometimes',v:3},{label:'Often',v:4},{label:'Always',v:5} ],
  SR: [ {label:'Unable',v:1},{label:'Mostly unable',v:2},{label:'Sometimes able',v:3},{label:'Mostly able',v:4},{label:'Completely able',v:5} ]
};

function shuffle(a){ return a.map(v=>[Math.random(),v]).sort((x,y)=>x[0]-y[0]).map(p=>p[1]); }
function scaleToT(avg){ return 20 + ((avg - 1) / 4) * 60; }
function lerp(x1,y1,x2,y2,x){ if (x2===x1) return y1; return y1 + (y2-y1)*((x-x1)/(x2-x1)); }

let CROSSWALK = null;
async function loadCrosswalk(){
  const res = await fetch('models/crosswalk.json', {cache:'no-store'});
  CROSSWALK = await res.json();
}
async function safeLoadCrosswalk(){
  try{ await loadCrosswalk(); }
  catch(e){ console.warn('Crosswalk failed to load; proceeding without calibration.', e); CROSSWALK={models:{}}; }
}

function applyCrosswalk(domainKey, ourT){
  const m = CROSSWALK?.models;
  if (!m || !m[domainKey]) return ourT;
  let z = ourT; const model = m[domainKey];
  if (model.type === 'piecewise'){
    const xs = model.x, ys = model.y;
    if (ourT <= xs[0]) z = ys[0];
    else if (ourT >= xs[xs.length-1]) z = ys[ys.length-1];
    else { let i = 0; while (i < xs.length-1 && !(ourT >= xs[i] && ourT <= xs[i+1])) i++; z = lerp(xs[i], ys[i], xs[i+1], ys[i+1], ourT); }
  }
  z = Math.max(model.clip_min ?? 20, Math.min(model.clip_max ?? 80, z));
  return Math.round(z*10)/10;
}

function categoryFor(k, T){
  if (k==='PF'||k==='SR'){ if (T>=60) return ['High Function','green']; if (T>=40) return ['None–Mild','green']; if (T>=30) return ['Mild Limitation','amber']; return ['Moderate–Severe Limitation','red']; }
  else { if (T<40) return ['None–Mild','green']; if (T<60) return ['Moderate','amber']; return ['Severe','red']; }
}
function interpText(k,T){
  const pos = (k==='PF'||k==='SR'); const dir = pos ? 'BETTER function/ability' : 'MORE of the symptom/problem';
  return `PROMIS T-score (mean 50, SD 10). Higher scores indicate ${dir}.`;
}

let plan=[], idx=0, responses=[], askedSR=0, adaptiveAdded=0;

function renderChoices(q){
  answers.innerHTML='';
  const set = CHOICES[q.d] || CHOICES.A;
  set.forEach((ch,i)=>{
    const id = `c_${idx}_${i}`;
    const seg = document.createElement('div');
    seg.className = 'segment';
    seg.innerHTML = `<input type="radio" id="${id}" name="q${idx}" value="${ch.v}" /><label for="${id}">${ch.label}</label>`;
    seg.querySelector('input').addEventListener('change', ()=>{
      responses.push({d:q.d, v: Number(ch.v)});
      if(q.d==='SR') askedSR++;
      idx++;
      const pct = Math.min(100, Math.round((idx/plan.length)*100)); progress.textContent = pct + '%';
      if (idx >= plan.length) { finishSurvey(); return; }
      nextQuestion();
    });
    answers.appendChild(seg);
  });
}

function pickInitialPlan(){
  const targetCounts = { A:3, D:3, F:3, PI:2, PF:2, SR:1 };
  const byD = {}; DOMAINS.forEach(d => byD[d.key]=[]);
  shuffle(BANK).forEach(q => byD[q.d].push(q));
  let combined = [];
  Object.entries(targetCounts).forEach(([dom,count]) => { combined = combined.concat(byD[dom].slice(0, Math.min(count, byD[dom].length))); });
  return shuffle(combined).slice(0,14);
}

function provisionalScores(){
  const by = {};
  responses.forEach(r => { if(!by[r.d]) by[r.d]=[]; by[r.d].push(r.v); });
  const ourT = {};
  DOMAINS.forEach(dom => {
    const arr = by[dom.key]||[];
    if (arr.length===0) ourT[dom.key]=50;
    else {
      const avg = arr.reduce((a,b)=>a+b,0)/arr.length;
      const isPos = (dom.key==='PF'||dom.key==='SR');
      const v = isPos? avg : (6-avg);
      ourT[dom.key] = scaleToT(v);
    }
  });
  const finalT = {}; Object.keys(ourT).forEach(k => finalT[k]=applyCrosswalk(k, ourT[k]));
  return finalT;
}

function maybeAdaptiveAdd(){
  if(adaptiveAdded>=2) return;
  const T = provisionalScores();
  const nearCut = Math.min(Math.abs((T.SR||50)-40), Math.abs((T.SR||50)-60)) <= 4 || Math.abs((T.SR||50)-50) <= 12;
  if(askedSR<2 || nearCut){
    for (let i=0;i<BANK.length;i++){
      if (BANK[i].d==='SR'){
        const exists = plan.some(p => p.t===BANK[i].t && p.d==='SR');
        if(!exists){
          plan.splice(idx,0,{d:'SR', t:BANK[i].t});
          adaptiveAdded++;
          break;
        }
      }
    }
  }
}

function startSurvey(){
  plan = pickInitialPlan();
  idx = 0; responses = []; askedSR=0; adaptiveAdded=0; progress.textContent = '0%';
  nextQuestion();
}

function nextQuestion(){
  if (idx >= plan.length){ try{ finishSurvey(); }catch(e){ console.error(e); } return; }
  if(idx===10) maybeAdaptiveAdd();
  const q = plan[idx]; if (!q){ try{ finishSurvey(); }catch(e){ console.error(e); } return; }
  qText.textContent = q.t;
  renderChoices(q);
}

function computeScores(){
  const by = {};
  responses.forEach(r => { if (!by[r.d]) by[r.d]=[]; by[r.d].push(r.v); });
  const ourT = {};
  DOMAINS.forEach(dom => {
    const arr = by[dom.key]||[];
    if (arr.length===0) ourT[dom.key]=50;
    else {
      const avg = arr.reduce((a,b)=>a+b,0)/arr.length;
      const isPos = (dom.key==='PF'||dom.key==='SR');
      const v = isPos? avg : (6-avg);
      ourT[dom.key] = scaleToT(v);
    }
  });
  const finalT = {}; Object.keys(ourT).forEach(k => finalT[k]=applyCrosswalk(k, ourT[k]));
  return {ourT, finalT};
}

// Bars with near-average band
function drawBars(finalT){
  try{
    const keys = DOMAINS.map(d=>d.key);
    const vals = DOMAINS.map(d=>finalT[d.key]);
    const w = 860, h = 240, padL=60, padR=20, padT=20, padB=36;
    const barW = (w - padL - padR) / keys.length * 0.6;
    const step = (w - padL - padR) / keys.length;
    const yFor = v => padT + (h - padT - padB) * (1 - (v/80));
    let svg = `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">`;
    // Near-average band 47..53 with dotted borders
    const y53 = yFor(53), y47 = yFor(47);
    svg += `<rect x="${padL}" y="${y53}" width="${w-padR-padL}" height="${Math.max(1, y47-y53)}" fill="rgba(107,114,128,0.18)"/>`;
    svg += `<line x1="${padL}" y1="${y53}" x2="${w-padR}" y2="${y53}" stroke="#6b7280" stroke-dasharray="2,4"/>`;
    svg += `<line x1="${padL}" y1="${y47}" x2="${w-padR}" y2="${y47}" stroke="#6b7280" stroke-dasharray="2,4"/>`;
    // Reference lines
    [50,40,60].forEach((v,i)=>{ const y=yFor(v); const dash = i===0 ? '6,6' : '3,6'; svg += `<line x1="${padL}" y1="${y}" x2="${w-padR}" y2="${y}" stroke="red" stroke-dasharray="${dash}"/>`; });
    keys.forEach((k,i)=>{
      const x = padL + i*step + (step-barW)/2; const v=vals[i]; const y=yFor(v); const bh=h-padB - y;
      const col=DOMAIN_COLORS[k]||'#4da3ff';
      svg += `<rect x="${x}" y="${y}" width="${barW}" height="${bh}" fill="${col}"/>`;
      svg += `<text x="${x+barW/2}" y="${y-6}" text-anchor="middle" font-size="11" fill="#334">${fmt1(v)}</text>`;
    });
    svg += `</svg>`;
    barsDiv.innerHTML = svg;
  }catch(e){
    console.error('drawBars error', e);
  }
}

// Trend modes
let TREND_MODE = 'absolute'; // 'absolute' | 'delta'

function drawTrendAbsolute(){
  try{
    const key='promis_history'; const hist = JSON.parse(localStorage.getItem(key)||'[]');
    const w=860, h=260, padL=50, padR=10, padT=18, padB=36;
    if (hist.length===0){ trendDiv.innerHTML = '<div class="caption">No prior surveys.</div>'; trendLegend.innerHTML=''; return; }
    const labels = hist.map(h=> new Date(h.t).toLocaleDateString());
    const xs = labels.map((_,i)=> padL + i * ((w-padL-padR)/Math.max(1,labels.length-1)));
    const yFor = v => padT + (h - padT - padB) * (1 - (v/80));
    let svg = `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">`;
    // Axes
    svg += `<line x1="${padL}" y1="${h-padB}" x2="${w-padR}" y2="${h-padB}" stroke="#ccc"/>`;
    svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h-padB}" stroke="#ccc"/>`;
    // Reference lines: mean and SD
    [50,40,60].forEach((v,i)=>{ const y=yFor(v); const dash = i===0 ? '6,6' : '3,6'; svg += `<line x1="${padL}" y1="${y}" x2="${w-padR}" y2="${y}" stroke="red" stroke-dasharray="${dash}"/>`; });
    // Lines & points
    DOMAINS.forEach((dom)=>{
      let path=''; const color = DOMAIN_COLORS[dom.key];
      hist.forEach((pt,i)=>{ const y=yFor(pt.scores[dom.key]); const x=xs[i]; path += (i===0? 'M':'L')+x+','+y+' '; });
      svg+=`<path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>`;
      hist.forEach((pt,i)=>{ const y=yFor(pt.scores[dom.key]); const x=xs[i];
        svg+=`<circle cx="${x}" cy="${y}" r="4.5" fill="${color}" data-k="${dom.key}" data-date="${labels[i]}" data-val="${fmt1(pt.scores[dom.key])}" />`; });
    });
    labels.forEach((lb,i)=>{ svg+=`<text x="${xs[i]}" y="${h-6}" font-size="10" fill="#334" text-anchor="middle">${lb}</text>`; });
    svg += `</svg>`; trendDiv.innerHTML = svg;
    trendLegend.innerHTML = [
      ['PF','Physical Function'],
      ['PI','Pain Interference'],
      ['F','Fatigue'],
      ['A','Anxiety'],
      ['D','Depression'],
      ['SR','Ability to Participate in Social Roles']
    ].map(([k,nm])=>`<span class="key" style="display:inline-flex;align-items:center;gap:6px;margin-right:10px;"><span class="sw" style="background:${DOMAIN_COLORS[k]}"></span>${nm}</span>`).join('');
  }catch(e){ console.error('drawTrendAbsolute error', e); }
}

function drawTrendDelta(){
  try{
    const key='promis_history'; const hist = JSON.parse(localStorage.getItem(key)||'[]');
    const w=860, h=260, padL=50, padR=10, padT=18, padB=36;
    if (hist.length===0){ trendDiv.innerHTML = '<div class="caption">No prior surveys.</div>'; trendLegend.innerHTML=''; return; }
    const labels = hist.map(h=> new Date(h.t).toLocaleDateString());
    const xs = labels.map((_,i)=> padL + i * ((w-padL-padR)/Math.max(1,labels.length-1)));
    const first = hist[0].scores;
    const yFor = d => padT + (h - padT - padB) * (1 - ((d + 20)/40)); // -20..+20
    let svg = `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">`;
    // Axes
    svg += `<line x1="${padL}" y1="${h-padB}" x2="${w-padR}" y2="${h-padB}" stroke="#ccc"/>`;
    svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h-padB}" stroke="#ccc"/>`;
    // Zero + MCID band ±3
    const y0 = yFor(0), yPos3 = yFor(3), yNeg3 = yFor(-3);
    svg += `<rect x="${padL}" y="${yPos3}" width="${w-padR-padL}" height="${Math.max(1, yNeg3-yPos3)}" fill="rgba(16,178,255,0.12)"/>`;
    svg += `<line x1="${padL}" y1="${y0}" x2="${w-padR}" y2="${y0}" stroke="red" stroke-dasharray="6,6"/>`;
    // Lines & points
    DOMAINS.forEach((dom)=>{
      let path=''; const color = DOMAIN_COLORS[dom.key];
      hist.forEach((pt,i)=>{ const d = (pt.scores[dom.key] - first[dom.key]); const y=yFor(d); const x=xs[i]; path += (i===0? 'M':'L')+x+','+y+' '; });
      svg+=`<path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>`;
      hist.forEach((pt,i)=>{
        const d = (pt.scores[dom.key] - first[dom.key]); const y=yFor(d); const x=xs[i];
        const out = Math.abs(d) >= 3; const r = out ? 5.5 : 4.5; const stroke = out ? ' stroke="black" stroke-width="1.2"' : '';
        svg+=`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" ${stroke} data-k="${dom.key}" data-date="${labels[i]}" data-val="${fmt1(pt.scores[dom.key])}" data-delta="${fmt1(d)}"/>`;
      });
    });
    labels.forEach((lb,i)=>{ svg+=`<text x="${xs[i]}" y="${h-6}" font-size="10" fill="#334" text-anchor="middle">${lb}</text>`; });
    svg += `</svg>`; trendDiv.innerHTML = svg;
    trendLegend.innerHTML = [
      ['PF','Physical Function'],
      ['PI','Pain Interference'],
      ['F','Fatigue'],
      ['A','Anxiety'],
      ['D','Depression'],
      ['SR','Ability to Participate in Social Roles']
    ].map(([k,nm])=>`<span class="key" style="display:inline-flex;align-items:center;gap:6px;margin-right:10px;"><span class="sw" style="background:${DOMAIN_COLORS[k]}"></span>${nm}</span>`).join('') + `<span style="margin-left:12px;font-size:12px;color:#555">• Shaded = ±3 (MCID), 0 line = no change</span>`;
  }catch(e){ console.error('drawTrendDelta error', e); }
}

function drawTrend(){ if (TREND_MODE === 'absolute') drawTrendAbsolute(); else drawTrendDelta(); }


function dirSign(key){ return (key==='PF'||key==='SR') ? 1 : -1; } // + is improvement for PF/SR; - for symptoms
function makeSynopsis(hist){
  if (!hist || hist.length < 2) return '';
  const base = hist[0].scores;
  const last = hist[hist.length-1].scores;
  const parts = [];
  const movers = [];
  DOMAINS.forEach(dom=>{
    const d = last[dom.key] - base[dom.key];
    const absd = Math.abs(d);
    const improved = (dirSign(dom.key) * d) > 0;
    const changed = absd >= 3;
    movers.push({key:dom.key, name:dom.name, d, absd, improved, changed});
  });
  const big = movers.filter(m=>m.changed).sort((a,b)=>b.absd - a.absd).slice(0,3);
  if (big.length){
    big.forEach(m=>{
      const dir = m.improved ? 'improved' : 'worsened';
      parts.push(`${m.name} ${dir} by ${fmt1(m.d)} T`);
    });
  } else {
    const top = movers.sort((a,b)=>b.absd - a.absd)[0];
    if (top){
      const dir = top.improved ? 'improved' : (top.d===0?'stayed the same':'worsened');
      parts.push(`${top.name} ${dir} by ${fmt1(top.d)} T (not beyond MCID)`);
    }
  }
  return parts.length ? ('Since baseline: ' + parts.join('; ') + '.') : '';
}

function finishSurvey(){
  surveyScreen.classList.add('hidden');
  resultsScreen.classList.remove('hidden');
  try{
    const stamp = new Date();
    const sessionId = 'PROMIS-' + stamp.getTime();
    const {finalT} = computeScores();
    // history
    const key='promis_history';
    const hist = JSON.parse(localStorage.getItem(key)||'[]');
    hist.push({t: stamp.toISOString(), scores: finalT});
    localStorage.setItem(key, JSON.stringify(hist));
    // header
    completedOn.textContent = stamp.toLocaleDateString() + ' ' + stamp.toLocaleTimeString();
    DOM('#sessionId').textContent = sessionId;
    // table
    scoreRows.innerHTML='';
    DOMAINS.forEach(dom => {
      const T = finalT[dom.key];
      const [label, color] = categoryFor(dom.key, T);
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${dom.name}</td><td><strong>${fmt1(T)}</strong></td><td><span class="badge ${color}">${label}</span></td><td>${interpText(dom.key,T)}</td>`;
      scoreRows.appendChild(tr);
    });
    // charts
    drawBars(finalT);
    drawTrend();
    const synEl = document.querySelector('#trendSynopsis');
    if (synEl){ const historyNow = JSON.parse(localStorage.getItem('promis_history')||'[]'); synEl.textContent = makeSynopsis(historyNow); }
  }catch(e){
    console.error('finishSurvey error:', e);
    if (!scoreRows.innerHTML) scoreRows.innerHTML = '<tr><td colspan="4">Scores computed.</td></tr>';
  }
}

window.addEventListener('DOMContentLoaded', async ()=>{
  await safeLoadCrosswalk();
  startSurvey(); // start immediately
  DOM('#printBtn').onclick = () => window.print();
  DOM('#savePdfBtn').onclick = () => window.print();
  DOM('#emailBtn').onclick = () => {
    const rows = Array.from(scoreRows.querySelectorAll('tr')).map(tr => {
      const tds = tr.querySelectorAll('td'); return `${tds[0].innerText}: ${tds[1].innerText} (${tds[2].innerText})`;
    }).join('%0D%0A');
    window.location.href = `mailto:?subject=PROMIS Results&body=${rows}`;
  };
  DOM('#submitBtn').onclick = () => window.location.href = 'https://texasspineandscoliosis.com/';
  // Trend mode toggles
  const absBtn = DOM('#modeAbsolute');
  const delBtn = DOM('#modeDelta');
  function setMode(m){
    TREND_MODE = m;
    absBtn.setAttribute('aria-pressed', m==='absolute' ? 'true':'false');
    delBtn.setAttribute('aria-pressed', m==='delta' ? 'true':'false');
    drawTrend();
  }
  absBtn.addEventListener('click', ()=> setMode('absolute'));
  delBtn.addEventListener('click', ()=> setMode('delta'));
});
