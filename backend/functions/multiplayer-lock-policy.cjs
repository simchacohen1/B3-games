'use strict';

// Server-side version of the activity and class lock checks used by game-gate.js. Open or closed right now comes from the one
// timetable per class (class-day.cjs, the same file the pages use).
const day = require('./class-day.cjs');
const TOOL = 'multiplayer-center';

// The class's own lock, without the owner's emergency lock (the callers check that one themselves).
// classRow = { access, siteEnabled, schedule } of a class outside B3; schedule = multiplayerCenter/.../classes/<c>/schedule.
function classOpen({ classId, settings, classRow, date = new Date() }) {
  const row = classRow || {};
  return day.isOpen({ classId, settings: { classAccess: (settings || {}).classAccess }, access: row.access, siteEnabled: row.siteEnabled, schedule: row.schedule }, date.getTime());
}
function scheduledOpen(settings, classId, date = new Date()) { return classOpen({ classId, settings, date }); }

function allowsMultiplayer(args) { return allowsTool({ ...args, tool: TOOL }); }

// The same checks for any one tool (Class Activities uses it with tool 'class-activities').
function allowsTool({ tool = TOOL, actorRole, classId, studentId, settings = {}, classRow = {}, date = new Date() }) {
  if (actorRole === 'teacher') return true; // Caller must verify the active class assignment.
  if (settings.games?.[tool] === false || settings.classGames?.[classId]?.[tool] === false) return false;
  if (classId !== 'et' && classId !== 'wt') {
    if (settings.siteEnabled === false) return false;
    if (Number(classRow.access?.stars?.[tool]) > date.getTime()) return true; // starred: open while the class is locked
    return classOpen({ classId, settings, classRow, date });
  }
  const overrideList = String(settings.classLockedGameOverride?.[classId] || '').split(',').map(value => value.trim());
  const overrideUntil = Number(settings.classLockedGameOverrideUntil?.[classId]?.[tool]) || 0;
  const classOverride = overrideList.includes(tool) && (!overrideUntil || overrideUntil > date.getTime());
  if (classOverride || settings.studentGameOverrides?.[studentId]?.[tool] === true) return true;
  return settings.siteEnabled !== false && scheduledOpen(settings, classId, date);
}

module.exports = { allowsMultiplayer, allowsTool, classOpen, scheduledOpen };
