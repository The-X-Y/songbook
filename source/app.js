// ---- App ----
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SECTION_PRESETS=['Throughout','Intro','Verse','Pre-Chorus','Chorus','Post-Chorus','Bridge','Middle 8','Breakdown','Solo','Outro'];
const KEYS=['C','C#','Db','D','Eb','E','F','F#','Gb','G','Ab','A','Bb','B','Cm','C#m','Dm','D#m','Ebm','Em','Fm','F#m','Gm','G#m','Am','Bbm','Bm'];
const CACHE='xy-songbook-cache-v1';
import {FONTS,FONT,applyFont,fontStack} from './fonts.js';
import {COLOUR_SLOTS,colourOf,isCustom,anyCustom,setColour,resetColour,resetAllColours} from './colours.js';
import {transposeKey,transposeLine,capoOptions,arrangement,shapeNames,namesForKey,detectKey,keyName,mod12} from './theory.js';

const S={songs:[],sets:[],cats:[],gear:[],cat:'',lead:'',view:'songs',selSong:null,editing:null,selSet:null,q:'',setQ:'',tr:{},mode:'shapes',sort:'az',gig:null,jump:false,armed:null};

// ---------- cache ----------
function loadCache(){try{const c=JSON.parse(localStorage.getItem(CACHE)||'null');if(c){S.songs=c.songs||[];S.sets=c.sets||[];S.cats=c.cats||[];S.gear=c.gear||[];}}catch(e){}}
function saveCache(){try{localStorage.setItem(CACHE,JSON.stringify({songs:S.songs,sets:S.sets,cats:S.cats,gear:S.gear}));}catch(e){}}

// ---------- sync ----------
let db=null;
const meta={songs:null,sets:null,cats:null,gear:null};
function setSync(kind,text){$('#sync').innerHTML=`<span class="dot ${kind}"></span>${esc(text)}`;}
function updateSync(){
  const m=Object.values(meta);
  if(m.some(x=>!x)){setSync('', navigator.onLine?'Loading…':'Offline');return;}
  const pending=m.some(x=>x.hasPendingWrites), cached=m.some(x=>x.fromCache);
  if(!navigator.onLine||cached){setSync('warn',pending?'Offline: changes saved here, will sync later':'Offline: using songs saved on this device');return;}
  setSync(pending?'warn':'ok',pending?'Syncing…':'Synced');
}
window.addEventListener('offline',updateSync);
let lastResync=0;
function resync(manual){
  updateSync();
  if(!db||!db.resync||!navigator.onLine){if(manual)toast('No connection: showing songs saved on this device');return;}
  if(!manual&&Date.now()-lastResync<5000)return;
  lastResync=Date.now();
  if(manual)setSync('','Syncing…');
  db.resync().then(()=>{if(manual)toast('Synced with your other devices');}).catch(()=>{if(manual)toast('Couldn\'t reach the server, try again in a moment');}).finally(updateSync);
}
window.addEventListener('online',()=>resync(false));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')resync(false);});
window.addEventListener('pageshow',()=>resync(false));
document.addEventListener('click',e=>{if(e.target.closest('#sync'))resync(true);});
function write(path,fn){
  if(!db){toast('Not ready yet, try again in a moment');return Promise.resolve(false);}
  try{
    // Firestore saves to this device straight away and syncs when it can,
    // so don't wait for the server (it may be hours away at a gig).
    Promise.resolve(fn()).catch(e=>toast('Couldn\'t sync a change: '+(e&&e.code||'error')));
  }catch(e){toast('Couldn\'t save: '+(e&&e.message||'error'));return Promise.resolve(false);}
  return Promise.resolve(true);
}
const clean=o=>JSON.parse(JSON.stringify(o));
function saveSongDoc(song){const {id,...d}=clean(song);
  if(!d.createdAt){const ex=songById(id);d.createdAt=ex?(ex.createdAt||ex.updatedAt||Date.now()):Date.now();} // keep when it was first added
  d.updatedAt=Date.now();return write('songs/'+id,()=>db.collection('songs').doc(id).set(d));}
function saveSetDoc(set){const {id,...d}=clean(set);d.updatedAt=Date.now();return write('sets/'+id,()=>db.collection('sets').doc(id).set(d));}
function newId(col){try{if(db)return db.collection(col).doc().id;}catch(e){}return Date.now().toString(36)+Math.random().toString(36).slice(2,8);}

function initDb(adapter){
  db=adapter;updateSync();
  const fail=e=>{toast('Sync problem: '+(e&&e.code||'error'));setSync('off','Sync stopped, reopen the app');};
  db.collection('songs').onSnapshot(snap=>{S.songs=snap.docs.map(d=>({id:d.id,...clean(d.data())}));meta.songs=snap.metadata;saveCache();updateSync();refresh();},fail);
  db.collection('sets').onSnapshot(snap=>{S.sets=snap.docs.map(d=>({id:d.id,...clean(d.data())}));meta.sets=snap.metadata;saveCache();updateSync();refresh();},fail);
  db.doc('config/gear').onSnapshot(snap=>{S.gear=snap.exists?clean(snap.data().list||[]):[];meta.gear=snap.metadata;saveCache();updateSync();refresh();},fail);
  db.doc('config/categories').onSnapshot(snap=>{S.cats=snap.exists?clean(snap.data().list||[]):[];meta.cats=snap.metadata;saveCache();updateSync();refresh();},fail);
}

// ---------- helpers ----------
const sortKey=s=>String(s.title||'').replace(/^the\s+/i,'').toLowerCase();
const az=(a,b)=>sortKey(a).localeCompare(sortKey(b));
function sortedSongs(mode){
  mode=mode||S.sort;const l=[...S.songs];
  if(mode==='starred')return l.filter(s=>s.starred).sort(az);
  if(mode==='recent')return l.sort((a,b)=>((b.createdAt||b.updatedAt||0)-(a.createdAt||a.updatedAt||0))||az(a,b));
  if(mode==='bpm')return l.sort((a,b)=>((+a.bpm||1e9)-(+b.bpm||1e9))||az(a,b));
  if(mode==='key'){const kv=s=>{const k=soundingKey(s);return k?k.idx*2+(k.minor?1:0):1e9;};return l.sort((a,b)=>(kv(a)-kv(b))||az(a,b));}
  return l.sort(az);
}
const starBtn=()=>'';const starMark=()=>'';
function sortBar(){return `<div class="sortbar">${[['az','A–Z'],['bpm','BPM'],['key','Key'],['recent','Recent']].map(([k,l])=>`<button class="${S.sort===k?'on':''}" data-act="sort" data-s="${k}">${l}</button>`).join('')}</div>`;}
// Key: worked out from the chords unless overridden. keyOv is stored for the written shapes (capo excluded).
function shapeKey(song){return song.keyOv&&song.keyOv.idx!=null?song.keyOv:detectKey(song);}
function soundingKey(song){const k=shapeKey(song);return k?{idx:mod12(k.idx+(+song.capo||0)),minor:k.minor}:null;}
function soundingKeyName(song){const k=soundingKey(song);return k?keyName(k.idx,k.minor):'';}
function infoLine(s){return [s.artist,s.bpm?s.bpm+' bpm':'',soundingKeyName(s),s.lead?(s.lead==='Both'?'Both lead':s.lead+' lead'):''].filter(Boolean).join(' - ');}
// Singers: colour for each, used for lead and for who sings each lyric section
const SINGERS=['Alex','Carey','Both','Harmony'];
const singerCls=w=>w?'w-'+String(w).toLowerCase():'';
// This device's instrument (Carey's iPad can be set to piano: concert-pitch chords, no capo)
let INST='piano';try{INST=localStorage.getItem('xy-inst')||'piano';}catch(e){}
let SHAPES_ON=false; // on a keys device, show guitar shapes for capo songs (Alex on guitar)
const isPiano=()=>INST==='piano'&&!SHAPES_ON;
const shapesBtn=song=>INST==='piano'&&+song.capo?`<button class="ghost ${SHAPES_ON?'mode-on':''}" data-act="shapes-toggle">${SHAPES_ON?'Guitar shapes on':'Guitar shapes'}</button>`:'';
const gearVal=(s,g)=>String(((s.gearVals||{})[g.id])||'').trim();
const songById=id=>S.songs.find(s=>s.id===id);
const setById=id=>S.sets.find(s=>s.id===id);
const sortCats=list=>[...list].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
const catName=id=>{const c=S.cats.find(c=>c.id===id);return c?c.name:'';};
const catPills=s=>(s.cats||[]).map(catName).filter(Boolean).sort().map(n=>`<span class="pill cat">${esc(n)}</span>`).join('');
const inCat=s=>(!S.cat||(s.cats||[]).includes(S.cat))&&(!S.lead||(S.lead==='Both'?s.lead==='Both':(s.lead===S.lead||s.lead==='Both')));
function leadBar(){
  return `<div class="catbar leadbar"><span class="lbl">Lead:</span>${['','Alex','Carey','Both'].map(l=>`<button class="chip ${S.lead===l?'on':''} ${singerCls(l)}" data-act="lead-filter" data-l="${l}">${l||'All'}</button>`).join('')}</div>`;
}
function catBar(){
  if(!S.cats.length)return '';
  if(S.cat&&!S.cats.some(c=>c.id===S.cat))S.cat='';
  return `<div class="catbar"><button class="chip ${S.cat?'':'on'}" data-act="cat-filter" data-c="">All</button>${sortCats(S.cats).map(c=>`<button class="chip ${S.cat===c.id?'on':''}" data-act="cat-filter" data-c="${c.id}">${esc(c.name)}</button>`).join('')}</div>`;
}
function trState(id){return S.tr[id]||{t:0,capo:null};}
function arr(song){return arrangement({...song,key:soundingKeyName(song)},S.tr[song.id]);}
function capoText(c){return c?('Fret '+c):'None';}
function sectionChords(song,sec,a){
  if(S.mode==='concert'||isPiano()){const total=(+song.capo||0)+a.t;return transposeLine(sec.chords,total,namesForKey(a.key));}
  return transposeLine(sec.chords,a.shift,shapeNames(song,a));
}
function chordHtml(str){
  const lines=String(str||'').split('\n').map(l=>l.trim()).filter(Boolean);
  if(!lines.length)return '&nbsp;';
  return lines.map(l=>`<div class="cl">${chordLineHtml(l)}</div>`).join('');
}
function chordLineHtml(str){
  if(str.includes('|')){
    const bars=str.split('|').map(x=>x.trim()).filter(Boolean);
    const isRep=b=>/^\(?x\s?\d+\)?$/i.test(b);
    let rep='';
    while(bars.length&&isRep(bars[bars.length-1]))rep=bars.pop()+(rep?' '+rep:'');
    return bars.map((b,i)=>`<span class="bar${i===bars.length-1?' end':''}">${esc(b)}</span>`).join('')+(rep?`<span class="rep">${esc(rep)}</span>`:'');
  }
  return str.split(/\s+/).map(c=>`<span class="ch1">${esc(c)}</span>`).join('');
}
function changeWarnings(a,b){
  const w=[];const ca=arr(a).capo,cb=arr(b).capo;
  if(!isPiano()&&ca!==cb)w.push(cb?(ca?`Capo ${ca} → ${cb}`:`Capo on: fret ${cb}`):'Capo off');
  if(b.lead&&a.lead!==b.lead)w.push(b.lead==='Both'?'Both lead':b.lead+' leads');
  S.gear.forEach(g=>{const vb=gearVal(b,g);if(vb&&vb!==gearVal(a,g))w.push(g.name+': '+vb);});
  return w;
}
let toastT;function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),2600);}
function paneBusy(){const a=document.activeElement;return a&&a.closest&&a.closest('.pane')&&/INPUT|TEXTAREA|SELECT/.test(a.tagName);}
function arm(key){if(S.armed===key){S.armed=null;return true;}S.armed=key;setTimeout(()=>{if(S.armed===key){S.armed=null;renderPane();}},3000);renderPane();return false;}

