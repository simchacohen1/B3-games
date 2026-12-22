'use strict';

function safeQuestion(q){
  if(typeof q==='string')return q;
  if(!q||typeof q!=='object')return null;
  const out={};
  for(const key of ['q','question','choices','options','image','audio'])if(q[key]!==undefined)out[key]=q[key];
  // Students may see the prompt and choices, but never the answer or answer key.
  return out;
}

function isActiveStudentAccess(identity,classSnap,memberSnap){
  return identity?.b3StudentRole==='student'
    && Boolean(identity.b3StudentId)
    && Boolean(identity.b3ClassId)
    && classSnap?.exists?.()
    && classSnap.child('active').val()===true
    && classSnap.child('toolGrants/game-show').val()===true
    && memberSnap?.exists?.()
    && memberSnap.child('active').val()===true;
}

function canAcceptStudentBuzz(current,now){
  return Boolean(current)
    && current.roundActive===true
    && !current.buzzedBy
    && current.narrationLocked!==true
    && Number(now)>=(Number(current.buzzUnlockAt)||0);
}

// ---- Fair buzzer: the earliest PRESS wins, not the earliest arrival ----
const BUZZ_WINDOW_MS=300;   // how long to keep collecting presses after the first one arrives
const MAX_PRESS_LAG_MS=2000; // a press is never credited as older than this, so a made-up time gains little
const CLOCK_SLACK_MS=500;   // a page's estimate of the server clock may run slightly ahead

// The press time to credit, or null when the claimed time must be refused.
function creditedPressTime(current,claimed,now){
  const openAt=Number(current?.buzzUnlockAt)||0;
  if(claimed===undefined||claimed===null)return now; // a page loaded before this change
  if(typeof claimed!=='number'||!Number.isFinite(claimed))return null;
  if(claimed<openAt||claimed>now+CLOCK_SLACK_MS)return null;
  return Math.min(now,Math.max(claimed,now-MAX_PRESS_LAG_MS));
}

// Same split as teamsFor() in game-show/team-modes.js.
function teamOf(name,current){
  const i=Object.keys(current.scores||{}).sort((a,b)=>a.localeCompare(b)).indexOf(name);
  return i<0?null:i%2===0?'A':'B';
}
function teamAllowsBuzz(current,name){
  if(!current.teamMode)return true;
  const c=current.contestants;
  if(!c||(c.A!==name&&c.B!==name))return false;
  return !current.stealTeam||teamOf(name,current)===current.stealTeam;
}
const buzzRound=current=>String(current.roundToken||(String(current.buzzOpenAt||0)+':'+(current.qIndex||0)));

// Records one press. Returns the updated game, or undefined when it is refused.
function recordBuzz(current,name,claimed,now){
  if(!canAcceptStudentBuzz(current,now)||!teamAllowsBuzz(current,name))return undefined;
  const at=creditedPressTime(current,claimed,now);
  if(at===null)return undefined;
  if(current.revealDelayOn&&!current.teamMode){
    // The teacher's screen picks from this pool after its own window.
    current.buzzPool=current.buzzPool||{};
    if(current.buzzPool[name])return undefined;
    current.buzzPool[name]=at;
    return current;
  }
  const round=buzzRound(current);
  if(!current.buzzWindow||current.buzzWindow.round!==round)current.buzzWindow={round,openedAt:now,presses:{}};
  current.buzzWindow.presses=current.buzzWindow.presses||{};
  if(current.buzzWindow.presses[name]===undefined)current.buzzWindow.presses[name]=at;
  return current;
}

// Ends the window and names the earliest press. Returns undefined when there is nothing left to settle.
function settleBuzz(current){
  const w=current?.buzzWindow;
  if(!w||current.roundActive!==true||current.buzzedBy||w.round!==buzzRound(current))return undefined;
  const order=Object.entries(w.presses||{}).sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0]));
  if(!order.length)return undefined;
  const name=order[0][0],round=String(current.buzzOpenAt||0)+':'+(current.qIndex||0);
  if(current.lastWinnerRound!==round){current.lastWinnerStreak=current.lastWinner===name?(Number(current.lastWinnerStreak)||0)+1:1;current.lastWinner=name;current.lastWinnerRound=round;}
  current.buzzedBy=name;current.selectedPlayer=name;
  if(current.teamMode)current.helperName=null;
  else{current.answeredPlayers=current.answeredPlayers||{};current.answeredPlayers[name]=true;}
  current.buzzWindow=null;
  return current;
}

module.exports={safeQuestion,isActiveStudentAccess,canAcceptStudentBuzz,BUZZ_WINDOW_MS,creditedPressTime,recordBuzz,settleBuzz};
