'use strict';
// My Files has its own lock (issue 1586). The page itself is tested in e2e/my-files-own-lock.spec.ts; here: the rules, the Home button,
// and that the worksheets page is not a way into his saved files or a free whiteboard.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/\r\n/g,'\n');
const L=require('../shared/one-lock.js'),server=require('../backend/functions/one-lock-server.cjs'),core=require('../student-lock-core.js');
const NOW=Date.parse('2026-12-29T17:00:00Z'); // a Tuesday, 12:00 in New York
const on={on:true,at:5,by:'x'},off={on:false,at:6,by:'x'};
const day={a:{start:'09:00',end:'15:00'}};
const ask=(record,item='my-files')=>L.evaluate({emergency:false,classes:{c:L.withTimes(record,Object.fromEntries(L.DAYS.map(d=>[d,day])))}},item,NOW).open;

test('the new lock: closed until opened, open with the Tools group, and closed again by itself inside an open group',()=>{
  assert.equal(L.categoryOf('my-files',null,null),'tools');
  assert.equal(ask(null),false);
  assert.equal(ask({class:{every:{p1:{items:{'my-files':on}}}}}),true);
  assert.equal(ask({class:{every:{p1:{open:{tools:on}}}}}),true);
  assert.equal(ask({class:{every:{p1:{open:{tools:on},items:{'my-files':off}}}}}),false);
  // It says nothing about the whiteboard, and Class Pointer says nothing about it.
  assert.equal(ask({class:{every:{p1:{items:{'my-files':off}}}}},'class-pointer'),true);
});

test('two classes: the one in class time decides; a boy in no class has nothing open',async()=>{
  const db={'b3Games/students/s/memberships':{a:{workspaceId:'b3-2026',classId:'one',active:true},b:{workspaceId:'b3-2026',classId:'two',active:true}},
    'multiplayerCenter/workspaces/b3-2026/classes/two/schedule':{days:{tue:day}},
    'b3Games/workspaces/b3-2026/oneLock/one':{free:{every:{s1:{start:'08:00',end:'20:00',items:{'my-files':on}}}}}};
  const boy=(studentId='s',classId='one')=>server.forBoy({get:async p=>db[p]??null},{workspaceId:'b3-2026',studentId,classId,item:'my-files',now:NOW}).then(v=>v.open);
  assert.equal(await boy(),false);
  db['b3Games/workspaces/b3-2026/oneLock/two']={class:{every:{p1:{items:{'my-files':on}}}}};
  assert.equal(await boy(),true);
  assert.equal(await boy('nobody',''),false);
  db['b3Games/siteSettings']={siteEnabled:false};
  assert.equal(await boy(),false);
});

test('the old Locks panel has its own My Files padlock, apart from Class Pointer',()=>{
  const locked=core.evaluateStudent([core.withDefaults({features:{'my-files':{locked:true}}},'c')],NOW);
  assert.ok(core.FEATURES.some(f=>f.id==='my-files'));
  assert.equal(locked['class-pointer'].locked,false);
  for(const folder of ['functions','functions-staging'])assert.equal(read('backend/'+folder+'/student-lock-core.js'),read('student-lock-core.js'));
});

// index.html: which of the two buttons a signed-in boy sees.
function home({oneLock=null,locked=false,student=true}={}){
  const html=read('index.html'),start=html.indexOf('let savedFilesLockWatched=false;'),end=html.indexOf('const GUEST_TOOL_INFO=',start);
  assert.ok(start>0&&end>start);
  const nodes={};const el=id=>nodes[id]||(nodes[id]={hidden:null,classList:{toggle(_,value){nodes[id].hidden=value}}});
  const window={B3OneLockClient:{isOpen:(state,id)=>state.open.includes(id)},B3StudentLock:{oneLock:()=>oneLock,isLocked:()=>locked,onChange(){}}};
  const context={window,el,isAuthorizedTeacher:false,isGuest:()=>false,isStudentPreview:false,myStudentId:student?'s':'',myClassId:student?'c':''};
  vm.runInNewContext(html.slice(start,end)+'\nrenderStudentSavedFilesLink();',context);
  return{files:!nodes.studentSavedFilesLink.hidden,sheets:!nodes.studentWorksheetsLink.hidden};
}
test('Home: no My files button while it is closed, and the worksheets keep a button of their own',()=>{
  assert.deepEqual(home({oneLock:{open:[]}}),{files:false,sheets:true});
  assert.deepEqual(home({oneLock:{open:['my-files']}}),{files:true,sheets:false});
  assert.deepEqual(home({locked:true}),{files:false,sheets:true});
  assert.deepEqual(home({student:false}),{files:false,sheets:false});
  assert.match(read('index.html'),/id="studentWorksheetsLink"[^>]*href="class-pointer-prototype\/worksheet\.html"/);
});

test('the worksheets page has no library, no folders, no upload and no way to a whiteboard',()=>{
  const html=read('class-pointer-prototype/worksheet.html');
  assert.match(html,/<html lang="en" data-only="worksheets">/);
  for(const id of ['addPdf','newFolder','mfNav','viewGrid','sortBy'])assert.equal(html.includes('id="'+id+'"'),false,id);
  assert.doesNotMatch(html,/type="file"|href="(my-files|classroom|student-whiteboard)/);
  assert.match(html,/game-gate\.js\?v=[\w-]+" data-game-id="class-pointer"/);
  assert.match(html,/student-lock\.js\?v=[\w-]+" data-feature="class-pointer"/);
  const js=read('class-pointer-prototype/my-files.js');
  assert.match(js,/if\(only\)return await loadSheets\(quiet\)/);
  assert.match(js,/file\.sheetId&&sent\.has\(file\.sheetId\)/,'only files of a worksheet the server says was sent');
  assert.match(js,/only\?Saved\.worksheets\.read\(file\.sheetId\):store\.readPdf\(file\)/,'the PDF is the teacher\'s own');
});
