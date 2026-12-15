import type {Course,Data,OfflineConfig,Pause,Run,Sequence,Session,Student} from './types';

export interface SessionPack {
 kind:'orun-session-v1';post:'A'|'B';sessionId:string;createdAt:number;transferKey:string;
 session:Session;sequence:Sequence;courses:Course[];students:Student[];
}
export interface TimeEntry {id:string;studentId:string;courseId:string;start:number;end:number;pauses:Pause[];}
export interface TimesPack {kind:'orun-times-v1';post:'A'|'B';sessionId:string;createdAt:number;runs:TimeEntry[];}

const unique=(values:string[])=>new Set(values).size===values.length;
export function classNumbers(data:Data,name:string){
 return Object.fromEntries(data.students.filter(p=>p.className===name).map((p,i)=>[p.id,i+1]));
}
/** Le poste enseignant possède la liste entière, même si la leçon exclut des absents. */
export function teacherNumbers(data:Data,session:Session,name:string){
 return {...session.classNumbers,...classNumbers(data,name)};
}
export function alphabeticalStudents(data:Data,sessionId:string):Student[]{
 const session=data.sessions.find(s=>s.id===sessionId);
 if(!session)throw new Error('Leçon introuvable.');
 return data.students.filter(s=>session.studentIds.includes(s.id))
  .sort((a,b)=>a.lastName.localeCompare(b.lastName,'fr',{sensitivity:'base'})||a.firstName.localeCompare(b.firstName,'fr',{sensitivity:'base'})||a.id.localeCompare(b.id));
}
export function splitAlphabetical(data:Data,sessionId:string,selectedA?:string[]):{A:string[];B:string[]}{
 const ids=alphabeticalStudents(data,sessionId).map(s=>s.id);
 const a=selectedA===undefined?ids.slice(0,Math.ceil(ids.length/2)):selectedA;
 if(!unique(a)||a.some(id=>!ids.includes(id)))throw new Error('Répartition inconnue ou répétée.');
 return {A:ids.filter(id=>a.includes(id)),B:ids.filter(id=>!a.includes(id))};
}
/** Per-lesson organization stays in the lesson, so a return to an older lesson
 * does not lose the key needed to read the QR codes from that lesson. */
