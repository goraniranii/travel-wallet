/* Travel Wallet V2 — local-only transactional ledger.
   IndexedDB is authoritative; localStorage is a recovery mirror and V1 migration source. */
(function (root) {
  'use strict';
  const clone = x => JSON.parse(JSON.stringify(x));
  const token = () => root.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
  // Ignore view selection and last-save timestamp when comparing actual ledger content.
  const ledger = d => JSON.stringify([d.budgets,d.entries]);
  const now = () => new Date().toISOString();
  const MAX_POINTS=30, MAX_HISTORY_CHARS=8000000, MIRROR_HISTORY_CHARS=650000;
  function capped(points, count=MAX_POINTS, limit=MAX_HISTORY_CHARS) {
    const seen=new Set(); let total=0; const out=[];
    for(const p of points) {
      if(!p || seen.has(p.token))continue;
      seen.add(p.token);const n=JSON.stringify(p).length;
      // Only keep complete points. Leave room for the primary ledger.
      if(out.length>=count || total+n>limit)continue;
      total+=n;out.push(p);
    }
    return out;
  }
  function point(state, rev, reason, parent=null) {
    return {token:token(),rev,parent,at:now(),reason,state:clone(state)};
  }
  function validPoint(p,validate) {
    if(!p||typeof p.token!=='string'||!Number.isSafeInteger(p.rev)||p.rev<0)throw Error('invalid revision');
    return {token:p.token,rev:p.rev,parent:typeof p.parent==='string'?p.parent:null,at:typeof p.at==='string'?p.at:now(),reason:typeof p.reason==='string'?p.reason:'복구 기록',state:validate(p.state)};
  }
  function validBundle(b,validate) {
    if(!b||b.format!==1||!Array.isArray(b.history))throw Error('invalid bundle');
    const current=validPoint(b.current,validate);
    const history=[];
    for(const q of b.history.slice(0,MAX_POINTS)) {try{history.push(validPoint(q,validate));}catch{}}
    return {format:1,current,history:capped(history),backup:b.backup&&typeof b.backup.at==='string'&&typeof b.backup.token==='string'?{at:b.backup.at,token:b.backup.token}:null,
      review:typeof b.review==='string'?b.review:null};
  }
  function applyOperation(base,op) {
    if(!op)return {ok:true,unchanged:true};
    const next=clone(base.state);
    if(op.kind==='add') {
      const old=next.entries.find(e=>e.id===op.item.id);
      if(old)return same(old,op.item)?{ok:true,unchanged:true}:{ok:false,conflict:true};
      next.entries.push(clone(op.item));
    }else if(op.kind==='edit'||op.kind==='delete'){
      const i=next.entries.findIndex(e=>e.id===op.expected.id);
      if(i<0||!same(next.entries[i],op.expected))return {ok:false,conflict:true};
      if(op.kind==='edit')next.entries[i]={...next.entries[i],...op.changes};
      else next.entries.splice(i,1);
    }else if(op.kind==='budget'){
      const b=next.budgets[op.account],old=Object.hasOwn(b,op.currency)?b[op.currency]:null;
      if(old!==op.expected)return {ok:false,conflict:true};
      b[op.currency]=op.amount;
    }else if(op.kind==='replace'){
      if(base.token!==op.expectedToken)return {ok:false,conflict:true};
      return {ok:true,state:clone(op.state)};
    }else throw Error('invalid operation');
    if(op.view){next.active=op.view.active;next.currency=op.view.currency;}
    return {ok:true,state:next};
  }
  function openDB(idb,name) {
    return new Promise(resolve=>{
      if(!idb){resolve(null);return;}
      let done=false,req;
      const finish=db=>{if(done){db?.close();return;}done=true;clearTimeout(timer);resolve(db);};
      const timer=setTimeout(()=>finish(null),3500);
      try{req=idb.open(name,1);}catch{finish(null);return;}
      req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('ledger'))db.createObjectStore('ledger');};
      req.onsuccess=()=>finish(req.result);
      req.onerror=()=>finish(null);
      req.onblocked=()=>finish(null);
    });
  }
  class WalletVault {
    constructor({key,validate,empty,storage,indexedDB,locks}) {
      this.key=key;this.mirrorKey=key+'-protected-v2';this.dbName=key+'-ledger-v2';
      this.validate=validate;this.empty=clone(empty);this.storage=storage;this.idb=indexedDB;this.locks=locks;
      this.db=null;this.bundle=null;this.mode='checking';this.mirrorOK=false;this.legacyOK=false;this.queue=Promise.resolve();
    }
    readLocal() {
      let mraw=null,lraw=null,readable=true,mirror=null,legacy=null,invalidMirror=false,invalidLegacy=false;
      try{if(!this.storage)throw Error('no storage');mraw=this.storage.getItem(this.mirrorKey);lraw=this.storage.getItem(this.key);}
      catch{readable=false;}
      if(mraw!==null)try{mirror=validBundle(JSON.parse(mraw),this.validate);}catch{invalidMirror=true;}
      if(lraw!==null)try{legacy=this.validate(JSON.parse(lraw));}catch{invalidLegacy=true;}
      return {mraw,lraw,readable,mirror,legacy,invalidMirror,invalidLegacy};
    }
    reconcile(raw,local) {
      let primary=null,invalidDB=false;
      if(raw!==undefined&&raw!==null)try{primary=validBundle(raw,this.validate);}catch{invalidDB=true;}
      const mirror=local.mirror;let b=primary||mirror;
      if(!b){
        if(this.bundle)throw Error('previous storage disappeared');
        if((invalidDB||local.invalidMirror||local.invalidLegacy)&&!local.legacy)throw Error('corrupt');
        b={format:1,current:point(local.legacy||this.empty,0,local.legacy?'기존 기록 가져오기':'처음 시작'),history:[],backup:null,review:(invalidDB||local.invalidMirror)?'보호 사본을 읽을 수 없어 확인 가능한 이전 기록을 열었어요. 최신 JSON 백업과 비교해 주세요.':null};
      } else {
        b=clone(b);
        if(this.mode==='indexeddb'&&!primary && (mirror||invalidDB)) b.review='주 저장소를 확인하지 못해 보조 저장소의 기록을 사용했어요. 기록과 백업을 확인해 주세요.';
        if(primary&&mirror&&primary.current.token!==mirror.current.token){
          const p=primary.current,m=mirror.current;
          const desc=m.parent===p.token||mirror.history.some(h=>h.token===p.token);
          if(m.rev>p.rev&&desc){
            b=clone(mirror);b.history=capped([...b.history,...primary.history]);
          }else if(ledger(m.state)!==ledger(p.state)&&!b.history.some(h=>h.token===m.token||ledger(h.state)===ledger(m.state))){
            b.history=capped([{...m,reason:'보조 저장소에서 발견된 별도 기록'},...b.history,...mirror.history]);
            // Preserve both branches, then give the authoritative branch a new monotonic revision.
            b.current=point(p.state,Math.max(p.rev,m.rev)+1,'저장소 충돌 확인',p.token);
            b.review='저장소에 서로 다른 기록이 발견되어 복구 내역에 보관했어요. 최신 기록을 확인해 주세요.';
          }
        }
        if(mirror?.backup&&(!b.backup||mirror.backup.at>b.backup.at))b.backup=mirror.backup;
        if(primary?.backup&&(!b.backup||primary.backup.at>b.backup.at))b.backup=primary.backup;
        // Old V1/V2 tabs can write the legacy key; never replace new authoritative data with that snapshot.
        // Capture a differing legacy ledger for explicit review, even if an older snapshot is already present.
        if(local.legacy&&ledger(local.legacy)!==ledger(b.current.state)&&!b.history.some(h=>ledger(h.state)===ledger(local.legacy))){
          b.history=capped([point(local.legacy,b.current.rev,'이전 버전/별도 탭에서 발견된 기록'),...b.history]);
          b.review='이전 버전 또는 다른 탭의 별도 기록을 복구 내역에 보관했어요. 이전 탭은 닫고 최신 화면을 사용해 주세요.';
        }
        if(local.invalidLegacy)b.review='이전 저장 데이터 일부를 읽을 수 없어요. 현재 기록을 확인하고 원본 JSON을 백업해 주세요.';
        if(local.invalidMirror||invalidDB)b.review='저장소 한 곳의 데이터에 문제가 있어 정상 사본을 확인했어요. 백업을 권장해요.';
      }
      return b;
    }
    calculate(raw,local,action) {
      let b;
      try{b=this.reconcile(raw,local);}catch(e){
        if(e.message!=='corrupt'||action?.kind!=='replace'||!action.allowCorrupt)throw e;
        // Preserve unreadable bytes when possible. A valid user-selected backup is the only recovery source here.
        if(local.invalidMirror){try{this.storage.setItem(this.mirrorKey+'-unreadable',local.mraw);}catch(e){throw Error('cannot preserve unreadable data');}}
        b={format:1,current:point(this.empty,0,'복구 준비'),history:[],backup:null,review:'손상된 원본 대신 선택한 JSON으로 복원했어요.'};
        action={...action,expectedToken:b.current.token};
      }
      let result={ok:true,unchanged:true};
      if(action?.kind==='backup'){
        b.backup={at:action.at,token:action.token};result={ok:true,unchanged:true};
      }else if(action?.kind==='ack'){
        b.review=null;
      }else if(action){
        result=applyOperation(b.current,action);
        if(result.ok&&!result.unchanged){
          const data=this.validate(result.state);
          data.savedAt=now();
          const previous={...b.current,reason:action.reason||'변경 전 기록'};
          b.history=capped([previous,...b.history]);
          b.current=point(data,b.current.rev+1,action.reason||'기록 저장',previous.token);
        }
      }
      return {bundle:b,result,local};
    }
    // The whole read / compare / write is in one readwrite IndexedDB transaction.
    // This serializes concurrent tabs even if Web Locks are not supported.
    transaction(action) {
      return new Promise((resolve,reject)=>{
        let tx,calc,fail;
        try{
          // Request stricter durability when the browser implements transaction options.
          try{tx=this.db.transaction('ledger','readwrite',{durability:'strict'});}catch{tx=this.db.transaction('ledger','readwrite');}
          const store=tx.objectStore('ledger'),get=store.get('bundle');
          get.onsuccess=()=>{
            try{
              calc=this.calculate(get.result,this.readLocal(),action);
              if(!same(get.result,calc.bundle))store.put(calc.bundle,'bundle');
            }catch(e){fail=e;try{tx.abort();}catch{}}
          };
          tx.oncomplete=()=>calc?resolve(calc):reject(Error('empty transaction'));
          tx.onabort=()=>reject(fail||tx.error||Error('transaction aborted'));
          tx.onerror=()=>{ /* onabort handles the failed transaction */ };
        }catch(e){reject(e);}
      });
    }
    writeMirror(calc,required=false) {
      const b=calc.bundle;
      this.mirrorOK=false;this.legacyOK=false;
      try{
        const before=this.readLocal();
        if(!before.readable)throw Error('storage unavailable');
        if(required&&before.mraw!==calc.local.mraw)throw Error('concurrent mirror write');
        // Do not overwrite a more recent protected mirror from another tab.
        if(before.mirror&&(before.mirror.current.rev>b.current.rev ||
          (before.mirror.current.rev===b.current.rev&&before.mirror.current.token!==b.current.token&&before.mraw!==calc.local.mraw))){
          if(required)throw Error('concurrent mirror write');
          return;
        }
        // Avoid overwriting a newly arrived legacy write that has not yet been preserved.
        const legacyChanged=before.lraw!==calc.local.lraw;
        const trimmed={...b,history:capped(b.history,12,MIRROR_HISTORY_CHARS)};
        let raw=JSON.stringify(trimmed);
        // Try a smaller complete history if quota is tight, never discard the current state.
        if(raw!==before.mraw){
          let history=trimmed.history;
          while(true){
            raw=JSON.stringify({...b,history});
            try{this.storage.setItem(this.mirrorKey,raw);break;}
            catch(e){if(!history.length)throw e;history=history.slice(0,Math.floor(history.length/2));}
          }
          if(required)calc.bundle.history=history;
        }
        this.mirrorOK=this.storage.getItem(this.mirrorKey)===raw;
        if(required&&this.mirrorOK)calc.bundle.history=JSON.parse(raw).history;
        if(!this.mirrorOK)throw Error('mirror verification failed');
        if(!before.invalidLegacy&&!legacyChanged){
          const legacy=JSON.stringify(b.current.state);
          if(before.lraw!==legacy)this.storage.setItem(this.key,legacy);
          this.legacyOK=this.storage.getItem(this.key)===legacy;
        }
      }catch(e){if(required&&!this.mirrorOK)throw e;}
    }
    async init() {
      this.db=await openDB(this.idb,this.dbName);
      if(this.db){
        this.mode='indexeddb';this.db.onversionchange=()=>{this.db?.close();this.db=null;this.mode='error';};
      }else this.mode='local';
      return this.run(null);
    }
    run(action) {
      const job=async()=>{
        const guarded=async()=>{
          if(this.mode==='error')throw Error('database closed');
          if(this.mode==='indexeddb'){
            // If a previously opened authoritative DB fails, stop writes rather than diverge.
            const calc=await this.transaction(action);
            this.bundle=calc.bundle;this.writeMirror(calc);
            return {...calc.result,bundle:clone(this.bundle),mode:this.mode,mirrorOK:this.mirrorOK,legacyOK:this.legacyOK};
          }
          if(this.mode!=='local')throw Error('not ready');
          const local=this.readLocal();
          if(!local.readable)throw Error('storage unavailable');
          // Local-only fallback is not authoritative when IndexedDB is inaccessible.
          // Do not allow silent replacement from an in-memory stale snapshot.
          const calc=this.calculate(undefined,local,action);
          this.writeMirror(calc,true);this.bundle=calc.bundle;
          return {...calc.result,bundle:clone(this.bundle),mode:this.mode,mirrorOK:this.mirrorOK,legacyOK:this.legacyOK};
        };
        // Also serialize the mirror updates across tabs, and fallback writes where supported.
        if(this.locks?.request)return this.locks.request(this.dbName,guarded);
        return guarded();
      };
      const p=this.queue.then(job,job);this.queue=p.catch(()=>{});return p;
    }
  }
  const api={WalletVault,applyOperation,validBundle,ledger,capped};
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.TravelWalletStorage=api;
})(typeof globalThis!=='undefined'?globalThis:this);
