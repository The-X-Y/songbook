// ---- Music theory: chord transposition and capo suggestions ----
const SHARP=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const MIXED=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const NOTE_IDX={C:0,'B#':0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,Fb:4,F:5,'E#':5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11,Cb:11};
const SUFFIX_OK=/^(maj|min|dim|aug|sus|add|m|M|\d|\+|-|°|ø|\(|\)|#|b|\^|Δ)*$/;
const mod12=n=>((n%12)+12)%12;

function parseKey(k){
  const m=/^([A-G])([#b]?)(.*)$/.exec(String(k||'').trim());
  if(!m) return null;
  const rest=m[3].trim();
  const minor=/^(m(?!aj)|min|minor|-)/.test(rest);
  return {idx:NOTE_IDX[m[1]+m[2]],minor};
}
function namesForKey(k){
  const p=parseKey(k);
  if(!p) return MIXED;
  const maj=p.minor?mod12(p.idx+3):p.idx;
  if([5,10,3,8,1].includes(maj)) return FLAT;   // F Bb Eb Ab Db
  if([7,2,9,4,11,6].includes(maj)) return SHARP; // G D A E B F#
  return MIXED;                                  // C / Am
}
function transposeKey(k,n){
  const p=parseKey(k);
  if(!p) return k||'';
  const idx=mod12(p.idx+n);
  const names=namesForKey(MIXED[idx]+(p.minor?'m':''));
  // choose spelling that matches the resulting key
  let root=names[idx];
  if(p.minor){ const alt=namesForKey(root+'m'); root=alt[idx]; }
  return root+(p.minor?'m':'');
}
function parseChord(tok){
  const m=/^([A-G])([#b]?)([^\/]*)(?:\/([A-G])([#b]?))?$/.exec(tok);
  if(!m) return null;
  if(!SUFFIX_OK.test(m[3])) return null;
  return {root:NOTE_IDX[m[1]+m[2]],suffix:m[3],bass:m[4]!=null?NOTE_IDX[m[4]+(m[5]||'')]:null};
}
function transposeLine(str,n,names){
  if(!str) return '';
  if(mod12(n)===0) return str;
  return String(str).split(/(\s+|\|)/).map(tok=>{
    const c=parseChord(tok);
    if(!c) return tok;
    let out=names[mod12(c.root+n)]+c.suffix;
    if(c.bass!=null) out+='/'+names[mod12(c.bass+n)];
    return out;
  }).join('');
}
const OPEN=new Set(['C','D','E','G','A','Am','Em','Dm','A7','D7','E7','G7','C7','B7','Am7','Em7','Dm7','Cmaj7','Fmaj7','Dsus4','Dsus2','Asus4','Asus2','Esus4','Cadd9','Gsus4','E5','A5','D5','G5','Em9','Am9','Gmaj7','Amaj7','Dmaj7','Emaj7','E7sus4','A7sus4']);
const OK_BARRE=new Set(['F','Bm','B','Fm','Bm7','F#m','Cm','Gm','Bb','F7','Fadd9']);
function chordScore(name){
  const c=parseChord(name);
  if(!c) return null;
  const nm=MIXED[c.root];
  const full=nm+c.suffix;
  if(OPEN.has(full)) return 1;
  const minor=/^(m(?!aj)|min|-)/.test(c.suffix);
  const base=nm+(minor?'m':'');
  if(OPEN.has(base)) return 0.85;
  if(OK_BARRE.has(base)) return 0.45;
  return 0.1;
}
function chordTokens(song){
  const out=[];
  (song.sections||[]).forEach(s=>String(s.chords||'').split(/\s+|\|/).forEach(t=>{ if(parseChord(t)) out.push(t); }));
  return out;
}
// Shapes are written as played with song.capo. t = semitones to move the sounding key.
function capoOptions(song,t){
  const c0=+song.capo||0;
  const toks=chordTokens(song);
  const opts=[];
  for(let c=0;c<=7;c++){
    const shift=c0+t-c;
    let score=0;
    if(toks.length){
      toks.forEach(tok=>{ score+=chordScore(transposeLine(tok,shift,MIXED)); });
      score/=toks.length;
    }
    score-=c*0.012; // gently prefer lower capo positions
    if(mod12(shift)===0) score+=0.02; // and keeping the shapes you know
    opts.push({capo:c,shift,score,same:mod12(shift)===0});
  }
  opts.sort((a,b)=>(b.score-a.score)||(b.same-a.same)||(a.capo-b.capo));
  return opts;
}
// Current arrangement for a song given transient transpose state {t, capo}
function arrangement(song,st){
  const c0=+song.capo||0;
  const t=st&&st.t||0;
  const forced=st&&st.capo!=null?st.capo:null;
  const key=t?transposeKey(song.key,t):(song.key||'');
  if(!t&&forced==null) return {t:0,capo:c0,shift:0,key,changed:false};
  let capo,shift;
  if(forced!=null){capo=forced;shift=c0+t-forced;}
  else{capo=c0;shift=t;} // default: keep the capo where it is, change the chords
  return {t,capo,shift,key,changed:true};
}
function shapeNames(song,arr){
  const shapeKey=transposeKey(arr.key,-arr.capo);
  return namesForKey(shapeKey||'');
}


// ---- Key detection from the written chords (capo not included) ----
function chordQuality(suffix){
  if(/^(dim|°|ø|m7b5)/.test(suffix))return 'dim';
  if(/^(m(?!aj)|min|-)/.test(suffix))return 'min';
  return 'maj';
}
function detectKey(song){
  const chords=[];
  (song.sections||[]).forEach(s=>String(s.chords||'').split(/\s+|\|/).forEach(tok=>{const c=parseChord(tok);if(c)chords.push({root:c.root,q:chordQuality(c.suffix)});}));
  if(!chords.length)return null;
  let best=null;
  for(const minor of [false,true])for(let k=0;k<12;k++){
    const rel=minor?mod12(k+3):k,diat={};
    [[0,'maj'],[2,'min'],[4,'min'],[5,'maj'],[7,'maj'],[9,'min'],[11,'dim']].forEach(([o,q])=>diat[mod12(rel+o)]=q);
    const tq=minor?'min':'maj';
    let score=0;
    chords.forEach((c,i)=>{
      const d=diat[c.root];
      if(d===c.q)score+=1;
      else if(d)score+=0.3;
      if(!minor&&c.root===mod12(k+10)&&c.q==='maj')score+=0.5;   // flat VII, common in rock
      if(minor&&c.root===mod12(k+7)&&c.q==='maj')score+=0.8;     // major V in a minor key
      if(minor&&c.root===mod12(k+2)&&c.q==='min')score+=0.7;     // minor ii (dorian), e.g. Billie Jean
      if(c.root===k&&c.q===tq)score+=0.5+(i===0?1.5:0)+(i===chords.length-1?1.5:0);
    });
    if(!best||score>best.score+1e-9)best={idx:k,minor,score};
  }
  return {idx:best.idx,minor:best.minor};
}
function keyName(idx,minor){
  idx=mod12(idx);
  const maj=minor?mod12(idx+3):idx;
  const names=[5,10,3,8,1].includes(maj)?FLAT:([7,2,9,4,11,6].includes(maj)?SHARP:MIXED);
  return names[idx]+(minor?'m':'');
}
export {transposeKey,transposeLine,capoOptions,arrangement,shapeNames,namesForKey,detectKey,keyName,parseKey,mod12};