export function planLessonDevices(data:Data,sessionId:string,mode:1|2|3,selectedA?:string[],newKey?:()=>string):
 {data:Data;config:OfflineConfig}{
 const session=data.sessions.find(s=>s.id===sessionId);
 if(!session)throw new Error('Leçon introuvable.');
 if(![1,2,3].includes(mode))throw new Error('Nombre d’appareils invalide.');
 if(data.runs.some(r=>r.sessionId===sessionId)&&session.deviceMode&&mode!==session.deviceMode)
  throw new Error('Cette leçon contient déjà des chronos. Conservez son mode pour ne pas mélanger les résultats.');
 const all=alphabeticalStudents(data,sessionId).map(s=>s.id);
 if(mode>1&&!all.length)throw new Error('Ajoutez les élèves à la classe avant de préparer les tablettes.');
 if(mode===3&&selectedA&&session.deviceGroupA&&data.runs.some(r=>r.sessionId===sessionId)&&(selectedA.length!==session.deviceGroupA.length||selectedA.some(id=>!session.deviceGroupA!.includes(id))))throw new Error('Cette leçon contient des chronos : conservez la répartition A/B. Créez une autre leçon pour la changer.');
 const saved=session.deviceGroupA;
 const isValid=!!saved&&saved.length>0&&saved.length<all.length&&new Set(saved).size===saved.length&&saved.every(id=>all.includes(id));
 const groups=mode===3?splitAlphabetical(data,sessionId,selectedA??(isValid?saved:undefined)):
  {A:all,B:[] as string[]};
 if(mode===3&&(!groups.A.length||!groups.B.length))throw new Error('La répartition doit contenir des élèves dans chaque groupe.');
 const key=mode===1?session.deviceKey:session.deviceKey||(newKey?newKey():crypto.randomUUID().replace(/-/g,'').repeat(2));
 if(mode>1&&(!key||!/^([a-f0-9]{64})$/.test(key)))throw new Error('Clé de transfert invalide.');
 const updated:Session={...session,classNumbers:teacherNumbers(data,session,session.className??data.students.find(p=>all.includes(p.id))?.className??''),deviceMode:mode,deviceKey:key,deviceGroupA:groups.A,deviceGroupB:groups.B};
 return {data:{...data,sessions:data.sessions.map(s=>s.id===sessionId?updated:s)},
  config:mode===1?{post:'solo',sessionId,studentIds:[]}:
   {post:'C',sessionId,studentIds:all,groupA:groups.A,groupB:groups.B,devices:mode,transferKey:key,importedPosts:[]}};
}
export function createSessionPack(data:Data,sessionId:string,post:'A'|'B',studentIds:string[],transferKey:string):SessionPack{
 const session=data.sessions.find(s=>s.id===sessionId),sequence=data.sequences.find(q=>q.id===session?.sequenceId);
 if(!session||!sequence||!studentIds.length||!transferKey||!unique(studentIds)||studentIds.some(id=>!session.studentIds.includes(id)))throw new Error('Préparation de séance invalide.');
 const courses=session.courseIds.map(id=>data.courses.find(c=>c.id===id));
 if(courses.some(c=>!c))throw new Error('Carte introuvable dans la séance.');
 const numbers=teacherNumbers(data,session,session.className??sequence.classes[0]);
 return {kind:'orun-session-v1',post,sessionId,createdAt:Date.now(),transferKey,
  session:{...session,classNumbers:Object.fromEntries(studentIds.map(id=>[id,numbers[id]])),poseDeposeTasks:undefined,studentIds:[...studentIds]},sequence:{...sequence,classes:[session.className||sequence.classes[0]]},
  // Les iPads de chronométrage n'ont besoin que du prénom et de l'initiale.
  courses:(courses as Course[]).map(({map:_map,...course})=>course),students:studentIds.map(id=>data.students.find(s=>s.id===id)!).filter(Boolean).map(s=>({...s,lastName:s.lastName.charAt(0).toUpperCase()}))};
}
export function validateSessionPack(value:unknown):SessionPack{
 const p=value as SessionPack;
 if(!p||p.kind!=='orun-session-v1'||!['A','B'].includes(p.post)||typeof p.transferKey!=='string'||!/^([a-f0-9]{64})$/.test(p.transferKey)||
  !p.session||p.session.id!==p.sessionId||!p.sequence||p.sequence.id!==p.session.sequenceId||!Array.isArray(p.students)||!Array.isArray(p.courses)||
  !p.students.length||!unique(p.students.map(s=>s.id))||!unique(p.courses.map(c=>c.id))||
  !unique(p.session.studentIds)||!p.session.studentIds.every(id=>p.students.some(s=>s.id===id))||
  !p.session.courseIds.every(id=>p.courses.some(c=>c.id===id)))throw new Error('Fichier de répartition invalide.');
 if(p.session.classNumbers){const nums=p.session.studentIds.map(id=>p.session.classNumbers![id]);if(nums.some(n=>!Number.isSafeInteger(n)||n<1)||new Set(nums).size!==nums.length)throw new Error('Numéros de classe invalides.');}
 return p;
}
export function importSessionPack(data:Data,input:unknown,config?:OfflineConfig):{data:Data;config:OfflineConfig}{
 const p=validateSessionPack(input);
 const existing=data.sessions.find(s=>s.id===p.sessionId);
 const fromTablet=!!config&&['A','B','AB'].includes(config.post)&&config.sessionId===p.sessionId;
 if(existing&&!fromTablet&&existing.deviceKey!==p.transferKey)throw new Error('Cette leçon existe déjà avec une autre clé. Utilisez sa préparation d’origine.');
 if(fromTablet&&config!.transferKey!==p.transferKey)throw new Error('Préparation incompatible : les fichiers A et B ne proviennent pas de la même séance.');
 if(existing&&(existing.sequenceId!==p.session.sequenceId||existing.name!==p.session.name||
  existing.date!==p.session.date||existing.className!==p.session.className||
  JSON.stringify(existing.courseIds)!==JSON.stringify(p.session.courseIds)))throw new Error('Préparation incompatible avec la leçon présente sur cet iPad.');
 const groupA=fromTablet?(config!.groupA??(config!.post==='A'?config!.studentIds:[])):[];
 const groupB=fromTablet?(config!.groupB??(config!.post==='B'?config!.studentIds:[])):[];
 const opposite=p.post==='A'?groupB:groupA;
 if(p.students.some(s=>opposite.includes(s.id)))throw new Error('Un élève est affecté aux deux groupes. Réexportez A et B depuis le poste C.');
 const nextA=p.post==='A'?p.session.studentIds:groupA;
 const nextB=p.post==='B'?p.session.studentIds:groupB;
 if(fromTablet&&data.runs.some(r=>r.sessionId===p.sessionId&&(
  groupA.includes(r.studentId)&&!nextA.includes(r.studentId)||groupB.includes(r.studentId)&&!nextB.includes(r.studentId))))
  throw new Error('Cette préparation modifierait un groupe qui contient déjà des chronos.');
 const studentIds=[...new Set([...nextA,...nextB])];
 const byId=<T extends {id:string}>(previous:T[],incoming:T[])=>{
  const map=new Map(previous.map(x=>[x.id,x]));
  for(const item of incoming)if(!map.has(item.id))map.set(item.id,item);
  return [...map.values()];
 };
 const next={...data,students:byId(data.students,p.students),sequences:byId(data.sequences,[p.sequence]),
  sessions:data.sessions.some(s=>s.id===p.sessionId)?data.sessions.map(s=>s.id===p.sessionId?{...s,classNumbers:{...s.classNumbers,...p.session.classNumbers},studentIds:[...new Set([...s.studentIds,...studentIds])]}:s):[...data.sessions,{...p.session,studentIds}],courses:byId(data.courses,p.courses),version:data.version+1,updatedAt:Date.now()};
 return {data:next,config:{post:nextA.length&&nextB.length?'AB':p.post,sessionId:p.sessionId,studentIds,groupA:nextA,groupB:nextB,transferKey:p.transferKey,devices:p.session.deviceMode===2?2:3}};
}
export function exportTimes(data:Data,config:OfflineConfig,post?:'A'|'B'):TimesPack{
 const source=post??(config.post==='A'||config.post==='B'?config.post:undefined);
 if(!source||!['A','B','AB'].includes(config.post))throw new Error('Choisissez le groupe de chronos A ou B.');
 const assigned=source==='A'?(config.groupA??(config.post==='A'?config.studentIds:[])):(config.groupB??(config.post==='B'?config.studentIds:[]));
 if(!assigned.length)throw new Error(`Le groupe ${source} n’est pas installé sur cet appareil.`);
 const runs=data.runs.filter(r=>r.sessionId===config.sessionId&&assigned.includes(r.studentId));
 if(runs.some(r=>r.end===undefined))throw new Error('Des chronos sont encore en cours. Arrêtez-les avant cet export.');
 return {kind:'orun-times-v1',post:source,sessionId:config.sessionId,createdAt:Date.now(),
  runs:runs.map(r=>({id:r.id,studentId:r.studentId,courseId:r.courseId,start:r.start,end:r.end!,pauses:r.pauses}))};
}
export function mergeTimes(data:Data,config:OfflineConfig,input:unknown):{data:Data;added:number;matched:number;withoutCorrection:number}{
 const p=input as TimesPack;
 if(config.post!=='C'||!p||p.kind!=='orun-times-v1'||!['A','B'].includes(p.post)||p.sessionId!==config.sessionId||
  !Array.isArray(p.runs)||!unique(p.runs.map(r=>r.id)))throw new Error('Fichier chrono invalide ou appartenant à une autre leçon.');
 const session=data.sessions.find(s=>s.id===config.sessionId);
 if(!session)throw new Error('La leçon centrale est introuvable.');
 const assigned=new Set(p.post==='A'?config.groupA:config.groupB);
 if(!assigned.size)throw new Error('La répartition alphabétique de cette tablette est absente.');
 const removed=new Set(data.audit.filter(event=>event.action==='removeResult').map(event=>event.runId));
 const incoming=p.runs.filter(run=>!removed.has(run.id));
 for(const r of incoming){
  if(!r||!assigned.has(r.studentId)||!session.studentIds.includes(r.studentId)||!session.courseIds.includes(r.courseId)||
   typeof r.id!=='string'||!r.id||!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.end<r.start||
   !Array.isArray(r.pauses)||r.pauses.some(q=>!Number.isFinite(q.start)||!Number.isFinite(q.end)||q.end!<q.start||q.start<r.start||q.end!>r.end))
   throw new Error('Chrono incohérent ou élève affecté à la mauvaise tablette.');
  const existing=data.runs.find(x=>x.id===r.id);
  if(existing&&(existing.studentId!==r.studentId||existing.courseId!==r.courseId||existing.start!==r.start||
   existing.end!==r.end||JSON.stringify(existing.pauses)!==JSON.stringify(r.pauses)))
   throw new Error('Conflit entre deux versions du même chrono. Import annulé.');
  const sameRoute=data.runs.find(x=>x.sessionId===p.sessionId&&x.studentId===r.studentId&&x.courseId===r.courseId&&x.end!==undefined);
  if(sameRoute&&sameRoute.id!==r.id&&(sameRoute.start!==r.start||sameRoute.end!==r.end||JSON.stringify(sameRoute.pauses)!==JSON.stringify(r.pauses)))
   throw new Error('Un chrono différent existe déjà pour cette carte et cet élève. Import annulé : vérifiez la séance.');
 }
 const addedRuns:Run[]=incoming.filter(r=>!data.runs.some(x=>x.id===r.id||x.sessionId===p.sessionId&&x.studentId===r.studentId&&x.courseId===r.courseId&&x.start===r.start&&x.end===r.end)).map(r=>{
  const course=data.courses.find(c=>c.id===r.courseId)!;
  return {...r,sessionId:p.sessionId,courseSnapshot:structuredClone(course),errors:null,manualLevel:null,revision:0};
 });
 const all=[...data.runs,...addedRuns];
 let matched=0,withoutCorrection=0;
 for(const r of all.filter(r=>r.sessionId===p.sessionId&&assigned.has(r.studentId)&&r.end!==undefined)){
  const ordered=all.filter(x=>x.sessionId===r.sessionId&&x.studentId===r.studentId&&x.courseId===r.courseId&&x.end!==undefined)
   .sort((a,b)=>a.start-b.start||a.id.localeCompare(b.id));
  const attempt=ordered.findIndex(x=>x.id===r.id)+1;
  const correction=(data.offlineCorrections||[]).find(c=>c.sessionId===r.sessionId&&c.studentId===r.studentId&&c.courseId===r.courseId&&c.attempt===attempt);
  if(correction){r.errors=correction.errors;matched++;}else if(r.errors===null)withoutCorrection++;
 }
 return {data:{...data,runs:all,version:data.version+1,updatedAt:Date.now()},added:addedRuns.length,matched,withoutCorrection};
}
