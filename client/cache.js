/* Session-scoped, bounded cache. Network writes always go to the server. */
(function(global){
'use strict';
class ReadCache {
 constructor(storage,{clock=Date.now,maxEntries=64,maxChars=850000,maxAge=86400000}={}){this.storage=storage;this.clock=clock;this.maxEntries=maxEntries;this.maxChars=maxChars;this.maxAge=maxAge;this.key='social_read_v2';this.scope='';this.rows=new Map;this.pending=new Map;this.epoch=0}
 select(scope){if(this.scope===scope)return;this.epoch++;this.scope=scope;this.rows.clear();this.pending.clear();try{const o=JSON.parse(this.storage.getItem(this.key)||'null');if(o?.scope===scope&&scope)for(const [k,v] of o.rows||[])if(v&&this.clock()-v.at<=this.maxAge)this.rows.set(k,v)}catch{}if(!scope)this.clear()}
 save(){if(!this.scope)return;try{let text=JSON.stringify({scope:this.scope,rows:[...this.rows]});while(this.rows.size>this.maxEntries||text.length>this.maxChars){this.rows.delete(this.rows.keys().next().value);text=JSON.stringify({scope:this.scope,rows:[...this.rows]})}this.storage.setItem(this.key,text)}catch{}}
 get(key){const x=this.rows.get(key);if(x&&this.clock()-x.at<=this.maxAge)return x;if(x)this.rows.delete(key);return null}
 put(key,data,epoch=this.epoch){if(epoch!==this.epoch||!this.scope)return;this.rows.delete(key);this.rows.set(key,{at:this.clock(),data});this.save()}
 remove(key){if(this.rows.delete(key))this.save()}
 clear(){this.epoch++;this.rows.clear();this.pending.clear();try{this.storage.removeItem(this.key)}catch{}}
 invalidate(predicate){this.epoch++;this.pending.clear();for(const k of this.rows.keys())if(predicate(k))this.rows.delete(k);this.save()}
 async fresh(key,fetcher){if(this.pending.has(key))return this.pending.get(key);const epoch=this.epoch;let promise;promise=Promise.resolve().then(fetcher).then(v=>{this.put(key,v,epoch);return v}).finally(()=>{if(this.pending.get(key)===promise)this.pending.delete(key)});this.pending.set(key,promise);return promise}
 read(key,fetcher,{ttl=30000,onChange=()=>{},onError=()=>{}}={}){const hit=this.get(key);if(!hit)return this.fresh(key,fetcher);if(this.clock()-hit.at>=ttl){const epoch=this.epoch;this.fresh(key,fetcher).then(v=>{if(epoch===this.epoch&&JSON.stringify(v)!==JSON.stringify(hit.data))onChange(v)}).catch(e=>{if(epoch===this.epoch)onError(e)})}return Promise.resolve(hit.data)}
}
global.SocialReadCache=ReadCache;
// Ephemeral module snapshots: bounded, per-session, cloned to prevent edits from mutating cache.
class ModuleReadCache extends ReadCache {
 constructor(opts={}){super(null,{maxEntries:40,maxChars:900000,maxAge:45000,...opts})}
 save(){while(this.rows.size>this.maxEntries||JSON.stringify([...this.rows]).length>this.maxChars)this.rows.delete(this.rows.keys().next().value)}
 put(k,v,epoch){super.put(k,JSON.parse(JSON.stringify(v)),epoch)}
 peek(k){const x=this.get(k);return x?JSON.parse(JSON.stringify(x.data)):null}
}
global.PuppyModuleCache=ModuleReadCache;
})(typeof window!=='undefined'?window:globalThis);