// ---------- render: shell ----------
function refresh(){renderNav();renderList();if(!S.editing&&!paneBusy())renderPane();if(S.gig)renderGig();}
function renderNav(){document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.view===S.view));}
function renderAll(){renderNav();renderList();renderPane();}

function renderList(){
  const L=$('#list');
  if(S.view==='settings'){L.classList.add('hidden');return;}
  L.classList.remove('hidden');
  if(S.view==='songs'){
    const q=S.q.toLowerCase();
    const items=sortedSongs().filter(inCat).filter(s=>!q||(s.title||'').toLowerCase().includes(q)||(s.artist||'').toLowerCase().includes(q));
    const head=$('#list .list-head');
    if(!head.dataset.v||head.dataset.v!=='songs'){head.dataset.v='songs';head.innerHTML=`<input id="q" placeholder="Search ${S.songs.length} song${S.songs.length===1?'':'s'}" value="${esc(S.q)}"><button class="primary" data-act="new-song" style="white-space:nowrap">+ Song</button><div id="sort-songs" style="width:100%"></div>`;}
    else{const qi=$('#q');if(qi&&document.activeElement!==qi)qi.placeholder=`Search ${S.songs.length} song${S.songs.length===1?'':'s'}`;}
    const sb=$('#sort-songs');if(sb)sb.innerHTML=sortBar()+catBar()+leadBar();
    $('#list .list-body').innerHTML=items.length?items.map(s=>`<div class="item ${S.selSong===s.id?'sel':''}" data-act="pick-song" data-id="${s.id}">
      ${starBtn(s)}<div class="grow"><div class="t">${esc(s.title)}</div><div class="a">${esc(infoLine(s))}</div></div>
${+s.capo?`<span class="pill capo">C${+s.capo}</span>`:''}</div>`).join('')
      :`<div class="empty" style="margin-top:40px">${(S.songs.length?(S.cat||S.lead?'No songs match these filters':'No matches'):'No songs yet')}</div>`;
  }else{
    const head=$('#list .list-head');
    head.dataset.v='sets';head.innerHTML=`<div style="flex:1;font-weight:700;align-self:center">Setlists</div><button data-act="paste-open">Paste</button><button class="primary" data-act="new-set">+ Set</button>`;
    const sets=[...S.sets].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),undefined,{numeric:true}));
    $('#list .list-body').innerHTML=sets.length?sets.map(s=>`<div class="item ${S.selSet===s.id?'sel':''}" data-act="pick-set" data-id="${s.id}">
      <div class="grow"><div class="t">${esc(s.name||'Untitled set')}</div><div class="a">${(s.songIds||[]).length} song${(s.songIds||[]).length===1?'':'s'}</div></div></div>`).join('')
      :`<div class="empty" style="margin-top:40px">No setlists yet</div>`;
  }
}
function fmtDate(d){try{return new Date(d+'T12:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'});}catch(e){return d;}}

function updateMobile(){
  const show=S.view==='settings'||(S.view==='songs'&&(S.selSong||S.editing))||(S.view==='sets'&&(S.selSet||S.paste));
  document.body.classList.toggle('show-pane',!!show);
}
function renderPane(){
  const P=$('#pane');
  const lib=$('.lib-list'),libTop=lib?lib.scrollTop:0,paneTop=P.scrollTop;
  const back=S.view==='settings'?'':`<button class="mback ghost" data-act="back">‹ ${S.view==='sets'?'Setlists':'Songs'}</button>`;
  if(S.view==='songs')P.innerHTML=back+(S.editing?songForm():songDetail());
  else if(S.view==='sets')P.innerHTML=back+setDetail();
  else P.innerHTML=settingsView();
  const lib2=$('.lib-list');if(lib2&&lib){lib2.scrollTop=libTop;P.scrollTop=paneTop;}
  updateMobile();
}

