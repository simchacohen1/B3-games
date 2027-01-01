'use strict';
// The content of a story that may not be in this public repository (Story 3, issue 1591), read from a private storage bucket.
// Gives makeService (core.cjs) its two parts: story3 (the content, or null) and mediaUrl (a short-lived address of one picture or recording).
// `bucket` is a Google Cloud Storage bucket with public access blocked; `folder` holds story3.json and media/.
const KEEP=10*60*1000,RETRY=30*1000,WAIT=6000;      // the content is read again after 10 minutes, or 30 seconds after a failure
const LINK=15*60*1000,REUSE=5*60*1000;              // an address works for 15 minutes and is handed out for the first 5, so always at least 10 are left
const NAME=/^[a-z0-9][a-z0-9-]*\.(webp|m4a)$/;
function privateStory({bucket,folder,now=Date.now,wait=WAIT,log=console.error}){
 let content=null,until=0,asking=null;const links=new Map();
 const usable=d=>d&&d.story===3&&Array.isArray(d.steps)&&Array.isArray(d.audio)&&d.audio.length===d.steps.length&&Array.isArray(d.words)&&Array.isArray(d.paras);
 async function read(){
  let timer;const late=new Promise((_,no)=>{timer=setTimeout(()=>no(Error('timeout')),wait)});
  try{
   const [file]=await Promise.race([bucket.file(folder+'/story3.json').download(),late]),d=JSON.parse(file.toString('utf8'));
   if(!usable(d))throw Error('unexpected content');
   content=d;until=now()+KEEP;
  }catch(e){
   // Stories 1 and 2 ask for this too: a storage problem must never stop them, so it is only "not ready" (or the copy read before).
   log('yiddishStory3',String(e.code||e.message).slice(0,80));until=now()+RETRY;
  }finally{clearTimeout(timer)}
  return content;
 }
 return {
  story3:async()=>now()<until?content:(asking||=read().finally(()=>{asking=null})),
  mediaUrl:async name=>{
   if(!NAME.test(String(name)))throw Error('Invalid media name.');
   const old=links.get(name);if(old&&now()-old.at<REUSE)return old.url;
   const at=now(),url=bucket.file(folder+'/media/'+name).getSignedUrl({version:'v4',action:'read',expires:at+LINK}).then(r=>r[0]);
   links.set(name,{at,url});url.catch(()=>{if(links.get(name)?.url===url)links.delete(name)});return url;
  }};
}
module.exports={privateStory};
