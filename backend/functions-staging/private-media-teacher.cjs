'use strict';
// May this teacher open a recording of this boy? Used by private-media-url.js (the owner and administrators are let in before this).
// The same file is in backend/functions and backend/functions-staging.
const WS='b3-2026',ID=/^[A-Za-z0-9_-]{1,100}$/;

// The boy's classes. A boy with a class on his profile: that class, as always. Boys added by a teacher or by the import never get
// one there (their class is only in their memberships), so for them: their active memberships. This only finds the class;
// teacherMayRead still checks the teacher, the class and the boy's own row in that class.
async function ownerClassIds(db,ownerId){
  const profile=await db.ref(`b3Games/students/${ownerId}/profile`).get(),own=String(profile.child('classId').val()||'');
  if(own)return [own];
  const rows=(await db.ref(`b3Games/students/${ownerId}/memberships`).get()).val()||{};
  return [...new Set(Object.values(rows).filter(m=>m&&m.active!==false&&m.workspaceId===WS&&ID.test(String(m.classId||''))).map(m=>String(m.classId)))];
}

// `classId`: the class named in the path (Class Gallery), '' for the boy's own recordings.
async function teacherMayRead(db,uid,ownerId,classId,trace){
  const no=reason=>{if(trace)trace.reason=reason;return false;};
  const classIds=classId?[classId]:await ownerClassIds(db,ownerId);
  if(!classIds.length)return no('student-profile-has-no-class');
  if(trace)trace.classId=classIds.join(',');
  const teacher=await db.ref(`b3Games/workspaces/${WS}/teachers/${uid}`).get();
  if(teacher.child('active').val()!==true)return no('teacher-not-active');
  const mine=classIds.filter(id=>teacher.child('classIds/'+id).val()===true);
  if(!mine.length)return no('teacher-not-assigned-to-class');
  for(const id of mine){
    const [classActive,ownerMember]=await Promise.all([
      db.ref(`b3Games/workspaces/${WS}/classes/${id}/active`).get(),
      db.ref(`b3Games/workspaces/${WS}/classes/${id}/members/${ownerId}`).get()
    ]);
    // The boy's membership row existing also proves the class exists.
    if(classActive.val()===false)no('class-inactive');
    else if(!ownerMember.exists()||ownerMember.child('active').val()===false)no('student-not-active-member-of-class');
    else return true;
  }
  return false;
}
module.exports={ownerClassIds,teacherMayRead};