// ---------- songs ----------
function transposeBar(song,big){
  const st=trState(song.id),a=arr(song);
  const opts=(a.changed)?capoOptions(song,a.t).slice(0,4).sort((x,y)=>x.capo-y.capo):[];
  return `<div class="${big?'g-tools':'tbar'}">
    ${big?'':'<span class="sub">Transpose</span>'}
    <button data-act="tr" data-d="-1" data-id="${song.id}" aria-label="Down a semitone">−</button>
    <span class="val">${st.t>0?'+':''}${st.t}</span>
    <button data-act="tr" data-d="1" data-id="${song.id}" aria-label="Up a semitone">+</button>
    ${a.changed?`<button class="ghost" data-act="tr-reset" data-id="${song.id}">Reset</button>`:''}
    ${INST==='piano'?shapesBtn(song):`<button class="ghost ${S.mode==='concert'?'mode-on':''}" data-act="mode">${S.mode==='concert'?'Concert pitch':'Shapes'}</button>`}
    ${a.changed?`<button class="${big?'primary':''}" data-act="tr-save" data-id="${song.id}" style="white-space:nowrap">${big?'Save key':'Save as new key'}</button>`:''}
  </div>
  ${!big&&!isPiano()&&opts.length?`<div class="alts" style="margin:-6px 0 16px"><span class="lbl">Or move the capo:</span>${opts.map(o=>`<button class="chip ${o.capo===a.capo?'on':''}" data-act="tr-capo" data-id="${song.id}" data-c="${o.capo}">${o.capo?'Capo '+o.capo:'No capo'}</button>`).join('')}</div>`:''}`;
}
function keyTile(a,cls,big){
  const shapes=!isPiano()&&a.key&&a.capo?transposeKey(a.key,-a.capo)+' shapes':'';
  return `<div class="tile ${cls}"><div class="k">Key</div><div class="v"${big?' style="font-size:30px"':''}>${esc(a.key||'–')}</div>${shapes?`<div class="sub" style="margin-top:2px">${esc(shapes)}</div>`:''}</div>`;
}
function tilesHtml(song,a){
  return `  ${keyTile(a,'')}
  ${isPiano()?'':`<div class="tile capo"><div class="k">Capo</div><div class="v">${capoText(a.capo)}</div></div>`}
  <div class="tile"><div class="k">BPM</div><div class="v">${esc(song.bpm||'–')}</div></div>
  ${song.lead?`<div class="tile ${singerCls(song.lead)}"><div class="k">Lead</div><div class="v sing">${esc(song.lead)}</div></div>`:''}
  ${S.gear.map(g=>gearVal(song,g)?`<div class="tile hl"><div class="k">${esc(g.name)}</div><div class="v">${esc(gearVal(song,g))}</div></div>`:'').join('')}`;
}
function songDetail(){
  const song=songById(S.selSong);
  if(!song)return `<div class="empty"><h2>${S.songs.length?'Pick a song':'Your songbook is empty'}</h2>${S.songs.length?'Choose a song on the left, or add a new one.':'Add your gig-ready songs with <b>+ Song</b>. It\'s easiest on the laptop, and they\'ll show up on the iPad.'}</div>`;
  const a=arr(song);
  const inSets=S.sets.filter(s=>(s.songIds||[]).includes(song.id));
  return `<div class="row songhead" style="justify-content:space-between;align-items:flex-start">
    <div class="row" style="flex-wrap:nowrap;align-items:flex-start;gap:6px">${starBtn(song,'big')}<div><h1 class="h-title">${esc(song.title)}</h1><div class="h-artist">${esc(song.artist||'')}</div>${(song.cats||[]).length?`<div class="row" style="gap:6px;margin-top:8px">${catPills(song)}</div>`:''}</div></div>
    <div class="row songhead-btns"><button data-act="edit-song">Edit</button><button class="primary" data-act="gig-song" data-id="${song.id}">Gig view</button></div></div>
  <div class="tiles">${tilesHtml(song,a)}</div>
  ${transposeBar(song,false)}
  ${(song.sections||[]).length?`<div class="sections">${song.sections.map(sec=>`<div class="sec"><div class="n">${esc(sec.name||'Section')}</div><div class="c">${chordHtml(sectionChords(song,sec,a))}</div></div>`).join('')}</div>`:'<div class="sub">No chords yet.</div>'}
  ${song.notes?`<div class="notes">${esc(song.notes)}</div>`:''}
  ${song.lyrics?`<h2 class="lyr-h">Lyrics</h2><div class="notes lyrics">${lyricsHtml(song)}</div>`:''}
  <div class="toolbar" style="margin-top:22px">
    <select data-act="add-to-set" data-id="${song.id}" style="max-width:320px"><option value="">Add to setlist…</option>${S.sets.map(s=>`<option value="${s.id}">${esc(s.name||'Untitled set')}</option>`).join('')}</select>
    ${inSets.length?`<span class="sub" style="align-self:center">In: ${inSets.map(s=>esc(s.name)).join(', ')}</span>`:''}
  </div>`;
}
// Lyrics: a line like [Verse 1] (or "Chorus:" on its own) becomes a section heading
const LYR_WORDS='intro|verse|pre-?chorus|chorus|post-?chorus|bridge|middle ?8|breakdown|solo|outro|hook|refrain|interlude|tag|instrumental|coda|ending';
function lyricHeading(line){
  const t=line.trim();let m=/^\[(.{1,40})\]$/.exec(t);if(m)return m[1].trim();
  m=new RegExp('^(('+LYR_WORDS+')(\\s*\\d+|\\s*x\\s*\\d+)?)\\s*:?$','i').exec(t);return m?m[1]:null;
}
function lyricBlocks(text){
  const blocks=[];let cur={h:null,lines:[]};
  String(text||'').replace(/\r/g,'').split('\n').forEach(l=>{
    const h=lyricHeading(l);
    if(h){if(cur.h||cur.lines.some(x=>x.trim()))blocks.push(cur);cur={h,lines:[]};}
    else if(!l.trim()&&cur.lines.some(x=>x.trim())&&!cur.h){blocks.push(cur);cur={h:null,lines:[]};}
    else cur.lines.push(l);
  });
  if(cur.h||cur.lines.some(x=>x.trim()))blocks.push(cur);
  blocks.forEach(b=>{while(b.lines.length&&!b.lines[0].trim())b.lines.shift();while(b.lines.length&&!b.lines[b.lines.length-1].trim())b.lines.pop();});
  return blocks;
}
const lyricsToSecs=text=>lyricBlocks(text).map(b=>({name:b.h||'',text:b.lines.join('\n')}));
const secsToLyrics=secs=>secs.map(x=>(x.name.trim()?'['+x.name.trim()+']\n':'')+String(x.text||'').replace(/\s+$/,'')).join('\n\n');
function songLyricBlocks(song){
  if((song.lyricSecs||[]).length)return song.lyricSecs.filter(x=>String(x.name||'').trim()||String(x.text||'').trim()).map(x=>({h:String(x.name||'').trim(),who:x.who||'',lines:String(x.text||'').replace(/\s+$/,'').split('\n')}));
  return lyricBlocks(song.lyrics);
}
function lyricsHtml(song){
  // one block per section, so a section never splits across lyric columns
  return songLyricBlocks(song).map(b=>{
    const who=b.who?`<span class="who">${esc(b.who)}</span>`:'';
    return `<div class="lyr-blk ${singerCls(b.who)}">${b.h||who?`<div class="lyr-sec">${esc(b.h||'')}${b.h&&who?' · ':''}${who}</div>`:''}${esc(b.lines.join('\n'))}</div>`;}).join('');
}
function blankSong(){return {id:newId('songs'),title:'',artist:'',capo:0,bpm:'',cats:S.cat?[S.cat]:[],sections:[{name:'Verse',chords:''},{name:'Chorus',chords:''}],lyricSecs:[{name:'Verse 1',text:''},{name:'Chorus',text:''}],lyrics:'',notes:''};}
function songForm(){
  const s=S.editing,isNew=!songById(s.id);
  const opt=(v,l,cur)=>`<option value="${esc(v)}" ${String(cur)===String(v)?'selected':''}>${esc(l)}</option>`;
  return `<h1 class="h-title" style="font-size:24px;margin-bottom:18px">${isNew?'New song':'Edit song'}</h1>
  <div class="grid2">
    <div class="wide"><label>Song</label><input data-f="title" autocapitalize="words" value="${esc(s.title)}" placeholder="e.g. Dreams"></div>
    <div class="wide"><label>Artist</label><input data-f="artist" autocapitalize="words" value="${esc(s.artist)}" placeholder="e.g. Fleetwood Mac"></div>
  </div>
  <div class="grid2 g3">
    <div><label>Key</label><select data-f="keySound"><option value="">Auto${(()=>{const k=detectKey(s);return k?': '+keyName(k.idx+(+s.capo||0),k.minor):'';})()}</option>${[false,true].map(m=>[...Array(12).keys()].map(i=>opt(i+'|'+(m?1:0),keyName(i,m),s.keySound||'')).join('')).join('')}</select></div>
    <div><label>Capo (guitar songs)</label><select data-f="capo">${[0,1,2,3,4,5,6,7,8,9].map(n=>opt(n,n?'Fret '+n:'No capo',+s.capo||0)).join('')}</select></div>
    <div><label>BPM</label><div class="row" style="flex-wrap:nowrap;gap:6px"><input data-f="bpm" inputmode="numeric" value="${esc(s.bpm||'')}" placeholder="e.g. 120" style="min-width:0"><button data-act="bpm-lookup" style="white-space:nowrap;padding:10px">Look up</button></div></div>
  </div>
  <div class="grid2 g3">
    <div><label>Lead singer</label><select data-f="lead">${['','Alex','Carey','Both'].map(l=>opt(l,l||'–',s.lead||'')).join('')}</select></div>
    ${S.gear.map(g=>`<div><label>${esc(g.name)}</label><input data-gear="${g.id}" value="${esc(((s.gearVals||{})[g.id])||'')}" placeholder="e.g. 12"></div>`).join('')}
  </div>
  ${S.gear.length?'':'<div class="sub" style="margin:-6px 0 14px">Add gear like Looper or Synth in Settings to note a preset for each song.</div>'}
  <label>Categories</label>
  <div class="row" style="gap:6px;margin-bottom:18px" id="cat-pick">${S.cats.length?sortCats(S.cats).map(c=>`<button class="chip ${(s.cats||[]).includes(c.id)?'on':''}" data-act="cat-toggle" data-c="${c.id}">${(s.cats||[]).includes(c.id)?'✓ ':''}${esc(c.name)}</button>`).join(''):'<span class="sub">No categories yet. Add them in Settings, then tick the ones that fit each song.</span>'}</div>
  <label>Sections and chords <span style="text-transform:none;letter-spacing:0;font-weight:400">(e.g. <span style="font-family:var(--mono)">| G | D | Em C | x2</span>. If it's a guitar song with a capo, write the shapes played with the capo on)</span></label>
  ${s.sections.map((sec,i)=>`<div class="secedit">
    <input data-sec="${i}" data-k="name" list="secnames" value="${esc(sec.name)}" placeholder="Section">
    <textarea class="ch" data-sec="${i}" data-k="chords" rows="${Math.max(1,String(sec.chords||'').split('\n').length)}" placeholder="Chords (Return for a new line)" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false">${esc(sec.chords)}</textarea>
    <div class="iconbtns"><button data-act="sec-up" data-i="${i}" ${i?'':'disabled'} aria-label="Move up">↑</button><button data-act="sec-down" data-i="${i}" ${i<s.sections.length-1?'':'disabled'} aria-label="Move down">↓</button><button class="danger" data-act="sec-del" data-i="${i}" aria-label="Remove">✕</button></div>
  </div>`).join('')}
  <div class="row" style="margin:6px 0 18px">${['Throughout','Intro','Verse','Pre-Chorus','Chorus','Bridge','Outro'].map(n=>`<button class="chip" data-act="sec-add" data-n="${n}">+ ${n}</button>`).join('')}<button class="chip" data-act="sec-add" data-n="">+ Other</button></div>
  <label>Lyrics <span style="text-transform:none;letter-spacing:0;font-weight:400">(pick who sings each section: it's colour-coded in gig view)</span></label>
  ${(s.lyricSecs||[]).map((sec,i)=>`<div class="secedit lyr-row ${singerCls(sec.who)}">
    <input data-lsec="${i}" data-k="name" list="lyrnames" value="${esc(sec.name)}" placeholder="Section">
    <select data-lsec="${i}" data-k="who" aria-label="Who sings">${['',...SINGERS].map(w=>opt(w,w||'Who sings?',sec.who||'')).join('')}</select>
    <textarea class="lyr-ta" data-lsec="${i}" data-k="text" rows="${Math.max(2,String(sec.text||'').split('\n').length)}" placeholder="Lyrics for this section">${esc(sec.text)}</textarea>
    <div class="iconbtns"><button data-act="lsec-up" data-i="${i}" ${i?'':'disabled'} aria-label="Move up">↑</button><button data-act="lsec-down" data-i="${i}" ${i<s.lyricSecs.length-1?'':'disabled'} aria-label="Move down">↓</button><button class="danger" data-act="lsec-del" data-i="${i}" aria-label="Remove">✕</button></div>
  </div>`).join('')}
  <div class="row" style="margin:6px 0 18px">${['Intro','Verse','Pre-Chorus','Chorus','Bridge','Outro'].map(n=>`<button class="chip" data-act="lsec-add" data-n="${n}">+ ${n}</button>`).join('')}<button class="chip" data-act="lsec-add" data-n="">+ Other</button></div>
  <datalist id="lyrnames">${['Intro','Verse 1','Verse 2','Verse 3','Pre-Chorus','Chorus','Post-Chorus','Bridge','Middle 8','Breakdown','Solo','Outro','Ending'].map(k=>`<option value="${k}">`).join('')}</datalist>
  <label style="margin-top:16px">Notes</label><textarea data-f="notes" placeholder="Arrangement, cues, who starts, endings…">${esc(s.notes)}</textarea>
  <div class="toolbar">
    <button class="primary" data-act="save-song">Save song</button><button data-act="cancel-edit">Cancel</button>
    ${isNew?'':`<button class="danger ${S.armed==='del-song'?'armed':''}" data-act="del-song" style="margin-left:auto">${S.armed==='del-song'?'Tap again to delete':'Delete song'}</button>`}
  </div>
  <datalist id="keys">${KEYS.map(k=>`<option value="${k}">`).join('')}</datalist>
  <datalist id="secnames">${SECTION_PRESETS.map(k=>`<option value="${k}">`).join('')}</datalist>`;
}

