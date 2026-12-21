
"use strict";
/* ================= constants ================= */
const CFG=window.SALES_DESK_CONFIG||{};
const STATUSES=[{k:'New',c:'blue'},{k:'No Answer',c:''},{k:'Not Available',c:''},{k:'Call Later',c:'amber'},{k:'Send Details WP',c:'teal'},{k:'Possible Lead',c:'violet'},{k:'Not Interested',c:'red'},{k:'Reserved',c:'green'}];
const ST=Object.fromEntries(STATUSES.map(s=>[s.k,s]));
const NO_REACH=['No Answer','Not Available'];
const QUAL_DEFAULT={'Call Later':true,'Send Details WP':true,'Possible Lead':true,'Reserved':true,'Not Interested':false};
const GROUPS=[['round','Round'],['station','Sales Station'],['interested','Interested'],['reserved','Reserved']];
const GR=Object.fromEntries(GROUPS);
const LOST=['Wants a different course','Price is too high','Timing isn\'t right now','Place is too far','Already took a similar course','Just browsing / no real need','Other'];
const GOVS=['Cairo','Giza','Alexandria','Qalyubia','Dakahlia','Sharqia','Gharbia','Monufia','Beheira','Kafr El Sheikh','Damietta','Port Said','Ismailia','Suez','Faiyum','Beni Suef','Minya','Asyut','Sohag','Qena','Luxor','Aswan','Red Sea','New Valley','Matrouh','North Sinai','South Sinai','Outside Egypt'];
const GOV_AR={'القاهرة':'Cairo','القاهره':'Cairo','الجيزة':'Giza','الجيزه':'Giza','الإسكندرية':'Alexandria','الاسكندرية':'Alexandria','اسكندرية':'Alexandria','القليوبية':'Qalyubia','الدقهلية':'Dakahlia','الدقهليه':'Dakahlia','الشرقية':'Sharqia','الغربية':'Gharbia','المنوفية':'Monufia','البحيرة':'Beheira','كفر الشيخ':'Kafr El Sheikh','دمياط':'Damietta','بورسعيد':'Port Said','الإسماعيلية':'Ismailia','الاسماعيلية':'Ismailia','السويس':'Suez','الفيوم':'Faiyum','بني سويف':'Beni Suef','المنيا':'Minya','أسيوط':'Asyut','اسيوط':'Asyut','سوهاج':'Sohag','قنا':'Qena','الأقصر':'Luxor','الاقصر':'Luxor','أسوان':'Aswan','اسوان':'Aswan','البحر الأحمر':'Red Sea','الوادي الجديد':'New Valley','مطروح':'Matrouh','شمال سيناء':'North Sinai','جنوب سيناء':'South Sinai'};
const ROLES={admin:'Admin',tl:'Team Leader',agent:'Agent',ops:'Rounds (Operations)',mentor:'Mentor',mentor_tl:'Team Leader Mentor',finance:'Finance'};
const isMentorRole=r=>r==='mentor'||r==='mentor_tl';
/* who can get calls: agents always; team leaders and mentors only when the admin ticked "Gets calls" on their account */
const takesCalls=p=>!!p&&p.active!==false&&(p.role==='agent'||(['tl','mentor','mentor_tl'].includes(p.role)&&!!p.takes_calls));
const asAgent=()=>!!S.me&&(S.me.role==='agent'||(isMentorRole(S.me.role)&&!!S.me.takes_calls));
const RESULTS={passed:{t:'Passed',c:'green'},again:{t:'Come back again',c:'amber'},noshow:{t:'No-show',c:''},failed:{t:'Not a fit',c:'red'}};
const ISTATUS={pending:{t:'Under review',c:'amber'},accepted:{t:'Accepted',c:'green'},rejected:{t:'Rejected',c:'red'}};
const RSTATUS={Active:'green',Cancelled:'red',Refunded:'amber',Completed:'blue'};
/* the academy only takes (and refunds) money through these two */
const METHODS=['Vodafone Cash','InstaPay'];
const REFUND_METHODS=['Vodafone Cash','InstaPay'];
const REFUND_TYPES={overpaid:'Paid more than the course price',cancelled:'Cancelled: refund what they paid',other:'Other'};
const DOW=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const PAGE=50;
const PERIODS=[['today','Today'],['yesterday','Yesterday'],['7','Last 7 days'],['30','Last 30 days'],['month','This month'],['lastmonth','Last month'],['90','Last 90 days']];

/* ================= state ================= */
const S={sb:null,session:null,me:null,profiles:{},settings:{},courses:[],groups:[],view:'',period:'30',
  d:{},loading:false,f:{q:'',status:'',course:'',agent:'',platform:'',tab:'all',page:0},sel:new Set(),imp:null,
  rf:{date:'',tab:'daily'},inf:{q:'',st:''},resf:{status:'',agent:''},att:{month:''},hasAdmin:null,authMode:'login'};

/* ================= utils ================= */
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const dstr=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>dstr(new Date());
const nowISO=()=>new Date().toISOString();
const parseD=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(s,n)=>{const d=parseD(s);d.setDate(d.getDate()+n);return dstr(d)};
const startISO=s=>parseD(s).toISOString();
const endISO=s=>parseD(addDays(s,1)).toISOString();
const dayOf=iso=>dstr(new Date(iso));
const dm=s=>{if(!s)return '';const [y,m,d]=s.split('-');return (+d)+'/'+(+m)};
const fmtDay=s=>s?parseD(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:parseD(s).getFullYear()===new Date().getFullYear()?undefined:'numeric'}):'—';
const fmtTime=iso=>iso?new Date(iso).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):'';
const hhmm=iso=>{const d=new Date(iso);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const CLOSED_ST=['Reserved','Not Interested'];
/* a follow-up is due when its time has come (or, with no time, its day has come) and nobody has logged a call since it was set */
const fuDue=l=>!!l&&!CLOSED_ST.includes(l.status)&&(l.follow_up_at?new Date(l.follow_up_at)<=new Date():!!l.follow_up&&l.follow_up<=today());
const fuLabel=l=>l.follow_up_at?(dayOf(l.follow_up_at)===today()?'Today ':fmtDay(dayOf(l.follow_up_at))+' ')+fmtTime(l.follow_up_at):l.follow_up?fmtDay(l.follow_up):'';
/* Call Later / Follow-ups only count for leads given to an agent on or after this day (Settings key "fu_from").
   Leads given before it keep their status but do not show in Call later, Follow-ups or the reminders. */
const FU_FROM_DEFAULT='2026-12-07';
/* daily reports are counted (missing / late) from this day on (Settings key "reports_from") */
const REPORTS_FROM_DEFAULT='2026-12-07';
const reportsFrom=()=>setting('reports_from',REPORTS_FROM_DEFAULT);
const fuScope=q=>q.gte('assigned_at',startISO(setting('fu_from',FU_FROM_DEFAULT)));
const dueOr=()=>`follow_up_at.lte.${new Date().toISOString()},and(follow_up_at.is.null,follow_up.lte.${today()})`;
/* a small mark next to the client's name: ⏰ for call-backs, a red dot for follow-ups */
const fuMark=l=>{if(CLOSED_ST.includes(l.status)||!(l.follow_up||l.follow_up_at))return '';const due=fuDue(l),cl=l.status==='Call Later';
  if(!due&&!cl)return '';const nr=NO_REACH.includes(l.status);const tip=(cl?'Call back ':nr?'Did not answer last time. Call again — ':'Follow-up ')+fuLabel(l)+(due?' — not called yet':'');
  return `<span class="mark ${due?'due':''}" title="${esc(tip)}">${cl?'⏰ '+esc(l.follow_up_at?fmtTime(l.follow_up_at):'Call later'):nr?'↻ Call again':'● Follow-up'}</span>`};
const fmtWhen=iso=>{if(!iso)return '—';const d=dayOf(iso),t=today();if(d===t)return 'Today '+fmtTime(iso);if(d===addDays(t,-1))return 'Yesterday '+fmtTime(iso);return fmtDay(d)+' '+fmtTime(iso)};
const nf=n=>(+n||0).toLocaleString('en-US');
const egp=n=>'EGP '+nf(Math.round(+n||0));
/* transfer screenshots: kept private in Supabase storage, opened with a link that works for 10 minutes */
const PROOF_BUCKET='payment-proofs';
const proofInput=(id,label,hint)=>`<div class="field"><label for="${id}">${label||'Transfer screenshot'}</label><input type="file" class="inp" id="${id}" accept="image/*,application/pdf"><div class="hint">${hint||'Screenshot of the transfer — image or PDF, up to 10 MB'}</div></div>`;
async function uploadProof(inputId,prefix){const el=document.getElementById(inputId);const f=el&&el.files&&el.files[0];if(!f)return null;
  if(f.size>10*1024*1024)throw new Error('The screenshot is bigger than 10 MB. Send a smaller one.');
  const ext=((f.name.split('.').pop()||'').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,5))||(f.type==='application/pdf'?'pdf':'jpg');
  const path=`${prefix}/${today()}/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`;
  const {error}=await S.sb.storage.from(PROOF_BUCKET).upload(path,f,{contentType:f.type||undefined,upsert:false});if(error)throw error;return path}
async function openProof(path){const w=window.open('','_blank');const {data,error}=await S.sb.storage.from(PROOF_BUCKET).createSignedUrl(path,600);
  if(error){if(w)w.close();toast(errMsg(error));return}if(w)w.location.href=data.signedUrl;else location.href=data.signedUrl}
const proofCell=(p,t,id)=>p?`<button class="btn sm" data-act="proof-view" data-p="${esc(p)}">📎 View</button>`:id?`<button class="btn sm" data-act="proof-attach" data-t="${t}" data-id="${id}" title="Attach the transfer screenshot">+ Attach</button>`:'—';
function proofAttachModal(t,id){const back=S.modal;S.modal={type:'proof',t,id:+id,back};
  openModal(`${mhead('Attach transfer screenshot')}<div class="mb">${proofInput('pa-file')}</div><div class="mf"><button class="btn pri" data-act="proof-attach-save">Upload</button><button class="btn" data-act="close">Cancel</button></div>`)}
async function saveProofAttach(){const m=S.modal;const el=$('#pa-file');if(!el.files||!el.files[0]){toast('Choose the screenshot');return}
  const tbl={res:'reservation_payments',round:'round_payments',dep:'round_entries'}[m.t];const col=m.t==='dep'?'deposit_proof':'proof_path';
  const ok=await guard(async()=>{const p=await uploadProof('pa-file',m.t==='res'?'res':'round');const r=await Q(S.sb.from(tbl).update({[col]:p}).eq('id',m.id).select('id'));if(!r||!r.length)throw new Error('You can\'t change this payment')},'Screenshot saved ✓');
  if(!ok)return;closeModal();const b=m.back;
  if(b&&b.type==='rentry'){await refreshRoundEnts(true);entryModal(b.id)}
  else if(b&&b.type==='client')clientModal(b.id);else loadView()}
const pct=(a,b)=>b?Math.round(a*1000/b)/10+'%':'—';
const plural=(n,w)=>nf(n)+' '+w+(n===1?'':'s');
const daysBetween=(a,b)=>Math.round((parseD(b)-parseD(a))/864e5)+1;
const enDigits=s=>String(s||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
function normPhone(raw){
  if(raw==null)return null;
  let s=String(raw).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g,'');
  if(s.startsWith('00'))s=s.slice(2);
  if(s.startsWith('20')&&s.length===12)s=s.slice(2);
  else if(s.startsWith('0')&&s.length===11)s=s.slice(1);
  return /^1[0125]\d{8}$/.test(s)?'+20'+s:null;
}
// add-client accepts foreign numbers too, written with the country code (+966…, 00971…)
function ncPhone(raw){const eg=normPhone(raw);if(eg)return eg;const t=String(raw||'').trim();let s=t.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g,'');if(!(t.startsWith('+')||s.startsWith('00')))return null;s=s.replace(/^00/,'');return /^[1-9]\d{7,14}$/.test(s)&&!s.startsWith('20')?'+'+s:null}
const normGov=g=>{g=String(g||'').trim();if(!g)return '';if(GOVS.includes(g))return g;if(GOV_AR[g])return GOV_AR[g];return GOVS.find(x=>x.toLowerCase()===g.toLowerCase())||''};
const waLink=p=>'https://wa.me/'+String(p).replace(/\D/g,'');
const pill=k=>`<span class="pill ${ST[k]?ST[k].c:''}">${esc(k||'—')}</span>`;
const pname=id=>id?(S.profiles[id]?.name||'—'):'Unassigned';
const isMgr=()=>S.me&&(S.me.role==='admin'||S.me.role==='tl');
const isAdmin=()=>S.me&&S.me.role==='admin';
function toast(msg){const t=document.createElement('div');t.className='toast';t.textContent=msg;document.body.appendChild(t);setTimeout(()=>t.remove(),3000)}
async function copyText(txt){try{await navigator.clipboard.writeText(txt);toast('Copied ✓')}catch(e){toast("Couldn't copy. Select the text and copy it manually.")}}
function periodRange(p){p=p||S.period;const t=today();
  if(p==='today')return [t,t];
  if(p==='yesterday'){const y=addDays(t,-1);return [y,y]}
  if(p==='month')return [t.slice(0,8)+'01',t];
  if(p==='lastmonth'){const d=parseD(t.slice(0,8)+'01');d.setDate(0);const e=dstr(d);return [e.slice(0,8)+'01',e]}
  return [addDays(t,-(+p-1)),t];}
const periodName=()=>PERIODS.find(p=>p[0]===S.period)[1];
function genPassword(){const c='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';let s='';const a=new Uint32Array(10);crypto.getRandomValues(a);a.forEach(x=>s+=c[x%c.length]);return s}
/* agent filter list: a team leader also gets themselves at the top, to see only their own calls */
function filterAgents(){const l=myAgents();if(S.me&&S.me.role==='tl')return [{id:S.me.id,name:'Me — '+S.me.name},...l.filter(a=>a.id!==S.me.id)];
  if(isAdmin()){const gone=Object.values(S.profiles).filter(p=>p.active===false&&p.role==='agent').sort((a,b)=>a.name.localeCompare(b.name)).map(p=>({id:p.id,name:p.name+' (left)'}));return [...l,...gone]}return l}
function myAgents(){const all=Object.values(S.profiles).filter(p=>p.active&&takesCalls(p));
  if(isAdmin())return all.sort((a,b)=>a.name.localeCompare(b.name));
  if(S.me.role==='tl')return all.filter(p=>p.tl_id===S.me.id).sort((a,b)=>a.name.localeCompare(b.name));
  return all.filter(p=>p.id===S.me.id);}
function visibleStaff(){const all=Object.values(S.profiles);if(isAdmin())return all;if(S.me.role==='tl')return all.filter(p=>p.id===S.me.id||p.tl_id===S.me.id);return all.filter(p=>p.id===S.me.id)}
function csvDownload(name,rows){
  const txt='﻿'+rows.map(r=>r.map(v=>{v=v==null?'':String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/csv;charset=utf-8'}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}

/* ================= data helpers ================= */
async function Q(p){const {data,error,count}=await p;if(error)throw error;return count!=null?{data,count}:data}
/* every row of a query, 1000 at a time: the first page alone, then 4 pages at once (in order) while pages come back full */
async function all(build){const P=1000,B=4;let out=[];const first=await build().range(0,P-1);if(first.error)throw first.error;out=first.data||[];if(out.length<P)return out;
  for(let from=P;from<=200000;from+=B*P){const rs=await Promise.all(Array.from({length:B},(_,i)=>build().range(from+i*P,from+i*P+P-1)));
    for(const {data,error} of rs){if(error)throw error;out=out.concat(data||[]);if(!data||data.length<P)return out}}return out}
function errMsg(e){const m=(e&&(e.message||e.error_description))||String(e);
  if(/row-level security|permission denied/i.test(m))return "You don't have permission to do that.";
  if(/duplicate key.*daily_reports/i.test(m))return 'There is already a report for that day.';
  if(/RESERVED_ELSEWHERE/.test(m))return 'This client already booked with another agent, so you can\'t add them.';
  {const d=/DUP_RESERVATION\s+(\S+)/.exec(m);if(d)return `This client already has a reservation for this course (${d[1]}). Open it from Reservations instead of booking again.`}
  if(/Failed to fetch|NetworkError/i.test(m))return "Can't reach the server. Check your internet connection.";
  return m;}
async function guard(fn,ok){try{const r=await fn();if(ok)toast(ok);return r==null?true:r}catch(e){console.error(e);toast(errMsg(e));return false}}
async function addEvent(lead_id,type,o={}){return Q(S.sb.from('lead_events').insert({lead_id,type,by:S.me.id,status:o.status||null,comment:o.comment||null,data:o.data||null}))}
/* seats taken per group = students in that group who are still in the round (from the round sheet) */
async function loadSeats(){try{const {data,error}=await S.sb.rpc('group_seats');if(error)throw error;S.seats=Object.fromEntries((data||[]).map(r=>[r.group_id,r.taken]))}catch(e){console.warn('seats',e);S.seats=S.seats||{}}}
const seatOf=g=>{const taken=(S.seats||{})[g.id]||0;return {taken,cap:g.capacity||null,full:!!g.capacity&&taken>=g.capacity,left:g.capacity?Math.max(0,g.capacity-taken):null}};
/* the Settings group a round-sheet row belongs to: same round, same place (and the same time when the place has more than one) */
function matchGroup(roundName,location){const {place,sched}=splitLoc(location);if(!place)return null;
  const gs=(S.groups||[]).filter(g=>locKey(g.name)===locKey(roundName)&&splitLoc(g.location).place===place);
  if(gs.length===1)return gs[0].id;const m=gs.filter(g=>AR(g.schedule)===sched);return m.length===1?m[0].id:null}
async function loadRef(){
  const [profiles,settings,courses,groups,,offers]=await Promise.all([
    Q(S.sb.from('profiles').select('*').order('name')),Q(S.sb.from('settings').select('*')),
    Q(S.sb.from('courses').select('*').order('name')),Q(S.sb.from('groups').select('*').order('start_date',{ascending:false,nullsFirst:false})),
    loadSeats(),Q(S.sb.from('course_offers').select('*').order('starts',{ascending:false})).catch(()=>[])]);
  S.profiles=Object.fromEntries(profiles.map(p=>[p.id,p]));setTimeout(applyBrand);S.settings=Object.fromEntries(settings.map(s=>[s.key,s.value]));S.courses=courses;S.groups=groups;S.offers=offers||[];
}
const setting=(k,def)=>S.settings[k]!=null?S.settings[k]:def;
const brand=()=>Object.assign({name:'Sales Department',sub:'Adham Hossam',logo:''},S.brandPub||{},S.settings.brand||{});
const DEFAULT_LOGO='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAMAAAD04JH5AAABgFBMVEWgl6L1793N0uBfVVRrY2aTlaZOM08TIWmipsqbd1taZ6STmslqcrLcqoO2kW3ornkzOXueqc4GLKKRjqo/f79Vqqp7icgXR8JwbGzEt8X66K3bzs9oTj3Is7P/1Zs1T5xqbaqwrbZzhMWHdnh/KipYIyVleMB1hL16gr1+kMD/f38fH7QfWmqqVVWCe3u0rOT/AAD//38/AAA3T38A//9/P39VAKp8dY9vfsFVqv+qVaqJeqWqqlWJgH67xOLAoaH//wAAAABlKS8bQqwSOqj8/PwMBgk0KSRXIyr3uo0oSaz9xpP///0tFxg3VK5PZq9LHCTo6e8TNZkJK5LT1+UaFBStttIuIx1/f39EW62qqqooCxFzhbqLmscPJXA3GSZnebVKNy+XpMs5MzBVVVVZRjhxWEp/f/93icK7wtjSx8nImnMECyoOFDAxSZdTR0lFFh1bcrQAAP8KGE4/Pz+thmbTpHomOIxVVaqJaVGOh4koKFKUemgAAH8UIVh/f7/vzSLRAAAAgHRSTlNkI//oov/6/ln85pak/v/+A/n/mAQDVv9xPBRL/k7//2wlmqAD/9tWrP8CAwUDbRkBAwT/AQQDJ6kDA90DW/8pAQD+/v7//v7+/v7+Bv79+/7//v7//v/9AvkD/v///v77/f/8A/7+Av//OP7+/v71/f8B/gT+//8D/pD+/gL/BLOZ9fkAAAxOSURBVHjaxZuJWxpJFsA5FASvqJmYMZlkkjl27mPve7fpquq26aabPkDkFiEoilfQMR751/e9ahRQ860yBfO+2HL48X717qomAek3lsCv/YCf1rjovxHA2p0PxwbwDfzo24HAD4FtsMDmuAHQ6q8mwjUFZe+zoLSpjxUATB6cUAwva2SzhmGwvYDPNC6AdUn/TGFZxTeAohhMeacPQRAYev3BsOEp/cLKS/p3+pgAUD+qzypXFxBPeffwSAwMGX86168YSj8FUwIPzsbAkAYIZLO3ARRvT38oQWBIA+x5XOUNAAVM8HYMAOtSAFSjcsPo6u7q98L6OFzwVnrqZbtG5wgcgFsk8tBUHDIIJ7wsLz9KtaoYWUPJeobHLVILPjAIhgSAHPCqx3OtVZDjVmt1Nlav1rkhAuCgUQNAEagBQCyZTCIA/5XEqw/wagwA/4EI9FpcfZ8k6+CFp2NwASZB1qiu3pRkA1Lj6QPzcDgLAID3PHkL4NRDC3w+JoB6kjs+eQtgbXwAsXqtcdwlQJaYl31wNxgawKgl6wxWbDS49tXZuc7qsTeuNAQAJdtg1dNOqzUHSw/Xs4wxbw6wtseSBZ+ABXaPHJDS2V4jHNk5Oio5TvRy11OejcECCMBKRJaJY9uLxHEIgUd4JTvGQ2eSIV2wpziybIcnPRYnBB+FWS0MCGfnS2PohptSoPE8Cmrb8WhJI4ugWGuXoidgh7PzibEUor+ctnbRBWR5MXoWCVfPSovoABINn/8whiDEgSj5fAfD7mhvbv74RSs2H9s7u7zcU84b42nH0sRcp9pp1BstqACx5OoppOL8/HyyHp4Y00Q0cXpeTfoSayVfdGK8Lq8qexMPHcyHnAlfNc4VXoBXj09PW7Hz2Cw+aSl7/xrLVIwjUaw2m0T98I+D4LNYtbE9HgBIxLDS8gchcP3q3Cqfihq773R9PFszIPBOQeds53wSZY67oD7x8O3psC4AJyjogk4jRENpOtlowZO97Qc2gl+xO9albcUP/Vk0wDG4INmZ0NfGdz7wT+mdMpv0E4GnYHK+Fnj/nSRdPF7XxwEATpiocv2tWTR/cjUb0aXrQ5Jf3oz8iAYIIlVQPDvr7w6qLLI0PTO98Pp1IIjvH47hkOoz1sDs4/rDVcOKLsvLy8tyOz4zM7094izQ//5ekmKG8bxbkBvh8321BA3xaAeGs50jJzel6/8dGcAFvz6LGPPV7Gms04lV6+dGAgHKrCvR1JT0flQAh1Lw2SeBr9r7xnyyU68q1Xrs3FAT6iWJJLioVp7txPXDUc0DeiCe0zTZsfafQwZCS37RySfURNnp6kcps/vt1Ic7ovlHKerYxLESX3yxmtyDKhTOJxJWqU9/IpH37nVcExjmhDgYwUDb3d0HNfOzkAnJRl5NHA3oT1jeu9EAYAViDDz+hXpmqayV7EASVK1y+SwxCMAmRgOwLr3zUD/oOLm0GExjqy9Oy4tOOXEbYBRBiPsyZvk6IvZRHovhXNQm0cR4ALAPM4OvnxOc5WMv5s8IObmpH9JgJADf+w5IqD5C5CRaToad5dv6RwQA51PoAFU1ujZQo06bkMht/QkDAH4vHGBTmmBYcwzjSk8E3H+Xfg4gPAs2MQJV1SqzrgES6slZ6U79iTwTXwf0z/0ItFjPACfW3QZIsBEAgAEMLAE9AyTUiNV73K9fZd6SaIA12JSiAdSeATDfr/Ua6gDA7pL0SCwAbgZ4CrJ+TVZP5Q2AadEAWIMgBcG7/Yp6HjAGXXD5RPpFKAAaAFNQZdadHigbg3UoKhrgp64BjAED9GAGAQx28kT6SCTAJpyNgQFuhGDPAwnDGsxCbUosAByLcNtb/bHWZ4DEQAwm2A4ArAsE2JSeKXmYNQ3j7hCE0BiMQRyL3wgFgDmIKfDzAQ8MJoHFotqr++yOAvefA6qM1ap1NpADAABRoXL9N2LQAQBdHMDnkINGvh6u1aAb9gOoPoC6U1ZvAKSCIgF4EVJZp6HUvD4TqNeO2LUGW9HOYk4XCPA9nEfAypmRrMbq+esUMCAi1DJcvfKgawCAmCItsAk74X2L5VldOZ5j3aAD7WV+Ufdr4fxgerIjYgq0AB7OMpgCLEiC41WsOPAob12lf9lSawYvEFdZocJxflwXNxPiHYJ82cBBxDt+Ec6raPpuEGAiJMoK5IBVvgYoM4d8KRBgDasgH4RU9nyufq2+FwyKp/bXBYMReUb6VtxUDDng6wcCCLcB9RANlpE3vIEY3EWAR6IA1ngO9PYjN0XFvWJ/hYRCLIsEeAtVaH+w0g0WnX08nmD9fcERCoCNcKAH3Vj+vl/+e4TGDtzFWRIG8Ee/DH5o+awvH65C4Egm2rT0WBAAVIHaB9Zv9Zqj2jefsxIHEHVI9Q2fhe62/kD5UxO9JBQJgNPoHRGItXj/7l3ZkSwY4CloUm+rNz4Ulg4CBO4zFN8L4C2cCdxYKsxmN9pff1zuyD7AR+IsAADqtYuxC++WSnAmu39nakAI+gDrggCgEF5ngapy7TaokEs4IN5OTwtCEABS4gBA4FzGsqx9I4/a8fO5ELQCh1BvhKBwAClQQ1W7R/7ae2Jf7vqH03nD6E6HzPYBpoQCSEu2bRMtBQmO0odAbPvyaHeHXculPAKAw5UZ/NStNBIUFkwfgWjwY2r4iACHXYqWSpddD4kF0KVgDjSblG4QWUtTGkrh3fummyIVWsSyp+HzVNOHGQXACgJsULrlA9C0SWR7izYXN5BJdrlpMrRgy2RhSxMehPDlLQ0aLGh2NQSobFHQiADOAliAHFBaADK4h6mRIqUmEQ3wJwCQUQ2lKQTInYTolm2HaNPOIACYJmOTFLxdwEuFiHbBn/UZDT2QScPqUnjJwToBoOBkaJNoLkSFjSFCXZdya4jOAn0GLOzSuEsPcKEmpzmBe8YvAYJrTmsQj3AXmWYy4gEgCSDxTOr+wYUPh8XnZLi6bYxGMLhTpJMuzeGvDE23uwD3OyC5L8AKqGzCMikt2iasFhZI03F4IY2ucHHpFfBGIZUx7SuA3wlrx9LP0scpAkmGknEOMBVkjQOkMCA0/saG40JsEPw7H+CJOADIwhSBJDNPJiH4wdVQd8AhcTAFpESqQjNmBtIgjSmC1eBrKJFCLfBIWtLA5q5GCtS1m2AFDPxJYNDAAu0Fai4e0K2X1OV9eKsLINACh/oMVoEFAoFO20XqFhbSNHRy4APk0mluEJPXRATwXTAt8Nat/qUMFa5CeAZ0Y4Er1cD/qVARq+CG35b6AQTuCyC6UgUMPYg5M+SGNrDaapkmkYtNovntT+62wS2oFWIB3khBPgdg881AD9AgBv2OR656X/98UCnyZiQQ4Edpapl7V+YUqF7TrvRp8k25mhXEAXwkPYF2T3K4sqaJayyQLhAfRa6vct9VZBr+TZpCgAWaglyESIcozKDH8UUtl0LPHIS435sb6CoeIET7VBjAt9JrjQdXCgK/6GzQBax5FRdqTwr7IIwmLl6Jhp2YYE0SWwceSTgQEhcAmrQCBQmKYRGUpbfsIg0tNPmsBm/iwOBCSwIAvxSLa0ZxTLp0mtgb1FyANE/RDFSETNuZpOkixCQohdzjv+AVmA0Ed8Of4zJvfxkwuIl1D2Dak2CCSnuL+pPJFp0kxE3ji/F0+qVQAF6HfDNTLLj/xiGUajaWxJd2qgj9CQeDDCCGIBgO4FmbcIB1UQDdmTyT0mgozj3sghkIDgDw5epQ+iUNbUAUQjNwTNNuhyjWLXETEexN+XYEZnDwfZu6GA+urWkQAQWzCA0yB7nBQ7OA9UBzBQOsS8/QAkX6Ja4RDJxzQKOdTkNEtHEGPaiA3V0KfdrEEkkwSaFuPRMHMOXvOsxFLAPQjZu4D4EICJnE/HrSdAqwHchQbYNq3X7cBXgjBuAX3JXAGMy7fhMnI74vIjnzhGhXO1XSTGsmtmEZWfDt+90wuQ8An4dkvwdN4qVS0bAnobvh1atulLpqjKSAO0eSEwpw3XuJfEcH7s4DvXaIfyoOYA1H0lvHAh8SciWmMAD9IhjXBj77/wk6RrvfDZN7leJDaSUwPf36rzMV08zlUjm89EkulzPxDbjEK5X4V19NT38K8qMk7o6Jfv09vuDKyooeDG5vf/wx/IMLShBF5xd9RN+s1t8/uri4uN8nwh9ePH7/+P2bEXynVNcPQWCVbwZE5+K/o4/9f9//WvkfKPygPWN792kAAAAASUVORK5CYII=';
const logoSrc=()=>brand().logo||DEFAULT_LOGO;
function applyBrand(){const b=brand();document.title=b.name;const f=$('#fav');if(f&&b.logo)f.href=b.logo}
const brandHead=(big)=>{const b=brand();return `<div class="auth-logo"><img src="${esc(logoSrc())}" alt=""><div><h1>${esc(b.name)}</h1><div class="hint">${esc(b.sub)}</div></div></div>`};
// a course can sit under another one (Edukido ▸ Young Director, Business & Finance): children come right after their parent
const courseNames=()=>{const act=S.courses.filter(c=>c.active);const out=[];act.filter(c=>!c.parent).forEach(c=>{out.push(c.name);act.filter(k=>k.parent===c.name).forEach(k=>out.push(k.name))});act.filter(c=>c.parent&&!act.some(x=>x.name===c.parent)).forEach(c=>out.push(c.name));return out};
const courseLabel=n=>{const c=S.courses.find(x=>x.name===n);return c&&c.parent?c.parent+' · '+n:n};
const isCourseParent=n=>S.courses.some(c=>c.active&&c.parent===n);
// booking needs a real course: a lead on Edukido books Young Director or Business & Finance (first one picked by default)
const isEdu=n=>{const c=S.courses.find(x=>x.name===n);return !!c&&(c.name==='Edukido'||c.parent==='Edukido')};
// a typed number matches however it is saved (01…, +201…, 201…, Arabic digits)
const phoneHit=(v,q)=>{const d=String(enDigits(q)).replace(/\D/g,'').replace(/^(?:20|0)/,'');return d.length>=4&&String(v||'').replace(/\D/g,'').includes(d)};
const courseSet=n=>[n,...S.courses.filter(c=>c.parent===n).map(c=>c.name)];
const byCourse=(q,n)=>isCourseParent(n)?q.in('course',courseSet(n)):q.eq('course',n);
const bookCourse=n=>isCourseParent(n)?(S.courses.find(c=>c.active&&c.parent===n)||{}).name:n;
const courseOpt=(n,sel)=>`<option value="${esc(n)}" ${sel?'selected':''}>${esc(courseLabel(n))}</option>`;
const platforms=()=>setting('platforms',['Instagram','Facebook','TikTok']);
const filterPlatforms=()=>[...new Set([...platforms(),'WhatsApp','Phone call','Referral'])];
const checklist=()=>setting('checklist',[]);
const weeklyOff=()=>setting('weekly_off',[]);
const staffOff=()=>setting('staff_off',{})||{};
const offDaysOf=uid=>{const m=staffOff();return Array.isArray(m[uid])?m[uid]:weeklyOff()};
const offLabel=uid=>{const o=offDaysOf(uid);return o.length?o.map(x=>DOW[x]).join(', '):'No day off'};
const svBtn=(k,label,extra='')=>`<div class="sv-row"><button class="btn pri sm" data-act="sv" data-k="${k}" ${extra}>${label||'Save'}</button><span class="pill amber sv-flag">Not saved yet</span></div>`;
const groupName=id=>{const g=S.groups.find(x=>x.id===id);return g?`${g.name}${g.location?' · '+g.location:''}${g.schedule?' · '+g.schedule:''}`:'—'};

/* ================= auth ================= */
async function boot(){
  if(!CFG.SUPABASE_URL||!CFG.SUPABASE_ANON_KEY||!window.supabase){S.fatal=!window.supabase?"Couldn't load the app libraries. Check your internet connection and reload.":'Sales Desk is not connected to its database yet. Fill SUPABASE_URL and SUPABASE_ANON_KEY in config.js.';render();return}
  S.sb=supabase.createClient(CFG.SUPABASE_URL,CFG.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
  /* the brand and the saved session are fetched together to save a round trip */
  const [br,{data:{session}}]=await Promise.all([S.sb.from('settings').select('value').eq('key','brand').maybeSingle().then(r=>r,()=>({})),S.sb.auth.getSession()]);
  if(br&&br.data)S.brandPub=br.data.value;
  applyBrand();
  S.sb.auth.onAuthStateChange((ev,session)=>{if(ev==='SIGNED_OUT'){S.session=null;S.me=null;render()}});
  if(session){S.session=session;await enter()}else{await checkAdmin();render()}
}
async function checkAdmin(){try{const {data}=await S.sb.rpc('has_admin');S.hasAdmin=!!data}catch(_){S.hasAdmin=true}}
async function enter(){
  S.booting=true;render();
  try{
    const uid=S.session.user.id;
    /* own profile and the reference data load together; the reference data is used only once the account checks pass */
    const refP=loadRef().then(()=>null,e=>e);
    const {data:me,error}=await S.sb.from('profiles').select('*').eq('id',uid).maybeSingle();
    if(error)throw error;
    if(!me){S.authMsg="This account doesn't have access to this system. Ask your admin to add you.";await S.sb.auth.signOut();S.booting=false;await checkAdmin();render();return}
    if(!me.active){S.authMsg='Your account has been deactivated. Contact your admin.';await S.sb.auth.signOut();S.booting=false;render();return}
    S.me=me;const refErr=await refP;if(refErr)await loadRef();S.me=S.profiles[uid]||me;
    if(!S._asTimer)S._asTimer=setInterval(()=>autoSyncRounds().catch(()=>{}),5*60e3);
    const h=location.hash.slice(1);S.view=h||(me.role==='agent'?'leads':me.role==='finance'?'refunds':me.role==='ops'?'rounds':isMentorRole(me.role)?'mentoring':'dashboard');
  }catch(e){console.error(e);S.authMsg=errMsg(e)}
  S.booting=false;render();loadView();checkReminders(true);startLive();

  if(S.me&&S.me.must_change_pw)forcePwModal();
}
function forcePwModal(){S.modal={type:'forcepw'};openModal(`<div class="mh"><h2>Choose your own password</h2></div><div class="mb"><p>Welcome <b class="ar">${esc(S.me.name)}</b>! You signed in with a starter password. Pick a new password only you know before you continue.</p><div class="field"><label for="fp-1">New password (8+ characters)</label><input class="inp" id="fp-1" type="password" autocomplete="new-password" autofocus></div><div class="field"><label for="fp-2">Type it again</label><input class="inp" id="fp-2" type="password" autocomplete="new-password"></div></div><div class="mf"><button class="btn pri" data-act="fp-save">Save password</button><button class="btn" data-act="logout">Sign out</button></div>`)}
async function forcePwSave(){const a=$('#fp-1').value,b=$('#fp-2').value;if(a.length<8){toast('Use at least 8 characters');return}if(a!==b){toast("The two passwords don't match");return}if(/^adham2026$/i.test(a)){toast('Pick a different password from the starter one');return}
  const btn=$('[data-act="fp-save"]');btn.disabled=true;const {error}=await S.sb.auth.updateUser({password:a});if(error){btn.disabled=false;toast(errMsg(error));return}
  const {error:e2}=await S.sb.rpc('clear_must_change_pw');if(e2){btn.disabled=false;toast(errMsg(e2));return}
  S.me.must_change_pw=false;if(S.profiles[S.me.id])S.profiles[S.me.id].must_change_pw=false;closeModal();toast('Password saved ✓')}
async function doLogin(){
  const email=$('#lg-email').value.trim(),pw=$('#lg-pw').value;if(!email||!pw){toast('Enter your email and password');return}
  S.authBusy=true;S.authMsg='';render();
  const {data,error}=await S.sb.auth.signInWithPassword({email,password:pw});
  S.authBusy=false;
  if(error){S.authMsg=/banned/i.test(error.message)?'Your account has been deactivated. Contact your admin.':/Invalid login/i.test(error.message)?'Wrong email or password.':errMsg(error);render();return}
  S.session=data.session;await enter();
}
async function doSetup(){
  const name=$('#su-name').value.trim(),email=$('#su-email').value.trim(),phone=$('#su-phone').value.trim(),pw=$('#su-pw').value;
  if(!name||!email||pw.length<8){toast('Fill your name and email, and a password of 8+ characters');return}
  S.authBusy=true;render();
  try{
    const {data,error}=await S.sb.auth.signUp({email,password:pw});if(error)throw error;
    if(!data.session){const r=await S.sb.auth.signInWithPassword({email,password:pw});if(r.error)throw new Error('Account created, but sign-in failed: '+r.error.message+'. Turn off "Confirm email" in Supabase (see the setup guide), then try again.');S.session=r.data.session}else S.session=data.session;
    const {error:e2}=await S.sb.rpc('claim_first_admin',{p_name:name,p_phone:normPhone(phone)||phone});if(e2)throw e2;
    S.authBusy=false;await enter();
  }catch(e){S.authBusy=false;S.authMsg=errMsg(e);render()}
}
async function logout(){stopLive();if(S.modal?.type==='forcepw')closeModal();await S.sb.auth.signOut();S.me=null;S.rem=null;S.session=null;S.d={};location.hash='';await checkAdmin();render()}

/* ================= admin-only pages & import/export ================= */
const ADMIN_VIEWS=['import','refunds','calendar','attendance','interns','requests'];
const ADMIN_ACTS=['res-sheet','res-xlsx','rr-xlsx','rd-sync','sy-load','sy-prev','sy-go','leads-csv','res-csv','rep-csv','in-xlsx','rd-import','rd-import-go','rd-xlsx','mt-fin-xls','att-csv','ab-xls','day-xlsx','dx-go','bk-xls','do-import'];
const ADMIN_SEL=ADMIN_ACTS.map(a=>`[data-act="${a}"]`).concat(['a[href="#import"]']).join(',');
function viewAllowed(v){return isAdmin()||!ADMIN_VIEWS.includes(v)||(v==='refunds'&&S.me&&S.me.role==='finance')}
function stripAdminOnly(el){if(!el||isAdmin())return;el.querySelectorAll(ADMIN_SEL).forEach(x=>x.remove())}
/* ================= render ================= */
function render(){
  const root=$('#root');const ae=document.activeElement;const fid=ae&&ae.id&&root.contains(ae)?ae.id:null;let ss=null;try{ss=fid?ae.selectionStart:null}catch(_){}
  root.innerHTML=view();stripAdminOnly(root);
  if(fid){const el=document.getElementById(fid);if(el){el.focus();try{if(ss!=null)el.setSelectionRange(ss,ss)}catch(_){}}}
}
function view(){
  if(S.fatal)return `<div class="center"><div class="card">${brandHead()}<p>${esc(S.fatal)}</p></div></div>`;
  if(!S.sb||S.booting)return `<div class="center"><div class="card">${brandHead()}<p class="hint"><span class="spin"></span> Loading…</p></div></div>`;
  if(!S.me)return authView();
  const me=S.me;
  const callNav=me.takes_calls?[['leads','My Leads'],['reservations','My Reservations'],['refunds','My Refunds']]:[];
  const navs=me.role==='mentor'?[['mentoring','My Groups'],...callNav]:me.role==='mentor_tl'?[['mentoring','Groups & Mentors'],...callNav]:me.role==='ops'?[['rounds','Rounds']]:me.role==='finance'?[['refunds','Refunds']]:me.role==='agent'?[['leads','My Leads'],['reports','Daily Reports'],['reservations','My Reservations'],['refunds','My Refunds'],['dashboard','My Numbers'],['attendance','My Shifts']]:
    me.role==='tl'?[['dashboard','Dashboard'],['daily','Daily Summary'],['insights','Insights'],['leads','Team Leads'],['import','Import Leads'],['reservations','Reservations'],['refunds','Refunds'],['reports','Daily Reports'],['attendance','Shifts & Deductions']]:
    [['dashboard','Dashboard'],['daily','Daily Summary'],['insights','Insights'],['leads','All Leads'],['import','Import Leads'],['reservations','Reservations'],['refunds','Refunds'],['reports','Daily Reports'],['interns','Interviews'],['requests','Deferrals & Withdrawals'],['attendance','Shifts & Deductions'],['team','Team & Accounts'],['config','Settings']];
  navs.push(['calendar','Calendar']);
  for(let i=navs.length-1;i>=0;i--)if(!viewAllowed(navs[i][0]))navs.splice(i,1);
  if(!navs.find(n=>n[0]===S.view))S.view=navs[0][0];
  const showPeriod=['dashboard','leads','reservations','insights'].includes(S.view)||(S.view==='reports'&&S.rf.tab==='sum');
  return `<div class="app">
  <aside class="rail" id="rail"><div class="brand"><img src="${esc(logoSrc())}" alt=""><div><b>${esc(brand().name)}</b><span>${esc(brand().sub)}</span></div></div>
   <nav class="nav">${navs.map(([k,t])=>`<a href="#${k}" class="${S.view===k?'on':''}">${t}${k==='leads'&&S.rem&&S.rem.n?` <span class="nbadge" title="Call-backs / follow-ups due now">${S.rem.n}</span>`:''}${k==='requests'&&S._rqReview?` <span class="nbadge" title="Requests that need your check">${S._rqReview}</span>`:''}</a>`).join('')}</nav>
   <div class="me"><div><b class="ar">${esc(me.name)}</b>${ROLES[me.role]}</div><button data-act="pw-mine">Change my password</button><button data-act="logout">Sign out</button></div></aside>
  <div class="main">
   <div class="top"><button class="btn sm menu-btn" data-act="menu" aria-label="Menu">☰</button>
    ${showPeriod?`<select class="inp" id="period" data-ch="period" aria-label="Period">${PERIODS.map(([k,t])=>`<option value="${k}" ${S.period===k?'selected':''}>${t}</option>`).join('')}</select>`:''}
    <div class="sp"></div>${S.loading?'<span class="spin" aria-label="Loading"></span>':''}<button class="btn sm" data-act="refresh">Refresh</button></div>
   <div class="page">${({dashboard:dashView,leads:leadsView,import:importView,reservations:resView,reports:reportsView,interns:internsView,attendance:attView,team:teamView,config:settingsView,rounds:roundsView,insights:insightsView,mentoring:mentoringView,refunds:refundsView,calendar:calView,requests:requestsView,daily:dailyView}[S.view]||dashView)()}</div>
  </div></div>`;
}
/* ===== reminders: the agent's own follow-ups / call-backs whose time has come ===== */
function remBar(){const R=S.rem;if(!R||!R.n||R.hidden===R.sig)return '';
  const canAsk=typeof Notification!=='undefined'&&Notification.permission==='default';
  return `<div class="rembar" role="alert"><b>⏰ ${plural(R.n,'call-back')} due now</b><span class="ar">${R.list.slice(0,3).map(l=>`${esc(l.name||l.phone)} (${l.status==='Call Later'?'call later':'follow-up'} ${esc(fuLabel(l))})`).join(' · ')}${R.n>3?' …':''}</span><div class="sp"></div>
   ${canAsk?'<button class="btn sm" data-act="rem-alerts">Turn on pop-up alerts</button>':''}<button class="btn sm pri" data-act="rem-open">Show them</button><button class="btn sm" data-act="rem-hide" aria-label="Hide until a new one is due">Hide</button></div>`}
async function checkReminders(force){
  if(!S.me||!S.sb||S.me.role==='ops'||S.me.role==='finance'||(isMentorRole(S.me.role)&&!S.me.takes_calls)||S.me.active===false)return;
  let list;try{list=await Q(fuScope(S.sb.from('leads').select('id,name,phone,status,follow_up,follow_up_at').eq('agent_id',S.me.id)).or(dueOr()).not('status','in','("Reserved","Not Interested")').order('follow_up_at',{ascending:true,nullsFirst:false}).limit(50))}catch(e){console.warn(e);return}
  const old=S.rem||{seen:new Set()};const seen=old.seen||new Set();const fresh=list.filter(l=>!seen.has(l.id+'|'+(l.follow_up_at||l.follow_up)));
  fresh.forEach(l=>seen.add(l.id+'|'+(l.follow_up_at||l.follow_up)));
  const sig=list.map(l=>l.id).join(',');S.rem={n:list.length,list,seen,sig,hidden:old.hidden};
  if(false){const l=fresh[0];const msg=`⏰ Call back ${l.name||l.phone}${fresh.length>1?' and '+(fresh.length-1)+' more':''}`;toast(msg);
    try{if(typeof Notification!=='undefined'&&Notification.permission==='granted'){const n=new Notification('Call-back due',{body:`${l.name||l.phone} · ${l.status==='Call Later'?'call later':'follow-up'} ${fuLabel(l)}`,tag:'fu-'+l.id});n.onclick=()=>{window.focus();S.f.tab='due';location.hash='leads';loadView()}}}catch(_){}}
  if(force||old.n!==S.rem.n||old.sig!==sig){const ae=document.activeElement;if(!(ae&&['INPUT','TEXTAREA','SELECT'].includes(ae.tagName)&&!S.modal))render()}}
setInterval(()=>{if(!document.hidden)checkReminders(false)},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkReminders(false)});
function authView(){
  const setup=S.hasAdmin===false;
  return `<div class="center"><div class="card">${brandHead()}
  ${S.authMsg?`<div class="note bad">${esc(S.authMsg)}</div>`:''}
  ${setup?`<div class="note info">First-time setup: create the admin account. You'll add everyone else from inside the system.</div>
   <div class="field"><label for="su-name">Your name</label><input class="inp" id="su-name" autocomplete="name"></div>
   <div class="field"><label for="su-email">Email</label><input class="inp" id="su-email" type="email" autocomplete="email"></div>
   <div class="field"><label for="su-phone">Mobile</label><input class="inp" id="su-phone" inputmode="tel"></div>
   <div class="field"><label for="su-pw">Password (8+ characters)</label><input class="inp" id="su-pw" type="password" autocomplete="new-password"></div>
   <button class="btn pri" data-act="setup" ${S.authBusy?'disabled':''}>${S.authBusy?'Creating…':'Create admin account'}</button>`:
  `<form id="login-form" style="display:flex;flex-direction:column;gap:14px"><div class="field"><label for="lg-email">Email</label><input class="inp" id="lg-email" type="email" autocomplete="username" autofocus></div>
   <div class="field"><label for="lg-pw">Password</label><input class="inp" id="lg-pw" type="password" autocomplete="current-password"></div>
   <button class="btn pri" type="submit" ${S.authBusy?'disabled':''}>${S.authBusy?'Signing in…':'Sign in'}</button></form>
   <div class="hint">Forgot your password? Ask your admin to reset it.</div>`}
  </div></div>`;
}
async function loadView(){
  if(!S.me)return;S._lastLoad=Date.now();S._liveDirty=false;if(!viewAllowed(S.view))S.view=S.me.role==='agent'?'leads':'dashboard';if(isMentorRole(S.me.role)&&S.view!=='calendar'&&!(S.me.takes_calls&&['leads','reservations','refunds'].includes(S.view)))S.view='mentoring';if(S.view==='mentoring'&&!isMentorRole(S.me.role)&&!isAdmin())S.view='dashboard';if(S.me.role==='ops'&&S.view!=='calendar')S.view='rounds';if(S.me.role==='finance'&&S.view!=='calendar')S.view='refunds';if(S.view==='rounds'&&!hasRounds())S.view='dashboard';if(S.view==='insights'&&!isMgr())S.view='dashboard';if(S.view==='daily'&&!isMgr())S.view='dashboard';S.loading=true;render();
  try{const fn={dashboard:loadDash,leads:loadLeads,reservations:loadRes,groups:loadGroups,config:loadGroups,reports:loadReports,import:loadAuto,interns:loadInterns,attendance:loadAtt,team:loadTeam,rounds:loadRounds,insights:loadInsights,mentoring:loadMentoring,refunds:loadRefunds,calendar:loadCal,requests:loadRequests,daily:loadDaily}[S.view];if(fn)await fn()}
  catch(e){console.error(e);toast(errMsg(e))}
  S.loading=false;render();
}


/* ================= live numbers =================
   Any change to a lead (by anyone) refreshes the open page's numbers by itself: the tab counts on the leads page,
   the dashboard and the daily summary. Changes arrive through Supabase Realtime (each person only gets the leads
   they are allowed to see). The refresh waits while a pop-up is open or someone is typing, and a 60-second check
   covers a dropped connection. */
const LIVE_VIEWS=['leads','dashboard','daily'];
let _liveT=null;
function liveSoon(ms){clearTimeout(_liveT);_liveT=setTimeout(liveRefresh,ms)}
function liveBusy(){if(S.modal||S.loading||S.booting)return true;const ae=document.activeElement;
  return !!(ae&&['INPUT','TEXTAREA','SELECT'].includes(ae.tagName)&&ae.id!=='f-q'&&ae.id!=='period')}
function liveRefresh(){if(!S.me||!LIVE_VIEWS.includes(S.view))return;
  if(document.hidden||liveBusy()){S._liveDirty=true;return}
  const gap=S.view==='leads'?3000:15000;const since=Date.now()-(S._lastLoad||0);
  if(since<gap){S._liveDirty=true;liveSoon(gap-since+50);return}
  loadView();checkReminders(false)}
function stopLive(){try{if(S._live)S.sb.removeChannel(S._live)}catch(_){}S._live=null}
function startLive(){if(!S.me)return;stopLive();
  try{if(S.sb.channel)S._live=S.sb.channel('leads-live').on('postgres_changes',{event:'*',schema:'public',table:'leads'},()=>{S._liveDirty=true;liveSoon(1500)}).subscribe()}catch(e){console.warn('live',e)}
  if(S._liveInit)return;S._liveInit=true;
  setInterval(()=>{if(!document.hidden&&LIVE_VIEWS.includes(S.view)&&Date.now()-(S._lastLoad||0)>55e3)liveRefresh()},60e3);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S._liveDirty)liveSoon(300)});
  document.addEventListener('focusout',()=>{if(S._liveDirty)liveSoon(800)})}
/* ================= dashboard ================= */
async function loadDash(){
  const [from,to]=periodRange();
  /* everything the dashboard needs is fetched at the same time */
  const cnt=q=>Q(q).then(r=>r.count||0);
  const [leads,calls,res,reps,pending,fu,myNew,wait]=await Promise.all([
    all(()=>givenIn(S.sb.from('leads').select('id,agent_id,status,course,platform,created_at,lost_reason'),from,to).order('created_at')),
    all(()=>{let q=S.sb.from('lead_events').select('lead_id,by,status,at').eq('type','call').gte('at',startISO(from)).lt('at',endISO(to)).order('at');if(S.me.role==='agent')q=q.eq('by',S.me.id);return q}),
    all(()=>S.sb.from('reservations').select('agent_id,amount,course,res_date,status').gte('res_date',from).lte('res_date',to).neq('status','Cancelled').order('res_date')),
    Q(S.sb.from('daily_reports').select('agent_id').eq('report_date',today())),
    isMgr()?cnt(S.sb.from('leads').select('id',{count:'exact',head:true}).eq('status','New')):0,
    cnt(fuScope(S.sb.from('leads').select('id',{count:'exact',head:true})).or(dueOr()).not('status','in','("Reserved","Not Interested")')),
    S.me.role==='agent'?cnt(S.sb.from('leads').select('id',{count:'exact',head:true}).eq('status','New')):0,
    loadWait().catch(e=>{console.warn('wait',e);return undefined})]);
  S.d.dash={from,to,leads,calls,res,reps,pending,fu,myNew,wait};
}
function dashView(){
  const D=S.d.dash;if(!D)return '<div class="empty"><span class="spin"></span></div>';
  const A={};const ag=id=>A[id]||(A[id]={leads:0,calls:0,reached:new Set(),called:new Set(),wp:new Set(),res:0,rev:0});
  const status={},plat={},course={};
  D.leads.forEach(l=>{ag(l.agent_id).leads++;status[l.status]=(status[l.status]||0)+1;plat[l.platform||'—']=(plat[l.platform||'—']||0)+1;const c=course[l.course||'—']||(course[l.course||'—']={leads:0,res:0,rev:0});c.leads++});
  const reached=new Set(),called=new Set(),wp=new Set();
  D.calls.forEach(e=>{const a=ag(e.by);a.calls++;a.called.add(e.lead_id);called.add(e.lead_id);if(!NO_REACH.includes(e.status)){a.reached.add(e.lead_id);reached.add(e.lead_id)}if(e.status==='Send Details WP'){a.wp.add(e.lead_id);wp.add(e.lead_id)}});
  let rev=0;const byDay={};D.res.forEach(r=>{const a=ag(r.agent_id);a.res++;a.rev+=+r.amount||0;rev+=+r.amount||0;byDay[r.res_date]=(byDay[r.res_date]||0)+1;const c=course[r.course||'—']||(course[r.course||'—']={leads:0,res:0,rev:0});c.res++;c.rev+=+r.amount||0});
  const me=S.me;const days=daysBetween(D.from,D.to);
  const head=`<div class="head"><div><h1>${me.role==='agent'?'My Numbers':'Dashboard'}</h1><div class="sub">${periodName()} · ${fmtDay(D.from)} – ${fmtDay(D.to)}</div></div></div>`;
  const trend=resTrend(byDay,D.from,D.to);
  if(me.role==='agent'){
    const sentToday=D.reps.some(r=>r.agent_id===me.id);
    return head+`${!sentToday&&new Date().getHours()>=17?`<div class="note">You haven't added today's report yet. <a href="#reports">Add it</a></div>`:''}
    <div class="kpis">${kpi('Leads assigned to you',D.leads.length)}${kpi('Calls made',D.calls.length)}${kpi('People reached',reached.size,pct(reached.size,called.size)+' of those called')}${kpi('Want WhatsApp details',wp.size)}
    ${kpi('Reservations',D.res.length,'Conversion '+pct(D.res.length,D.leads.length))}${kpi('Revenue',egp(rev))}${kpi('New, not called yet',D.myNew,'',D.myNew>0)}${kpi('Follow-ups due',D.fu,'',D.fu>0)}</div>
    <div class="grid2"><div class="card"><h2>Lead status</h2>${barsOf(status,true)}</div><div class="card"><h2>Reservations per day</h2>${trend}</div></div>`;
  }
  const agents=myAgents();const sent=new Set(D.reps.map(r=>r.agent_id));const miss=agents.filter(a=>!sent.has(a.id));
  const rows=agents.map(a=>({a,x:A[a.id]||ag(a.id)})).sort((p,q)=>q.x.res-p.x.res||q.x.calls-p.x.calls);
  return head+waitCard(D.wait)+`<div class="kpis">${kpi('Leads in',D.leads.length)}${kpi('Calls',D.calls.length)}${kpi('Reached',reached.size,pct(reached.size,called.size)+' of called')}${kpi('Want WhatsApp details',wp.size)}
   ${kpi('Reservations',D.res.length,'Conversion '+pct(D.res.length,D.leads.length))}${kpi('Revenue',egp(rev),'Avg '+egp(D.res.length?rev/D.res.length:0))}${kpi('New leads not called',D.pending,'',D.pending>0)}${kpi('Follow-ups due',D.fu,'',D.fu>0)}${kpi("Today's reports",(agents.length-miss.length)+' of '+agents.length,miss.length?miss.length+' missing':'All in',miss.length>0)}</div>
  <div class="card" style="padding:0"><div style="padding:16px 16px 4px"><h2>Agent leaderboard</h2></div>
   <div style="overflow-x:auto"><table class="cards"><thead><tr><th>#</th><th>Agent</th><th>Leads</th><th>Calls</th><th>Reached</th><th>WhatsApp</th><th>Reservations</th><th>Revenue</th><th>Conversion</th></tr></thead><tbody>
   ${rows.map((r,i)=>`<tr><td class="n">${i+1}</td><td data-l="Agent"><b class="ar">${esc(r.a.name)}</b>${r.a.intern?' <span class="pill accent">Intern</span>':''}</td><td class="n" data-l="Leads">${r.x.leads}</td><td class="n" data-l="Calls">${r.x.calls}</td><td class="n" data-l="Reached">${r.x.reached.size}</td><td class="n" data-l="WhatsApp">${r.x.wp.size}</td><td class="n" data-l="Reservations"><b>${r.x.res}</b></td><td class="n" data-l="Revenue">${egp(r.x.rev)}</td><td class="n" data-l="Conversion">${pct(r.x.res,r.x.leads)}</td></tr>`).join('')||'<tr><td colspan="9" class="empty">No agents yet. Add them on the Team & Accounts page.</td></tr>'}
   </tbody></table></div></div>
  <div class="grid2"><div class="card"><h2>Reservations per day</h2>${trend}</div><div class="card"><h2>Lead status</h2>${barsOf(status,true)}</div></div>
  ${(()=>{const w={};D.leads.forEach(l=>{if(l.status==='Not Interested')w[l.lost_reason||'Reason not recorded']=(w[l.lost_reason||'Reason not recorded']||0)+1});return Object.keys(w).length?`<div class="card"><h2>Why clients said no</h2>${barsOf(w)}</div>`:''})()}
  <div class="grid2"><div class="card"><h2>Leads by channel</h2>${barsOf(plat)}</div>
   <div class="card"><h2>Courses</h2>${Object.keys(course).length?`<div class="bars">${Object.entries(course).sort((a,b)=>b[1].leads-a[1].leads).map(([c,v])=>`<div><div class="l"><span>${esc(c)}</span><span class="num">${plural(v.leads,'lead')} · ${v.res} reserved · ${egp(v.rev)}</span></div><div class="bar"><i style="width:${v.leads*100/Math.max(...Object.values(course).map(x=>x.leads),1)}%"></i></div></div>`).join('')}</div>`:'<div class="empty">No data</div>'}</div></div>`;
}
const kpi=(t,v,s,alert)=>`<div class="kpi ${alert?'alert':''}"><span>${t}</span><b>${typeof v==='number'?nf(v):esc(v)}</b>${s?`<small>${esc(s)}</small>`:''}</div>`;
function barsOf(obj,isStatus){const e=Object.entries(obj).sort((a,b)=>b[1]-a[1]);const tot=e.reduce((s,x)=>s+x[1],0);if(!tot)return '<div class="empty">No data for this period</div>';
  return `<div class="bars">${e.map(([k,v])=>`<div><div class="l"><span>${isStatus?pill(k):esc(k)}</span><span class="num">${nf(v)} · ${pct(v,tot)}</span></div><div class="bar"><i style="width:${v*100/e[0][1]}%"></i></div></div>`).join('')}</div>`}
function resTrend(byDay,from,to){const n=Math.min(daysBetween(from,to),92);const days=[];for(let i=n-1;i>=0;i--)days.push(addDays(to,-i));const mx=Math.max(1,...days.map(d=>byDay[d]||0));
  if(!days.some(d=>byDay[d]))return '<div class="empty">No reservations in this period</div>';
  return `<div class="cols">${days.map(d=>`<div title="${fmtDay(d)}: ${byDay[d]||0}" style="height:${(byDay[d]||0)*100/mx}%"></div>`).join('')}</div><div class="cols-x"><span>${fmtDay(days[0])}</span><span>max ${mx} / day</span><span>${fmtDay(days[days.length-1])}</span></div>`}

/* ================= leads nobody has called yet + moving an agent's leads to the others ================= */
const STALE_H=24;
const staleISO=()=>new Date(Date.now()-STALE_H*36e5).toISOString();
const uncalledQ=q=>q.eq('status','New').not('agent_id','is',null).or('calls_count.is.null,calls_count.eq.0');
const staleQ=q=>uncalledQ(q).lt('assigned_at',staleISO());
/* never give leads to these people */
const NO_GIVE=/جيهاد|جهاد|gihad|gehad|jihad/i;
const giveTargets=from=>{const mine=new Set(myAgents().map(a=>a.id));return Object.values(S.profiles).filter(p=>p.id!==from&&takesCalls(p)&&!NO_GIVE.test(p.name||'')&&(isAdmin()||mine.has(p.id))).sort((a,b)=>a.name.localeCompare(b.name))};
async function loadWait(){if(!isMgr())return null;const off=Object.values(S.profiles).filter(p=>p.active===false).map(p=>p.id);
  const [st,un,open]=await Promise.all([all(()=>staleQ(S.sb.from('leads').select('agent_id'))),all(()=>uncalledQ(S.sb.from('leads').select('agent_id'))),
    off.length?all(()=>S.sb.from('leads').select('agent_id').in('agent_id',off).not('status','in','("Reserved","Not Interested")')):Promise.resolve([])]);
  return {st,un,open}}
function waitCard(W){if(!W)return '';const R={};const g=id=>R[id]||(R[id]={st:0,un:0,open:0});W.st.forEach(l=>g(l.agent_id).st++);W.un.forEach(l=>g(l.agent_id).un++);W.open.forEach(l=>g(l.agent_id).open++);
  const team=S.me.role==='tl'?new Set(myAgents().map(a=>a.id)):null;
  const rows=Object.entries(R).map(([id,x])=>({id,x,p:S.profiles[id]})).filter(r=>(!team||team.has(r.id))&&(r.x.st||(r.p&&r.p.active===false&&r.x.open))).sort((a,b)=>(b.p&&b.p.active===false)-(a.p&&a.p.active===false)||b.x.st-a.x.st);
  if(!rows.length)return `<div class="note good" style="margin-bottom:16px">Every lead given to an agent got its first call within ${STALE_H} hours ✓</div>`;
  const tot=rows.reduce((s,r)=>s+r.x.st,0);
  return `<div class="card" style="padding:0;margin-bottom:16px"><div style="padding:16px 16px 4px"><h2>⚠️ ${plural(tot,'lead')} waiting more than ${STALE_H} hours for a first call</h2><div class="hint">Given to an agent over ${STALE_H} hours ago and not called even once. Agents who stopped working show with all their open leads. “Move leads…” splits them between the other agents.</div></div>
   <div style="overflow-x:auto"><table class="cards"><thead><tr><th>Agent</th><th>Waiting ${STALE_H}h+</th><th>Not called yet (all)</th><th>Open leads</th><th></th></tr></thead><tbody>
   ${rows.map(r=>{const off=r.p&&r.p.active===false;return `<tr><td data-l="Agent"><b class="ar">${esc(r.p?r.p.name:'—')}</b>${off?' <span class="pill red">Stopped working</span>':''}</td><td class="n" data-l="Waiting ${STALE_H}h+"><b>${nf(r.x.st)}</b></td><td class="n" data-l="Not called yet">${nf(r.x.un)}</td><td class="n" data-l="Open leads">${off?nf(r.x.open):'—'}</td><td><button class="btn sm" data-act="give-open" data-id="${r.id}">Move leads…</button></td></tr>`}).join('')}
   </tbody></table></div></div>`}
const giveQ=(q,sc,from)=>{q=q.eq('agent_id',from);if(sc==='open')return q.not('status','in','("Reserved","Not Interested")');q=q.eq('status','New').or('calls_count.is.null,calls_count.eq.0');return sc==='stale'?q.lt('assigned_at',staleISO()):q};
async function giveModal(from){const p=S.profiles[from]||{};const off=p.active===false;toast('Counting the leads…');
  const ids={};for(const sc of ['stale','new','open'])ids[sc]=(await all(()=>giveQ(S.sb.from('leads').select('id'),sc,from).order('assigned_at'))).map(x=>x.id);
  const tg=giveTargets(from);const def=off?'open':'stale';S.modal={type:'give',from,ids};
  const opt=(k,t)=>`<label class="row" style="gap:8px;align-items:flex-start"><input type="radio" name="gv-sc" value="${k}" ${k===def?'checked':''}><span>${t} — <b class="num">${nf(ids[k].length)}</b></span></label>`;
  openModal(`${mhead('Move leads from <span class="ar">'+esc(p.name||'—')+'</span>')}<div class="mb">
   ${off?'<div class="note">This agent stopped working, so all their open leads are picked.</div>':''}
   <div class="field"><label>Which leads</label>${opt('stale',`Waiting more than ${STALE_H} hours for a first call`)}${opt('new','Every lead not called yet')}${opt('open','Every open lead (all except Reserved and Not Interested)')}</div>
   <div class="field"><label>Give them to</label><div style="display:flex;flex-wrap:wrap;gap:6px 16px">${tg.map(t=>`<label class="row" style="gap:6px"><input type="checkbox" class="gv-to" value="${t.id}" checked><span class="ar">${esc(t.name)}</span></label>`).join('')||'<span class="hint">No other agents</span>'}</div>
    <div class="hint">Split equally — each lead goes to whoever has the fewest leads not called yet. Each lead keeps its status and history, and shows “moved from” on its timeline.</div></div></div>
   <div class="mf"><button class="btn pri" data-act="give-go">Move the leads</button><button class="btn" data-act="close">Cancel</button></div>`)}
async function giveGo(btn){const m=S.modal;if(!m||m.type!=='give')return;const sc=(document.querySelector('input[name=gv-sc]:checked')||{}).value;const to=[...document.querySelectorAll('.gv-to:checked')].map(x=>x.value);
  if(!to.length){toast('Tick at least one agent');return}const ids=m.ids[sc]||[];if(!ids.length){toast('No leads to move');return}
  if(!confirm(`Move ${ids.length} leads from ${pname(m.from)} to ${to.length} agent${to.length>1?'s':''}?`))return;btn.disabled=true;
  const ok=await guard(async()=>{const load=await all(()=>uncalledQ(S.sb.from('leads').select('agent_id')).in('agent_id',to));const n={};to.forEach(t=>n[t]=0);load.forEach(l=>n[l.agent_id]=(n[l.agent_id]||0)+1);
    const give={};to.forEach(t=>give[t]=[]);ids.forEach(id=>{const t=to.reduce((b,x)=>n[x]<n[b]?x:b,to[0]);give[t].push(id);n[t]++});
    for(const t of to){const g=give[t];for(let i=0;i<g.length;i+=200){const part=g.slice(i,i+200);
      await Q(S.sb.from('lead_events').insert(part.map(id=>({lead_id:id,type:'reassigned',by:S.me.id,data:{from:m.from,to:t}}))));
      await Q(S.sb.from('leads').update({agent_id:t,assigned_at:nowISO()}).in('id',part))}}
    toast(`Moved ${plural(ids.length,'lead')} ✓ · `+to.filter(t=>give[t].length).map(t=>pname(t)+' '+give[t].length).join(' · '));return true});
  if(ok){closeModal();loadView()}else btn.disabled=false}

/* ================= daily summary: what each agent did on a day + the Sales Summary text, counted from the rounds ================= */
const dyS=()=>S.dy||(S.dy={day:today()});
async function loadDaily(){const day=dyS().day;const a=startISO(day),b=endISO(day);
  const [given,calls,res,wait]=await Promise.all([
    all(()=>S.sb.from('leads').select('id,agent_id').gte('assigned_at',a).lt('assigned_at',b).not('agent_id','is',null)),
    all(()=>S.sb.from('lead_events').select('lead_id,by,status').eq('type','call').gte('at',a).lt('at',b)),
    all(()=>S.sb.from('reservations').select('agent_id,lead_id').eq('res_date',day).neq('status','Cancelled')),
    day===today()?loadWait():Promise.resolve(null)]);
  S.d.daily={day,given,calls,res,wait}}
function dailyRows(D){const A={};const g=id=>A[id]||(A[id]={given:new Set(),calls:0,leads:new Set(),newCalled:new Set(),old:new Set(),reached:new Set(),st:{},res:new Set()});
  D.given.forEach(l=>g(l.agent_id).given.add(l.id));
  D.calls.forEach(e=>{if(!e.by)return;const x=g(e.by);x.calls++;x.leads.add(e.lead_id);(x.given.has(e.lead_id)?x.newCalled:x.old).add(e.lead_id);if(!NO_REACH.includes(e.status))x.reached.add(e.lead_id);x.st[e.status]=(x.st[e.status]||0)+1;if(e.status==='Reserved')x.res.add(e.lead_id)});
  D.res.forEach(r=>{if(r.agent_id)g(r.agent_id).res.add(r.lead_id||Math.random())});
  const team=S.me.role==='tl'?new Set(myAgents().map(a=>a.id)):null;
  return Object.entries(A).filter(([id])=>!team||team.has(id)).map(([id,x])=>({id,p:S.profiles[id],x})).concat(myAgents().filter(a=>!A[a.id]).map(a=>({id:a.id,p:a,x:g(a.id)})))
    .sort((a,b)=>b.x.calls-a.x.calls||b.x.given.size-a.x.given.size)}
function agentReportText(D){const rows=dailyRows(D);const [,m,d]=D.day.split('-');
  return [`تقرير السيلز ${+d}/${+m}`,''].concat(rows.map(({p,x})=>{const nu=x.given.size-x.newCalled.size;
    return `${p?p.name:'—'}: ${x.given.size} جديد (اتكلم ${x.newCalled.size}${nu?` · لسه ${nu}`:''}) · ${x.calls} مكالمة على ${x.leads.size} عميل (${x.old.size} متابعة) · ${x.st['Possible Lead']||0} مهتم · ${x.st['Send Details WP']||0} تفاصيل واتساب · ${x.res.size} حجز`})).join('\n')}
function dailyView(){const dy=dyS();const day=dy.day;const D=S.d.daily;
  const head=`<div class="head"><div><h1>Daily Summary</h1><div class="sub">${fmtDay(day)}${day===today()?' · today, live':''}</div></div><div class="sp"></div>
   <button class="btn sm" data-act="dy-day" data-d="-1">‹ Day before</button><input class="inp" type="date" data-ch="dy-day" value="${day}" max="${today()}" style="width:auto" aria-label="Day"><button class="btn sm" data-act="dy-day" data-d="1" ${day>=today()?'disabled':''}>Next day ›</button></div>`;
  if(!D||D.day!==day)return head+'<div class="empty"><span class="spin"></span></div>';
  const rows=dailyRows(D);const T={given:0,newCalled:0,calls:0,leads:0,old:0,reached:0,wp:0,pos:0,later:0,no:0,res:0};
  rows.forEach(({x})=>{T.given+=x.given.size;T.newCalled+=x.newCalled.size;T.calls+=x.calls;T.leads+=x.leads.size;T.old+=x.old.size;T.reached+=x.reached.size;T.wp+=x.st['Send Details WP']||0;T.pos+=x.st['Possible Lead']||0;T.later+=x.st['Call Later']||0;T.no+=x.st['Not Interested']||0;T.res+=x.res.size});
  return head+`${D.wait?waitCard(D.wait):''}
  <div class="kpis">${kpi('New leads given',T.given)}${kpi('Called of those',T.newCalled,pct(T.newCalled,T.given),T.given>T.newCalled)}${kpi('Calls',T.calls)}${kpi('Clients called',T.leads,T.old+' were follow-ups')}${kpi('Reached',T.reached,pct(T.reached,T.leads))}${kpi('Interested',T.pos)}${kpi('Reserved',T.res)}</div>
  <div class="card" style="padding:0"><div class="row" style="padding:16px 16px 4px;justify-content:space-between"><h2 style="margin:0">What each agent did</h2><button class="btn sm" data-act="dy-copy-rep">Copy as text</button></div>
   <div class="hint" style="padding:0 16px">“Called” counts the new leads given that day that got a call. Follow-ups are clients from earlier days called that day.</div>
   <div style="overflow-x:auto"><table class="cards"><thead><tr><th>Agent</th><th>New given</th><th>Called</th><th>Not called</th><th>Calls</th><th>Clients</th><th>Follow-ups</th><th>Reached</th><th>WhatsApp</th><th>Interested</th><th>Call later</th><th>Not interested</th><th>Reserved</th></tr></thead><tbody>
   ${rows.map(({p,x})=>{const nu=x.given.size-x.newCalled.size;return `<tr><td data-l="Agent"><b class="ar">${esc(p?p.name:'—')}</b>${p&&p.active===false?' <span class="pill red">Stopped</span>':''}</td><td class="n" data-l="New given">${x.given.size}</td><td class="n" data-l="Called">${x.newCalled.size}</td><td class="n" data-l="Not called">${nu?`<span class="pill red">${nu}</span>`:'0'}</td><td class="n" data-l="Calls"><b>${x.calls}</b></td><td class="n" data-l="Clients">${x.leads.size}</td><td class="n" data-l="Follow-ups">${x.old.size}</td><td class="n" data-l="Reached">${x.reached.size}</td><td class="n" data-l="WhatsApp">${x.st['Send Details WP']||0}</td><td class="n" data-l="Interested">${x.st['Possible Lead']||0}</td><td class="n" data-l="Call later">${x.st['Call Later']||0}</td><td class="n" data-l="Not interested">${x.st['Not Interested']||0}</td><td class="n" data-l="Reserved">${x.res.size?`<b>${x.res.size}</b>`:0}</td></tr>`}).join('')}
   <tr><td data-l="Agent"><b>Total</b></td><td class="n" data-l="New given"><b>${T.given}</b></td><td class="n" data-l="Called"><b>${T.newCalled}</b></td><td class="n" data-l="Not called"><b>${T.given-T.newCalled}</b></td><td class="n" data-l="Calls"><b>${T.calls}</b></td><td class="n" data-l="Clients"><b>${T.leads}</b></td><td class="n" data-l="Follow-ups"><b>${T.old}</b></td><td class="n" data-l="Reached"><b>${T.reached}</b></td><td class="n" data-l="WhatsApp"><b>${T.wp}</b></td><td class="n" data-l="Interested"><b>${T.pos}</b></td><td class="n" data-l="Call later"><b>${T.later}</b></td><td class="n" data-l="Not interested"><b>${T.no}</b></td><td class="n" data-l="Reserved"><b>${T.res}</b></td></tr>
   </tbody></table></div></div>
`}
async function dailyClick(act,a,id){
  if(act==='dy-day'){const dy=dyS();const n=addDays(dy.day,+a.dataset.d);if(n>today())return;dy.day=n;loadView();return}
  if(act==='dy-copy-rep'){copyText(agentReportText(S.d.daily));return}
  if(act==='give-open'){await giveModal(id);return}
  if(act==='give-go'){await giveGo(a);return}
  if(act==='gs-off'){const v=a.checked;if(v&&!confirm('Stop reading the Google Sheets? From now on the rounds change only inside the system.')){a.checked=false;return}
    if(await guard(()=>Q(S.sb.from('settings').upsert([{key:'sheets_off',value:v}])),v?'The system no longer reads the Google Sheets ✓':'Reading the Google Sheets again'))S.settings.sheets_off=v;render();return}}
/* PR sheets ("Reservations - PR R9"): # | Date | Name | Phone | Agent | Method | Deposit | Full price | Payment type | Location | Email | Status | Comment — the status is a word, not a colour */
const prStatus=s=>{s=String(s||'').toLowerCase();return /deferred in/.test(s)?'Deferred in':/postpon|moved|defer/.test(s)?'Deferred out':/refund|cancel|withdr/.test(s)?'Withdrawn':/later/.test(s)?'Later start':'Active'};
function readPrTab(wb,tab){const ws=wb.Sheets[tab];if(!ws||!ws['!ref'])return [];const R=XLSX.utils.decode_range(ws['!ref']);const out=[];let n=0;
  for(let r=R.s.r;r<=R.e.r;r++){const raw=[];for(let c=0;c<13;c++){const x=ws[XLSX.utils.encode_cell({r,c})];raw.push(x?arDig(cellTxt(x)):'')}
    const c=i=>clean(raw[i])||null;let ph=digits(raw[3]||'');if(ph.length<9)continue;if(ph.length===10&&/^1/.test(ph))ph='0'+ph;
    const dep=String(c(6)||'').replace(/[^\d.]/g,''),full=String(c(7)||'').replace(/[^\d.]/g,''),loc=c(9);
    out.push({ref:c(0),booked_on:c(1),name:c(2),phone:ph,agent:c(4),received_on:c(5),deposit:dep===''?null:+dep,plan:[c(8),full].filter(Boolean).join(' ')||null,location:loc&&!/not decided/i.test(loc)?loc:null,email:c(10),notes:c(12),status:prStatus(c(11)),sort:++n,show_date:null,cell_colors:null})}
  return out}
async function syncPr(rid,src,roundName){const wb=await fetchSheetBook(src.url);if(!wb.Sheets[src.tab])return null;const gone=await rqMoved(roundName);const rows=readPrTab(wb,src.tab).filter(e=>!gone.has(digits(e.phone)));
  const plan=await planSync(roundName,rows);plan.src={url:src.url,tab:src.tab,layout:'pr'};if(!plan.add.length&&!plan.upd.length)return {add:0,upd:0};
  await applySync(roundName,'Cairo',plan);return {add:plan.add.length,upd:plan.upd.length}}

/* ================= leads ================= */
/* a lead counts in a period from the day it was given to the agent (assigned_at); old leads without it use the day they were added */
function givenIn(qb,from,to){const a=startISO(from),b=endISO(to);return qb.or(`and(assigned_at.gte."${a}",assigned_at.lt."${b}"),and(assigned_at.is.null,created_at.gte."${a}",created_at.lt."${b}")`)}
/* agents who left (account deactivated): their New calls and follow-ups are hidden from the working lists */
const goneIds=()=>Object.values(S.profiles||{}).filter(p=>p.active===false).map(p=>p.id);
const hideGone=q=>{const g=goneIds();return g.length?q.or(`agent_id.is.null,agent_id.not.in.(${g.join(',')})`):q};
function leadsQuery(sel,opts,tabOver){
  let qb=S.sb.from('leads').select(sel,opts);const f=S.f;const [from,to]=periodRange();const tab=tabOver||f.tab;
  if(tab==='new')qb=qb.eq('status','New');
  else if(tab==='fu')qb=fuScope(qb).or(dueOr()).not('status','in','("Reserved","Not Interested")');
  else if(tab==='later')qb=fuScope(qb).eq('status','Call Later');
  else if(tab==='res')qb=qb.eq('status','Reserved');
  else if(tab==='stale')qb=staleQ(qb);
  /* booked clients follow the booking date of the period, not the day the number was given */
  const byRes=!f.q.trim()&&Array.isArray(S._resIds)&&(tab==='res'||(tab==='all'&&f.status==='Reserved'));
  /* …plus clients marked Reserved without a booking row (brought over from the old CRM), by the day they were given */
  if(byRes){const x=startISO(from),y=endISO(to);qb=qb.or(`${S._resIds.length?`id.in.(${S._resIds.join(',')}),`:''}and(assigned_at.gte."${x}",assigned_at.lt."${y}"),and(assigned_at.is.null,created_at.gte."${x}",created_at.lt."${y}")`)}
  else if(tab==='all'&&!f.q.trim())qb=givenIn(qb,from,to);
  if(f.status)qb=qb.eq('status',f.status);
  if(f.course)qb=byCourse(qb,f.course);
  if(f.platform)qb=qb.eq('platform',f.platform);
  if(f.agent)qb=f.agent==='none'?qb.is('agent_id',null):qb.eq('agent_id',f.agent);
  else if(['new','fu','later','stale'].includes(tab))qb=hideGone(qb);
  const q=enDigits(f.q).trim().replace(/[%,()*]/g,'');
  if(q){const full=normPhone(q);
    /* a complete mobile number: exact match on the saved formats (fast, uses the phone index) */
    if(full&&/^[\d\s+\-]+$/.test(q)){const core=full.slice(3);qb=qb.in('phone',[full,'0'+core,core,'20'+core])}
    else{const d=q.replace(/\D/g,'').replace(/^0/,'');qb=qb.or(`name.ilike.*${q}*`+(d.length>=4?`,phone.ilike.*${d}*`:''))}}
  return qb;
}
async function loadDue(agent){let q=fuScope(S.sb.from('leads').select('*')).or(dueOr()).not('status','in','("Reserved","Not Interested")').order('follow_up_at',{ascending:true,nullsFirst:false}).order('follow_up').limit(100);
  if(asAgent())q=q.eq('agent_id',S.me.id);else if(agent)q=agent==='none'?q.is('agent_id',null):q.eq('agent_id',agent);else q=hideGone(q);
  const f=S.f;if(f.course)q=byCourse(q,f.course);if(f.platform)q=q.eq('platform',f.platform);return await Q(q)}
async function loadLeads(){
  {const [from,to]=periodRange();try{S._resIds=[...new Set(((await all(()=>S.sb.from('reservations').select('lead_id').gte('res_date',from).lte('res_date',to).neq('status','Cancelled')))||[]).map(x=>x.lead_id).filter(Boolean))]}catch(e){S._resIds=null}}
  const f=S.f;const fu=f.tab==='fu'||f.tab==='later';let qb=leadsQuery('*',{count:'exact'});
  qb=fu?qb.order('follow_up',{ascending:true}).order('follow_up_at',{ascending:true,nullsFirst:true}):qb.order('created_at',{ascending:false});
  const [r,due]=await Promise.all([Q(qb.range(f.page*PAGE,f.page*PAGE+PAGE-1)),
    /* call-backs whose time has come show on top of the new calls, flagged, until someone calls them */
    f.tab==='new'&&!f.page&&!f.q.trim()&&(!f.status||f.status==='New')?loadDue(asAgent()?null:f.agent):Promise.resolve([])]);
  let sq=staleQ(S.sb.from('leads').select('id',{count:'exact',head:true}));if(asAgent())sq=sq.eq('agent_id',S.me.id);else if(f.agent&&f.agent!=='none')sq=sq.eq('agent_id',f.agent);else if(!f.agent)sq=hideGone(sq);if(f.course)sq=byCourse(sq,f.course);if(f.platform)sq=sq.eq('platform',f.platform);
  const TABS=['all','new','stale','later','fu','res'];
  const [stale,...tc]=await Promise.all([Q(sq).then(x=>x.count||0,e=>{console.warn('stale',e);return 0}),
    ...TABS.map(k=>Q(leadsQuery('id',{count:'exact',head:true},k)).then(x=>x.count||0,()=>null))]);
  S.d.leads={rows:r.data,count:r.count,due,stale,tabs:Object.fromEntries(TABS.map((k,i)=>[k,tc[i]]))};
}

/* ---- New client: agents add on themselves, team leaders / admins pick the agent ---- */
function newClientModal(){
  const mgr=isMgr();const ags=mgr?myAgents():[];const meOpt=S.me.role!=='agent';
  S.modal={type:'newclient'};
  openModal(`${mhead('New client')}<div class="mb">
   <div class="row"><div class="field"><label for="nc-name">Name</label><input class="inp" id="nc-name" dir="auto" placeholder="Client name"></div>
    <div class="field"><label for="nc-phone">Mobile <i>*</i></label><input class="inp" id="nc-phone" inputmode="tel" dir="ltr" placeholder="01xxxxxxxxx" data-act-in="nc-phone"></div></div>
   <div id="nc-dup" class="note" style="display:none"></div>
   <div class="row"><div class="field"><label for="nc-course">Course <i>*</i></label><select class="inp" id="nc-course" data-act-ch="nc-course"><option value="">— Select —</option>${courseNames().map(c=>courseOpt(c)).join('')}</select></div>
    <div class="field"><label for="nc-pl">Channel <i>*</i></label><select class="inp" id="nc-pl"><option value="">— Select —</option>${[...platforms(),'WhatsApp','Phone call','Walk-in','Referral'].filter((v,i,a)=>a.indexOf(v)===i).map(c=>`<option>${esc(c)}</option>`).join('')}</select></div></div>
   <div class="row"><div class="field"><label for="nc-city">Governorate</label><select class="inp" id="nc-city"><option value="">—</option>${GOVS.map(g=>`<option>${esc(g)}</option>`).join('')}</select></div>
    ${mgr?`<div class="field"><label for="nc-ag">Agent <i>*</i></label><select class="inp ar" id="nc-ag"><option value="">— Pick an agent —</option>${meOpt?`<option value="${S.me.id}">Me (${esc(S.me.name)})</option>`:''}${ags.filter(a=>a.id!==S.me.id).map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>`:`<div class="field"><label>Agent</label><div class="inp" style="background:var(--bg)">${esc(S.me.name)}</div></div>`}</div>
   <div class="field"><label for="nc-note">Note</label><textarea class="inp" id="nc-note" rows="2" dir="auto" placeholder="What the client asked about (optional)"></textarea></div>
  </div><div class="mf"><button class="btn ghost" data-act="close">Cancel</button><button class="btn pri" data-act="nc-save">Add client</button></div>`);
  setTimeout(()=>$('#nc-phone')&&$('#nc-phone').focus(),50)}
let NC_T=null;
const courseFam=c=>{const x=S.courses.find(k=>k.name===c);return x&&x.parent?x.parent:(c||'')};
/* a number can be a client on several courses: only the client on the SAME course counts as "already here" */
async function ncCheckDup(){const v=$('#nc-phone');const box=$('#nc-dup');if(!v||!box)return null;const ph=ncPhone(v.value);if(!ph){box.style.display='none';return null}
  try{const {data:all,error}=await S.sb.rpc('lead_phone_owner',{p:ph});if(error)throw error;
    const course=($('#nc-course')||{}).value||'';const list=all||[];
    if(!list.length){box.style.display='none';return []}
    const lbl=x=>`<b>${esc(x.course||'no course')}</b> with ${esc(x.agent)} (${esc(x.status)})`;
    if(!course){box.style.display='';box.innerHTML=`ℹ This number is already a client for ${list.map(lbl).join(', ')}. Pick the course: another course adds them as a new client for it; the same course ${isMgr()?'moves that client to the agent you pick':'moves that client to you'}.`;return Object.assign([],{pending:true})}
    const data=list.filter(x=>courseFam(x.course)===courseFam(course));
    if(!data.length){box.style.display='';box.innerHTML=`ℹ Already a client for ${list.map(lbl).join(', ')}. Adding them for <b>${esc(course)}</b> makes a separate client for this course (fine for someone taking two courses).`;return Object.assign([],{second:true})}
    if(!isAdmin()&&data.some(x=>x.status==='Reserved')){const own=data.some(x=>x.status==='Reserved'&&x.agent===S.me.name);box.style.display='';box.innerHTML=own?`⛔ This client already booked ${esc(course)} with you. Find them in your Reserved list.`:`⛔ This client already booked ${esc(course)} with another agent, so you can't add them for it. Pick another course if they want a second one.`;data.blocked=true;return data}
    box.style.display='';box.innerHTML=isMgr()?`⚠ This number is already a client for ${esc(course)} with <b>${esc(data[0].agent)}</b> (${esc(data[0].status)}). Adding it moves it to the agent you pick, as New. It leaves ${esc(data[0].agent)}'s list.`:`⚠ This number is already a client for ${esc(course)}. Adding it moves it to you, as New.`;return data}catch(e){return null}}
async function ncSave(){
  const name=$('#nc-name').value.trim()||'Unknown',raw=$('#nc-phone').value,course=$('#nc-course').value,platform=$('#nc-pl').value,city=$('#nc-city').value||null,note=$('#nc-note').value.trim();
  const phone=ncPhone(raw);if(!phone){toast('Enter a valid mobile number: Egyptian, or with the country code like +966…');$('#nc-phone').focus();return}
  if(!course){toast('Pick the course');$('#nc-course').focus();return}
  if(!platform){toast('Pick the channel');$('#nc-pl').focus();return}
  const agent=isMgr()?$('#nc-ag').value:S.me.id;if(!agent){toast('Pick the agent');$('#nc-ag').focus();return}
  const dup=await ncCheckDup();
  if(dup&&dup.blocked){toast(dup.some(x=>x.status==='Reserved'&&x.agent===S.me.name)?'This client already booked this course with you':'This client already booked this course with another agent');return}
  if(dup&&dup.second){const ok=await guard(()=>Q(S.sb.rpc('add_client_course',{p_phone:phone,p_agent:agent,p_name:name,p_course:course,p_platform:platform,p_city:city,p_note:note||null})),'Client added ✓ (new client for '+course+')');if(ok){closeModal();loadView()}return}
  {const who=pname(agent);if(dup&&dup.length&&dup[0].agent===who){toast(agent===S.me.id?'This client is already in your list for this course — search for the number':'This client is already in '+who+'\'s list for this course');return}}
  const ok=await guard(async()=>{
    if(dup&&dup.length){const {data:n,error}=await S.sb.rpc('claim_lead',{p_phone:phone,p_agent:agent,p_name:name,p_course:course,p_platform:platform,p_city:city,p_note:note||null});if(error)throw error;if(n>0)return true}
    const l=await Q(S.sb.from('leads').insert({name,phone,city,course,platform,status:'New',agent_id:agent,assigned_at:nowISO(),created_by:S.me.id}).select('id').maybeSingle());
    if(!l)throw new Error('This number is already in the system (already with this agent, or booked). Search for it instead.');
    await Q(S.sb.from('lead_events').insert({lead_id:l.id,type:'created',by:S.me.id,comment:note||null,data:{platform,course,agent_id:agent,manual:true}}))},dup&&dup.length?'Client added ✓ (moved from the old agent)':'Client added ✓');
  if(ok){closeModal();loadView()}}
/* ---- Round change log ---- */
const LOG_F={status:'Status',location:'Place',group_id:'Group',name:'Name',phone:'Mobile',agent:'Agent',deposit:'Paid',plan:'Plan',notes:'Notes',booked_on:'Booked on',received_on:'Paid to',email:'Email',round:'Round',source:'Source'};
function logVal(f,v){if(v==null||v==='')return '—';if(f==='group_id')return groupName(v)||('#'+v);return String(v).length>60?String(v).slice(0,60)+'…':String(v)}
function logText(l){const c=l.changes||{};
  if(l.action==='added')return `Added${c.status&&c.status[1]?' as <b>'+esc(c.status[1])+'</b>':''}${c.location&&c.location[1]?' · '+esc(c.location[1]):''}${c.source&&c.source[1]==='system'?' · from a reservation':''}`;
  if(l.action==='removed')return 'Removed from the round';
  return Object.entries(c).map(([f,[o,n]])=>`${esc(LOG_F[f]||f)}: <span style="color:var(--muted)">${esc(logVal(f,o))}</span> → <b>${esc(logVal(f,n))}</b>`).join('<br>')}
async function roundLogModal(){const r=(S.d.rounds.rounds||[]).find(x=>x.id===S.rd.round);if(!r)return;
  openModal(`${mhead('Changes · '+esc(r.name))}<div class="mb"><div class="empty"><span class="spin"></span></div></div>`,true);
  let L;try{L=await Q(S.sb.from('round_entry_log').select('*').eq('round_id',r.id).order('at',{ascending:false}).limit(500))}catch(e){toast(errMsg(e));closeModal();return}
  S.modal={type:'rlog',L};renderRoundLog()}
function renderRoundLog(){const m=S.modal;if(!m||m.type!=='rlog')return;const q=AR(m.q||'').toLowerCase();
  const L=m.L.filter(l=>!q||AR([l.person,l.phone,l.by_name,JSON.stringify(l.changes)].join(' ')).toLowerCase().includes(q));
  const body=$('#modal-root .mb');if(!body)return;
  body.innerHTML=`<div class="row"><input class="inp" id="rl-q" placeholder="Search by student, number or who made the change…" value="${esc(m.q||'')}" style="flex:1"></div>
   <div class="hint">Every add, edit, move and removal in this round, newest first (last 500). Changes made before this log was switched on are not listed.</div>
   ${L.length?`<div style="overflow:auto;max-height:60vh"><table><thead><tr><th>When</th><th>Who</th><th>Student</th><th>What changed</th></tr></thead><tbody>
   ${L.map(l=>`<tr><td class="num" style="white-space:nowrap">${esc(fmtDay(dayOf(l.at)))} ${esc(fmtTime(l.at))}</td><td>${esc(l.by_name||'System')}</td><td class="ar" dir="auto">${esc(l.person||'')}<div class="hint" dir="ltr">${esc(l.phone||'')}</div></td><td style="font-size:13px">${logText(l)}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">No changes recorded yet.</div>'}`;
  const i=$('#rl-q');if(i&&m.focus){i.focus();i.setSelectionRange(i.value.length,i.value.length)}}

/* ---- Backups (admin) ---- */
async function loadBackups(){if(!isAdmin())return;try{const b=await all(()=>S.sb.from('backup_snapshots').select('day,tbl,rows,created_at').order('day',{ascending:false}));const by={};b.forEach(x=>{const d=by[x.day]||(by[x.day]={day:x.day,tables:0,rows:0,at:x.created_at});d.tables++;d.rows+=x.rows;if(x.created_at>d.at)d.at=x.created_at});S.d.backups=Object.values(by)}catch(e){S.d.backups=null}}
function backupsView(){if(!isAdmin())return '';const B=S.d.backups;
  return `<div class="card" id="backups"><div class="row"><h2>Backups</h2><div class="sp"></div><button class="btn sm" data-act="bk-now">Back up now</button></div>
  <div class="hint">A full copy of every table is saved automatically every night at 3 AM and kept for 30 days. Download any day as an Excel file (one sheet per table).</div>
  ${B==null?'<div class="hint">Backups are not available yet.</div>':B.length?`<table><thead><tr><th>Day</th><th class="num">Tables</th><th class="num">Rows</th><th>Saved at</th><th></th></tr></thead><tbody>
  ${B.map(d=>`<tr><td>${esc(fmtDay(d.day))}</td><td class="num">${d.tables}</td><td class="num">${d.rows.toLocaleString()}</td><td class="num">${esc(fmtTime(d.at))}</td><td><button class="btn sm" data-act="bk-xls" data-d="${d.day}">⬇ Excel</button></td></tr>`).join('')}</tbody></table>`:'<div class="hint">No backup yet — the first one runs tonight, or press “Back up now”.</div>'}</div>`}
async function backupXls(day){toast('Preparing the backup file…');
  const rows=await all(()=>S.sb.from('backup_snapshots').select('tbl,rows,data').eq('day',day).order('tbl'));const wb=XLSX.utils.book_new();
  rows.forEach(t=>{const data=(t.data||[]).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v!==null&&typeof v==='object'?JSON.stringify(v):v])));
    const ws=XLSX.utils.json_to_sheet(data.length?data:[{empty:''}]);XLSX.utils.book_append_sheet(wb,ws,t.tbl.slice(0,31))});
  XLSX.writeFile(wb,'sales-backup-'+day+'.xlsx');toast('Backup downloaded ✓')}

/* ---- Insights ---- */
async function loadInsights(){const [from,to]=periodRange();const I=S.ins||(S.ins={by:'agent',open:null});
  const [leads,res,ents]=await Promise.all([
    all(()=>givenIn(S.sb.from('leads').select('id,agent_id,platform,course,created_at'),from,to)),
    all(()=>S.sb.from('reservations').select('id,lead_id,agent_id,status,course').neq('status','Cancelled')),
    hasRounds()?all(()=>S.sb.from('round_entries').select('id,round_id,reservation_id,status,deposit,location,group_id,notes')):Promise.resolve([])]);
  const rounds=hasRounds()?await Q(S.sb.from('rounds').select('id,name,status,region')):[];
  S.d.insights={leads,res,ents,rounds}}
function insightsView(){const D=S.d.insights;if(!D)return '<div class="empty"><span class="spin"></span></div>';const I=S.ins;
  const pct=(a,b)=>b?Math.round(a*100/b)+'%':'—';const money=n=>Math.round(n||0).toLocaleString()+' EGP';
  /* conversion */
  const resByLead={};D.res.forEach(r=>{if(r.lead_id)resByLead[r.lead_id]=r});const entByRes={};D.ents.forEach(e=>{if(e.reservation_id)entByRes[e.reservation_id]=e});
  const keyOf=l=>I.by==='agent'?((S.profiles[l.agent_id]||{}).name||'Unassigned'):I.by==='channel'?(l.platform||'—'):(l.course||'—');
  const G={};D.leads.forEach(l=>{const k=keyOf(l);const g=G[k]||(G[k]={k,leads:0,res:0,att:0});g.leads++;const r=resByLead[l.id];if(r&&r.status!=='Refunded'){g.res++;const e=entByRes[r.id];if(e&&inRound(e))g.att++}});
  const rows=Object.values(G).sort((a,b)=>b.res-a.res||b.leads-a.leads);const T=rows.reduce((t,g)=>({leads:t.leads+g.leads,res:t.res+g.res,att:t.att+g.att}),{leads:0,res:0,att:0});
  const conv=`<div class="card" style="padding:0"><div style="padding:16px 16px 8px"><div class="row"><h2>Conversion · ${esc(periodName())}</h2><div class="sp"></div>
   <div class="seg">${[['agent','By agent'],['channel','By channel'],['course','By course']].map(([k,t])=>`<button data-act="ins-by" data-k="${k}" class="${I.by===k?'on':''}">${t}</button>`).join('')}</div></div>
   <div class="hint">Leads that came in during the period → how many booked → how many are attending a round now. Bookings that only exist in the rounds sheets (no lead in the system) are not counted here.</div></div>
   ${rows.length?`<div style="overflow-x:auto"><table><thead><tr><th>${I.by==='agent'?'Agent':I.by==='channel'?'Channel':'Course'}</th><th class="num">Leads</th><th class="num">Booked</th><th class="num">Lead → booked</th><th class="num">Attending</th><th class="num">Booked → attending</th><th class="num">Lead → attending</th></tr></thead><tbody>
   ${rows.map(g=>`<tr><td class="ar" dir="auto">${esc(g.k)}</td><td class="num">${g.leads}</td><td class="num">${g.res}</td><td class="num"><b>${pct(g.res,g.leads)}</b></td><td class="num">${g.att}</td><td class="num">${pct(g.att,g.res)}</td><td class="num"><b>${pct(g.att,g.leads)}</b></td></tr>`).join('')}
   <tr class="tot"><td><b>Total</b></td><td class="num"><b>${T.leads}</b></td><td class="num"><b>${T.res}</b></td><td class="num"><b>${pct(T.res,T.leads)}</b></td><td class="num"><b>${T.att}</b></td><td class="num"><b>${pct(T.att,T.res)}</b></td><td class="num"><b>${pct(T.att,T.leads)}</b></td></tr></tbody></table></div>`:'<div class="empty">No leads came in during this period.</div>'}</div>`;
  if(!hasRounds())return `<div class="head"><div><h1>Insights</h1></div></div>${conv}`;
  /* rounds: money + deferral / withdrawal */
  const rs=D.rounds.slice().sort((a,b)=>(rnum(b.name)||0)-(rnum(a.name)||0)||a.name.localeCompare(b.name));
  const stat=es=>{const n=es.length,c=s=>es.filter(e=>e.status===s).length;const dep=f=>es.filter(f).reduce((t,e)=>t+(+e.deposit||0),0);
    return {n,att:es.filter(inRound).length,dout:c('Deferred out'),wd:c('Withdrawn'),ref:c('Refunded'),later:c('Later start'),din:c('Deferred in'),
      paidAtt:dep(inRound),paidOut:dep(e=>!inRound(e)&&e.status!=='Refunded'),paidRef:dep(e=>e.status==='Refunded')}};
  /* people who deferred out of a round now live in the later round; find them by the note "تأجيل من راوند N" */
  const rById=Object.fromEntries(rs.map(r=>[r.id,r]));
  const movedFrom=r=>{const n=rnum(r.name);if(!n)return [];const pats=['من راوند '+AR_DIG(n),'من راوند '+n,'من لراوند '+AR_DIG(n),'من round '+n,'تاجيل من راوند '+AR_DIG(n)].map(x=>AR(x).toLowerCase());
    return D.ents.filter(e=>{if(e.round_id===r.id||!e.notes)return false;const o=rById[e.round_id];if(o&&rnum(o.name)&&rnum(o.name)<=n)return false;const t=AR(e.notes).toLowerCase();return pats.some(p=>t.includes(p))})};
  const R=rs.map(r=>{const es=D.ents.filter(e=>e.round_id===r.id);const s=stat(es);const mv=movedFrom(r).length;s.n+=mv;s.dout+=mv;s.moved=mv;return {r,es,s}}).filter(x=>x.s.n);
  const moneyCard=`<div class="card" style="padding:0"><div style="padding:16px 16px 8px"><h2>Money recorded per round</h2>
   <div class="hint">Sum of the “paid” column for each student (the deposit or first payment written in the sheet, or the amount saved on the reservation). Installments paid later are not tracked yet.</div></div>
   <div style="overflow-x:auto"><table><thead><tr><th>Round</th><th class="num">Attending</th><th class="num">Paid by attending</th><th class="num">Paid by not attending</th><th class="num">Total recorded</th></tr></thead><tbody>
   ${R.map(({r,s})=>`<tr><td>${esc(r.name)}${r.status==='Closed'?' <span class="hint">(closed)</span>':''}</td><td class="num">${s.att}</td><td class="num">${money(s.paidAtt)}</td><td class="num">${money(s.paidOut)}</td><td class="num"><b>${money(s.paidAtt+s.paidOut)}</b></td></tr>`).join('')}
   </tbody></table></div></div>`;
  const rateRow=(lbl,s,attrs='')=>`<tr ${attrs}><td class="ar" dir="auto">${lbl}</td><td class="num">${s.n}</td><td class="num">${s.att} <span class="hint">${pct(s.att,s.n)}</span></td><td class="num">${s.dout} <span class="hint">${pct(s.dout,s.n)}</span></td><td class="num">${s.wd} <span class="hint">${pct(s.wd,s.n)}</span></td><td class="num">${s.ref||''}</td><td class="num">${s.later||''}</td></tr>`;
  const rates=`<div class="card" style="padding:0"><div style="padding:16px 16px 8px"><h2>Deferrals & withdrawals</h2>
   <div class="hint">Out of everyone who booked the round. “Deferred” = moved on to a later round (counted from the note “تأجيل من راوند …” on their row in the later round). Click a round to see each place — the place split only covers people still listed in the round.</div></div>
   <div style="overflow-x:auto"><table><thead><tr><th>Round / place</th><th class="num">People</th><th class="num">Attending</th><th class="num">Deferred</th><th class="num">Withdrawn</th><th class="num">Refunded</th><th class="num">Starts later</th></tr></thead><tbody>
   ${R.map(({r,es,s})=>{let h=rateRow(`<b>${I.open===r.id?'▾':'▸'} ${esc(r.name)}</b>`,s,`class="click" data-act="ins-open" data-id="${r.id}"`);
     if(I.open===r.id){const Gp=roundGroups(es,r.name);Gp.tabs.forEach(t=>{h+=rateRow('&nbsp;&nbsp;&nbsp;'+esc(t.label),stat(es.filter(e=>Gp.tabOf(e)===t.key)),'style="background:var(--soft,#f8fafc)"')});if(Gp.none.length)h+=rateRow('&nbsp;&nbsp;&nbsp;'+esc(NONE_LBL),stat(Gp.none),'style="background:var(--soft,#f8fafc)"')}return h}).join('')}
   </tbody></table></div></div>`;
  return `<div class="head"><div><h1>Insights</h1><div class="sub">Conversion follows the period at the top; the round tables cover each whole round.</div></div></div>${conv}${moneyCard}${rates}`}

/* ---- course prices: cash / installments, with time-limited offers ---- */
const PLAN_KEY=p=>/قسط|inst/i.test(p||'')?'inst':'cash';
const basePrice=(c,k)=>{if(!c)return null;const v=k==='inst'?c.inst_price:(c.cash_price??c.price);return v==null||v===''?null:+v};
function offerFor(course,day){day=day||today();return (S.offers||[]).filter(o=>o.active&&o.course===course&&o.starts<=day&&(!o.ends||o.ends>=day)).sort((a,b)=>b.starts.localeCompare(a.starts))[0]||null}
function priceFor(course,plan,day){const c=S.courses.find(x=>x.name===course);const k=PLAN_KEY(plan);const base=basePrice(c,k);const o=offerFor(course,day);
  const op=o?(k==='inst'?o.inst_price:o.cash_price):null;return {price:op!=null&&op!==''?+op:base,base,offer:op!=null&&op!==''?o:null,k}}
function offerState(o){const t=today();if(!o.active)return ['Stopped',''];if(o.starts>t)return ['Starts '+fmtDay(o.starts),'blue'];if(o.ends&&o.ends<t)return ['Ended','gray'];return ['Running now','green']}
function priceHint(course,plan){if(!course)return '';const c=priceFor(course,'كاش'),i=priceFor(course,'قسط');const sel=plan?priceFor(course,plan):null;
  const fmt=x=>x.price!=null?egp(x.price)+(x.offer?` <s style="color:var(--muted)">${x.base!=null?egp(x.base):''}</s>`:''):'—';
  const o=c.offer||i.offer;
  return `Cash ${fmt(c)} · Installments ${fmt(i)}${o?` · <b style="color:#15803d">Offer: ${esc(o.title||'Special price')}${o.ends?' until '+esc(fmtDay(o.ends)):''}</b>`:''}${sel&&sel.price!=null?`<br>This booking: <b>${egp(sel.price)}</b> (${sel.k==='inst'?'installments':'cash'})`:''}`}
function updResPrice(){const h=$('#r-price-h');if(!h)return;const course=$('#r-course').value,plan=$('#r-plan').value;h.innerHTML=priceHint(course,plan);
  const a=$('#r-amt');if(a){const pf=priceFor(course,plan||'كاش');a.placeholder=pf.price!=null?String(pf.price):''}
  [['#r-pc','كاش'],['#r-pi','قسط']].forEach(([sel,pl])=>{const el=$(sel);if(!el)return;const pf=priceFor(course,pl);if(pf.price!=null&&(!el.value||el.dataset.auto==='1')){el.value=pf.price;el.dataset.auto='1'}});}
function offersView(){if(!isAdmin())return '';const O=S.offers||[];
  return `<div class="card" style="padding:0" id="offers"><div style="padding:16px 16px 8px" class="row"><h2>Offers</h2><div class="sp"></div><button class="btn sm pri" data-act="of-new">+ New offer</button></div>
  <div class="hint" style="padding:0 16px 8px">A special cash / installments price for a course between two dates. While it runs, new reservations take the offer price automatically; when it ends, the normal price comes back.</div>
  ${O.length?`<div style="overflow-x:auto"><table><thead><tr><th>Course</th><th>Offer</th><th class="num">Cash</th><th class="num">Installments</th><th>From</th><th>To</th><th>Status</th><th></th></tr></thead><tbody>
  ${O.map(o=>{const [st,cls]=offerState(o);return `<tr><td>${esc(o.course)}</td><td>${esc(o.title||'—')}</td><td class="num">${o.cash_price!=null?egp(o.cash_price):'—'}</td><td class="num">${o.inst_price!=null?egp(o.inst_price):'—'}</td><td class="num">${esc(fmtDay(o.starts))}</td><td class="num">${o.ends?esc(fmtDay(o.ends)):'Until stopped'}</td><td><span class="pill ${cls}">${st}</span></td>
   <td style="white-space:nowrap"><button class="btn sm" data-act="of-edit" data-id="${o.id}">Edit</button> <button class="btn sm" data-act="of-toggle" data-id="${o.id}">${o.active?'Stop':'Resume'}</button> <button class="btn sm ghost" data-act="of-del" data-id="${o.id}" aria-label="Delete offer">✕</button></td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty">No offers yet.</div>'}</div>`}
function offerModal(id){const o=id?(S.offers||[]).find(x=>x.id===id):null;S.modal={type:'offer',id:id||null};
  openModal(`${mhead(o?'Edit offer':'New offer')}<div class="mb">
   <div class="row"><div class="field"><label for="of-course">Course <i>*</i></label><select class="inp" id="of-course">${S.courses.filter(c=>c.active||(o&&o.course===c.name)).map(c=>`<option ${o&&o.course===c.name?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="of-title">Offer name</label><input class="inp" id="of-title" dir="auto" placeholder="e.g. Black Friday" value="${esc(o?o.title||'':'')}"></div></div>
   <div class="row"><div class="field"><label for="of-cash">Cash price (EGP)</label><input class="inp num" type="number" min="0" id="of-cash" value="${o&&o.cash_price!=null?o.cash_price:''}"></div>
    <div class="field"><label for="of-inst">Installments price (EGP)</label><input class="inp num" type="number" min="0" id="of-inst" value="${o&&o.inst_price!=null?o.inst_price:''}"></div></div>
   <div class="hint">Leave one empty to keep the normal price for that plan.</div>
   <div class="row"><div class="field"><label for="of-from">Starts <i>*</i></label><input class="inp" type="date" id="of-from" value="${o?o.starts:today()}"></div>
    <div class="field"><label for="of-to">Ends</label><input class="inp" type="date" id="of-to" value="${o&&o.ends?o.ends:''}"><div class="hint">Empty = runs until you stop it.</div></div></div>
   <div class="field"><label for="of-note">Note</label><input class="inp" id="of-note" dir="auto" value="${esc(o?o.note||'':'')}"></div>
  </div><div class="mf"><button class="btn ghost" data-act="close">Cancel</button><button class="btn pri" data-act="of-save">Save offer</button></div>`)}
async function offerSave(){const m=S.modal;const num=id=>{const v=$(id).value;return v===''?null:+v};
  const v={course:$('#of-course').value,title:$('#of-title').value.trim()||null,cash_price:num('#of-cash'),inst_price:num('#of-inst'),starts:$('#of-from').value,ends:$('#of-to').value||null,note:$('#of-note').value.trim()||null};
  if(!v.course||!v.starts){toast('Pick the course and the start date');return}
  if(v.cash_price==null&&v.inst_price==null){toast('Enter at least one offer price');return}
  if(v.ends&&v.ends<v.starts){toast('The end date is before the start date');return}
  const clash=(S.offers||[]).find(o=>o.id!==m.id&&o.active&&o.course===v.course&&o.starts<=(v.ends||'9999-12-31')&&(!o.ends||o.ends>=v.starts));
  if(clash){toast(`Another offer for ${v.course} runs in these dates (${clash.title||'offer'}) — stop it or change the dates`);return}
  const ok=await guard(()=>m.id?Q(S.sb.from('course_offers').update(v).eq('id',m.id)):Q(S.sb.from('course_offers').insert({...v,active:true,created_by:S.me.id})),'Offer saved ✓');
  if(ok){closeModal();await loadRef();render()}}
function leadsView(){
  const D=S.d.leads;const f=S.f;const mgr=isMgr();const t=today();
  const tabs=[['all','All (by period)'],['new','New calls'],['stale',`🕒 No call for ${STALE_H}h+`],['later','⏰ Call later'],['fu','Follow-ups'],['res','Reserved']];
  const tc=k=>{const n=D&&D.tabs?D.tabs[k]:null;return n==null?'':` <span class="tcount">${n.toLocaleString('en')}</span>`};
  const count=D?D.count:0;const pages=Math.max(1,Math.ceil(count/PAGE));
  return `<div class="head"><div><h1>${asAgent()?'My Leads':S.me.role==='tl'?'Team Leads':'All Leads'}</h1><div class="sub">${D?plural(count,'lead'):'Loading…'}</div></div><div class="sp"></div>
   <button class="btn pri" data-act="nc-open">+ New client</button>${mgr?`<button class="btn" data-act="leads-csv">Export CSV</button><a class="btn" href="#import">+ Import leads</a>`:''}</div>
  ${D&&D.stale&&f.tab!=='stale'?`<div class="note bad row" style="justify-content:space-between"><span><b>${plural(D.stale,'lead')}</b> ${asAgent()?'given to you':'given to agents'} more than ${STALE_H} hours ago ${D.stale===1?'has':'have'} not been called yet.</span><button class="btn sm pri" data-act="tab" data-k="stale">Show them</button></div>`:''}
  <div class="tabs">${tabs.map(([k,t])=>`<button data-act="tab" data-k="${k}" class="${f.tab===k?'on':''}">${t}${tc(k)}</button>`).join('')}</div>
  <div class="row"><input class="inp" id="f-q" data-in="q" placeholder="Search by name or number…" value="${esc(f.q)}" style="flex:2;min-width:180px">
   <select class="inp" data-ch="f.status" id="f-st"><option value="">All statuses</option>${STATUSES.map(s=>`<option ${f.status===s.k?'selected':''}>${s.k}</option>`).join('')}</select>
   <select class="inp" data-ch="f.course" id="f-co"><option value="">All courses</option>${courseNames().map(x=>courseOpt(x,f.course===x)).join('')}</select>
   <select class="inp" data-ch="f.platform" id="f-pl"><option value="">All channels</option>${filterPlatforms().map(x=>`<option ${f.platform===x?'selected':''}>${esc(x)}</option>`).join('')}</select>
   ${mgr?`<select class="inp ar" data-ch="f.agent" id="f-ag"><option value="">All agents</option>${isAdmin()?`<option value="none" ${f.agent==='none'?'selected':''}>Unassigned</option>`:''}${filterAgents().map(a=>`<option value="${a.id}" ${f.agent===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select>`:''}</div>
  ${mgr&&S.sel.size?`<div class="note info row">${plural(S.sel.size,'lead')} selected · Move to <select class="inp ar" id="bulk-to"><option value="">— Pick an agent —</option>${myAgents().map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select><button class="btn sm pri" data-act="bulk-move">Move</button><button class="btn sm" data-act="sel-clear">Clear</button></div>`:''}
  <div class="tbl-wrap"><table class="cards"><thead><tr>${mgr?'<th><input type="checkbox" data-act="sel-all" aria-label="Select all on this page"></th>':''}<th>Client</th><th>Course · Channel</th>${mgr?'<th>Agent</th>':''}<th>Status</th><th>Last call</th><th>Calls</th><th>Follow-up</th><th>Came in</th><th></th></tr></thead><tbody>
  ${D?(D.due||[]).concat(D.rows).map(l=>`<tr class="click" data-act="client" data-id="${l.id}">
   ${mgr?`<td data-act="noop"><input type="checkbox" data-act="sel" data-id="${l.id}" ${S.sel.has(l.id)?'checked':''} aria-label="Select"></td>`:''}
   <td data-l="Client"><div><span><bdi><b class="ar">${esc(l.name||'Unknown')}</b></bdi>${fuMark(l)}</span><span class="s num">${esc(l.phone)}</span>${l.city?`<span class="s">${esc(l.city)}</span>`:''}</div></td>
   <td data-l="Course"><div>${esc(l.course||'—')}<span class="s">${esc(l.platform||'')}</span></div></td>
   ${mgr?`<td data-l="Agent" class="ar">${esc(l.agent_id||!l.legacy_agent?pname(l.agent_id):l.legacy_agent+' (CRM)')}</td>`:''}
   <td data-l="Status"><div>${pill(l.status)}${l.status==='Not Interested'&&l.lost_reason?`<span class="s">${esc(l.lost_reason)}</span>`:''}${l.group_id?`<span class="s">In group: ${esc(groupName(l.group_id))}</span>`:''}</div></td>
   <td data-l="Last call">${l.last_call_at?fmtWhen(l.last_call_at):'<span class="s">Not called yet</span>'}</td>
   <td data-l="Calls" class="n">${l.calls_count||0}</td>
   <td data-l="Follow-up">${l.follow_up?`<span class="${fuDue(l)?'fu-due':''}">${esc(fuLabel(l))}</span>`:'—'}</td>
   <td data-l="Came in" class="num">${fmtDay(dayOf(l.created_at))}</td>
   <td><button class="btn sm pri" data-act="call" data-id="${l.id}">Call</button></td></tr>`).join('')||`<tr><td colspan="10" class="empty">No leads here</td></tr>`:`<tr><td colspan="10" class="empty"><span class="spin"></span></td></tr>`}
  </tbody></table></div>
  ${pages>1?`<div class="pager">Page ${f.page+1} of ${pages}<button class="btn sm" data-act="pg" data-d="-1" ${f.page?'':'disabled'}>Previous</button><button class="btn sm" data-act="pg" data-d="1" ${f.page<pages-1?'':'disabled'}>Next</button></div>`:''}`;
}
async function getLeadFull(id){
  const [lead,events,res]=await Promise.all([Q(S.sb.from('leads').select('*').eq('id',id).single()),Q(S.sb.from('lead_events').select('*').eq('lead_id',id).order('at')),Q(S.sb.from('reservations').select('*').eq('lead_id',id).order('created_at'))]);
  const pays=res.length?await Q(S.sb.from('reservation_payments').select('*').in('reservation_id',res.map(r=>r.id)).order('created_at')):[];
  res.forEach(r=>r.payments=pays.filter(p=>p.reservation_id===r.id));
  /* a number given to a new agent looks brand new to them: only the admin sees what happened before it was given to them */
  if(!isAdmin()){const since=new Date(lead.assigned_at||lead.created_at).getTime()-5000;
    const mine=events.filter(e=>new Date(e.at).getTime()>=since&&e.type!=='reassigned');events.length=0;events.push(...mine);
    if(lead.assigned_at&&new Date(lead.created_at).getTime()<since){lead.lost_reason=null}}
  return {lead,events,res};
}
function resBalance(r){const price=r.price!=null?+r.price:null;const paid=+r.amount||0;const closed=['Refunded','Cancelled'].includes(r.status);
  if(price==null)return {price,paid,over:0,remain:0,closed};return {price,paid,over:!closed&&paid>price?paid-price:0,remain:!closed&&paid<price?price-paid:0,closed}}
function balancePill(r){const b=resBalance(r);if(b.closed)return `<span class="pill ${RSTATUS[r.status]||''}">${esc(r.status)}</span>`;if(b.over)return `<span class="pill amber">Refund due ${egp(b.over)}</span>`;if(b.remain)return `<span class="pill">Remaining ${egp(b.remain)}</span>`;if(b.price!=null)return '<span class="pill green">Fully paid</span>';return '<span class="hint">No course price</span>'}
function resCard(r,leadId){const b=resBalance(r);
  return `<div class="card" style="padding:12px;display:flex;flex-direction:column;gap:8px"><div class="row" style="justify-content:space-between"><b><span class="num">${esc(r.code)}</span> · ${esc(r.course||'')}</b><span>${r.group_id?esc(groupName(r.group_id)):r.round_name?`${esc(r.round_name)} · <span class="pill amber">Group not chosen</span>`:'<span class="pill amber">No group yet</span>'} <span class="pill ${RSTATUS[r.status]||''}">${esc(r.status)}</span></span></div>
   <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr))">${kpi('Course price',b.price!=null?egp(b.price):'—')}${kpi('Paid (net)',egp(b.paid))}${kpi('Refunded',egp(r.refunded||0))}<div class="kpi"><span>Balance</span><div style="margin-top:6px">${balancePill(r)}</div></div></div>
   ${(r.payments||[]).length?`<div class="tbl-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Method</th><th>Note</th><th>By</th><th>Screenshot</th></tr></thead><tbody>${r.payments.map(p=>`<tr><td class="num">${fmtDay(p.pay_date)}</td><td>${p.kind==='refund'?`<span class="pill red">Refund${p.refund_reason?' · '+esc(p.refund_reason):''}</span>`:'<span class="pill green">Payment</span>'}</td><td class="n">${p.kind==='refund'?'−':''}${egp(p.amount)}</td><td>${esc(p.method||'')}${p.kind==='refund'&&(p.refund_phone||p.refund_name)?`<span class="s num">to ${esc(p.refund_phone||'')}</span><span class="s ar">${esc(p.refund_name||'')}</span>`:''}</td><td class="ar" dir="auto">${p.refund_why?`<b>Why:</b> ${esc(p.refund_why)}`:''}${p.refund_why&&p.note?'<br>':''}${esc(p.note||'')}</td><td class="ar">${esc(pname(p.by))}</td><td>${proofCell(p.proof_path,'res',p.id)}</td></tr>`).join('')}</tbody></table></div>`:''}
   ${b.closed?'':`<div class="row"><button class="btn sm" data-act="pay-add" data-id="${r.id}" data-l="${leadId}">+ Add payment</button>${b.over?`<button class="btn sm pri" data-act="refund" data-id="${r.id}" data-l="${leadId}" data-k="overpaid">Refund overpayment ${egp(b.over)}</button>`:''}${b.paid>0?`<button class="btn sm bad" data-act="refund" data-id="${r.id}" data-l="${leadId}" data-k="refund">Refund</button>`:''}</div>`}</div>`}
async function payModal(resId,leadId,kind){
  const r=(await Q(S.sb.from('reservations').select('*').eq('id',resId).single()));const b=resBalance(r);
  S.modal={type:'pay',resId:+resId,leadId,kind,res:r};
  if(kind==='refund')kind=b.over>0?'overpaid':'cancel';S.modal.kind=kind;
  const refund=kind!=='payment';
  const def=kind==='overpaid'?b.over:kind==='cancel'?b.paid:b.remain||'';
  if(!refund){openModal(`${mhead('Add payment · '+esc(r.code))}<div class="mb">
   <div class="hint">Course price ${b.price!=null?egp(b.price):'—'} · paid so far ${egp(b.paid)}${b.over?' · overpaid by '+egp(b.over):b.remain?' · remaining '+egp(b.remain):''}</div>
   <div class="row"><div class="field"><label for="py-amt">Amount (EGP) <i>*</i></label><input type="number" min="1" class="inp num" id="py-amt" value="${esc(def)}"></div>
    <div class="field"><label for="py-meth">Method</label><select class="inp" id="py-meth">${METHODS.map(m=>`<option>${m}</option>`).join('')}</select></div>
    <div class="field"><label for="py-date">Date</label><input type="date" class="inp" id="py-date" value="${today()}"></div></div>
   <div class="field"><label for="py-note">Note</label><input class="inp ar" dir="auto" id="py-note"></div>
   ${proofInput('py-proof')}
  </div><div class="mf"><button class="btn pri" data-act="pay-save">Save payment</button><button class="btn" data-act="close">Cancel</button></div>`);return}
  return refundReqModal(r,b,kind,leadId);
}

/* ================= yearly calendar: rounds, events, other (admins edit, everyone views) ================= */
const CAL_K={round:'Round',event:'Event',other:'Other'};
const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const WD=['Sat','Sun','Mon','Tue','Wed','Thu','Fri'];
const isoD=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
function calInit(){const n=new Date();S.cal=S.cal||{year:n.getFullYear(),month:n.getMonth(),mode:'year',kind:''};return S.cal}
async function loadCal(){calInit();const y=S.cal.year;
  S.d.cal=(await Q(S.sb.from('calendar_items').select('*').gte('start_date',(y-1)+'-01-01').lte('start_date',(y+1)+'-12-31').order('start_date'))||[]);S.d.calY=y}
function calAll(){const L=(S.d.cal||[]).map(i=>({...i,src:'cal'}));
  const seen=new Set(L.filter(i=>i.kind==='round').map(i=>(i.title+'|'+i.start_date).toLowerCase()));
  (S.groups||[]).filter(g=>g.start_date).forEach(g=>{if(!seen.has((g.name+'|'+g.start_date).toLowerCase()))L.push({id:'g'+g.id,kind:'round',title:g.name,start_date:g.start_date,course:g.course,location:[g.location,g.schedule].filter(Boolean).join(' · '),src:'group'})});
  const f=S.cal.kind;return L.filter(i=>!f||i.kind===f).sort((a,b)=>a.start_date<b.start_date?-1:a.start_date>b.start_date?1:0)}
function calMap(L){const M={};L.forEach(i=>{let d=parseD(i.start_date);const e=i.end_date||i.start_date;for(let n=0;n<400&&isoD(d)<=e;n++){(M[isoD(d)]=M[isoD(d)]||[]).push(i);d.setDate(d.getDate()+1)}});return M}
const KORD={round:0,event:1,other:2};
function calDate(i){const f=d=>parseD(d).toLocaleDateString('en-GB',{day:'numeric',month:'short'});return i.end_date&&i.end_date!==i.start_date?f(i.start_date)+' – '+f(i.end_date):parseD(i.start_date).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})}
function calCount(i){const t=today(),e=i.end_date||i.start_date;if(i.start_date<=t&&e>=t)return '<span class="cd live">Now</span>';
  const n=Math.round((parseD(i.start_date)-parseD(t))/864e5);if(n<0)return '';return `<span class="cd ${n<=7?'soon':''}">${n===1?'Tomorrow':n<=60?'in '+n+' days':'in '+Math.round(n/30)+' months'}</span>`}
const calSub=i=>[i.course,i.location].filter(Boolean).join(' · ');
function weeks(y,m){const first=new Date(y,m,1);const lead=(first.getDay()+1)%7;const start=new Date(y,m,1-lead);const cells=[];const n=Math.ceil((lead+new Date(y,m+1,0).getDate())/7)*7;for(let k=0;k<n;k++){cells.push(new Date(start.getFullYear(),start.getMonth(),start.getDate()+k))}return cells}
function miniMonth(y,m,M,L){const t=today(),ms=`${y}-${String(m+1).padStart(2,'0')}`;const now=new Date();
  const it=L.filter(i=>i.start_date.slice(0,7)<=ms&&(i.end_date||i.start_date).slice(0,7)>=ms);
  const cells=weeks(y,m).map(d=>{const k=isoD(d),off=d.getMonth()!==m,its=off?[]:(M[k]||[]);const kinds=[...new Set(its.map(i=>i.kind))].sort((a,b)=>KORD[a]-KORD[b]);
    return `<button class="mm-d ${off?'off':''} ${its.length?'has k-'+kinds[0]:''} ${k===t&&!off?'today':''}" ${its.length?`data-act="cal-day" data-d="${k}" title="${esc(its.map(i=>i.title).join(' · '))}"`:'tabindex="-1"'}>${d.getDate()}${kinds.length>1?`<span class="dots">${kinds.map(x=>`<i class="${x}"></i>`).join('')}</span>`:''}</button>`}).join('');
  return `<div class="mm ${y===now.getFullYear()&&m===now.getMonth()?'now':''}"><div class="mm-h"><button data-act="cal-month" data-m="${m}" title="Open ${MONTHS[m]}">${MONTHS[m]}</button>${it.length?`<span class="n">${it.length}</span>`:''}</div>
   <div class="mm-g">${WD.map(w=>`<div class="wd">${w[0]}</div>`).join('')}${cells}</div>
   ${it.length?`<div class="mm-list">${it.slice(0,3).map(i=>`<button class="ychip" data-act="cal-open" data-id="${i.id}"><span class="cdot ${i.kind}"></span><span class="t" dir="auto">${esc(i.title)}</span><span class="d">${esc(parseD(i.start_date).getDate()+' '+MONTHS[+i.start_date.slice(5,7)-1].slice(0,3))}</span></button>`).join('')}${it.length>3?`<button class="more" data-act="cal-month" data-m="${m}">+${it.length-3} more</button>`:''}</div>`:''}</div>`}
function bigMonth(y,m,M){const t=today();
  const cells=weeks(y,m).map(d=>{const k=isoD(d),off=d.getMonth()!==m,its=(M[k]||[]).slice().sort((a,b)=>KORD[a.kind]-KORD[b.kind]);
    return `<div class="big-c ${off?'off':''} ${k===t?'today':''}"><div style="display:flex;align-items:center"><span class="dn">${d.getDate()}</span>${isAdmin()?`<button class="addd" data-act="cal-new" data-d="${k}" title="Add on this day" aria-label="Add on ${k}">+</button>`:''}</div>
     ${its.slice(0,3).map(i=>`<button class="ev ${i.kind}" data-act="cal-open" data-id="${i.id}" title="${esc(i.title+(calSub(i)?' — '+calSub(i):''))}" dir="auto">${esc(i.title)}</button>`).join('')}${its.length>3?`<button class="more" data-act="cal-day" data-d="${k}">+${its.length-3} more</button>`:''}</div>`}).join('');
  return `<div class="big"><div class="big-g">${WD.map(w=>`<div class="wd">${w}</div>`).join('')}${cells}</div></div>`}
function listView(L,y){const inY=L.filter(i=>i.start_date.slice(0,4)<=String(y)&&(i.end_date||i.start_date).slice(0,4)>=String(y));
  if(!inY.length)return calEmpty(y);
  return MONTHS.map((mn,m)=>{const ms=`${y}-${String(m+1).padStart(2,'0')}`;const it=inY.filter(i=>i.start_date.slice(0,7)<=ms&&(i.end_date||i.start_date).slice(0,7)>=ms);if(!it.length)return '';
    return `<div class="lst-m"><h3>${mn}</h3>${it.map(i=>`<button class="lst-r" data-act="cal-open" data-id="${i.id}"><span class="bar ${i.kind}"></span><span class="dt">${esc(calDate(i))}</span><span class="tt"><b dir="auto">${esc(i.title)}</b>${calSub(i)?`<small dir="auto">${esc(calSub(i))}</small>`:''}</span><span style="display:flex;gap:6px;align-items:center"><span class="pill ${i.kind==='round'?'blue':i.kind==='event'?'violet':''}">${CAL_K[i.kind]}</span>${calCount(i)}</span></button>`).join('')}</div>`}).join('')}
function calEmpty(y){return `<div class="card cal-empty"><b>Nothing planned in ${y} yet</b>${isAdmin()?'Add the rounds, events and other dates so the whole team sees them.<div style="margin-top:12px"><button class="btn pri" data-act="cal-new">+ Add the first item</button></div>':'When the admin adds rounds and events, they show up here.'}</div>`}
function calView(){const C=calInit();if(!S.d.cal)return '<div class="empty"><span class="spin"></span></div>';
  const L=calAll(),M=calMap(L),y=C.year,t=today();
  const all=(()=>{const f=C.kind;C.kind='';const r=calAll();C.kind=f;return r})();
  const inY=all.filter(i=>i.start_date.slice(0,4)<=String(y)&&(i.end_date||i.start_date).slice(0,4)>=String(y));
  const up=L.filter(i=>(i.end_date||i.start_date)>=t).slice(0,7);
  const nextR=all.find(i=>i.kind==='round'&&i.start_date>=t);
  const label=C.mode==='month'?`${MONTHS[C.month]} ${y}`:String(y);
  const head=`<div class="cal-head"><h1>📅 Calendar</h1><div class="cal-nav"><button data-act="cal-prev" aria-label="Previous">‹</button><b>${label}</b><button data-act="cal-next" aria-label="Next">›</button></div><button class="btn sm" data-act="cal-today">Today</button>
    <div class="sp"></div><div class="yseg">${[['year','Year'],['month','Month'],['list','List']].map(([k,tx])=>`<button class="${C.mode===k?'on':''}" data-act="cal-mode" data-k="${k}">${tx}</button>`).join('')}</div>
    ${isAdmin()?'<button class="btn pri" data-act="cal-new">+ Add</button>':''}</div>`;
  const stats=`<div class="cal-stats"><div class="cal-stat"><span>In ${y}</span><b>${inY.length}</b><small>${inY.filter(i=>i.kind==='round').length} rounds · ${inY.filter(i=>i.kind==='event').length} events · ${inY.filter(i=>i.kind==='other').length} other</small></div>
    <div class="cal-stat"><span>Next round</span><b dir="auto" style="font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${nextR?esc(nextR.title):'—'}</b><small>${nextR?esc(calDate(nextR))+' · '+calCount(nextR).replace(/<[^>]+>/g,''):'No round scheduled'}</small></div>
    <div class="cal-stat"><span>This month</span><b>${all.filter(i=>i.start_date.slice(0,7)<=t.slice(0,7)&&(i.end_date||i.start_date).slice(0,7)>=t.slice(0,7)).length}</b><small>${MONTHS[+t.slice(5,7)-1]}</small></div>
    <div class="cal-stat"><span>Show</span><div class="yseg" style="margin-top:4px;align-self:flex-start"><button class="${C.kind===''?'on':''}" data-act="cal-kind" data-k="">All</button>${Object.entries(CAL_K).map(([k,tx])=>`<button class="${C.kind===k?'on':''}" data-act="cal-kind" data-k="${k}"><span class="cdot ${k}"></span>${tx}</button>`).join('')}</div></div></div>`;
  const main=C.mode==='month'?bigMonth(y,C.month,M):C.mode==='list'?listView(L,y):(inY.length||!isAdmin()?`<div class="cal-year">${MONTHS.map((_,m)=>miniMonth(y,m,M,L)).join('')}</div>`:calEmpty(y)+`<div class="cal-year" style="margin-top:12px">${MONTHS.map((_,m)=>miniMonth(y,m,M,L)).join('')}</div>`);
  const side=`<div class="side"><div class="card"><h3>Coming up</h3>${up.length?up.map(i=>{const d=parseD(i.start_date);return `<button class="up" data-act="cal-open" data-id="${i.id}"><span class="bar ${i.kind}"></span><span class="day"><b>${d.getDate()}</b><span>${MONTHS[d.getMonth()].slice(0,3)}</span></span><span class="tt"><b dir="auto">${esc(i.title)}</b><small dir="auto">${esc(calSub(i)||CAL_K[i.kind])}</small></span>${calCount(i)}</button>`}).join(''):'<div class="hint">Nothing coming up.</div>'}</div>
    <div class="card"><h3>Colors</h3>${Object.entries(CAL_K).map(([k,tx])=>`<div style="display:flex;align-items:center;gap:8px;margin:5px 0;font-size:13px"><span class="cdot ${k}"></span>${tx}</div>`).join('')}<div class="hint" style="margin-top:8px">${isAdmin()?'Click a day or an item to see or edit it. Groups with a start date show up as rounds by themselves.':'Click a day or an item to see the details.'}</div></div></div>`;
  return `<div class="ycal">${head}${stats}<div class="cal-body"><div>${main}</div>${side}</div></div>`}
function calInfo(i){return `<div style="display:flex;gap:10px;align-items:center;margin-bottom:10px"><span class="pill ${i.kind==='round'?'blue':i.kind==='event'?'violet':''}">${CAL_K[i.kind]}</span><b>${esc(calDate(i))}</b>${calCount(i)}</div>${i.course?`<p><b>Course:</b> ${esc(i.course)}</p>`:''}${i.location?`<p dir="auto"><b>Where:</b> ${esc(i.location)}</p>`:''}${i.notes?`<p dir="auto" style="white-space:pre-wrap">${esc(i.notes)}</p>`:''}${i.src==='group'?`<div class="hint">From the group's start date${isAdmin()?' — change it in the group settings.':'.'}</div>`:''}`}
function calModal(i,day){const ro=!isAdmin()||(i&&i.src==='group');S.modal={type:'cal',id:i&&i.src==='cal'?i.id:null};
  if(ro){openModal(`${mhead('<span dir="auto">'+esc(i.title)+'</span>')}<div class="mb">${calInfo(i)}</div><div class="mf"><button class="btn" data-act="close">Close</button></div>`);return}
  openModal(`${mhead(i?'Edit calendar item':'Add to the calendar')}<div class="mb">
   <div class="field"><label>Type <i>*</i></label><div class="yseg" id="cl-kind" data-v="${i?i.kind:'round'}">${Object.entries(CAL_K).map(([k,t])=>`<button type="button" class="${(i?i.kind:'round')===k?'on':''}" data-act="cal-kpick" data-k="${k}"><span class="cdot ${k}"></span>${t}</button>`).join('')}</div></div>
   <div class="field"><label for="cl-title">Title <i>*</i></label><input class="inp" id="cl-title" dir="auto" placeholder="e.g. Round 42 · Marketing" value="${esc(i?i.title:'')}" autofocus></div>
   <div class="row"><div class="field"><label for="cl-from">Starts <i>*</i></label><input class="inp" type="date" id="cl-from" value="${i?i.start_date:(day||today())}"></div>
    <div class="field"><label for="cl-to">Ends <span class="hint">(empty = one day)</span></label><input class="inp" type="date" id="cl-to" value="${i&&i.end_date?i.end_date:''}"></div></div>
   <div class="row"><div class="field"><label for="cl-course">Course</label><select class="inp" id="cl-course"><option value="">—</option>${S.courses.map(c=>`<option ${i&&i.course===c.name?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="cl-loc">Place</label><input class="inp" id="cl-loc" dir="auto" placeholder="e.g. Nasr City / Online" value="${esc(i?i.location||'':'')}"></div></div>
   <div class="field"><label for="cl-notes">Notes</label><textarea class="inp" id="cl-notes" dir="auto" rows="3">${esc(i?i.notes||'':'')}</textarea></div>
  </div><div class="mf">${i?`<button class="btn ghost" data-act="cal-del" style="color:var(--bad);margin-inline-end:auto">Delete</button>`:''}<button class="btn ghost" data-act="close">Cancel</button><button class="btn pri" data-act="cal-save">${i?'Save changes':'Add'}</button></div>`)}
async function calGo(y,m){const C=calInit();const ny=y!==C.year;C.year=y;if(m!=null)C.month=m;if(ny){S.d.cal=null;render();await loadCal()}render()}
async function calAct(act,a,id){const C=calInit();
  if(act==='cal-kind'){C.kind=a.dataset.k;render();return}
  if(act==='cal-mode'){C.mode=a.dataset.k;if(C.mode==='month'&&C.month==null)C.month=new Date().getMonth();render();return}
  if(act==='cal-month'){C.mode='month';C.month=+a.dataset.m;render();return}
  if(act==='cal-prev'||act==='cal-next'){const s=act==='cal-next'?1:-1;if(C.mode==='month'){let m=C.month+s,y=C.year;if(m<0){m=11;y--}if(m>11){m=0;y++}await calGo(y,m)}else await calGo(C.year+s);return}
  if(act==='cal-today'){const n=new Date();await calGo(n.getFullYear(),n.getMonth());return}
  if(act==='cal-kpick'){const g=$('#cl-kind');g.dataset.v=a.dataset.k;g.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===a));return}
  if(act==='cal-new'){calModal(null,a.dataset.d);return}
  if(act==='cal-open'){const i=calAll().find(x=>String(x.id)===String(a.dataset.id));if(i)calModal(i);return}
  if(act==='cal-day'){const d=a.dataset.d,its=(calMap(calAll())[d]||[]);S.modal={type:'calday'};
    openModal(`${mhead(esc(parseD(d).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})))}<div class="mb">${its.map(i=>`<button class="up" data-act="cal-open" data-id="${i.id}"><span class="bar ${i.kind}"></span><span class="tt"><b dir="auto">${esc(i.title)}</b><small dir="auto">${esc(CAL_K[i.kind]+' · '+calDate(i)+(calSub(i)?' · '+calSub(i):''))}</small></span>${calCount(i)}</button>`).join('')}</div><div class="mf">${isAdmin()?`<button class="btn" data-act="cal-new" data-d="${d}" style="margin-inline-end:auto">+ Add on this day</button>`:''}<button class="btn" data-act="close">Close</button></div>`);return}
  if(act==='cal-save'){const v={kind:$('#cl-kind').dataset.v,course:$('#cl-course').value||null,title:$('#cl-title').value.trim(),start_date:$('#cl-from').value,end_date:$('#cl-to').value||null,location:$('#cl-loc').value.trim()||null,notes:$('#cl-notes').value.trim()||null};
    if(!v.title||!v.start_date){toast('Enter the title and the start date');return}
    if(v.end_date&&v.end_date<v.start_date){toast('The end date is before the start date');return}
    if(v.end_date===v.start_date)v.end_date=null;
    const mid=S.modal.id;a.disabled=true;
    const ok=await guard(()=>mid?Q(S.sb.from('calendar_items').update(v).eq('id',mid)):Q(S.sb.from('calendar_items').insert({...v,created_by:S.me.id})),mid?'Saved ✓':'Added to the calendar ✓');a.disabled=false;
    if(ok){closeModal();const yy=+v.start_date.slice(0,4);if(!mid&&yy!==C.year){C.year=yy;C.month=+v.start_date.slice(5,7)-1}await loadCal();render()}return}
  if(act==='cal-del'){const mid=S.modal.id;if(!mid)return;if(!confirmInline(a))return;
    if(await guard(()=>Q(S.sb.from('calendar_items').delete().eq('id',mid)),'Deleted')){closeModal();await loadCal();render()}return}
}
function confirmInline(a){if(a.dataset.sure)return true;a.dataset.sure='1';a.textContent='Click again to delete';setTimeout(()=>{if(a.isConnected){delete a.dataset.sure;a.textContent='Delete'}},4000);return false}

/* ================= every reservation goes to its round Google Sheet =================
   Marketing → "System New Round 42" (round tab + place tab), PR → "Reservations - PR R9", Graphic / Editing → "Reservations - Graphic R10 & Editing R4".
   The Apps Script writes the row the same way the team does and never writes a number that is already in the tab. */
const ROUND_SHEETS=[['Marketing sheet','https://docs.google.com/spreadsheets/d/10zaud_mBrQkD8cbfAiKd6ddH_auDrQBbQ3Nvaue2iRs/edit'],['Graphic & Editing sheet','https://docs.google.com/spreadsheets/d/1TcW-pb7CyDy8KgcFM7sIIgut4lOaBfcK-rkZ8TxKQyk/edit'],['PR sheet','https://docs.google.com/spreadsheets/d/1rw6KtWNM8RouPUSFNjL2e3QfAQLV63ZWoXkJ7hLwUY8/edit']];
function resSheetExtras(r){const g=r.group_id?S.groups.find(x=>x.id===r.group_id):null;
  const o=offerFor(r.course,r.res_date);const offer=o&&r.price!=null&&(+o.cash_price===+r.price||+o.inst_price===+r.price)?(o.title||''):'';
  return {round:g?g.name:(r.round_name||''),location:g?[g.location,g.schedule].filter(Boolean).join(' '):'',agent:pname(r.agent_id),offer}}
async function pushResToSheet(id,x,quiet){
  try{const {data:{session}}=await S.sb.auth.getSession();
    const res=await fetch(gsheetUrl(),{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action:'reserve',access_token:session&&session.access_token,reservation_id:id,row:x})});
    const j=await res.json().catch(()=>null);if(!j||!j.ok)throw new Error((j&&j.error)||('HTTP '+res.status));
    const d=(j.done||[]);const note=j.sheet+': '+d.map(t=>t.tab+(t.skipped?' (already there, row '+t.row+')':' row '+t.row)).join(' + ');
    await S.sb.rpc('mark_res_sheet',{p_id:id,p_ok:true,p_note:note});
    if(!quiet)toast(d.length&&d.every(t=>t.skipped)?'This number is already in the round sheet, so it was not added again':'Added to the round Google Sheet ✓');return true}
  catch(e){console.error(e);try{await S.sb.rpc('mark_res_sheet',{p_id:id,p_ok:false,p_note:'Not in the sheet: '+(e.message||e)})}catch(_){}
    toast('The reservation is saved, but it did not reach the Google Sheet: '+(e.message||e));return false}}
/* a reviewed / paid refund request → its row in the finance refunds Google Sheet (added on review, status updated when paid) */
async function refundToSheet(id){
  try{const {data:{session}}=await S.sb.auth.getSession();
    const res=await fetch(gsheetUrl(),{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action:'refundlog',access_token:session&&session.access_token,id:+id})});
    const j=await res.json().catch(()=>null);if(!j||!j.ok)throw new Error((j&&j.error)||('HTTP '+res.status));
    if(j.row)toast(j.added?`Added to the refunds sheet ✓ (row ${j.row})`:`Refunds sheet updated ✓ (row ${j.row}: ${j.status})`);return j}
  catch(e){console.error(e);toast('Saved, but it did not reach the refunds sheet: '+(e.message||e));return null}}
/* refund request / withdrawal → the client's row turns red in every round Google Sheet */
async function markSheetRed(p,why){
  try{const {data:{session}}=await S.sb.auth.getSession();
    const res=await fetch(gsheetUrl(),{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action:'mark',access_token:session&&session.access_token,why,...p})});
    const j=await res.json().catch(()=>null);if(!j||!j.ok)throw new Error((j&&j.error)||('HTTP '+res.status));
    toast(j.hits.length?`Marked red in the round sheet ✓ (${j.hits.length} row${j.hits.length>1?'s':''})`:'This client was not found in the round sheets to mark red');return j.hits}
  catch(e){console.error(e);toast('Could not mark the row red in the Google Sheet: '+(e.message||e));return null}}
/* ================= every export becomes a Google Sheet (admins only) =================
   The workbook built for the export is sent to the "Sales Desk export" Apps Script on the owner's Google account,
   which makes a new Google Sheet in Drive → "Sales Desk Exports" (same look as the Round sheets) and returns its link. */
const GSHEET_URL_DEFAULT='https://script.google.com/macros/s/AKfycbyk4hErTmIq3ELVo9LKmQLSi_wYhFxYiMIhtqTKl-w-e7jBsKtw5qDRKNgiZKwf4FKE/exec';
const gsheetUrl=()=>setting('gsheet_url',GSHEET_URL_DEFAULT)||'';
function wbToPayload(wb,X,opt){X=X||XLSX;const hex=c=>{const v=c&&c.rgb?String(c.rgb).slice(-6):null;return v&&/^[0-9a-f]{6}$/i.test(v)?'#'+v:null};
  return wb.SheetNames.map(name=>{const ws=wb.Sheets[name];if(!ws||!ws['!ref'])return {name,values:[['Nothing here']],header:false};const R=X.utils.decode_range(ws['!ref']);
    const nr=R.e.r+1,nc=R.e.c+1,values=[],bg=[],fc=[],bold=[],ul=[],fmt=[];let anyS=false;const head=opt.header!==false;
    for(let r=0;r<nr;r++){const v=[],b=[],f=[],w=[],u=[],z=[];for(let c=0;c<nc;c++){const cell=ws[X.utils.encode_cell({r,c})];let val='';
        if(cell){val=cell.v==null?'':cell.v;if(cell.t==='d'&&val instanceof Date)val=val.toISOString().slice(0,10);if(typeof val==='boolean')val=val?'Yes':'No';
          if(cell.l&&cell.l.Target&&/^https?:/.test(cell.l.Target))val='=HYPERLINK("'+String(cell.l.Target).replace(/"/g,'%22')+'","'+String(cell.v||'Open').replace(/"/g,"'")+'")';
          else if(typeof val==='string'&&/^https?:\/\/\S+$/.test(val)&&val.length<1800)val='=HYPERLINK("'+val.replace(/"/g,'%22')+'","Open")';
          const st=cell.s||{};if(!(head&&r===0)){const g=st.fill&&hex(st.fill.fgColor);const fo=st.font||{};if(g||hex(fo.color)||fo.bold||fo.underline)anyS=true;b.push(g);f.push(hex(fo.color));w.push(!!fo.bold);u.push(!!fo.underline)}else{b.push(null);f.push(null);w.push(false);u.push(false)}
          z.push(typeof val==='number'&&cell.z&&cell.z!=='General'?String(cell.z):null)}
        else{b.push(null);f.push(null);w.push(false);u.push(false);z.push(null)}
        v.push(val)}values.push(v);bg.push(b);fc.push(f);bold.push(w);ul.push(u);fmt.push(z)}
    const cols=ws['!cols']||[];const widths=cols.map(c=>c?Math.round(c.wpx||(c.wch?c.wch*8+10:0))||null:null);
    const merges=(ws['!merges']||[]).map(m=>({r:m.s.r,c:m.s.c,rs:m.e.r-m.s.r+1,cs:m.e.c-m.s.c+1}));
    return {name,values,fmt,header:head,widths,merges,...(anyS?{bg,fc,bold,underline:ul}:{})}})}
async function gsheet(wb,file,opt={}){
  if(!isAdmin()){toast('Only admins can export');return null}
  const url=gsheetUrl();if(!url){toast('Google Sheets export is not connected yet. Ask the admin to finish the set-up.');return null}
  const X=(await styledXlsx().catch(()=>null))||XLSX;const title=String(opt.title||file||'Sales Desk export').replace(/\.(xlsx|csv)$/i,'').replace(/[-_]+/g,' ').trim();
  toast('Making the Google Sheet…');
  const {data:{session}}=await S.sb.auth.getSession();
  const res=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({access_token:session&&session.access_token,title,sheets:wbToPayload(wb,X,opt)})});
  let j=null;try{j=await res.json()}catch(_){}
  if(!j||!j.ok)throw new Error('Google Sheet was not made: '+((j&&j.error)||('HTTP '+res.status)));
  const w=window.open(j.url,'_blank');
  openModal(`${mhead('Google Sheet ready ✓')}<div class="mb"><p><b>${esc(title)}</b></p><p class="hint">It is saved in Google Drive → Sales Desk Exports.</p><p><a class="btn pri" href="${esc(j.url)}" target="_blank" rel="noopener">Open the Google Sheet ↗</a></p></div><div class="mf"><button class="btn ghost" data-act="close">Close</button></div>`);
  if(w)setTimeout(()=>{},0);return j.url}
/* ================= tidy Excel for reservations and refunds =================
   Header row in the brand colour, filters on every column, money as 1,234, and the transfer screenshot as a
   "View screenshot" link that opens the image (the link works for a year). */
const PROOF_LINK_DAYS=365;
async function proofLinks(paths){const U={};paths=[...new Set(paths.filter(Boolean))];
  for(let i=0;i<paths.length;i+=100){try{const {data}=await S.sb.storage.from(PROOF_BUCKET).createSignedUrls(paths.slice(i,i+100),PROOF_LINK_DAYS*86400);(data||[]).forEach(x=>{if(x.signedUrl)U[x.path]=x.signedUrl})}catch(_){}}
  return U}
async function tidyBook(sheets,file){const X=(await styledXlsx())||XLSX;const wb=X.utils.book_new();
  const head={font:{bold:true,color:{rgb:'FFFFFF'}},fill:{fgColor:{rgb:'5E1A29'}},alignment:{vertical:'center',horizontal:'center',wrapText:true},border:{bottom:{style:'thin',color:{rgb:'3A0F19'}}}};
  const cellB={border:{bottom:{style:'hair',color:{rgb:'D9D9D9'}}},alignment:{vertical:'top'}};
  sheets.forEach(sh=>{const rows=sh.rows;const keys=rows.length?Object.keys(rows[0]):[''];
    const aoa=[keys,...(rows.length?rows.map(r=>keys.map(k=>r[k]??'')):[[sh.empty||'Nothing here']])];
    const ws=X.utils.aoa_to_sheet(aoa);const money=new Set(sh.money||[]),links=new Set(sh.links||[]);
    keys.forEach((k,c)=>{const h=ws[X.utils.encode_cell({r:0,c})];if(h)h.s=head});
    rows.forEach((r,i)=>keys.forEach((k,c)=>{const a=X.utils.encode_cell({r:i+1,c});const cell=ws[a];if(!cell)return;cell.s=Object.assign({},cellB);
      if(money.has(k)&&typeof cell.v==='number'){cell.z='#,##0';cell.s.numFmt='#,##0'}
      if(links.has(k)){const v=String(cell.v||'');if(/^https?:/.test(v)){cell.v='View screenshot';cell.t='s';cell.l={Target:v,Tooltip:'Open the transfer screenshot'};cell.s=Object.assign({},cellB,{font:{color:{rgb:'1155CC'},underline:true}})}
        else if(v==='MISSING'){cell.s=Object.assign({},cellB,{font:{bold:true,color:{rgb:'C00000'}}})}}}));
    ws['!cols']=keys.map(k=>({wch:links.has(k)?18:Math.min(40,Math.max(String(k).length,...rows.slice(0,500).map(r=>String(r[k]??'').length))+2)}));
    ws['!rows']=[{hpt:30}];
    if(rows.length)ws['!autofilter']={ref:X.utils.encode_range({s:{r:0,c:0},e:{r:rows.length,c:keys.length-1}})};
    ws['!views']=[{state:'frozen',xSplit:0,ySplit:1,topLeftCell:'A2'}];
    X.utils.book_append_sheet(wb,ws,sh.name)});
  return gsheet(wb,file)}
async function exportResXlsx(){const R=S.d.res||[];if(!R.length){toast('No reservations in this period');return}
  const ids=R.map(r=>r.id),pays=[];for(let i=0;i<ids.length;i+=150){const part=ids.slice(i,i+150);pays.push(...await all(()=>S.sb.from('reservation_payments').select('reservation_id,kind,amount,method,pay_date,proof_path,created_at').in('reservation_id',part).order('created_at')))}
  const U=await proofLinks(pays.map(p=>p.proof_path));
  const rows=R.slice().sort((a,b)=>String(a.res_date||'').localeCompare(String(b.res_date||''))||String(a.created_at||'').localeCompare(String(b.created_at||''))).map(r=>{const b=resBalance(r);const P=pays.filter(p=>p.reservation_id===r.id&&p.kind!=='refund');const first=P[0];
    return {'Date':r.res_date||'','Contract':r.code||'','Client':r.client_name||'','Phone':r.phone||'','Course':r.course||'','Round / group':r.group_id?groupName(r.group_id):(r.round_name||''),'Attendance':r.attendance||'',
      'Sales agent':pname(r.agent_id),'Price (EGP)':r.price!=null?+r.price:'','Paid (EGP)':+r.amount||0,'Refunded (EGP)':+r.refunded||0,'Remaining (EGP)':b.remain||0,'Deposit or full':r.payment||'','Method':r.method||(first&&first.method)||'',
      'Payments':P.length,'Status':r.status||'','Transfer screenshot':first&&first.proof_path?(U[first.proof_path]||''):'MISSING','More screenshots':P.slice(1).filter(p=>p.proof_path).map(p=>U[p.proof_path]).filter(Boolean).length||''}});
  await tidyBook([{name:'Reservations',rows,money:['Price (EGP)','Paid (EGP)','Refunded (EGP)','Remaining (EGP)'],links:['Transfer screenshot']}],'reservations-'+today()+'.xlsx');return rows.length}
async function exportRefundsXlsx(){const L=S.d.rr||[];if(!L.length){toast('No refunds yet');return}
  const U=await proofLinks(L.map(q=>q.proof_path));const dt=x=>x?new Date(x).toLocaleString('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
  const KIND={overpaid:'Paid more than the price',cancelled:'Client cancelled',other:'Other'};
  const rows=L.slice().sort((a,b)=>String(a.requested_at||'').localeCompare(String(b.requested_at||''))).map(q=>({'Requested at':dt(q.requested_at),'Contract':q.res_code||'','Client':q.client_name||'','Phone':q.client_phone||'','Course':q.course||'',
    'Sales agent':pname(q.agent_id),'Type':KIND[q.kind]||q.kind||'','Why':q.why||'','Paid before (EGP)':+q.paid_snapshot||0,'Requested (EGP)':+q.requested_amount||0,'Approved (EGP)':q.amount!=null?+q.amount:'',
    'Status':(RR_ST[q.status]||{}).t||q.status,'Send by':q.method||'','To number':q.wallet_phone||'','Name on number':q.wallet_name||'','Reviewed by':q.reviewed_by?pname(q.reviewed_by):'','Review note':q.review_note||'',
    'Paid on':q.pay_date||'','Paid by':q.paid_by?pname(q.paid_by):'','Transfer screenshot':q.proof_path?(U[q.proof_path]||''):(q.status==='Paid'?'MISSING':'')}));
  await tidyBook([{name:'Refunds',rows,money:['Paid before (EGP)','Requested (EGP)','Approved (EGP)'],links:['Transfer screenshot']}],'refunds-'+today()+'.xlsx');return rows.length}
/* ================= daily Excel: every reservation and every refund of one day, with all the details ================= */
function dayXlsxModal(){S.modal={type:'dayx'};
  openModal(`${mhead('Day Google Sheet: reservations + refunds')}<div class="mb">
   <div class="field"><label for="dx-day">Day</label><input type="date" class="inp" id="dx-day" value="${today()}" max="${today()}"></div>
   <div class="hint">One file with two sheets: <b>Reservations</b> (every booking made that day, with the price, cash or installments, the amount paid and a link to the transfer screenshot) and <b>Refunds</b> (every refund requested, reviewed or paid that day, with all its details). Screenshot links open the image and work for a year.</div>
  </div><div class="mf"><button class="btn" data-act="close">Cancel</button><button class="btn pri" data-act="dx-go">Make Google Sheet</button></div>`)}
async function dayXlsx(day,btn){
  const from=new Date(day+'T00:00:00'),to=new Date(from.getTime()+864e5);const a=from.toISOString(),b=to.toISOString();
  const dt=x=>x?new Date(x).toLocaleString('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
  const gname=id=>{const g=S.groups.find(x=>x.id===id);return g?[g.name,g.location,g.schedule].filter(Boolean).join(' · '):''};
  const res=await all(()=>S.sb.from('reservations').select('*').or(`res_date.eq.${day},and(created_at.gte.${a},created_at.lt.${b})`).order('created_at'));
  const pays=res.length?await all(()=>S.sb.from('reservation_payments').select('*').in('reservation_id',res.map(r=>r.id)).order('created_at')):[];
  const r1=await all(()=>S.sb.from('refund_requests').select('*').gte('requested_at',a).lt('requested_at',b));
  const r2=await all(()=>S.sb.from('refund_requests').select('*').gte('reviewed_at',a).lt('reviewed_at',b));
  const r3=await all(()=>S.sb.from('refund_requests').select('*').or(`pay_date.eq.${day},and(paid_at.gte.${a},paid_at.lt.${b})`));
  const RR={};[...r1,...r2,...r3].forEach(q=>RR[q.id]=q);const refunds=Object.values(RR).sort((x,y)=>(x.requested_at||'').localeCompare(y.requested_at||''));
  // signed links for every screenshot
  const paths=[...new Set([...pays.map(p=>p.proof_path),...refunds.map(q=>q.proof_path)].filter(Boolean))];const URL={};
  Object.assign(URL,await proofLinks(paths));
  const resRows=res.map(r=>{const P=pays.filter(p=>p.reservation_id===r.id);const first=P.find(p=>p.kind==='payment');const paidIn=P.filter(p=>p.kind==='payment').reduce((t,p)=>t+(+p.amount||0),0);
    return {'Code':r.code,'Booked at':dt(r.created_at),'Client':r.client_name||'','Phone':r.phone||'','Email':r.email||'','Course':r.course||'','Round':r.round_name||'','Group / place':gname(r.group_id),'Attendance':r.attendance||'',
      'Sales agent':pname(r.agent_id),'Cash or installments':r.plan||'','Cash price (EGP)':r.price_cash!=null?+r.price_cash:'','Installments price (EGP)':r.price_inst!=null?+r.price_inst:'','Price joined with (EGP)':+r.price||0,'Deposit or full':r.payment||'','Paid at booking (EGP)':first?+first.amount:0,'Total paid (EGP)':paidIn,'Refunded (EGP)':+r.refunded||0,'Net paid (EGP)':+r.amount||0,
      'Remaining (EGP)':Math.max(0,(+r.price||0)-(+r.amount||0)),'Payment method':r.method||'','Paid to':r.paid_to||'','Status':r.status||'','Transfer screenshot':first&&first.proof_path?(URL[first.proof_path]||first.proof_path):'MISSING','Notes':r.notes||''}});
  const inDay=x=>!!x&&new Date(x)>=from&&new Date(x)<to;
  const what=q=>[inDay(q.requested_at)?'Requested':'',inDay(q.reviewed_at)?'Reviewed ('+q.status+')':'',(q.pay_date===day||inDay(q.paid_at))?'Paid':''].filter(Boolean).join(' + ');
  const KIND={overpaid:'Paid more than the price',cancelled:'Client cancelled',other:'Other'};
  const rfRows=refunds.map(q=>({'Happened today':what(q),'Code':q.res_code||'','Client':q.client_name||'','Phone':q.client_phone||'','Course':q.course||'','Sales agent':pname(q.agent_id),'Type':KIND[q.kind]||q.kind||'','Why':q.why||'',
    'Paid before (EGP)':+q.paid_snapshot||0,'Course price (EGP)':+q.price_snapshot||0,'Suggested (EGP)':+q.suggested||0,'Requested (EGP)':+q.requested_amount||0,'Approved (EGP)':q.amount!=null?+q.amount:'',
    'Status':q.status,'Send by':q.method||'','To number':q.wallet_phone||'','Name on number':q.wallet_name||'','Requested by':pname(q.requested_by),'Requested at':dt(q.requested_at),
    'Reviewed by':q.reviewed_by?pname(q.reviewed_by):'','Reviewed at':dt(q.reviewed_at),'Review note':q.review_note||'','Paid by':q.paid_by?pname(q.paid_by):'','Paid on':q.pay_date||'','Paid with':q.paid_method||'','Payment note':q.pay_note||'',
    'Transfer screenshot':q.proof_path?(URL[q.proof_path]||q.proof_path):''}));
  const sum=[{'':'Day',' ':day},{'':'Reservations',' ':resRows.length},{'':'Cash',' ':resRows.filter(r=>/كاش|cash/i.test(r['Cash or installments'])).length},{'':'Installments',' ':resRows.filter(r=>/قسط|inst/i.test(r['Cash or installments'])).length},
    {'':'Paid at booking (EGP)',' ':resRows.reduce((t,r)=>t+r['Paid at booking (EGP)'],0)},{'':'Missing screenshot',' ':resRows.filter(r=>r['Transfer screenshot']==='MISSING').length},
    {'':'Refunds (any step today)',' ':rfRows.length},{'':'Refunds paid today (EGP)',' ':refunds.filter(q=>/Paid/.test(what(q))).reduce((t,q)=>t+(+q.amount||0),0)}];
  await tidyBook([{name:'Reservations',rows:resRows,empty:'No reservations on '+day,money:['Cash price (EGP)','Installments price (EGP)','Price joined with (EGP)','Paid at booking (EGP)','Total paid (EGP)','Refunded (EGP)','Net paid (EGP)','Remaining (EGP)'],links:['Transfer screenshot']},
    {name:'Refunds',rows:rfRows,empty:'No refunds on '+day,money:['Paid before (EGP)','Course price (EGP)','Suggested (EGP)','Requested (EGP)','Approved (EGP)'],links:['Transfer screenshot']},
    {name:'Summary',rows:sum.map(x=>({'Item':x[''],'Value':x[' ']}))}],`sales-day-${day}.xlsx`);return {res:resRows.length,rf:rfRows.length}}
/* ================= deferral / withdrawal / group-change requests (sent from the mentors' link) ================= */
const RQ_K={defer:['Deferral','blue'],withdraw:['Withdrawal + refund','red'],transfer:['Group change','accent'],remove:['Left, no refund','red'],hold:['Hold','amber']};
const RQ_NEEDS_OK=q=>q.kind==='defer'||q.kind==='transfer';
const RQ_S={pending:['Waiting','amber'],applied:['Done','green'],review:['Needs your check','red'],rejected:['Rejected','']};
const RQ_TABS=[['all','All',()=>true],['review','Needs your check',q=>q.status==='review'||q.status==='pending'],['defer','Deferrals',q=>q.kind==='defer'],['withdraw','Withdrawals',q=>q.kind==='withdraw'||q.kind==='remove'],['hold','Hold',q=>q.kind==='hold'],['transfer','Group changes',q=>q.kind==='transfer']];
async function rqMoved(rn){try{const L=await Q(S.sb.from('round_requests').select('phone').eq('status','applied').eq('kind','defer').eq('from_round',rn));return new Set(L.map(x=>digits(x.phone)))}catch(e){return new Set()}}
async function rqEntry(q){if(q.entry_id){const e=await Q(S.sb.from('round_entries').select('*').eq('id',q.entry_id).maybeSingle());if(e)return {e}}
  const d=digits(q.phone);if(d.length<9)return {why:'The phone number is not complete'};const es=await Q(S.sb.from('round_entries').select('*').ilike('phone','%'+d+'%'));
  if(!es.length)return {why:'No student with this phone in any round'};if(es.length>1)return {why:'This phone is in '+es.length+' rounds — pick the right one'};return {e:es[0]}}
async function applyOneRequest(q){const {e,why}=await rqEntry(q);if(!e)return {review:why};
  const r=await Q(S.sb.from('rounds').select('id,name').eq('id',e.round_id).single());const now=new Date().toISOString();const note=t=>[e.notes,t].filter(Boolean).join(' / ');
  const grp=async id=>id?await Q(S.sb.from('groups').select('*').eq('id',id).maybeSingle()):null;const gl=g=>[g.location,g.schedule].filter(Boolean).join(' ');
  if(q.kind==='withdraw'){await Q(S.sb.from('round_entries').update({status:'Withdrawn',source:'request',status_set_at:now,status_set_by:S.me.id,
      notes:note('سحب'+(q.reason?': '+q.reason:'')+(q.refund_method?' · الفلوس ترجع على '+q.refund_method+' '+(q.refund_number||'')+' باسم '+(q.refund_name||''):''))}).eq('id',e.id));
    markSheetRed({phone:e.phone,email:e.email},'withdraw');
    return 'Marked Withdrawn in '+r.name}
  if(q.kind==='remove'){await Q(S.sb.from('round_entries').update({status:'Withdrawn',source:'request',status_set_at:now,status_set_by:S.me.id,
      notes:note('خرج من الجروب من غير ريفند'+(q.reason?': '+q.reason:''))}).eq('id',e.id));
    markSheetRed({phone:e.phone,email:e.email},'withdraw');
    return 'Marked as left (no refund) in '+r.name}
  if(q.kind==='hold'){await Q(S.sb.from('round_entries').update({status:'Later start',source:'request',status_set_at:now,status_set_by:S.me.id,
      notes:note('Hold'+(q.reason?': '+q.reason:''))}).eq('id',e.id));
    return 'On hold in '+r.name}
  const due=q.extra_due?' · لازم يدفع فرق '+q.extra_due:'';
  if(q.kind==='transfer'){const g=await grp(q.to_group_id);if(!g)return {review:'The new group no longer exists'};
    await Q(S.sb.from('round_entries').update({group_id:g.id,location:gl(g),source:'request',notes:note('اتحول من '+(e.location||'—')+' لـ '+gl(g)+due)}).eq('id',e.id));
    return 'Moved to '+gl(g)+' in '+r.name}
  if(!q.to_round)return {review:'No round to defer to'};const t=await ensureRound(q.to_round,'Cairo');if(t.id===e.round_id)return {review:'The student is already in '+t.name};
  const g=await grp(q.to_group_id);const mx=((await Q(S.sb.from('round_entries').select('sort').eq('round_id',t.id).order('sort',{ascending:false}).limit(1)))[0]||{}).sort||0;
  await Q(S.sb.from('round_entries').update({round_id:t.id,status:'Deferred in',group_id:g?g.id:null,location:g?gl(g):null,sort:mx+1,source:'request',status_set_at:now,status_set_by:S.me.id,
    notes:note('تأجيل من '+r.name+(e.location?' ('+e.location+')':'')+(q.reason?' · '+q.reason:'')+due)}).eq('id',e.id));
  return 'Moved from '+r.name+' to '+t.name+(g?' · '+gl(g):' · no group yet')}
/* an approved deferral / group change: the rounds list, the round Google Sheet and the reservation all follow */
async function approveRequest(q){const {e,why}=await rqEntry(q);if(!e)return {review:why};
  const rd=await Q(S.sb.from('rounds').select('id,name,course').eq('id',e.round_id).single());
  const r1=await applyOneRequest(q);if(r1&&r1.review)return r1;const out=[r1];
  const g=q.to_group_id?(await Q(S.sb.from('groups').select('*').eq('id',q.to_group_id).maybeSingle())):null;const place=g?[g.location,g.schedule].filter(Boolean).join(' '):(q.to_group||'');
  try{const {data:{session}}=await S.sb.auth.getSession();
    const j=await fetch(gsheetUrl(),{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action:'move',access_token:session&&session.access_token,kind:q.kind,phone:e.phone||q.phone,email:e.email||'',course:rd.course||'',from_round:rd.name,to_round:q.kind==='defer'?q.to_round:rd.name,to_place:place})}).then(r=>r.json());
    if(!j||!j.ok)throw new Error(j&&j.error||'no answer');out.push('Sheet: '+(j.done||[]).join(', '))}catch(err){out.push('Sheet NOT updated: '+(err.message||err))}
  try{const key=digits(e.phone||q.phone).slice(-10);const rs=key.length===10?await Q(S.sb.from('reservations').select('id,course,status,round_name,group_id').ilike('phone','%'+key).not('status','in','("Refunded","Cancelled")')):[];
    const r=rs.find(x=>!rd.course||String(x.course||'').toLowerCase()===String(rd.course).toLowerCase())||rs[0];
    if(r){const patch=q.kind==='defer'?{round_name:q.to_round,group_id:g?g.id:null}:{group_id:g?g.id:r.group_id};if(g&&g.mode)patch.attendance=g.mode;
      await Q(S.sb.from('reservations').update(patch).eq('id',r.id));out.push('Reservation updated')}else out.push('No reservation on the system')}catch(err){out.push('Reservation NOT updated: '+(err.message||err))}
  return out.join(' · ')}
async function applyRequests(){if(!S.me||!isAdmin()||S._rqBusy)return 0;S._rqBusy=true;let n=0;
  try{const L=await Q(S.sb.from('round_requests').select('*').eq('status','pending').not('kind','in','("defer","transfer")').order('created_at'));
    for(const q of L){let st='applied',res;try{res=await applyOneRequest(q);if(res&&res.review){st='review';res=res.review}}catch(err){st='review';res=errMsg(err)}
      await Q(S.sb.from('round_requests').update({status:st,result:res,handled_at:new Date().toISOString(),handled_by:S.me.id}).eq('id',q.id));n++}
    const c=await S.sb.from('round_requests').select('id',{count:'exact',head:true}).eq('status','review');const was=S._rqReview;S._rqReview=c.count||0;if(was!==S._rqReview&&!S.modal)render()}
  finally{S._rqBusy=false}return n}
async function loadRequests(){S.rq=S.rq||{tab:'all'};await applyRequests();
  S.d.rq=await Q(S.sb.from('round_requests').select('*').order('created_at',{ascending:false}).limit(500))||[];
  const ids=[...new Set(S.d.rq.map(q=>q.entry_id).filter(Boolean))];S.d.rqE={};
  if(ids.length)(await Q(S.sb.from('round_entries').select('id,deposit,plan,received_on,agent').in('id',ids))).forEach(e=>S.d.rqE[e.id]=e);
  const c=await Q(S.sb.from('settings').select('value').eq('key','request_code').maybeSingle());S.d.rqCode=c?c.value:null}
function requestsView(){const L=S.d.rq;const link=S.d.rqCode?location.origin+'/request.html?k='+S.d.rqCode:'';
  const head=`<div class="head"><div><h1>Deferrals & Withdrawals</h1><div class="sub">Requests the mentors' team leaders send from their link. The system applies them to the rounds by itself: deferrals move the student, withdrawals turn red, group changes move them to the new time. Anything it cannot match waits here for you.</div></div><div class="sp"></div>${link?`<button class="btn" data-act="rq-copy" data-link="${esc(link)}">Copy the mentors' link</button>`:''}</div>`;
  if(!L)return head+'<div class="card"><span class="spin"></span></div>';
  const m0=today().slice(0,7);const tm=L.filter(q=>(q.created_at||'').slice(0,7)===m0);
  const kp=`<div class="kpis">${kpi('Deferrals this month',tm.filter(q=>q.kind==='defer').length,'')}${kpi('Withdrawals this month',tm.filter(q=>q.kind==='withdraw'||q.kind==='remove').length,'')}${kpi('Group changes this month',tm.filter(q=>q.kind==='transfer').length,'')}${kpi('Need your check',L.filter(q=>q.status==='review'||q.status==='pending').length,'',L.some(q=>q.status==='review'))}</div>`;
  const tabs=`<div class="tabs">${RQ_TABS.map(([k,t,f])=>`<button data-act="rq-tab" data-k="${k}" class="${S.rq.tab===k?'on':''}">${t} · ${L.filter(f).length}</button>`).join('')}</div>`;
  const rows=L.filter((RQ_TABS.find(t=>t[0]===S.rq.tab)||RQ_TABS[0])[2]);
  const paid=q=>{const e=S.d.rqE[q.entry_id];if(!e)return '—';return `${e.deposit!=null?egp(e.deposit):'—'}<span class="s">${esc(e.plan||'')}</span>`};
  const act=q=>q.status==='pending'&&RQ_NEEDS_OK(q)?`<button class="btn sm pri" data-act="rq-approve" data-id="${q.id}">Approve</button> <button class="btn sm ghost" data-act="rq-reject" data-id="${q.id}">Reject</button>`:q.status==='review'&&RQ_NEEDS_OK(q)?`<button class="btn sm pri" data-act="rq-approve" data-id="${q.id}">Approve</button> <button class="btn sm ghost" data-act="rq-reject" data-id="${q.id}">Reject</button>`:q.status==='review'?`<button class="btn sm pri" data-act="rq-retry" data-id="${q.id}">Try again</button> <button class="btn sm ghost" data-act="rq-reject" data-id="${q.id}">Reject</button>`:q.status==='rejected'?`<button class="btn sm ghost" data-act="rq-retry" data-id="${q.id}">Apply</button>`:'';
  const tbl=`<div class="tbl-wrap"><table class="cards"><thead><tr><th>Sent</th><th>By</th><th>Type</th><th>Student</th><th>From</th><th>To</th><th>Paid</th><th>Money back to</th><th>Reason</th><th>Status</th><th></th></tr></thead><tbody>
   ${rows.map(q=>`<tr><td data-l="Sent">${fmtWhen(q.created_at)}</td><td data-l="By" class="ar" dir="auto">${esc(q.sent_by||'')}</td>
    <td data-l="Type"><span class="pill ${RQ_K[q.kind][1]}">${RQ_K[q.kind][0]}</span></td>
    <td data-l="Student" class="ar" dir="auto">${esc(q.student_name||'—')}<span class="s num">${esc(q.phone||'')}</span></td>
    <td data-l="From">${esc(q.from_round||'—')}<span class="s ar" dir="auto">${esc(q.from_group||'')}</span></td>
    <td data-l="To">${['withdraw','remove','hold'].includes(q.kind)?'—':esc(q.to_round||'—')}<span class="s ar" dir="auto">${esc(q.to_group||(q.kind==='defer'?'no group yet':''))}</span></td>
    <td data-l="Paid" class="n">${paid(q)}</td>
    <td data-l="Money back to">${q.kind==='withdraw'?`${esc(q.refund_method||'')}<span class="s num">${esc(q.refund_number||'')}</span><span class="s ar" dir="auto">${esc(q.refund_name||'')}</span>`:'—'}</td>
    <td data-l="Reason" class="ar" dir="auto">${esc(q.reason||'')}${q.session_reached?`<span class="s">Reached: ${esc(q.session_reached)}</span>`:''}${q.extra_due?`<span class="s"><b>Has to pay ${egp(+q.extra_due)} more</b></span>`:''}${q.notes?`<span class="s">${esc(q.notes)}</span>`:''}</td>
    <td data-l="Status"><span class="pill ${RQ_S[q.status][1]}">${q.status==='pending'&&RQ_NEEDS_OK(q)?'Waiting your approval':RQ_S[q.status][0]}</span><span class="s">${esc(q.result||'')}</span></td><td>${act(q)}</td></tr>`).join('')||`<tr><td colspan="11" class="empty">No requests yet. Send the link to the mentors' team leaders.</td></tr>`}
  </tbody></table></div>`;
  return head+kp+tabs+tbl}
async function rqAct(act,a,id){
  if(act==='rq-tab'){S.rq.tab=a.dataset.k;render();return}
  if(act==='rq-copy'){try{await navigator.clipboard.writeText(a.dataset.link);toast('Link copied — send it to the mentors\' team leaders')}catch(e){prompt('Copy the link',a.dataset.link)}return}
  if(act==='rq-approve'){const q=(S.d.rq||[]).find(x=>String(x.id)===String(id));if(!q)return;
    if(!confirm((q.kind==='defer'?'Approve the deferral':'Approve the group change')+' for '+(q.student_name||q.phone)+'?\nThe student moves in the round Google Sheet and the reservation is updated.'))return;
    a.disabled=true;toast('Applying…');let st='applied',res;
    try{res=await approveRequest(q);if(res&&res.review){st='review';res=res.review}}catch(err){st='review';res=errMsg(err)}
    await guard(()=>Q(S.sb.from('round_requests').update({status:st,result:res,handled_at:new Date().toISOString(),handled_by:S.me.id}).eq('id',q.id)),st==='applied'?'Done ✓':'Needs your check');loadView();return}
  if(act==='rq-retry'){await guard(()=>Q(S.sb.from('round_requests').update({status:'pending',result:null}).eq('id',id)),'Trying again…');loadView();return}
  if(act==='rq-reject'){if(!confirm('Reject this request? Nothing changes in the rounds.'))return;await guard(()=>Q(S.sb.from('round_requests').update({status:'rejected',handled_at:new Date().toISOString(),handled_by:S.me.id}).eq('id',id)),'Rejected');loadView();return}
}
/* ================= refunds: request -> review -> finance pays ================= */
const RR_ST={Requested:{t:'Waiting review',c:'amber'},Approved:{t:'Approved · waiting transfer',c:'accent'},Paid:{t:'Paid',c:'green'},Rejected:{t:'Rejected',c:'red'},Deferred:{t:'Deferred instead',c:'blue'},Cancelled:{t:'Withdrawn',c:''}};
const RR_KIND={overpaid:'Paid more than the price',cancelled:'Cancelled the booking',other:'Other'};
const isFin=()=>!!S.me&&(S.me.role==='finance'||isAdmin());
const rrAgeH=iso=>iso?(Date.now()-new Date(iso).getTime())/36e5:0;
const rrAge=iso=>{const h=rrAgeH(iso);return h<1?'just now':(h<24?Math.floor(h)+'h':Math.floor(h/24)+'d')+' ago'};
const rrLate=q=>(q.status==='Requested'&&rrAgeH(q.requested_at)>48)||(q.status==='Approved'&&rrAgeH(q.reviewed_at)>72);
const RR_TABS=[['review','Waiting review',q=>q.status==='Requested'],['pay','Waiting transfer',q=>q.status==='Approved'],['paid','Paid',q=>q.status==='Paid'],['closed','Rejected / deferred',q=>['Rejected','Deferred','Cancelled'].includes(q.status)],['all','All',()=>true]];
async function loadRefunds(){
  S.rr=S.rr||{};if(!S.rr.tab)S.rr.tab=S.me.role==='finance'?'pay':isMgr()?'review':'all';
  S.d.rr=await Q(S.sb.from('refund_requests').select('*').order('requested_at',{ascending:false}).limit(1000))||[];
  /* the client's payment screenshots, so whoever reviews a request can check what was really paid */
  try{const ids=[...new Set(S.d.rr.filter(q=>q.status!=='Cancelled').map(q=>q.reservation_id).filter(Boolean))];const P={};
    for(let i=0;i<ids.length;i+=150){(await Q(S.sb.from('reservation_payments').select('reservation_id,amount,pay_date,method,proof_path').eq('kind','payment').in('reservation_id',ids.slice(i,i+150))))?.forEach(x=>(P[x.reservation_id]=P[x.reservation_id]||[]).push(x))}
    S.d.rr.forEach(q=>q._pays=P[q.reservation_id]||[])}catch(_){}
}
function refundsView(){
  const L=S.d.rr;const agent=asAgent();const fin=S.me.role==='finance';
  const head=`<div class="head"><div><h1>${agent?'My refund requests':'Refunds'}</h1><div class="sub">${fin&&!isAdmin()?'Refunds the team leader approved. Send the money, attach the screenshot and mark it paid.':'A refund is a request: the sales person opens it from the reservation → the admin approves, rejects or turns it into a deferral → the money is sent and the screenshot attached.'}</div></div><div class="sp"></div>${isAdmin()?'<button class="btn pri" data-act="day-xlsx">⬇ Day Google Sheet (reservations + refunds)</button>':''}${(isAdmin()||fin)&&L&&L.length?'<button class="btn" data-act="rr-xlsx">⬇ Google Sheet</button>':''}</div>`;
  if(!L)return head+'<div class="card"><span class="spin"></span></div>';
  const by=s=>L.filter(q=>q.status===s);const sum=(a,k)=>a.reduce((t,q)=>t+(+q[k]||0),0);
  const m0=today().slice(0,7);const paidM=L.filter(q=>q.status==='Paid'&&(q.pay_date||'').slice(0,7)===m0);const late=L.filter(rrLate);
  const kp=`<div class="kpis">${kpi('Waiting review',by('Requested').length,egp(sum(by('Requested'),'requested_amount')),by('Requested').some(rrLate))}${kpi('Waiting transfer',by('Approved').length,egp(sum(by('Approved'),'amount')),by('Approved').some(rrLate))}${kpi('Paid this month',egp(sum(paidM,'amount')),paidM.length+' refunds')}${kpi('Late',late.length,'review > 2 days · transfer > 3 days',late.length>0)}</div>`;
  const tabs=`<div class="tabs">${RR_TABS.map(([k,t,f])=>`<button data-act="rr-tab" data-k="${k}" class="${S.rr.tab===k?'on':''}">${t} · ${L.filter(f).length}</button>`).join('')}</div>`;
  const f=(RR_TABS.find(t=>t[0]===S.rr.tab)||RR_TABS[4])[2];const rows=L.filter(f);
  const act=q=>{const b=[];
    if(q.req_proof)b.push(`<button class="btn sm" data-act="proof-view" data-p="${esc(q.req_proof)}" title="Screenshot sent with the request">📎</button>`);
    if(q.status==='Requested'&&isMgr())b.push(`<button class="btn sm pri" data-act="rr-review" data-id="${q.id}">Review</button>`);
    if(q.status==='Requested'&&(q.requested_by===S.me.id||isMgr()))b.push(`<button class="btn sm ghost" data-act="rr-cancel" data-id="${q.id}">Withdraw</button>`);
    if(q.status==='Approved'&&isFin())b.push(`<button class="btn sm pri" data-act="rr-pay" data-id="${q.id}">Mark as paid</button>`);
    if(q.status==='Paid'&&q.proof_path)b.push(`<button class="btn sm" data-act="proof-view" data-p="${esc(q.proof_path)}">📎 Screenshot</button>`);
    return b.join(' ')};
  const tbl=`<div class="tbl-wrap"><table class="cards"><thead><tr><th>Opened</th><th>Contract</th><th>Client</th>${agent?'':'<th>Sales</th>'}<th>Type</th><th>Paid</th><th>Asked</th><th>Rules say</th><th>Approved</th><th>Send to</th><th>Status</th><th></th></tr></thead><tbody>
   ${rows.map(q=>`<tr class="click" data-act="rr-open" data-id="${q.id}"><td data-l="Opened">${fmtWhen(q.requested_at)}<span class="s">${rrAge(q.status==='Approved'?q.reviewed_at:q.requested_at)}</span></td><td data-l="Contract" class="num">${esc(q.res_code||'')}</td><td data-l="Client" class="ar" dir="auto">${esc(q.client_name||'')}<span class="s num">${esc(q.client_phone||'')}</span></td>${agent?'':`<td data-l="Sales" class="ar">${esc(pname(q.agent_id))}</td>`}
    <td data-l="Type">${esc(RR_KIND[q.kind]||q.kind)}</td><td data-l="Paid" class="n">${egp(q.paid_snapshot)}</td><td data-l="Asked" class="n">${egp(q.requested_amount)}</td><td data-l="Rules say" class="n">${egp(q.suggested)}</td><td data-l="Approved" class="n">${q.amount!=null?'<b>'+egp(q.amount)+'</b>':'—'}</td>
    <td data-l="Send to">${esc(q.method||'')}<span class="s num">${esc(q.wallet_phone||'')}</span><span class="s ar">${esc(q.wallet_name||'')}</span></td>
    <td data-l="Status"><span class="pill ${RR_ST[q.status].c}">${RR_ST[q.status].t}</span>${rrLate(q)?' <span class="pill red">Late</span>':''}${q.status==='Paid'?`<span class="s">QuickBooks: ${q.qb_status==='synced'?'✓ '+esc(q.qb_ref||''):'not linked yet'}</span>`:''}</td><td>${act(q)}</td></tr>`).join('')||`<tr><td colspan="12" class="empty">${S.rr.tab==='pay'?'Nothing waiting for a transfer':S.rr.tab==='review'?'No requests waiting for review':'Nothing here'}</td></tr>`}
  </tbody></table></div>`;
  let why='';if(!agent){const real=L.filter(q=>q.status!=='Cancelled');const ag={};real.forEach(q=>{const k=pname(q.agent_id)||'—';const o=ag[k]||(ag[k]={n:0,paid:0,amt:0});o.n++;if(q.status==='Paid'){o.paid++;o.amt+=+q.amount||0}});
    const kc={};real.forEach(q=>kc[q.kind]=(kc[q.kind]||0)+1);
    why=real.length?`<div class="row" style="align-items:flex-start;gap:14px;margin-top:14px"><div class="card" style="flex:1;min-width:260px;padding:0"><div style="padding:14px 16px 6px"><h3>Requests by sales person</h3></div><table><thead><tr><th>Sales</th><th class="num">Requests</th><th class="num">Paid</th><th class="num">Refunded</th></tr></thead><tbody>${Object.entries(ag).sort((a,b)=>b[1].n-a[1].n).map(([k,o])=>`<tr><td class="ar">${esc(k)}</td><td class="num">${o.n}</td><td class="num">${o.paid}</td><td class="num">${egp(o.amt)}</td></tr>`).join('')}</tbody></table></div>
     <div class="card" style="flex:1;min-width:220px;padding:0"><div style="padding:14px 16px 6px"><h3>By type</h3></div><table><tbody>${Object.entries(kc).map(([k,n])=>`<tr><td>${esc(RR_KIND[k]||k)}</td><td class="num">${n}</td></tr>`).join('')}</tbody></table></div></div>`:''}
  return head+kp+tabs+tbl+why;
}
async function refundReqModal(r,b,kind,leadId){
  const k=kind==='overpaid'?'overpaid':'cancelled';
  let sug=0;try{sug=+(await Q(S.sb.rpc('refund_suggest',{p_res:r.id,p_kind:k})))||0}catch(_){}
  S.modal={type:'rr',res:r,leadId,sug};
  openModal(`${mhead('Refund request · '+esc(r.code)+' · <span class="ar">'+esc(r.client_name||'')+'</span>')}<div class="mb">
   <div class="card" style="background:var(--bg);font-size:13px">This only <b>opens a request</b>. The admin reviews it, then the money is sent and the screenshot attached. Nothing is refunded yet.</div>
   <div class="hint">Course price ${b.price!=null?egp(b.price):'—'} · paid so far ${egp(b.paid)}${b.over?' · overpaid by '+egp(b.over):''}</div>
   <div class="row"><div class="field"><label for="rr-kind">Refund type</label><select class="inp" id="rr-kind" data-act-ch="rr-kind">${Object.entries(RR_KIND).map(([v,t])=>`<option value="${v}" ${v===k?'selected':''}>${t}</option>`).join('')}</select></div>
    <div class="field" style="max-width:190px"><label for="rr-amt">Amount the client asks for (EGP) <i>*</i></label><input type="number" min="1" class="inp num" id="rr-amt" value="${esc(sug||'')}"><div class="hint" id="rr-sug">The rules say ${egp(sug)}</div></div></div>
   <div class="field"><label for="rr-why">Why does the client want a refund? <i>*</i></label><textarea class="inp ar" dir="auto" id="rr-why" rows="2" placeholder="مثلاً: المواعيد مش مناسبة له / دفع مرتين بالغلط / سافر"></textarea></div>
   <div class="card" style="background:var(--bg)"><h3 style="margin-bottom:10px">Where the money goes back</h3>
    <div class="row"><div class="field"><label for="rr-meth">Refund through</label><select class="inp" id="rr-meth">${REFUND_METHODS.map(m=>`<option>${m}</option>`).join('')}</select></div>
     <div class="field"><label for="rr-phone">Wallet / InstaPay number <i>*</i></label><input class="inp num" id="rr-phone" value="${esc(r.phone||'')}" inputmode="tel"></div></div>
    <div class="field" style="margin-top:8px"><label for="rr-name">Name on that number / account <i>*</i></label><input class="inp ar" dir="auto" id="rr-name" value="${esc(r.client_name&&!/^unknown$/i.test(r.client_name)?r.client_name:'')}" placeholder="The full name registered on the wallet or InstaPay"></div></div>
   ${proofInput('rr-reqproof','Extra screenshot (optional)','Not needed: the admin already sees the transfer screenshots from the booking. Attach something only if there is more, like the chat where the client asks for the refund.')}
   <div class="hint">Before you send it: did you offer the client to <b>defer to the next round</b> instead?</div>
  </div><div class="mf"><button class="btn bad" data-act="rr-save">Send refund request</button><button class="btn" data-act="close">Cancel</button></div>`);
}
async function rrKindChange(v){const m=S.modal;if(!m||m.type!=='rr')return;let sug=0;try{sug=+(await Q(S.sb.rpc('refund_suggest',{p_res:m.res.id,p_kind:v})))||0}catch(_){}m.sug=sug;const e=$('#rr-sug');if(e)e.textContent='The rules say '+egp(sug);const a=$('#rr-amt');if(a)a.value=sug||''}
const rrById=id=>(S.d.rr||[]).find(q=>q.id===+id);
function rrInfo(q){const row=(t,v)=>v?`<tr><td class="hint" style="width:150px">${t}</td><td>${v}</td></tr>`:'';
  return `<table style="font-size:13px"><tbody>${row('Contract',`<span class="num">${esc(q.res_code||'')}</span> · ${esc(q.course||'')}`)}${row('Client',`<span class="ar">${esc(q.client_name||'')}</span> <span class="num">${esc(q.client_phone||'')}</span>`)}${row('Sales',`<span class="ar">${esc(pname(q.agent_id))}</span>`)}
   ${row('Type',esc(RR_KIND[q.kind]||q.kind))}${row('Why',`<span class="ar" dir="auto">${esc(q.why||'')}</span>`)}${row('Paid when asked',egp(q.paid_snapshot)+(q.price_snapshot!=null?' of '+egp(q.price_snapshot):''))}
   ${row('Asked',egp(q.requested_amount))}${row('Rules say',egp(q.suggested))}${q.amount!=null?row('Approved','<b>'+egp(q.amount)+'</b>'):''}
   ${row('Send to',`${esc(q.method||'')} · <b class="num">${esc(q.wallet_phone||'')}</b> · <span class="ar">${esc(q.wallet_name||'')}</span>`)}
   ${row('Screenshot with the request',q.req_proof?`<button class="btn sm pri" data-act="proof-view" data-p="${esc(q.req_proof)}">📎 View screenshot</button>`:'<span class="hint">None attached</span>')}
   ${q._pays?row('Client\'s payments',q._pays.length?q._pays.map(p=>`<div style="margin:2px 0">${egp(p.amount)} · ${fmtDay(p.pay_date)}${p.method?' · '+esc(p.method):''} ${p.proof_path?`<button class="btn sm" data-act="proof-view" data-p="${esc(p.proof_path)}">📎 Screenshot</button>`:'<span class="pill amber">No screenshot</span>'}</div>`).join(''):'<span class="hint">No payments recorded</span>'):''}
   ${row('Opened',`${fmtWhen(q.requested_at)} by <span class="ar">${esc(pname(q.requested_by))}</span>`)}
   ${q.reviewed_at?row(q.status==='Cancelled'?'Withdrawn':'Reviewed',`${fmtWhen(q.reviewed_at)} by <span class="ar">${esc(pname(q.reviewed_by))}</span>${q.review_note?` — <span class="ar" dir="auto">${esc(q.review_note)}</span>`:''}`):''}
   ${q.paid_at?row('Paid',`${fmtDay(q.pay_date)} · ${esc(q.paid_method||'')} by <span class="ar">${esc(pname(q.paid_by))}</span>${q.pay_note?` — ${esc(q.pay_note)}`:''} ${q.proof_path?`<button class="btn sm" data-act="proof-view" data-p="${esc(q.proof_path)}">📎 Screenshot</button>`:''}`):''}
   ${q.status==='Paid'?row('QuickBooks',q.qb_status==='synced'?'✓ '+esc(q.qb_ref||''):'Not linked yet'):''}
   ${row('Status',`<span class="pill ${RR_ST[q.status].c}">${RR_ST[q.status].t}</span>${rrLate(q)?' <span class="pill red">Late</span>':''}`)}</tbody></table>`}
function rrReviewModal(q){S.modal={type:'rrr',id:q.id};
  openModal(`${mhead('Review refund · '+esc(q.res_code||''))}<div class="mb">${rrInfo(q)}
   <div class="row"><div class="field" style="max-width:200px"><label for="rv-amt">Amount to refund (EGP)</label><input type="number" min="1" class="inp num" id="rv-amt" value="${esc(q.suggested||q.requested_amount)}"><div class="hint">Rules say ${egp(q.suggested)} · asked ${egp(q.requested_amount)}</div></div></div>
   <div class="field"><label for="rv-note">Note</label><textarea class="inp ar" dir="auto" id="rv-note" rows="2" placeholder="Needed if you reject, defer, or approve a different amount than the rules"></textarea></div>
   <div class="hint"><b>Defer instead</b> = the client agreed to move to a later round. After you click it, move them in Rounds.</div>
  </div><div class="mf"><button class="btn pri" data-act="rr-approve" data-id="${q.id}">Approve</button><button class="btn" data-act="rr-defer" data-id="${q.id}">Defer instead</button><button class="btn bad" data-act="rr-reject" data-id="${q.id}">Reject</button><button class="btn ghost" data-act="close">Close</button></div>`,true)}
function rrPayModal(q){S.modal={type:'rrp',id:q.id};
  openModal(`${mhead('Send refund · '+esc(q.res_code||''))}<div class="mb">
   <div class="card" style="background:var(--bg)"><div style="font-size:22px;font-weight:700">${egp(q.amount)}</div><div>to <b class="num">${esc(q.wallet_phone||'')}</b> · ${esc(q.method||'')}</div><div class="ar" dir="auto">${esc(q.wallet_name||'')}</div></div>
   ${rrInfo(q)}
   <div class="row"><div class="field"><label for="rp-meth">Sent through</label><select class="inp" id="rp-meth">${REFUND_METHODS.map(m=>`<option ${m===q.method?'selected':''}>${m}</option>`).join('')}</select></div>
    <div class="field"><label for="rp-date">Transfer date</label><input type="date" class="inp" id="rp-date" value="${today()}"></div></div>
   ${proofInput('rr-proof','Transfer screenshot','Optional — image or PDF, up to 10 MB. You can attach it later.')}
   <div class="field"><label for="rp-note">Note</label><input class="inp" id="rp-note" placeholder="e.g. transfer reference number"></div>
  </div><div class="mf"><button class="btn pri" data-act="rr-pay-save" data-id="${q.id}">Mark as paid</button><button class="btn" data-act="close">Cancel</button></div>`,true)}
async function rrReload(){closeModal();if(S.view==='refunds')await loadRefunds();else if(S.view==='reservations')await loadRes();render()}
async function rrAct(act,a,id){
  if(act==='rr-tab'){S.rr.tab=a.dataset.k;render();return}
  if(act==='rr-open'){const q=rrById(id);if(!q)return;S.modal={type:'rro'};openModal(`${mhead('Refund request · '+esc(q.res_code||''))}<div class="mb">${rrInfo(q)}</div><div class="mf">${q.status==='Requested'&&isMgr()?`<button class="btn pri" data-act="rr-review" data-id="${q.id}">Review</button>`:''}${q.status==='Approved'&&isFin()?`<button class="btn pri" data-act="rr-pay" data-id="${q.id}">Mark as paid</button>`:''}<button class="btn" data-act="close">Close</button></div>`,true);return}
  if(act==='rr-review'){const q=rrById(id);if(q)rrReviewModal(q);return}
  if(act==='rr-pay'){const q=rrById(id);if(q)rrPayModal(q);return}
  if(act==='rr-save'){const m=S.modal;const amt=+$('#rr-amt').value;const why=$('#rr-why').value.trim(),ph=$('#rr-phone').value.trim(),nm=$('#rr-name').value.trim();
    if(!(amt>0)){toast('Enter the amount');return}if(!why){toast('Write why the client wants a refund');return}if(!ph||!nm){toast('Write the number and the name the money goes back to');return}
    a.disabled=true;const ok=await guard(async()=>{const proof=await uploadProof('rr-reqproof','refund-req');return Q(S.sb.rpc('refund_request',{p_res:m.res.id,p_kind:$('#rr-kind').value,p_amount:amt,p_why:why,p_method:$('#rr-meth').value,p_phone:normPhone(ph)||ph,p_name:nm,p_proof:proof}))},'Refund request sent to your team leader ✓');a.disabled=false;if(ok){markSheetRed({reservation_id:m.res.id},'refund');await rrReload()}return}
  if(act==='rr-approve'||act==='rr-reject'||act==='rr-defer'){const amt=+$('#rv-amt').value;const note=$('#rv-note').value.trim();
    if(act!=='rr-approve'&&!note){toast('Write a note');return}
    a.disabled=true;const ok=await guard(()=>Q(S.sb.rpc('refund_review',{p_id:+id,p_action:act.slice(3),p_amount:act==='rr-approve'?amt:null,p_note:note||null})),act==='rr-approve'?'Approved ✓ Finance will send it':act==='rr-defer'?'Marked as deferred ✓ Move the client in Rounds':'Rejected');a.disabled=false;if(ok){await rrReload();if(act==='rr-approve')refundToSheet(id)}return}
  if(act==='rr-pay-save'){
    a.disabled=true;const ok=await guard(async()=>{const path=await uploadProof('rr-proof','refund');await Q(S.sb.rpc('refund_pay',{p_id:+id,p_method:$('#rp-meth').value,p_date:$('#rp-date').value||today(),p_proof:path,p_note:$('#rp-note').value.trim()||null}))},'Refund marked as paid ✓');a.disabled=false;if(ok)await rrReload();return}
  if(act==='rr-cancel'){if(!confirm('Withdraw this refund request?'))return;const ok=await guard(()=>Q(S.sb.rpc('refund_cancel',{p_id:+id})),'Request withdrawn');if(ok)await rrReload();return}
}

async function savePay(){
  const m=S.modal;const amt=+$('#py-amt').value;if(!(amt>0)){toast('Enter an amount');return}
  const refund=m.kind!=='payment';const reason=refund?$('#py-reason').value:null;const b=resBalance(m.res);
  if(refund&&amt>b.paid){toast(`You can refund at most ${egp(b.paid)}, the amount they paid`);return}
  const close=refund&&$('#py-close').checked;
  let rf={};
  if(refund){const meth=$('#py-meth').value,why=$('#py-why').value.trim(),ph=$('#py-phone').value.trim(),nm=$('#py-name').value.trim();
    if(!why){toast('Write why the client wants a refund');return}
    if(meth!=='Cash'&&!ph){toast('Enter the number the money goes back to');return}
    if(meth!=='Cash'&&!nm){toast('Enter the name on that number or account');return}
    rf={refund_why:why,refund_phone:normPhone(ph)||ph||null,refund_name:nm||null};}
  const ok=await guard(async()=>{const proof=await uploadProof('py-proof','res');
    await Q(S.sb.from('reservation_payments').insert({reservation_id:m.resId,kind:refund?'refund':'payment',amount:amt,method:$('#py-meth').value,refund_reason:reason,...rf,note:$('#py-note').value.trim()||null,pay_date:$('#py-date').value||today(),proof_path:proof,by:S.me.id}));
    if(close)await Q(S.sb.from('reservations').update({status:'Refunded'}).eq('id',m.resId));
    if(m.leadId)await addEvent(m.leadId,refund?'refund':'payment',{comment:$('#py-note').value.trim()||null,data:{code:m.res.code,amount:amt,method:$('#py-meth').value,reason,closed:close,...rf}});
  },refund?'Refund saved ✓':'Payment saved ✓');
  if(ok){closeModal();loadView();if(m.leadId)clientModal(m.leadId)}
}
function eventLine(e){
  const d=e.data||{};const who=`<span class="ar">${esc(e.by||!d.agent?pname(e.by):d.agent+' (CRM)')}</span>`;
  let body='';
  if(e.type==='created')body=`Came in as a lead from <b>${esc(d.platform||'—')}</b> for <b>${esc(d.course||'—')}</b>${d.agent_id?` · assigned to <span class="ar">${esc(pname(d.agent_id))}</span>`:' · unassigned'}`;
  else if(e.type==='reassigned')body=`Moved from <span class="ar">${esc(pname(d.from))}</span> to <span class="ar">${esc(pname(d.to))}</span>`;
  else if(e.type==='call')body=`Call · ${pill(e.status)}${d.qualified===true?' <span class="pill green">Qualified</span>':d.qualified===false?' <span class="pill red">Not qualified</span>':''}${d.reason?` <span class="pill">${esc(d.reason)}</span>`:''}${e.comment?`<div class="ar" dir="auto">${esc(e.comment)}</div>`:''}`;
  else if(e.type==='reserved')body=`<b>Reserved</b> ${esc(d.course||'')}${d.group_id?' · '+esc(groupName(d.group_id)):''} · ${egp(d.amount)} (${esc(d.payment||'')}, ${esc(d.method||'')}) · <span class="num">${esc(d.code||'')}</span>`;
  else if(e.type==='payment')body=`<b>Payment</b> ${egp(d.amount)} · ${esc(d.method||'')} · <span class="num">${esc(d.code||'')}</span>${e.comment?`<div class="ar" dir="auto">${esc(e.comment)}</div>`:''}`;
  else if(e.type==='refund')body=`<b style="color:var(--bad)">Refund</b> ${egp(d.amount)} · ${esc({overpaid:'paid more than the price',cancelled:'cancelled',other:'other'}[d.reason]||d.reason||'')} · ${esc(d.method||'')}${d.refund_phone?` to <span class="num">${esc(d.refund_phone)}</span>`:''}${d.refund_name?` (<span class="ar">${esc(d.refund_name)}</span>)`:''} · <span class="num">${esc(d.code||'')}</span>${d.closed?' · reservation closed':''}${d.refund_why?`<div class="ar" dir="auto"><b>Why:</b> ${esc(d.refund_why)}</div>`:''}${e.comment?`<div class="ar" dir="auto">${esc(e.comment)}</div>`:''}`;
  else if(e.type==='refund_req')body=`<b style="color:var(--bad)">Refund request</b> · ${esc(RR_ST[d.step]?.t||d.step||'')} · ${egp(d.amount)} · <span class="num">${esc(d.code||'')}</span>${d.why?`<div class="ar" dir="auto"><b>Why:</b> ${esc(d.why)}</div>`:''}${e.comment?`<div class="ar" dir="auto">${esc(e.comment)}</div>`:''}`;
  else if(e.type==='group_joined')body=`<b>Joined group</b> ${esc(groupName(d.group_id))}`;
  else if(e.type==='edited')body=`Details updated${e.comment?': '+esc(e.comment):''}`;
  else body=`${esc(e.type)}${e.comment?`<div class="ar" dir="auto">${esc(e.comment)}</div>`:''}`;
  return `<div class="tl k-${esc(e.type)}"><div class="m">${fmtWhen(e.at)} · ${who}</div>${body}</div>`;
}
async function clientModal(id){
  openModal(`${mhead('Client')}<div class="mb"><div class="empty"><span class="spin"></span></div></div>`,true);
  let F;try{F=await getLeadFull(id)}catch(e){toast(errMsg(e));closeModal();return}
  const l=F.lead;const ev=F.events;
  const reached=ev.some(e=>e.type==='call'&&!NO_REACH.includes(e.status));const interested=ev.some(e=>e.type==='call'&&['Possible Lead','Send Details WP','Call Later','Reserved'].includes(e.status));
  const stages=[['Lead in',true],['Called',ev.some(e=>e.type==='call')],['Reached',reached],['Interested',interested],['Reserved',F.res.length>0||l.status==='Reserved'],['In a group',!!l.group_id]];
  S.modal={type:'client',id};
  openModal(`${mhead('<span class="ar">'+esc(l.name||'Unknown')+'</span>')}<div class="mb">
   <div class="who"><div><span class="nm ar">${esc(l.name||'Unknown')}</span><span class="num">${esc(l.phone)}</span><div class="hint">${esc(l.course||'—')} · ${esc(l.platform||'—')}${l.city?' · '+esc(l.city):''} · agent: <span class="ar">${esc(l.agent_id||!l.legacy_agent?pname(l.agent_id):l.legacy_agent+' (CRM)')}</span></div></div><div class="sp"></div>
    ${pill(l.status)}<a class="btn" href="tel:${esc(l.phone)}">📞 Call</a><a class="btn" href="${waLink(l.phone)}" target="_blank" rel="noopener">WhatsApp</a></div>
   <div class="stages">${stages.map(([t,on])=>`<span class="${on?'on':''}">${t}</span>`).join('')}</div>
   ${F.res.length?`<div><h3 style="margin-bottom:8px">Reservations & payments</h3><div style="display:flex;flex-direction:column;gap:10px">${F.res.map(r=>resCard(r,l.id)).join('')}</div></div>`:''}
   <div><h3 style="margin-bottom:8px">History (${ev.length})</h3><div class="timeline">${ev.map(eventLine).join('')||'<div class="hint">Nothing yet</div>'}</div></div>
   <div class="row"><input class="inp ar" id="cl-note" placeholder="Add a note to this client's history…" style="flex:1"><button class="btn" data-act="add-note" data-id="${l.id}">Add note</button></div>
  </div><div class="mf"><button class="btn pri" data-act="call" data-id="${l.id}">Log a call / update status</button>${(()=>{const r=F.res.find(x=>{const b=resBalance(x);return !b.closed&&b.paid>0});return r?`<button class="btn bad" data-act="refund" data-id="${r.id}" data-l="${l.id}" data-k="refund">Refund</button>`:''})()}${F.res.length&&!l.group_id?`<button class="btn" data-act="join-group" data-id="${l.id}">Put in a group</button>`:''}<button class="btn" data-act="close">Close</button></div>`,true);
}
async function callModal(id){
  openModal(`${mhead('Call & update status')}<div class="mb"><div class="empty"><span class="spin"></span></div></div>`);
  let F;try{[F]=await Promise.all([getLeadFull(id),loadSeats()])}catch(e){toast(errMsg(e));closeModal();return}
  const l=F.lead;const t=today();const tc=F.events.filter(e=>e.type==='call'&&dayOf(e.at)===t).length;const mgr=isMgr();
  const course=S.courses.find(c=>c.name===l.course);
  /* follow-up is required only the first time: once this agent has set a follow-up on this client, later updates don't need one and the client leaves Follow-up */
  const fuDone=F.events.some(e=>e.type==='call'&&e.data&&(e.data.follow_up||e.data.follow_up_at)&&(!l.assigned_at||e.at>=l.assigned_at));
  /* reservations that still have no day & time: the agent can pick it here, the reservation itself stays as it is */
  const pend=F.res.filter(r=>!r.group_id&&!['Refunded','Cancelled'].includes(r.status)&&courseGroups(r.course).length);
  S.modal={type:'call',id,lead:l,fuDone,pend};
  setTimeout(()=>pend.forEach(r=>{const sr=$('#pg-round-'+r.id);const k=r.round_name?locKey(r.round_name):'';if(sr&&k&&[...sr.options].some(o=>o.value===k)){sr.value=k;$('#pg-group-'+r.id).innerHTML=timeOptions(r.course,k)}}),0);
  openModal(`${mhead('Call & update status')}<div class="mb">
   <div class="who"><div><span class="nm ar">${esc(l.name||'Unknown')}</span><span class="num">${esc(l.phone)}</span><div class="hint">${esc(l.course||'')} · ${esc(l.platform||'')} · came in ${fmtDay(dayOf(l.created_at))} · <span class="ar">${esc(pname(l.agent_id))}</span></div></div><div class="sp"></div>
    <a class="btn pri" href="tel:${esc(l.phone)}">📞 Call</a><a class="btn" href="${waLink(l.phone)}" target="_blank" rel="noopener">WhatsApp</a></div>
   ${pend.map(r=>`<div class="card" style="background:var(--bg)"><h3 style="margin-bottom:6px">📅 Pick the day & time · <span class="num">${esc(r.code)}</span> · ${esc(r.course||'')}</h3><div class="hint" style="margin-bottom:8px">This client is booked but has no day & time yet. Pick it here. The reservation and its payments stay as they are. If the time you need is not in the list, ask your admin to add it in Settings.</div>
    <div class="row"><div class="field"><label for="pg-round-${r.id}">Round</label><select class="inp" id="pg-round-${r.id}" data-act-ch="pg-round" data-rid="${r.id}">${roundOptions(r.course)}</select></div>
    <div class="field"><label for="pg-group-${r.id}">Day & time</label><select class="inp" id="pg-group-${r.id}">${timeOptions(r.course,'')}</select></div></div></div>`).join('')}
   ${tc>=2?`<div class="note bad">This client was already called ${tc} times today. The rule is two calls a day at most.</div>`:''}
   <div class="row"><div class="field"><label for="c-name">Name</label><input class="inp ar" id="c-name" value="${esc(l.name&&!/^unknown$/i.test(l.name)?l.name:'')}" placeholder="Unknown"></div>
    <div class="field"><label for="c-city">Governorate</label><select class="inp" id="c-city"><option value="">—</option>${GOVS.map(g=>`<option ${l.city===g?'selected':''}>${g}</option>`).join('')}</select></div></div>
   <div class="row"><div class="field"><label for="c-st">Status <i>*</i></label><select class="inp" id="c-st" data-act-ch="c-st"><option value="">— Select —</option>${STATUSES.filter(s=>s.k!=='New').map(s=>`<option>${s.k}</option>`).join('')}</select></div>
    <div class="field"><label for="c-q">Qualified?</label><select class="inp" id="c-q"><option value="">Not set</option><option value="1">Qualified</option><option value="0">Not qualified</option></select></div></div>
   <div class="field"><label for="c-cm">Comment <i>*</i></label><textarea class="inp ar" dir="auto" id="c-cm" rows="3" placeholder="What did the client say?"></textarea></div>
   <div class="row"><div class="field" id="why-box" style="display:none"><label for="c-why">Why not interested? <i>*</i></label><select class="inp" id="c-why"><option value="">— Pick the reason —</option>${LOST.map(r=>`<option>${esc(r)}</option>`).join('')}</select></div>
    <div class="field"><label for="c-fu">Next follow-up / call back <i id="c-fu-req" style="${fuDone?'display:none':''}">*</i></label><div class="row" style="gap:6px;flex-wrap:nowrap"><input type="date" class="inp" id="c-fu" min="${t}" value="${fuDone||fuDue(l)?'':esc(l.follow_up||'')}"><input type="time" class="inp" id="c-fut" aria-label="Time" value="${l.follow_up_at&&!fuDone&&!fuDue(l)?hhmm(l.follow_up_at):''}" style="max-width:130px"></div>
     <div class="fuq">${[['h1','In 1 hour'],['h2','In 2 hours'],['ev','Today 7 PM'],['tm','Tomorrow 12 PM'],['x','Clear']].map(([k,v])=>`<button type="button" class="btn sm" data-act="fu-quick" data-k="${k}">${v}</button>`).join('')}</div>
     <div class="hint" id="c-fu-h">${fuDone?'<b>Optional.</b> This client already had a follow-up, so after this update it leaves Follow-up. Pick a day only if you want to call again.':'Pick a time and it pops up as a reminder when it comes. Same day is fine.'}</div></div></div>
   <div id="res-box" class="card" style="background:var(--bg);display:none"><h3 style="margin-bottom:10px">Reservation details</h3>
    <div class="row"><div class="field"><label for="r-course">Course</label><select class="inp" id="r-course" data-act-ch="r-course">${courseNames().filter(c=>!isCourseParent(c)).map(c=>courseOpt(c,c===bookCourse(l.course))).join('')}</select></div>
     <div class="field"><label for="r-round">Round <i>*</i></label><select class="inp" id="r-round" data-act-ch="r-round">${roundOptions(courseNames().includes(bookCourse(l.course))?bookCourse(l.course):courseNames()[0])}</select>${isAdmin()?'<a href="#config" class="hint" data-act="close">+ Add a round in Settings</a>':''}</div></div>
    <div class="row" style="margin-top:8px"><div class="field"><label for="r-group">Days & time <i>*</i></label><select class="inp" id="r-group" data-act-ch="r-group">${timeOptions('','')}</select></div></div>
    <div class="row" style="margin-top:8px"><div class="field"><label for="r-att">Attendance</label><select class="inp" id="r-att"><option>Offline</option><option>Online</option></select></div>
     <div class="field"><label for="r-amt">Amount paid (EGP) <i>*</i></label><input class="inp num" type="number" min="0" id="r-amt" placeholder="${course&&course.price?course.price:''}"></div></div>
    <div class="row" style="margin-top:8px"><div class="field"><label for="r-pay">Payment</label><select class="inp" id="r-pay"><option>Deposit</option><option>Full</option></select></div>
     <div class="field"><label for="r-meth">Method</label><select class="inp" id="r-meth">${METHODS.map(m=>`<option>${m}</option>`).join('')}</select></div></div>
    <div class="row" style="margin-top:8px"><div class="field"><label for="r-plan">Plan <i>*</i></label><select class="inp" id="r-plan" data-act-ch="r-plan"><option value="">— Cash or installments —</option><option value="كاش">Cash (كاش)</option><option value="قسط">Installments (قسط)</option></select></div>
     <div class="field"><label for="r-to">Paid to (wallet / InstaPay number)</label><input class="inp" id="r-to" placeholder="01080316147 / ادهم"></div></div>
    <div class="field" style="margin-top:8px"><label for="r-email">Client email</label><input class="inp" id="r-email" type="email" placeholder="name@gmail.com"></div>
    <div id="r-edu" style="display:${isEdu(bookCourse(l.course))?'':'none'};margin-top:8px"><div class="hint">Edukido: the client name above is the child's name.</div>
     <div class="row"><div class="field"><label for="r-mn">Mother name</label><input class="inp ar" dir="auto" id="r-mn"></div><div class="field"><label for="r-mp">Mother mobile</label><input class="inp num" id="r-mp" inputmode="tel"></div></div>
     <div class="row"><div class="field"><label for="r-fn">Father name</label><input class="inp ar" dir="auto" id="r-fn"></div><div class="field"><label for="r-loc">Location</label><input class="inp ar" dir="auto" id="r-loc" placeholder="e.g. Online"></div></div></div>
    <div class="row" style="margin-top:8px"><div class="field"><label for="r-pc">Cash price (EGP) <i>*</i></label><input class="inp num" type="number" min="1" id="r-pc" placeholder="e.g. 11000"></div>
     <div class="field"><label for="r-pi">Installments price (EGP) <i>*</i></label><input class="inp num" type="number" min="1" id="r-pi" placeholder="e.g. 12000"></div></div>
    <div class="hint">Write both prices the client was offered, whatever they chose.</div>
    <div style="margin-top:8px">${proofInput('r-proof','Transfer screenshot <i>*</i>','Required. Screenshot of the transfer, image or PDF, up to 10 MB')}</div>
    <div class="hint" id="r-price-h" style="margin-top:6px">${priceHint(bookCourse(l.course)||courseNames()[0],'')}</div></div>
   ${mgr?`<div class="field"><label for="c-mv">Reassign to another agent</label><select class="inp ar" id="c-mv"><option value="">— Keep with ${esc(pname(l.agent_id))} —</option>${myAgents().filter(a=>a.id!==l.agent_id).map(a=>`<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>`:''}
   <details><summary style="cursor:pointer;font-weight:600">History (${F.events.length})</summary><div class="timeline" style="margin-top:8px;max-height:260px;overflow:auto">${F.events.slice().reverse().map(eventLine).join('')}</div></details>
  </div><div class="mf"><button class="btn pri" data-act="save-call" data-id="${l.id}">Save</button><button class="btn" data-act="close">Cancel</button></div>`);
}
/* reservation picker: first the course's rounds, then only the chosen round's places / times */
function courseGroups(course){return S.groups.filter(g=>g.active&&!!course&&g.course===course)}
function roundOptions(course){const gs=courseGroups(course);const names=[...new Set(gs.map(g=>locKey(g.name)))].sort((a,b)=>rnum(b)-rnum(a)||a.localeCompare(b));
  return `<option value="">${names.length?'— Pick the round —':'— No rounds for this course yet —'}</option>${names.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('')}`}
function timeOptions(course,round){if(!round)return '<option value="">— Pick the round first —</option>';
  const gs=courseGroups(course).filter(g=>locKey(g.name)===round&&(g.location||g.schedule));const gl=g=>[g.location,g.schedule].filter(Boolean).join(' · ')||g.name;
  return `${gs.length?'<option value="">— Pick the day & time —</option>':''}<option value="r:${esc(round)}" ${gs.length?'':'selected'}>Not decided yet${gs.length?'':' (no times set for this round yet)'}</option>${gs.sort((a,b)=>gl(a).localeCompare(gl(b))).map(g=>{const st=seatOf(g);return `<option value="${g.id}" data-mode="${esc(g.mode||'')}" ${st.full?'disabled':''}>${esc(gl(g))}${g.start_date?' · starts '+fmtDay(g.start_date):''}${st.full?' · FULL':st.cap?` · ${st.left} seat${st.left===1?'':'s'} left`:''}</option>`}).join('')}`}
function groupOptions(course,withRounds){const gs=S.groups.filter(g=>g.active&&!!course&&g.course===course);
  const byR={};gs.forEach(g=>{const k=locKey(g.name);(byR[k]=byR[k]||[]).push(g)});const names=Object.keys(byR).sort((a,b)=>rnum(b)-rnum(a)||a.localeCompare(b));
  const gl=g=>[g.location,g.schedule].filter(Boolean).join(' · ')||g.name;
  return `<option value="">${gs.length?(withRounds?'— Pick the round —':'— Decide later —'):'— No groups for this course yet —'}</option>${names.map(n=>`<optgroup label="${esc(n)}">${withRounds?`<option value="r:${esc(n)}">${esc(n)} · place not chosen yet</option>`:''}${byR[n].sort((a,b)=>gl(a).localeCompare(gl(b))).map(g=>{const st=seatOf(g);return `<option value="${g.id}" data-mode="${esc(g.mode||'')}" ${st.full?'disabled':''}>${esc(n)} · ${esc(gl(g))}${g.start_date?' · starts '+fmtDay(g.start_date):''}${st.full?' · FULL':st.cap?` · ${st.left} seat${st.left===1?'':'s'} left`:''}</option>`}).join('')}</optgroup>`).join('')}`}
async function saveCall(id){
  const l=S.modal?.lead;if(!l||l.id!==id)return;
  const st=$('#c-st').value,cm=$('#c-cm').value.trim(),mv=$('#c-mv')?.value;
  const pg=(S.modal.pend||[]).map(r=>({r,g:+($('#pg-group-'+r.id)?.value)||0})).filter(x=>x.g);
  if(!st&&!mv&&!pg.length){toast('Pick a status');return}
  if(st&&!cm){toast('Add a comment about the call');return}
  let resv=null;
  if(st==='Reserved'){const amt=$('#r-amt').value;if(amt===''){toast('Enter the amount paid');return}
    if(!$('#r-round').value&&$('#r-round').options.length>1){toast('Pick the round');$('#r-round').focus();return}
    if($('#r-round').value&&!$('#r-group').value){toast('Pick the day & time (or "Not decided yet")');$('#r-group').focus();return}
    if(!$('#r-plan').value){toast('Pick cash or installments');$('#r-plan').focus();return}
    const pc=+$('#r-pc').value,pi=+$('#r-pi').value;if(!(pc>0)){toast('Write the cash price');$('#r-pc').focus();return}if(!(pi>0)){toast('Write the installments price');$('#r-pi').focus();return}
    const rp=$('#r-plan').value==='قسط'?pi:pc;
    const pfile=$('#r-proof').files&&$('#r-proof').files[0];if(!pfile){toast('Attach the transfer screenshot');$('#r-proof').focus();return}
    if(!(+amt>0)){toast('Enter the amount the client paid');$('#r-amt').focus();return}
    resv={agreed:rp,price_cash:pc,price_inst:pi,course:$('#r-course').value,group_id:+$('#r-group').value||null,round_name:$('#r-group').value.startsWith('r:')?$('#r-group').value.slice(2):null,attendance:$('#r-att').value,amount:+amt,payment:$('#r-pay').value,method:$('#r-meth').value,plan:$('#r-plan').value||null,paid_to:$('#r-to').value.trim()||null,email:$('#r-email').value.trim()||null};
    if(isEdu(resv.course)){resv.mother_name=$('#r-mn').value.trim()||null;{const mp=enDigits($('#r-mp').value.trim());resv.mother_phone=mp?(normPhone(mp)||mp):null}resv.father_name=$('#r-fn').value.trim()||null;resv.notes=$('#r-loc').value.trim()?'Location: '+$('#r-loc').value.trim():null}}
  const name=$('#c-name').value.trim()||l.name||'Unknown',city=$('#c-city').value||l.city||null;
  if(resv&&(!name||/^unknown$/i.test(name))){toast('Write the client\'s full name — it goes to the round Google Sheet');$('#c-name').focus();return}
  if(resv&&name.trim().split(/\s+/).filter(w=>w.replace(/[^\p{L}]/gu,'').length>=2).length<2){toast('Write the client\'s name in two parts at least (first name and father\'s name)');$('#c-name').focus();return}
  const fd=$('#c-fu').value,ft=$('#c-fut').value;
  if(st==='Call Later'&&(!fd||!ft)){toast('Set the day and time to call back');$('#c-fut').focus();return}
  if(ft&&!fd){toast('Pick the day for the follow-up');return}
  if(st&&!S.modal.fuDone&&!['Reserved','Not Interested'].includes(st)&&!fd){toast('Set the next follow-up day — it is required');$('#c-fu').focus();return}
  const fat=fd&&ft?new Date(fd+'T'+ft):null;
  if(fat&&fat<new Date(Date.now()-5*60000)&&(fat.toISOString()!==l.follow_up_at)){toast('That follow-up time has already passed');return}
  const why=st==='Not Interested'?$('#c-why').value:'';if(st==='Not Interested'&&!why){toast('Pick why the client is not interested');$('#c-why').focus();return}
  const patch={name,city,follow_up:fd||null,follow_up_at:fat?fat.toISOString():null};
  /* an update closes the follow-up that was due: a day of today or earlier with no later time does not keep it in Follow-up */
  if(patch.follow_up&&patch.follow_up<=today()&&!(fat&&fat>new Date())){patch.follow_up=null;patch.follow_up_at=null}
  if(st){const qv=$('#c-q').value;patch.status=st;patch.qualified=qv===''?l.qualified:qv==='1';patch.last_call_at=nowISO();patch.calls_count=(l.calls_count||0)+1;
    if(['Reserved','Not Interested'].includes(st)){patch.follow_up=null;patch.follow_up_at=null}if(st==='Reserved')patch.interest_group='reserved';patch.lost_reason=st==='Not Interested'?why:null;
    if(resv){patch.course=resv.course;if(resv.group_id)patch.group_id=resv.group_id}}
  if(resv){const key=String(l.phone||'').replace(/\D/g,'').slice(-10);
    const ex=key?await Q(S.sb.from('reservations').select('code,course,status').ilike('phone','%'+key)).catch(()=>[]):[];
    const same=ex.find(r=>String(r.course||'').trim().toLowerCase()===String(resv.course||'').trim().toLowerCase()&&!['Refunded','Cancelled'].includes(r.status));
    if(same){toast(`This client already has a reservation for ${resv.course} (${same.code}). Open it from Reservations instead of booking again.`);return}}
  const ok=await guard(async()=>{const proof=resv?await uploadProof('r-proof','res'):null;
    await Q(S.sb.from('leads').update(patch).eq('id',id));
    if(st)await addEvent(id,'call',{status:st,comment:cm,data:{qualified:patch.qualified??null,reason:why||undefined,follow_up:patch.follow_up,follow_up_at:patch.follow_up_at}});
    if(resv){const code='RES-'+today().replace(/-/g,'')+'-'+String(Math.floor(Math.random()*90000)+10000);
      const pf=priceFor(resv.course,resv.plan);const {amount:paid,agreed,...rest}=resv;const price=agreed||pf.price;rest.offer_id=pf.offer?pf.offer.id:null;
      const rr=await Q(S.sb.from('reservations').insert({...rest,price,code,lead_id:id,client_name:name,phone:l.phone,agent_id:l.agent_id||S.me.id,created_by:S.me.id}).select('id').single());
      {const g=resv.group_id?S.groups.find(x=>x.id===resv.group_id):null;setTimeout(()=>pushResToSheet(rr.id,{round:g?g.name:(resv.round_name||''),location:g?[g.location,g.schedule].filter(Boolean).join(' '):(isEdu(resv.course)?($('#r-loc')?$('#r-loc').value.trim():''):''),agent:pname(l.agent_id||S.me.id),offer:pf.offer?(pf.offer.title||''):''}),300)}
      if(paid>0)await Q(S.sb.from('reservation_payments').insert({reservation_id:rr.id,kind:'payment',amount:paid,method:resv.method,note:resv.payment,proof_path:proof,by:S.me.id}));
      await addEvent(id,'reserved',{data:{...resv,code}});if(resv.group_id)await addEvent(id,'group_joined',{data:{group_id:resv.group_id}});}
    for(const {r,g} of pg){await Q(S.sb.rpc('set_res_group',{p_res:r.id,p_group:g}));const gr=S.groups.find(x=>x.id===g);
      if(gr&&(isAdmin()||Date.now()-new Date(r.created_at).getTime()<7*864e5))setTimeout(()=>pushResToSheet(r.id,{round:gr.name,location:[gr.location,gr.schedule].filter(Boolean).join(' '),agent:pname(r.agent_id||l.agent_id),offer:''},true),300)}
    if(mv){await addEvent(id,'reassigned',{data:{from:l.agent_id,to:mv}});await Q(S.sb.from('leads').update({agent_id:mv,assigned_at:nowISO()}).eq('id',id))}
  },resv?'Reservation saved ✓':pg.length&&!st?'Day & time saved ✓':mv?'Saved and reassigned ✓':'Saved ✓');
  if(ok)checkReminders(true);
  if(ok){closeModal();loadView()}
}
function joinGroupModal(id,course){
  S.modal={type:'join',id};
  openModal(`${mhead('Put client in a group')}<div class="mb"><div class="field"><label for="jg-g">Group / round</label><select class="inp" id="jg-g">${groupOptions(course)}</select></div>
   <div class="hint">Groups are managed by your admin in Settings.</div></div><div class="mf"><button class="btn pri" data-act="save-join" data-id="${id}">Save</button><button class="btn" data-act="close">Cancel</button></div>`);
}

/* ================= import ================= */
function impState(){if(!S.imp)S.imp={text:'',rows:[],fileName:'',platform:'',course:'',mode:'equal',agent:'',selected:new Set(myAgents().map(a=>a.id)),skipDup:true,busy:false,dups:new Set(),checking:false};return S.imp}
function parseTable(text){const lines=text.replace(/\r/g,'').split('\n').filter(l=>l.trim());if(!lines.length)return[];
  const f=lines[0];const d=f.includes('\t')?'\t':(f.split(';').length>f.split(',').length?';':',');
  return lines.map(line=>{const out=[];let cur='',q=false;for(let i=0;i<line.length;i++){const ch=line[i];
    if(q){if(ch==='"'){if(line[i+1]==='"'){cur+='"';i++}else q=false}else cur+=ch}else if(ch==='"')q=true;else if(ch===d){out.push(cur);cur=''}else cur+=ch}out.push(cur);return out.map(s=>s.trim())});}
function rowsToLeads(rows){
  rows=rows.filter(r=>r&&r.some(c=>String(c??'').trim()));if(!rows.length)return[];
  const h=rows[0].map(x=>String(x??'').toLowerCase());
  let pi=h.findIndex(x=>/mobile|phone|number|رقم|موبايل|تليفون|هاتف|whats/.test(x));let ni=h.findIndex(x=>/name|اسم/.test(x));let ci=h.findIndex(x=>/city|gov|محافظ|مدينة/.test(x));let start=1;
  if(pi<0){start=0;pi=rows[0].findIndex(c=>normPhone(c));if(pi<0)pi=1;ni=pi===0?1:0}
  if(ni<0)ni=pi===0?1:0;
  return rows.slice(start).map(r=>{const raw=String(r[pi]??'').trim();return {name:String(r[ni]??'').trim()||'Unknown',raw,phone:normPhone(raw),city:ci>=0?String(r[ci]??'').trim():''}}).filter(r=>r.raw||r.name!=='Unknown');
}
async function checkDups(){const s=impState();const phones=[...new Set(s.rows.map(r=>r.phone).filter(Boolean))];s.dups=new Set();s.checking=true;render();
  try{for(let i=0;i<phones.length;i+=150){const d=await Q(S.sb.from('leads').select('phone').in('phone',phones.slice(i,i+150)));d.forEach(x=>s.dups.add(x.phone))}}catch(e){toast(errMsg(e))}
  s.checking=false;render()}
function distPlan(n,ids){const p={};if(!ids.length)return p;for(let i=0;i<n;i++){const id=ids[i%ids.length];p[id]=(p[id]||0)+1}return p}
/* ================= automatic daily distribution (InstantDM sheet → inbox → agents at a fixed hour) ================= */
async function loadAuto(){if(!isAdmin()){S.d.auto=null;return}
  const [rules,inbox,runs]=await Promise.all([all(()=>S.sb.from('dist_rules').select('*')),all(()=>S.sb.from('lead_inbox').select('id,course,skipped').is('distributed_at',null)),Q(S.sb.from('dist_runs').select('*').order('at',{ascending:false}).limit(5))]);
  const info=await S.sb.rpc('auto_dist_info').then(r=>r.data).catch(()=>null);
  S.d.auto={rules:Object.fromEntries((rules||[]).map(r=>[r.agent_id,r])),inbox:inbox||[],runs:runs||[],info}}
// what the last automatic run did, in one line, and whether today's run is missing
function autoStatus(A){const I=A.info||{};const st=I.stage||{},L=I.last||{},R=I.reply||{},names=I.names||{};const hr=+setting('auto_dist_hour',14);
  const ago=t=>{const m=Math.round((Date.now()-new Date(t))/60000);return m<1?'just now':m<60?m+' min ago':Math.round(m/60)+' h ago'};
  if(['started','loaded','running'].includes(st.stage)&&st.t0&&Date.now()-new Date(st.t0)<10*60000)return `<div class="note info">⏳ Distribution running now (started ${ago(st.t0)}). The page updates when you press Refresh.</div>`;
  let bad='';if(['started','loaded','running'].includes(st.stage)&&st.t0)bad=`The run that started ${fmtWhen(st.t0)} did not finish${R&&R.text&&/ok":false/.test(R.text)?': '+esc(R.text.replace(/.*"error":"?/,'').slice(0,160)):''}.`;
  const todayRun=A.runs.some(r=>r.at&&dstr(new Date(r.at))===today());const late=setting('auto_dist_on',false)===true&&new Date().getHours()>hr&&!todayRun;
  const res=L.result||{};const per=Object.entries(res.per_agent||{}).map(([id,n])=>esc(names[id]||pname(id))+' '+n).join(' · ');
  return `${bad||late?`<div class="note bad">⚠️ ${bad||'No distribution ran today yet.'} Press <b>Read the sheet & distribute now</b>.</div>`:''}${L.at?`<div class="note good">Last automatic run: <b>${fmtWhen(L.at)}</b> · ${res.given??0} given · ${res.waiting??0} waiting${L.skipped?` · skipped ${(L.skipped.repeated||0)+(L.skipped.reserved||0)+(L.skipped.recent||0)}`:''}${per?`<div class="hint" style="margin-top:4px">${per}</div>`:''}</div>`:''}`}
function autoCard(){const A=S.d.auto;if(!isAdmin()||!A)return '';const on=setting('auto_dist_on',false)===true;const hr=+setting('auto_dist_hour',14);
  const ags=Object.values(S.profiles).filter(p=>p.active&&takesCalls(p)).sort((a,b)=>a.name.localeCompare(b.name));const cs=courseNames();
  const wait={};A.inbox.forEach(x=>wait[x.course]=(wait[x.course]||0)+1);const stuck=A.inbox.filter(x=>x.skipped).length;
  const h12=h=>h===0?'12 AM':h<12?h+' AM':h===12?'12 PM':(h-12)+' PM';
  return `<div class="card" style="display:flex;flex-direction:column;gap:12px;margin-bottom:16px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Automatic distribution · InstantDM sheet</h2>
   <label class="row" style="gap:8px"><input type="checkbox" data-act="auto-on" ${on?'checked':''}> <b>${on?'ON':'OFF'}</b></label></div>
   <div class="hint">New numbers from the InstantDM sheet wait here, then every day at <select class="inp" data-ch="auto-hour" style="width:auto;display:inline-block">${Array.from({length:24},(_,h)=>`<option value="${h}" ${h===hr?'selected':''}>${h12(h)}</option>`).join('')}</select> (Cairo time) they are split between the agents ticked below, by course. Each number goes to whoever got the fewest in that run, then to whoever has the fewest uncalled leads. A daily limit stops an agent once reached.</div>
   ${autoStatus(A)}
   <div class="note ${A.inbox.length?'info':'good'}"><b class="num">${A.inbox.length}</b> waiting${A.inbox.length?' · '+Object.entries(wait).map(([c,n])=>esc(c)+' '+n).join(' · '):''}${stuck?` · <b>${stuck} could not be given in the last run</b> (everyone who takes that course reached the daily limit, or nobody takes it). They go in the next run.`:''}</div>
   <div class="tbl-wrap"><table><thead><tr><th>Gets numbers</th><th>Agent</th>${cs.map(c=>`<th>${esc(c)}</th>`).join('')}<th>Daily limit</th></tr></thead><tbody>
   ${ags.map(a=>{const r=A.rules[a.id]||{courses:[],active:false,daily_cap:null};return `<tr><td><input type="checkbox" data-act="auto-ag" data-id="${a.id}" ${r.active?'checked':''} aria-label="Gets numbers"></td><td class="ar"><b>${esc(a.name)}</b></td>
     ${cs.map(c=>`<td><input type="checkbox" data-act="auto-co" data-id="${a.id}" data-k="${esc(c)}" ${(r.courses||[]).includes(c)?'checked':''} aria-label="${esc(c)}"></td>`).join('')}
     <td><input class="inp num" type="number" min="1" style="width:80px" data-ch="auto-cap" data-id="${a.id}" value="${r.daily_cap??''}" placeholder="No limit"></td></tr>`}).join('')}
   </tbody></table></div>
   <div class="row" style="justify-content:space-between"><span class="hint">${A.runs.length?'Last run: '+A.runs.map(r=>`${new Date(r.at).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})} · ${r.given} given${r.auto?'':' (manual)'}`).join(' &nbsp;|&nbsp; '):'No run yet'}</span>
   <div class="row" style="gap:8px"><button class="btn sm" data-act="auto-refresh">Refresh</button><button class="btn" data-act="auto-run" ${A.inbox.length?'':'disabled'} title="Only the numbers already waiting here">Distribute the waiting numbers</button><button class="btn pri" data-act="auto-now" title="Same as the daily automatic run: read the new numbers from the InstantDM sheet, share them out, colour the rows">Read the sheet & distribute now</button></div></div></div>`}
async function autoSave(id,patch){const cur=S.d.auto.rules[id]||{agent_id:id,courses:[],active:false,daily_cap:null};const row={agent_id:id,courses:cur.courses||[],active:!!cur.active,daily_cap:cur.daily_cap??null,...patch,updated_at:nowISO()};
  if(await guard(()=>Q(S.sb.from('dist_rules').upsert([row])),'Saved ✓'))S.d.auto.rules[id]=row;render()}
function importView(){
  const s=impState();const ag=myAgents();const seen=new Set();
  const rows=s.rows.map(r=>{let st='ok';if(!r.phone)st='bad';else if(seen.has(r.phone))st='dupfile';else if(s.dups.has(r.phone))st='dup';if(r.phone)seen.add(r.phone);return {...r,st}});
  const good=rows.filter(r=>r.st==='ok'||(r.st==='dup'&&!s.skipDup));
  const nBad=rows.filter(r=>r.st==='bad').length,nDup=rows.filter(r=>r.st==='dup').length,nDupF=rows.filter(r=>r.st==='dupfile').length;
  const targets=s.mode==='equal'?ag.filter(a=>s.selected.has(a.id)):[];
  const plan=distPlan(good.length,s.mode==='equal'?targets.map(a=>a.id):[s.agent||'none']);S._imp={good,plan};
  const issues=[nBad?plural(nBad,'invalid number'):'',nDup?nDup+' already in the system':'',nDupF?nDupF+' repeated in the sheet':''].filter(Boolean).join(' · ');
  const canGo=good.length&&s.platform&&s.course&&(s.mode==='one'?(s.agent||isAdmin()):targets.length)&&!s.busy&&!s.checking;
  return autoCard()+`<div class="head"><div><h1>Import Leads</h1><div class="sub">Upload the Excel sheet from the ads (Name and Mobile Number) or paste it, pick the channel and course, then distribute.</div></div></div>
  <div class="grid2"><div class="card" style="display:flex;flex-direction:column;gap:12px"><h2>1. The sheet</h2>
   <div class="drop" id="drop"><p style="margin:0 0 8px">Drop the file here, or</p><label class="btn"><input type="file" id="imp-file" accept=".xlsx,.xls,.csv,.tsv,.txt" hidden>Choose an Excel or CSV file</label>${s.fileName?`<p style="margin:8px 0 0">${esc(s.fileName)}</p>`:''}</div>
   <div class="field"><label for="imp-text">…or paste from the sheet (first row = headers)</label><textarea class="inp" id="imp-text" data-in="imp" rows="6" placeholder="Name,Mobile Number&#10;Ahmed Samir,01012345678">${esc(s.text)}</textarea></div>
   <div class="hint">Numbers are cleaned automatically: Arabic or English digits, with or without the leading 0, or with the 20 code. A governorate column is picked up too.</div></div>
  <div class="card" style="display:flex;flex-direction:column;gap:12px"><h2>2. Channel, course and distribution</h2>
   <div class="row"><div class="field"><label for="imp-pl">Channel <i>*</i></label><select class="inp" id="imp-pl" data-ch="imp.platform"><option value="">— Select —</option>${platforms().map(p=>`<option ${s.platform===p?'selected':''}>${esc(p)}</option>`).join('')}</select></div>
    <div class="field"><label for="imp-co">Course <i>*</i></label><select class="inp" id="imp-co" data-ch="imp.course"><option value="">— Select —</option>${courseNames().map(p=>courseOpt(p,s.course===p)).join('')}</select></div></div>
   <div class="tabs"><button data-act="imp-mode" data-k="equal" class="${s.mode==='equal'?'on':''}">Split equally</button><button data-act="imp-mode" data-k="one" class="${s.mode==='one'?'on':''}">One agent</button></div>
   ${s.mode==='one'?`<select class="inp ar" id="imp-ag" data-ch="imp.agent">${isAdmin()?'<option value="">— Leave unassigned for now —</option>':'<option value="">— Pick an agent —</option>'}${ag.map(a=>`<option value="${a.id}" ${s.agent===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select>`:
    `<div class="row" style="justify-content:space-between"><span class="hint">Who gets this batch (${targets.length})</span><span><button class="btn sm ghost" data-act="imp-all">All</button><button class="btn sm ghost" data-act="imp-none">None</button></span></div>
    <div class="dist">${ag.map(a=>`<label class="chip ${s.selected.has(a.id)?'on':''}"><input type="checkbox" data-act="imp-ag" data-id="${a.id}" ${s.selected.has(a.id)?'checked':''}><span class="ar">${esc(a.name)}</span>${plan[a.id]?` <b class="num">${plan[a.id]}</b>`:''}</label>`).join('')||'<span class="hint">Add agents on the Team & Accounts page first</span>'}</div>`}
   <label class="row" style="gap:6px"><input type="checkbox" data-act="imp-skip" ${s.skipDup?'checked':''}> Skip numbers that are already in the system</label>
   <div class="note ${good.length?'good':'info'}">${s.checking?'<span class="spin"></span> Checking for duplicates…':`<b class="num">${good.length}</b> ready to import${issues?' · '+issues:''}`}</div>
   <button class="btn pri" data-act="do-import" ${canGo?'':'disabled'}>${s.busy?'Importing…':'Import and distribute '+plural(good.length,'lead')}</button></div></div>
  ${rows.length?`<div class="card" style="padding:0"><div style="padding:14px 16px"><h2>Preview (${plural(rows.length,'row')})</h2></div><div style="overflow-x:auto;max-height:380px"><table><thead><tr><th>#</th><th>Name</th><th>Number in sheet</th><th>Cleaned number</th><th></th></tr></thead><tbody>
   ${rows.slice(0,300).map((r,i)=>`<tr><td class="n">${i+1}</td><td class="ar">${esc(r.name)}</td><td>${esc(r.raw)}</td><td class="num">${esc(r.phone||'—')}</td><td>${r.st==='ok'?'<span class="pill green">OK</span>':r.st==='bad'?'<span class="pill red">Invalid number</span>':r.st==='dup'?'<span class="pill amber">Already exists</span>':'<span class="pill">Repeated</span>'}</td></tr>`).join('')}
  </tbody></table></div></div>`:''}`;
}
async function doImport(){
  const s=impState();const {good,plan}=S._imp||{};if(!good||!good.length)return;
  s.busy=true;render();const at=nowISO();const rowsOut=[];let i=0;
  for(const [aid,n] of Object.entries(plan)){good.slice(i,i+n).forEach(r=>rowsOut.push({name:r.name,phone:r.phone,city:normGov(r.city)||null,course:s.course,platform:s.platform,status:'New',agent_id:aid==='none'?null:aid,assigned_at:aid==='none'?null:at,created_by:S.me.id}));i+=n}
  const ok=await guard(async()=>{for(let k=0;k<rowsOut.length;k+=500){const ins=await Q(S.sb.from('leads').insert(rowsOut.slice(k,k+500)).select('id,agent_id,course,platform'));
      await Q(S.sb.from('lead_events').insert(ins.map(x=>({lead_id:x.id,type:'created',by:S.me.id,data:{platform:x.platform,course:x.course,agent_id:x.agent_id}}))))}},`Imported and distributed ${plural(rowsOut.length,'lead')} ✓`);
  s.busy=false;if(ok)S.imp=null;render();
}
async function readFile(file){
  const s=impState();s.fileName=file.name;
  try{if(/\.(xlsx|xls)$/i.test(file.name)){if(!window.XLSX){toast("The Excel reader didn't load. Save the sheet as CSV or paste it.");return}
      const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});const ws=wb.Sheets[wb.SheetNames[0]];s.rows=rowsToLeads(XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''}));s.text=''}
    else{const txt=await file.text();s.text=txt.slice(0,200000);s.rows=rowsToLeads(parseTable(txt))}
  }catch(e){console.error(e);toast("Couldn't read that file")}
  render();checkDups();
}

/* ================= reservations ================= */
async function loadRes(){
  const [from,to]=periodRange();
  S.d.rrOpen={};try{(await Q(S.sb.from('refund_requests').select('id,reservation_id,status').in('status',['Requested','Approved']))||[]).forEach(x=>S.d.rrOpen[x.reservation_id]=x)}catch(_){}
  S.d.res=await all(()=>{let q=S.sb.from('reservations').select('*').gte('res_date',from).lte('res_date',to).order('created_at',{ascending:false});if(S.resf.status)q=q.eq('status',S.resf.status);if(S.resf.agent)q=q.eq('agent_id',S.resf.agent);return q});
}
function resView(){
  const R0=S.d.res;const mgr=isMgr();const R=R0?(S.resf.due?R0.filter(r=>resBalance(r).over>0):R0):null;
  const active=R0?R0.filter(r=>!['Cancelled'].includes(r.status)):[];const rev=active.reduce((s,r)=>s+(+r.amount||0),0);const noGroup=active.filter(r=>!r.group_id&&r.status==='Active').length;
  const refunded=(R0||[]).reduce((s,r)=>s+(+r.refunded||0),0);const due=(R0||[]).map(resBalance).filter(b=>b.over>0);const dueSum=due.reduce((s,b)=>s+b.over,0);
  return `<div class="head"><div><h1>${asAgent()?'My Reservations':'Reservations'}</h1><div class="sub">${periodName()}</div></div><div class="sp"></div>${isAdmin()?ROUND_SHEETS.map(([t,u])=>`<a class="btn" href="${u}" target="_blank" rel="noopener">📄 ${t}</a>`).join(''):''}${isAdmin()?'<button class="btn pri" data-act="day-xlsx">⬇ Day Google Sheet (reservations + refunds)</button>':''}${R0&&R0.length?'<button class="btn" data-act="res-xlsx">⬇ Google Sheet</button>':''}</div>
  <div class="kpis">${kpi('Reservations',active.filter(r=>r.status==='Active').length)}${kpi('Collected (net)',egp(rev))}${kpi('Avg per client',egp(active.length?rev/active.length:0))}${kpi('Refunded',egp(refunded))}${kpi('Refunds due (overpaid)',due.length,due.length?egp(dueSum):'',due.length>0)}${kpi('Not in a group yet',noGroup,'',noGroup>0)}</div>
  <div class="row"><select class="inp" data-ch="resf.status" id="rs-st"><option value="">All statuses</option>${Object.keys(RSTATUS).map(s=>`<option ${S.resf.status===s?'selected':''}>${s}</option>`).join('')}</select>
   ${mgr?`<select class="inp ar" data-ch="resf.agent" id="rs-ag"><option value="">All agents</option>${filterAgents().map(a=>`<option value="${a.id}" ${S.resf.agent===a.id?'selected':''}>${esc(a.name)}</option>`).join('')}</select>`:''}
   <label class="row" style="gap:6px"><input type="checkbox" data-act="res-due" ${S.resf.due?'checked':''}> Only refunds due</label></div>
  <div class="tbl-wrap"><table class="cards"><thead><tr><th>Contract</th><th>Client</th>${mgr?'<th>Agent</th>':''}<th>Course</th><th>Group / location</th><th>Attendance</th><th>Price</th><th>Paid (net)</th><th>Refunded</th><th>Balance</th><th>Date</th><th>Status</th><th></th></tr></thead><tbody>
  ${R?R.map(r=>`<tr class="click" data-act="${r.lead_id?'client':'noop'}" data-id="${r.lead_id||''}"><td data-l="Contract" class="num">${esc(r.code)}</td><td data-l="Client"><div><b class="ar">${esc(r.client_name||'—')}</b><span class="s num">${esc(r.phone||'')}</span></div></td>${mgr?`<td data-l="Agent" class="ar">${esc(pname(r.agent_id))}</td>`:''}
   <td data-l="Course">${esc(r.course||'—')}</td><td data-l="Group">${r.group_id?esc(groupName(r.group_id)):r.round_name?`${esc(r.round_name)} · <span class="pill amber">Group not chosen</span>`:'<span class="pill amber">No group yet</span>'}</td><td data-l="Attendance">${esc(r.attendance||'—')}</td>
   <td data-l="Price" class="n">${r.price!=null?egp(r.price):'—'}</td><td data-l="Paid (net)" class="n"><b>${egp(r.amount)}</b></td><td data-l="Refunded" class="n">${+r.refunded?egp(r.refunded):'—'}</td><td data-l="Balance">${balancePill(r)}</td><td data-l="Date" class="num">${fmtDay(r.res_date)}<div>${r.sheet_at?`<span class="pill green" title="${esc(r.sheet_note||'')}">In sheet ✓</span>`:r.sheet_note?`<span class="pill red" title="${esc(r.sheet_note)}">Not in sheet</span>`:''}${isAdmin()&&!r.sheet_at?` <button class="btn sm" data-act="res-sheet" data-id="${r.id}">Send to sheet</button>`:''}</div></td>
   <td data-l="Status">${mgr?`<select class="inp" data-act="noop" data-ch="res-status" data-id="${r.id}" aria-label="Status">${Object.keys(RSTATUS).map(s=>`<option ${r.status===s?'selected':''}>${s}</option>`).join('')}</select>`:`<span class="pill ${RSTATUS[r.status]||''}">${esc(r.status)}</span>`}</td><td>${(()=>{const b=resBalance(r);const o=(S.d.rrOpen||{})[r.id];if(o)return `<a href="#refunds" class="pill ${RR_ST[o.status].c}">${RR_ST[o.status].t}</a>`;return !b.closed&&b.paid>0?`<button class="btn sm bad" data-act="refund" data-id="${r.id}" data-l="${r.lead_id||''}" data-k="refund">Request refund</button>`:''})()}</td></tr>`).join('')||'<tr><td colspan="13" class="empty">No reservations here</td></tr>':'<tr><td colspan="13" class="empty"><span class="spin"></span></td></tr>'}
  </tbody></table></div><div class="hint">Click "Request refund" on a reservation to open a refund request (the admin reviews it, then it gets paid). Open the client to see all their payments. A client who paid more than the course price shows "Refund due".</div>`;
}

/* ================= groups ================= */
async function loadGroups(){await loadRef();if(S.view==='config')await loadBackups();if(S.view==='config'&&hasRounds())await loadAgentBook();S.d.groups={rs:await all(()=>S.sb.from('reservations').select('id,group_id,round_name,course,status,client_name,phone,amount,price,lead_id,agent_id').eq('status','Active').order('created_at'))}}
function groupsView(){
  const D=S.d.groups;const f=S.gf||(S.gf={course:'',all:false});
  const list=S.groups.filter(g=>(!f.course||!g.course||g.course===f.course)&&(f.all||g.active));
  const booked=id=>(S.seats||{})[id]||0;
  const noGroup=D?D.rs.filter(r=>!r.group_id&&!r.round_name).length:0;
  const byR={};list.forEach(g=>{const k=(g.course||'')+'\u0001'+locKey(g.name);(byR[k]=byR[k]||[]).push(g)});const names=Object.keys(byR).sort((a,b)=>(a.split('\u0001')[0]).localeCompare(b.split('\u0001')[0])||rnum(b.split('\u0001')[1])-rnum(a.split('\u0001')[1])||a.localeCompare(b));
  return `<div class="card" style="display:flex;flex-direction:column;gap:12px" id="groups"><div class="row"><div><h2>Rounds & groups</h2><div class="hint">Each round and the places / times inside it. These are exactly the choices sales sees when saving a reservation, and a booking lands in that round's sheet right away.</div></div><div class="sp"></div>${hasRounds()?'<button class="btn sm" data-act="grp-sync">Update from the Rounds sheets</button>':''}<button class="btn pri sm" data-act="grp-new">+ New round</button></div>
  ${noGroup?`<div class="note">${plural(noGroup,'active reservation')} not in a round yet. Open the client and click "Put in a group".</div>`:''}
  <div class="row"><select class="inp" id="gf-course" data-ch="gf.course"><option value="">All courses</option>${S.courses.map(c=>`<option ${f.course===c.name?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
   <label class="row" style="gap:6px"><input type="checkbox" data-act="gf-all" ${f.all?'checked':''}> Show closed groups too</label></div>
  ${names.map(key=>{const n=key.split('\u0001')[1];const rc=key.split('\u0001')[0];const und=D?D.rs.filter(r=>!r.group_id&&r.round_name&&locKey(r.round_name)===n&&(!rc||!r.course||r.course===rc)).length:0;const gs=byR[key].sort((a,b)=>(a.location||'').localeCompare(b.location||'')||(a.schedule||'').localeCompare(b.schedule||''));const tot=gs.reduce((x,g)=>x+booked(g.id),0);
   return `<div class="rgroup"><div class="row"><h3>${esc(n)}</h3><span class="hint">${plural(gs.length,'group')}${' · '+plural(tot,'student')+' in the round'}${gs[0].course?' · '+esc(gs[0].course):' · any course'}</span><div class="sp"></div>${hasRounds()?`<button class="btn sm" data-act="grp-round" data-k="${esc(n)}">Open round sheet</button>`:''}<button class="btn sm" data-act="grp-new" data-k="${esc(n)}" data-c="${esc(gs[0].course||'')}">+ Add a time</button></div>
   ${und?`<div class="note row" style="align-items:center"><span>${plural(und,'client')} booked this round without a time yet.</span><div class="sp"></div><button class="btn sm pri" data-act="und-open" data-k="${esc(n)}" data-c="${esc(rc)}">Give them a time</button></div>`:''}
   <div class="tbl-wrap"><table class="cards"><thead><tr><th>Place</th><th>Days & time</th><th>Attendance</th><th>Starts</th><th>Students / seats</th><th>Status</th><th></th></tr></thead><tbody>
   ${gs.map(g=>{const b=booked(g.id);const full=g.capacity&&b>=g.capacity;return `<tr><td data-l="Place" class="ar" dir="auto"><b>${g.location||g.schedule?esc(g.location||'—'):'<span class="hint">No time set yet — Edit to add one</span>'}</b></td><td data-l="Days & time" class="ar" dir="auto">${esc(g.schedule||'—')}</td><td data-l="Attendance">${esc(g.mode||'—')}</td><td data-l="Starts" class="num">${g.start_date?fmtDay(g.start_date):'—'}</td>
    <td data-l="Students / seats" class="n"><span class="pill ${full?'red':b?'green':''}">${b}${g.capacity?' / '+g.capacity:''}</span></td><td data-l="Status">${!g.active?'<span class="pill">Closed</span>':full?'<span class="pill red">Full</span>':'<span class="pill green">Open</span>'}</td>
    <td><button class="btn sm" data-act="grp-clients" data-id="${g.id}">Clients</button> <button class="btn sm" data-act="grp-edit" data-id="${g.id}">Edit</button></td></tr>`}).join('')}</tbody></table></div></div>`}).join('')||'<div class="empty">No rounds yet. Click "+ New round / group".</div>'}
  </div>`;
}
/* create a Settings group for every place / time found in the Rounds sheets (skips ones that already exist) */
async function syncGroupsFromRounds(){
  const rounds=await Q(S.sb.from('rounds').select('*'));const have=new Set(S.groups.map(g=>locKey(g.name)+'|'+AR(g.location)+'|'+AR(g.schedule)));const add=[];
  for(const r of rounds){const ents=await all(()=>S.sb.from('round_entries').select('id,location,status,name,phone').eq('round_id',r.id));
    roundGroups(ents,r.name).tabs.filter(t=>!t.other).forEach(t=>{const w=locKey(t.label).split(' ');let i=w.findIndex(x=>DAYW.includes(AR(x).replace(/^و/,''))||/^[\d٠-٩]/.test(x));if(i<0)i=w.length;
      const loc=w.slice(0,i).join(' ')||t.place,sch=w.slice(i).join(' ')||null;const k=locKey(r.name)+'|'+AR(loc)+'|'+AR(sch);if(have.has(k))return;have.add(k);
      add.push({course:r.course||null,name:locKey(r.name),location:loc,schedule:sch,mode:/اونلاين|online/i.test(AR(loc))?'Online':'Offline',active:r.status!=='Closed'})})}
  if(add.length){await Q(S.sb.from('groups').insert(add));await loadRef()}await linkEntriesToGroups();return add.length}
function rnRow(){return `<div class="row rn-row" style="align-items:flex-end;gap:8px"><div class="field"><label>Place</label><input class="inp ar rn-loc" dir="auto" placeholder="مدينة نصر / Online"></div><div class="field"><label>Days & time</label><input class="inp ar rn-sch" dir="auto" placeholder="الجمعة الساعة 5"></div><div class="field" style="max-width:120px"><label>Attendance</label><select class="inp rn-mode"><option>Offline</option><option>Online</option></select></div><div class="field" style="max-width:100px"><label>Max</label><input type="number" min="0" class="inp num rn-cap"></div><button type="button" class="btn sm ghost" data-act="rn-del" aria-label="Remove">✕</button></div>`}
function newRoundModal(){S.modal={type:'rn'};const c=S.gf&&S.gf.course||'';
  openModal(`${mhead('New round')}<div class="mb">
   <div class="row"><div class="field"><label for="rn-course">Course <i>*</i></label><select class="inp" id="rn-course"><option value="">— Pick the course —</option>${S.courses.map(x=>`<option ${c===x.name?'selected':''}>${esc(x.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="rn-name">Round name <i>*</i></label><input class="inp" id="rn-name" placeholder="Graphic R10" autofocus></div>
    <div class="field"><label for="rn-start">Start date</label><input type="date" class="inp" id="rn-start"></div></div>
   <h3 style="margin:6px 0 0">Days & times in this round</h3><div class="hint">Sales will see only these times when they pick this round. Not decided yet? Leave them empty: sales book the round as "Not decided yet", and you give each client a time later from here.</div>
   <div id="rn-rows">${rnRow()}${rnRow()}</div><button type="button" class="btn sm" data-act="rn-add">+ Add another time</button>
  </div><div class="mf"><button class="btn pri" data-act="rn-save">Create round</button><button class="btn" data-act="close">Cancel</button></div>`,true)}
async function saveRound(){
  const course=$('#rn-course').value,name=$('#rn-name').value.trim(),start=$('#rn-start').value||null;
  if(!course){toast('Pick the course');$('#rn-course').focus();return}if(!name){toast('Write the round name');$('#rn-name').focus();return}
  const rows=[...document.querySelectorAll('.rn-row')].map(r=>({course,name,start_date:start,active:true,location:r.querySelector('.rn-loc').value.trim()||null,schedule:r.querySelector('.rn-sch').value.trim()||null,mode:r.querySelector('.rn-mode').value,capacity:r.querySelector('.rn-cap').value===''?null:+r.querySelector('.rn-cap').value})).filter(r=>r.location||r.schedule);
  const ins=rows.length?rows:[{course,name,start_date:start,active:true,location:null,schedule:null,mode:'Offline',capacity:null}];
  if(await guard(()=>Q(S.sb.from('groups').insert(ins)),rows.length?`Round added with ${rows.length} time${rows.length===1?'':'s'} ✓`:'Round added — sales can book it as "Not decided yet" ✓')){closeModal();await loadRef();loadView()}
}
function undModal(round,course){const rs=(S.d.groups?S.d.groups.rs:[]).filter(r=>!r.group_id&&r.round_name&&locKey(r.round_name)===round&&(!course||!r.course||r.course===course));
  const opts=courseGroups(course).filter(g=>locKey(g.name)===round&&(g.location||g.schedule));const gl=g=>[g.location,g.schedule].filter(Boolean).join(' · ');
  S.modal={type:'und'};
  openModal(`${mhead(esc(round)+' · clients without a time')}<div class="mb">${opts.length?'':'<div class="note">This round has no days & times yet. Add them with "+ Add a time" first.</div>'}
   <div class="tbl-wrap"><table><thead><tr><th>Client</th><th>Phone</th><th>Agent</th><th>Day & time</th></tr></thead><tbody>
   ${rs.map(r=>`<tr><td class="ar" dir="auto">${esc(r.client_name||'—')}</td><td class="num">${esc(r.phone||'')}</td><td class="ar">${esc(pname(r.agent_id))}</td><td><select class="inp und-g" data-r="${r.id}" data-l="${r.lead_id||''}"><option value="">— Not decided yet —</option>${opts.map(g=>{const st=seatOf(g);return `<option value="${g.id}" ${st.full?'disabled':''}>${esc(gl(g))}${st.full?' · FULL':''}</option>`}).join('')}</select></td></tr>`).join('')}
   </tbody></table></div></div><div class="mf"><button class="btn pri" data-act="und-save">Save</button><button class="btn" data-act="close">Cancel</button></div>`,true)}
async function undSave(){const ch=[...document.querySelectorAll('.und-g')].filter(x=>x.value);if(!ch.length){toast('Pick a time for at least one client');return}
  if(await guard(async()=>{for(const x of ch){const g=+x.value;await Q(S.sb.from('reservations').update({group_id:g}).eq('id',+x.dataset.r||x.dataset.r));if(x.dataset.l){await Q(S.sb.from('leads').update({group_id:g}).eq('id',x.dataset.l));await addEvent(x.dataset.l,'group_joined',{data:{group_id:g}})}}},`${plural(ch.length,'client')} given a time ✓`)){closeModal();loadView()}}
function groupModal(id,roundName,roundCourse){
  const g=id?S.groups.find(x=>x.id===+id):{active:true,mode:'Offline',course:roundCourse||S.gf&&S.gf.course||'',name:roundName||''};if(!id&&roundName&&!roundCourse){const o=S.groups.find(x=>locKey(x.name)===roundName);if(o)g.course=o.course}S.modal={type:'grp',id:id?+id:null};
  openModal(`${mhead(id?'Edit group':'New group')}<div class="mb">
   <div class="row"><div class="field"><label for="g-course">Course <i>*</i></label><select class="inp" id="g-course"><option value="">— Pick the course —</option>${S.courses.map(c=>`<option ${g.course===c.name?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="g-name">Round <i>*</i></label><input class="inp" id="g-name" value="${esc(g.name||'')}" placeholder="Round 41" autofocus></div></div>
   <div class="row"><div class="field"><label for="g-loc">Location</label><input class="inp ar" dir="auto" id="g-loc" value="${esc(g.location||'')}" placeholder="مدينة نصر / التجمع / Online"></div>
    <div class="field"><label for="g-sch">Days & time</label><input class="inp ar" dir="auto" id="g-sch" value="${esc(g.schedule||'')}" placeholder="الجمعة الساعة 5"></div></div>
   <div class="row"><div class="field"><label for="g-mode">Attendance</label><select class="inp" id="g-mode"><option ${g.mode==='Offline'?'selected':''}>Offline</option><option ${g.mode==='Online'?'selected':''}>Online</option></select></div>
    <div class="field"><label for="g-start">Start date</label><input type="date" class="inp" id="g-start" value="${esc(g.start_date||'')}"></div>
    <div class="field"><label for="g-cap">Max students</label><input type="number" min="0" class="inp num" id="g-cap" value="${esc(g.capacity??'')}" placeholder="e.g. 25"></div></div>
   <div class="hint">When the group reaches its max it closes for new bookings by itself. It opens again when a student withdraws, gets a refund or is deferred out.</div>
   <label class="row" style="gap:8px"><input type="checkbox" id="g-active" ${g.active?'checked':''}> Open for new bookings</label>
  </div><div class="mf"><button class="btn pri" data-act="grp-save">${id?'Save':'Add group'}</button><button class="btn" data-act="close">Cancel</button></div>`);
}
async function saveGroup(){
  const m=S.modal;if(!$('#g-course').value){toast('Pick the course this group belongs to');$('#g-course').focus();return}const v={course:$('#g-course').value||null,name:$('#g-name').value.trim(),location:$('#g-loc').value.trim()||null,schedule:$('#g-sch').value.trim()||null,mode:$('#g-mode').value,start_date:$('#g-start').value||null,capacity:$('#g-cap').value===''?null:+$('#g-cap').value,active:$('#g-active').checked};
  if(!v.name){toast('Write the round name, for example Round 43');return}
  if(await guard(()=>m.id?Q(S.sb.from('groups').update(v).eq('id',m.id)):Q(S.sb.from('groups').insert(v)),m.id?'Group saved ✓':'Group added ✓')){closeModal();loadView()}
}
function groupClientsModal(id){
  const g=S.groups.find(x=>x.id===+id);const rs=(S.d.groups?S.d.groups.rs:[]).filter(r=>r.group_id===+id);
  openModal(`${mhead(esc(g.course)+' · '+esc(g.name))}<div class="mb"><div class="hint">${esc([g.location,g.schedule,g.mode].filter(Boolean).join(' · '))}${g.start_date?' · starts '+fmtDay(g.start_date):''} · ${rs.length}${g.capacity?' of '+g.capacity:''} booked</div>
   <div class="tbl-wrap"><table><thead><tr><th>#</th><th>Client</th><th>Phone</th><th>Agent</th><th>Paid</th><th>Balance</th></tr></thead><tbody>
   ${rs.map((r,i)=>`<tr class="click" data-act="${r.lead_id?'client':'noop'}" data-id="${r.lead_id||''}"><td class="n">${i+1}</td><td class="ar"><b>${esc(r.client_name||'—')}</b></td><td class="num">${esc(r.phone||'')}</td><td class="ar">${esc(pname(r.agent_id))}</td><td class="n">${egp(r.amount)}</td><td>${balancePill(r)}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">Nobody booked in this group yet</td></tr>'}
   </tbody></table></div></div><div class="mf"><button class="btn" data-act="close">Close</button></div>`,true);
}

/* ================= daily reports ================= */
async function loadReports(){
  const me=S.me;
  if(me.role==='agent'){S.d.reports={mine:await Q(S.sb.from('daily_reports').select('*').eq('agent_id',me.id).order('report_date',{ascending:false}).limit(60))};return}
  if(S.rf.tab==='team'){S.d.reports={mgr:await loadMgrReports()};return}
  if(S.rf.tab==='sum'){const [from,to]=periodRange();S.d.reports={sum:await all(()=>S.sb.from('daily_reports').select('*').gte('report_date',from).lte('report_date',to).order('report_date'))};return}
  const d=S.rf.date||today();
  const [day,mine]=await Promise.all([Q(S.sb.from('daily_reports').select('*').eq('report_date',d)),me.role==='tl'?Q(S.sb.from('daily_reports').select('*').eq('agent_id',me.id).order('report_date',{ascending:false}).limit(30)):Promise.resolve([])]);
  S.d.reports={day,mine,date:d};
}
function reportsView(){
  const me=S.me;const R=S.d.reports;const list=checklist();
  const addBtn=`<button class="btn pri" data-act="rep-add">+ Add report</button>`;
  if(me.role==='agent'){
    const mine=R?R.mine:null;const sentToday=mine&&mine.some(r=>r.report_date===repDay());
    return `<div class="head"><div><h1>Daily Reports</h1><div class="sub">Add your report at the end of each day. It goes straight to your manager.</div></div><div class="sp"></div>${addBtn}</div>
    ${mine&&!sentToday?`<div class="note">You haven't added today's report yet. Send it between ${fmtTime(repWin(repDay()).open)} and ${fmtTime(repWin(repDay()).close)}.</div>`:''}
    ${repTable(mine,false)}`;
  }
  const head=`<div class="head"><div><h1>Daily Reports</h1><div class="sub">Every agent's daily report, as soon as they save it</div></div><div class="sp"></div>
   <div class="tabs"><button data-act="rtab" data-k="daily" class="${S.rf.tab==='daily'?'on':''}">By day</button><button data-act="rtab" data-k="sum" class="${S.rf.tab==='sum'?'on':''}">Period summary</button><button data-act="rtab" data-k="team" class="${S.rf.tab==='team'?'on':''}">${me.role==='tl'?'My team report':'Leader reports'}</button>${me.role==='tl'?'<button data-act="rtab" data-k="mine" class="'+(S.rf.tab==='mine'?'on':'')+'">My reports</button>':''}</div></div>`;
  if(!R)return head+'<div class="empty"><span class="spin"></span></div>';
  if(S.rf.tab==='mine')return head+`<div>${addBtn}</div>`+repTable(R.mine,false);
  if(S.rf.tab==='team')return head+mgrReportsHtml(R.mgr);
  if(S.rf.tab==='sum'){const [from,to]=periodRange();const f0=from<reportsFrom()?reportsFrom():from;const days=to<f0?0:daysBetween(f0,to);
    const rows=myAgents().map(a=>{const s={n:0,received:0,no_answer:0,want_wp:0,qualified:0,not_qualified:0,reservations:0,ck:0};(R.sum||[]).filter(r=>r.agent_id===a.id).forEach(r=>{s.n++;['received','no_answer','want_wp','qualified','not_qualified','reservations'].forEach(k=>s[k]+=r[k]||0);s.ck+=Object.values(r.checklist||{}).filter(Boolean).length/((r.checklist_items||list).length||1)});return {a,s}});
    return head+`<div class="row"><div class="sp"></div><button class="btn" data-act="rep-csv">Export CSV</button></div><div class="tbl-wrap"><table class="cards"><thead><tr><th>Agent</th><th>Reports</th><th>Leads in</th><th>No answer</th><th>WhatsApp</th><th>Qualified</th><th>Not qualified</th><th>Reservations</th><th>Avg checklist</th></tr></thead><tbody>
    ${rows.map(({a,s})=>`<tr><td data-l="Agent"><b class="ar">${esc(a.name)}</b></td><td class="n" data-l="Reports">${s.n} of ${days}</td><td class="n" data-l="Leads in">${s.received}</td><td class="n" data-l="No answer">${s.no_answer}</td><td class="n" data-l="WhatsApp">${s.want_wp}</td><td class="n" data-l="Qualified">${s.qualified}</td><td class="n" data-l="Not qualified">${s.not_qualified}</td><td class="n" data-l="Reservations"><b>${s.reservations}</b></td><td class="n" data-l="Avg checklist">${s.n?Math.round(s.ck*100/s.n)+'%':'—'}</td></tr>`).join('')||'<tr><td colspan="9" class="empty">No agents yet</td></tr>'}
    </tbody></table></div>`;}
  const d=R.date;const by=Object.fromEntries(R.day.map(r=>[r.agent_id,r]));const ag=myAgents();const counted=d>=reportsFrom();const miss=counted?ag.filter(a=>!by[a.id]):[];
  return head+`<div class="row"><div class="field" style="max-width:200px;flex:0"><label for="rf-date">Day</label><input type="date" class="inp" id="rf-date" data-ch="rf-date" value="${d}" max="${today()}"></div></div>
  ${!counted?`<div class="note info">Daily reports are counted from ${fmtDay(reportsFrom())}.</div>`:''}${miss.length?`<div class="note bad">No report yet for ${fmtDay(d)}: <span class="ar">${miss.map(a=>esc(a.name)).join(', ')}</span></div>`:ag.length?'<div class="note good">Every agent added a report for this day ✓</div>':''}
  <div class="tbl-wrap"><table class="cards"><thead><tr><th>Agent</th><th>Status</th><th>Leads in</th><th>No answer</th><th>WhatsApp</th><th>Max 2 calls</th><th>Qualified</th><th>Not qualified</th><th>Reservations</th><th>Checklist</th></tr></thead><tbody>
  ${ag.map(a=>{const r=by[a.id];if(!r)return `<tr><td data-l="Agent"><b class="ar">${esc(a.name)}</b></td><td data-l="Status"><span class="pill red">Not added</span></td><td colspan="8"></td></tr>`;
   return `<tr class="click" data-act="rep-open" data-id="${r.id}"><td data-l="Agent"><b class="ar">${esc(a.name)}</b></td><td data-l="Status">${repPill(r.report_date,r.created_at)}${r.updated_at&&r.updated_at.slice(0,16)!==r.created_at.slice(0,16)?' <span class="pill">edited</span>':''}</td>
    <td class="n" data-l="Leads in">${r.received}</td><td class="n" data-l="No answer">${r.no_answer}</td><td class="n" data-l="WhatsApp">${r.want_wp}</td><td data-l="Max 2 calls">${r.max_twice?'✅':'❌'}</td><td class="n" data-l="Qualified">${r.qualified}</td><td class="n" data-l="Not qualified">${r.not_qualified}</td><td class="n" data-l="Reservations"><b>${r.reservations}</b></td><td class="n" data-l="Checklist">${Object.values(r.checklist||{}).filter(Boolean).length} of ${(r.checklist_items||list).length}</td></tr>`}).join('')||'<tr><td colspan="10" class="empty">No agents yet</td></tr>'}
  </tbody></table></div>`;
}
function repTable(rows,showAgent){
  if(!rows)return '<div class="empty"><span class="spin"></span></div>';const list=checklist();
  return `<div class="tbl-wrap"><table class="cards"><thead><tr><th>Day</th><th>Leads in</th><th>No answer</th><th>WhatsApp</th><th>Qualified</th><th>Reservations</th><th>Checklist</th><th>Added</th></tr></thead><tbody>
  ${rows.map(r=>`<tr class="click" data-act="rep-open" data-id="${r.id}"><td data-l="Day"><b>${fmtDay(r.report_date)}</b></td><td class="n" data-l="Leads in">${r.received}</td><td class="n" data-l="No answer">${r.no_answer}</td><td class="n" data-l="WhatsApp">${r.want_wp}</td><td class="n" data-l="Qualified">${r.qualified}</td><td class="n" data-l="Reservations"><b>${r.reservations}</b></td><td class="n" data-l="Checklist">${Object.values(r.checklist||{}).filter(Boolean).length} of ${(r.checklist_items||list).length}</td><td data-l="Added">${fmtWhen(r.created_at)}${repLate(r.report_date,r.created_at)?' <span class="pill red">Late</span>':''}</td></tr>`).join('')||'<tr><td colspan="8" class="empty">No reports yet. Click "+ Add report".</td></tr>'}
  </tbody></table></div>`;
}
function reportForm(r){
  const list=r&&r.checklist_items||checklist();const ck=r?r.checklist||{}:{};const govs=new Set(r?r.governorates||[]:[]);const v=k=>r?r[k]:'';
  const num=(k,t)=>`<div class="field"><label for="rp-${k}">${t}</label><input class="inp num" type="number" min="0" id="rp-${k}" value="${esc(v(k)??'')}"></div>`;
  return `<div class="row"><div class="field" style="max-width:220px"><label for="rp-date">Report date <i>*</i></label><input type="date" class="inp" id="rp-date" value="${esc(r?r.report_date:repDay())}" max="${repDay()}" ${r?'disabled':''}></div><div class="hint" style="align-self:end">Send it between ${fmtTime(repWin(r?r.report_date:repDay()).open)} and ${fmtTime(repWin(r?r.report_date:repDay()).close)}. After that it counts as late.</div></div>
   <div class="row">${num('received','Leads assigned to you')}${num('no_answer','No answer / phone off')}${num('want_wp','Want details on WhatsApp')}</div>
   <div class="row">${num('qualified','Qualified')}${num('not_qualified','Not qualified')}${num('reservations','Reservations')}</div>
   <label class="row" style="gap:8px"><input type="checkbox" id="rp-twice" ${!r||r.max_twice?'checked':''}> I called each person no more than twice today</label>
   <div class="field"><label>Governorates you called</label><div class="chips">${GOVS.map(g=>`<label class="chip ${govs.has(g)?'on':''}"><input type="checkbox" class="rp-gov" value="${esc(g)}" ${govs.has(g)?'checked':''} data-act="chip">${g}</label>`).join('')}</div></div>
   <div class="field"><label for="rp-cases">Cases: tell us about the people you talked to (one per line)</label><textarea class="inp ar" dir="auto" id="rp-cases" rows="5">${esc(v('cases')||'')}</textarea></div>
   <div class="field"><label for="rp-resd">The reserved leads came in on (dates)</label><input class="inp" id="rp-resd" value="${esc(v('res_lead_dates')||'')}" placeholder="16/9, 11/7"></div>
   <div class="field"><label>Checklist</label><div>${list.map((it,i)=>`<label class="check"><input type="checkbox" class="rp-ck" data-i="${i}" ${ck[i]?'checked':''}><span class="ar" dir="auto">${esc(it)}</span></label>`).join('')}</div></div>
   <div class="field"><label for="rp-notes">Notes for your manager (optional)</label><textarea class="inp ar" dir="auto" id="rp-notes" rows="2">${esc(v('notes')||'')}</textarea></div>`;
}
async function reportModal(id){
  let r=null;if(id){try{r=await Q(S.sb.from('daily_reports').select('*').eq('id',id).single())}catch(e){toast(errMsg(e));return}}
  const mine=!r||r.agent_id===S.me.id;
  S.modal={type:'rep',id:r?r.id:null,agent:r?r.agent_id:S.me.id};
  if(!mine){return reportViewModal(r)}
  openModal(`${mhead(r?'Edit report · '+fmtDay(r.report_date):'Add daily report')}<div class="mb">${reportForm(r)}</div>
   <div class="mf"><button class="btn pri" data-act="rep-save">Save report</button><button class="btn" data-act="close">Cancel</button></div>`,true);
}
async function saveReport(){
  const m=S.modal;const d=$('#rp-date').value;if(!d){toast('Pick the report date');return}
  const n=k=>Math.max(0,parseInt($('#rp-'+k).value||'0',10)||0);
  const ck={};document.querySelectorAll('.rp-ck').forEach(x=>{if(x.checked)ck[x.dataset.i]=true});
  const row={agent_id:m.agent,report_date:d,received:n('received'),no_answer:n('no_answer'),want_wp:n('want_wp'),qualified:n('qualified'),not_qualified:n('not_qualified'),reservations:n('reservations'),
    max_twice:$('#rp-twice').checked,governorates:[...document.querySelectorAll('.rp-gov:checked')].map(x=>x.value),cases:$('#rp-cases').value.trim(),res_lead_dates:$('#rp-resd').value.trim(),
    checklist:ck,checklist_items:checklist(),notes:$('#rp-notes').value.trim(),updated_at:nowISO()};
  if(!m.id&&!isAdmin()&&nowISO()<repWin(d).open){toast('The daily report opens at '+fmtTime(repWin(d).open)+'. Send it between '+fmtTime(repWin(d).open)+' and '+fmtTime(repWin(d).close)+'.');return}
  if(!m.id){const ex=await Q(S.sb.from('daily_reports').select('id').eq('agent_id',m.agent).eq('report_date',d).maybeSingle()).catch(()=>null);if(ex&&ex.id){toast('You already have a report for that day. Open it from the list to edit it.');return}}
  const ok=await guard(()=>m.id?Q(S.sb.from('daily_reports').update(row).eq('id',m.id)):Q(S.sb.from('daily_reports').insert(row)),m.id?'Report updated ✓':'Report saved ✓');
  if(ok){closeModal();loadView()}
}
async function reportViewModal(r){
  const list=r.checklist_items||checklist();
  openModal(`${mhead('Report · <span class="ar">'+esc(pname(r.agent_id))+'</span> · '+fmtDay(r.report_date))}<div class="mb"><div class="empty"><span class="spin"></span> Comparing with the calls logged in the system…</div></div>`,true);
  let sys=null;try{sys=await systemCounts(r.agent_id,r.report_date)}catch(e){console.warn(e)}
  const row=(t,k,sk)=>{const v=r[k];const s=sys?sys[sk]:null;const diff=s!=null&&s!==v;return `<tr><td>${t}</td><td class="n"><b>${v}</b></td><td class="n"><span class="cmp ${diff?'diff':''}">${s==null?'—':s}</span></td></tr>`};
  openModal(`${mhead('Report · <span class="ar">'+esc(pname(r.agent_id))+'</span> · '+fmtDay(r.report_date))}<div class="mb">
   <div class="hint">Added ${fmtWhen(r.created_at)}${r.updated_at&&r.updated_at.slice(0,16)!==r.created_at.slice(0,16)?' · edited '+fmtWhen(r.updated_at):''}</div>
   <div class="tbl-wrap"><table><thead><tr><th></th><th>Agent wrote</th><th>System logged</th></tr></thead><tbody>
    ${row('Leads assigned','received','received')}${row('No answer / phone off','no_answer','noAnswer')}${row('Want WhatsApp details','want_wp','wp')}${row('Qualified','qualified','q')}${row('Not qualified','not_qualified','nq')}${row('Reservations','reservations','res')}
    <tr><td>Max two calls per person</td><td>${r.max_twice?'✅':'❌'}</td><td>${sys?(sys.twice?'✅':'❌'):'—'}</td></tr>
    <tr><td>Calls logged</td><td class="n">—</td><td class="n">${sys?sys.calls:'—'}</td></tr></tbody></table></div>
   <div class="grid2"><div><h3 style="margin-bottom:6px">Governorates</h3>${(r.governorates||[]).map(g=>`<span class="pill" style="margin:2px">${esc(g)}</span>`).join('')||'<span class="hint">—</span>'}</div>
    <div><h3 style="margin-bottom:6px">Reserved leads came in on</h3><span>${esc(r.res_lead_dates||'—')}</span></div></div>
   <div><h3 style="margin-bottom:6px">Cases</h3><div class="ar" dir="auto" style="white-space:pre-wrap">${esc(r.cases||'—')}</div></div>
   <div><h3 style="margin-bottom:6px">Checklist · ${Object.values(r.checklist||{}).filter(Boolean).length} of ${list.length}</h3>${list.map((it,i)=>`<div class="check"><span>${r.checklist&&r.checklist[i]?'✅':'❌'}</span><span class="ar" dir="auto">${esc(it)}</span></div>`).join('')}</div>
   ${r.notes?`<div><h3 style="margin-bottom:6px">Notes</h3><div class="ar" dir="auto">${esc(r.notes)}</div></div>`:''}
  </div><div class="mf"><button class="btn" data-act="close">Close</button></div>`,true);
}
async function systemCounts(agent,d){
  const [ev,leadsIn]=await Promise.all([all(()=>S.sb.from('lead_events').select('lead_id,type,status,data,at').eq('by',agent).in('type',['call','reserved']).gte('at',startISO(d)).lt('at',endISO(d)).order('at')),
    Q(S.sb.from('leads').select('id',{count:'exact',head:true}).eq('agent_id',agent).gte('assigned_at',startISO(d)).lt('assigned_at',endISO(d)))]);
  const by={};ev.filter(e=>e.type==='call').forEach(e=>(by[e.lead_id]=by[e.lead_id]||[]).push(e));
  const r={received:leadsIn.count||0,calls:0,noAnswer:0,wp:0,q:0,nq:0,res:ev.filter(e=>e.type==='reserved').length,twice:true};
  Object.values(by).forEach(cs=>{r.calls+=cs.length;if(cs.length>2)r.twice=false;const last=cs[cs.length-1];if(NO_REACH.includes(last.status))r.noAnswer++;if(cs.some(c=>c.status==='Send Details WP'))r.wp++;const q=last.data&&last.data.qualified;if(q===true)r.q++;else if(q===false)r.nq++});
  return r;
}

/* ================= interviews ================= */
async function loadInterns(){
  const [interns,iv]=await Promise.all([Q(S.sb.from('interns').select('*').order('updated_at',{ascending:false})),Q(S.sb.from('intern_interviews').select('*').order('date'))]);
  const by={};iv.forEach(x=>(by[x.intern_id]=by[x.intern_id]||[]).push(x));interns.forEach(i=>i.attempts=by[i.id]||[]);S.d.interns=interns;
}
function internsView(){
  const all=S.d.interns;const f=S.inf;const q=f.q.trim().toLowerCase();
  if(!all)return '<div class="empty"><span class="spin"></span></div>';
  const list=all.filter(i=>(!f.st||i.status===f.st)&&(!q||(i.name||'').toLowerCase().includes(q)||phoneHit(i.phone,q)));
  const c=k=>all.filter(i=>i.status===k).length;const avg=all.length?(all.reduce((s,i)=>s+i.attempts.filter(a=>a.result!=='noshow').length,0)/all.length).toFixed(1):'—';
  return `<div class="head"><div><h1>Interviews</h1><div class="sub">Students who finished a course and are interviewing for the internship (which includes the sales track)</div></div><div class="sp"></div><button class="btn" data-act="in-xlsx">⬇ Google Sheet</button><button class="btn pri" data-act="in-new">+ New applicant</button></div>
  <div class="kpis">${kpi('All applicants',all.length)}${kpi('Under review',c('pending'))}${kpi('Accepted',c('accepted'))}${kpi('Rejected',c('rejected'))}${kpi('Avg. interviews attended',avg)}</div>
  <div class="row"><input class="inp" id="in-q" data-in="inq" placeholder="Search by name or number…" value="${esc(f.q)}" style="flex:2;min-width:180px">
   <div class="tabs">${[['','All'],['pending','Under review'],['accepted','Accepted'],['rejected','Rejected']].map(([k,t])=>`<button data-act="in-st" data-k="${k}" class="${f.st===k?'on':''}">${t}</button>`).join('')}</div></div>
  <div class="tbl-wrap"><table class="cards"><thead><tr><th>Applicant</th><th>Course</th><th>Portfolio</th><th>Times attended</th><th>Last interview</th><th>Decision</th></tr></thead><tbody>
  ${list.map(i=>{const at=i.attempts;const last=at[at.length-1];const came=at.filter(a=>a.result!=='noshow').length;return `<tr class="click" data-act="in-open" data-id="${i.id}">
   <td data-l="Applicant"><div><b class="ar">${esc(i.name)}</b><span class="s num">${esc(i.phone||'')}</span></div></td>
   <td data-l="Course"><div>${esc(i.course||'—')}${i.round?`<span class="s">${esc(i.round)}</span>`:''}</div></td>
   <td data-l="Portfolio">${i.portfolio?`<a href="${esc(i.portfolio)}" target="_blank" rel="noopener" data-act="noop">Canva ↗</a>`:'<span class="pill red">No link</span>'}</td>
   <td data-l="Times attended" class="n"><b>${came}</b>${at.length>came?` <span class="s">+${at.length-came} no-show</span>`:''}</td>
   <td data-l="Last interview"><div>${last?`${fmtDay(last.date)} · <span class="pill ${RESULTS[last.result]?.c||''}">${RESULTS[last.result]?.t||''}</span><span class="s ar">${esc((last.comment||'').slice(0,70))}</span>`:'<span class="s">No interview yet</span>'}</div></td>
   <td data-l="Decision"><span class="pill ${ISTATUS[i.status]?.c}">${ISTATUS[i.status]?.t}</span>${i.agent_id?' <span class="pill accent">Now an agent</span>':''}</td></tr>`}).join('')||'<tr><td colspan="6" class="empty">No applicants yet. Click "+ New applicant".</td></tr>'}
  </tbody></table></div>`;
}
async function internForm(i){
  let res=[];if(!i.id){try{res=await Q(S.sb.from('leads').select('id,name,phone,course').eq('status','Reserved').order('last_call_at',{ascending:false}).limit(300))}catch(_){}}
  return `<div class="row"><div class="field"><label for="i-name">Name <i>*</i></label><input class="inp ar" id="i-name" value="${esc(i.name||'')}" autofocus></div><div class="field"><label for="i-phone">Mobile</label><input class="inp" id="i-phone" value="${esc(i.phone||'')}"></div></div>
   ${res.length?`<div class="field"><label for="i-lead">…or pick from clients who reserved</label><select class="inp ar" id="i-lead" data-act-ch="i-lead"><option value="">—</option>${res.map(l=>`<option value="${l.id}" data-n="${esc(l.name)}" data-p="${esc(l.phone)}" data-c="${esc(l.course||'')}">${esc(l.name)} · ${esc(l.phone)} · ${esc(l.course||'')}</option>`).join('')}</select></div>`:''}
   <div class="row"><div class="field"><label for="i-course">Course taken</label><select class="inp" id="i-course"><option value="">—</option>${courseNames().map(x=>courseOpt(x,i.course===x)).join('')}</select></div><div class="field"><label for="i-round">Round</label><input class="inp" id="i-round" value="${esc(i.round||'')}" placeholder="Round 41"></div></div>
   <div class="field"><label for="i-pf">Canva portfolio link</label><input class="inp" id="i-pf" value="${esc(i.portfolio||'')}" placeholder="https://www.canva.com/design/..."></div>
   <div class="field"><label for="i-notes">General notes</label><textarea class="inp ar" dir="auto" id="i-notes" rows="2">${esc(i.notes||'')}</textarea></div>`;
}
function readInternForm(){const pf=$('#i-pf').value.trim();return {name:$('#i-name').value.trim(),phone:normPhone($('#i-phone').value)||$('#i-phone').value.trim()||null,course:$('#i-course').value||null,round:$('#i-round').value.trim()||null,portfolio:pf?(/^https?:\/\//i.test(pf)?pf:'https://'+pf):null,notes:$('#i-notes').value.trim()||null}}
async function internNewModal(){S.modal={type:'in-new'};openModal(`${mhead('New internship applicant')}<div class="mb">${await internForm({})}</div><div class="mf"><button class="btn pri" data-act="in-create">Add</button><button class="btn" data-act="close">Cancel</button></div>`)}
async function internModal(id){
  const i=(S.d.interns||[]).find(x=>x.id===+id);if(!i)return;S.modal={type:'in',id:i.id};const at=i.attempts;const came=at.filter(a=>a.result!=='noshow').length;
  const pfWarn=i.portfolio&&!/canva\.(com|link)/i.test(i.portfolio);
  openModal(`${mhead('<span class="ar">'+esc(i.name)+'</span>')}<div class="mb">
   <div class="who"><div><span class="nm ar">${esc(i.name)}</span><span class="num">${esc(i.phone||'')}</span><div class="hint">${esc(i.course||'')} ${esc(i.round||'')} · attended <strong>${came}</strong> ${came===1?'time':'times'}${at.length>came?` · ${at.length-came} no-show`:''}</div></div><div class="sp"></div>
    ${i.portfolio?`<a class="btn" href="${esc(i.portfolio)}" target="_blank" rel="noopener">Portfolio ↗</a>`:''}<span class="pill ${ISTATUS[i.status]?.c}">${ISTATUS[i.status]?.t}</span></div>
   ${pfWarn?"<div class=\"note\">This doesn't look like a Canva link. Double-check it.</div>":''}
   <div><h3 style="margin-bottom:6px">Interviews</h3><div class="timeline">${at.slice().reverse().map((a,k)=>`<div class="tl"><div class="m">#${at.length-k} · ${fmtDay(a.date)} · <span class="ar">${esc(a.interviewer||'')}</span> · <span class="pill ${RESULTS[a.result]?.c}">${RESULTS[a.result]?.t}</span></div><span class="ar" dir="auto">${esc(a.comment||'')}</span></div>`).join('')||'<div class="hint">No interviews yet</div>'}</div></div>
   <div class="card" style="background:var(--bg)"><h3 style="margin-bottom:10px">Log an interview</h3>
    <div class="row"><div class="field"><label for="a-date">Date</label><input type="date" class="inp" id="a-date" value="${today()}"></div><div class="field"><label for="a-by">Interviewer</label><input class="inp ar" id="a-by" value="${esc(S.me.name)}"></div>
     <div class="field"><label for="a-res">Result <i>*</i></label><select class="inp" id="a-res"><option value="">—</option>${Object.entries(RESULTS).map(([k,v])=>`<option value="${k}">${v.t}</option>`).join('')}</select></div></div>
    <div class="field" style="margin-top:8px"><label for="a-cm">Comments <i>*</i></label><textarea class="inp ar" dir="auto" id="a-cm" rows="2" placeholder="How did they do? What do they need to work on?"></textarea></div>
    <button class="btn" style="margin-top:8px" data-act="in-attempt" data-id="${i.id}">Log interview</button></div>
   <div class="card"><h3 style="margin-bottom:10px">Decision</h3>
    <div class="field"><label for="i-dnote">Reason</label><input class="inp ar" dir="auto" id="i-dnote" value="${esc(i.decision_note||'')}"></div>
    <div class="row" style="margin-top:10px"><button class="btn good" data-act="in-dec" data-k="accepted" data-id="${i.id}">Accepted</button><button class="btn bad" data-act="in-dec" data-k="rejected" data-id="${i.id}">Rejected</button><button class="btn" data-act="in-dec" data-k="pending" data-id="${i.id}">Back to review</button></div>
    ${i.status==='accepted'&&!i.agent_id&&isAdmin()?`<div class="note good row" style="margin-top:10px">Accepted. Create a sales account for them so they can start getting leads. <button class="btn sm good" data-act="in-agent" data-id="${i.id}">Create agent account</button></div>`:''}
    ${i.agent_id?`<div class="note info" style="margin-top:10px">Now on the team as <span class="ar">${esc(pname(i.agent_id))}</span>.</div>`:''}</div>
   <details><summary style="cursor:pointer;font-weight:600">Edit details</summary><div style="display:flex;flex-direction:column;gap:12px;margin-top:12px">${await internForm(i)}<button class="btn" style="align-self:flex-start" data-act="in-save" data-id="${i.id}">Save details</button></div></details>
  </div>`,true);
}

function exportInternsXlsx(){
  if(!window.XLSX){toast("The Excel library didn't load. Reload the page and try again.");return}
  const all=S.d.interns||[];if(!all.length){toast('No applicants to export yet');return}
  const fd=d=>d?String(d).slice(0,10):'';
  const row=i=>{const at=i.attempts||[];const last=at[at.length-1];const came=at.filter(a=>a.result!=='noshow').length;
    return {'Name':i.name,'Mobile':i.phone||'','Course':i.course||'','Round':i.round||'','Canva portfolio':i.portfolio||'','Decision':ISTATUS[i.status]?.t||i.status,
      'Decision reason':i.decision_note||'','Decided on':fd(i.decided_at),'Times attended':came,'No-shows':at.length-came,'First interview':at[0]?fd(at[0].date):'',
      'Last interview':last?fd(last.date):'','Last result':last?(RESULTS[last.result]?.t||last.result):'','Last comments':last?last.comment||'':'',
      'Now a sales agent':i.agent_id?'Yes':'No','Agent account':i.agent_id?pname(i.agent_id):'','Notes':i.notes||'','Added on':fd(i.created_at)}};
  const sheet=(rows,widths)=>{const ws=XLSX.utils.json_to_sheet(rows.length?rows:[{}]);if(rows.length){const keys=Object.keys(rows[0]);ws['!cols']=keys.map(k=>({wch:widths&&widths[k]||Math.min(45,Math.max(k.length+2,...rows.map(r=>String(r[k]??'').length+2)))}));ws['!autofilter']={ref:ws['!ref']}}return ws};
  const by=st=>all.filter(i=>i.status===st).sort((a,b)=>(b.decided_at||'').localeCompare(a.decided_at||'')).map(row);
  const wb=XLSX.utils.book_new();
  const summary=[{'':'Applicants','Count':all.length},{'':'Accepted','Count':all.filter(i=>i.status==='accepted').length},{'':'Rejected','Count':all.filter(i=>i.status==='rejected').length},{'':'Under review','Count':all.filter(i=>i.status==='pending').length},{'':'Became sales agents','Count':all.filter(i=>i.agent_id).length},{'':'Exported on','Count':today()}];
  XLSX.utils.book_append_sheet(wb,sheet(summary),'Summary');
  XLSX.utils.book_append_sheet(wb,sheet(by('accepted')),'Accepted');
  XLSX.utils.book_append_sheet(wb,sheet(by('rejected')),'Rejected');
  XLSX.utils.book_append_sheet(wb,sheet(by('pending')),'Under review');
  XLSX.utils.book_append_sheet(wb,sheet(all.map(row)),'All applicants');
  const log=[];all.forEach(i=>(i.attempts||[]).forEach((a,k)=>log.push({'Applicant':i.name,'Mobile':i.phone||'','Course':i.course||'','Interview #':k+1,'Date':fd(a.date),'Interviewer':a.interviewer||'','Result':RESULTS[a.result]?.t||a.result,'Comments':a.comment||'','Current decision':ISTATUS[i.status]?.t||i.status})));
  log.sort((a,b)=>a['Applicant'].localeCompare(b['Applicant'])||a['Interview #']-b['Interview #']);
  XLSX.utils.book_append_sheet(wb,sheet(log),'Interview log');
  gsheet(wb,'interviews-'+today()).catch(e=>toast(errMsg(e)));
}

/* ================= rounds (private sheets) ================= */
const hasRounds=()=>!!S.me&&S.me.active!==false&&(S.me.role==='admin'||S.me.role==='ops'||!!S.me.rounds_access);
const RST={'Active':{t:'Active',bg:'',bd:'transparent'},'Deferred in':{t:'Deferred in (from an earlier round)',bg:'#e0f9fb',bd:'#06b6d4'},
  'Deferred out':{t:'Deferred out (to a later round)',bg:'#ffedd5',bd:'#f97316'},'Withdrawn':{t:'Withdrawn',bg:'#fee2e2',bd:'#ef4444'},'Refunded':{t:'Refunded (money returned, stays listed)',bg:'#fdba74',bd:'#ea580c'},'Later start':{t:'Starts later (not counted in this round)',bg:'#dcfce7',bd:'#16a34a'}};
const REGIONS=['Cairo','Alex','Online','Other'];
/* the course of a round: what is saved on it, or guessed from its name for old rounds */
const roundCourse=r=>r.course||(/graphic/i.test(r.name)?'Graphic Empire':/edit/i.test(r.name)?'Video Editing Course':/\bpr\b/i.test(r.name)?'PR Course':/google/i.test(r.name)?'Other':'Marketing Course');
const RCOURSE_ORDER=['Marketing Course','Graphic Empire','Video Editing Course','PR Course'];
const RCOLS=[['booked_on','Booked'],['ref','Code'],['name','Name'],['phone','Mobile'],['deposit','Paid'],['paid_more','Paid later · left'],['received_on','Paid to'],['agent','Agent'],['location','Group'],['plan','Plan'],['notes','Notes'],['email','Email'],['status','Status']];
const rnum=n=>{const m=String(n||'').match(/\d+/);return m?+m[0]:0};
const digits=s=>String(s||'').replace(/\D/g,'').slice(-10);
const locKey=s=>String(s||'').replace(/\s+/g,' ').trim();
/* --- groups by place: "التجمع" and "التجمع الثلاثاء الساعة ٥" are one group, unless the round really has two times there --- */
const AR=s=>String(s||'').replace(/[ً-ٰٟـ‎‏‪-‮]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
  .replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\s+/g,' ').trim();
const DAYW=['السبت','الاحد','الاثنين','الاتنين','الثلاثاء','التلات','الثلاث','الاربعاء','الاربع','الخميس','الجمعه','يوم','سبت','احد','اثنين','ثلاثاء','اربعاء','خميس','جمعه','الساعه'];
const PLACE_ALIAS={'زايد':'اكتوبر','الشيخ زايد':'اكتوبر','6 اكتوبر':'اكتوبر','٦ اكتوبر':'اكتوبر','مدينه نصر':'مدينه نصر','مصر جديده':'مصر الجديده','الدقي':'الدقي','الدقى':'الدقي','اون لاين':'اونلاين','online':'اونلاين','Online':'اونلاين','الاسكندريه':'اسكندريه','اسكندريه':'اسكندريه'};
const NOPLACE=new Set(['سحب','انسحب','withdrawn','-','—']);
function splitLoc(loc){const n=AR(loc);if(!n||NOPLACE.has(n.toLowerCase()))return {place:'',sched:''};
  const w=n.split(' ');let i=w.findIndex(x=>DAYW.includes(x.replace(/^و/,''))||/^\d/.test(x));if(i===0)return {place:'',sched:n};if(i<0)i=w.length;
  let place=w.slice(0,i).join(' ');place=PLACE_ALIAS[place]||place;return {place,sched:w.slice(i).join(' ')}}
function roundGroups(ents,roundName){
  const P={};ents.forEach(e=>{const {place,sched}=splitLoc(e.location);if(!place)return;const p=P[place]=P[place]||{n:0,sch:{},lab:{}};p.n++;if(sched)p.sch[sched]=(p.sch[sched]||0)+1;const l=locKey(e.location);p.lab[l]=(p.lab[l]||0)+1});
  /* the round's real times: from Settings → Groups with the same name; if none are set, a time counts only when 3 or more students carry it (one-off typos don't split a group) */
  const set={},orig={};(S.groups||[]).filter(g=>roundName&&locKey(g.name)===locKey(roundName)).forEach(g=>{const raw=locKey((g.location||'')+' '+(g.schedule||''));const {place,sched}=splitLoc(raw);if(place&&sched){(set[place]=set[place]||new Set()).add(sched);orig[place+'|'+sched]=raw}});
  const tabs=[],tabOf={};const top=o=>Object.entries(o).sort((a,b)=>b[1]-a[1])[0]?.[0]||'';
  Object.entries(P).forEach(([place,p])=>{const real=set[place]?[...set[place]]:Object.keys(p.sch).filter(k=>p.sch[k]>=3);
    const labOf=sc=>top(Object.fromEntries(Object.entries(p.lab).filter(([l])=>splitLoc(l).sched===sc)));
    if(real.length>1){real.forEach(sc=>tabs.push({key:place+'|'+sc,place,label:labOf(sc)||orig[place+'|'+sc]||place+' '+sc,n:0}));tabs.push({key:place+'|?',place,label:place+' · time not set',n:0,other:true})}
    else{const ks=Object.keys(p.sch);const sc=real[0]||(ks.length===1?ks[0]:'');const lab=(sc&&(labOf(sc)||orig[place+'|'+sc]))||labOf('')||place;tabs.push({key:place,place,label:lab,n:0})}});
  ents.forEach(e=>{const {place,sched}=splitLoc(e.location);let k='_none';if(place){k=tabs.some(t=>t.key===place)?place:(tabs.some(t=>t.key===place+'|'+sched)?place+'|'+sched:place+'|?')}tabOf[e.id??JSON.stringify([e.name,e.phone])]=k;const t=tabs.find(t=>t.key===k);if(t){t.n++;t[e.status]=(t[e.status]||0)+1}});
  const out=tabs.filter(t=>t.n||!t.other).sort((a,b)=>a.place===b.place?(a.other-b.other)||b.n-a.n:(P[b.place].n-P[a.place].n));
  const none=ents.filter(e=>tabOf[e.id??JSON.stringify([e.name,e.phone])]==='_none');
  return {tabs:out,tabOf:e=>tabOf[e.id??JSON.stringify([e.name,e.phone])],none,places:Object.keys(P).length}}
const NONE_LBL='Group not chosen';
/* attending = will sit in this round. "Later start" means they moved on to a later round, so they are not counted */
const inRound=e=>e.status==='Active'||e.status==='Deferred in';
async function loadRounds(){
  if(!S._asBusy&&Date.now()-(S._asLast||0)>60e3)setTimeout(()=>autoSyncRounds(true).catch(()=>{}),300);
  if(!S.rd)S.rd={round:null,tab:'all',q:'',st:'',region:'',att:'in',ag:''};loadSeats();
  const [rounds,ents]=await Promise.all([Q(S.sb.from('rounds').select('*')),S.rd.round?all(()=>S.sb.from('round_entries').select('*').eq('round_id',S.rd.round).order('sort',{nullsFirst:false}).order('id')):all(()=>S.sb.from('round_entries').select('round_id,status,location'))]);
  rounds.sort((a,b)=>(a.status==='Closed')-(b.status==='Closed')||rnum(b.name)-rnum(a.name)||a.name.localeCompare(b.name));
  S.d.rounds={rounds,ents,pays:S.rd.round?await loadRoundPays(ents):{}};
}
/* payments made after booking (installments / the rest), per row of the open round */
async function loadRoundPays(ents){try{const ids=ents.map(e=>e.id).filter(Boolean);let ps=[];
  for(let i=0;i<ids.length;i+=150)ps=ps.concat(await Q(S.sb.from('round_payments').select('entry_id,amount').in('entry_id',ids.slice(i,i+150))));
  const m={};ps.forEach(p=>{const o=m[p.entry_id]=m[p.entry_id]||{sum:0,n:0};o.sum+=+p.amount||0;o.n++});return m}catch(e){console.warn(e);return {}}}
const PAYKIND={installment:'Installment (قسط)',remaining:'The rest (باقي المبلغ)',full:'Full amount (المبلغ كله)',other:'Other'};
/* the course price written in the plan, e.g. "قسط 14500" → 14500 */
const planPrice=p=>{const t=String(p||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));const ns=(t.match(/\d[\d,]*/g)||[]).map(x=>+x.replace(/,/g,'')).filter(n=>n>=1000&&n<300000);return ns.length?Math.max(...ns):null};
function entryMoney(e,pays){const dep=+e.deposit||0,more=((pays||{})[e.id]||{}).sum||0,price=planPrice(e.plan);const total=dep+more;
  return {dep,more,total,price,remain:price!=null?Math.max(0,price-total):null,over:price!=null&&total>price?total-price:0}}
function roundsView(){
  const D=S.d.rounds;if(!D)return '<div class="empty"><span class="spin"></span></div>';
  return S.rd.round?roundSheetView(D):roundsListView(D);
}
function roundsListView(D){
  const cnt={};D.ents.forEach(e=>{const c=cnt[e.round_id]=cnt[e.round_id]||{n:0,locs:new Set()};c.n++;c[e.status]=(c[e.status]||0)+1;{const pl=splitLoc(e.location).place;if(pl)c.locs.add(pl)}});
  const byReg=D.rounds.filter(r=>!S.rd.region||r.region===S.rd.region);
  const courses=[...new Set(D.rounds.map(roundCourse))].sort((a,b)=>((RCOURSE_ORDER.indexOf(a)+1)||99)-((RCOURSE_ORDER.indexOf(b)+1)||99)||a.localeCompare(b));
  const list=byReg.filter(r=>!S.rd.course||roundCourse(r)===S.rd.course);
  return `<div class="head"><div><h1>Rounds</h1><div class="sub">Private: only admins and people with Rounds access can open this page. Every reservation that is put in a group lands in its round here automatically.</div></div><div class="sp"></div>
   <button class="btn" data-act="rd-import">Import from Google Sheets</button><button class="btn pri" data-act="rd-new">+ New round</button></div>
  <div class="tabs"><button data-act="rd-course" data-k="" class="${!S.rd.course?'on':''}">All courses · ${byReg.length}</button>${courses.map(c=>`<button data-act="rd-course" data-k="${esc(c)}" class="${S.rd.course===c?'on':''}">${esc(c)} · ${byReg.filter(r=>roundCourse(r)===c).length}</button>`).join('')}</div>
  <div class="tabs"><button data-act="rd-region" data-k="" class="${!S.rd.region?'on':''}">All places</button>${REGIONS.map(g=>`<button data-act="rd-region" data-k="${g}" class="${S.rd.region===g?'on':''}">${g}</button>`).join('')}</div>
  ${(S.rd.course?[S.rd.course]:courses).map(cn=>{const lst=list.filter(r=>roundCourse(r)===cn);if(!lst.length)return '';return `<h2 style="margin:18px 0 10px">${esc(cn)} <span class="hint">· ${plural(lst.length,'round')}</span></h2><div class="rgrid">${lst.map(r=>{const c=cnt[r.id]||{n:0,locs:new Set()};const act=c.n-(c['Withdrawn']||0)-(c['Refunded']||0)-(c['Deferred out']||0)-(c['Later start']||0);
   return `<button class="card rcard" data-act="rd-open" data-id="${r.id}"><div class="row"><h2>${esc(r.name)}</h2><div class="sp"></div><span class="pill ${r.status==='Closed'?'':'green'}">${esc(r.status)}</span></div>
    <div class="hint">${esc(r.region)} · ${esc(roundCourse(r))} · ${c.locs.size} group${c.locs.size===1?'':'s'}</div>
    <div class="rnums"><div><b>${act}</b><span>Attending</span></div><div><b>${c['Deferred in']||0}</b><span>Deferred in</span></div><div><b>${c['Deferred out']||0}</b><span>Deferred out</span></div><div><b>${c['Withdrawn']||0}</b><span>Withdrawn</span></div>${c['Refunded']?`<div style="color:#c2410c"><b>${c['Refunded']}</b><span>Refunded</span></div>`:''}</div></button>`}).join('')}</div>`}).join('')||'<div class="empty">No rounds yet. Create one, or put a reservation in a group and its round appears here.</div>'}`;
}
/* the agent's name without the phone number written next to it in the sheet */
const agentName=e=>String(e.agent||'').replace(/[0-9٠-٩+\/\\-]+/g,' ').replace(/\s+/g,' ').trim()||'—';
const ATT={in:e=>inRound(e),out:e=>!inRound(e),all:()=>true};
function roundRows(D){
  const q=S.rd.q.trim().toLowerCase();const att=ATT[S.rd.att||'in']||ATT.all;
  const G=D.G||(D.G=roundGroups(D.ents,(D.rounds.find(r=>r.id===S.rd.round)||{}).name));
  return D.ents.filter(e=>(S.rd.tab==='all'||G.tabOf(e)===S.rd.tab)&&att(e)&&(!S.rd.ag||agentName(e)===S.rd.ag)&&(!S.rd.st||e.status===S.rd.st)
    &&(!q||phoneHit(e.phone,q)||[e.name,e.phone,e.email,e.notes,e.agent,e.ref,e.received_on].some(v=>String(v||'').toLowerCase().includes(q))));
}
function roundSheetView(D){
  const r=D.rounds.find(x=>x.id===S.rd.round);if(!r){S.rd.round=null;return roundsListView({...D,ents:[]})}
  const rows=roundRows(D);const sc={};D.ents.forEach(e=>sc[e.status]=(sc[e.status]||0)+1);
  const G=D.G||(D.G=roundGroups(D.ents,r.name));const tabs=G.tabs,none=G.none.length;
  if(S.rd.tab!=='all'&&S.rd.tab!=='_none'&&!tabs.some(t=>t.key===S.rd.tab))S.rd.tab='all';
  const nIn=D.ents.filter(inRound).length,nOut=D.ents.length-nIn,noneIn=G.none.filter(inRound).length;
  /* who sold the students in this round: attending vs. withdrawn, per agent */
  const ags={};D.ents.forEach(e=>{const a=agentName(e);const o=ags[a]=ags[a]||{in:0,out:0};inRound(e)?o.in++:o.out++});
  const agList=Object.entries(ags).sort((a,b)=>b[1].in-a[1].in||a[0].localeCompare(b[0]));
  const agSum=`<div class="tbl-wrap" style="margin-bottom:14px"><table class="gsum"><thead><tr><th>Agent</th><th class="num">Attending</th><th class="num">Not attending</th><th class="num">Total</th></tr></thead><tbody>
   ${agList.map(([a,o])=>`<tr class="click ${S.rd.ag===a?'on':''}" data-act="rd-ag" data-k="${esc(a)}"><td class="ar" dir="auto"><b>${esc(a)}</b></td><td class="num"><b>${o.in}</b></td><td class="num">${o.out||''}</td><td class="num">${o.in+o.out}</td></tr>`).join('')}</tbody></table></div>`;
  const gsum=[...tabs,...(none?[{key:'_none',label:NONE_LBL,n:none,...G.none.reduce((a,e)=>(a[e.status]=(a[e.status]||0)+1,a),{})}]:[])];
  const summary=`<div class="tbl-wrap" style="margin-bottom:14px"><table class="gsum"><thead><tr><th>Group</th><th class="num">In the round</th><th class="num">Deferred in</th><th class="num">Later start</th><th class="num">Deferred out</th><th class="num">Withdrawn</th><th class="num">Refunded</th><th class="num">Total</th><th class="num">Seats</th></tr></thead><tbody>
   ${gsum.map(t=>`<tr class="click ${S.rd.tab===t.key?'on':''}" data-act="rd-tab" data-k="${esc(t.key)}"><td class="ar" dir="auto"><b>${esc(t.label)}</b></td><td class="num"><b>${t.n-(t['Withdrawn']||0)-(t['Refunded']||0)-(t['Deferred out']||0)-(t['Later start']||0)}</b></td><td class="num">${t['Deferred in']||''}</td><td class="num">${t['Later start']||''}</td><td class="num">${t['Deferred out']||''}</td><td class="num">${t['Withdrawn']||''}</td><td class="num">${t['Refunded']||''}</td><td class="num">${t.n}</td><td class="num">${(()=>{const g=t.key==='_none'?null:S.groups.find(x=>x.id===matchGroup(r.name,t.label));if(!g||!g.capacity)return '—';const st=seatOf(g);return `<span class="pill ${st.full?'red':'green'}">${st.full?'Full':st.left+' left'} · ${st.taken}/${st.cap}</span>`})()}</td></tr>`).join('')}
   <tr class="tot click" data-act="rd-tab" data-k="all"><td><b>All groups</b></td><td class="num"><b>${D.ents.filter(inRound).length}</b></td><td class="num">${sc['Deferred in']||''}</td><td class="num">${sc['Later start']||''}</td><td class="num">${sc['Deferred out']||''}</td><td class="num">${sc['Withdrawn']||''}</td><td class="num">${sc['Refunded']||''}</td><td class="num">${D.ents.length}</td><td></td></tr></tbody></table></div>`;
  
  const pick=locPickOptions(D,r);const cell=(e,k)=>{const v=e[k];if(k==='location'&&!splitLoc(v).place)return `<select class="inp locpick" data-act="noop" data-ch="rd-loc" data-id="${e.id}" aria-label="Choose the group"><option value="">— Choose group —</option>${pick.map(l=>{const g=S.groups.find(x=>x.id===matchGroup(r.name,l));const st=g?seatOf(g):{};return `<option value="${esc(l)}" ${st.full?'disabled':''}>${esc(l)}${st.full?' · FULL':st.cap?` · ${st.left} left`:''}</option>`}).join('')}<option value="__other">Other (type it)…</option></select>`;if(k==='status')return `<span class="rst" style="background:${RST[v]?.bd||'#999'}"></span>${esc(v)}`;if(k==='deposit')return v==null?'':nf(v);if(k==='paid_more'){const m=entryMoney(e,D.pays);return `${m.more?`<b>${nf(m.more)}</b>`:''}${m.remain==null?'':m.remain>0?` <span class="s" style="color:#b45309">left ${nf(m.remain)}</span>`:` <span class="s" style="color:#15803d">✓ paid</span>`}`}return esc(v??'')};
  return `<div class="head"><div><div class="hint"><a href="#rounds" data-act="rd-back">← All rounds</a></div><h1>${esc(r.name)}</h1><div class="sub">${esc(r.region)}${r.course?' · '+esc(r.course):''} · <b>${plural(nIn,'student')} attending</b>${nOut?` · ${nOut} not attending`:''} · ${esc(r.status)}</div></div><div class="sp"></div>
   <button class="btn" data-act="rd-edit-round" data-id="${r.id}">Round settings</button><button class="btn" data-act="rd-log">Changes</button><button class="btn" data-act="rd-sync">Sync from Google Sheet</button><button class="btn" data-act="rd-xlsx">⬇ Google Sheet</button><button class="btn pri" data-act="rd-add">+ Add student</button></div>
  <div class="tabs"><button data-act="rd-tab" data-k="all" class="${S.rd.tab==='all'?'on':''}">All groups · ${nIn}</button>${noneIn?`<button data-act="rd-tab" data-k="_none" class="tab-warn ${S.rd.tab==='_none'?'on':''}">⚠ ${NONE_LBL} · ${noneIn}</button>`:''}${tabs.map(t=>`<button data-act="rd-tab" data-k="${esc(t.key)}" class="ar ${S.rd.tab===t.key?'on':''}" dir="auto" title="${t.n-(t['Withdrawn']||0)-(t['Deferred out']||0)-(t['Later start']||0)} attending of ${t.n}">${esc(t.label)} · ${t.n-(t['Withdrawn']||0)-(t['Deferred out']||0)-(t['Later start']||0)}</button>`).join('')}</div>
  ${S.rd.tab==='all'?`<div class="sumtabs"><button class="${S.rd.sum!=='ag'?'on':''}" data-act="rd-sum" data-k="gr">By group</button><button class="${S.rd.sum==='ag'?'on':''}" data-act="rd-sum" data-k="ag">By agent</button></div>${S.rd.sum==='ag'?agSum:summary}`:''}${S.rd.tab==='_none'?`<div class="note">These students are in ${esc(r.name)} but haven't chosen a place / time yet. Pick their group from the list in the Group column, or open the row. When sales puts the reservation in a group, the row moves to its group here by itself.</div>`:''}
  <div class="row"><input class="inp" data-in="rdq" id="rd-q" placeholder="Search name, mobile, email, notes…" value="${esc(S.rd.q)}" style="max-width:320px">
   <div class="seg">${[['in','✓ Attending',nIn],['out','Not attending (withdrawn / later)',nOut],['all','Everyone',D.ents.length]].map(([k,t,n])=>`<button class="${(S.rd.att||'in')===k?'on':''}" data-act="rd-att" data-k="${k}">${t} · ${n}</button>`).join('')}</div>
   <select class="inp" data-ch="rd-ag" id="rd-ag" style="max-width:220px" aria-label="Agent"><option value="">All agents</option>${agList.map(([a,o])=>`<option value="${esc(a)}" ${S.rd.ag===a?'selected':''}>${esc(a)} · ${o.in}</option>`).join('')}</select>
   <select class="inp" data-ch="rd-st" id="rd-st" style="max-width:200px" aria-label="Status"><option value="">All statuses</option>${Object.keys(RST).filter(k=>(ATT[S.rd.att||'in']||ATT.all)({status:k})).map(s=>`<option value="${s}" ${S.rd.st===s?'selected':''}>${s} · ${sc[s]||0}</option>`).join('')}</select>
   ${S.rd.ag||S.rd.st||S.rd.q?'<button class="btn sm" data-act="rd-clear">Clear filters</button>':''}
   <div class="sp"></div><div class="rlegend">${Object.entries(RST).filter(([k])=>k!=='Active').map(([k,v])=>`<span><i style="background:${v.bd}"></i>${esc(k)}</span>`).join('')}</div></div>
  <div class="tbl-wrap sheet-wrap"><table class="sheet"><thead><tr><th>#</th>${RCOLS.map(([,t])=>`<th>${t}</th>`).join('')}</tr></thead><tbody>
  ${rows.map((e,i)=>`<tr class="click" data-act="rd-entry" data-id="${e.id}" style="${RST[e.status]?.bg?'background:'+RST[e.status].bg+';':''}box-shadow:inset 4px 0 0 ${RST[e.status]?.bd||'transparent'}"><td class="n">${i+1}${e.reservation_id?' <span class="pill accent" title="Added automatically from a reservation">auto</span>':''}</td>${RCOLS.map(([k])=>`<td class="${['name','agent','location','notes','plan','received_on'].includes(k)?'ar':''} c-${k}" dir="auto">${cell(e,k)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${RCOLS.length+1}" class="empty">No students here${S.rd.q||S.rd.st?' match the filters':''}</td></tr>`}
  </tbody></table></div>`;
}
function roundModal(id){
  const r=id?S.d.rounds.rounds.find(x=>x.id===id):{region:'Cairo',status:'Open'};S.modal={type:'round',id};
  openModal(`${mhead(id?'Round settings':'New round')}<div class="mb">
   <div class="row"><div class="field"><label for="ro-name">Name <i>*</i></label><input class="inp" id="ro-name" value="${esc(r.name||'')}" placeholder="Round 43" autofocus></div>
    <div class="field"><label for="ro-region">Region</label><select class="inp" id="ro-region">${REGIONS.map(g=>`<option ${r.region===g?'selected':''}>${g}</option>`).join('')}</select></div></div>
   <div class="row"><div class="field"><label for="ro-course">Course</label><select class="inp" id="ro-course"><option value="">—</option>${courseNames().map(c=>courseOpt(c,r.course===c)).join('')}</select></div>
    <div class="field"><label for="ro-status">Status</label><select class="inp" id="ro-status">${['Open','Closed'].map(s=>`<option ${r.status===s?'selected':''}>${s}</option>`).join('')}</select></div></div>
   <div class="field"><label for="ro-notes">Notes</label><input class="inp ar" dir="auto" id="ro-notes" value="${esc(r.notes||'')}"></div>
   <div class="hint">A group in Settings whose name is exactly the same as this round (for example "Round 43") sends its reservations here.</div>
  </div><div class="mf"><button class="btn pri" data-act="rd-save-round">Save</button>${id&&isAdmin()?`<button class="btn bad" data-act="rd-del-round" data-id="${id}">Delete round</button>`:''}<button class="btn" data-act="close">Cancel</button></div>`);
}
function locPickOptions(D,r){const G=D.G||(D.G=roundGroups(D.ents,r.name));
  return [...new Set(G.tabs.filter(t=>!t.other).map(t=>t.label).concat(S.groups.filter(g=>locKey(g.name)===locKey(r.name)).map(g=>locKey((g.location||'')+' '+(g.schedule||'')))).filter(Boolean))]}
async function setEntryLoc(id,loc){const r=S.d.rounds.rounds.find(x=>x.id===S.rd.round);const gid=matchGroup(r.name,loc);
  if(gid){await loadSeats();const g=S.groups.find(x=>x.id===gid);const st=seatOf(g);if(st.full){toast(`That group is full (${st.taken} of ${st.cap}). Pick another one.`);render();return}}
  await Q(S.sb.from('round_entries').update({location:locKey(loc)||null,group_id:gid,updated_at:nowISO(),updated_by:S.me.id}).eq('id',id));toast('Group saved ✓');await loadSeats();await refreshRoundEnts(true)}
/* put every round-sheet row under its Settings group, so seats are counted right */
async function linkEntriesToGroups(){let n=0;const rounds=await Q(S.sb.from('rounds').select('id,name'));
  for(const r of rounds){const ents=await all(()=>S.sb.from('round_entries').select('id,location,group_id').eq('round_id',r.id));const by={};
    ents.forEach(e=>{const gid=matchGroup(r.name,e.location);if(gid!==e.group_id)(by[gid??'null']=by[gid??'null']||[]).push(e.id)});
    for(const [k,ids] of Object.entries(by))for(let i=0;i<ids.length;i+=150){await Q(S.sb.from('round_entries').update({group_id:k==='null'?null:+k}).in('id',ids.slice(i,i+150)));n+=Math.min(150,ids.length-i)}}
  await loadSeats();return n}
async function refreshRoundEnts(force){if(!S.rd||!S.rd.round||!S.d.rounds)return;
  const ents=await all(()=>S.sb.from('round_entries').select('*').eq('round_id',S.rd.round).order('sort',{nullsFirst:false}).order('id'));
  const sig=x=>x.length+'|'+x.map(e=>e.id+':'+(e.updated_at||'')).join(',');if(!force&&sig(ents)===sig(S.d.rounds.ents))return;
  const pays=await loadRoundPays(ents);const sw=$('.sheet-wrap'),sl=sw?sw.scrollLeft:0,sy=window.scrollY;S.d.rounds={...S.d.rounds,ents,pays,G:null};render();const sw2=$('.sheet-wrap');if(sw2)sw2.scrollLeft=sl;window.scrollTo(0,sy)}
/* the round sheet refreshes itself every 20 seconds, so a reservation sales just added shows up without reloading */
setInterval(()=>{const ae=document.activeElement;if(S.view!=='rounds'||!S.rd||!S.rd.round||S.modal||document.hidden||(ae&&['INPUT','TEXTAREA','SELECT'].includes(ae.tagName)))return;refreshRoundEnts(false).catch(e=>console.warn(e))},20000);
function entryModal(id){
  const D=S.d.rounds;const e=id?D.ents.find(x=>x.id===id):{status:'Active',location:S.rd.tab!=='all'&&S.rd.tab!=='_none'?((D.G&&D.G.tabs.find(t=>t.key===S.rd.tab)||{}).label||''):''};const auto=!!e.reservation_id;
  const round=D.rounds.find(r=>r.id===S.rd.round);
  const locs=[...new Set((D.G?D.G.tabs.map(t=>t.label):[]).concat(S.groups.filter(g=>g.name===round.name).map(g=>locKey((g.location||'')+' '+(g.schedule||'')))))];
  S.modal={type:'rentry',id};
  const f=(k,t,cls='')=>`<div class="field"><label for="re-${k}">${t}</label><input class="inp ${cls}" dir="auto" id="re-${k}" value="${esc(e[k]??'')}" ${k==='location'?'list="re-locs"':''}></div>`;
  openModal(`${mhead(id?'<span class="ar">'+esc(e.name||'Student')+'</span>':'Add student to '+esc(round.name))}<div class="mb">
   ${auto?`<div class="note">Added automatically from reservation <b>${esc(e.ref||'')}</b>. You can edit every field here; the reservation itself does not change.</div>`:''}
   <div class="row">${f('name','Name','ar')}${f('phone','Mobile')}</div>
   <div class="row">${f('booked_on','Booked on (d/m)')}${f('ref','Code')}${f('deposit','Paid (EGP)')}</div>
   <div class="row">${f('received_on','Paid to (VC / InstaPay number)','ar')}${f('agent','Agent','ar')}</div>
   <div class="row">${f('location','Group (place, day, time)','ar')}${f('plan','Plan (cash / installments + price)','ar')}</div>
   <datalist id="re-locs">${locs.map(l=>`<option value="${esc(l)}">`).join('')}</datalist>
   <div class="row">${f('email','Email')}<div class="field"><label for="re-status">Status</label><select class="inp" id="re-status">${Object.keys(RST).map(s=>`<option ${e.status===s?'selected':''}>${s}</option>`).join('')}</select></div></div>
   <div class="field"><label for="re-notes">Notes</label><textarea class="inp ar" dir="auto" id="re-notes" rows="3">${esc(e.notes||'')}</textarea></div>
   ${id?`<div class="card" id="re-pays" style="background:var(--bg)"><h3>Payments</h3><div class="empty"><span class="spin"></span></div></div>`:''}
   ${id?`<div class="card" style="background:var(--bg)"><h3 style="margin-bottom:8px">Defer to another round</h3><div class="row"><select class="inp" id="re-to" style="flex:1"><option value="">— Pick the round —</option>${D.rounds.filter(r=>r.id!==S.rd.round).map(r=>`<option value="${r.id}">${esc(r.name)} · ${esc(r.region)}</option>`).join('')}</select><button class="btn" data-act="rd-defer" data-id="${id}">Defer</button></div>
    <div class="hint">Moves the student to the other round as "Deferred in" with all their details and a note. They leave this round.</div></div>`:''}
  </div><div class="mf"><button class="btn pri" data-act="rd-save-entry">Save</button>${id?`<button class="btn bad" data-act="rd-del-entry" data-id="${id}">Delete row</button>`:''}<button class="btn" data-act="close">Cancel</button></div>`,true);
  if(id)fillEntryPays(e);
}
async function fillEntryPays(e){const box=$('#re-pays');if(!box)return;
  const [rp,resp]=await Promise.all([Q(S.sb.from('round_payments').select('*').eq('entry_id',e.id).order('pay_date').order('id')).catch(()=>[]),
    e.reservation_id?Q(S.sb.from('reservation_payments').select('*').eq('reservation_id',e.reservation_id).order('created_at')).catch(()=>[]):Promise.resolve([])]);
  if(!$('#re-pays')||S.modal?.type!=='rentry'||S.modal.id!==e.id)return;
  const pays={[e.id]:{sum:rp.reduce((a,p)=>a+(+p.amount||0),0)}};const m=entryMoney(e,pays);
  const row=(d,kind,amt,meth,to,note,by,proof)=>`<tr><td class="num">${d?fmtDay(d):'—'}</td><td class="ar" dir="auto">${kind}</td><td class="n">${amt}</td><td class="ar" dir="auto">${esc(meth||'')}${to?`<span class="s num">${esc(to)}</span>`:''}</td><td class="ar" dir="auto">${esc(note||'')}</td><td class="ar">${esc(by||'')}</td><td>${proof}</td></tr>`;
  const depRows=e.reservation_id&&resp.length?resp.map(p=>row(p.pay_date,p.kind==='refund'?'<span class="pill red">Refund</span>':'Booking payment ('+esc(p.note||'deposit')+')',(p.kind==='refund'?'−':'')+nf(p.amount),p.method,null,p.refund_why,pname(p.by),proofCell(p.proof_path,'res',p.id))).join('')
    :m.dep?row(null,'Deposit (at booking)',nf(m.dep),'',e.received_on,'','',e.reservation_id?'—':proofCell(e.deposit_proof,'dep',e.id)):'';
  const def=m.remain>0?m.remain:'';
  box.innerHTML=`<h3 style="margin-bottom:8px">Payments</h3>
   <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr));margin-bottom:10px">${kpi('Course price',m.price!=null?egp(m.price):'—')}${kpi('Paid at booking',egp(m.dep))}${kpi('Paid later',egp(m.more))}<div class="kpi"><span>Remaining</span><div style="margin-top:6px">${m.price==null?'<span class="hint">Write the price in Plan</span>':m.over?`<span class="pill amber">Overpaid ${egp(m.over)}</span>`:m.remain>0?`<span class="pill">${egp(m.remain)}</span>`:'<span class="pill green">Fully paid</span>'}</div></div></div>
   <div class="tbl-wrap"><table><thead><tr><th>Date</th><th>Type</th><th>Amount</th><th>Method / to</th><th>Note</th><th>By</th><th>Screenshot</th></tr></thead><tbody>
    ${depRows}${rp.map(p=>row(p.pay_date,esc(PAYKIND[p.kind]||SLOT_T[p.kind]||p.kind),p.amount?nf(p.amount):'—',p.method,p.received_on,p.note,pname(p.by),proofCell(p.proof_path,'round',p.id))).join('')}
    ${!depRows&&!rp.length?'<tr><td colspan="7" class="empty">No payments recorded yet</td></tr>':''}</tbody></table></div>
   <h3 style="margin:12px 0 8px">Add a payment (installment / the rest)</h3>
   <div class="row"><div class="field"><label for="rp-kind">Type</label><select class="inp" id="rp-kind">${Object.entries(PAYKIND).map(([k,t])=>`<option value="${k}" ${k===(m.remain>0&&e.plan&&/قسط/.test(e.plan)?'installment':'remaining')?'selected':''}>${t}</option>`).join('')}</select></div>
    <div class="field"><label for="rp-amt">Amount (EGP) <i>*</i></label><input type="number" min="1" class="inp num" id="rp-amt" value="${esc(def)}"></div>
    <div class="field"><label for="rp-date">Date</label><input type="date" class="inp" id="rp-date" value="${today()}"></div></div>
   <div class="row"><div class="field"><label for="rp-meth">Method</label><select class="inp" id="rp-meth">${[...METHODS,'Cash'].map(x=>`<option>${x}</option>`).join('')}</select></div>
    <div class="field"><label for="rp-to">Paid to (wallet / InstaPay number)</label><input class="inp" id="rp-to" placeholder="01080316147 / ادهم"></div></div>
   <div class="row"><div class="field"><label for="rp-note">Note</label><input class="inp ar" dir="auto" id="rp-note"></div>${proofInput('rp-proof')}</div>
   <div class="row" style="margin-top:8px"><button class="btn pri" data-act="rd-pay-save" data-id="${e.id}">Save payment</button></div>`}
async function saveRoundPay(id){const amt=+$('#rp-amt').value;if(!(amt>0)){toast('Enter the amount');$('#rp-amt').focus();return}
  const ok=await guard(async()=>{const proof=await uploadProof('rp-proof','round');
    await Q(S.sb.from('round_payments').insert({entry_id:id,kind:$('#rp-kind').value,amount:amt,method:$('#rp-meth').value,received_on:$('#rp-to').value.trim()||null,pay_date:$('#rp-date').value||today(),note:$('#rp-note').value.trim()||null,proof_path:proof,by:S.me.id}))},'Payment saved ✓');
  if(!ok)return;await refreshRoundEnts(true);const e=S.d.rounds.ents.find(x=>x.id===id);if(e)fillEntryPays(e)}
/* A change to a student in a round also goes to their reservation: name, mobile, group, agent, status, and the paid
   amount when the reservation has a single payment. The reservation's own trigger then writes back into the round row,
   so the round row is saved again at the end to keep exactly what was typed. */
const ENTRY_TO_RES={'Refunded':'Refunded','Withdrawn':'Cancelled','Active':'Active','Deferred in':'Active','Later start':'Active'};
async function entryToReservation(e,v,id){
  try{const r=await Q(S.sb.from('reservations').select('id,client_name,phone,group_id,agent_id,status,amount').eq('id',e.reservation_id).maybeSingle());if(!r)return;
    const patch={};const ch=k=>v[k]!==undefined&&String(v[k]??'')!==String(e[k]??'');
    if(ch('name')&&v.name)patch.client_name=v.name;
    if(ch('phone')&&v.phone)patch.phone=normPhone(v.phone)||v.phone;
    if(v.group_id&&v.group_id!==r.group_id)patch.group_id=v.group_id;
    if(ch('agent')&&v.agent){const p=Object.values(S.profiles).find(x=>x.name&&x.name.trim().toLowerCase()===String(v.agent).trim().toLowerCase());if(p&&p.id!==r.agent_id)patch.agent_id=p.id}
    if(ch('status')&&ENTRY_TO_RES[v.status]&&ENTRY_TO_RES[v.status]!==r.status)patch.status=ENTRY_TO_RES[v.status];
    let note='';
    if(ch('deposit')&&v.deposit!=null&&+v.deposit!==+r.amount){
      const pays=await Q(S.sb.from('reservation_payments').select('id,kind,amount').eq('reservation_id',r.id));
      if(pays.length===1&&pays[0].kind!=='refund')await Q(S.sb.from('reservation_payments').update({amount:+v.deposit}).eq('id',pays[0].id));
      else note=pays.length?'The reservation has several payments, so change the paid amount from the reservation.':'The reservation has no payment yet: add it from the reservation.'}
    if(Object.keys(patch).length)await Q(S.sb.from('reservations').update(patch).eq('id',r.id));
    await Q(S.sb.from('round_entries').update(v).eq('id',id));
    toast(note||'Reservation updated too ✓')}
  catch(err){console.error(err);toast('Saved in the round, but the reservation was not updated: '+errMsg(err))}}
function readEntry(){const g=k=>{const el=$('#re-'+k);return el?el.value.trim():''};
  const rn=(S.d.rounds.rounds.find(x=>x.id===S.rd.round)||{}).name;
  const v={notes:g('notes')||null,email:g('email')||null,ref:g('ref')||null,location:locKey(g('location'))||null,group_id:matchGroup(rn,g('location')),status:$('#re-status').value,updated_at:nowISO(),updated_by:S.me.id};
  if(!$('#re-name').disabled)Object.assign(v,{name:g('name')||null,phone:g('phone')||null,booked_on:g('booked_on')||null,deposit:g('deposit')===''?null:+g('deposit').replace(/[^\d.]/g,'')||null,received_on:g('received_on')||null,agent:g('agent')||null,location:locKey(g('location'))||null,plan:g('plan')||null});
  return v}
/* Excel export laid out like the round sheets: main tab with everyone coloured by status, then one tab per place
   (attending on top, a gap, then those not attending). Colours: white attending, cyan deferred in, orange deferred out /
   refunded, red withdrawn, dark green starts later. */
const XCOL={'Active':null,'Deferred in':'00FFFF','Deferred out':'FF9900','Refunded':'FF9900','Withdrawn':'FF0000','Later start':'38761D'};
let XLSXS=null;
async function styledXlsx(){if(XLSXS)return XLSXS;const old=window.XLSX;try{await new Promise((res,rej)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';s.onload=res;s.onerror=rej;document.head.appendChild(s)});XLSXS=window.XLSX!==old?window.XLSX:null}catch(e){XLSXS=null}window.XLSX=old;return XLSXS}
const AR_DIG=n=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
async function exportRoundXlsx(){
  if(S.rd&&S.rd.round&&(setting('round_sync',{})||{})[S.rd.round]){toast('Getting the latest from the Google Sheet…');try{for(let i=0;i<30&&S._asBusy;i++)await new Promise(r=>setTimeout(r,1000));await autoSyncRounds(true);await loadRounds()}catch(e){console.warn(e)}}
  const D=S.d.rounds;const r=D.rounds.find(x=>x.id===S.rd.round);if(!r)return;toast('Preparing…');
  const X=await styledXlsx();const XL=X||XLSX;
  /* people who started in this round and were deferred on: they now live in a later round, but the sheet keeps them here in orange */
  let moved=[];const n=rnum(r.name);
  if(n){const pats=['من راوند '+AR_DIG(n),'من راوند '+n,'من لراوند '+AR_DIG(n),'من round '+n,'من Round '+n,'تاجيل من راوند '+AR_DIG(n)];
    try{const or=pats.map(p=>`notes.ilike.%${p}%`).join(',');const got=await all(()=>S.sb.from('round_entries').select('*').neq('round_id',r.id).or(or));
      const later=new Map(D.rounds.map(x=>[x.id,x]));moved=got.filter(e=>{const rr=later.get(e.round_id);return !rr||!rnum(rr.name)||rnum(rr.name)>n}).map(e=>({...e,status:'Deferred out',notes:[e.notes,'→ '+((later.get(e.round_id)||{}).name||'later round')].filter(Boolean).join(' / ')}))}catch(e){moved=[]}}
  /* same look as the Google round sheet: Arial 12, centred, wrapped; the status colour fills the whole row; on active rows the day's date cell is light green and the e-mail light blue */
  const src=(setting('round_sync',{})||{})[r.id];const have=new Set(D.ents.map(e=>digits(e.phone)).filter(Boolean));moved=src?[]:moved.filter(e=>!have.has(digits(e.phone)));
  const num=v=>{const t=String(v??'').trim();return /^\d+$/.test(t)&&t.length<16?+t:t};
  const ph=p=>{const t=String(p||'').trim();return /^01\d{9}$/.test(t)?+t.slice(1):t};
  const W=[53,67,187,122,74,142,119,163,164,236,344,100].map(px=>({wpx:px}));
  const base={font:{name:'Arial',sz:12},alignment:{horizontal:'center',vertical:'bottom',wrapText:true}};
  const fill=rgb=>({fill:{patternType:'solid',fgColor:{rgb}}});
  const build=(list,main)=>{let prev=null;const rows=list.map(e=>{if(!e||e==='bar')return {e};const show=main?(e.show_date!=null?(e.show_date?e.booked_on||'':''):(e.booked_on&&e.booked_on!==prev?e.booked_on:'')):'';if(main)prev=e.booked_on||prev;
      const gq=!main&&e._gq;if(gq){const v=[...gq.v];while(v.length<12)v.push('');return {e,v:v.map((x,i)=>i===1||i===3||i===4?num(x):x),gc:gq.c||Array(12).fill('FFFFFF')}}
      return {e,v:[show,e.ref||'',e.name||'',e.cell_colors&&e.cell_colors.ph?num(e.cell_colors.ph):ph(e.phone),e.deposit??'',e.received_on||'',e.agent||'',e.location||'',e.plan||'',e.notes||'',e.email||'',''].map((x,i)=>i===1||i===4?num(x):x)}});
    const ws=XL.utils.aoa_to_sheet(rows.map(x=>x.v||[]).concat(rows.length?[]:[[]]));ws['!cols']=W;
    if(X)rows.forEach((x,ri)=>{for(let ci=0;ci<12;ci++){const a=XL.utils.encode_cell({r:ri,c:ci});if(!ws[a])ws[a]={t:'s',v:''};let st={...base};
      if(x.e==='bar')st={...st,...fill('000000')};else if(x.gc){if(x.gc[ci]&&x.gc[ci]!=='FFFFFF')st={...st,...fill(x.gc[ci])}}else if(x.e){const c=XCOL[x.e.status];if(c)st={...st,...fill(c)};else if(main&&ci===0&&x.v[0])st={...st,...fill('B6D7A8')};else if(main&&ci===10&&x.v[10])st={...st,...fill('A4C2F4')};const o=main&&x.e.cell_colors&&x.e.cell_colors.c&&x.e.cell_colors.c[ci];if(o)st={...st,...fill(o)}}
      ws[a].s=st}});
    const end=Math.max(rows.length-1,0);ws['!ref']=XL.utils.encode_range({s:{r:0,c:0},e:{r:end,c:11}});return ws};
  const wb=XL.utils.book_new();const used=new Set();const nm=s=>{let k0=String(s).replace(/[\\\/\?\*\[\]:]/g,' ').slice(0,31).trim()||'Sheet';let k=k0,i=2;while(used.has(k)){k=k0.slice(0,28)+' '+i++}used.add(k);return k};
  XL.utils.book_append_sheet(wb,build([...moved,...D.ents],true),nm(r.name));
  const G=D.G||(D.G=roundGroups(D.ents,r.name));
  const block=es=>{const a=es.filter(e=>inRound(e)),b=es.filter(e=>!inRound(e));return [...a,null,null,'bar',...b]};
  if(src&&src.groups)src.groups.forEach(g=>{const pl=[];D.ents.forEach(e=>((e.cell_colors&&e.cell_colors.gt)||[]).forEach(q=>{if(q.t===g)pl.push({e,q})}));let list;
    if(pl.length){list=[];pl.forEach(({e,q})=>list[q.r]={...e,_gq:q});const bar=(src.bars||{})[g];if(bar!=null&&!list[bar])list[bar]='bar';(((src.bars||{})._loose||{})[g]||[]).forEach(q=>{if(!list[q.r])list[q.r]={_gq:q}});list=Array.from(list,x=>x||null)}else list=block(D.ents.filter(e=>locKey(e.location)===locKey(g)));
    XL.utils.book_append_sheet(wb,build(list,false),nm(g))});
  else{G.tabs.forEach(t=>XL.utils.book_append_sheet(wb,build(block(D.ents.filter(e=>G.tabOf(e)===t.key)),false),nm(t.label)));
  if(G.none.length)XL.utils.book_append_sheet(wb,build(block(G.none),false),nm(NONE_LBL))}

  await gsheet(wb,r.name+' '+today(),{header:false});
}
/* --- sync a round from its Google Sheet tab: values + row colours → status; updates, adds, never deletes --- */
const SYNC_COL={'00FFFF':'Deferred in','FF9900':'Deferred out','FF0000':'Withdrawn','38761D':'Later start'};
const SYNC_F=['booked_on','ref','name','phone','deposit','received_on','agent','location','plan','notes','email','status','sort','show_date','cell_colors'];
const XST={'Deferred in':'00FFFF','Deferred out':'FF9900','Refunded':'FF9900','Withdrawn':'FF0000','Later start':'38761D'};
/* the colour a cell gets by the sheet's own rules; anything else is a one-off highlight kept in cell_colors */
const baseCellColor=(status,ci,v)=>XST[status]||(ci===0&&v[0]?'B6D7A8':ci===10&&v[10]?'A4C2F4':'FFFFFF');
/* Google Sheets are downloaded and read in a background worker, so the page does not freeze while a big sheet is read.
   The worker sends back only what the round readers use: columns A–P, each cell's value, text and fill colour. */
const SHEET_WORKER=`importScripts('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
function lean(wb){const Sh={};for(const n of wb.SheetNames){const ws=wb.Sheets[n];const o={};if(ws){if(ws['!ref'])o['!ref']=ws['!ref'];for(const k in ws){if(k[0]==='!')continue;const m=k.match(/^[A-Z]+/);if(!m||m[0].length>1||m[0]>'P')continue;const c=ws[k];const rgb=c&&c.s&&c.s.fgColor&&c.s.fgColor.rgb;if(c.t==='z'&&!rgb)continue;const x={t:c.t};if(c.v!==undefined)x.v=c.v;if(c.w!==undefined)x.w=c.w;if(rgb)x.s={fgColor:{rgb}};o[k]=x}}Sh[n]=o}return {SheetNames:wb.SheetNames,Sheets:Sh}}
onmessage=async e=>{const {id,url}=e.data;try{const r=await fetch(url);if(!r.ok){postMessage({id,error:'open'});return}const wb=XLSX.read(await r.arrayBuffer(),{type:'array',cellStyles:true});postMessage({id,json:JSON.stringify(lean(wb))})}catch(err){postMessage({id,error:String(err&&err.message||err)})}}`;
let _shW=null,_shN=0;const _shCb={};
function sheetWorker(){if(_shW)return _shW;if(typeof Worker==='undefined')return null;try{_shW=new Worker(URL.createObjectURL(new Blob([SHEET_WORKER],{type:'text/javascript'})));
  _shW.onmessage=e=>{const cb=_shCb[e.data.id];if(cb){delete _shCb[e.data.id];cb(e.data)}};
  _shW.onerror=()=>{Object.values(_shCb).forEach(cb=>cb({error:'worker'}));Object.keys(_shCb).forEach(k=>delete _shCb[k]);try{_shW.terminate()}catch(_){}_shW=false}}catch(e){_shW=false}return _shW}
async function readBookInWorker(src){const w=sheetWorker();if(!w)return null;const id=++_shN;const r=await new Promise(ok=>{_shCb[id]=ok;w.postMessage({id,url:src})});
  if(r.error==='open')throw new Error('Could not open the sheet. Make sure "Anyone with the link" can view it.');if(r.error)return null;return JSON.parse(r.json)}
async function fetchSheetBook(url){const id=(String(url).match(/\/d\/([\w-]+)/)||[])[1];if(!id)throw new Error('That does not look like a Google Sheets link');
  S._books=S._books||{};if(S._books[id])return S._books[id];
  const src=`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`;
  let wb=null;try{wb=await readBookInWorker(src)}catch(e){throw e}
  if(!wb){const r=await fetch(src);if(!r.ok)throw new Error('Could not open the sheet. Make sure "Anyone with the link" can view it.');
    wb=XLSX.read(await r.arrayBuffer(),{type:'array',cellStyles:true})}
  S._books[id]=wb;return wb}
function cellTxt(x){if(!x)return '';if(x.t==='n'&&(x.w==null||/e[+-]/i.test(x.w)))return Number.isInteger(x.v)?String(x.v):String(x.v);return x.w??String(x.v??'')}
function readSyncTab(wb,tab){const ws=wb.Sheets[tab];if(!ws||!ws['!ref'])return [];const R=XLSX.utils.decode_range(ws['!ref']);const out=[];let day=null,n=0;
  for(let r=R.s.r;r<=R.e.r;r++){const raw=[];for(let c=0;c<12;c++){const x=ws[XLSX.utils.encode_cell({r,c})];raw.push(x?(cellTxt(x)):'')}
    if(!raw.some(v=>clean(v))){day=null;continue}const e=rowToEntry(raw,'std');if(!e||digits(e.phone).length<9)continue;
    e.show_date=!!clean(raw[0]);if(e.booked_on)day=e.booked_on;else if(day)e.booked_on=day;
    const col=c=>{const x=ws[XLSX.utils.encode_cell({r,c})];return x&&x.s&&x.s.fgColor&&x.s.fgColor.rgb?String(x.s.fgColor.rgb).slice(-6).toUpperCase():'FFFFFF'};
    const cs=[2,3,0].map(col).find(c=>SYNC_COL[c]);e.status=SYNC_COL[cs]||'Active';
    const vv=raw.map(clean);const over={};for(let c=0;c<12;c++){const k=col(c);if(k!==baseCellColor(e.status,c,vv))over[c]=k}const meta={};if(Object.keys(over).length)meta.c=over;const rp=clean(raw[3]);if(rp&&(rp!==e.phone||/^0/.test(rp)))meta.ph=rp;e.cell_colors=Object.keys(meta).length?meta:null;
    e.sort=++n;e.location=e.location?locKey(e.location):null;out.push(e)}
  return out}
/* the sheet's group tabs keep their own order and a black bar before the people who left: remember where each person sits */
function readGroupTabs(wb,groups,rows){const bars={};const loose={};bars._loose=loose;const byPh={};rows.forEach(e=>{const k=digits(e.phone);if(k)(byPh[k]=byPh[k]||[]).push(e)});
  (groups||[]).forEach(t=>{const ws=wb.Sheets[t];if(!ws||!ws['!ref'])return;const R=XLSX.utils.decode_range(ws['!ref']);
    for(let r=R.s.r;r<=R.e.r;r++){const a=ws[XLSX.utils.encode_cell({r,c:2})]||ws[XLSX.utils.encode_cell({r,c:0})];const k=a&&a.s&&a.s.fgColor&&a.s.fgColor.rgb?String(a.s.fgColor.rgb).slice(-6).toUpperCase():'';
      const ph=digits(clean((ws[XLSX.utils.encode_cell({r,c:3})]||{}).w||''));if(!ph&&k==='000000'&&bars[t]==null){bars[t]=r;continue}
      const es=byPh[ph];if(!es){const v=[],c=[];for(let k=0;k<12;k++){const x=ws[XLSX.utils.encode_cell({r,c:k})];v.push(x?clean(cellTxt(x)):'');c.push(x&&x.s&&x.s.fgColor&&x.s.fgColor.rgb?String(x.s.fgColor.rgb).slice(-6).toUpperCase():'FFFFFF')}if(v.some(Boolean))(loose[t]=loose[t]||[]).push({r,v,c});continue}const e=es.find(x=>!(x.cell_colors&&x.cell_colors.gt&&x.cell_colors.gt.some(q=>q.t===t)))||es[0];
      const gv=[],gc=[];for(let c=0;c<12;c++){const x=ws[XLSX.utils.encode_cell({r,c})];gv.push(x?clean(cellTxt(x)):'');gc.push(x&&x.s&&x.s.fgColor&&x.s.fgColor.rgb?String(x.s.fgColor.rgb).slice(-6).toUpperCase():'FFFFFF')}
      while(gv.length&&gv[gv.length-1]==='')gv.pop();const q={t,r,v:gv};if(gc.some(c=>c!=='FFFFFF'))q.c=gc;const m=Object.assign({},e.cell_colors||{});m.gt=[...(m.gt||[]),q];e.cell_colors=m}});
  return bars}
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v??null);
async function planSync(roundName,rows){const r=await Q(S.sb.from('rounds').select('*').eq('name',roundName).maybeSingle());
  const have=r?await all(()=>S.sb.from('round_entries').select('*').eq('round_id',r.id)):[];
  const pk1=p=>digits(String(p||'').split(/\s*[\/،,]\s*/)[0]);const pool={};have.forEach(h=>{const k=pk1(h.phone)||('n:'+clean(h.name));(pool[k]=pool[k]||[]).push(h)});Object.values(pool).forEach(a=>a.sort((x,y)=>(x.sort??1e9)-(y.sort??1e9)));
  const add=[],upd=[],same=[];const used=new Set();
  rows.forEach(e=>{const k=pk1(e.phone)||('n:'+clean(e.name));const h=(pool[k]||[]).find(x=>!used.has(x.id));
    if(!h){add.push(e);return}used.add(h.id);if(h.source==='request'){same.push(h);return}const patch={};SYNC_F.forEach(f=>{const a=e[f]??null,b=h[f]??null;const obj=(a&&typeof a==='object')||(b&&typeof b==='object');if(obj?canon(a)!==canon(b):String(a??'')!==String(b??''))patch[f]=a});
    if(patch.location!==undefined)patch.group_id=matchGroup(roundName,e.location);
    Object.keys(patch).length?upd.push({h,patch}):same.push(h)});
  const extra=have.filter(h=>!used.has(h.id));return {round:r,add,upd,same,extra}}
async function applySync(roundName,region,plan){const r=plan.round||await ensureRound(roundName,region);
  const ins=plan.add.map(e=>({...e,group_id:matchGroup(r.name,e.location),round_id:r.id,source:'sync',updated_by:S.me.id}));
  for(let i=0;i<ins.length;i+=200)await Q(S.sb.from('round_entries').insert(ins.slice(i,i+200)));
  for(const u of plan.upd)await Q(S.sb.from('round_entries').update({...u.patch,source:'sync',updated_by:S.me.id}).eq('id',u.h.id));
  /* rows that exist only in the system go after the sheet's rows, keeping their order */
  let n=plan.add.length+plan.upd.length+plan.same.length;for(const h of plan.extra.sort((a,b)=>(a.sort??1e9)-(b.sort??1e9))){n++;if(h.sort!==n)await Q(S.sb.from('round_entries').update({sort:n}).eq('id',h.id))}
  /* read the saved list fresh: another open window may have added rounds since this one loaded */
  const fresh=await Q(S.sb.from('settings').select('value').eq('key','round_sync').maybeSingle());const m=Object.assign({},(fresh&&fresh.value)||{},setting('round_sync',{}),(fresh&&fresh.value)||{});m[r.id]=plan.src;await Q(S.sb.from('settings').upsert([{key:'round_sync',value:m}]));S.settings.round_sync=m;
  return r}
/* keep the rounds in step with their Google Sheets on their own: every few minutes while an admin has the system open,
   when the Rounds page opens, and right before an Excel export. New "Round N" tabs in a linked sheet become rounds by themselves. Never deletes. */
/* course sheets laid out Name | Number | Agent | Method | Deposit | Full amount | Payment | Where | Mail | – | Comment (editing, graphic…):
   people whose "where" says "round shahr …" belong to the next round; yellow = deferred in, red = withdrawn */
const arDig=s=>String(s??'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const GSYNC_COL={'FFFF00':'Deferred in','00FFFF':'Deferred in','FF0000':'Withdrawn','FF9900':'Deferred out','38761D':'Later start'};
function gLoc(w){const s=clean(w)||'';const later=/shahr|شهر/i.test(s);const loc=/mohand|مهندس/i.test(s)?'Mohandsin':/online|اون\s*لاين|أون\s*لاين/i.test(s)?'online':(later?null:(s||null));return {later,loc}}
function readGraphicTab(wb,tab){const ws=wb.Sheets[tab];if(!ws||!ws['!ref'])return [];const R=XLSX.utils.decode_range(ws['!ref']);const out=[];
  for(let r=R.s.r;r<=R.e.r;r++){const raw=[];for(let c=0;c<=Math.min(R.e.c,15);c++){const x=ws[XLSX.utils.encode_cell({r,c})];raw.push(x?arDig(cellTxt(x)):'')}
    const c=i=>clean(raw[i])||null;let ph=digits(raw[1]||'');if(!ph)continue;if(ph.length===10&&/^1/.test(ph))ph='0'+ph;
    const col=i=>{const x=ws[XLSX.utils.encode_cell({r,c:i})];return x&&x.s&&x.s.fgColor&&x.s.fgColor.rgb?String(x.s.fgColor.rgb).slice(-6).toUpperCase():''};
    const k=[0,1].map(col).find(x=>GSYNC_COL[x]);const dep=String(c(4)||'').replace(/[^\d.]/g,'');const g=gLoc(raw[7]);
    const notes=[c(10),...raw.slice(11).map(clean).filter(Boolean),g.later?c(7):null].filter(Boolean).join(' / ')||null;
    out.push({name:c(0),phone:ph,agent:c(2),received_on:c(3),deposit:dep===''?null:+dep,plan:[c(6),c(5)].filter(Boolean).join(' ')||null,location:g.loc,email:c(8),notes,status:GSYNC_COL[k]||'Active',booked_on:null,ref:null,show_date:null,cell_colors:null,_later:g.later})}
  return out}
async function syncGraphic(rid,src,roundName){const wb=await fetchSheetBook(src.url);if(!wb.Sheets[src.tab])return null;const rows=readGraphicTab(wb,src.tab);
  const next=src.next||roundName.replace(/(\d+)(?!.*\d)/,n=>String(+n+1));
  const g1=await rqMoved(roundName),g2=await rqMoved(next);
  const parts=[[roundName,rows.filter(e=>!e._later&&!g1.has(digits(e.phone)))],[next,rows.filter(e=>e._later&&!g2.has(digits(e.phone)))]];parts.forEach(([,rs])=>rs.forEach((e,i)=>{e.sort=i+1;delete e._later}));
  const rids={[roundName]:rid};let r2=await Q(S.sb.from('rounds').select('id').eq('name',next).maybeSingle());
  if(!r2&&parts[1][1].length){r2=await ensureRound(next,'Cairo');const cur=(await Q(S.sb.from('rounds').select('course').eq('id',rid).single())).course;if(cur)await Q(S.sb.from('rounds').update({course:cur}).eq('id',r2.id))}
  if(r2)rids[next]=r2.id;
  /* someone moved between this round and the next in the sheet: move their row instead of adding a second one */
  if(r2)for(const [rn,rs] of parts){const other=rn===roundName?next:roundName;const theirs=await all(()=>S.sb.from('round_entries').select('id,phone').eq('round_id',rids[other]));
    const mine=new Set((await all(()=>S.sb.from('round_entries').select('phone').eq('round_id',rids[rn]))).map(x=>digits(x.phone)));const stay=new Set(parts.find(p=>p[0]===other)[1].map(e=>digits(e.phone)));
    for(const e of rs){const k=digits(e.phone);if(mine.has(k)||stay.has(k))continue;const h=theirs.find(x=>digits(x.phone)===k);if(h){await Q(S.sb.from('round_entries').update({round_id:rids[rn],group_id:null}).eq('id',h.id));mine.add(k)}}}
  let add=0,upd=0;for(const [rn,rs] of parts){if(!rs.length)continue;const plan=await planSync(rn,rs);if(!plan.round)continue;const r=plan.round;
    const ins=plan.add.map(e=>({...e,group_id:matchGroup(r.name,e.location),round_id:r.id,source:'sync',updated_by:S.me.id}));if(ins.length)await Q(S.sb.from('round_entries').insert(ins));
    for(const u of plan.upd)await Q(S.sb.from('round_entries').update({...u.patch,source:'sync',updated_by:S.me.id}).eq('id',u.h.id));add+=plan.add.length;upd+=plan.upd.length}
  return {add,upd}}
async function syncOneRound(rid,src,roundName){const wb=await fetchSheetBook(src.url);if(!wb.Sheets[src.tab])return null;const gone=await rqMoved(roundName);const rows=readSyncTab(wb,src.tab).filter(e=>!gone.has(digits(e.phone)));
  const locs=new Set(rows.map(e=>locKey(e.location)).filter(Boolean));const groups=wb.SheetNames.filter(n=>n!==src.tab&&locs.has(locKey(n)));const bars=readGroupTabs(wb,groups,rows);
  const plan=await planSync(roundName,rows);plan.src={url:src.url,tab:src.tab,groups,bars};const old=setting('round_sync',{})[rid];
  if(!plan.add.length&&!plan.upd.length&&old&&canon({g:old.groups,b:old.bars})===canon({g:groups,b:bars}))return {add:0,upd:0};
  await applySync(roundName,'Cairo',plan);return {add:plan.add.length,upd:plan.upd.length}}
const APP_VER=97;
/* last sync time shared by every open tab and reload in this browser, so the sheets are read once every few minutes, not once per tab */
function lsSyncAt(){try{return +localStorage.getItem('sd_sync_at')||0}catch(_){return 0}}
async function autoSyncRounds(force){if(!S.me||!isAdmin()||S._asBusy)return;
  /* an older copy of the app left open in another tab reloads itself instead of syncing with old rules */
  try{const v=await Q(S.sb.from('settings').select('value').eq('key','app_version').maybeSingle());const want=v?+v.value:0;if(want>APP_VER){location.reload();return}if(want<APP_VER)await Q(S.sb.from('settings').upsert([{key:'app_version',value:APP_VER}]))}catch(e){}
  try{const f=await Q(S.sb.from('settings').select('value').eq('key','round_sync').maybeSingle());if(f&&f.value)S.settings.round_sync=f.value}catch(e){}if(!force&&Date.now()-Math.max(S._asLast||0,lsSyncAt())<4*60e3)return;
  try{const n=await applyRequests();if(n&&S.view==='requests'&&!S.modal)loadView()}catch(e){console.warn('requests',e)}
  /* once everything lives in the system, the Google Sheets are not read any more */
  if(setting('sheets_off',false)===true)return;
  /* the sheets are no longer read in the background every few minutes: only when the Rounds page is opened,
     before a round export, or from "Sync from Google Sheet". The timer above still applies the mentors' requests. */
  if(!force)return;
  const m=setting('round_sync',{})||{};if(!Object.keys(m).length)return;S._asBusy=true;let add=0,upd=0,made=[];
  try{delete S._books;const rounds=await Q(S.sb.from('rounds').select('id,name,course,region'));const byId=Object.fromEntries(rounds.map(r=>[r.id,r]));
    for(const [rid,src] of Object.entries(m)){const r=byId[rid];if(!r||!src||!src.url)continue;try{const x=src.layout==='graphic'?await syncGraphic(rid,src,r.name):src.layout==='pr'?await syncPr(rid,src,r.name):await syncOneRound(rid,src,r.name);if(x){add+=x.add;upd+=x.upd}}catch(e){console.warn('round sync',r.name,e)}}
    /* new round tabs ("Round 44") in a sheet we already follow */
    const urls=[...new Set(Object.values(m).filter(x=>x&&!x.layout).map(x=>x&&x.url).filter(Boolean))];
    for(const url of urls){try{const wb=await fetchSheetBook(url);const tabs=new Set(Object.values(setting('round_sync',{})).filter(x=>x&&x.url===url).map(x=>x.tab));
      const sib=rounds.find(r=>m[r.id]&&m[r.id].url===url&&r.course);
      for(const t of wb.SheetNames.filter(n=>/^round\s*\d+$/i.test(n.trim())&&!tabs.has(n))){if(rounds.some(r=>locKey(r.name)===locKey(t)&&m[r.id]))continue;
        const r=await ensureRound(t.trim(),'Cairo');if(sib&&!r.course)await Q(S.sb.from('rounds').update({course:sib.course}).eq('id',r.id));const x=await syncOneRound(r.id,{url,tab:t},r.name);made.push(t);if(x)add+=x.add}}catch(e){console.warn('round discover',e)}}
    if(add||upd||made.length){if(made.length||add)toast(`Rounds updated from Google Sheets: ${add} new${upd?', '+upd+' updated':''}${made.length?' · new round '+made.join(', '):''}`);if(S.view==='rounds'&&!S.modal)loadView()}}
  finally{S._asLast=Date.now();try{localStorage.setItem('sd_sync_at',String(S._asLast))}catch(_){}S._asBusy=false}}
function syncModal(){const D=S.d.rounds;const cur=S.rd.round?D.rounds.find(x=>x.id===S.rd.round):null;const src=cur?(setting('round_sync',{})[cur.id]||{}):{};
  S.modal={type:'rsync'};
  openModal(`${mhead('Sync from the Google Sheet')}<div class="mb">
   <div class="note">Reads the sheet only — nothing in Google Sheets changes. Row colours become the status (blue = deferred in, orange = deferred out, red = withdrawn, dark green = later start). Changed rows are updated, new rows are added, and nothing is deleted.</div>
   <div class="row"><div class="field" style="flex:2"><label for="sy-url">Link to the sheet <i>*</i></label><input class="inp" id="sy-url" value="${esc(src.url||'')}" placeholder="https://docs.google.com/spreadsheets/d/…"></div><button class="btn" data-act="sy-load" style="align-self:flex-end">Load tabs</button></div>
   <div class="row"><div class="field"><label for="sy-tab">Tab</label><select class="inp" id="sy-tab">${src.tab?`<option>${esc(src.tab)}</option>`:'<option value="">— Load the tabs first —</option>'}</select></div>
    <div class="field"><label for="sy-round">Into round</label><input class="inp" id="sy-round" list="sy-rounds" value="${esc(cur?cur.name:'')}"><datalist id="sy-rounds">${D.rounds.map(r=>`<option value="${esc(r.name)}">`).join('')}</datalist></div></div>
   <div id="sy-out"></div></div>
   <div class="mf"><button class="btn" data-act="sy-prev">Preview</button><button class="btn pri" data-act="sy-go" disabled>Apply</button><button class="btn" data-act="close">Close</button></div>`,true)}
async function syncAct(act){const url=$('#sy-url').value.trim(),out=$('#sy-out');
  try{if(act==='sy-load'){out.innerHTML='<div class="empty"><span class="spin"></span> Reading the sheet…</div>';const wb=await fetchSheetBook(url);const cur=$('#sy-tab').value;
      $('#sy-tab').innerHTML=wb.SheetNames.map(n=>`<option ${n===cur||n===$('#sy-round').value?'selected':''}>${esc(n)}</option>`).join('');out.innerHTML='';return}
    const tab=$('#sy-tab').value,rn=$('#sy-round').value.trim();if(!url||!tab||!rn){toast('Add the link, the tab and the round');return}
    if(act==='sy-prev'){out.innerHTML='<div class="empty"><span class="spin"></span> Comparing…</div>';const wb=await fetchSheetBook(url);const rows=readSyncTab(wb,tab);const locs=new Set(rows.map(e=>locKey(e.location)).filter(Boolean));const groups=wb.SheetNames.filter(n=>n!==tab&&locs.has(locKey(n)));const bars=readGroupTabs(wb,groups,rows);const plan=await planSync(rn,rows);plan.src={url,tab,groups,bars};S._sync={rn,plan};
      const st={};rows.forEach(e=>st[e.status]=(st[e.status]||0)+1);
      out.innerHTML=`<div class="card" style="background:var(--bg)"><b>${rows.length}</b> rows in the tab (${Object.entries(st).map(([k,v])=>esc(k)+' '+v).join(' · ')})<br>
       <b>${plan.add.length}</b> new · <b>${plan.upd.length}</b> to update · ${plan.same.length} unchanged · ${plan.extra.length} only in the system (kept)
       ${plan.add.length?`<div class="hint" style="margin-top:6px">New: ${plan.add.slice(0,40).map(e=>esc(e.name||e.phone)).join('، ')}${plan.add.length>40?' …':''}</div>`:''}
       ${plan.upd.length?`<div class="hint" style="margin-top:6px">Updated: ${plan.upd.slice(0,40).map(u=>esc(u.h.name||u.h.phone)+' ('+Object.keys(u.patch).filter(k=>k!=='group_id'&&k!=='sort').join(', ')+')').filter(x=>!/\(\)$/.test(x)).join('، ')}</div>`:''}
       ${plan.extra.length?`<div class="hint" style="margin-top:6px">Only in the system: ${plan.extra.slice(0,40).map(e=>esc(e.name||e.phone)).join('، ')}</div>`:''}</div>`;
      $('[data-act="sy-go"]').disabled=false;return}
    if(act==='sy-go'){const P=S._sync;if(!P||P.rn!==rn){toast('Preview first');return}$('[data-act="sy-go"]').disabled=true;out.insertAdjacentHTML('beforeend','<div class="empty"><span class="spin"></span> Saving…</div>');
      const r=await applySync(rn,'Cairo',P.plan);S._sync=null;delete S._books;out.innerHTML=`<div class="note good">Done: ${P.plan.add.length} added, ${P.plan.upd.length} updated in ${esc(r.name)}.</div>`;loadView()}}
  catch(e){console.error(e);out.innerHTML=`<div class="note bad">${esc(errMsg(e))}</div>`}}
/* --- import from Google Sheets (reads only; nothing is changed in the sheet) --- */
function parseCSV(t){const rows=[];let row=[],f='',q=false;for(let i=0;i<t.length;i++){const c=t[i];
  if(q){if(c==='"'){if(t[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
  else if(c==='"')q=true;else if(c===','){row.push(f);f=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&t[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}else f+=c}
  if(f!==''||row.length){row.push(f);rows.push(row)}return rows}
const clean=s=>String(s??'').replace(/[‎‏‪-‮]/g,'').replace(/\s+/g,' ').trim();
function sheetLayout(rows){const data=rows.filter(r=>r.some(c=>clean(c)));const sample=data.slice(0,25);
  const isPhone=s=>digits(s).length>=9;const ph3=sample.filter(r=>isPhone(r[3])).length,ph1=sample.filter(r=>isPhone(r[1])).length;
  if(ph3>=ph1)return 'std';const num2=sample.filter(r=>/^\d+$/.test(clean(r[2]))).length;return num2>sample.length/2?'virtual':'ads'}
function rowToEntry(r,layout){const c=i=>clean(r[i]);let e;
  if(layout==='std')e={booked_on:c(0),ref:c(1),name:c(2),phone:c(3),deposit:c(4),received_on:c(5),agent:c(6),location:c(7),plan:c(8),notes:c(9),email:c(10),extra:r.slice(11).map(clean).filter(Boolean).join(' / ')};
  else if(layout==='virtual')e={name:c(0),phone:c(1),deposit:c(2),agent:c(3),location:c(4),plan:c(5),notes:c(6),extra:r.slice(7).map(clean).filter(Boolean).join(' / ')};
  else e={name:c(0),phone:c(1),agent:c(2),received_on:c(3),deposit:c(4),plan:c(5),notes:c(6),email:c(7),extra:r.slice(8).map(clean).filter(Boolean).join(' / ')};
  if(!e.name&&!digits(e.phone))return null;
  if(e.extra)e.notes=[e.notes,e.extra].filter(Boolean).join(' / ');delete e.extra;
  const dep=String(e.deposit||'').replace(/[^\d.]/g,'');e.deposit=dep===''?null:+dep;
  if(digits(e.phone).length===10&&/^1/.test(digits(e.phone))&&!/^0/.test(e.phone))e.phone='0'+e.phone;
  Object.keys(e).forEach(k=>{if(e[k]==='')e[k]=null});return e}
function guessStatus(notes){const n=String(notes||'');if(/سحب/.test(n))return 'Withdrawn';if(/تأجيل ل|تاجيل ل|لراوند/.test(n))return 'Deferred out';if(/من راوند|مأجل|مؤجل/.test(n))return 'Deferred in';return 'Active'}
async function fetchSheetTab(url){const id=(String(url).match(/\/d\/([\w-]+)/)||[])[1];const gid=(String(url).match(/[#&?]gid=(\d+)/)||[])[1]||'0';
  if(!id)throw new Error('That does not look like a Google Sheets link');
  const r=await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=${gid}`);if(!r.ok)throw new Error('Could not open the sheet. Make sure "Anyone with the link" can view it.');
  const t=await r.text();if(/^\s*<!DOCTYPE|<html/i.test(t.slice(0,200)))throw new Error('Could not read the sheet. Make sure "Anyone with the link" can view it.');return parseCSV(t)}
async function ensureRound(name,region){name=name.trim();let r=(await Q(S.sb.from('rounds').select('*').eq('name',name).maybeSingle()));
  if(!r)r=await Q(S.sb.from('rounds').insert({name,region:region||'Cairo'}).select('*').single());return r}
/* a student deferred to another round lives only there: drop the "Deferred out" copy, keeping its notes on the remaining row */
async function dedupeDeferred(){const ents=await all(()=>S.sb.from('round_entries').select('id,round_id,phone,status,notes,source'));const by={};let n=0;
  ents.forEach(e=>{const k=digits(e.phone);if(k.length>=8)(by[k]=by[k]||[]).push(e)});
  for(const a of Object.values(by)){const outs=a.filter(x=>x.status==='Deferred out'&&x.source!=='sync'),keep=a.find(x=>x.status!=='Deferred out');if(!outs.length||!keep)continue;
    let notes=keep.notes||'';outs.forEach(o=>{if(o.notes&&!notes.includes(o.notes.split(' / ')[0]))notes=[o.notes,notes].filter(Boolean).join(' / ')});
    if(notes!==(keep.notes||''))await Q(S.sb.from('round_entries').update({notes}).eq('id',keep.id));await Q(S.sb.from('round_entries').delete().in('id',outs.map(o=>o.id)));n+=outs.length}
  return n}
async function importRows(roundName,region,rows,opts={}){
  const layout=opts.layout||sheetLayout(rows);const r=await ensureRound(roundName,region);
  const have=await all(()=>S.sb.from('round_entries').select('id,phone,name,location,booked_on').eq('round_id',r.id));
  const byKey=new Map(have.map(x=>[digits(x.phone)||('n:'+x.name),x]));const out=[];const fill=[];let skip=0;
  /* the sheet writes the date only on the first booking of each day: rows under it with no date belong to that same day, until the next date. A blank row (the gap before the withdrawn block) ends the run */
  let day=null;
  rows.forEach(raw=>{if(!raw.some(c=>clean(c))){day=null;return}const e=rowToEntry(raw,layout);if(!e)return;if(layout==='std'){if(e.booked_on)day=e.booked_on;else if(day)e.booked_on=day}
    const k=digits(e.phone)||('n:'+e.name);const h=byKey.get(k);
    if(h){skip++;const loc=locKey(e.location)||opts.fillLocation;let ch=false;if(!h.location&&loc){h.location=loc;ch=true}if(!h.booked_on&&e.booked_on){h.booked_on=e.booked_on;ch=true}if(ch&&h.id&&!fill.includes(h))fill.push(h);return}
    if(!e.location&&opts.fillLocation)e.location=opts.fillLocation;e.location=e.location?locKey(e.location):null;
    e.status=(opts.statusMap&&opts.statusMap[digits(e.phone)])||guessStatus(e.notes);const row={...e,group_id:matchGroup(r.name,e.location),round_id:r.id,source:'sheet',sort:have.length+out.length+1,updated_by:S.me.id};out.push(row);byKey.set(k,row)});
  for(let i=0;i<out.length;i+=200)await Q(S.sb.from('round_entries').insert(out.slice(i,i+200)));
  for(const h of fill)await Q(S.sb.from('round_entries').update({location:h.location,booked_on:h.booked_on||null}).eq('id',h.id));
  await dedupeDeferred();
  return {round:r,added:out.length,skipped:skip,layout}}
function importModal(){
  S.modal={type:'rimport'};const D=S.d.rounds;
  openModal(`${mhead('Import a round from Google Sheets')}<div class="mb">
   <div class="note">This only reads the sheet. Nothing in the Google Sheet is changed. People already in the round (same mobile) are skipped, so you can import again safely.</div>
   <div class="field"><label for="im-url">Link to the tab <i>*</i></label><input class="inp" id="im-url" placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=…" value="${esc(setting('rounds_sheet_url','')||'')}"><div class="hint">Open the tab in Google Sheets and copy the address bar, so the link ends with #gid=… . The sheet must be shared as "Anyone with the link can view".</div></div>
   <div class="row"><div class="field"><label for="im-round">Into round <i>*</i></label><input class="inp" id="im-round" list="im-rounds" placeholder="Round 42"><datalist id="im-rounds">${D.rounds.map(r=>`<option value="${esc(r.name)}">`).join('')}</datalist></div>
    <div class="field"><label for="im-region">Region (new round only)</label><select class="inp" id="im-region">${REGIONS.map(g=>`<option>${g}</option>`).join('')}</select></div></div>
   <div class="field"><label for="im-loc">If a row has no group, put it in (optional)</label><input class="inp ar" dir="auto" id="im-loc" placeholder="for a location tab, for example: الدقى السبت الساعة ٢"></div>
   <div id="im-prev"></div>
  </div><div class="mf"><button class="btn pri" data-act="rd-import-go">Import</button><button class="btn" data-act="close">Cancel</button></div>`,true);
}

/* ================= team leader / admin reports ================= */
async function teamNumbers(d,ids){
  if(!ids.length)return [];
  const [ev,leads,res,pays,reps]=await Promise.all([
    all(()=>S.sb.from('lead_events').select('lead_id,by,type,status,data').in('by',ids).in('type',['call','reserved']).gte('at',startISO(d)).lt('at',endISO(d))),
    all(()=>S.sb.from('leads').select('agent_id').in('agent_id',ids).gte('assigned_at',startISO(d)).lt('assigned_at',endISO(d))),
    all(()=>S.sb.from('reservations').select('agent_id,status').in('agent_id',ids).eq('res_date',d)),
    all(()=>S.sb.from('reservation_payments').select('kind,amount,reservations!inner(agent_id)').eq('pay_date',d).in('reservations.agent_id',ids)),
    Q(S.sb.from('daily_reports').select('agent_id,created_at').in('agent_id',ids).eq('report_date',d))]);
  return ids.map(id=>{const calls=ev.filter(e=>e.by===id&&e.type==='call');const leadsCalled=new Set(calls.map(c=>c.lead_id));
    const money=pays.filter(p=>p.reservations&&p.reservations.agent_id===id).reduce((s,p)=>s+(p.kind==='refund'?-1:1)*(+p.amount||0),0);const rep=reps.find(r=>r.agent_id===id);
    return {id,name:pname(id),assigned:leads.filter(l=>l.agent_id===id).length,calls:calls.length,people:leadsCalled.size,reached:calls.filter(c=>!NO_REACH.includes(c.status)).length,
      qualified:calls.filter(c=>c.data&&c.data.qualified===true).length,reservations:res.filter(r=>r.agent_id===id&&r.status!=='Cancelled').length,collected:money,report:rep?fmtTime(rep.created_at):'',late:rep?repLate(d,rep.created_at):false}})}
function teamTable(team){
  if(!team||!team.length)return '<div class="hint">No team members.</div>';
  const t={assigned:0,calls:0,people:0,reached:0,qualified:0,reservations:0,collected:0};team.forEach(r=>Object.keys(t).forEach(k=>t[k]+=r[k]||0));
  return `<div class="tbl-wrap"><table class="cards"><thead><tr><th>Agent</th><th>Leads given</th><th>Calls</th><th>People called</th><th>Reached</th><th>Qualified</th><th>Reservations</th><th>Collected</th><th>Daily report</th></tr></thead><tbody>
   ${team.map(r=>`<tr><td data-l="Agent"><b class="ar">${esc(r.name)}</b></td><td class="n" data-l="Leads given">${r.assigned}</td><td class="n" data-l="Calls">${r.calls}</td><td class="n" data-l="People called">${r.people}</td><td class="n" data-l="Reached">${r.reached}</td><td class="n" data-l="Qualified">${r.qualified}</td><td class="n" data-l="Reservations"><b>${r.reservations}</b></td><td class="n" data-l="Collected">${egp(r.collected)}</td><td data-l="Daily report">${r.report?(r.late?`<span class="pill red">Late · ${esc(r.report)}</span>`:`<span class="pill green">Added ${esc(r.report)}</span>`):'<span class="pill red">Not added</span>'}</td></tr>`).join('')}
   <tr style="font-weight:700"><td>Team total</td><td class="n">${t.assigned}</td><td class="n">${t.calls}</td><td class="n">${t.people}</td><td class="n">${t.reached}</td><td class="n">${t.qualified}</td><td class="n">${t.reservations}</td><td class="n">${egp(t.collected)}</td><td>${team.filter(r=>r.report).length} of ${team.length}</td></tr></tbody></table></div>`}
async function loadMgrReports(){
  const d=S.rf.mdate||'';let q=S.sb.from('manager_reports').select('*').order('report_date',{ascending:false}).order('created_at',{ascending:false}).limit(120);
  if(!isAdmin())q=q.eq('author_id',S.me.id);else if(d)q=q.eq('report_date',d);
  return await Q(q)}
function mgrReportsHtml(rows){
  const btn=`<button class="btn pri" data-act="mr-new">+ Write my report</button>`;
  return `<div class="row"><div class="hint" style="flex:1">${isAdmin()?'Team leaders\' reports (and your own). Each one keeps the team\'s numbers for that day.':'Your report for the day: what you did, what your team did, and the plan for tomorrow. The team\'s numbers are filled in for you.'}</div>
   ${isAdmin()?`<input type="date" class="inp" data-ch="mr-date" value="${esc(S.rf.mdate||'')}" max="${today()}" style="max-width:180px" aria-label="Day">`:''}${btn}</div>
  <div class="tbl-wrap"><table class="cards"><thead><tr><th>Day</th>${isAdmin()?'<th>By</th>':''}<th>Team reservations</th><th>Team calls</th><th>Collected</th><th>Daily reports in</th><th>Added</th></tr></thead><tbody>
  ${(rows||[]).map(r=>{const t=r.team||[];const s=k=>t.reduce((a,x)=>a+(+x[k]||0),0);return `<tr class="click" data-act="mr-open" data-id="${r.id}"><td data-l="Day"><b>${fmtDay(r.report_date)}</b></td>${isAdmin()?`<td data-l="By" class="ar">${esc(pname(r.author_id))} <span class="hint">${ROLES[S.profiles[r.author_id]?.role]||''}</span></td>`:''}<td class="n" data-l="Team reservations"><b>${s('reservations')}</b></td><td class="n" data-l="Team calls">${s('calls')}</td><td class="n" data-l="Collected">${egp(s('collected'))}</td><td class="n" data-l="Daily reports in">${t.filter(x=>x.report).length} of ${t.length}</td><td data-l="Added">${fmtWhen(r.created_at)}</td></tr>`}).join('')||`<tr><td colspan="${isAdmin()?7:6}" class="empty">No reports yet. Click "+ Write my report".</td></tr>`}
  </tbody></table></div>`}
async function mgrReportModal(id){
  let r=null;if(id){r=(S.d.reports.mgr||[]).find(x=>x.id===+id);}
  const mine=!r||r.author_id===S.me.id;const d=r?r.report_date:repDay(); // after midnight (before 6 AM) the report is still for yesterday
  S.modal={type:'mrep',id:r?r.id:null,date:d,team:r?r.team:null};
  const body=team=>`${mine?`<div class="row"><div class="field" style="max-width:220px"><label for="mr-d">Report date</label><input type="date" class="inp" id="mr-d" data-ch="mr-d" value="${esc(d)}" max="${repDay()}" ${r?'disabled':''}></div><div class="sp"></div>${r?'':'<button class="btn sm" data-act="mr-refresh">Refresh numbers</button>'}</div>`:`<div class="hint">By <b class="ar">${esc(pname(r.author_id))}</b> · ${fmtDay(r.report_date)} · added ${fmtWhen(r.created_at)}</div>`}
   <div><h3 style="margin-bottom:6px">${isAdmin()&&mine?'Whole team':'My team'} on ${fmtDay(S.modal.date)}</h3><div id="mr-team">${team?teamTable(team):'<div class="empty"><span class="spin"></span> Counting the team\'s work…</div>'}</div></div>
   ${mine?`<div class="field"><label for="mr-done">What I did today <i>*</i></label><textarea class="inp ar" dir="auto" id="mr-done" rows="4">${esc(r?.done_today||'')}</textarea></div>
    <div class="field"><label for="mr-notes">Team: highlights, problems, who needs help</label><textarea class="inp ar" dir="auto" id="mr-notes" rows="4">${esc(r?.team_notes||'')}</textarea></div>
    <div class="field"><label for="mr-tom">Plan for tomorrow</label><textarea class="inp ar" dir="auto" id="mr-tom" rows="3">${esc(r?.tomorrow||'')}</textarea></div>`:
   [['What I did today',r.done_today],['Team: highlights and problems',r.team_notes],['Plan for tomorrow',r.tomorrow]].map(([t,v])=>`<div><h3 style="margin-bottom:6px">${t}</h3><div class="ar" dir="auto" style="white-space:pre-wrap">${esc(v||'—')}</div></div>`).join('')}`;
  const foot=mine?`<button class="btn pri" data-act="mr-save">Save report</button><button class="btn" data-act="close">Cancel</button>`:`<button class="btn" data-act="close">Close</button>`;
  openModal(`${mhead(r?(mine?'Edit my report · ':'Report · ')+fmtDay(r.report_date):'My daily report')}<div class="mb">${body(r?r.team:null)}</div><div class="mf">${foot}</div>`,true);
  if(!r)await mrRefresh();
}
async function mrRefresh(){const m=S.modal;if(!m||m.type!=='mrep')return;const d=$('#mr-d')?.value||m.date;m.date=d;const box=$('#mr-team');if(box)box.innerHTML='<div class="empty"><span class="spin"></span> Counting the team\'s work…</div>';
  try{const ids=myAgents().map(a=>a.id);m.team=await teamNumbers(d,ids);if(S.modal===m&&$('#mr-team'))$('#mr-team').innerHTML=teamTable(m.team);const h=$('.modal h3');if(h)h.textContent=(isAdmin()?'Whole team':'My team')+' on '+fmtDay(d)}catch(e){console.error(e);if($('#mr-team'))$('#mr-team').innerHTML=`<div class="note bad">${esc(errMsg(e))}</div>`}}
async function saveMgrReport(){const m=S.modal;const done=$('#mr-done').value.trim();if(!done){toast('Write what you did today');return}
  if(!m.team){toast('Wait for the team numbers to load');return}
  const row={author_id:S.me.id,report_date:m.date,team:m.team,done_today:done,team_notes:$('#mr-notes').value.trim()||null,tomorrow:$('#mr-tom').value.trim()||null,updated_at:nowISO()};
  if(!m.id){const ex=await Q(S.sb.from('manager_reports').select('id').eq('author_id',S.me.id).eq('report_date',m.date).maybeSingle()).catch(()=>null);if(ex&&ex.id){toast('You already have a report for that day. Open it from the list to edit it.');return}}
  if(await guard(()=>m.id?Q(S.sb.from('manager_reports').update(row).eq('id',m.id)):Q(S.sb.from('manager_reports').insert(row)),'Report saved ✓')){closeModal();loadView()}}

async function roundsClick(act,a,id){
  if(act==='rd-att'){S.rd.att=a.dataset.k;if(S.rd.st&&!(ATT[S.rd.att]||ATT.all)({status:S.rd.st}))S.rd.st='';render();return}
  if(act==='rd-ag'){S.rd.ag=S.rd.ag===a.dataset.k?'':a.dataset.k;render();return}
  if(act==='rd-sum'){S.rd.sum=a.dataset.k;render();return}
  if(act==='rd-clear'){S.rd.ag='';S.rd.st='';S.rd.q='';render();return}
  const D=S.d.rounds;
  if(act==='rd-region'){S.rd.region=a.dataset.k;render()}
  else if(act==='rd-course'){S.rd.course=a.dataset.k;render()}
  else if(act==='rd-open'){S.rd={...S.rd,round:+id,tab:'all',q:'',st:''};loadView()}
  else if(act==='rd-back'){S.rd.round=null;loadView()}
  else if(act==='rd-tab'){S.rd.tab=a.dataset.k;render()}
  else if(act==='rd-new')roundModal(null);
  else if(act==='rd-edit-round')roundModal(+id);
  else if(act==='rd-save-round'){const name=$('#ro-name').value.trim();if(!name){toast('Give the round a name');return}
    const v={name,region:$('#ro-region').value,course:$('#ro-course').value||null,status:$('#ro-status').value,notes:$('#ro-notes').value.trim()||null};const mid=S.modal.id;
    if(await guard(()=>mid?Q(S.sb.from('rounds').update(v).eq('id',mid)):Q(S.sb.from('rounds').insert(v)),'Round saved ✓')){closeModal();loadView()}}
  else if(act==='rd-del-round'){const c=(await S.sb.from('round_entries').select('id',{count:'exact',head:true}).eq('round_id',+id)).count||0;
    if(c){toast(`This round still has ${c} rows. Move or delete them first — a round with rows can't be deleted, so no data is lost by mistake.`);return}
    if(a.dataset.sure!=='1'){a.dataset.sure='1';a.textContent='Click again to delete this empty round';return}
    if(await guard(()=>Q(S.sb.from('rounds').delete().eq('id',+id)),'Round deleted')){closeModal();S.rd.round=null;loadView()}}
  else if(act==='rd-entry')entryModal(+id);
  else if(act==='rd-add')entryModal(null);
  else if(act==='rd-save-entry'){const v=readEntry();const mid=S.modal.id;if(!mid&&!v.name&&!v.phone){toast('Add at least a name or a mobile');return}
    const before=mid?D.ents.find(x=>x.id===mid):null;
    if(await guard(()=>mid?Q(S.sb.from('round_entries').update(v).eq('id',mid)):Q(S.sb.from('round_entries').insert({...v,round_id:S.rd.round,source:'manual',sort:D.ents.length+1})),'Saved ✓')){
      if(before&&before.reservation_id)await entryToReservation(before,v,mid);closeModal();loadView()}}
  else if(act==='rd-del-entry'){if(a.dataset.sure!=='1'){a.dataset.sure='1';a.textContent='Click again to delete';return}
    if(await guard(()=>Q(S.sb.from('round_entries').delete().eq('id',+id)),'Row deleted')){closeModal();loadView()}}
  else if(act==='rd-defer'){const to=+$('#re-to').value;if(!to){toast('Pick the round to defer to');return}const e=D.ents.find(x=>x.id===+id);const from=D.rounds.find(r=>r.id===S.rd.round),tgt=D.rounds.find(r=>r.id===to);
    /* one person = one row: the student moves to the new round with all their details, and leaves this one */
    if(await guard(()=>Q(S.sb.from('round_entries').update({round_id:to,status:'Deferred in',group_id:null,location:null,notes:[e.notes,'تأجيل من '+from.name].filter(Boolean).join(' / '),updated_at:nowISO(),updated_by:S.me.id}).eq('id',e.id)),'Moved to '+tgt.name+' ✓')){closeModal();loadView()}}
  else if(act==='rd-pay-save'){a.disabled=true;await saveRoundPay(+id);a.disabled=false}
  else if(act==='rd-xlsx')exportRoundXlsx().catch(e=>toast(errMsg(e)));
  else if(act==='rd-sync')syncModal();
  else if(['sy-load','sy-prev','sy-go'].includes(act))syncAct(act);
  else if(act==='rd-log')roundLogModal();
  else if(act==='rd-import')importModal();
  else if(act==='rd-import-go'){const url=$('#im-url').value.trim(),rn=$('#im-round').value.trim();if(!url||!rn){toast('Add the link and the round');return}
    a.disabled=true;$('#im-prev').innerHTML='<div class="empty"><span class="spin"></span> Reading the sheet…</div>';
    try{const rows=await fetchSheetTab(url);const res=await importRows(rn,$('#im-region').value,rows,{fillLocation:locKey($('#im-loc').value)||null});
      $('#im-prev').innerHTML=`<div class="note good">Added ${res.added} student${res.added===1?'':'s'} to ${esc(res.round.name)}. Skipped ${res.skipped} already there.</div>`;a.textContent='Import again';a.disabled=false;loadView()}
    catch(e){console.error(e);$('#im-prev').innerHTML=`<div class="note bad">${esc(errMsg(e))}</div>`;a.disabled=false}}
  // manager reports
  else if(act==='mr-new')mgrReportModal(null);
  else if(act==='mr-open')mgrReportModal(id);
  else if(act==='mr-refresh')mrRefresh();
  else if(act==='mr-save')saveMgrReport();
}

/* ================= team & accounts ================= */
async function loadTeam(){await loadRef()}
function teamView(){
  const list=Object.values(S.profiles).sort((a,b)=>(b.active-a.active)||a.role.localeCompare(b.role)||a.name.localeCompare(b.name));
  return `<div class="head"><div><h1>Team & Accounts</h1><div class="sub">Create an account for each person with their own email and password. Send them the link with their login. Deactivate an account the day they leave.</div></div><div class="sp"></div><button class="btn" data-act="copy-link">Copy system link</button><button class="btn" data-act="bulk-new">Create sales team accounts</button><button class="btn pri" data-act="st-new">+ New account</button></div>
  <div class="tbl-wrap"><table class="cards"><thead><tr><th>Name</th><th>Email</th><th>Mobile</th><th>Role</th><th>Team leader</th><th>Start date</th><th>End date</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map(p=>`<tr><td data-l="Name"><b class="ar">${esc(p.name)}</b>${p.intern?' <span class="pill accent">Intern</span>':''}</td><td data-l="Email">${esc(p.email||'—')}</td><td data-l="Mobile" class="num">${esc(p.phone||'—')}</td><td data-l="Role">${ROLES[p.role]}</td><td data-l="Team leader" class="ar">${p.tl_id?esc(pname(p.tl_id)):'—'}</td>
   <td data-l="Start date" class="num">${fmtDay(p.start_date)}</td><td data-l="End date" class="num">${p.end_date?fmtDay(p.end_date):'—'}</td><td data-l="Status">${p.active?'<span class="pill green">Active</span>':'<span class="pill red">Deactivated</span>'}</td>
   <td><button class="btn sm" data-act="st-edit" data-id="${p.id}">Manage</button></td></tr>`).join('')}
  </tbody></table></div>`;
}
function staffModal(id){
  const p=id?S.profiles[id]:{role:'agent',active:true,start_date:today()};const tls=Object.values(S.profiles).filter(x=>(x.role==='tl'||x.role==='mentor_tl')&&x.active);const self=id===S.me.id;
  S.modal={type:'st',id,prefill:S.modal?.prefill};const pre=S.modal.prefill||{};
  openModal(`${mhead(id?'Manage <span class="ar">'+esc(p.name)+'</span>':'New account')}<div class="mb">
   <div class="row"><div class="field"><label for="s-name">Name <i>*</i></label><input class="inp ar" id="s-name" value="${esc(p.name||pre.name||'')}" autofocus></div><div class="field"><label for="s-phone">Mobile</label><input class="inp" id="s-phone" value="${esc(p.phone||pre.phone||'')}"></div></div>
   ${id?`<div class="field"><label>Email (login)</label><div>${esc(p.email||'—')}</div></div>`:`<div class="row"><div class="field"><label for="s-email">Email (login) <i>*</i></label><input class="inp" id="s-email" type="email"></div>
    <div class="field"><label for="s-pw">Password <i>*</i></label><div class="row" style="flex-wrap:nowrap"><input class="inp" id="s-pw" value="${genPassword()}" style="flex:1"><button class="btn sm" data-act="gen-pw" type="button">New</button></div></div></div>`}
   <div class="row"><div class="field"><label for="s-role">Role</label><select class="inp" id="s-role" ${self?'disabled':''}>${Object.entries(ROLES).filter(([k])=>['admin','tl','agent','ops'].includes(k)||p.role===k).map(([k,v])=>`<option value="${k}" ${p.role===k?'selected':''}>${v}</option>`).join('')}</select></div>
    <div class="field"><label for="s-tl">Team leader</label><select class="inp ar" id="s-tl"><option value="">—</option>${tls.filter(t=>t.id!==id&&(t.role==='tl'||p.tl_id===t.id)).map(t=>`<option value="${t.id}" ${p.tl_id===t.id?'selected':''}>${esc(t.name)}</option>`).join('')}</select><div class="hint">For an agent, pick their team leader.</div></div></div>
   <div class="row"><div class="field"><label for="s-start">Start date</label><input type="date" class="inp" id="s-start" value="${esc(p.start_date||today())}"></div>
    <div class="field"><label for="s-salary">Monthly salary (EGP, optional)</label><input type="number" min="0" class="inp num" id="s-salary" value="${esc(p.salary??'')}"></div></div>
   <div class="field"><label for="s-notes">Notes</label><input class="inp ar" dir="auto" id="s-notes" value="${esc(p.notes||'')}"></div>
   <label class="check"><input type="checkbox" id="s-rounds" ${p.rounds_access?'checked':''}><span>Can open the <b>Rounds</b> sheets <span class="hint">(admins and "Rounds (Operations)" accounts always can)</span></span></label>
   <input type="checkbox" id="s-calls" ${p.takes_calls?'checked':''} hidden>
   ${id&&!self?`<div class="card" style="background:var(--bg)"><h3 style="margin-bottom:8px">Access</h3>
    ${p.active?`<div class="row"><span>Account is <span class="pill green">Active</span> since ${fmtDay(p.start_date)}</span><div class="sp"></div><label class="hint" for="s-end">Last day</label><input type="date" class="inp" id="s-end" value="${today()}"><button class="btn bad sm" data-act="st-deactivate" data-id="${id}">Deactivate</button></div>`:
     `<div class="row"><span>Account is <span class="pill red">Deactivated</span> since ${fmtDay(p.end_date)}</span><div class="sp"></div><button class="btn good sm" data-act="st-activate" data-id="${id}">Reactivate</button></div>`}
    <div class="row" style="margin-top:10px"><label class="hint" for="s-newpw">New password</label><input class="inp" id="s-newpw" placeholder="8+ characters" style="flex:1"><button class="btn sm" data-act="st-setpw" data-id="${id}">Set password</button></div></div>`:''}
  </div><div class="mf"><button class="btn pri" data-act="st-save">${id?'Save':'Create account'}</button><button class="btn" data-act="close">Cancel</button></div>`);
}
const BULK_TEAM=[['Omnia Nasser','tl'],['Abdullah Alaa','agent'],['Yousef Salah','agent'],['Nour Abdelaziz','agent'],['Kholoud','agent'],['Mayada Mohamed','agent'],['Omar Zein','tl'],['Marwa Sabaai','agent'],['Omar Azzam','tl'],['Ehsan Ahmed','agent'],['Zeina Hesham','agent'],['Nada Mostafa','agent'],['Alaa Mahmoud','agent']];
function bulkPw(n,suf){return (n.trim().split(/\s+/)[0]||'').toLowerCase().replace(/[^a-z0-9]/g,'')+suf}
function bulkEmail(n){return n.toLowerCase().replace(/[^a-z0-9]/g,'')+'@adham.com'}
function bulkModal(){
  const have=new Set(Object.values(S.profiles).map(p=>(p.email||'').toLowerCase()));
  S.modal={type:'bulk'};
  openModal(`${mhead('Create sales team accounts')}<div class="mb">
   <p class="hint">One account per person: email = first name + father's name @adham.com. Fix any name before creating. Rows whose email already has an account are skipped.</p>
   <div class="tbl-wrap"><table><thead><tr><th></th><th>Name</th><th>Email (login)</th><th>Role</th></tr></thead><tbody>
   ${BULK_TEAM.map(([n,r],i)=>{const e=bulkEmail(n),ex=have.has(e);return `<tr><td><input type="checkbox" class="bk-on" data-i="${i}" ${ex?'disabled':'checked'}></td><td><input class="inp bk-name" data-i="${i}" value="${esc(n)}"></td><td><input class="inp bk-email" data-i="${i}" value="${esc(e)}">${ex?' <span class="pill">exists</span>':''}</td><td><select class="inp bk-role" data-i="${i}">${['agent','tl'].map(k=>`<option value="${k}" ${k===r?'selected':''}>${ROLES[k]}</option>`).join('')}</select></td></tr>`}).join('')}
   </tbody></table></div>
   <div class="row" style="margin-top:12px"><div class="field"><label for="bk-suf">Password = first name + these numbers</label><input class="inp" id="bk-suf" inputmode="numeric" autocomplete="off" placeholder="e.g. 1234"><div class="hint" id="bk-prev"></div></div>
    <div class="field"><label for="bk-pw">…or one password for everyone</label><input class="inp" id="bk-pw" autocomplete="off" placeholder="8+ characters"></div></div>
   <div class="hint">Everyone is asked to choose their own new password the first time they sign in.</div>
   <div id="bk-out"></div></div>
   <div class="mf"><button class="btn pri" data-act="bulk-go">Create accounts</button><button class="btn" data-act="close">Close</button></div>`,true);
  [...document.querySelectorAll('.bk-name')].forEach(el=>el.addEventListener('input',()=>{const m=$(`.bk-email[data-i="${el.dataset.i}"]`);if(m)m.value=bulkEmail(el.value)}));
  const prev=()=>{const suf=$('#bk-suf').value.trim(),n=$('.bk-name[data-i="1"]');$('#bk-prev').textContent=suf&&n?'Example: '+bulkPw(n.value,suf):''};$('#bk-suf').addEventListener('input',prev);
}
async function bulkCreate(){
  const suf=$('#bk-suf').value.trim(),one=$('#bk-pw').value.trim();
  if(!suf&&one.length<8){toast('Type the numbers for name+numbers, or one password of 8+ characters');return}
  const rows=[...document.querySelectorAll('.bk-on')].filter(c=>c.checked).map(c=>{const i=c.dataset.i;return {i,name:$(`.bk-name[data-i="${i}"]`).value.trim(),email:$(`.bk-email[data-i="${i}"]`).value.trim().toLowerCase(),role:$(`.bk-role[data-i="${i}"]`).value}}).filter(r=>r.name&&r.email);
  if(!rows.length){toast('Nothing selected');return}
  rows.forEach(r=>r.pw=suf?bulkPw(r.name,suf):one);
  const short=rows.filter(r=>r.pw.length<8);if(short.length){toast('Too short (8+ needed): '+short.map(r=>r.pw).join(', ')+' — use more numbers');return}
  const btn=$('[data-act="bulk-go"]');btn.disabled=true;const out=$('#bk-out');const ok=[],bad=[];
  for(const r of rows){
    out.innerHTML=`<p class="hint">Creating ${esc(r.name)}… (${ok.length+bad.length+1}/${rows.length})</p>`;
    try{
      const tmp=supabase.createClient(CFG.SUPABASE_URL,CFG.SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'sd-bulk-'+Date.now()}});
      const {data,error}=await tmp.auth.signUp({email:r.email,password:r.pw});if(error)throw error;
      const u=data.user;if(!u||(u.identities&&u.identities.length===0))throw new Error('email already has an account');
      await tmp.auth.signOut().catch(()=>{});
      const {error:ce}=await S.sb.rpc('admin_confirm_user',{p_user:u.id});if(ce)throw ce;
      await Q(S.sb.from('profiles').insert({id:u.id,name:r.name,email:r.email,role:r.role,start_date:today(),takes_calls:true,must_change_pw:true}));
      ok.push(r);const c=$(`.bk-on[data-i="${r.i}"]`);if(c){c.checked=false;c.disabled=true}
    }catch(e){console.error(e);bad.push(r.name+': '+errMsg(e))}
    await new Promise(z=>setTimeout(z,400));
  }
  await loadRef();
  const msg=`${brand().name}\n${location.origin+location.pathname}\n\n`+ok.map(r=>`${r.name}\nEmail: ${r.email}\nPassword: ${r.pw}`).join('\n\n');S._cred=msg;
  out.innerHTML=`<div class="card" style="background:var(--bg);margin-top:12px"><b>${ok.length} created</b>${bad.length?`, <span style="color:var(--bad)">${bad.length} failed</span><div class="hint">${bad.map(esc).join('<br>')}</div>`:''}<pre style="white-space:pre-wrap;margin:8px 0 0">${esc(msg)}</pre><button class="btn sm" data-act="copy-cred" style="margin-top:8px">Copy login details</button></div>`;
  btn.disabled=false;
}
async function createAccount(){
  const name=$('#s-name').value.trim(),email=$('#s-email').value.trim().toLowerCase(),pw=$('#s-pw').value.trim();
  if(!name||!email||pw.length<8){toast('Name, email and a password of 8+ characters are required');return}
  const phone=normPhone($('#s-phone').value)||$('#s-phone').value.trim()||null;
  const prof={name,email,phone,role:$('#s-role').value,tl_id:$('#s-tl').value||null,start_date:$('#s-start').value||today(),salary:$('#s-salary').value===''?null:+$('#s-salary').value,notes:$('#s-notes').value.trim()||null,intern:!!S.modal.prefill?.intern,rounds_access:$('#s-rounds').checked,takes_calls:$('#s-calls').checked};
  const btn=$('[data-act="st-save"]');if(btn)btn.disabled=true;
  try{
    const tmp=supabase.createClient(CFG.SUPABASE_URL,CFG.SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'sd-create-'+Date.now()}});
    const {data,error}=await tmp.auth.signUp({email,password:pw});if(error)throw error;
    const u=data.user;if(!u||(u.identities&&u.identities.length===0))throw new Error('That email already has an account.');
    await tmp.auth.signOut().catch(()=>{});
    const {error:ce}=await S.sb.rpc('admin_confirm_user',{p_user:u.id});if(ce)throw ce;
    await Q(S.sb.from('profiles').insert({id:u.id,...prof}));
    if(S.modal.prefill?.internId)await Q(S.sb.from('interns').update({agent_id:u.id,updated_at:nowISO()}).eq('id',S.modal.prefill.internId));
    await loadRef();
    const msg=`${brand().name}\n${location.origin+location.pathname}\nEmail: ${email}\nPassword: ${pw}`;
    S.modal={type:'created'};
    openModal(`${mhead('Account created ✓')}<div class="mb"><p>Send these login details to <b class="ar">${esc(name)}</b>. They can change the password after signing in.</p><pre style="background:var(--bg);padding:12px;border-radius:10px;margin:0;white-space:pre-wrap" id="cred">${esc(msg)}</pre></div>
     <div class="mf"><button class="btn pri" data-act="copy-cred">Copy login details</button><button class="btn" data-act="close">Done</button></div>`);
    S._cred=msg;if(S.view==='interns')loadView();else render();
  }catch(e){console.error(e);toast(errMsg(e));if(btn)btn.disabled=false}
}

/* ================= mentors =================
   Mentor: sees only the groups chosen for them, read-only (students and the updates of the group).
   Team Leader Mentor: sees every group read-only, and chooses the groups of the mentors on their team. Admin: everything. */
const mentorsOf=()=>Object.values(S.profiles).filter(p=>p.role==='mentor'&&(isAdmin()||p.tl_id===S.me.id)).sort((a,b)=>(b.active-a.active)||a.name.localeCompare(b.name));
const canManageMentors=()=>isAdmin()||S.me.role==='mentor_tl';
async function loadMentoring(){
  if(!S.mt)S.mt={tab:'groups',group:null,q:'',old:false};
  const [mg,cnt]=await Promise.all([Q(S.sb.from('mentor_groups').select('mentor_id,group_id')),Q(S.sb.rpc('mentor_group_counts'))]);
  const counts={};(cnt||[]).forEach(c=>counts[c.group_id]=c);
  S.d.mt={mg,counts,students:null,updates:null,fin:null};
  if(!S.mt.group&&S.mt.tab==='finance'&&canManageMentors())S.d.mt.fin=await Q(S.sb.rpc('mentor_finance'));
  if(S.mt.group){const [st,up,pay]=await Promise.all([Q(S.sb.rpc('mentor_group_students',{p_group:S.mt.group})),Q(S.sb.rpc('mentor_group_updates',{p_group:S.mt.group,p_limit:300})),Q(S.sb.rpc('mentor_group_pay',{p_group:S.mt.group})).catch(()=>[])]);
    S.d.mt.students=st;S.d.mt.updates=up;S.d.mt.pay=Object.fromEntries((pay||[]).map(p=>[p.entry_id,p]))}
}
function mtVisibleGroups(){const D=S.d.mt;let gs=S.groups.slice();
  if(S.me.role==='mentor'){const mine=new Set(D.mg.filter(x=>x.mentor_id===S.me.id).map(x=>x.group_id));gs=gs.filter(g=>mine.has(g.id))}
  else if(!S.mt.old)gs=gs.filter(g=>g.active||(D.counts[g.id]&&D.counts[g.id].attending));
  return gs.sort((a,b)=>rnum(b.name)-rnum(a.name)||a.name.localeCompare(b.name)||String(a.location||'').localeCompare(String(b.location||'')))}
const mtGroupLabel=g=>[g.location,g.schedule].filter(Boolean).join(' · ')||g.name;
function mentoringView(){
  const D=S.d.mt;if(!D||!S.mt)return '<div class="empty"><span class="spin"></span></div>';
  if(S.mt.group)return mtGroupView(D);
  const mgr=canManageMentors();const tab=mgr?S.mt.tab:'groups';
  const head=`<div class="head"><div><h1>${S.me.role==='mentor'?'My groups':'Groups & mentors'}</h1><div class="sub">${S.me.role==='mentor'?'The groups you follow. You see the students and every update in the group, and you upload the transfer screenshot of each installment. Other changes are made by the operations team.':'Every group: students, updates, payment screenshots and due dates. Mark a student withdrawn or deferred from their status, choose the groups of each mentor from Mentors, and follow the money in Finance.'}</div></div></div>
   ${mgr?`<div class="tabs"><button data-act="mt-tab" data-k="groups" class="${tab==='groups'?'on':''}">Groups</button><button data-act="mt-tab" data-k="mentors" class="${tab==='mentors'?'on':''}">Mentors · ${mentorsOf().filter(m=>m.active).length}</button><button data-act="mt-tab" data-k="finance" class="${tab==='finance'?'on':''}">Finance</button></div>`:''}`;
  if(tab==='mentors')return head+mtMentorsView(D);
  if(tab==='finance')return head+mtFinanceView(D);
  const gs=mtVisibleGroups();const by={};gs.forEach(g=>{const k=locKey(g.name);(by[k]=by[k]||[]).push(g)});
  const who=gid=>D.mg.filter(x=>x.group_id===gid).map(x=>pname(x.mentor_id));
  return head+`${S.me.role!=='mentor'?`<div class="row" style="margin-bottom:10px"><label class="check"><input type="checkbox" data-act="mt-old" ${S.mt.old?'checked':''}><span>Show finished / inactive groups too</span></label></div>`:''}
   ${Object.keys(by).length?Object.entries(by).map(([rn,list])=>`<h2 style="margin:14px 0 8px">${esc(rn)}</h2><div class="rgrid">${list.map(g=>{const c=D.counts[g.id]||{attending:0,total:0};const ms=who(g.id);
     return `<button class="card rcard" data-act="mt-open" data-id="${g.id}"><div class="row"><h2 class="ar" dir="auto" style="font-size:17px">${esc(mtGroupLabel(g))}</h2><div class="sp"></div>${g.active?'':'<span class="pill">Inactive</span>'}</div>
      <div class="hint">${esc(g.course||'')}${g.mode?' · '+esc(g.mode):''}${g.start_date?' · starts '+fmtDay(g.start_date):''}</div>
      <div class="rnums"><div><b>${c.attending}</b><span>Attending</span></div><div><b>${c.total-c.attending}</b><span>Left / moved</span></div></div>
      ${S.me.role!=='mentor'?`<div class="hint ar" dir="auto">${ms.length?'Mentor: '+ms.map(esc).join('، '):'<span style="color:#b45309">No mentor yet</span>'}</div>`:''}</button>`}).join('')}</div>`).join('')
    :`<div class="empty">${S.me.role==='mentor'?'No groups have been chosen for you yet. Your Team Leader Mentor will add them.':'No groups yet.'}</div>`}`;
}
function mtMentorsView(D){const ms=mentorsOf();
  return `<div class="tbl-wrap"><table class="cards"><thead><tr><th>Mentor</th>${isAdmin()?'<th>Team Leader Mentor</th>':''}<th>Groups they follow</th><th></th></tr></thead><tbody>
   ${ms.map(m=>{const gs=D.mg.filter(x=>x.mentor_id===m.id).map(x=>S.groups.find(g=>g.id===x.group_id)).filter(Boolean);
    return `<tr><td data-l="Mentor"><b class="ar">${esc(m.name)}</b>${m.active?'':' <span class="pill red">Deactivated</span>'}</td>${isAdmin()?`<td data-l="Team Leader Mentor" class="ar">${m.tl_id?esc(pname(m.tl_id)):'—'}</td>`:''}
     <td data-l="Groups">${gs.length?gs.map(g=>`<span class="pill ar" dir="auto" style="margin:2px">${esc(g.name)} · ${esc(mtGroupLabel(g))}</span>`).join(''):'<span class="hint">None yet</span>'}</td>
     <td><button class="btn sm" data-act="mt-assign" data-id="${m.id}">Choose groups</button></td></tr>`}).join('')||`<tr><td colspan="4" class="empty">${isAdmin()?'No mentor accounts yet. Create them from Team & Accounts with the role "Mentor".':'No mentors on your team yet. Your admin adds them and sets you as their team leader.'}</td></tr>`}
   </tbody></table></div>`}
function mtAssignModal(mid){const D=S.d.mt;const m=S.profiles[mid];const mine=new Set(D.mg.filter(x=>x.mentor_id===mid).map(x=>x.group_id));
  const gs=S.groups.filter(g=>g.active||mine.has(g.id)).sort((a,b)=>rnum(b.name)-rnum(a.name)||a.name.localeCompare(b.name));const by={};gs.forEach(g=>{const k=locKey(g.name);(by[k]=by[k]||[]).push(g)});
  S.modal={type:'mtassign',id:mid};
  openModal(`${mhead('Groups for <span class="ar">'+esc(m.name)+'</span>')}<div class="mb">
   <div class="hint">Tick the groups this mentor follows. They will see the students and the updates of these groups only, and can't change anything.</div>
   ${Object.entries(by).map(([rn,list])=>`<div><h3 style="margin:8px 0 4px">${esc(rn)}</h3>${list.map(g=>`<label class="check"><input type="checkbox" class="mt-g" value="${g.id}" ${mine.has(g.id)?'checked':''}><span class="ar" dir="auto">${esc(mtGroupLabel(g))}${g.course?' · '+esc(g.course):''}${g.active?'':' · inactive'}</span></label>`).join('')}</div>`).join('')||'<div class="empty">No groups yet. Add them in Settings.</div>'}
  </div><div class="mf"><button class="btn pri" data-act="mt-assign-save">Save</button><button class="btn" data-act="close">Cancel</button></div>`,true)}
async function mtAssignSave(){const mid=S.modal.id;const D=S.d.mt;const had=new Set(D.mg.filter(x=>x.mentor_id===mid).map(x=>x.group_id));
  const want=new Set([...document.querySelectorAll('.mt-g:checked')].map(x=>+x.value));
  const add=[...want].filter(g=>!had.has(g)),del=[...had].filter(g=>!want.has(g));
  const ok=await guard(async()=>{if(add.length)await Q(S.sb.from('mentor_groups').insert(add.map(g=>({mentor_id:mid,group_id:g,assigned_by:S.me.id}))));
    if(del.length)await Q(S.sb.from('mentor_groups').delete().eq('mentor_id',mid).in('group_id',del))},'Groups saved ✓');
  if(ok){closeModal();loadView()}}
function mtUpdateLine(u){const c=u.changes||{};let t;
  if(u.left_group)t='<b>Left this group</b>'+(c.group_id&&c.group_id[1]&&S.groups.some(g=>g.id===+c.group_id[1])?' → '+esc(logVal('group_id',c.group_id[1])):'')+(c.round?' · moved to '+esc(c.round[1]||''):'');
  else if(u.action==='added')t=`Joined the group${c.status&&c.status[1]?' as <b>'+esc(c.status[1])+'</b>':''}`;
  else if(u.action==='removed')t='Removed';
  else if(c.group_id&&Object.keys(c).length<=2)t='<b>Joined this group</b>'+(c.group_id[0]?' (from '+esc(logVal('group_id',c.group_id[0]))+')':'');
  else t=logText(u);
  return `<div class="tl-item"><div class="row" style="gap:8px"><b class="ar" dir="auto">${esc(u.person||'—')}</b><span class="hint num">${esc(u.phone||'')}</span><div class="sp"></div><span class="hint">${fmtWhen(u.at)}${u.by_name?' · '+esc(u.by_name):''}</span></div><div>${t}</div></div>`}
function mtGroupView(D){const g=S.groups.find(x=>x.id===S.mt.group)||{name:'Group'};const q=AR(S.mt.q||'').toLowerCase();
  const st=(D.students||[]).filter(s=>!q||AR([s.name,s.phone,s.email].join(' ')).toLowerCase().includes(q));
  const inn=st.filter(s=>['Active','Deferred in'].includes(s.status)),out=st.filter(s=>!['Active','Deferred in'].includes(s.status));
  const ms=D.mg.filter(x=>x.group_id===g.id).map(x=>pname(x.mentor_id));
  const tbl=(list,emptyMsg)=>`<div class="tbl-wrap"><table class="cards"><thead><tr><th>#</th><th>Name</th><th>Mobile</th><th>Email</th><th>Status</th><th>Booked</th><th>Payments (screenshots)</th></tr></thead><tbody>
    ${list.map((s,i)=>`<tr style="${RST[s.status]?.bg?'background:'+RST[s.status].bg:''}"><td class="n">${i+1}</td><td data-l="Name" class="ar" dir="auto"><b>${esc(s.name||'')}</b></td><td data-l="Mobile" class="num">${esc(s.phone||'')}</td><td data-l="Email">${esc(s.email||'')}</td><td data-l="Status">${mtStatusCell(s)}</td><td data-l="Booked" class="num">${esc(s.booked_on||'')}</td><td data-l="Payments">${mtPayCell(s.id)}</td></tr>`).join('')||`<tr><td colspan="7" class="empty">${emptyMsg}</td></tr>`}</tbody></table></div>`;
  return `<div class="head"><div><div class="hint"><a href="#mentoring" data-act="mt-back">← ${S.me.role==='mentor'?'My groups':'All groups'}</a></div><h1 class="ar" dir="auto">${esc(g.name)} · ${esc(mtGroupLabel(g))}</h1>
    <div class="sub">${esc(g.course||'')}${g.start_date?' · starts '+fmtDay(g.start_date):''} · <b>${plural(inn.length,'student')} attending</b>${ms.length?' · Mentor: <span class="ar">'+ms.map(esc).join('، ')+'</span>':''} · upload the transfer screenshots from the Payments column</div></div></div>
   <div class="row" style="margin-bottom:10px"><input class="inp" data-in="mtq" id="mt-q" placeholder="Search name, mobile, email…" value="${esc(S.mt.q||'')}" style="max-width:320px"></div>
   <div class="grid2" style="display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:16px;align-items:start">
    <div>${tbl(inn,'No students attending in this group yet')}
     ${out.length?`<h3 style="margin:14px 0 8px">Not attending any more (withdrawn / deferred / refunded)</h3>${tbl(out,'')}`:''}</div>
    <div class="card"><h3 style="margin-bottom:8px">Updates</h3><div class="hint" style="margin-bottom:8px">Who joined, left, moved or changed status in this group, newest first.</div>
     <div class="timeline" style="max-height:70vh;overflow:auto">${(D.updates||[]).map(mtUpdateLine).join('')||'<div class="empty">No updates yet</div>'}</div></div>
   </div>`}
/* payment screenshots by mentors: Installments → 3 slots, Cash → 1 slot; the plan can be switched */
const SLOT_T={inst1:'Installment 1',inst2:'Installment 2',inst3:'Installment 3',cash:'Cash (full amount)'};
const mtPlanOf=p=>p?(p.pay_plan||p.plan_guess||''):'';
function mtPayCell(eid){const p=(S.d.mt.pay||{})[eid]||{entry_id:eid,slots:{}};const plan=mtPlanOf(p);const sl=p.slots||{};
  const keys=plan==='inst'?['inst1','inst2','inst3']:plan==='cash'?['cash']:[];
  const extra=Object.keys(sl).filter(k=>!keys.includes(k));
  const due=p.inst_due||{};const st=(S.d.mt.students||[]).find(x=>x.id===eid);const attending=!st||['Active','Deferred in'].includes(st.status);
  const chip=(k,lbl)=>{const f=sl[k],d=due[k];const late=!f&&d&&d<today()&&attending;
    const sty=f?'background:#dcfce7;border-color:#16a34a;color:#166534':late?'background:#fee2e2;border-color:#dc2626;color:#991b1b':'';
    const sub=f?(f.date?' · '+fmtDay(f.date):''):d?(late?' · late since ':' · due ')+fmtDay(d):'';
    return `<button class="btn sm" style="${sty}" data-act="mt-proof" data-id="${eid}" data-k="${k}" title="${SLOT_T[k]}${f?' · paid '+(f.date?fmtDay(f.date):'')+(f.by?' · uploaded by '+esc(f.by):''):late?' · NOT PAID — was due '+fmtDay(d):d?' · due '+fmtDay(d):' · upload the screenshot'}">${f?'✓':late?'!':'+'} ${lbl}${sub}</button>`};
  return `<div class="row" style="gap:4px;flex-wrap:wrap"><select class="inp" style="width:auto;padding:4px 8px;font-size:13px" data-ch="mt-plan" data-id="${eid}">${plan?'':'<option value="">Plan…</option>'}<option value="cash" ${plan==='cash'?'selected':''}>Cash</option><option value="inst" ${plan==='inst'?'selected':''}>Installments</option></select>
    ${keys.map(k=>chip(k,k==='cash'?'Cash':k.slice(-1))).join('')}${extra.map(k=>chip(k,k==='cash'?'Cash':'Inst '+k.slice(-1))).join('')}</div>`}
function mtProofModal(eid,k){const st=(S.d.mt.students||[]).find(x=>x.id===eid)||{};const p=(S.d.mt.pay||{})[eid]||{slots:{}};const f=(p.slots||{})[k];
  S.modal={type:'mtproof',eid,k};
  openModal(`${mhead(esc(SLOT_T[k])+' · <span class="ar">'+esc(st.name||'')+'</span>')}<div class="mb">
   ${f?`<div class="card" style="background:var(--bg)"><div class="row"><span class="pill green">Uploaded</span><span class="hint">${f.date?fmtDay(f.date):''}${f.by?' · by '+esc(f.by):''}${f.amount?' · '+egp(f.amount):''}</span><div class="sp"></div><button class="btn sm" data-act="proof-view" data-p="${esc(f.proof)}">📎 View</button></div><div class="hint" style="margin-top:6px">Uploading a new one replaces it.</div></div>`:''}
   <div class="field"><label for="mp-due">Due date (when this ${k==='cash'?'payment':'installment'} should be paid)</label><input type="date" class="inp" id="mp-due" value="${esc((p.inst_due||{})[k]||'')}" style="max-width:220px"><div class="hint">If the date passes with no screenshot, it turns red as late.</div></div>
   ${proofInput('mp-file',f?'New screenshot':'Transfer screenshot')}
   <div class="row"><div class="field"><label for="mp-amt">Amount (EGP, optional)</label><input type="number" min="1" class="inp num" id="mp-amt" value="${f&&f.amount?esc(f.amount):''}"></div>
    <div class="field"><label for="mp-date">Paid on <i>*</i></label><input type="date" class="inp" id="mp-date" value="${f&&f.date?f.date:today()}"></div></div>
  </div><div class="mf"><button class="btn pri" data-act="mt-proof-save">Save</button><button class="btn" data-act="close">Cancel</button></div>`)}
async function mtProofSave(){const m=S.modal;const el=$('#mp-file');const hasFile=el.files&&el.files[0];
  const p=(S.d.mt.pay||{})[m.eid]||{};const oldDue=(p.inst_due||{})[m.k]||'',newDue=$('#mp-due').value||'';
  if(!hasFile&&oldDue===newDue){toast('Choose the screenshot or set the due date');return}
  const amt=$('#mp-amt').value?+$('#mp-amt').value:null;if(hasFile&&amt!=null&&!(amt>0)){toast('The amount must be more than 0');return}
  if(hasFile&&!$('#mp-date').value){toast('Write the payment date');return}
  const ok=await guard(async()=>{if(oldDue!==newDue)await Q(S.sb.rpc('mentor_set_due',{p_entry:m.eid,p_kind:m.k,p_date:newDue||null}));
    if(hasFile){const path=await uploadProof('mp-file','mentor/'+m.eid);
    await Q(S.sb.rpc('mentor_add_proof',{p_entry:m.eid,p_kind:m.k,p_path:path,p_amount:amt,p_date:$('#mp-date').value||null}))}},hasFile?'Screenshot saved ✓':'Due date saved ✓');
  if(ok){closeModal();await mtReloadPay()}}
/* status: the Team Leader Mentor can mark a student withdrawn (red) or deferred (orange), with the reason */
const canMtStatus=()=>isAdmin()||S.me.role==='mentor_tl'||(S.me.role!=='mentor'&&S.me.rounds_access);
const WD_REASONS=['لم يدفع القسط (didn\'t pay)','طلب السحب (asked to withdraw)','ظروف شخصية (personal reasons)'];
function mtStatusCell(s){const p=(S.d.mt.pay||{})[s.id]||{};
  return `<span class="rst" style="background:${RST[s.status]?.bd||'#999'}"></span>${esc(s.status)}${p.status_reason?`<div class="hint ar" dir="auto" title="${p.status_set_at?fmtWhen(p.status_set_at):''}${p.status_by?' · '+esc(p.status_by):''}">${esc(p.status_reason)}</div>`:''}${canMtStatus()?`<div><button class="btn sm" style="margin-top:4px" data-act="mt-status" data-id="${s.id}">Change</button></div>`:''}`}
function mtStatusModal(eid){const st=(S.d.mt.students||[]).find(x=>x.id===eid)||{};const p=(S.d.mt.pay||{})[eid]||{};S.modal={type:'mtstatus',eid};
  const opt=(v,t,c,sub)=>`<label class="check" style="padding:8px;border:1px solid var(--line);border-radius:10px;margin-bottom:6px"><input type="radio" name="ms-st" value="${v}" ${st.status===v?'checked':''}><span><span class="rst" style="background:${c}"></span><b>${t}</b><span class="hint" style="display:block">${sub}</span></span></label>`;
  openModal(`${mhead('Status · <span class="ar">'+esc(st.name||'')+'</span>')}<div class="mb">
   ${opt('Withdrawn','Withdrawn (red)',RST.Withdrawn?.bd||'#dc2626','Counted with the people who withdrew — e.g. didn\'t pay the installment')}
   ${opt('Deferred out','Deferred (orange)',RST['Deferred out']?.bd||'#ea580c','Postponed to a later round. The rounds team moves them to the new round.')}
   ${opt('Active','Attending (back to active)',RST.Active?.bd||'#16a34a','Undo — the student attends this group again')}
   <div class="field"><label for="ms-why">Reason <i>*</i></label><select class="inp" id="ms-pick" data-act-ch="ms-pick"><option value="">Choose…</option>${WD_REASONS.map(r=>`<option>${r}</option>`).join('')}<option value="__other">Other…</option></select>
    <input class="inp ar" dir="auto" id="ms-why" style="margin-top:6px" placeholder="Write the reason (e.g. didn't pay installment 2 / deferred to Round 44)" value="${esc(p.status_reason||'')}"></div>
  </div><div class="mf"><button class="btn pri" data-act="mt-status-save">Save</button><button class="btn" data-act="close">Cancel</button></div>`)}
async function mtStatusSave(){const m=S.modal;const v=(document.querySelector('input[name=ms-st]:checked')||{}).value;if(!v){toast('Choose the status');return}
  const why=$('#ms-why').value.trim();if(v!=='Active'&&!why){toast('Write the reason');$('#ms-why').focus();return}
  const ok=await guard(()=>Q(S.sb.rpc('mentor_set_status',{p_entry:m.eid,p_status:v,p_reason:why||null})),v==='Withdrawn'?'Marked withdrawn ✓':v==='Deferred out'?'Marked deferred ✓':'Back to attending ✓');
  if(ok){closeModal();loadView()}}
/* Finance: payments, late installments, withdrawals and deferrals per group */
function mtFinRows(D){const t=today();return (D.fin||[]).map(r=>{const plan=r.pay_plan||r.plan_guess||'';const keys=plan==='inst'?['inst1','inst2','inst3']:plan==='cash'?['cash']:[];
  const sl=r.slots||{},due=r.inst_due||{};const att=['Active','Deferred in'].includes(r.status);
  const late=att?keys.filter(k=>!sl[k]&&due[k]&&due[k]<t).map(k=>({k,due:due[k]})):[];
  const collected=Object.values(sl).reduce((a,x)=>a+(+x.amount||0),0);
  return {...r,planK:plan,keys,att,late,collected,paidN:keys.filter(k=>sl[k]).length,price:planPrice(r.plan)}})}
function mtFinanceView(D){if(!D.fin)return '<div class="empty"><span class="spin"></span></div>';
  const rounds=[...new Set(D.fin.map(r=>r.round_name).filter(Boolean))].sort((a,b)=>rnum(b)-rnum(a));const rsel=S.mt.finRound||'';
  const R=mtFinRows(D).filter(r=>!rsel||r.round_name===rsel);const G={};R.forEach(r=>{(G[r.group_id]=G[r.group_id]||[]).push(r)});
  const att=R.filter(r=>r.att),wd=R.filter(r=>r.status==='Withdrawn'),df=R.filter(r=>r.status==='Deferred out'),nopay=wd.filter(r=>/دفع|pay/i.test(r.status_reason||''));
  const exp=att.reduce((a,r)=>a+r.keys.length,0),got=att.reduce((a,r)=>a+r.paidN,0),lateL=att.flatMap(r=>r.late.map(l=>({...l,r}))).sort((a,b)=>a.due.localeCompare(b.due));
  const sum=list=>list.reduce((a,r)=>a+r.collected,0);const cnt=(list,k)=>`${list.filter(r=>r.att&&r.keys.includes(k)&&(r.slots||{})[k]).length}/${list.filter(r=>r.att&&r.keys.includes(k)).length}`;
  const gname=id=>{const g=S.groups.find(x=>x.id===id);return g?`${g.name} · ${mtGroupLabel(g)}`:'—'};
  const moved=[...wd,...df].sort((a,b)=>String(b.status_set_at||'').localeCompare(String(a.status_set_at||'')));
  return `<div class="row" style="margin-bottom:10px"><select class="inp" data-ch="mt-finr" style="max-width:220px"><option value="">All rounds</option>${rounds.map(r=>`<option ${r===rsel?'selected':''}>${esc(r)}</option>`).join('')}</select><div class="sp"></div><button class="btn" data-act="mt-fin-xls">⬇ Excel</button></div>
   <div class="kpis">${kpi('Attending',nf(att.length))}${kpi('Screenshots in',`${nf(got)} / ${nf(exp)}`,exp?Math.round(got/exp*100)+'% of the installments due':'')}${kpi('Late installments',nf(lateL.length),'due date passed, no screenshot')}${kpi('Withdrew',nf(wd.length),nopay.length?nf(nopay.length)+' because they didn\'t pay':'')}${kpi('Deferred',nf(df.length))}${kpi('Collected (written amounts)',egp(sum(R)))}</div>
   <h2 style="margin:16px 0 8px">By group</h2>
   <div class="tbl-wrap"><table><thead><tr><th>Group</th><th>Attending</th><th>Cash · Inst.</th><th>Inst 1</th><th>Inst 2</th><th>Inst 3</th><th>Cash</th><th>Late</th><th>Withdrew</th><th>Deferred</th><th>Collected</th></tr></thead><tbody>
    ${Object.entries(G).sort((a,b)=>gname(+a[0]).localeCompare(gname(+b[0]))).map(([gid,L])=>{const A=L.filter(r=>r.att);return `<tr><td class="ar" dir="auto"><a href="#mentoring" data-act="mt-open" data-id="${gid}">${esc(gname(+gid))}</a></td><td class="n">${A.length}</td><td class="n">${A.filter(r=>r.planK==='cash').length} · ${A.filter(r=>r.planK==='inst').length}</td><td class="n">${cnt(L,'inst1')}</td><td class="n">${cnt(L,'inst2')}</td><td class="n">${cnt(L,'inst3')}</td><td class="n">${cnt(L,'cash')}</td><td class="n" style="${A.some(r=>r.late.length)?'color:#b91c1c;font-weight:700':''}">${A.reduce((a,r)=>a+r.late.length,0)}</td><td class="n">${L.filter(r=>r.status==='Withdrawn').length}</td><td class="n">${L.filter(r=>r.status==='Deferred out').length}</td><td class="n">${nf(sum(L))}</td></tr>`}).join('')||'<tr><td colspan="11" class="empty">No students yet</td></tr>'}</tbody></table></div>
   <h2 style="margin:16px 0 8px">Late installments</h2>
   <div class="tbl-wrap"><table><thead><tr><th>Student</th><th>Mobile</th><th>Group</th><th>Installment</th><th>Was due</th><th>Days late</th>${canMtStatus()?'<th></th>':''}</tr></thead><tbody>
    ${lateL.map(l=>`<tr style="background:#fee2e2"><td class="ar" dir="auto"><b>${esc(l.r.name||'')}</b></td><td class="num">${esc(l.r.phone||'')}</td><td class="ar" dir="auto">${esc(gname(l.r.group_id))}</td><td>${SLOT_T[l.k]}</td><td class="num">${fmtDay(l.due)}</td><td class="n">${Math.round((new Date(today())-new Date(l.due))/864e5)}</td>${canMtStatus()?`<td><button class="btn sm" data-act="mt-fin-status" data-id="${l.r.entry_id}" data-g="${l.r.group_id}">Mark withdrawn…</button></td>`:''}</tr>`).join('')||'<tr><td colspan="7" class="empty">Nobody is late 🎉 (set the due dates from each student\'s installment boxes)</td></tr>'}</tbody></table></div>
   <h2 style="margin:16px 0 8px">Withdrawals & deferrals</h2>
   <div class="tbl-wrap"><table><thead><tr><th>Student</th><th>Mobile</th><th>Group</th><th>Status</th><th>Reason</th><th>When</th><th>By</th></tr></thead><tbody>
    ${moved.map(r=>`<tr style="background:${RST[r.status]?.bg||''}"><td class="ar" dir="auto"><b>${esc(r.name||'')}</b></td><td class="num">${esc(r.phone||'')}</td><td class="ar" dir="auto">${esc(gname(r.group_id))}</td><td><span class="rst" style="background:${RST[r.status]?.bd||'#999'}"></span>${r.status==='Deferred out'?'Deferred':'Withdrawn'}</td><td class="ar" dir="auto">${esc(r.status_reason||'—')}</td><td class="num">${r.status_set_at?fmtWhen(r.status_set_at):'—'}</td><td class="ar">${esc(r.status_by||'')}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">No withdrawals or deferrals</td></tr>'}</tbody></table></div>`}
function mtFinXls(){const D=S.d.mt;const rsel=S.mt.finRound||'';const R=mtFinRows(D).filter(r=>!rsel||r.round_name===rsel);
  const gname=id=>{const g=S.groups.find(x=>x.id===id);return g?`${g.name} · ${mtGroupLabel(g)}`:''};
  const rows=R.map(r=>({Round:r.round_name||'',Group:gname(r.group_id),Name:r.name||'',Mobile:r.phone||'',Status:r.status,Plan:r.planK==='inst'?'Installments':r.planK==='cash'?'Cash':'',
    ...Object.fromEntries(['inst1','inst2','inst3','cash'].flatMap(k=>[[SLOT_T[k]+' paid on',(r.slots||{})[k]?.date||''],[SLOT_T[k]+' amount',(r.slots||{})[k]?.amount||''],[SLOT_T[k]+' due',(r.inst_due||{})[k]||'']])),
    Late:r.late.map(l=>SLOT_T[l.k]).join(', '),Reason:r.status_reason||'',Changed:r.status_set_at?dayOf(r.status_set_at):'',By:r.status_by||''}));
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Students');
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows.filter(r=>r.Status==='Withdrawn'||r.Status==='Deferred out')),'Withdrawals & deferrals');
  XLSX.writeFile(wb,'mentors-finance'+(rsel?'-'+rsel.replace(/\s+/g,'-'):'')+'-'+today()+'.xlsx')}
async function mtReloadPay(){const pay=await Q(S.sb.rpc('mentor_group_pay',{p_group:S.mt.group})).catch(()=>null);if(pay)S.d.mt.pay=Object.fromEntries(pay.map(p=>[p.entry_id,p]));render()}
async function mentoringClick(act,a,id){
  if(act==='mt-proof'){mtProofModal(+id,a.dataset.k);return}
  if(act==='mt-status'){mtStatusModal(+id);return}
  if(act==='mt-status-save'){a.disabled=true;await mtStatusSave();a.disabled=false;return}
  if(act==='mt-fin-xls'){mtFinXls();return}
  if(act==='mt-fin-status'){S.mt.group=+a.dataset.g;await loadView();mtStatusModal(+id);return}
  if(act==='mt-proof-save'){a.disabled=true;await mtProofSave();a.disabled=false;return}
  if(act==='mt-tab'){S.mt.tab=a.dataset.k;if(a.dataset.k==='finance')loadView();else render()}
  else if(act==='mt-old'){S.mt.old=a.checked;render()}
  else if(act==='mt-open'){S.mt.group=+id;S.mt.q='';loadView()}
  else if(act==='mt-back'){S.mt.group=null;loadView()}
  else if(act==='mt-assign'){if(canManageMentors())mtAssignModal(id)}
  else if(act==='mt-assign-save'){a.disabled=true;await mtAssignSave();a.disabled=false}
}

/* ================= shifts & deductions ================= */
function monthRange(m){const [y,mo]=m.split('-').map(Number);return [`${y}-${pad(mo)}-01`,dstr(new Date(y,mo,0))]}
const logTypes=()=>setting('log_types',[]);
const logType=k=>logTypes().find(t=>t.key===k)||{key:k,label:k,kind:'violation',deduct:0};
// the daily report for day d is sent between "opens" (default 11:30 PM on d) and the deadline (default 12:00 AM, i.e. the start of d+1)
function repWin(d){const hm=(k,def)=>String(setting(k,def)||def).split(':').map(Number);const [oh,om]=hm('report_open','23:30'),[ch,cm]=hm('report_deadline','00:00');
  const o=parseD(d);o.setHours(oh||0,om||0,0,0);const c=parseD(d);c.setHours(ch||0,cm||0,0,0);if(c<=o)c.setDate(c.getDate()+1);return {open:o.toISOString(),close:c.toISOString()}}
function reportDeadlineISO(d){return repWin(d).close}
const repLate=(d,created)=>!!created&&created>repWin(d).close;
// before 6 AM the report you write is still yesterday's
const repDay=()=>{const n=new Date();if(n.getHours()<6){n.setDate(n.getDate()-1)}return dstr(n)};
const repPill=(d,created)=>repLate(d,created)?`<span class="pill red">Late · ${fmtTime(created)}</span>`:`<span class="pill green">Added ${fmtTime(created)}</span>`;
async function loadAtt(){
  if(!S.att.month)S.att.month=today().slice(0,7);if(!S.att.tab)S.att.tab='log';const [from,to]=monthRange(S.att.month);
  const [act,log,reps]=await Promise.all([Q(S.sb.rpc('activity_days',{p_from:from,p_to:to})),all(()=>S.sb.from('staff_log').select('*').gte('day',from).lte('day',to).order('created_at')),
    all(()=>S.sb.from('daily_reports').select('agent_id,report_date,created_at').gte('report_date',from).lte('report_date',to))]);
  S.d.att={from,to,act,log,reps};
}
function attData(){
  const D=S.d.att;const t=today();const days=[];for(let d=D.from;d<=D.to;d=addDays(d,1))days.push(d);
  const act={};D.act.forEach(a=>{(act[a.user_id]=act[a.user_id]||{})[a.day]=a.calls});
  const rep={};D.reps.forEach(r=>{(rep[r.agent_id]=rep[r.agent_id]||{})[r.report_date]=r.created_at});
  const people=visibleStaff().filter(p=>p.role!=='admin'&&!isMentorRole(p.role)&&p.start_date<=D.to&&(!p.end_date||p.end_date>=D.from)).sort((a,b)=>a.start_date.localeCompare(b.start_date)||a.name.localeCompare(b.name));
  return {days,people:people.map(p=>{
    const lg=D.log.filter(l=>l.user_id===p.id);const off=offDaysOf(p.id);
    const s={employed:0,off:0,leave:0,expected:0,present:0,absent:0,offWorked:0,reports:Object.keys(rep[p.id]||{}).length,missing:0,late:0,violations:0,deduct:0,calls:0,leaveTypes:{}};
    lg.forEach(l=>{s.deduct+=+l.deduction||0;if(l.kind==='violation')s.violations++});
    const byDay={};
    const cells=days.map(d=>{
      const entries=lg.filter(l=>l.day===d);const auto=[];
      const c={d,entries,auto,state:''};byDay[d]=c;
      if(d<p.start_date||(p.end_date&&d>p.end_date)){c.state='N';return c}
      if(d>t){c.state='F';return c}
      s.employed++;const a=act[p.id]&&act[p.id][d]!=null;if(a)s.calls+=act[p.id][d]||0;
      const lv=entries.find(l=>l.kind==='leave');
      if(lv&&lv.type==='day_off'){s.off++;if(a){s.offWorked++;c.state='W'}else c.state='O';return c}
      if(lv){s.leave++;const lb=logType(lv.type).label;s.leaveTypes[lb]=(s.leaveTypes[lb]||0)+1;c.state='L';return c}
      const isOff=off.includes(parseD(d).getDay());
      if(isOff){s.off++;if(a){s.offWorked++;c.state='W'}else c.state='O'}
      else{s.expected++;if(a){s.present++;c.state='A'}else if(d===t)c.state='P';else{s.absent++;c.state='X'}}
      if(!isOff&&p.role==='agent'&&d>=reportsFrom()){const r=rep[p.id]&&rep[p.id][d];
        if(!r&&d<t){s.missing++;if(!entries.some(e=>e.type==='no_report'))auto.push('no_report')}
        else if(r&&r>reportDeadlineISO(d)){s.late++;if(!entries.some(e=>e.type==='late_report'))auto.push('late_report')}}
      return c;});
    const daySalary=p.salary?(+p.salary)/30:0;
    return {p,cells,byDay,s,daySalary,dedEGP:s.deduct*daySalary};})};
}
function attView(){
  const D=S.d.att;const m=S.att.month||today().slice(0,7);const mine=S.me.role==='agent';const tab=S.att.tab||'log';
  const head=`<div class="head"><div><h1>${mine?'My Shifts':'Shifts & Deductions'}</h1><div class="sub">Leave, violations and deductions per day, plus the monthly summary for salaries. A day counts as worked when the person logged calls or added a report.</div></div><div class="sp"></div>
   <div class="field"><label for="att-m">Month</label><input type="month" class="inp" id="att-m" data-ch="att-month" value="${m}"></div>${D&&!mine?'<button class="btn" data-act="att-csv" style="align-self:flex-end">Export CSV</button>':''}</div>
   <div class="tabs"><button data-act="att-tab" data-k="log" class="${tab==='log'?'on':''}">Daily log</button><button data-act="att-tab" data-k="sum" class="${tab==='sum'?'on':''}">Monthly summary</button><button data-act="att-tab" data-k="cal" class="${tab==='cal'?'on':''}">Calendar</button></div>`;
  if(!D)return head+'<div class="empty"><span class="spin"></span></div>';
  const {days,people}=attData();
  if(!people.length)return head+'<div class="empty">Nobody was on the team this month</div>';
  if(tab==='sum')return head+`<div class="tbl-wrap"><table class="cards"><thead><tr><th>Name</th><th>Start</th><th>End</th><th>Days employed</th><th>Weekly off</th><th>Leave</th><th>Working days</th><th>Worked</th><th>Absent</th><th>Reports</th><th>Missing reports</th><th>Late reports</th><th>Violations</th><th>Deduction (days)</th><th>Salary</th><th>Deduction (EGP)</th><th>Net</th></tr></thead><tbody>
   ${people.map(({p,s,daySalary,dedEGP})=>`<tr><td data-l="Name"><b class="ar">${esc(p.name)}</b>${p.active?'':' <span class="pill red">Left</span>'}</td><td data-l="Start" class="num">${fmtDay(p.start_date)}</td><td data-l="End" class="num">${p.end_date?fmtDay(p.end_date):'—'}</td>
    <td class="n" data-l="Days employed">${s.employed}</td><td class="n" data-l="Weekly off">${s.off}<span class="s">${esc(offLabel(p.id))}</span></td><td class="n" data-l="Leave" title="${esc(Object.entries(s.leaveTypes).map(([k,v])=>k+': '+v).join(', '))}">${s.leave}${s.leave?`<span class="s">${esc(Object.entries(s.leaveTypes).map(([k,v])=>k+' '+v).join(', '))}</span>`:''}</td><td class="n" data-l="Working days">${s.expected}</td>
    <td class="n" data-l="Worked"><b>${s.present}</b></td><td class="n" data-l="Absent">${s.absent?`<span class="pill red">${s.absent}</span>`:'0'}</td><td class="n" data-l="Reports">${s.reports}</td><td class="n" data-l="Missing reports">${s.missing?`<span class="pill amber">${s.missing}</span>`:'0'}</td><td class="n" data-l="Late reports">${s.late?`<span class="pill amber">${s.late}</span>`:'0'}</td>
    <td class="n" data-l="Violations">${s.violations}</td><td class="n" data-l="Deduction (days)"><b>${nf(s.deduct)}</b></td><td class="n" data-l="Salary">${p.salary?egp(p.salary):'—'}</td><td class="n" data-l="Deduction (EGP)">${daySalary?egp(dedEGP):'—'}</td><td class="n" data-l="Net"><b>${p.salary?egp(p.salary-dedEGP):'—'}</b></td></tr>`).join('')}
   </tbody></table></div><div class="hint">Deduction (EGP) = deduction days × monthly salary ÷ 30. Missing and late reports are detected by the system; they count toward deductions once you add them to the log. Set salaries on the Team & Accounts page.</div>`;
  if(tab==='cal'){const L={A:'✓',X:'✕',L:'L',O:'',W:'✓',N:'',F:'',P:'·'};
    const who=mine?S.me.id:(S.att.who||'');const one=who&&people.find(x=>x.p.id===who);
    const pick=mine?'':`<div class="row" style="margin-bottom:4px"><label for="att-who" class="hint">Show</label><select class="inp" id="att-who" data-ch="att-who" style="max-width:260px"><option value="">Everyone</option>${people.map(({p})=>`<option value="${p.id}" ${who===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></div>`;
    if(one)return head+pick+personCal(one);
    if(mine)return head+'<div class="empty">You were not on the team this month</div>';
    return head+pick+`<div class="legend"><span><i class="d-A"></i>Worked</span><span><i class="d-X"></i>Absent</span><span><i class="d-L"></i>Leave</span><span><i class="d-O" style="border:1px solid var(--line)"></i>Weekly day off (each person's own day)</span><span><i class="d-W"></i>Worked on day off</span><span><i class="d-P"></i>Today, no activity yet</span></div>
    <div class="card" style="padding:12px;overflow-x:auto"><table class="cal"><thead><tr><th class="nm"></th>${days.map(d=>{const x=parseD(d);return `<th>${x.getDate()}<br><span style="font-weight:400">${DOW[x.getDay()][0]}</span></th>`}).join('')}</tr></thead><tbody>
    ${people.map(({p,cells})=>`<tr><td class="nm ar"><a data-act="att-who" data-id="${p.id}">${esc(p.name)}</a> <span class="hint">(${esc(offLabel(p.id))})</span></td>${cells.map(c=>`<td class="d d-${c.state}" title="${fmtDay(c.d)}">${L[c.state]}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}
  // daily log grid, like the shifts sheet: dates down, people across
  const t=today();const canEdit=isMgr();
  return head+`<div class="legend"><span><i class="d-L"></i>Leave</span><span><i class="d-X"></i>Violation</span><span><i style="border:1px dashed var(--muted)"></i>Flagged by the system</span><span><i class="d-O" style="border:1px solid var(--line)"></i>Weekly off</span></div>
  <div class="tbl-wrap" style="max-height:70vh"><table class="slog"><thead><tr><th class="dt">Date</th>${people.map(({p})=>`<th><span class="ar">${esc(p.name)}</span><span class="s">since ${dm(p.start_date)} · off ${esc(offLabel(p.id))}</span></th>`).join('')}</tr></thead><tbody>
  ${days.filter(d=>d<=t).reverse().map(d=>{const x=parseD(d);return `<tr><td class="dt"><b>${x.getDate()} ${x.toLocaleDateString('en-GB',{month:'short'})}</b><span class="s">${DOW[x.getDay()]}</span></td>${people.map(({p,byDay})=>{const c=byDay[d];
    if(c.state==='N')return '<td class="na"></td>';const isOff=offDaysOf(p.id).includes(x.getDay());
    return `<td class="${canEdit?'cell':''} ${isOff?'offc':''}" ${canEdit?`data-act="log-cell" data-id="${p.id}" data-d="${d}"`:''}>${c.entries.map(e=>{const ty=logType(e.type);return `<span class="lg ${e.kind}" title="${esc(ty.label)}${e.deduction?' · −'+e.deduction+' day':''}">${esc(ty.label)}${e.note?`<em class="ar" dir="auto">${esc(e.note)}</em>`:''}${+e.deduction?`<b>−${nf(e.deduction)}</b>`:''}</span>`}).join('')}${c.auto.map(k=>`<span class="lg auto">${esc(logType(k).label)}</span>`).join('')}</td>`}).join('')}</tr>`}).join('')}
  </tbody></table></div>${canEdit?'<div class="hint">Click any cell to add leave, a violation or a note for that person and day.</div>':''}`;
}
function personCal(row){
  const {p,cells,s,daySalary,dedEGP}=row;const t=today();const canEdit=isMgr();
  const ST={A:'Worked',X:'Absent',L:'Leave',O:'Day off',W:'Worked on day off',P:'Today',F:'',N:'Not on team'};
  const order=[6,0,1,2,3,4,5];const lead=order.indexOf(parseD(cells[0].d).getDay());
  const box=c=>{const x=parseD(c.d);const ok=canEdit&&c.state!=='N';
    return `<div class="pc d-${c.state} ${c.d===t?'today':''}" ${ok?`data-act="log-cell" data-id="${p.id}" data-d="${c.d}" style="cursor:pointer"`:''} title="${fmtDay(c.d)}"><b class="n">${x.getDate()}</b>${ST[c.state]?`<span class="st">${ST[c.state]}</span>`:''}${c.entries.filter(e=>e.kind!=='leave'||c.state!=='L'||true).map(e=>`<span class="lg ${e.kind}">${esc(logType(e.type).label)}${+e.deduction?` −${nf(e.deduction)}`:''}</span>`).join('')}${c.auto.map(k=>`<span class="lg auto">${esc(logType(k).label)}</span>`).join('')}</div>`};
  const st=(n,l)=>`<div><b>${n}</b><span>${l}</span></div>`;
  return `<div class="card" style="display:flex;flex-direction:column;gap:12px"><div class="row"><div><h2 class="ar">${esc(p.name)}</h2><div class="hint">Weekly day off: <b>${esc(offLabel(p.id))}</b> · On the team since ${fmtDay(p.start_date)}${p.end_date?' until '+fmtDay(p.end_date):''}</div></div></div>
   <div class="pstats">${st(s.present,'Worked')}${st(s.absent,'Absent')}${st(s.leave,'Leave')}${st(s.off,'Days off')}${st(s.offWorked,'Worked on day off')}${st(s.violations,'Violations')}${st(nf(s.deduct),'Deduction (days)')}${daySalary?st(egp(dedEGP),'Deduction (EGP)'):''}</div>
   <div class="pcal">${order.map(i=>`<div class="wd">${DOW[i]}</div>`).join('')}${'<div class="pc blank"></div>'.repeat(lead)}${cells.map(box).join('')}</div>
   ${canEdit?'<div class="hint">Click a day to add leave, a violation or a note.</div>':''}</div>`;
}
async function logCellModal(uid,d){
  const p=S.profiles[uid];const D=S.d.att;const {people}=attData();const row=people.find(x=>x.p.id===uid);const c=row?row.byDay[d]:{entries:[],auto:[]};
  S.modal={type:'log',uid,d};const types=logTypes();
  const opt=k=>types.filter(t=>t.kind===k).map(t=>`<option value="${esc(t.key)}" data-ded="${t.deduct}">${esc(t.label)}${t.deduct?` (−${t.deduct} day)`:''}</option>`).join('');
  openModal(`${mhead('<span class="ar">'+esc(p.name)+'</span> · '+fmtDay(d)+' ('+DOW[parseD(d).getDay()]+')')}<div class="mb">
   ${c.entries.length?`<div><h3 style="margin-bottom:6px">Logged</h3>${c.entries.map(e=>`<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px dashed var(--line)"><span><span class="pill ${e.kind==='leave'?'blue':e.kind==='violation'?'red':''}">${esc(logType(e.type).label)}</span> ${e.note?`<span class="ar" dir="auto">${esc(e.note)}</span>`:''}</span><span>${+e.deduction?`<b>−${nf(e.deduction)} day</b>`:''} <button class="btn sm ghost" data-act="log-del" data-id="${e.id}" aria-label="Remove">✕</button></span></div>`).join('')}</div>`:''}
   ${c.auto.length?`<div class="note">${c.auto.map(k=>`The system flagged <b>${esc(logType(k).label)}</b> for this day. <button class="btn sm" data-act="log-auto" data-k="${k}">Add to log (−${logType(k).deduct} day)</button>`).join('<br>')}</div>`:''}
   <div class="card" style="background:var(--bg)"><h3 style="margin-bottom:10px">Add</h3>
    <div class="row"><div class="field"><label for="lg-type">Type</label><select class="inp" id="lg-type" data-act-ch="lg-type"><optgroup label="Leave">${opt('leave')}</optgroup><optgroup label="Violation">${opt('violation')}</optgroup><option value="note" data-ded="0">Note only</option></select></div>
     <div class="field" style="max-width:150px"><label for="lg-ded">Deduction (days)</label><input type="number" step="0.25" min="0" class="inp num" id="lg-ded" value="${types[0]?types[0].deduct:0}"></div></div>
    <div class="field" style="margin-top:8px"><label for="lg-note">Note</label><input class="inp ar" dir="auto" id="lg-note" placeholder="e.g. راكمت 8 مكالمات"></div>
    <div class="row" style="margin-top:8px"><label class="hint" for="lg-to">Repeat until (for leave over several days)</label><input type="date" class="inp" id="lg-to" min="${d}"></div>
    <button class="btn pri" style="margin-top:10px" data-act="log-add">Add</button></div>
  </div><div class="mf"><button class="btn" data-act="close">Close</button></div>`);
}
async function addLog(type,note,ded,to){
  const m=S.modal;const ty=type==='note'?{kind:'note'}:logType(type);const days=[m.d];
  if(to&&to>m.d){for(let d=addDays(m.d,1);d<=to;d=addDays(d,1))days.push(d)}
  const rows=days.map(d=>({user_id:m.uid,day:d,kind:ty.kind,type,note:note||null,deduction:+ded||0,created_by:S.me.id}));
  if(await guard(()=>Q(S.sb.from('staff_log').insert(rows)),days.length>1?`Added for ${days.length} days ✓`:'Added ✓')){await loadAtt();render();logCellModal(m.uid,m.d)}
}

/* ================= settings ================= */
/* ---- Agent bookings by round (Settings) ---- */
const AD=s=>String(s||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const ph10=p=>{const d=AD(p).replace(/\D/g,'');return d.length>=9?d.slice(-10):''};
const cliKey=(phone,name)=>ph10(phone)||('n:'+AR(name).replace(/\s+/g,' ').trim().toLowerCase());
function abDate(e,r,round){
  if(r&&r.res_date)return parseD(r.res_date);if(r&&r.created_at)return new Date(r.created_at);
  const s=AD(e.booked_on||'').trim();if(!s)return null;
  let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return new Date(+m[1],m[2]-1,+m[3]);
  m=s.match(/^(\d{1,2})\s*[\/\\\-.]\s*(\d{1,2})(?:\s*[\/\\\-.]\s*(\d{2,4}))?/);if(!m)return null;
  const d=+m[1],mo=+m[2];if(!d||!mo||d>31||mo>12)return null;
  let y=m[3]?(+m[3]<100?2000+ +m[3]:+m[3]):null;
  if(!y){const ref=new Date(round&&round.created_at||Date.now());y=ref.getFullYear();if(mo-1>ref.getMonth()+1)y--}
  return new Date(y,mo-1,d)}
const abFmt=d=>d?d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}):'—';
async function loadAgentBook(){
  if(!hasRounds())return;const A=S.ab||(S.ab={round:null,open:null});
  const rounds=await Q(S.sb.from('rounds').select('id,name,status,created_at'));
  rounds.sort((a,b)=>(a.status==='Closed')-(b.status==='Closed')||rnum(b.name)-rnum(a.name)||a.name.localeCompare(b.name));
  if(!A.round||!rounds.some(r=>r.id===A.round)){const op=rounds.filter(r=>r.status!=='Closed'&&/^round/i.test(r.name));A.round=(op[0]||rounds[0]||{}).id||null}
  const [ents,res]=A.round?await Promise.all([all(()=>S.sb.from('round_entries').select('*').eq('round_id',A.round).order('id')),
    all(()=>S.sb.from('reservations').select('id,code,client_name,phone,agent_id,status,created_at,res_date,round_name,group_id').order('created_at'))]):[[],[]];
  A.d={rounds,ents,res}}
function agentBook(){
  const A=S.ab;if(!A||!A.d)return null;const {rounds,ents,res}=A.d;const round=rounds.find(r=>r.id===A.round);if(!round)return null;
  const rk=locKey(round.name),gName=id=>{const g=S.groups.find(x=>x.id===id);return g?locKey(g.name):''};
  const resById=Object.fromEntries(res.map(r=>[r.id,r]));const pname=id=>(S.profiles[id]||{}).name||'';
  const linked=new Set(ents.map(e=>e.reservation_id).filter(Boolean));
  const roundRes=res.filter(r=>r.status!=='Cancelled'&&(locKey(r.round_name)===rk||(r.group_id&&gName(r.group_id)===rk)));
  const resByKey={};res.filter(r=>r.status!=='Cancelled').forEach(r=>{const k=cliKey(r.phone,r.client_name);(resByKey[k]=resByKey[k]||[]).push(r)});
  const rows=ents.filter(e=>e.status!=='Deferred out').map(e=>{const r=e.reservation_id?resById[e.reservation_id]:null;const k=cliKey(e.phone,e.name);
    const sysAg=r?pname(r.agent_id):'';const m=!r&&(resByKey[k]||[]).find(x=>!linked.has(x.id));
    return {e,r,k,date:abDate(e,r,round),agent:agentName(e)==='—'&&sysAg?sysAg:agentName(e),src:r?'System':'Sheet',match:m||null,sysAg:r?sysAg:m?pname(m.agent_id):'',flags:[]}});
  // reservations booked for this round that never reached the sheet
  roundRes.filter(r=>!linked.has(r.id)&&!rows.some(x=>x.match&&x.match.id===r.id)).forEach(r=>rows.push({e:{name:r.client_name,phone:r.phone,status:r.status==='Active'?'Active':r.status,location:r.group_id?groupName(r.group_id):''},r,k:cliKey(r.phone,r.client_name),date:r.res_date?parseD(r.res_date):new Date(r.created_at),agent:pname(r.agent_id)||'—',src:'System only',match:null,sysAg:pname(r.agent_id),flags:['In the system but not in the round sheet']}));
  const byK={};rows.forEach(x=>(byK[x.k]=byK[x.k]||[]).push(x));
  rows.forEach(x=>{const same=byK[x.k];if(same.length>1){const others=same.filter(y=>y!==x);x.flags.push('Same client listed '+same.length+'× in this round'+(others.some(y=>AR(y.agent)!==AR(x.agent))?' (by '+[...new Set(same.map(y=>y.agent))].join(' / ')+')':''))}
    if(x.match)x.flags.push('Same client also booked in the system'+(x.match.code?' ('+x.match.code+')':''));
    if(x.sysAg&&AR(x.sysAg).replace(/\s/g,'')!==AR(x.agent).replace(/\s/g,'')&&!AR(x.sysAg).includes(AR(x.agent).split(' ')[0]))x.flags.push('Agent differs: sheet says '+x.agent+', system says '+x.sysAg);
    const sysN=(resByKey[x.k]||[]).length;if(sysN>1)x.flags.push(sysN+' reservations in the system for this phone')});
  // each client counts once: keep the attending / earliest row as the "counted" one
  Object.values(byK).forEach(g=>{g.sort((a,b)=>inRound(b.e)-inRound(a.e)||(a.date||9e15)-(b.date||9e15));g.forEach((x,i)=>x.dup=i>0)});
  const F=S.ab.from?parseD(S.ab.from):null,Tt=S.ab.to?parseD(S.ab.to):null;if(Tt)Tt.setHours(23,59,59,999);const rng=!!(F||Tt);
  const vis=rng?rows.filter(x=>x.date&&(!F||x.date>=F)&&(!Tt||x.date<=Tt)):rows;const undated=rng?rows.filter(x=>!x.date).length:0;
  const ag={};vis.forEach(x=>{const key=AR(x.agent).replace(/\s+/g,' ').trim().toLowerCase()||'—';const a=ag[key]||(ag[key]={key,names:{},rows:[]});a.names[x.agent]=(a.names[x.agent]||0)+1;a.rows.push(x)});
  const list=Object.values(ag).map(a=>{a.name=Object.entries(a.names).sort((p,q)=>q[1]-p[1])[0][0];a.rows.sort((p,q)=>(p.date||9e15)-(q.date||9e15));
    const u=a.rows.filter(x=>!x.dup);a.n=u.length;a.in=u.filter(x=>inRound(x.e)).length;a.out=a.n-a.in;a.sys=u.filter(x=>x.src!=='Sheet').length;a.dups=a.rows.filter(x=>x.dup).length;a.warn=a.rows.filter(x=>x.flags.length).length;
    const ds=a.rows.map(x=>x.date).filter(Boolean);a.first=ds[0]||null;a.last=ds[ds.length-1]||null;return a}).sort((p,q)=>q.in-p.in||q.n-p.n);
  return {round,rounds,list,rows:vis,all:rows,rng,undated}}
function agentBookView(){
  if(!hasRounds())return '';const A=S.ab;
  if(!A||!A.d)return `<div class="card" id="agentbook"><h2>Agent bookings by round</h2><div class="hint">Loading…</div></div>`;
  const B=agentBook();const rsel=`<select class="inp" data-ch="ab-round" id="ab-round" aria-label="Round" style="max-width:240px">${A.d.rounds.map(r=>`<option value="${r.id}" ${r.id===A.round?'selected':''}>${esc(r.name)}${r.status==='Closed'?' (closed)':''}</option>`).join('')}</select>`;
  if(!B)return `<div class="card" id="agentbook"><h2>Agent bookings by round</h2>${rsel}</div>`;
  const T=B.list.reduce((t,a)=>({n:t.n+a.n,in:t.in+a.in,out:t.out+a.out,sys:t.sys+a.sys,dups:t.dups+a.dups,warn:t.warn+a.warn}),{n:0,in:0,out:0,sys:0,dups:0,warn:0});
  const stp=e=>{const s=RST[e.status];return `<span class="pill" style="background:${s&&s.bg||'#f1f5f9'};border:1px solid ${s&&s.bd||'#cbd5e1'}">${esc(e.status||'')}</span>`};
  const detail=a=>`<tr class="ab-det"><td colspan="9" style="background:var(--soft,#f8fafc);padding:8px 10px"><div style="overflow-x:auto"><table class="mini"><thead><tr><th>#</th><th>Booked on</th><th>Client</th><th>Mobile</th><th>Group</th><th>Status</th><th>From</th><th>Checks</th></tr></thead><tbody>
    ${a.rows.map((x,i)=>`<tr style="${x.dup?'opacity:.55':''}"><td class="num">${i+1}</td><td class="num" style="white-space:nowrap">${abFmt(x.date)}${!x.date?(x.e.booked_on?' <span class="hint">('+esc(x.e.booked_on)+')</span>':' <span class="hint">no date in sheet</span>'):''}</td><td class="ar" dir="auto">${esc(x.e.name||'')}</td><td class="num" dir="ltr">${esc(x.e.phone||'')}</td><td class="ar" dir="auto">${esc(x.e.location||'')}</td><td>${stp(x.e)}</td><td><span class="pill ${x.src==='Sheet'?'':'blue'}">${x.src}</span></td>
     <td style="font-size:12px">${x.dup?'<b>Not counted again</b> · ':''}${x.flags.length?x.flags.map(f=>'<span style="color:#b45309">⚠ '+esc(f)+'</span>').join('<br>'):'<span style="color:#16a34a">✓</span>'}</td></tr>`).join('')}</tbody></table></div></td></tr>`;
  return `<div class="card" style="padding:0" id="agentbook"><div style="padding:16px 16px 8px;display:flex;flex-direction:column;gap:8px">
   <div class="row"><h2>Agent bookings by round</h2><div class="sp"></div>${rsel}<button class="btn sm" data-act="ab-xls">⬇ Excel</button></div>
   <div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><div class="field" style="max-width:170px"><label for="ab-from">From</label><input class="inp" type="date" id="ab-from" data-ch="ab-from" value="${esc(A.from||'')}"></div><div class="field" style="max-width:170px"><label for="ab-to">To</label><input class="inp" type="date" id="ab-to" data-ch="ab-to" value="${esc(A.to||'')}"></div>
    <div class="seg">${[['today','Today'],['yday','Yesterday'],['7','Last 7 days'],['month','This month'],['lmonth','Last month']].map(([k,t])=>`<button data-act="ab-rng" data-k="${k}" class="${A.rk===k?'on':''}">${t}</button>`).join('')}</div>${B.rng?`<button class="btn sm ghost" data-act="ab-rng" data-k="">✕ All dates</button>`:''}</div>
   ${B.rng?`<div class="hint" style="color:#1d4ed8">Showing only bookings made ${A.from&&A.to?(A.from===A.to?'on <b>'+fmtDay(A.from)+'</b>':'from <b>'+fmtDay(A.from)+'</b> to <b>'+fmtDay(A.to)+'</b>'):A.from?'from <b>'+fmtDay(A.from)+'</b>':'up to <b>'+fmtDay(A.to)+'</b>'}: <b>${B.rows.filter(x=>!x.dup).length}</b> clients.${B.undated?` ${B.undated} booking(s) in this round have no date in the sheet, so they are left out of this range.`:''}</div>`:''}
   <div class="hint">Every booking in <b>${esc(B.round.name)}</b>, split by the agent who brought it, with its date. Comes from the round sheet plus reservations saved in the system. A client is matched by mobile number (last 10 digits), so the same person is counted <b>once</b> even if they appear twice or were also saved in the system. Click an agent to see their bookings.</div></div>
   <div style="overflow-x:auto"><table><thead><tr><th>Agent</th><th class="num">Clients</th><th class="num">Attending</th><th class="num">Not attending</th><th class="num">Saved in system</th><th>First booking</th><th>Last booking</th><th class="num">Repeats removed</th><th class="num">To check</th></tr></thead><tbody>
   ${B.list.map(a=>`<tr class="click ${A.open===a.key?'on':''}" data-act="ab-open" data-k="${esc(a.key)}"><td class="ar" dir="auto"><b>${A.open===a.key?'▾':'▸'} ${esc(a.name)}</b>${Object.keys(a.names).length>1?' <span class="hint" title="'+esc(Object.keys(a.names).join(' / '))+'">('+Object.keys(a.names).length+' spellings)</span>':''}</td><td class="num"><b>${a.n}</b></td><td class="num">${a.in}</td><td class="num">${a.out||''}</td><td class="num">${a.sys||''}</td><td class="num" style="white-space:nowrap">${abFmt(a.first)}</td><td class="num" style="white-space:nowrap">${abFmt(a.last)}</td><td class="num">${a.dups||''}</td><td class="num">${a.warn?'<span style="color:#b45309">⚠ '+a.warn+'</span>':''}</td></tr>${A.open===a.key?detail(a):''}`).join('')}
   <tr class="tot"><td><b>All agents · ${B.list.length}</b></td><td class="num"><b>${T.n}</b></td><td class="num"><b>${T.in}</b></td><td class="num">${T.out||''}</td><td class="num">${T.sys||''}</td><td></td><td></td><td class="num">${T.dups||''}</td><td class="num">${T.warn||''}</td></tr>
   </tbody></table></div></div>`}
function agentBookXls(){
  const B=agentBook();if(!B)return;const wb=XLSX.utils.book_new();const used=new Set();const nm=s=>{let n=String(s).replace(/[\\\/\?\*\[\]:]/g,' ').slice(0,31).trim()||'Sheet';let k=n,i=2;while(used.has(k)){k=n.slice(0,28)+' '+i++}used.add(k);return k};
  const sh=rows=>{const ws=XLSX.utils.json_to_sheet(rows.length?rows:[{}]);if(rows.length){const ks=Object.keys(rows[0]);ws['!cols']=ks.map(k=>({wch:Math.min(50,Math.max(k.length+2,...rows.map(x=>String(x[k]??'').length+2)))}))}return ws};
  const d=x=>x?x.toLocaleDateString('en-GB'):'';
  XLSX.utils.book_append_sheet(wb,sh(B.list.map(a=>({'Agent':a.name,'Clients':a.n,'Attending':a.in,'Not attending':a.out,'Saved in system':a.sys,'First booking':d(a.first),'Last booking':d(a.last),'Repeats removed':a.dups,'To check':a.warn}))),'Summary');
  B.list.forEach(a=>XLSX.utils.book_append_sheet(wb,sh(a.rows.map((x,i)=>({'#':i+1,'Booked on':d(x.date)||x.e.booked_on||'','Client':x.e.name||'','Mobile':x.e.phone||'','Group':x.e.location||'','Status':x.e.status||'','From':x.src,'Counted':x.dup?'No (repeat)':'Yes','Checks':x.flags.join(' | ')}))),nm(a.name)));
  XLSX.writeFile(wb,'agent-bookings-'+B.round.name+(B.rng?'_'+(S.ab.from||'start')+'_to_'+(S.ab.to||today()):'').replace(/[^\w\- ]+/g,'').trim().replace(/\s+/g,'-')+'-'+today()+'.xlsx');toast('Excel file downloaded ✓')}
function settingsView(){
  const bd=brand();
  const gsOff=setting('sheets_off',false)===true;
  return `<div class="head"><div><h1>Settings</h1></div></div>
  <div class="card" style="margin-bottom:16px"><h2>Google Sheets</h2><label class="row" style="gap:8px"><input type="checkbox" data-act="gs-off" ${gsOff?'checked':''}> <b>Stop reading the Google Sheets</b></label>
   <div class="hint">${gsOff?'The rounds change only inside the system now. The sheets are not read any more.':'While this is off, the system copies changes from the linked round sheets every few minutes. Turn it on the day everything moves to the system: after that the sheets are never read again, and deferrals, withdrawals and transfers come only from the requests page.'}</div></div>
  <div class="card" data-sv><h2>Branding</h2><div class="row" style="align-items:flex-start;gap:18px">
   <div style="background:var(--rail);border-radius:12px;padding:12px;display:flex;align-items:center;gap:10px;min-width:230px"><img id="br-prev" src="${esc(S.brandLogo!=null?(S.brandLogo||DEFAULT_LOGO):logoSrc())}" alt="" style="width:46px;height:46px;object-fit:contain"><div style="color:#fff;display:flex;flex-direction:column"><b id="br-pn" style="font-family:var(--font-display)">${esc(bd.name)}</b><span id="br-ps" style="font-size:12px;opacity:.7">${esc(bd.sub)}</span></div></div>
   <div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:10px">
    <div class="row"><div class="field"><label for="br-name">System name</label><input class="inp" id="br-name" data-in="brand" value="${esc(bd.name)}"></div><div class="field"><label for="br-sub">Line under the name</label><input class="inp" id="br-sub" data-in="brand" value="${esc(bd.sub)}"></div></div>
    <div class="row"><label class="btn sm"><input type="file" id="br-logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>Upload a new logo</label><button class="btn sm ghost" data-act="br-default">Use the default logo</button><span class="hint">PNG with a transparent background looks best.</span></div>
    <div class="sv-row"><button class="btn pri" data-act="br-save">Save branding</button><span class="pill amber sv-flag">Not saved yet</span></div></div></div></div>
  <div class="card" data-sv><h2>Refund rules</h2><div class="hint" style="margin-bottom:10px">The system suggests the refund amount with these rules. The reviewer can change it, but has to write why.</div>
   <div class="row"><div class="field" style="max-width:260px"><label for="rf-keep">Kept from what they paid, before the round starts (EGP)</label><input type="number" min="0" class="inp num" id="rf-keep" data-in="sv" value="${esc((S.settings.refund_rules||{}).keep_before_start??0)}"></div>
    <div class="field" style="max-width:260px"><label for="rf-pct">Refunded after the round starts (% of what they paid)</label><input type="number" min="0" max="100" class="inp num" id="rf-pct" data-in="sv" value="${esc((S.settings.refund_rules||{}).pct_after_start??100)}"></div></div>
   <div class="sv-row"><button class="btn pri" data-act="sv" data-k="refund_rules">Save refund rules</button><span class="pill amber sv-flag">Not saved yet</span></div></div>
  <div class="card" style="padding:0"><div style="padding:16px 16px 8px" class="row"><h2>Courses & prices</h2><div class="sp"></div><button class="btn sm" data-act="course-new">+ Add course</button></div>
   <div style="overflow-x:auto"><table><thead><tr><th>Course</th><th>Under</th><th>Cash price</th><th>Installments price</th><th>Price today</th><th>Active</th><th></th></tr></thead><tbody>
   ${S.courses.map(c=>`<tr data-sv><td><input class="inp" id="co-n-${c.id}" value="${esc(c.name)}"></td><td><select class="inp" id="co-par-${c.id}" aria-label="Under"><option value="">—</option>${S.courses.filter(x=>x.id!==c.id&&!x.parent).map(x=>`<option value="${esc(x.name)}" ${c.parent===x.name?'selected':''}>${esc(x.name)}</option>`).join('')}</select></td><td><input class="inp num" type="number" min="0" id="co-p-${c.id}" value="${esc(c.cash_price??c.price??'')}" style="width:110px" aria-label="Cash price"></td><td><input class="inp num" type="number" min="0" id="co-i-${c.id}" value="${esc(c.inst_price??'')}" style="width:110px" aria-label="Installments price"></td><td style="font-size:12px">${offerFor(c.name)?`<span class="pill green">Offer</span> ${esc(offerFor(c.name).title||'')}`:'<span class="hint">Normal price</span>'}</td><td><input type="checkbox" id="co-a-${c.id}" ${c.active?'checked':''} aria-label="Active"></td><td><button class="btn sm pri" data-act="course-save" data-id="${c.id}">Save</button> <span class="pill amber sv-flag">Not saved</span></td></tr>`).join('')}
   </tbody></table></div></div>
${offersView()}
${groupsView()}
${agentBookView()}
${backupsView()}
  <div class="card" data-sv><h2>Channels</h2><div class="hint" style="margin-bottom:8px">Where leads come from (Instagram, Facebook, TikTok…). One per line. Changes only apply after you click Save.</div><textarea class="inp" id="set-platforms" rows="6">${esc(platforms().join('\n'))}</textarea>${svBtn('platforms','Save channels')}</div>
  ${offView()}
  <div class="card" style="padding:0" data-sv><div style="padding:16px 16px 8px" class="row"><h2>Leave & violation types</h2><div class="sp"></div><button class="btn sm" data-act="lt-new">+ Add type</button></div>
   <div class="hint" style="padding:0 16px 8px">Used in Shifts & Deductions. The deduction is in days of salary and can be changed on each entry.</div>
   <div style="overflow-x:auto"><table><thead><tr><th>Name</th><th>Kind</th><th>Default deduction (days)</th><th></th></tr></thead><tbody id="lt-body">
   ${logTypes().map((t,i)=>`<tr data-key="${esc(t.key)}"><td><input class="inp lt-label" value="${esc(t.label)}" aria-label="Name"></td><td><select class="inp lt-kind" aria-label="Kind"><option value="leave" ${t.kind==='leave'?'selected':''}>Leave</option><option value="violation" ${t.kind==='violation'?'selected':''}>Violation</option></select></td><td><input type="number" step="0.25" min="0" class="inp num lt-ded" value="${esc(t.deduct)}" style="width:110px" aria-label="Deduction"></td><td><button class="btn sm ghost" data-act="lt-del" aria-label="Remove">✕</button></td></tr>`).join('')}
   </tbody></table></div><div style="padding:0 16px 14px">${svBtn('log_types','Save types')}</div></div>
  <div class="card" data-sv><h2>Daily report time</h2><div class="row"><div class="field" style="max-width:160px"><label for="set-open">Opens</label><input type="time" class="inp" id="set-open" value="${esc(setting('report_open','23:30'))}"></div><div class="field" style="max-width:160px"><label for="set-deadline">Deadline</label><input type="time" class="inp" id="set-deadline" value="${esc(setting('report_deadline','00:00'))}"></div><span class="hint">Agents can send the day's report from "Opens". After the deadline (a deadline at or before "Opens" means the next day, e.g. 12:00 AM) it is marked late. No report at all is marked missing.</span></div>${svBtn('report_deadline','Save times')}</div>
  <div class="card" data-sv><h2>Daily report checklist</h2><textarea class="inp ar" dir="auto" id="set-check" rows="11">${esc(checklist().join('\n'))}</textarea><div class="hint">One item per line</div>${svBtn('checklist','Save checklist')}</div>
  <div class="hint">Every section has its own Save button. Nothing changes until you click it.</div>`;
}
function offView(){
  const def=weeklyOff();const m=staffOff();
  const people=Object.values(S.profiles).filter(p=>p.role!=='admin'&&p.active).sort((a,b)=>a.name.localeCompare(b.name));
  const sel=(id,cur,withDef)=>`<select class="inp" id="${id}" style="max-width:200px">${withDef?`<option value="def" ${cur==null?'selected':''}>Default (${esc(def.length?def.map(x=>DOW[x]).join(', '):'none')})</option>`:''}${[6,0,1,2,3,4,5].map(i=>`<option value="${i}" ${cur&&cur.length===1&&cur[0]===i?'selected':''}>${DOW[i]}</option>`).join('')}<option value="none" ${cur&&!cur.length?'selected':''}>No day off</option></select>`;
  return `<div class="card" style="padding:0"><div style="padding:16px 16px 8px"><h2>Weekly day off</h2><div class="hint">Each person has their own day off. It decides which days count as off in Shifts & Deductions and in each person's calendar. Change a person's day, then click Save on their row.</div></div>
   <div class="tbl-wrap"><table class="cards"><thead><tr><th>Name</th><th>Role</th><th>Day off</th><th></th></tr></thead><tbody>
   ${people.map(p=>`<tr data-sv><td data-l="Name"><b class="ar">${esc(p.name)}</b></td><td data-l="Role">${ROLES[p.role]||esc(p.role)}</td><td data-l="Day off">${sel('off-'+p.id,Array.isArray(m[p.id])?m[p.id]:null,true)}</td><td><button class="btn sm pri" data-act="off-save" data-id="${p.id}">Save</button> <span class="pill amber sv-flag">Not saved</span></td></tr>`).join('')||'<tr><td colspan="4" class="empty">No active team members yet</td></tr>'}
   <tr data-sv><td data-l="Name"><b>Default</b><div class="hint">For anyone without their own day</div></td><td></td><td data-l="Day off">${sel('off-def',def,false)}</td><td><button class="btn sm pri" data-act="off-def-save">Save</button> <span class="pill amber sv-flag">Not saved</span></td></tr>
   </tbody></table></div></div>`;
}

/* ================= modal ================= */
function openModal(html,wide){$('#modal-root').innerHTML=`<div class="overlay" data-act="bg"><div class="modal ${wide?'wide':''}" role="dialog" aria-modal="true">${html}</div></div>`;stripAdminOnly($('#modal-root'));const f=$('#modal-root [autofocus]');if(f)f.focus()}
function closeModal(){$('#modal-root').innerHTML='';S.modal=null;if(S._liveDirty)liveSoon(300)}
const mhead=t=>`<div class="mh"><h2>${t}</h2><button class="btn ghost sm" data-act="close" aria-label="Close">✕</button></div>`;

/* ================= events ================= */
let qT=null;
document.addEventListener('submit',e=>{if(e.target.id==='login-form'){e.preventDefault();doLogin()}});
const markDirty=el=>{const c=el&&el.closest&&el.closest('[data-sv]');if(c)c.classList.add('dirty')};
const clearDirty=el=>{const c=el&&el.closest&&el.closest('[data-sv]');if(c)c.classList.remove('dirty')};
document.addEventListener('input',e=>{
  const el=e.target;const k=el.dataset.in;markDirty(el);
  if(el.id==='rl-q'){S.modal.q=el.value;S.modal.focus=true;renderRoundLog();return}
  if(el.id==='nc-phone'){clearTimeout(NC_T);NC_T=setTimeout(ncCheckDup,400);return}
  if(k==='q'){S.f.q=el.value;S.f.page=0;clearTimeout(qT);qT=setTimeout(loadView,350)}
  else if(k==='brand'){$('#br-pn').textContent=$('#br-name').value;$('#br-ps').textContent=$('#br-sub').value}
  else if(k==='rdq'){S.rd.q=el.value;clearTimeout(qT);qT=setTimeout(()=>{render();const i=$('#rd-q');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},300)}
  else if(k==='mtq'){S.mt.q=el.value;clearTimeout(qT);qT=setTimeout(()=>{render();const i=$('#mt-q');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},250)}
  else if(k==='inq'){S.inf.q=el.value;clearTimeout(qT);qT=setTimeout(render,250)}
  else if(k==='imp'){const s=impState();s.text=el.value;clearTimeout(qT);qT=setTimeout(()=>{s.rows=rowsToLeads(parseTable(s.text));s.fileName='';render();checkDups()},500)}
});
document.addEventListener('change',async e=>{
  const el=e.target;const k=el.dataset.ch;markDirty(el);
  if(el.dataset.actCh==='c-st'){const v=el.value;const q=QUAL_DEFAULT[v];$('#c-q').value=q===true?'1':q===false?'0':'';
    const fu=$('#c-fu');if(v==='Call Later'){if(!fu.value)fu.value=today();$('#c-fu-h').innerHTML='<b>When did the client ask you to call back?</b> Set the time, and the system reminds you then.';$('#c-fut').focus()}
    else if(!S.modal?.fuDone&&['No Answer','Not Available','Send Details WP','Possible Lead'].includes(v)&&!fu.value)fu.value=addDays(today(),1);
    if(NO_REACH.includes(v)&&!S.modal?.fuDone)$('#c-fu-h').innerHTML='<b>Comes back tomorrow automatically</b> as a “↻ Call again” reminder. Change the day only if you agreed on another one.';
    if(['Reserved','Not Interested'].includes(v))fu.value='';$('#c-fu-req').style.display=['Reserved','Not Interested'].includes(v)||(S.modal?.fuDone&&v!=='Call Later')?'none':'';$('#why-box').style.display=v==='Not Interested'?'':'none';
    $('#res-box').style.display=v==='Reserved'?'block':'none';if(v==='Reserved')updResPrice();return}
  if(k==='cal-year'){S.cal.year=+el.value;await loadCal();render();return}
  if(el.dataset.actCh==='lg-type'){$('#lg-ded').value=el.selectedOptions[0].dataset.ded||0;return}
  if(el.dataset.actCh==='py-meth'){const l=$('#py-phone-l');if(l)l.innerHTML=el.value==='Bank transfer'?'Account / IBAN number <i>*</i>':el.value==='Cash'?'Phone number (optional)':el.value==='InstaPay'?'InstaPay number or address <i>*</i>':'Wallet number <i>*</i>';return}
  if(el.dataset.actCh==='r-group'){const m=el.selectedOptions[0]&&el.selectedOptions[0].dataset.mode;if(m)$('#r-att').value=m;return}
  if(el.dataset.actCh==='rr-kind'){await rrKindChange(el.value);return}
  if(el.dataset.actCh==='py-reason'){const b=resBalance(S.modal.res);if(el.value==='overpaid'){$('#py-amt').value=b.over||'';$('#py-close').checked=false}else if(el.value==='cancelled'){$('#py-amt').value=b.paid||'';$('#py-close').checked=true}return}
  if(el.dataset.actCh==='r-course'){if($('#r-edu'))$('#r-edu').style.display=isEdu(el.value)?'':'none';$('#r-round').innerHTML=roundOptions(el.value);$('#r-group').innerHTML=timeOptions('','');updResPrice();return}
  if(el.dataset.actCh==='pg-round'){const r=(S.modal.pend||[]).find(x=>String(x.id)===el.dataset.rid);if(r)$('#pg-group-'+r.id).innerHTML=timeOptions(r.course,el.value);return}
  if(el.dataset.actCh==='r-round'){$('#r-group').innerHTML=timeOptions($('#r-course').value,el.value);return}
  if(el.dataset.actCh==='r-plan'){updResPrice();return}
  if(el.dataset.actCh==='nc-course'){ncCheckDup();return}
  if(el.dataset.actCh==='ms-pick'){const w=$('#ms-why');if(el.value==='__other'){w.value='';w.focus()}else if(el.value)w.value=el.value;if(el.value&&el.value!=='__other'&&/دفع|سحب/.test(el.value)){const r=document.querySelector('input[name=ms-st][value=Withdrawn]');if(r)r.checked=true}return}
  if(el.dataset.actCh==='i-lead'){const o=el.selectedOptions[0];if(o&&o.value){$('#i-name').value=o.dataset.n||'';$('#i-phone').value=o.dataset.p||'';$('#i-course').value=o.dataset.c||''}return}
  if(el.id==='br-logo'&&el.files[0]){const f=el.files[0];const img=new Image();img.onload=()=>{const c=document.createElement('canvas');const sc=Math.min(1,256/Math.max(img.width,img.height));c.width=Math.round(img.width*sc);c.height=Math.round(img.height*sc);c.getContext('2d').drawImage(img,0,0,c.width,c.height);S.brandLogo=c.toDataURL('image/png');$('#br-prev').src=S.brandLogo;URL.revokeObjectURL(img.src)};img.onerror=()=>toast("Couldn't read that image");img.src=URL.createObjectURL(f);return}
  if(el.id==='imp-file'&&el.files[0]){readFile(el.files[0]);return}
  if(!k)return;
  if(k==='period'){S.period=el.value;S.f.page=0;loadView()}
  else if(k.startsWith('f.')){S.f[k.slice(2)]=el.value;S.f.page=0;S.sel.clear();loadView()}
  else if(k==='gf.course'){S.gf.course=el.value;render()}
  else if(k.startsWith('resf.')){S.resf[k.slice(5)]=el.value;loadView()}
  else if(k.startsWith('imp.')){impState()[k.slice(4)]=el.value;render()}
  else if(k==='auto-hour'){const v=+el.value;if(await guard(()=>Q(S.sb.from('settings').upsert([{key:'auto_dist_hour',value:v}])),'Saved ✓'))S.settings.auto_dist_hour=v;render()}
  else if(k==='auto-cap'){const v=el.value?Math.max(1,+el.value):null;await autoSave(el.dataset.id,{daily_cap:v})}
  else if(k==='rf-date'){S.rf.date=el.value||today();loadView()}
  else if(k==='dy-day'){const v=el.value&&el.value<=today()?el.value:today();dyS().day=v;loadView()}
  else if(k==='mt-finr'){S.mt.finRound=el.value;render()}
  else if(k==='mt-plan'){if(!el.value)return;const ok=await guard(()=>Q(S.sb.rpc('mentor_set_plan',{p_entry:+el.dataset.id,p_plan:el.value})),el.value==='inst'?'Installments · 3 slots ✓':'Cash · 1 slot ✓');await mtReloadPay()}
  else if(k==='rd-st'){S.rd.st=el.value;render()}
  else if(k==='rd-ag'){S.rd.ag=el.value;render()}
  else if(k==='ab-round'){S.ab.round=+el.value;S.ab.open=null;await loadAgentBook();render()}
  else if(k==='ab-from'||k==='ab-to'){S.ab[k.slice(3)]=el.value;S.ab.rk='';if(S.ab.from&&S.ab.to&&S.ab.from>S.ab.to){const t=S.ab.from;S.ab.from=S.ab.to;S.ab.to=t}render()}
  else if(k==='rd-loc'){let v=el.value;if(v==='__other'){v=(prompt('Group (place, day, time)')||'').trim();if(!v){el.value='';return}}if(v)await guard(()=>setEntryLoc(+el.dataset.id,v))}
  else if(k==='mr-date'){S.rf.mdate=el.value;loadView()}
  else if(k==='mr-d'){mrRefresh()}
  else if(k==='att-who'){S.att.who=el.value;render()}
  else if(k==='att-month'){S.att.month=el.value||today().slice(0,7);S.d.att=null;loadView()}
  else if(k==='res-status'){const ok=await guard(()=>Q(S.sb.from('reservations').update({status:el.value}).eq('id',el.dataset.id)),'Status updated ✓');if(ok&&['Refunded','Cancelled'].includes(el.value))markSheetRed({reservation_id:el.dataset.id},el.value==='Cancelled'?'withdraw':'refund');loadView()}
});
document.addEventListener('click',async e=>{
  const a=e.target.closest('[data-act]');if(!a)return;
  const act=a.dataset.act,id=a.dataset.id;
  if(ADMIN_ACTS.includes(act)&&!isAdmin()){toast('Only admins can import or export');return}
  if(act==='noop'){e.stopPropagation();return}
  if(act==='chip'){a.closest('.chip').classList.toggle('on',a.checked);return}
  if(act==='bg'){if(e.target===a&&S.modal?.type!=='forcepw')closeModal();return}
  if(act==='fp-save'){forcePwSave();return}
  if(act==='close'){closeModal();return}
  if(act==='menu'){$('#rail').classList.toggle('open');return}
  if(act==='setup')return doSetup();
  if(act==='logout')return logout();
  if(act==='refresh'){if(S.view==='team'||S.view==='config'){await loadRef();render()}else loadView();return}
  if(act==='pw-mine'){S.modal={type:'pw'};openModal(`${mhead('Change my password')}<div class="mb"><div class="field"><label for="pw-new">New password (8+ characters)</label><input class="inp" id="pw-new" type="password" autocomplete="new-password" autofocus></div></div><div class="mf"><button class="btn pri" data-act="pw-save">Save</button><button class="btn" data-act="close">Cancel</button></div>`);return}
  if(act==='pw-save'){const pw=$('#pw-new').value;if(pw.length<8){toast('Use at least 8 characters');return}const {error}=await S.sb.auth.updateUser({password:pw});if(error)toast(errMsg(error));else{toast('Password changed ✓');closeModal()}return}
  if(act.startsWith('rd-')||act.startsWith('mr-')){await roundsClick(act,a,id);return}
  if(act.startsWith('mt-')){await mentoringClick(act,a,id);return}
  if(act.startsWith('dy-')||act.startsWith('give-')||act==='gs-off'){await dailyClick(act,a,id);return}
  // leads
  if(act==='tab'){S.f.tab=a.dataset.k;S.f.page=0;S.sel.clear();loadView()}
  else if(act==='pg'){S.f.page+=+a.dataset.d;loadView();window.scrollTo(0,0)}
  else if(act==='client'){if(id)clientModal(id)}
  else if(act==='call'){e.stopPropagation();callModal(id)}
  else if(act==='fu-quick'){const k=a.dataset.k,pad=n=>String(n).padStart(2,'0');let d=new Date();
    if(k==='h1')d=new Date(Date.now()+3600e3);else if(k==='h2')d=new Date(Date.now()+7200e3);else if(k==='ev')d.setHours(19,0,0,0);else if(k==='tm'){d.setDate(d.getDate()+1);d.setHours(12,0,0,0)}
    if(k==='x'){$('#c-fu').value='';$('#c-fut').value='';return}
    $('#c-fu').value=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());$('#c-fut').value=pad(d.getHours())+':'+pad(d.getMinutes());return}
  else if(act==='rem-open'){S.f.tab='due';S.f.page=0;if(S.view!=='leads')location.hash='leads';else loadView();return}
  else if(act==='rem-alerts'){try{await Notification.requestPermission()}catch(_){}render();return}
  else if(act==='rem-hide'){S.rem.hidden=S.rem.sig;render();return}
  else if(act==='save-call'){a.disabled=true;await saveCall(id);a.disabled=false}
  else if(act==='add-note'){const t=$('#cl-note').value.trim();if(!t)return;if(await guard(()=>addEvent(id,'note',{comment:t}),'Note added ✓'))clientModal(id)}
  else if(act==='join-group'){const l=(await Q(S.sb.from('leads').select('course').eq('id',id).single()));joinGroupModal(id,l.course)}
  else if(act==='save-join'){const g=+$('#jg-g').value;if(!g){toast('Pick a group');return}
    if(await guard(async()=>{await Q(S.sb.from('leads').update({group_id:g}).eq('id',id));await Q(S.sb.from('reservations').update({group_id:g}).eq('lead_id',id).is('group_id',null));await addEvent(id,'group_joined',{data:{group_id:g}})},'Added to group ✓')){closeModal();clientModal(id)}}
  else if(act==='sel'){e.stopPropagation();a.checked?S.sel.add(id):S.sel.delete(id);render()}
  else if(act==='sel-all'){(S.d.leads?.rows||[]).forEach(l=>a.checked?S.sel.add(l.id):S.sel.delete(l.id));render()}
  else if(act==='sel-clear'){S.sel.clear();render()}
  else if(act==='bulk-move'){const to=$('#bulk-to').value;if(!to){toast('Pick an agent');return}const ids=[...S.sel];const rows=(S.d.leads?.rows||[]).filter(l=>S.sel.has(l.id));a.disabled=true;
    if(await guard(async()=>{await Q(S.sb.from('lead_events').insert(rows.map(l=>({lead_id:l.id,type:'reassigned',by:S.me.id,data:{from:l.agent_id,to}}))));await Q(S.sb.from('leads').update({agent_id:to,assigned_at:nowISO()}).in('id',ids))},`Moved ${plural(ids.length,'lead')} to ${pname(to)} ✓`)){S.sel.clear();loadView()}a.disabled=false}
  else if(act==='leads-csv'){toast('Preparing CSV…');const rows=await guard(()=>all(()=>leadsQuery('*').order('created_at',{ascending:false})));if(rows&&rows.length!==undefined)csvDownload('leads-'+today()+'.csv',[['Name','Phone','Governorate','Course','Channel','Status','Interest group','Qualified','Agent','Calls','Last call','Follow-up','Came in'],...rows.map(l=>[l.name,l.phone,l.city,l.course,l.platform,l.status,GR[l.interest_group]||'',l.qualified==null?'':l.qualified?'Yes':'No',pname(l.agent_id),l.calls_count,l.last_call_at?fmtWhen(l.last_call_at):'',l.follow_up||'',dayOf(l.created_at)])])}
  // import
  else if(act==='imp-mode'){impState().mode=a.dataset.k;render()}
  else if(act==='imp-ag'){const s=impState();a.checked?s.selected.add(id):s.selected.delete(id);render()}
  else if(act==='imp-all'){const s=impState();myAgents().forEach(x=>s.selected.add(x.id));render()}
  else if(act==='imp-none'){impState().selected.clear();render()}
  else if(act==='imp-skip'){impState().skipDup=a.checked;render()}
  else if(act==='do-import')doImport();
  else if(act==='auto-on'){const v=a.checked;if(await guard(()=>Q(S.sb.from('settings').upsert([{key:'auto_dist_on',value:v}])),v?'Automatic distribution is ON ✓':'Automatic distribution is OFF'))S.settings.auto_dist_on=v;render()}
  else if(act==='auto-ag'){await autoSave(id,{active:a.checked})}
  else if(act==='auto-co'){const cur=(S.d.auto.rules[id]||{}).courses||[];const k=a.dataset.k;await autoSave(id,{courses:a.checked?[...new Set([...cur,k])]:cur.filter(c=>c!==k)})}
  else if(act==='auto-refresh'){await loadAuto();render()}
  else if(act==='auto-now'){if(!confirm('Read the new numbers from the InstantDM sheet and give them out now, like the daily automatic run?'))return;a.disabled=true;if(await guard(()=>Q(S.sb.rpc('auto_dist_now')),'Started ✓ It takes 1–3 minutes. Press Refresh to see the result.')){await loadAuto();render()}}
  else if(act==='auto-run'){if(!confirm('Give out all the waiting numbers now?'))return;a.disabled=true;const r=await guard(()=>Q(S.sb.rpc('distribute_inbox',{p_force:true})));if(r&&r.given!=null)toast(`Gave out ${r.given} · ${r.waiting} still waiting`);await loadAuto();render()}
  // reservations
  else if(act==='ab-rng'){const k=a.dataset.k,t=today(),d=new Date();S.ab.rk=k;
    if(!k){S.ab.from=S.ab.to=''}else if(k==='today'){S.ab.from=S.ab.to=t}else if(k==='yday'){S.ab.from=S.ab.to=addDays(t,-1)}else if(k==='7'){S.ab.from=addDays(t,-6);S.ab.to=t}
    else if(k==='month'){S.ab.from=dstr(new Date(d.getFullYear(),d.getMonth(),1));S.ab.to=t}else if(k==='lmonth'){S.ab.from=dstr(new Date(d.getFullYear(),d.getMonth()-1,1));S.ab.to=dstr(new Date(d.getFullYear(),d.getMonth(),0))}render()}
  else if(act==='ab-open'){S.ab.open=S.ab.open===a.dataset.k?null:a.dataset.k;render()}
  else if(act==='ab-xls')agentBookXls();
  else if(act==='grp-round'){const r=(await Q(S.sb.from('rounds').select('id,name'))).find(x=>locKey(x.name)===a.dataset.k);if(!S.rd)S.rd={round:null,tab:'all',q:'',st:'',region:'',att:'in',ag:''};if(r){S.rd.round=r.id;S.rd.tab='all'}location.hash='rounds';return}
  else if(act==='grp-new'){if(a.dataset.k)groupModal(null,a.dataset.k,a.dataset.c);else newRoundModal()}
  else if(act==='rn-add'){const b=$('#rn-rows');b.insertAdjacentHTML('beforeend',rnRow());return}
  else if(act==='rn-del'){a.closest('.rn-row').remove();return}
  else if(act==='rn-save')saveRound();
  else if(act==='und-open')undModal(a.dataset.k,a.dataset.c);
  else if(act==='und-save')undSave();
  else if(act==='grp-sync'){a.disabled=true;const n=await guard(()=>syncGroupsFromRounds());a.disabled=false;if(n!==false){toast(n===true||!n?'Everything is already here ✓':plural(n,'group')+' added ✓');loadView()}}
  else if(act==='grp-edit')groupModal(id);
  else if(act==='grp-save'){a.disabled=true;await saveGroup();a.disabled=false}
  else if(act==='grp-clients')groupClientsModal(id);
  else if(act==='gf-all'){S.gf.all=a.checked;render()}
  else if(act==='res-due'){S.resf.due=a.checked;render()}
  else if(act==='pay-add'){e.stopPropagation();payModal(id,a.dataset.l,'payment')}
  else if(act==='refund'){e.stopPropagation();payModal(id,a.dataset.l,a.dataset.k)}
  else if(act==='pay-save'){a.disabled=true;await savePay();a.disabled=false}
  else if(act.startsWith('rr-')){e.stopPropagation();await rrAct(act,a,id)}
  else if(act.startsWith('rq-')){e.stopPropagation();await rqAct(act,a,id)}
  else if(act.startsWith('cal-')){e.stopPropagation();await calAct(act,a,id)}
  else if(act==='proof-view'){e.stopPropagation();openProof(a.dataset.p)}
  else if(act==='proof-attach'){e.stopPropagation();proofAttachModal(a.dataset.t,a.dataset.id)}
  else if(act==='proof-attach-save'){a.disabled=true;await saveProofAttach();a.disabled=false}
  else if(act==='day-xlsx'){dayXlsxModal()}
  else if(act==='dx-go'){const d=$('#dx-day').value;if(!d){toast('Pick the day');return}a.disabled=true;const r=await guard(()=>dayXlsx(d,a));a.disabled=false;if(r)toast(`Google Sheet: ${r.res} reservations · ${r.rf} refunds`)}
  else if(act==='res-sheet'){const r=(S.d.res||[]).find(x=>String(x.id)===String(id));if(!r)return;a.disabled=true;a.textContent='Sending…';const ok=await pushResToSheet(r.id,resSheetExtras(r));if(ok){r.sheet_at=new Date().toISOString()}render()}
  else if(act==='res-xlsx'){a.disabled=true;const n=await guard(()=>exportResXlsx());a.disabled=false;if(n)toast(`${n} reservations ✓`)}
  else if(act==='rr-xlsx'){a.disabled=true;const n=await guard(()=>exportRefundsXlsx());a.disabled=false;if(n)toast(`${n} refunds ✓`)}
  else if(act==='res-csv'){const R=S.d.res||[];csvDownload('reservations-'+today()+'.csv',[['Contract','Client','Phone','Agent','Course','Group','Attendance','Price','Paid (net)','Refunded','Refund due','Remaining','First payment','Method','Date','Status'],...R.map(r=>{const b=resBalance(r);return [r.code,r.client_name,r.phone,pname(r.agent_id),r.course,r.group_id?groupName(r.group_id):'',r.attendance,r.price??'',r.amount,r.refunded||0,b.over||'',b.remain||'',r.payment,r.method,r.res_date,r.status]})])}
  // reports
  else if(act==='rep-add')reportModal(null);
  else if(act==='rep-open')reportModal(id);
  else if(act==='rep-save'){a.disabled=true;await saveReport();a.disabled=false}
  else if(act==='rtab'){S.rf.tab=a.dataset.k;S.d.reports=null;loadView()}
  else if(act==='rep-csv'){const R=S.d.reports?.sum||[];csvDownload('daily-reports-'+today()+'.csv',[['Date','Agent','Leads in','No answer','WhatsApp','Max 2 calls','Qualified','Not qualified','Governorates','Cases','Reservations','Reserved leads came in on','Checklist done','Notes'],...R.map(r=>[r.report_date,pname(r.agent_id),r.received,r.no_answer,r.want_wp,r.max_twice?'Yes':'No',r.qualified,r.not_qualified,(r.governorates||[]).join(' / '),r.cases,r.reservations,r.res_lead_dates,Object.values(r.checklist||{}).filter(Boolean).length+'/'+(r.checklist_items||checklist()).length,r.notes])])}
  // interviews
  else if(act==='in-st'){S.inf.st=a.dataset.k;render()}
  else if(act==='in-xlsx')exportInternsXlsx();
  else if(act==='in-new')internNewModal();
  else if(act==='in-open')internModal(id);
  else if(act==='in-create'){const v=readInternForm();if(!v.name){toast('Enter a name');return}const lid=$('#i-lead')?.value||null;
    const r=await guard(()=>Q(S.sb.from('interns').insert({...v,lead_id:lid,created_by:S.me.id}).select('id').single()),'Added ✓');if(r&&r.id){closeModal();await loadInterns();render();internModal(r.id)}}
  else if(act==='in-save'){const v=readInternForm();if(!v.name){toast('Enter a name');return}if(await guard(()=>Q(S.sb.from('interns').update({...v,updated_at:nowISO()}).eq('id',id)),'Saved ✓')){await loadInterns();render();internModal(id)}}
  else if(act==='in-attempt'){const res=$('#a-res').value,cm=$('#a-cm').value.trim();if(!res){toast('Pick a result');return}if(!cm&&res!=='noshow'){toast('Add your comments');return}
    if(await guard(async()=>{await Q(S.sb.from('intern_interviews').insert({intern_id:+id,date:$('#a-date').value||today(),interviewer:$('#a-by').value.trim(),result:res,comment:cm,created_by:S.me.id}));await Q(S.sb.from('interns').update({updated_at:nowISO()}).eq('id',id))},'Logged ✓')){await loadInterns();render();internModal(id)}}
  else if(act==='in-dec'){const k=a.dataset.k;const note=$('#i-dnote').value.trim();
    if(await guard(()=>Q(S.sb.from('interns').update({status:k,decision_note:note||null,decided_at:k==='pending'?null:nowISO(),updated_at:nowISO()}).eq('id',id)),'Decision saved ✓')){await loadInterns();render();internModal(id)}}
  else if(act==='in-agent'){const i=S.d.interns.find(x=>x.id===+id);S.modal={prefill:{name:i.name,phone:i.phone,intern:true,internId:i.id}};staffModal(null)}
  // team
  else if(act==='copy-link')copyText(location.origin+location.pathname);
  else if(act==='st-new'){S.modal=null;staffModal(null)}
  else if(act==='bulk-new')bulkModal();
  else if(act==='bulk-go')bulkCreate();
  else if(act==='st-edit'){S.modal=null;staffModal(id)}
  else if(act==='gen-pw'){$('#s-pw').value=genPassword()}
  else if(act==='copy-cred')copyText(S._cred||'');
  else if(act==='st-save'){const mid=S.modal?.id;if(!mid)return createAccount();
    const name=$('#s-name').value.trim();if(!name){toast('Name is required');return}
    const v={name,phone:normPhone($('#s-phone').value)||$('#s-phone').value.trim()||null,tl_id:$('#s-tl').value||null,start_date:$('#s-start').value||today(),salary:$('#s-salary').value===''?null:+$('#s-salary').value,notes:$('#s-notes').value.trim()||null,rounds_access:$('#s-rounds').checked,takes_calls:$('#s-calls').checked};
    if(mid!==S.me.id)v.role=$('#s-role').value;
    if(await guard(()=>Q(S.sb.from('profiles').update(v).eq('id',mid)),'Saved ✓')){await loadRef();closeModal();render()}}
  else if(act==='st-deactivate'){const d=$('#s-end').value||today();if(await guard(()=>Q(S.sb.rpc('admin_set_active',{p_user:id,p_active:false,p_date:d})),'Account deactivated ✓')){await loadRef();closeModal();render()}}
  else if(act==='st-activate'){if(await guard(()=>Q(S.sb.rpc('admin_set_active',{p_user:id,p_active:true,p_date:null})),'Account reactivated ✓')){await loadRef();closeModal();render()}}
  else if(act==='st-setpw'){const pw=$('#s-newpw').value.trim();if(pw.length<8){toast('Use at least 8 characters');return}if(await guard(()=>Q(S.sb.rpc('admin_set_password',{p_user:id,p_password:pw})),'Password set ✓ — send it to them'))$('#s-newpw').value=''}
  // shifts & deductions
  else if(act==='att-tab'){S.att.tab=a.dataset.k;render()}
  else if(act==='att-who'){S.att.who=id;render()}
  else if(act==='log-cell')logCellModal(id,a.dataset.d);
  else if(act==='log-add'){const ty=$('#lg-type').value;await addLog(ty,$('#lg-note').value.trim(),$('#lg-ded').value,$('#lg-to').value)}
  else if(act==='log-auto'){const k=a.dataset.k;await addLog(k,'Flagged by the system',logType(k).deduct,'')}
  else if(act==='log-del'){const m=S.modal;if(await guard(()=>Q(S.sb.from('staff_log').delete().eq('id',id)),'Removed ✓')){await loadAtt();render();logCellModal(m.uid,m.d)}}
  else if(act==='att-csv'){const {days,people}=attData();const rows=[['Name','Start','End','Days employed','Weekly off','Leave','Working days','Worked','Absent','Reports','Missing reports','Late reports','Violations','Deduction days','Salary','Deduction EGP','Net']];
    people.forEach(({p,s,daySalary,dedEGP})=>rows.push([p.name,p.start_date,p.end_date||'',s.employed,s.off,s.leave,s.expected,s.present,s.absent,s.reports,s.missing,s.late,s.violations,s.deduct,p.salary||'',daySalary?Math.round(dedEGP):'',p.salary?Math.round(p.salary-dedEGP):'']));
    rows.push([]);rows.push(['Daily log']);rows.push(['Date',...people.map(x=>x.p.name+' '+dm(x.p.start_date))]);
    days.forEach(d=>rows.push([d,...people.map(({byDay})=>{const c=byDay[d];return c.state==='N'?'':[...c.entries.map(e=>logType(e.type).label+(e.note?': '+e.note:'')+(+e.deduction?' (-'+e.deduction+')':'')),...c.auto.map(k=>logType(k).label+' (system)')].join(' + ')})]));
    csvDownload('shifts-deductions-'+S.att.month+'.csv',rows)}
  // settings
  else if(act==='nc-open')newClientModal();
  else if(act==='of-new')offerModal();
  else if(act==='of-edit')offerModal(+a.dataset.id);
  else if(act==='of-save')offerSave();
  else if(act==='of-toggle'){const o=(S.offers||[]).find(x=>x.id===+a.dataset.id);if(o&&await guard(()=>Q(S.sb.from('course_offers').update({active:!o.active}).eq('id',o.id)),o.active?'Offer stopped':'Offer resumed')){await loadRef();render()}}
  else if(act==='of-del'){const o=(S.offers||[]).find(x=>x.id===+a.dataset.id);if(o&&confirm('Delete the offer "'+(o.title||o.course)+'"? Reservations already made keep their price.')&&await guard(()=>Q(S.sb.from('course_offers').delete().eq('id',o.id)),'Offer deleted')){await loadRef();render()}}
  else if(act==='ins-by'){S.ins.by=a.dataset.k;render()}
  else if(act==='ins-open'){const id=+a.dataset.id;S.ins.open=S.ins.open===id?null:id;render()}
  else if(act==='bk-xls')backupXls(a.dataset.d).catch(e=>toast(errMsg(e)));
  else if(act==='bk-now'){if(await guard(()=>S.sb.rpc('take_backup').then(r=>{if(r.error)throw r.error}),'Backup saved ✓')){await loadBackups();render()}}
  else if(act==='nc-save')ncSave();
  else if(act==='course-new'){if(await guard(()=>Q(S.sb.from('courses').insert({name:'New course '+(S.courses.length+1)})),'Course added — rename it and save')){await loadRef();render()}}
  else if(act==='course-save'){const cp=$('#co-p-'+id).value===''?null:+$('#co-p-'+id).value;const v={name:$('#co-n-'+id).value.trim(),parent:$('#co-par-'+id)?($('#co-par-'+id).value||null):undefined,price:cp,cash_price:cp,inst_price:$('#co-i-'+id).value===''?null:+$('#co-i-'+id).value,active:$('#co-a-'+id).checked};if(!v.name)return;if(await guard(()=>Q(S.sb.from('courses').update(v).eq('id',id)),'Saved ✓')){await loadRef();clearDirty(a)}}
  else if(act==='group-new'){if(!S.courses.length){toast('Add a course first');return}if(await guard(()=>Q(S.sb.from('groups').insert({course:S.courses[0].name,name:'Round '})),'Group added — fill it in and save')){await loadRef();render()}}
  else if(act==='group-save'){const v={course:$('#gr-c-'+id).value,name:$('#gr-n-'+id).value.trim(),location:$('#gr-l-'+id).value.trim()||null,start_date:$('#gr-s-'+id).value||null,capacity:$('#gr-k-'+id).value===''?null:+$('#gr-k-'+id).value,active:$('#gr-a-'+id).checked};if(!v.name)return;if(await guard(()=>Q(S.sb.from('groups').update(v).eq('id',id)),'Saved ✓')){await loadRef();render()}}
  else if(act==='br-default'){S.brandLogo='';$('#br-prev').src=DEFAULT_LOGO}
  else if(act==='br-save'){const cur=brand();const v={name:$('#br-name').value.trim()||'Sales Department',sub:$('#br-sub').value.trim(),logo:S.brandLogo!=null?S.brandLogo:(S.settings.brand&&S.settings.brand.logo)||''};
    if(await guard(()=>Q(S.sb.from('settings').upsert([{key:'brand',value:v}])),'Branding saved ✓')){S.brandLogo=null;S.brandPub=v;S.settings.brand=v;applyBrand();clearDirty(a);if(!document.querySelector('[data-sv].dirty'))render()}}
  else if(act==='lt-new'){markDirty(a);$('#lt-body').insertAdjacentHTML('beforeend',`<tr data-key=""><td><input class="inp lt-label" placeholder="e.g. Late to shift" aria-label="Name"></td><td><select class="inp lt-kind" aria-label="Kind"><option value="violation">Violation</option><option value="leave">Leave</option></select></td><td><input type="number" step="0.25" min="0" class="inp num lt-ded" value="0" style="width:110px" aria-label="Deduction"></td><td><button class="btn sm ghost" data-act="lt-del" aria-label="Remove">✕</button></td></tr>`)}
  else if(act==='lt-del'){markDirty(a);a.closest('tr').remove()}
  else if(act==='sv'){const k=a.dataset.k;const lines=q=>$(q).value.split('\n').map(x=>x.trim()).filter(Boolean);let value;
    if(k==='platforms'){value=lines('#set-platforms');if(!value.length){toast('Add at least one channel');return}}
    else if(k==='checklist')value=lines('#set-check');
    else if(k==='report_deadline'){value=$('#set-deadline').value||'00:00';const ov=$('#set-open').value||'23:30';await Q(S.sb.from('settings').upsert([{key:'report_open',value:ov}]));S.settings.report_open=ov}
    else if(k==='refund_rules'){const pct=+$('#rf-pct').value;if(!(pct>=0&&pct<=100)){toast('The percent must be between 0 and 100');return}value={keep_before_start:Math.max(0,+$('#rf-keep').value||0),pct_after_start:pct}}
    else if(k==='log_types'){value=[...document.querySelectorAll('#lt-body tr')].map(tr=>{const label=tr.querySelector('.lt-label').value.trim();return {key:tr.dataset.key||label.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'')||('t'+Date.now()),label,kind:tr.querySelector('.lt-kind').value,deduct:+tr.querySelector('.lt-ded').value||0}}).filter(t=>t.label);
      document.querySelectorAll('#lt-body tr').forEach((tr,n)=>{if(!tr.dataset.key&&value[n])tr.dataset.key=value[n].key})}
    else return;
    if(await guard(()=>Q(S.sb.from('settings').upsert([{key:k,value}])),'Saved ✓')){S.settings[k]=value;clearDirty(a)}}
  else if(act==='off-save'||act==='off-def-save'){
    const fresh=await Q(S.sb.from('settings').select('*').in('key',['staff_off','weekly_off']));if(fresh==null)return;fresh.forEach(r=>S.settings[r.key]=r.value);
    let row;if(act==='off-save'){const v=$('#off-'+id).value;const m=Object.assign({},staffOff());if(v==='def')delete m[id];else m[id]=v==='none'?[]:[+v];row={key:'staff_off',value:m}}
    else{const v=$('#off-def').value;row={key:'weekly_off',value:v==='none'?[]:[+v]}}
    if(await guard(()=>Q(S.sb.from('settings').upsert([row])),'Day off saved ✓')){S.settings[row.key]=row.value;S.d.att=null;clearDirty(a)}}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#modal-root').innerHTML&&S.modal?.type!=='forcepw')closeModal()});
document.addEventListener('dragover',e=>{const d=e.target.closest&&e.target.closest('#drop');if(d){e.preventDefault();d.classList.add('over')}});
document.addEventListener('dragleave',e=>{const d=e.target.closest&&e.target.closest('#drop');if(d)d.classList.remove('over')});
document.addEventListener('drop',e=>{const d=e.target.closest&&e.target.closest('#drop');if(d){e.preventDefault();d.classList.remove('over');const f=e.dataTransfer.files[0];if(f)readFile(f)}});
window.addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(S.me&&h&&h!==S.view){S.view=h;closeModal();$('#rail')?.classList.remove('open');render();loadView()}});
boot();
