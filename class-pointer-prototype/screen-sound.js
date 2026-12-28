'use strict';
/* Screen-share sound for Class Pointer.
   Teacher: a "Sound" switch (remembered on this computer) asks the browser to share the tab's or screen's sound
   with the picture. The 🔍 View step redraws the picture on a canvas, so the sound track is added back to what is sent.
   Boy: the lesson video plays the sound. If the browser blocks sound until a click, a "Tap for sound" button shows;
   he can mute it for himself. The teacher's own preview stays muted (no echo). */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.ClassPointerScreenSound=api;
})(typeof window!=='undefined'?window:null,function(){
  const KEY='classPointerShareSound',MUTE_KEY='classPointerLessonMuted';
  function store(){try{return typeof localStorage!=='undefined'?localStorage:null}catch(_){return null}}
  function wanted(){const s=store();try{return !!s&&s.getItem(KEY)==='1'}catch(_){return false}}
  function setWanted(on){const s=store();try{s&&s.setItem(KEY,on?'1':'0')}catch(_){}return !!on}
  /* Adds the sound request to the getDisplayMedia options. Chrome/Edge: a tab shares its own sound; the whole screen shares
     the computer's sound on Windows and ChromeOS; a single window has no sound. The teacher keeps hearing it himself. */
  function displayOptions(options,on){
    const out=Object.assign({},options);
    if(!on){out.audio=false;return out}
    out.audio={echoCancellation:false,noiseSuppression:false,autoGainControl:false,suppressLocalAudioPlayback:false};
    out.systemAudio='include';
    return out;
  }
  function audioTracks(stream){try{return (stream&&stream.getAudioTracks&&stream.getAudioTracks())||[]}catch(_){return[]}}
  function hasSound(stream){return audioTracks(stream).some(track=>track.readyState!=='ended')}
  /* The stream to send: the (maybe cropped) picture plus the captured sound. Same stream back when nothing needs adding. */
  function withSound(videoStream,captured,MediaStreamCtor){
    const sound=audioTracks(captured);
    if(!videoStream||!sound.length||videoStream===captured)return videoStream;
    if(audioTracks(videoStream).length)return videoStream;
    const Ctor=MediaStreamCtor||(typeof MediaStream!=='undefined'?MediaStream:null);
    if(!Ctor)return videoStream;
    return new Ctor([...videoStream.getVideoTracks(),...sound]);
  }
  function soundNote(on,captured){
    if(!on)return'';
    return hasSound(captured)?' Sound is shared too.':' No sound is shared: in the picker, choose a Chrome tab and turn on "Also share tab audio".';
  }
  /* Boy's side: one button on the stage. */
  function createListener(video,button){
    let muted=false;try{muted=store()?.getItem(MUTE_KEY)==='1'}catch(_){}
    let blocked=false,current=null;
    function paint(){
      const show=!!current&&hasSound(current);
      button.hidden=!show;
      if(!show)return;
      const silent=blocked||muted;
      button.textContent=silent?'🔇 Tap for sound':'🔊 Sound on';
      button.setAttribute('aria-pressed',silent?'false':'true');
      button.title=silent?'Turn on the lesson sound':'Mute the lesson sound for you';
    }
    async function play(){
      if(!current)return;
      video.muted=muted||!hasSound(current);
      try{await video.play();blocked=false}
      catch(error){
        if(error&&error.name==='NotAllowedError'&&!video.muted){blocked=true;video.muted=true;try{await video.play()}catch(_){}}
        else if(!error||error.name!=='AbortError')throw error;
      }
      paint();
    }
    button.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();
      if(blocked){blocked=false;muted=false}else muted=!muted;
      try{store()?.setItem(MUTE_KEY,muted?'1':'0')}catch(_){}
      play().catch(()=>{});
    });
    return{
      attach(stream){current=stream||null;blocked=false;if(!current){video.muted=true;paint();return Promise.resolve()}return play()},
      clear(){current=null;blocked=false;video.muted=true;paint()},
      state(){return{muted,blocked,shown:!button.hidden}}
    };
  }
  return{wanted,setWanted,displayOptions,hasSound,withSound,soundNote,createListener};
});