// ---------- sets ----------
// ---- Paste a setlist ----
const normT=x=>String(x||'').toLowerCase().replace(/[’'`]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').replace(/\bthe\b/g,' ').replace(/\s+/g,' ').trim();
function matchLine(line){
  const l=String(line).replace(/[*_`#>]/g,'').replace(/^\s*(\d+\s*[.):-]|[-•–·])\s*/,'').trim();
  const nl=normT(l);if(!nl)return null;
  const songs=S.songs.map(s=>({s,t:normT(s.title),a:normT(s.artist)})).filter(x=>x.t);
  const exact=songs.find(x=>x.t===nl||nl===x.t+' '+x.a||nl===x.a+' '+x.t);if(exact)return exact.s;
  const pad=' '+nl+' ';
  const cands=songs.map(x=>({x,pos:pad.indexOf(' '+x.t+' ')})).filter(c=>c.pos>=0);
  if(cands.length>=3)return null; // a line naming lots of songs (e.g. a list of spares) is skipped
  if(cands.length){
    cands.sort((a,b)=>((b.x.a&&pad.includes(' '+b.x.a+' '))-(a.x.a&&pad.includes(' '+a.x.a+' ')))||(a.pos-b.pos)||(b.x.t.length-a.x.t.length));
    return cands[0].x.s;
  }
  // loose match on the part before any brackets or dash
  const head=normT(l.split(/\s[(\[]|\s[-–]\s|\s\/\s/)[0]);const ht=new Set(head.split(' ').filter(Boolean));
  let best=null,bs=0;
  songs.forEach(x=>{const tt=x.t.split(' ');const inter=tt.filter(w=>ht.has(w)).length;const sc=inter/Math.max(tt.length,ht.size);if(sc>bs){bs=sc;best=x.s;}});
  return bs>=0.6?best:null;
}
function parsePaste(text){
  const found=[],skipped=[],seen=new Set();
  String(text||'').split(/\r?\n/).forEach(line=>{
    if(!line.trim())return;
    const s=matchLine(line);
    if(s&&!seen.has(s.id)){seen.add(s.id);found.push({s,line});}
    else if(!s)skipped.push(line.trim());
  });
  return {found,skipped};
}
function pastePreview(){
  const {found,skipped}=parsePaste(S.paste.text);
  if(!S.paste.text.trim())return '<div class="sub" style="margin-top:10px">Matched songs will appear here as you paste.</div>';
  return `<div class="sub" style="margin:12px 0 6px;color:var(--accent);font-weight:600">${found.length} song${found.length===1?'':'s'} matched</div>
  ${found.map((f,i)=>`<div class="setrow" style="grid-template-columns:36px 1fr"><div class="num">${i+1}</div><div><div style="font-weight:600">${starMark(f.s)}${esc(f.s.title)}</div><div class="sub">${esc(infoLine(f.s))}</div></div></div>`).join('')}
  ${skipped.length?`<div class="sub" style="margin-top:12px">Lines skipped (no matching song): ${skipped.map(x=>`<span class="pill" style="margin:2px">${esc(x.replace(/[*_`#]/g,'').slice(0,50))}</span>`).join(' ')}</div>`:''}`;
}
function pasteView(){
  const n=parsePaste(S.paste.text).found.length;
  return `<h1 class="h-title" style="font-size:24px;margin-bottom:6px">Paste a setlist</h1>
  <p class="sub" style="margin-top:0">Paste a list of songs, one per line. Numbers, artists and notes are fine: the app matches each line to a song in your songbook.</p>
  <div class="row" style="align-items:end;flex-wrap:nowrap;margin-bottom:10px"><div style="flex:1"><label>Set name</label><input id="paste-name" value="${esc(S.paste.name)}" placeholder="e.g. Après ski, 1h30"></div>
  <button class="primary" data-act="paste-create" id="paste-create" ${n?'':'disabled'} style="white-space:nowrap">Create set (${n})</button><button data-act="paste-cancel">Cancel</button></div>
  <label>Songs</label><textarea id="paste-text" rows="10" placeholder="1. Better Together\n2. Real Love Baby\n3. Waiting In Vain\n…" style="min-height:180px">${esc(S.paste.text)}</textarea>
  <div id="paste-preview">${pastePreview()}</div>`;
}
function setDetail(){
  if(S.paste)return pasteView();
  const set=setById(S.selSet);
  if(!set)return `<div class="empty"><h2>${S.sets.length?'Pick a setlist':'No setlists yet'}</h2>Build a set for each gig, then play it in gig view.<br>Capo changes between songs are flagged as you build.</div>`;
  const ids=(set.songIds||[]).filter(songById);
  const q=S.setQ.toLowerCase();
  const results=sortedSongs().filter(inCat).filter(s=>!q||(s.title||'').toLowerCase().includes(q)||(s.artist||'').toLowerCase().includes(q));
  let rows='';
  ids.forEach((id,i)=>{
    const s=songById(id);
    if(i>0){const w=changeWarnings(songById(ids[i-1]),s);if(w.length)rows+=`<div class="change">${w.map(x=>`<span class="warn">${esc(x)}</span>`).join('')}</div>`;}
    rows+=`<div class="setrow"><div class="num">${i+1}</div><div style="min-width:0"><div style="font-weight:600">${starMark(s)}${esc(s.title)}</div><div class="sub">${esc([infoLine(s),+s.capo?'Capo '+s.capo:''].filter(Boolean).join(' · '))}</div></div>
    <button data-act="set-up" data-i="${i}" ${i?'':'disabled'} aria-label="Move up">↑</button><button data-act="set-down" data-i="${i}" ${i<ids.length-1?'':'disabled'} aria-label="Move down">↓</button><button class="danger" data-act="set-rm" data-i="${i}" aria-label="Remove">✕</button></div>`;
  });
  return `<div class="setgrid">
  <div class="setcol">
    <div class="row" style="align-items:end;margin-bottom:14px;flex-wrap:nowrap">
      <div style="flex:1;min-width:0"><label>Set name</label><input id="set-name" value="${esc(set.name||'')}" placeholder="e.g. Hotel Alpina, night 1"></div>
      <button class="primary" data-act="gig-set" ${ids.length?'':'disabled'} style="white-space:nowrap">Play set ▸</button>
    </div>
    ${rows||'<div class="sub" style="margin-bottom:12px">No songs in this set yet. Tap songs in your songbook to add them.</div>'}
    <div class="toolbar" style="margin-top:22px"><button data-act="set-dup">Duplicate set</button><button class="danger ${S.armed==='del-set'?'armed':''}" data-act="del-set">${S.armed==='del-set'?'Tap again to delete':'Delete set'}</button></div>
  </div>
  <div class="libcol">
    <label>Add songs <span style="text-transform:none;letter-spacing:0;font-weight:400">(tap to add)</span></label>
    ${sortBar()}${catBar()}${leadBar()}
    <input id="set-q" placeholder="Search ${S.songs.length} song${S.songs.length===1?'':'s'}" value="${esc(S.setQ)}">
    <div class="search-results lib-list">${results.length?results.map(s=>{const inSet=ids.includes(s.id);return `<div class="item ${inSet?'in':''}" data-act="set-add" data-id="${s.id}">${starBtn(s)}<div class="grow"><div class="t">${esc(s.title)}</div><div class="a">${esc(infoLine(s))}</div></div>${inSet?'<span class="pill">✓ in set</span>':'<span class="pill add">+ add</span>'}</div>`;}).join(''):`<div class="empty" style="margin:30px 0">${S.songs.length?'No matches':'No songs yet'}</div>`}</div>
  </div>
  </div>`;
}

// ---- Import songs ----
function parseCsvLine(line){const out=[];let cur='',q=false;for(let i=0;i<line.length;i++){const c=line[i];
  if(q){if(c==='"'){if(line[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=c;}
  else if(c==='"')q=true;else if(c===','){out.push(cur);cur='';}else cur+=c;}
  out.push(cur);return out.map(x=>x.trim());}
function parseImport(text){
  const lines=String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());
  // find a header row like "Artist,Song Title" to know which column is which
  let start=0,ai=-1,ti=-1;
  for(let i=0;i<Math.min(lines.length,10);i++){const c=parseCsvLine(lines[i]).map(x=>x.toLowerCase());
    const a=c.findIndex(x=>/^artist/.test(x)),t=c.findIndex(x=>/^(song|title|track)/.test(x));
    if(a>=0&&t>=0){ai=a;ti=t;start=i+1;break;}}
  const have=new Set(S.songs.map(s=>normT(s.title)+'|'+normT(s.artist)));
  const out=[],dupes=[],seen=new Set();
  lines.slice(start).forEach(l=>{
    let title='',artist='';
    if(ai>=0){const c=parseCsvLine(l);title=c[ti]||'';artist=c[ai]||'';}
    else if(l.includes(' - ')){const k=l.indexOf(' - ');title=l.slice(0,k);artist=l.slice(k+3);}
    else if(l.includes(',')){const c=parseCsvLine(l);title=c[0]||'';artist=c[1]||'';}
    else title=l;
    if((S.imp||{}).swap)[title,artist]=[artist,title];
    title=title.replace(/^\s*\d+[.)]\s*/,'').trim();artist=artist.trim();
    if(!title)return;
    const key=normT(title)+'|'+normT(artist);
    if(have.has(key)||seen.has(key)){dupes.push(title);return;}
    seen.add(key);out.push({title,artist});
  });
  return {songs:out,dupes};
}
function importView(){
  const im=S.imp||{text:''};
  if(im.running)return `<button disabled>Adding ${im.done} of ${im.total}…</button>`;
  const r=im.text?parseImport(im.text):null;
  return `<div class="row" style="gap:8px;margin-bottom:8px"><label class="filebtn">Choose CSV file<input type="file" id="imp-file" accept=".csv,.txt,text/csv,text/plain" hidden></label><span class="sub">${im.file?esc(im.file):''}</span></div>
  <textarea id="imp-text" rows="5" placeholder="…or paste here, one song per line">${esc(im.text||'')}</textarea>
  <div id="imp-preview">${impPreview(r)}</div>`;
}
function impPreview(r){
  if(!r)return '';
  const f=r.songs[0];
  return `${f?`<div class="notes" style="margin-top:8px;padding:10px 14px"><span class="sub">First song will be:</span> <b>Song:</b> ${esc(f.title)} &nbsp;·&nbsp; <b>Artist:</b> ${esc(f.artist||'–')} <button class="chip" data-act="imp-swap" style="margin-left:8px">⇄ Swap song and artist</button></div>`:''}
  <div class="row" style="margin-top:8px;gap:10px"><button class="primary" data-act="imp-go" ${r.songs.length?'':'disabled'}>Import ${r.songs.length} song${r.songs.length===1?'':'s'}</button>
  <span class="sub">${r.songs.slice(0,3).map(s=>esc(s.title)+(s.artist?' ('+esc(s.artist)+')':'')).join(', ')}${r.songs.length>3?'…':''}${r.dupes.length?` · ${r.dupes.length} already in the songbook, skipped`:''}</span></div>`;
}
async function runImport(){
  const r=parseImport((S.imp||{}).text);if(!r.songs.length)return;
  S.imp={...S.imp,running:true,done:0,total:r.songs.length};renderPane();
  const base=Date.now();
  for(let i=0;i<r.songs.length;i++){
    const s=r.songs[i];
    await saveSongDoc({id:newId('songs'),title:s.title,artist:s.artist,capo:0,bpm:'',cats:[],sections:[],lyrics:'',notes:'',createdAt:base+i});
    S.imp.done=i+1;if(i%10===0&&S.view==='settings')renderPane();
    if(i%25===24)await new Promise(z=>setTimeout(z,200));
  }
  const n=r.songs.length;S.imp=null;if(S.view==='settings')renderPane();toast(`Imported ${n} songs`);
}

// ---------- settings ----------
function settingsView(){
  const cats=S.catDraft||sortCats(S.cats);
  return `<div style="max-width:720px">
  <h1 class="h-title" style="font-size:24px">Categories</h1>
  <p class="sub">Make your own categories, like the sections of your repertoire. Each song can be in as many as you like, and you can filter the song list and setlist builder by them.</p>
  ${cats.map((c,i)=>`<div class="secedit bankrow" style="grid-template-columns:1fr auto"><input data-cat-i="${i}" value="${esc(c.name)}" placeholder="Category name"><div class="iconbtns"><button class="danger" data-act="cat-del" data-i="${i}" aria-label="Remove">✕</button></div></div>`).join('')}
  <div class="toolbar"><button data-act="cat-add">+ Add category</button><button class="primary" data-act="cat-save" ${S.catDraft?'':'disabled'}>Save categories</button></div>
  <h1 class="h-title" style="font-size:24px;margin-top:34px">This device</h1>
  <p class="sub">What's mostly played on this device? On <b>Keys</b>, chords show at real pitch and capo details are hidden. For songs with a capo, a <b>Guitar shapes</b> button in gig view switches to the guitar chords for that song. On <b>Guitar</b>, chords always show as the shapes you play with the capo on. Each device remembers its own choice.</p>
  <div class="row" style="gap:8px"><button class="${INST==='piano'?'primary':''}" data-act="inst" data-v="piano">Keys</button><button class="${INST==='guitar'?'primary':''}" data-act="inst" data-v="guitar">Guitar</button></div>
  <h1 class="h-title" style="font-size:24px;margin-top:34px">Font</h1>
  <p class="sub">Pick the lettering for the whole app, chords included. Each device keeps its own choice, and every font works offline.</p>
  <div class="fontgrid">${FONTS.map(f=>`<button class="fontpick ${FONT===f.id?'on':''}" data-act="font" data-v="${f.id}" style="font-family:${fontStack(f)||'-apple-system,system-ui,sans-serif'}"><span class="fp-n">${esc(f.name)}</span><span class="fp-c">Am | F | C | G</span></button>`).join('')}</div>
  <h1 class="h-title" style="font-size:24px;margin-top:34px">Colours</h1>
  <p class="sub">Tap a colour to change it. Changes show straight away and each device keeps its own.</p>
  <div class="colgrid">${COLOUR_SLOTS.map(c=>`<div class="colrow"><input type="color" data-col="${c.id}" value="${colourOf(c.id)}" aria-label="${esc(c.name)}"><span class="col-n" style="color:${colourOf(c.id)}">${esc(c.name)}</span>${isCustom(c.id)?`<button class="ghost col-r" data-act="col-reset" data-v="${c.id}">Reset</button>`:''}</div>`).join('')}</div>
  ${anyCustom()?`<div class="toolbar"><button data-act="col-reset-all">Back to The X&amp;Y colours</button></div>`:''}
  <h1 class="h-title" style="font-size:24px;margin-top:34px">Gear</h1>
  <p class="sub">List the kit that changes from song to song, like Looper, Drum machine, Synth or Keys sound. Each song gets a box for each one, and gig view shows them and warns when the next song needs a change.</p>
  ${(S.gearDraft||S.gear).map((g,i)=>`<div class="secedit bankrow" style="grid-template-columns:1fr auto"><input data-gear-i="${i}" value="${esc(g.name)}" placeholder="e.g. Looper preset"><div class="iconbtns"><button class="danger" data-act="gear-del" data-i="${i}" aria-label="Remove">✕</button></div></div>`).join('')}
  <div class="toolbar"><button data-act="gear-add">+ Add gear</button>${(S.gearDraft||S.gear).length?'':'<button data-act="gear-defaults">Start with Looper, Drum machine, Synth, Keys sound</button>'}<button class="primary" data-act="gear-save" ${S.gearDraft?'':'disabled'}>Save gear</button></div>
  <h1 class="h-title" style="font-size:24px;margin-top:34px">Import songs</h1>
  <p class="sub">Add lots of songs at once. Choose a spreadsheet saved as CSV with Artist and Song columns, or paste a list with one song per line (e.g. "Dreams - Fleetwood Mac"). Songs already in the songbook are skipped.</p>
  ${importView()}
  <h1 class="h-title" style="font-size:24px;margin-top:34px">BPMs</h1>
  <p class="sub">Looks up the original BPM online for every song that doesn't have one yet. Songs where you've already typed a BPM are never changed.</p>
  ${(()=>{const missing=S.songs.filter(s=>!s.bpm).length,j=S.bpmJob;
    if(j&&j.running)return `<button disabled>Looking up ${j.done+1} of ${j.total}…</button>`;
    return `<div class="row"><button data-act="bpm-fill" ${missing?'':'disabled'}>${missing?`Fill in ${missing} missing BPM${missing===1?'':'s'}`:'Every song has a BPM'}</button>${j&&j.total?`<span class="sub">Last run: found ${j.found} of ${j.total}${j.notFound.length?`. Not found: ${esc(j.notFound.join(', '))}`:''}</span>`:''}</div>`;})()}
  <h1 class="h-title" style="font-size:24px;margin-top:34px">Backup</h1>
  <p class="sub">Copies every song and setlist as text you can paste into a note or email to keep safe.</p>
  <button data-act="backup">Copy backup</button>
  <h1 class="h-title" style="font-size:24px;margin-top:34px">At gigs</h1>
  <p class="sub" style="line-height:1.6">Everything is stored on this device, so the app opens and works with no signal. Changes made offline sync next time you're online. The screen stays awake while gig view is open. On a phone, turn it sideways in gig view to see chords and lyrics side by side. In gig view, swipe or use the Prev and Next buttons to move between songs. A Bluetooth page-turner pedal works too.</p>
  <p class="sub" style="line-height:1.6"><b>Android phone:</b> open the app in Chrome, tap the ⋮ menu, then <b>Add to Home screen</b> (or <b>Install app</b>). It then opens full screen like a normal app. <b>iPad or iPhone:</b> in Safari tap Share, then <b>Add to Home Screen</b>.</p>
  <h1 class="h-title" style="font-size:24px;margin-top:34px">Account</h1>
  <p class="sub">Signed in as ${esc(S.account)}</p>
  <div class="toolbar"><button data-act="update-app">Check for app update</button><button class="danger ${S.armed==='signout'?'armed':''}" data-act="signout">${S.armed==='signout'?'Tap again to sign out':'Sign out'}</button></div>
  <p class="sub">Only sign out with signal: you'll need it to sign back in.</p>
  </div>`;
}

// ---------- gig mode ----------
function openGig(ids,idx,name){S.gig={ids,idx,name};S.jump=false;$('#gig').classList.remove('hidden');renderGig();try{navigator.wakeLock&&navigator.wakeLock.request('screen').then(l=>{S.wake=l;}).catch(()=>{});}catch(e){}}
function closeGig(){S.gig=null;$('#gig').classList.add('hidden');try{S.wake&&S.wake.release();}catch(e){}S.wake=null;renderAll();}
function gigMove(d){if(!S.gig)return;const n=S.gig.idx+d;if(n<0||n>=S.gig.ids.length)return;S.gig.idx=n;S.jump=false;renderGig();$('#gig .g-main')&&($('#gig .g-main').scrollTop=0);}
function fitGig(){
  const col=$('#gig .g-chords'),secs=$('#gig .g-secs'),lyr=$('#gig .g-lyrics');
  const probe=col||lyr;if(!probe)return;
  const fitsPage=getComputedStyle(probe).overflowY!=='visible'; // on phones the page scrolls instead
  if(col&&secs){
    const setC=v=>secs.style.setProperty('--cf',v+'px'),setK=v=>col.style.setProperty('--k',v);
    const setCols=n=>secs.style.gridTemplateColumns=`repeat(${n},minmax(0,1fr))`;
    const over=()=>col.scrollHeight>col.clientHeight+1;
    // at least the first 4 bars of every line should sit on one row
    const wraps=()=>[...secs.querySelectorAll('.cl')].some(c=>{const b=c.querySelectorAll('.bar,.ch1');if(b.length<2)return c.scrollWidth>c.clientWidth+1;const last=b[Math.min(3,b.length-1)];return last.offsetTop>b[0].offsetTop+2||c.scrollWidth>c.clientWidth+1;});
    const run=cols=>{
      setCols(cols);let size=fitsPage?80:52,k=1;setC(size);setK(k);
      while(size>14&&((fitsPage&&over())||(size>18&&wraps()))){size-=size>40?4:2;setC(size);}
      while(fitsPage&&over()&&k>0.5){k=Math.round((k-0.05)*100)/100;setK(k);}
      while(fitsPage&&over()&&size>9){size-=1;setC(size);}
      return {cols,size,k};
    };
    const n=secs.children.length;let best=run(1);
    if(fitsPage)for(const cols of [2,3]){if(n<cols*2)break;const r=run(cols);if(r.size*r.k>=best.size*best.k*1.2)best=r;}
    run(best.cols);
  }
  if(lyr){
    const txt=lyr.querySelector('.lyr-text');
    const over=()=>lyr.scrollHeight>lyr.clientHeight+1||txt.scrollWidth>txt.clientWidth+1;
    const run=cols=>{txt.style.columnCount=cols;let f=fitsPage?34:22;txt.style.fontSize=f+'px';while(fitsPage&&over()&&f>9){f-=f>20?2:1;txt.style.fontSize=f+'px';}return {cols,f};};
    let best=run(1);
    if(fitsPage){const r=run(2);if(r.f>=best.f*1.2)best=r;}
    run(best.cols);
  }
}
window.addEventListener('resize',()=>{if(S.gig)fitGig();});
try{document.fonts.addEventListener('loadingdone',()=>{if(S.gig)fitGig();});}catch(e){}
let flashOn=true;try{flashOn=localStorage.getItem('sb-flash')!=='off';}catch(e){}
function bpmChip(song){
  const bpm=+song.bpm||0,on=flashOn&&bpm>=30&&bpm<=300;
  return `<span class="gi bpmtile ${on?'flash':''}" data-act="flash-toggle" title="Tap to turn the flash ${flashOn?'off':'on'}" style="--beat:${bpm?(60/bpm).toFixed(4):1}s;cursor:pointer"><span class="k">BPM <span class="beatdot"></span></span>${esc(song.bpm)}</span>`;
}
function renderGig(){
  const G=$('#gig');const g=S.gig;
  g.ids=g.ids.filter(songById);
  if(!g.ids.length){closeGig();return;}
  g.idx=Math.min(g.idx,g.ids.length-1);
  const song=songById(g.ids[g.idx]),next=songById(g.ids[g.idx+1]),a=arr(song);
  const secs=song.sections||[];
  const opts=a.changed?capoOptions(song,a.t).slice(0,4).sort((x,y)=>x.capo-y.capo):[];
  const w=next?changeWarnings(song,next):[];
  const hasC=secs.some(x=>String(x.chords||'').trim()),hasL=!!String(song.lyrics||'').trim();
  G.innerHTML=`<div class="g-top">
    <button data-act="gig-exit">✕ Exit</button>
    <button class="g-pos" data-act="gig-jump">${g.idx+1} / ${g.ids.length}${g.name?' · '+esc(g.name):''} ▾</button>
    <div class="g-info"><span class="gi"><span class="k">Key</span>${esc(a.key||'–')}${!isPiano()&&a.key&&a.capo?`<span class="shp">${esc(transposeKey(a.key,-a.capo))} shapes</span>`:''}</span>${isPiano()?'':`<span class="gi capo"><span class="k">Capo</span>${a.capo?a.capo:'None'}</span>`}${song.bpm?bpmChip(song):''}${song.lead?`<span class="gi ${singerCls(song.lead)}"><span class="k">Lead</span><span class="sing">${esc(song.lead)}</span></span>`:''}</div>
    ${transposeBar(song,true)}
  </div>
  <div class="g-body">
    <div class="g-head"><h1 class="g-title">${starMark(song)}${esc(song.title)}</h1><div class="g-artist">${esc(song.artist||'')}</div>
      ${S.gear.some(g=>gearVal(song,g))?`<div class="g-gear">${S.gear.filter(g=>gearVal(song,g)).map(g=>`<span class="gearchip"><span class="k">${esc(g.name)}</span>${esc(gearVal(song,g))}</span>`).join('')}</div>`:''}
      ${!isPiano()&&opts.length?`<div class="alts" style="margin-left:auto"><span class="lbl">Or move the capo:</span>${opts.map(o=>`<button class="chip ${o.capo===a.capo?'on':''}" data-act="tr-capo" data-id="${song.id}" data-c="${o.capo}">${o.capo?'Capo '+o.capo:'No capo'}</button>`).join('')}</div>`:''}
      ${!isPiano()&&S.mode==='concert'?'<span class="warn" style="margin-left:auto">Concert pitch, not shapes</span>':''}</div>
    <div class="g-cols ${(hasC||!hasL)&&hasL?'two':''}">
      ${hasC||!hasL?`<div class="g-chords">
        <div class="g-secs">${secs.map(sec=>`<div class="sec"><div class="n">${esc(sec.name||'Section')}</div><div class="c">${chordHtml(sectionChords(song,sec,a))}</div></div>`).join('')}</div>
        ${song.notes?`<div class="notes g-notes">${esc(song.notes)}</div>`:''}
      </div>`:''}
      ${hasL?`<div class="g-lyrics"><div class="lyr-text">${lyricsHtml(song)}</div>${!hasC&&song.notes?`<div class="notes g-notes">${esc(song.notes)}</div>`:''}</div>`:''}
    </div>
  </div>
  <div class="g-bottom">
    <button data-act="gig-prev" ${g.idx?'':'disabled'}>‹ Prev</button>
    <div class="g-next">${next?`<div class="lab">Next</div><div class="nt">${esc(next.title)}</div>${w.length?`<div class="row">${w.map(x=>`<span class="warn">${esc(x)}</span>`).join('')}</div>`:''}`:'<div class="lab">End of set</div>'}</div>
    <button data-act="gig-next" class="${next?'primary':''}" ${next?'':'disabled'}>Next ›</button>
  </div>
  ${S.jump?`<div class="jump">${g.ids.map((id,i)=>{const s=songById(id);return `<div class="item ${i===g.idx?'sel':''}" data-act="gig-goto" data-i="${i}"><span class="pill">${i+1}</span><div class="grow"><div class="t">${esc(s.title)}</div><div class="a">${esc(s.artist||'')}</div></div>${+arr(s).capo?`<span class="pill capo">C${arr(s).capo}</span>`:''}</div>`;}).join('')}</div>`:''}`;
  requestAnimationFrame(fitGig);
}

// ---------- events ----------
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]');if(!el||el.tagName==='SELECT')return;
  const act=el.dataset.act,id=el.dataset.id,i=+el.dataset.i;
  const s=S.editing;
  switch(act){
    case 'star':{const song=songById(id);if(!song)break;const on=!song.starred;
      saveSongDoc({...clean(song),starred:on});toast(on?'Starred':'Unstarred');break;}
    case 'sort':S.sort=el.dataset.s;renderList();if(S.view==='sets')renderPane();break;
    case 'back':if(S.view==='songs'){S.editing=null;S.selSong=null;}else{S.selSet=null;S.paste=null;}S.armed=null;renderAll();window.scrollTo(0,0);break;
    case 'view':S.view=el.dataset.view;S.editing=null;S.catDraft=null;S.gearDraft=null;renderAll();break;
    case 'pick-song':if(S.editing&&!confirmLeave())return;S.editing=null;S.selSong=id;S.armed=null;renderAll();break;
    case 'new-song':S.view='songs';S.editing=blankSong();renderAll();setTimeout(()=>{const t=$('[data-f=title]');t&&t.focus();},30);break;
    case 'edit-song':{S.editing=clean(songById(S.selSong));const e=S.editing;e.sections=e.sections||[];e.lyricSecs=(e.lyricSecs||[]).length?e.lyricSecs:lyricsToSecs(e.lyrics||'');
      e.keySound=e.keyOv&&e.keyOv.idx!=null?mod12(e.keyOv.idx+(+e.capo||0))+'|'+(e.keyOv.minor?1:0):'';renderPane();break;}
    case 'cancel-edit':S.editing=null;S.armed=null;renderPane();break;
    case 'save-song':{
      if(!s.title.trim()){toast('Give the song a name first');return;}
      {const cur=songById(s.id);if(cur)s.starred=!!cur.starred;}
      s.lyricSecs=(s.lyricSecs||[]).filter(x=>String(x.name||'').trim()||String(x.text||'').trim());s.lyrics=secsToLyrics(s.lyricSecs);s.lyricSecs=s.lyricSecs.map(x=>({name:String(x.name||''),who:x.who||'',text:String(x.text||'')}));
      s.gearVals=Object.fromEntries(Object.entries(s.gearVals||{}).map(([k,v])=>[k,String(v).trim()]).filter(([k,v])=>v&&S.gear.some(g=>g.id===k)));
      s.title=s.title.trim();s.cats=(s.cats||[]).filter(c=>S.cats.some(x=>x.id===c));s.artist=(s.artist||'').trim();s.capo=+s.capo||0;
      s.bpm=String(s.bpm||'').replace(/[^\d.]/g,'');delete s.guitar;delete s.key;
      if(s.keySound){const [ki,km]=s.keySound.split('|');s.keyOv={idx:mod12(+ki-s.capo),minor:km==='1'};}else delete s.keyOv;
      delete s.keySound;s.sections=s.sections.filter(x=>(x.name||'').trim()||(x.chords||'').trim()).map(x=>({name:x.name||'',chords:x.chords||''}));
      const copy=clean(s);
      saveSongDoc(copy).then(ok=>{if(ok){S.selSong=copy.id;S.editing=null;toast('Saved');renderAll();}});
      break;}
    case 'del-song':if(arm('del-song')){const sid=s.id;write('songs/'+sid,()=>db.collection('songs').doc(sid).delete()).then(ok=>{if(ok){S.editing=null;S.selSong=null;toast('Song deleted');renderAll();}});}break;
    case 'sec-add':s.sections.push({name:el.dataset.n,chords:''});renderPane();setTimeout(()=>{const inp=document.querySelectorAll(el.dataset.n?'.ch':'[data-k=name]');inp.length&&inp[inp.length-1].focus();},30);break;
    case 'sec-del':s.sections.splice(i,1);renderPane();break;
    case 'sec-up':[s.sections[i-1],s.sections[i]]=[s.sections[i],s.sections[i-1]];renderPane();break;
    case 'sec-down':[s.sections[i+1],s.sections[i]]=[s.sections[i],s.sections[i+1]];renderPane();break;
    case 'tr':{const st={...trState(id)};st.t=Math.max(-11,Math.min(11,st.t+ +el.dataset.d));st.capo=null;S.tr[id]=st;rerender();break;}
    case 'tr-reset':delete S.tr[id];rerender();break;
    case 'tr-capo':{const st={...trState(id)};st.capo=+el.dataset.c;S.tr[id]=st;rerender();break;}
    case 'tr-save':{
      const song=clean(songById(id)),a=arr(song),names=shapeNames(song,a);
      delete song.key;if(song.keyOv)song.keyOv={...song.keyOv,idx:mod12(song.keyOv.idx+a.shift)};song.capo=a.capo;song.sections=(song.sections||[]).map(x=>({...x,chords:transposeLine(x.chords,a.shift,names)}));
      delete S.tr[id]; // clear the temporary transpose first so the new chords aren't shifted twice
      saveSongDoc(song).then(ok=>{if(ok)toast('Saved in '+(a.key||'the new key'));rerender();});break;}
    case 'mode':S.mode=S.mode==='shapes'?'concert':'shapes';rerender();break;
    case 'gig-song':openGig(sortedSongs().map(x=>x.id),sortedSongs().findIndex(x=>x.id===id),'All songs');break;
    case 'gig-set':{const set=setById(S.selSet);openGig((set.songIds||[]).filter(songById),0,set.name);break;}
    case 'flash-toggle':flashOn=!flashOn;try{localStorage.setItem('sb-flash',flashOn?'on':'off');}catch(e){}renderGig();toast(flashOn?'Tempo flash on':'Tempo flash off');break;
    case 'gig-exit':closeGig();break;
    case 'gig-next':gigMove(1);break;
    case 'gig-prev':gigMove(-1);break;
    case 'gig-jump':S.jump=!S.jump;renderGig();break;
    case 'gig-goto':S.gig.idx=i;S.jump=false;renderGig();break;
    case 'new-set':{S.paste=null;const set={id:newId('sets'),name:'New set',songIds:[]};S.view='sets';S.selSet=set.id;saveSetDoc(set).then(()=>{renderAll();const n=$('#set-name');n&&(n.focus(),n.select());});break;}
    case 'paste-open':S.view='sets';S.paste={text:'',name:''};S.selSet=null;renderAll();setTimeout(()=>{const t=$('#paste-text');t&&t.focus();},30);break;
    case 'paste-cancel':S.paste=null;renderAll();break;
    case 'paste-create':{const {found}=parsePaste(S.paste.text);if(!found.length)break;
      const set={id:newId('sets'),name:S.paste.name.trim()||'Pasted set',songIds:found.map(f=>f.s.id)};
      S.paste=null;S.selSet=set.id;saveSetDoc(set).then(()=>{toast(`Set created with ${set.songIds.length} songs`);renderAll();});break;}
    case 'pick-set':S.paste=null;S.selSet=id;S.setQ='';S.armed=null;renderAll();break;
    case 'set-add':{const set=clean(setById(S.selSet));set.songIds=set.songIds||[];if(set.songIds.includes(id)){toast('Already in this set');return;}set.songIds.push(id);saveSetDoc(set);break;}
    case 'set-rm':case 'set-up':case 'set-down':{const set=clean(setById(S.selSet));const l=(set.songIds||[]).filter(songById);
      if(act==='set-rm')l.splice(i,1);else if(act==='set-up')[l[i-1],l[i]]=[l[i],l[i-1]];else [l[i+1],l[i]]=[l[i],l[i+1]];
      set.songIds=l;saveSetDoc(set);break;}
    case 'set-dup':{const src=clean(setById(S.selSet));const set={...src,id:newId('sets'),name:(src.name||'Set')+' (copy)'};S.selSet=set.id;saveSetDoc(set);break;}
    case 'del-set':if(arm('del-set')){const sid=S.selSet;write('sets/'+sid,()=>db.collection('sets').doc(sid).delete()).then(ok=>{if(ok){S.selSet=null;toast('Set deleted');renderAll();}});}break;
    case 'lsec-add':{if(!s)break;s.lyricSecs=s.lyricSecs||[];let name=el.dataset.n;
      if(name==='Verse'){const n=s.lyricSecs.filter(x=>/^verse\b/i.test(x.name||'')).length;name='Verse '+(n+1);}
      const last=s.lyricSecs.slice().reverse().find(x=>String(x.name||'').toLowerCase().startsWith(name.toLowerCase().replace(/ \d+$/,'')));
      s.lyricSecs.push({name,who:last?last.who||'':'',text:''});renderPane();setTimeout(()=>{const l=document.querySelectorAll(name?'.lyr-ta':'[data-lsec][data-k=name]');l.length&&l[l.length-1].focus();},30);break;}
    case 'lsec-del':s.lyricSecs.splice(i,1);renderPane();break;
    case 'lsec-up':[s.lyricSecs[i-1],s.lyricSecs[i]]=[s.lyricSecs[i],s.lyricSecs[i-1]];renderPane();break;
    case 'lsec-down':[s.lyricSecs[i+1],s.lyricSecs[i]]=[s.lyricSecs[i],s.lyricSecs[i+1]];renderPane();break;
    case 'imp-go':runImport();break;
    case 'imp-swap':S.imp={...(S.imp||{}),swap:!(S.imp||{}).swap};renderPane();break;
    case 'lead-filter':S.lead=el.dataset.l;renderList();if(S.view==='sets')renderPane();break;
    case 'shapes-toggle':SHAPES_ON=!SHAPES_ON;rerender();break;
    case 'col-reset':resetColour(el.dataset.v);renderAll();break;
    case 'col-reset-all':resetAllColours();toast('Colours reset');renderAll();break;
    case 'font':{const f=applyFont(el.dataset.v);toast(`This device now uses ${f.name}`);renderAll();break;}
    case 'inst':INST=el.dataset.v;try{localStorage.setItem('xy-inst',INST);}catch(e){}SHAPES_ON=false;toast(INST==='piano'?'This device shows keys chords':'This device shows guitar chords');renderAll();break;
    case 'gear-add':S.gearDraft=clean(S.gearDraft||S.gear);S.gearDraft.push({id:newId('sets'),name:''});renderPane();setTimeout(()=>{const l=document.querySelectorAll('[data-gear-i]');l.length&&l[l.length-1].focus();},30);break;
    case 'gear-defaults':S.gearDraft=['Looper','Drum machine','Synth','Keys sound'].map(n=>({id:newId('sets'),name:n}));renderPane();break;
    case 'gear-del':S.gearDraft=clean(S.gearDraft||S.gear);S.gearDraft.splice(i,1);renderPane();break;
    case 'gear-save':{const list=S.gearDraft.filter(g=>String(g.name||'').trim()).map(g=>({id:g.id,name:g.name.trim()}));write('config/gear',()=>db.doc('config/gear').set({list,updatedAt:Date.now()})).then(ok=>{if(ok){S.gearDraft=null;toast('Gear saved');renderPane();}});break;}
    case 'cat-filter':S.cat=el.dataset.c;renderList();if(S.view==='sets')renderPane();break;
    case 'cat-toggle':{if(!s)break;const c=el.dataset.c;s.cats=s.cats||[];s.cats=s.cats.includes(c)?s.cats.filter(x=>x!==c):[...s.cats,c];
      const on=s.cats.includes(c);el.classList.toggle('on',on);el.textContent=(on?'✓ ':'')+catName(c);break;}
    case 'cat-add':S.catDraft=clean(S.catDraft||sortCats(S.cats));S.catDraft.push({id:newId('sets'),name:''});renderPane();setTimeout(()=>{const l=document.querySelectorAll('[data-cat-i]');l.length&&l[l.length-1].focus();},30);break;
    case 'cat-del':S.catDraft=clean(S.catDraft||sortCats(S.cats));S.catDraft.splice(i,1);renderPane();break;
    case 'cat-save':{const list=sortCats(S.catDraft.filter(c=>String(c.name||'').trim()).map(c=>({id:c.id,name:c.name.trim()})));write('config/categories',()=>db.doc('config/categories').set({list,updatedAt:Date.now()})).then(ok=>{if(ok){S.catDraft=null;toast('Categories saved');renderPane();}});break;}
    case 'signout':if(arm('signout'))window.dispatchEvent(new Event('sb-signout'));break;
    case 'update-app':if(!navigator.onLine){toast('Needs a connection');break;}
      (navigator.serviceWorker&&navigator.serviceWorker.getRegistration?navigator.serviceWorker.getRegistration():Promise.resolve(null))
        .then(r=>r&&r.update()).then(()=>caches.keys()).then(ks=>Promise.all(ks.map(k=>caches.delete(k)))).then(()=>location.reload()).catch(()=>location.reload());break;
    case 'bpm-lookup':{
      if(!s.title.trim()){toast('Add the song name first');break;}
      if(!navigator.onLine){toast('Needs a connection');break;}
      el.disabled=true;el.textContent='…';
      lookupBpm(s.title,s.artist).then(r=>{
        if(!S.editing)return;
        if(r){S.editing.bpm=String(r.bpm);const inp=$('[data-f=bpm]');inp&&(inp.value=r.bpm);toast(`Found ${r.bpm} bpm (${r.title}${r.artist?' by '+r.artist:''})`);}
        else toast('Couldn\'t find a BPM for this one, type it in instead');
      }).catch(()=>toast('Couldn\'t reach the BPM lookup')).finally(()=>{el.disabled=false;el.textContent='Look up';});
      break;}
    case 'bpm-fill':fillBpms();break;
    case 'backup':{const txt=JSON.stringify({songs:S.songs,sets:S.sets,categories:S.cats,gear:S.gear},null,1);
      try{navigator.clipboard.writeText(txt).then(()=>toast('Backup copied'),()=>toast('Couldn\'t copy here'));}catch(err){toast('Couldn\'t copy here');}break;}
  }
});
// Capitalise the matched letter (same length, so the cursor stays put)
function recase(t,re){
  const v=t.value,nv=v.replace(re,(m,pre,ch)=>pre+ch.toUpperCase());
  if(nv===v)return;
  const a=t.selectionStart,b=t.selectionEnd;t.value=nv;try{t.setSelectionRange(a,b);}catch(e){}
}
// ---- BPM lookup (Deezer's public catalogue, via JSONP so it works from a plain web page) ----
function jsonp(url,timeout=9000){
  return new Promise((res,rej)=>{
    const cb='dz'+Date.now()+Math.floor(Math.random()*1e6),s=document.createElement('script');
    const done=()=>{clearTimeout(t);try{delete window[cb];}catch(e){window[cb]=undefined;}s.remove();};
    const t=setTimeout(()=>{done();rej(new Error('timeout'));},timeout);
    window[cb]=d=>{done();res(d);};
    s.onerror=()=>{done();rej(new Error('network'));};
    s.src=url+(url.includes('?')?'&':'?')+'output=jsonp&callback='+cb;
    document.head.appendChild(s);
  });
}
async function lookupBpm(title,artist){
  const tidy=x=>String(x||'').replace(/\(.*?\)|\[.*?\]/g,'').replace(/["]/g,'').trim();
  const T=tidy(title),A=tidy(artist);
  const search=q=>jsonp('https://api.deezer.com/search?limit=6&q='+encodeURIComponent(q)).then(r=>(r&&r.data)||[]);
  let list=A?await search(`artist:"${A}" track:"${T}"`):[];
  if(!list.length)list=await search(A?T+' '+A:T);
  for(const tr of list.slice(0,4)){
    const d=await jsonp('https://api.deezer.com/track/'+tr.id);
    if(d&&+d.bpm>0)return {bpm:Math.round(+d.bpm),title:d.title,artist:d.artist&&d.artist.name};
  }
  return null;
}
async function fillBpms(){
  if(!navigator.onLine){toast('Needs a connection');return;}
  const todo=sortedSongs('az').filter(s=>!s.bpm);
  S.bpmJob={running:true,done:0,total:todo.length,found:0,notFound:[]};renderPane();
  for(const song of todo){
    let r=null;try{r=await lookupBpm(song.title,song.artist);}catch(e){}
    const cur=songById(song.id);
    if(r&&cur&&!cur.bpm){S.bpmJob.found++;await saveSongDoc({...clean(cur),bpm:String(r.bpm)});}
    else if(!r)S.bpmJob.notFound.push(song.title);
    S.bpmJob.done++;if(S.view==='settings')renderPane();
    await new Promise(z=>setTimeout(z,350));
  }
  S.bpmJob.running=false;if(S.view==='settings')renderPane();
  toast(`Found ${S.bpmJob.found} of ${S.bpmJob.total} BPMs`);
}
function rerender(){if(S.gig)renderGig();if(!S.editing)renderPane();}
function confirmLeave(){toast('Save or cancel your changes first');return false;}
document.addEventListener('input',e=>{if(e.target.dataset&&e.target.dataset.col){setColour(e.target.dataset.col,e.target.value,true);const n=e.target.parentNode.querySelector('.col-n');if(n)n.style.color=e.target.value;return;}});
document.addEventListener('change',e=>{if(e.target.dataset&&e.target.dataset.col){setColour(e.target.dataset.col,e.target.value);renderAll();}});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.id==='q'){S.q=t.value;renderList();return;}
  if(t.id==='paste-text'){S.paste.text=t.value;$('#paste-preview').innerHTML=pastePreview();const n=parsePaste(t.value).found.length,b=$('#paste-create');if(b){b.disabled=!n;b.textContent=`Create set (${n})`;}return;}
  if(t.id==='paste-name'){S.paste.name=t.value;return;}
  if(t.id==='imp-text'){S.imp={...(S.imp||{}),text:t.value};$('#imp-preview').innerHTML=impPreview(t.value?parseImport(t.value):null);return;}
  if(t.id==='set-q'){S.setQ=t.value;const pos=t.selectionStart;renderPane();const n=$('#set-q');n.focus();try{n.setSelectionRange(pos,pos);}catch(err){}return;}
  if(S.editing&&(t.dataset.f==='title'||t.dataset.f==='artist'))recase(t,/(^|[\s(\-"/&])([a-z])/g);
  if(S.editing&&t.dataset.k==='chords')recase(t,/(^|[\s|/(])([a-g])/g);
  if(S.editing&&t.dataset.f){S.editing[t.dataset.f]=t.value;return;}
  if(S.editing&&t.dataset.lsec!=null){S.editing.lyricSecs[+t.dataset.lsec][t.dataset.k]=t.value;if(t.dataset.k==='who'){const row=t.closest('.secedit');row.className='secedit lyr-row '+singerCls(t.value);}if(t.tagName==='TEXTAREA')t.rows=Math.max(2,t.value.split('\n').length);return;}
  if(S.editing&&t.dataset.sec!=null){S.editing.sections[+t.dataset.sec][t.dataset.k]=t.value;if(t.tagName==='TEXTAREA')t.rows=Math.max(1,t.value.split('\n').length);return;}
  if(S.editing&&t.dataset.gear!=null){S.editing.gearVals={...(S.editing.gearVals||{}),[t.dataset.gear]:t.value};return;}
  if(t.dataset.gearI!=null){S.gearDraft=S.gearDraft||clean(S.gear);S.gearDraft[+t.dataset.gearI].name=t.value;const b=$('[data-act=gear-save]');b&&(b.disabled=false);return;}
  if(t.dataset.catI!=null){S.catDraft=S.catDraft||clean(sortCats(S.cats));S.catDraft[+t.dataset.catI].name=t.value;const b=$('[data-act=cat-save]');b&&(b.disabled=false);}
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='imp-file'&&t.files&&t.files[0]){const f=t.files[0];f.text().then(txt=>{S.imp={text:txt,file:f.name};renderPane();});return;}
  if(t.id==='set-name'){const set=clean(setById(S.selSet));if(!set)return;set.name=t.value;delete set.date;saveSetDoc(set).then(()=>renderList());}
  if(t.dataset.act==='add-to-set'&&t.value){const set=clean(setById(t.value));set.songIds=set.songIds||[];const sid=t.dataset.id;
    if(set.songIds.includes(sid)){toast('Already in '+set.name);t.value='';return;}set.songIds.push(sid);saveSetDoc(set).then(ok=>ok&&toast('Added to '+set.name));}
});
document.addEventListener('keydown',e=>{
  const t=e.target;
  if(e.key===' '&&t.classList&&t.classList.contains('ch')&&S.editing){
    const st=t.selectionStart,en=t.selectionEnd,before=t.value.slice(0,st);
    const line=before.split('\n').pop();
    if(line.trim()===''||/\|\s*$/.test(line))return; // start of a line, or already after a bar line
    e.preventDefault();
    const ins=before.endsWith(' ')?'| ':' | ';
    t.value=before+ins+t.value.slice(en);
    const pos=st+ins.length;t.setSelectionRange(pos,pos);
    S.editing.sections[+t.dataset.sec].chords=t.value;
    return;
  }
  if(!S.gig)return;
  if(['ArrowRight','ArrowDown','PageDown',' '].includes(e.key)){e.preventDefault();gigMove(1);}
  else if(['ArrowLeft','ArrowUp','PageUp'].includes(e.key)){e.preventDefault();gigMove(-1);}
  else if(e.key==='Escape'){S.jump?(S.jump=false,renderGig()):closeGig();}
});
let tx=null,ty=null;
$('#gig').addEventListener('touchstart',e=>{if(e.touches.length===1){tx=e.touches[0].clientX;ty=e.touches[0].clientY;}},{passive:true});
$('#gig').addEventListener('touchend',e=>{if(tx==null||S.jump)return;const dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;tx=null;if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.5)gigMove(dx<0?1:-1);},{passive:true});

export function startApp(adapter,account){S.account=account||'';loadCache();renderAll();initDb(adapter);}
