/*
 * SCHOOL SCHEDULE: the boys' Master Schedule 5787 (Nigri, 2026-2027), and the ONE answer to "is this open right now?" for a
 * class that follows it. All times are New York (Eastern) time, the time the schedule is written in. Never the boy's own clock:
 * callers pass `now` (the school clock when there is one). Times shown to a boy are formatted by the caller in his own time zone.
 *
 * The rules (owner, 15 Dec 2026):
 *   1. Games are open at RECESS only: a block the schedule calls "Break" that is at least MIN_RECESS_MINUTES long, and Lunch.
 *      Shorter breaks (the 5-minute transition after davening) and unlabeled gaps between classes count as class time.
 *   2. During class time the games are closed. The rest of the site follows the schedule too only when the class's
 *      "whole site" switch is on (schedule.site === true); otherwise the learning tools stay open in class.
 *   3. The teacher can open or close more (one override: games or everything). It lasts until the next recess starts, and is
 *      ignored once any recess has started after it was set: the schedule always takes over again at recess.
 *   4. Outside the school day (before the first block, after the last one) the class is open, and a teacher's close still counts
 *      until the next recess.
 *   5. A day with no classes at all for this class (Sunday for B1-B6, Shabbos) is open all day, whatever a teacher set.
 * The owner's emergency lock, a tool switched off for the class or the boy, and daily game minutes are checked by the caller and
 * still win.
 *
 * Saved per class next to its meeting times (multiplayerCenter/workspaces/<w>/classes/<c>/schedule):
 *   school   "b5-et"          which class of the Master Schedule this class follows (missing = old rules, nothing changes)
 *   site     true|false       the whole site follows the schedule (true) or only the games (false, the default)
 *   override { state: "open"|"closed", scope: "games"|"all", at: ms, until: ms }   the teacher's one change, until next recess
 *
 * backend/functions/school-schedule.cjs and backend/functions-staging/school-schedule.cjs are copies of this file;
 * tests/school-schedule.test.cjs keeps them equal. The data below was copied from "Master Schedule 5787 BEH.pdf" (pages 6-25).
 * Block kinds: c = class, b = break, l = lunch, t = transition break, o = other (for example "daven independently").
 */
(function (root) {
  'use strict';
  var TZ = 'America/New_York';
  var DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var DAY_NAMES = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Shabbos' };
  // A "Break" shorter than this is a transition, not recess. B3's breaks between classes are 10 minutes, B5's and B8's 15.
  var MIN_RECESS_MINUTES = 10;
  var YEAR = '5787 / 2026-2027';

  var CLASSES = {
    "b1-et": { name: "B1 ET", days: {
      mon: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "b", ""], ["09:30", "10:15", "c", "Kriah"], ["10:15", "10:30", "b", ""], ["10:30", "11:10", "c", "Yahadus/Parsha/Halacha"], ["11:10", "11:15", "b", ""], ["11:15", "12:00", "c", "Chumash/Chayeinu/Ksiva"]],
      tue: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "b", ""], ["09:30", "10:15", "c", "Kriah"], ["10:15", "10:30", "b", ""], ["10:30", "11:10", "c", "Yahadus/Parsha/Halacha"], ["11:10", "11:15", "b", ""], ["11:15", "12:00", "c", "Chumash/Chayeinu/Ksiva"]],
      wed: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "b", ""], ["09:30", "10:15", "c", "Kriah"], ["10:15", "10:30", "b", ""], ["10:30", "11:10", "c", "Yahadus/Parsha/Halacha"], ["11:10", "11:15", "b", ""], ["11:15", "12:00", "c", "Chumash/Chayeinu/Ksiva"]],
      thu: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "b", ""], ["09:30", "10:15", "c", "Kriah"], ["10:15", "10:30", "b", ""], ["10:30", "11:10", "c", "Yahadus/Parsha/Halacha"], ["11:10", "11:15", "b", ""], ["11:15", "12:00", "c", "Chumash/Chayeinu/Ksiva"]],
      fri: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "b", ""], ["09:30", "10:15", "c", "Kriah"], ["10:15", "10:30", "b", ""], ["10:30", "11:10", "c", "Yahadus/Parsha/Halacha"], ["11:10", "11:15", "b", ""], ["11:15", "12:00", "c", "Chumash/Chayeinu/Ksiva"]]
    } },
    "b1-wt": { name: "B1 WT", days: {
      mon: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "b", ""], ["13:00", "13:45", "c", "Kriah"], ["13:45", "14:00", "b", ""], ["14:00", "14:45", "c", "Chumash"], ["14:45", "14:50", "b", ""], ["14:50", "15:30", "c", "Yahadus/Ksiva"]],
      tue: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "b", ""], ["13:00", "13:45", "c", "Kriah"], ["13:45", "14:00", "b", ""], ["14:00", "14:45", "c", "Chumash"], ["14:45", "14:50", "b", ""], ["14:50", "15:30", "c", "Yahadus/Ksiva"]],
      wed: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "b", ""], ["13:00", "13:45", "c", "Kriah"], ["13:45", "14:00", "b", ""], ["14:00", "14:45", "c", "Chumash"], ["14:45", "14:50", "b", ""], ["14:50", "15:30", "c", "Parsha/Chayeinu"]],
      thu: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "b", ""], ["13:00", "13:45", "c", "Kriah"], ["13:45", "14:00", "b", ""], ["14:00", "14:45", "c", "Chumash"], ["14:45", "14:50", "b", ""], ["14:50", "15:30", "c", "Parsha/Chayeinu"]],
      fri: [["11:00", "11:40", "c", "Davening"], ["11:40", "11:45", "b", ""], ["11:45", "12:30", "c", "Kriah"], ["12:30", "12:45", "b", ""], ["12:45", "13:25", "c", "Pisgam/Niggun"], ["13:25", "13:30", "b", ""], ["13:30", "14:15", "c", "Parsha/Shabbos Party/Pessukim"]]
    } },
    "b2-et": { name: "B2 ET", days: {
      mon: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Chumash"], ["10:15", "10:25", "b", ""], ["10:25", "11:10", "c", "Chumash"], ["11:10", "11:20", "b", ""], ["11:20", "12:00", "c", "Parsha"], ["12:00", "12:45", "l", ""], ["12:45", "13:30", "c", "Halacha/Yahadus"], ["13:30", "13:40", "b", ""], ["13:40", "14:20", "c", "Kriah/Ksiva"]],
      tue: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Chumash"], ["10:15", "10:25", "b", ""], ["10:25", "11:10", "c", "Chumash"], ["11:10", "11:20", "b", ""], ["11:20", "12:00", "c", "Parsha"], ["12:00", "12:45", "l", ""], ["12:45", "13:30", "c", "Halacha/Yahadus"], ["13:30", "13:40", "b", ""], ["13:40", "14:20", "c", "Kriah/Yiddish"]],
      wed: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Chumash"], ["10:15", "10:25", "b", ""], ["10:25", "11:10", "c", "Chumash"], ["11:10", "11:20", "b", ""], ["11:20", "12:00", "c", "Parsha"], ["12:00", "12:45", "l", ""], ["12:45", "13:30", "c", "Halacha/Yahadus"], ["13:30", "13:40", "b", ""], ["13:40", "14:20", "c", "Kriah/Ksiva"]],
      thu: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Chumash"], ["10:15", "10:25", "b", ""], ["10:25", "11:10", "c", "Chumash"], ["11:10", "11:20", "b", ""], ["11:20", "12:00", "c", "Parsha"], ["12:00", "12:45", "l", ""], ["12:45", "13:30", "c", "Halacha/Yahadus"], ["13:30", "13:40", "b", ""], ["13:40", "14:20", "c", "Kriah/Yiddish"]],
      fri: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Nigunim/Shoroshim Quiz"], ["10:15", "10:25", "b", ""], ["10:25", "11:10", "c", "Dvar Torah"], ["11:10", "11:20", "b", ""], ["11:20", "12:00", "c", "Pisgam/Toldos Chabad"]]
    } },
    "b2-wt": { name: "B2 WT", days: {
      mon: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:00", "13:45", "c", "Chumash"], ["13:45", "13:50", "b", ""], ["13:50", "14:35", "c", "Chumash"], ["14:35", "14:45", "b", ""], ["14:45", "15:30", "c", "Parsha"], ["15:30", "16:15", "l", ""], ["16:15", "17:00", "c", "Halacha/Yahadus"], ["17:00", "17:10", "b", ""], ["17:10", "17:50", "c", "Kriah/Ksiva"]],
      tue: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:00", "13:45", "c", "Chumash"], ["13:45", "13:50", "b", ""], ["13:50", "14:35", "c", "Chumash"], ["14:35", "14:45", "b", ""], ["14:45", "15:30", "c", "Parsha"], ["15:30", "16:15", "l", ""], ["16:15", "17:00", "c", "Halacha/Yahadus"], ["17:00", "17:10", "b", ""], ["17:10", "17:50", "c", "Kriah/Yiddish"]],
      wed: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:00", "13:45", "c", "Chumash"], ["13:45", "13:50", "b", ""], ["13:50", "14:35", "c", "Chumash"], ["14:35", "14:45", "b", ""], ["14:45", "15:30", "c", "Parsha"], ["15:30", "16:15", "l", ""], ["16:15", "17:00", "c", "Halacha/Yahadus"], ["17:00", "17:10", "b", ""], ["17:10", "17:50", "c", "Kriah/Ksiva"]],
      thu: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:00", "13:45", "c", "Chumash"], ["13:45", "13:50", "b", ""], ["13:50", "14:35", "c", "Chumash"], ["14:35", "14:45", "b", ""], ["14:45", "15:30", "c", "Parsha"], ["15:30", "16:15", "l", ""], ["16:15", "17:00", "c", "Halacha/Yahadus"], ["17:00", "17:10", "b", ""], ["17:10", "17:50", "c", "Kriah/Yiddish"]],
      fri: [["11:00", "11:40", "c", "Davening"], ["11:40", "11:45", "b", ""], ["11:45", "12:30", "c", "Dvar Torah"], ["12:30", "12:40", "b", ""], ["12:40", "13:20", "c", "Pisgam"], ["13:20", "13:30", "b", ""], ["13:30", "14:15", "c", "Nigunim/Toldos Chabad"]]
    } },
    "b3-et": { name: "B3 ET", days: {
      mon: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Chumash"], ["10:15", "10:25", "b", ""], ["10:25", "11:05", "c", "Chumash"], ["11:05", "11:15", "b", ""], ["11:15", "12:00", "c", "Halacha/Yiddish"], ["12:00", "12:45", "l", ""], ["12:45", "13:30", "c", "Mishnayos"], ["13:30", "13:40", "b", ""], ["13:40", "14:25", "c", "Mishnayos/Divrei Yemei Yisrael"], ["14:25", "14:35", "b", ""], ["14:35", "15:15", "c", "Kriah/Toldos Chabad"]],
      tue: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Chumash"], ["10:15", "10:25", "b", ""], ["10:25", "11:05", "c", "Chumash"], ["11:05", "11:15", "b", ""], ["11:15", "12:00", "c", "Halacha/Yahadus"], ["12:00", "12:45", "l", ""], ["12:45", "13:30", "c", "Mishnayos"], ["13:30", "13:40", "b", ""], ["13:40", "14:25", "c", "Mishnayos/Divrei Yemei Yisrael"], ["14:25", "14:35", "b", ""], ["14:35", "15:15", "c", "Kriah/Parsha"]],
      wed: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Chumash"], ["10:15", "10:25", "b", ""], ["10:25", "11:05", "c", "Chumash"], ["11:05", "11:15", "b", ""], ["11:15", "12:00", "c", "Halacha/Yahadus"], ["12:00", "12:45", "l", ""], ["12:45", "13:30", "c", "Mishnayos"], ["13:30", "13:40", "b", ""], ["13:40", "14:25", "c", "Mishnayos/Ksiva"], ["14:25", "14:35", "b", ""], ["14:35", "15:15", "c", "Parsha/Toldos Chabad"]],
      thu: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Chumash"], ["10:15", "10:25", "b", ""], ["10:25", "11:05", "c", "Chumash"], ["11:05", "11:15", "b", ""], ["11:15", "12:00", "c", "Inyonei Geula Umoshiach"], ["12:00", "12:45", "l", ""], ["12:45", "13:30", "c", "Mishnayos"], ["13:30", "13:40", "b", ""], ["13:40", "14:25", "c", "Mishnayos/Ksiva"], ["14:25", "14:35", "b", ""], ["14:35", "15:15", "c", "Parsha/Toldos Chabad"]],
      fri: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:15", "c", "Parsha/Shorashim Quiz"], ["10:15", "10:25", "b", ""], ["10:25", "11:05", "c", "Dvar Torah"], ["11:05", "11:15", "b", ""], ["11:15", "12:00", "c", "Biur Tefillah/Nigunim"]]
    } },
    "b3-wt": { name: "B3 WT", days: {
      mon: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:05", "13:50", "c", "Chumash"], ["13:50", "14:00", "b", ""], ["14:00", "14:45", "c", "Chumash"], ["14:45", "14:55", "b", ""], ["14:55", "15:35", "c", "Halacha/Yiddish"], ["15:35", "16:15", "l", ""], ["16:15", "17:00", "c", "Mishnayos"], ["17:00", "17:10", "b", ""], ["17:10", "17:55", "c", "Mishnayos/Divrei Yemei Yisrael"], ["17:55", "18:05", "b", ""], ["18:05", "18:45", "c", "Kriah/Toldos Chabad"]],
      tue: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:05", "13:50", "c", "Chumash"], ["13:50", "14:00", "b", ""], ["14:00", "14:45", "c", "Chumash"], ["14:45", "14:55", "b", ""], ["14:55", "15:35", "c", "Halacha/Yahadus"], ["15:35", "16:15", "l", ""], ["16:15", "17:00", "c", "Mishnayos"], ["17:00", "17:10", "b", ""], ["17:10", "17:55", "c", "Mishnayos/Divrei Yemei Yisrael"], ["17:55", "18:05", "b", ""], ["18:05", "18:45", "c", "Kriah/Parsha"]],
      wed: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:05", "13:50", "c", "Chumash"], ["13:50", "14:00", "b", ""], ["14:00", "14:45", "c", "Chumash"], ["14:45", "14:55", "b", ""], ["14:55", "15:35", "c", "Halacha/Yahadus"], ["15:35", "16:15", "l", ""], ["16:15", "17:00", "c", "Mishnayos"], ["17:00", "17:10", "b", ""], ["17:10", "17:55", "c", "Mishnayos/Ksiva"], ["17:55", "18:05", "b", ""], ["18:05", "18:45", "c", "Parsha/Toldos Chabad"]],
      thu: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:05", "13:50", "c", "Chumash"], ["13:50", "14:00", "b", ""], ["14:00", "14:45", "c", "Chumash"], ["14:45", "14:55", "b", ""], ["14:55", "15:35", "c", "Inyonei Geula Umoshiach"], ["15:35", "16:15", "l", ""], ["16:15", "17:00", "c", "Mishnayos"], ["17:00", "17:10", "b", ""], ["17:10", "17:55", "c", "Mishnayos/Ksiva"], ["17:55", "18:05", "b", ""], ["18:05", "18:45", "c", "Parsha/Toldos Chabad"]],
      fri: [["11:00", "11:40", "c", "Davening"], ["11:40", "11:45", "t", "Transition Break"], ["11:45", "12:30", "c", "Parsha/Shorashim Quiz"], ["12:30", "12:40", "b", ""], ["12:40", "13:25", "c", "Dvar Torah"], ["13:25", "13:35", "b", ""], ["13:35", "14:15", "c", "Biur Tefillah/Nigunim"]]
    } },
    "b4-et-1": { name: "B4 ET 1", days: {
      mon: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Mishnayos"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Taryag Mitzvos"], ["11:10", "12:00", "c", "Der Rebbe Redt Tzu Kinder"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Chumash/Dikduk"], ["14:25", "15:05", "c", "Navi"], ["15:05", "15:15", "c", "Mincha"]],
      tue: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Mishnayos"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Taryag Mitzvos"], ["11:10", "12:00", "c", "Der Rebbe Redt Tzu Kinder"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Chumash/Dikduk"], ["14:25", "15:05", "c", "Halacha/Toldos Chabad"], ["15:05", "15:15", "c", "Mincha"]],
      wed: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Mishnayos"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Taryag Mitzvos"], ["11:10", "12:00", "c", "Der Rebbe Redt Tzu Kinder"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Halacha"], ["14:25", "15:05", "c", "Parsha/Toldos Chabad"], ["15:05", "15:15", "c", "Mincha"]],
      thu: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Mishnayos"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Inyonei Geula U'Moshiach"], ["11:10", "12:00", "c", "Biur Tefillah"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Halacha"], ["14:25", "15:05", "c", "Parsha/Toldos Chabad"], ["15:05", "15:15", "c", "Mincha"]],
      fri: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Dvar Torah"], ["10:30", "10:45", "b", ""], ["10:45", "11:30", "c", "Nigunim/Shoroshim Quiz"], ["11:30", "12:00", "c", "Toldos Chabad"]]
    } },
    "b4-et-2": { name: "B4 ET 2", days: {
      mon: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Mishnayos"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Taryag Mitzvos"], ["11:10", "12:00", "c", "Der Rebbe Redt Tzu Kinder"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Chumash/Dikduk"], ["14:25", "15:05", "c", "Navi"], ["15:05", "15:15", "c", "Mincha"]],
      tue: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Mishnayos"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Taryag Mitzvos"], ["11:10", "12:00", "c", "Der Rebbe Redt Tzu Kinder"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Chumash/Dikduk"], ["14:25", "15:05", "c", "Halacha/Toldos Chabad"], ["15:05", "15:15", "c", "Mincha"]],
      wed: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Mishnayos"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Taryag Mitzvos"], ["11:10", "12:00", "c", "Der Rebbe Redt Tzu Kinder"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Halacha"], ["14:25", "15:05", "c", "Parsha/Toldos Chabad"], ["15:05", "15:15", "c", "Mincha"]],
      thu: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Mishnayos"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Inyonei Geula U'Moshiach"], ["11:10", "12:00", "c", "Biur Tefillah"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Halacha"], ["14:25", "15:05", "c", "Parsha/Toldos Chabad"], ["15:05", "15:15", "c", "Mincha"]],
      fri: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Dvar Torah"], ["10:30", "10:45", "b", ""], ["10:45", "11:30", "c", "Nigunim/Shoroshim Quiz"], ["11:30", "12:00", "c", "Toldos Chabad"]]
    } },
    "b4-wt": { name: "B4 WT", days: {
      mon: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:05", "14:00", "c", "Mishnayos"], ["14:00", "14:15", "b", ""], ["14:15", "14:45", "c", "Taryag Mitzvos"], ["14:50", "15:35", "c", "Der Rebbe Redt Tzu Kinder"], ["15:35", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Chumash/Dikduk"], ["17:55", "18:35", "c", "Navi"], ["18:35", "18:45", "c", "Mincha"]],
      tue: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:05", "14:00", "c", "Mishnayos"], ["14:00", "14:15", "b", ""], ["14:15", "14:45", "c", "Taryag Mitzvos"], ["14:50", "15:35", "c", "Der Rebbe Redt Tzu Kinder"], ["15:35", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Chumash/Dikduk"], ["17:55", "18:35", "c", "Halacha/Toldos Chabad"], ["18:35", "18:45", "c", "Mincha"]],
      wed: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:05", "14:00", "c", "Mishnayos"], ["14:00", "14:15", "b", ""], ["14:15", "14:45", "c", "Taryag Mitzvos"], ["14:50", "15:35", "c", "Der Rebbe Redt Tzu Kinder"], ["15:35", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Halacha"], ["17:55", "18:35", "c", "Parsha/Toldos Chabad"], ["18:35", "18:45", "c", "Mincha"]],
      thu: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:05", "14:00", "c", "Mishnayos"], ["14:00", "14:15", "b", ""], ["14:15", "14:45", "c", "Inyonei Geula U'Moshiach"], ["14:50", "15:35", "c", "Biur Tefillah"], ["15:35", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Halacha"], ["17:55", "18:35", "c", "Parsha/Toldos Chabad"], ["18:35", "18:45", "c", "Mincha"]],
      fri: [["11:00", "11:40", "c", "Davening"], ["11:45", "12:35", "c", "Dvar Torah"], ["12:35", "12:55", "c", "Shoroshim Quiz"], ["12:55", "13:10", "b", ""], ["13:10", "14:15", "c", "Parsha/Nigunim"]]
    } },
    "b5-et": { name: "B5 ET", days: {
      mon: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Navi"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Chumash Dikduk"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      tue: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Biur Tefillah"], ["11:10", "12:00", "c", "Halacha/Toldos Chabad"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Der Rebbe Redt Tzu Kinder"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      wed: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Biur Tefillah"], ["11:10", "12:00", "c", "Halacha/Toldos Chabad"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Der Rebbe Redt Tzu Kinder"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      thu: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Inyonei Geula Umoshiach"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Der Rebbe Redt Tzu Kinder"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      fri: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Parsha/Shoroshim Quiz"], ["10:30", "10:45", "b", ""], ["10:45", "11:40", "c", "Dvar Torah"], ["11:40", "12:00", "c", "Nigunim/Maase Rav"]]
    } },
    "b5-wt": { name: "B5 WT", days: {
      mon: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:00", "14:00", "c", "Gemara"], ["14:00", "14:15", "b", ""], ["14:15", "14:40", "c", "Gemara"], ["14:40", "15:30", "c", "Navi"], ["15:30", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Chumash Dikduk"], ["17:55", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      tue: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:00", "14:00", "c", "Gemara"], ["14:00", "14:15", "b", ""], ["14:15", "14:40", "c", "Gemara"], ["14:40", "15:30", "c", "Halacha/Toldos Chabad"], ["15:30", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Der Rebbe Redt Tzu Kinder"], ["17:55", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      wed: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:00", "14:00", "c", "Gemara"], ["14:00", "14:15", "b", ""], ["14:15", "14:40", "c", "Biur Tefillah"], ["14:40", "15:30", "c", "Halacha/Toldos Chabad"], ["15:30", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Der Rebbe Redt Tzu Kinder"], ["17:55", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      thu: [["12:15", "12:55", "c", "Davening"], ["12:55", "13:00", "t", "Transition Break - Put Away Siddurim & Prepare for First Class"], ["13:00", "14:00", "c", "Gemara"], ["14:00", "14:15", "b", ""], ["14:15", "14:40", "c", "Biur Tefillah"], ["14:40", "15:30", "c", "Inyonei Geula Umoshiach"], ["15:30", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Der Rebbe Redt Tzu Kinder"], ["17:55", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      fri: [["11:00", "11:40", "c", "Davening"], ["11:45", "12:30", "c", "Parsha"], ["12:30", "12:55", "c", "Shorshim Quiz/Nigunim"], ["12:55", "13:10", "b", ""], ["13:10", "14:15", "c", "Dvar Torah/Maase Rav"]]
    } },
    "b6-et-1": { name: "B6 ET 1", days: {
      mon: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Navi"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Chumash Dikduk"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      tue: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Halacha/Yahadus"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      wed: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Halacha/Yahadus"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      thu: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Biur Tefillah"], ["14:25", "15:05", "c", "Toldos Chabad"], ["15:05", "15:15", "c", "Mincha"]],
      fri: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Parsha/Nigunim"], ["10:30", "10:45", "b", ""], ["10:45", "11:40", "c", "Dvar Torah"], ["11:40", "12:00", "c", "Toldos Chabad"]]
    } },
    "b6-et-2": { name: "B6 ET 2", days: {
      mon: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Navi"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Chumash Dikduk"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      tue: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Halacha/Yahadus"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      wed: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Halacha/Yahadus"], ["14:25", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      thu: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:25", "c", "Biur Tefillah"], ["14:25", "15:05", "c", "Toldos Chabad"], ["15:05", "15:15", "c", "Mincha"]],
      fri: [["08:45", "09:25", "c", "Davening"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Parsha/Nigunim"], ["10:30", "10:45", "b", ""], ["10:45", "11:40", "c", "Dvar Torah"], ["11:40", "12:00", "c", "Toldos Chabad"]]
    } },
    "b6-wt": { name: "B6 WT", days: {
      mon: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Put Away Siddurim & Prepare for First Class"], ["13:05", "14:00", "c", "Gemara"], ["14:00", "14:15", "b", ""], ["14:15", "14:45", "c", "Gemara"], ["14:50", "15:35", "c", "Navi"], ["15:35", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Chumash Dikduk"], ["17:55", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      tue: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Put Away Siddurim & Prepare for First Class"], ["13:05", "14:00", "c", "Gemara"], ["14:00", "14:15", "b", ""], ["14:15", "14:45", "c", "Gemara"], ["14:50", "15:35", "c", "Likutei Sichos"], ["15:35", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Halacha/Yahadus"], ["17:55", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      wed: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Put Away Siddurim & Prepare for First Class"], ["13:05", "14:00", "c", "Gemara"], ["14:00", "14:15", "b", ""], ["14:15", "14:45", "c", "Gemara"], ["14:50", "15:35", "c", "Likutei Sichos"], ["15:35", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Halacha/Yahadus"], ["17:55", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      thu: [["12:20", "13:00", "c", "Davening"], ["13:00", "13:05", "t", "Put Away Siddurim & Prepare for First Class"], ["13:05", "14:00", "c", "Gemara"], ["14:00", "14:15", "b", ""], ["14:15", "14:45", "c", "Gemara"], ["14:50", "15:35", "c", "Likutei Sichos"], ["15:35", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "17:55", "c", "Biur Tefillah"], ["17:55", "18:35", "c", "Toldos Chabad"], ["18:35", "18:45", "c", "Mincha"]],
      fri: [["11:00", "11:40", "c", "Davening"], ["11:45", "12:30", "c", "Parsha"], ["12:30", "12:55", "c", "Shorshim Quiz/Nigunim"], ["12:55", "13:10", "b", ""], ["13:10", "14:15", "c", "Dvar Torah/Toldos Chabad"]]
    } },
    "b7-et-1": { name: "B7 ET 1", days: {
      sun: [["08:30", "09:30", "o", "Talmidim should daven independently"], ["09:45", "10:45", "c", "Gemara"], ["10:45", "11:00", "b", ""], ["11:00", "11:45", "c", "Tanya"], ["11:50", "12:30", "c", "Halacha B'iyun"]],
      mon: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Navi"], ["12:00", "12:50", "l", ""], ["12:50", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:35", "c", "Halacha"], ["14:35", "15:10", "c", "Mishnayos"], ["15:10", "15:20", "c", "Mincha"]],
      tue: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:50", "l", ""], ["12:50", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:35", "c", "Halacha"], ["14:35", "15:10", "c", "Mishnayos"], ["15:10", "15:20", "c", "Mincha"]],
      wed: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:50", "l", ""], ["12:50", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:35", "c", "Halacha"], ["14:35", "15:10", "c", "Mishnayos"], ["15:10", "15:20", "c", "Mincha"]],
      thu: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:50", "l", ""], ["12:50", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:35", "c", "Biur Tefillah"], ["14:35", "15:10", "c", "Connection Point"], ["15:10", "15:20", "c", "Mincha"]],
      fri: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara/Shas Milim"], ["10:30", "10:45", "b", ""], ["10:45", "11:40", "c", "Dvar Torah"], ["11:40", "12:00", "c", "Toldos Chabad"]]
    } },
    "b7-et-2": { name: "B7 ET 2", days: {
      sun: [["08:30", "09:30", "o", "Talmidim should daven independently"], ["09:45", "10:45", "c", "Gemara"], ["11:00", "11:50", "c", "Tanya"], ["11:55", "12:30", "c", "Halacha B'iyun"]],
      mon: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Navi"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:35", "c", "Halacha"], ["14:35", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      tue: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:35", "c", "Halacha"], ["14:35", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      wed: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:00", "14:35", "c", "Halacha"], ["14:35", "15:05", "c", "Mishnayos"], ["15:05", "15:15", "c", "Mincha"]],
      thu: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Gemara"], ["10:30", "10:45", "b", ""], ["10:45", "11:10", "c", "Gemara"], ["11:10", "12:00", "c", "Likutei Sichos"], ["12:00", "12:45", "l", ""], ["12:45", "13:45", "c", "Chumash"], ["13:45", "14:00", "b", ""], ["14:05", "14:35", "c", "Biur Tefillah"], ["14:35", "15:00", "c", "Connection Point"], ["15:00", "15:10", "c", "Shas Milim Review"], ["15:05", "15:15", "c", "Mincha"]],
      fri: [["08:30", "09:25", "c", "MS Davening*"], ["09:25", "09:30", "t", "Put Away Siddurim & Prepare for First Class"], ["09:30", "10:30", "c", "Parsha/Shas Milim"], ["10:30", "10:45", "b", ""], ["10:45", "11:40", "c", "Dvar Torah"], ["11:40", "12:00", "c", "Toldos Chabad"]]
    } },
    "b7-wt": { name: "B7 WT", days: {
      sun: [["12:20", "12:35", "o", "Talmidim should daven independently"], ["12:35", "13:30", "c", "Gemara"], ["13:30", "13:40", "b", ""], ["13:40", "14:30", "c", "Tanya"], ["14:30", "14:45", "b", ""], ["14:45", "15:30", "c", "Halacha B'iyun"]],
      mon: [["12:20", "13:10", "c", "Davening"], ["13:10", "13:15", "t", "Put Away Siddurim & Prepare for First Class"], ["13:15", "14:10", "c", "Gemara"], ["14:10", "14:25", "b", ""], ["14:25", "15:00", "c", "Gemara"], ["15:00", "15:45", "c", "Navi"], ["15:45", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "18:00", "c", "Halacha"], ["18:00", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      tue: [["12:20", "13:10", "c", "Davening"], ["13:10", "13:15", "t", "Put Away Siddurim & Prepare for First Class"], ["13:15", "14:10", "c", "Gemara"], ["14:10", "14:25", "b", ""], ["14:25", "15:00", "c", "Gemara"], ["15:00", "15:45", "c", "Likutei Sichos"], ["15:45", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "18:00", "c", "Halacha"], ["18:00", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      wed: [["12:20", "13:10", "c", "Davening"], ["13:10", "13:15", "t", "Put Away Siddurim & Prepare for First Class"], ["13:15", "14:10", "c", "Gemara"], ["14:10", "14:25", "b", ""], ["14:25", "15:00", "c", "Gemara"], ["15:00", "15:45", "c", "Likutei Sichos"], ["15:45", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "18:00", "c", "Halacha"], ["18:00", "18:35", "c", "Mishnayos"], ["18:35", "18:45", "c", "Mincha"]],
      thu: [["12:20", "13:10", "c", "Davening"], ["13:10", "13:15", "t", "Put Away Siddurim & Prepare for First Class"], ["13:15", "14:10", "c", "Gemara"], ["14:10", "14:25", "b", ""], ["14:25", "14:35", "c", "Shas Milim"], ["14:35", "15:00", "c", "Connection Point"], ["15:00", "15:45", "c", "Likutei Sichos"], ["15:45", "16:15", "l", ""], ["16:15", "17:15", "c", "Chumash"], ["17:15", "17:30", "b", ""], ["17:30", "18:00", "c", "Halacha"], ["18:00", "18:35", "c", "Biur Tefillah"], ["18:35", "18:45", "c", "Mincha"]],
      fri: [["11:00", "11:50", "c", "Davening"], ["11:55", "12:45", "c", "Parsha"], ["12:45", "13:00", "b", ""], ["13:00", "13:55", "c", "Dvar Torah"], ["13:55", "14:15", "c", "Toldos Chabad"]]
    } },
    "b8-et-1": { name: "B8 ET 1", days: {
      sun: [["08:30", "09:25", "o", "Talmidim daven independently"], ["10:15", "11:05", "c", "Tanya (Rabbi Zwiebel, B8 ET combined)"], ["11:15", "12:00", "c", "Biur Tefilla (Rabbi Zwiebel, B8 ET combined)"], ["12:00", "12:30", "l", "Lunch"], ["12:30", "14:00", "c", "Gemara Iyun (Rabbi Silberberg)"], ["14:00", "14:15", "b", ""], ["14:15", "15:00", "c", "Niflaos Hateva (Rabbi Reizes, B8 Classroom)"]],
      mon: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Likutei Sichos (Rabbi Zwiebel, B8 ET combined)"], ["10:25", "12:30", "c", "Gemara Iyun (Rabbi Silberberg)"], ["12:30", "13:05", "l", "Lunch"], ["13:05", "14:00", "c", "Chumash (Rabbi Litvin)"], ["14:15", "15:00", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["15:05", "15:55", "c", "Gemara L'girsa (Rabbi Spalter)"], ["15:55", "16:10", "c", "Mincha (Rabbi Greisman, B8 ET combined)"], ["16:15", "17:00", "c", "Kitzur (Rabbi Greisman)"]],
      tue: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Likutei Sichos (Rabbi Zwiebel, B8 ET combined)"], ["10:25", "12:30", "c", "Gemara Iyun (Rabbi Silberberg)"], ["12:30", "13:05", "l", "Lunch"], ["13:05", "14:00", "c", "Chumash (Rabbi Litvin)"], ["14:15", "15:00", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["15:05", "15:55", "c", "Gemara L'girsa (Rabbi Spalter)"], ["15:55", "16:10", "c", "Mincha (Rabbi Greisman, B8 ET combined)"], ["16:15", "17:00", "c", "Kitzur (Rabbi Greisman)"]],
      wed: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Likutei Sichos (Rabbi Zwiebel, B8 ET combined)"], ["10:25", "12:30", "c", "Gemara Iyun (Rabbi Silberberg)"], ["12:30", "13:05", "l", "Lunch"], ["13:05", "14:00", "c", "Chumash (Rabbi Litvin)"], ["14:15", "15:00", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["15:05", "15:55", "c", "Gemara L'girsa (Rabbi Spalter)"], ["15:55", "16:10", "c", "Mincha (Rabbi Greisman, B8 ET combined)"], ["16:15", "17:00", "c", "Kitzur (Rabbi Greisman)"]],
      thu: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Likutei Sichos (Rabbi Zwiebel, B8 ET combined)"], ["10:25", "12:30", "c", "Gemara Iyun (Rabbi Silberberg)"], ["12:30", "13:05", "l", "Lunch"], ["13:05", "14:00", "c", "Chumash (Rabbi Litvin)"], ["14:15", "14:35", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["14:35", "15:00", "o", "Connection Point"], ["15:05", "15:55", "c", "Gemara L'girsa (Rabbi Spalter)"], ["15:55", "16:10", "c", "Mincha (Rabbi Greisman, B8 ET combined)"], ["16:15", "17:00", "c", "Kitzur (Rabbi Greisman)"]],
      fri: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Dvar Torah (Rabbi Zwiebel, B8 ET combined)"], ["10:25", "11:10", "c", "Parsha Insights (Rabbi Zwiebel, B8 ET combined)"], ["11:15", "12:00", "c", "Gemara L'girsa/Shas Milim (Rabbi Spalter, B8 ET combined)"]]
    } },
    "b8-et-2": { name: "B8 ET 2", days: {
      sun: [["08:30", "09:25", "o", "Talmidim daven independently"], ["10:15", "11:05", "c", "Tanya (Rabbi Zwiebel, B8 ET combined)"], ["11:15", "12:00", "c", "Biur Tefilla (Rabbi Zwiebel, B8 ET combined)"], ["12:00", "12:30", "l", "Lunch"], ["12:30", "14:00", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["14:00", "14:15", "b", ""], ["14:15", "15:00", "c", "Niflaos Hateva (Rabbi Reizes, B8 Classroom)"]],
      mon: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Likutei Sichos (Rabbi Zwiebel, B8 ET combined)"], ["10:30", "11:15", "c", "Gemara Chazara (Rabbi Zwiebel, B8 Combined)"], ["11:30", "12:30", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["12:30", "13:10", "l", "Lunch"], ["13:10", "14:05", "c", "Chumash (Rabbi Shemtov, B8 Combined)"], ["14:15", "15:00", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["15:15", "15:50", "c", "Kitzur (Rabbi Cunin, B8 Combined)"], ["15:55", "16:10", "c", "Mincha (Rabbi Greisman, B8 ET combined)"], ["16:15", "17:05", "c", "Gemara L'girsa (Rabbi Spalter, B8 Combined)"]],
      tue: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Likutei Sichos (Rabbi Zwiebel, B8 ET combined)"], ["10:30", "11:15", "c", "Gemara Chazara (Rabbi Zwiebel, B8 Combined)"], ["11:30", "12:30", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["12:30", "13:10", "l", "Lunch"], ["13:10", "14:05", "c", "Chumash (Rabbi Shemtov, B8 Combined)"], ["14:15", "15:00", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["15:15", "15:50", "c", "Kitzur (Rabbi Cunin, B8 Combined)"], ["15:55", "16:10", "c", "Mincha (Rabbi Greisman, B8 ET combined)"], ["16:15", "17:05", "c", "Gemara L'girsa (Rabbi Spalter, B8 Combined)"]],
      wed: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Likutei Sichos (Rabbi Zwiebel, B8 ET combined)"], ["10:30", "11:15", "c", "Gemara Chazara (Rabbi Zwiebel, B8 Combined)"], ["11:30", "12:30", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["12:30", "13:10", "l", "Lunch"], ["13:10", "14:05", "c", "Chumash (Rabbi Shemtov, B8 Combined)"], ["14:15", "15:00", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["15:15", "15:50", "c", "Kitzur (Rabbi Cunin, B8 Combined)"], ["15:55", "16:10", "c", "Mincha (Rabbi Greisman, B8 ET combined)"], ["16:15", "17:05", "c", "Gemara L'girsa (Rabbi Spalter, B8 Combined)"]],
      thu: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Likutei Sichos (Rabbi Zwiebel, B8 ET combined)"], ["10:30", "11:15", "c", "Gemara Chazara (Rabbi Zwiebel, B8 Combined)"], ["11:30", "12:30", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["12:30", "13:10", "l", "Lunch"], ["13:10", "14:05", "c", "Chumash (Rabbi Shemtov, B8 Combined)"], ["14:15", "14:35", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["14:35", "15:00", "o", "Connection Point"], ["15:15", "15:50", "c", "Kitzur (Rabbi Cunin, B8 Combined)"], ["15:55", "16:10", "c", "Mincha (Rabbi Greisman, B8 ET combined)"], ["16:15", "17:05", "c", "Gemara L'girsa (Rabbi Spalter, B8 Combined)"]],
      fri: [["08:30", "09:25", "c", "MS Davening (Rabbi Shur)"], ["09:30", "10:15", "c", "Dvar Torah (Rabbi Zwiebel, B8 ET combined)"], ["10:25", "11:10", "c", "Parsha Insights (Rabbi Zwiebel, B8 ET combined)"], ["11:15", "12:00", "c", "Gemara L'girsa/Shas Milim (Rabbi Spalter, B8 ET combined)"]]
    } },
    "b8-wt": { name: "B8 WT", days: {
      sun: [["12:30", "14:00", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["14:15", "15:00", "c", "Niflaos Hateva (Rabbi Reizes, B8 Classroom)"], ["15:00", "15:30", "l", "Lunch"], ["15:30", "16:15", "c", "Tanya (Rabbi Fridman)"], ["16:20", "17:00", "c", "Biur Tefilla (Rabbi Fridman)"]],
      mon: [["11:30", "12:30", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["12:35", "13:00", "c", "Gemara Chazara (Rabbi Zwiebel, B8 Combined)"], ["13:10", "14:05", "c", "Chumash (Rabbi Shemtov, B8 Combined)"], ["14:15", "15:00", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["15:15", "15:50", "c", "Kitzur (Rabbi Cunin, B8 Combined)"], ["15:50", "16:15", "l", "Lunch"], ["16:15", "17:05", "c", "Gemara L'girsa (Rabbi Spalter, B8 Combined)"], ["17:05", "17:20", "c", "Mincha (Rabbi Fridman)"], ["17:35", "18:20", "c", "Likkutei Sichos (Rabbi Fridman)"], ["18:30", "18:45", "c", "Toldos Chabad (Rabbi Fridman)"]],
      tue: [["11:30", "12:30", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["12:35", "13:00", "c", "Gemara Chazara (Rabbi Zwiebel, B8 Combined)"], ["13:10", "14:05", "c", "Chumash (Rabbi Shemtov, B8 Combined)"], ["14:15", "15:00", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["15:15", "15:50", "c", "Kitzur (Rabbi Cunin, B8 Combined)"], ["15:50", "16:15", "l", "Lunch"], ["16:15", "17:05", "c", "Gemara L'girsa (Rabbi Spalter, B8 Combined)"], ["17:05", "17:20", "c", "Mincha (Rabbi Fridman)"], ["17:35", "18:20", "c", "Likkutei Sichos (Rabbi Fridman)"], ["18:30", "18:45", "c", "Toldos Chabad (Rabbi Fridman)"]],
      wed: [["11:30", "12:30", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["12:35", "13:00", "c", "Gemara Chazara (Rabbi Zwiebel, B8 Combined)"], ["13:10", "14:05", "c", "Chumash (Rabbi Shemtov, B8 Combined)"], ["14:15", "15:00", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["15:15", "15:50", "c", "Kitzur (Rabbi Cunin, B8 Combined)"], ["15:50", "16:15", "l", "Lunch"], ["16:15", "17:05", "c", "Gemara L'girsa (Rabbi Spalter, B8 Combined)"], ["17:05", "17:20", "c", "Mincha (Rabbi Fridman)"], ["17:35", "18:20", "c", "Likkutei Sichos (Rabbi Fridman)"], ["18:30", "18:45", "c", "Toldos Chabad (Rabbi Fridman)"]],
      thu: [["11:30", "12:30", "c", "Gemara Iyun (Rabbi Zwiebel, B8 Combined)"], ["12:35", "13:00", "c", "Gemara Chazara (Rabbi Zwiebel, B8 Combined)"], ["13:10", "14:05", "c", "Chumash (Rabbi Shemtov, B8 Combined)"], ["14:15", "14:35", "c", "Chassidus (Rabbi Litvin, B8 Classroom)"], ["14:35", "15:00", "o", "Connection Point"], ["15:15", "15:50", "c", "Kitzur (Rabbi Cunin, B8 Combined)"], ["15:50", "16:15", "l", "Lunch"], ["16:15", "17:05", "c", "Gemara L'girsa (Rabbi Spalter, B8 Combined)"], ["17:05", "17:20", "c", "Mincha (Rabbi Fridman)"], ["17:35", "18:20", "c", "Likkutei Sichos (Rabbi Fridman)"], ["18:30", "18:45", "c", "Toldos Chabad (Rabbi Fridman)"]],
      fri: [["12:15", "13:00", "c", "Gemara L'girsa (Rabbi Spalter)"], ["13:15", "14:00", "c", "Dvar Torah (Rabbi Heller)"], ["14:15", "15:00", "c", "Parsha Insights (Rabbi Heller)"]]
    } }
  };

  function own(map, key) { return map && typeof map === 'object' && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined; }
  function toMinutes(value) {
    var m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(value == null ? '' : value).trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toText(minutes) { return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60); }

  // New York day and time for a moment (ms): { dow, minutes, seconds }.
  function nyParts(ms) {
    var f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    var p = {};
    f.formatToParts(new Date(ms)).forEach(function (x) { if (x.type !== 'literal') p[x.type] = x.value; });
    var map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return { dow: map[p.weekday] == null ? 0 : map[p.weekday], minutes: (Number(p.hour) || 0) * 60 + (Number(p.minute) || 0), seconds: Number(p.second) || 0 };
  }
  // The moment (ms) of New York minute `minutes` on the day `dayOffset` days after `now`'s New York day.
  // (Across a daylight-saving change the result can be an hour off; the next check corrects it.)
  function momentAt(now, p, dayOffset, minutes) {
    return now - (p.minutes * 60 + p.seconds) * 1000 - (now % 1000) + (dayOffset * 1440 + minutes) * 60000;
  }

  function known(key) { return typeof key === 'string' && !!own(CLASSES, key); }
  function keys() { return Object.keys(CLASSES); }
  function name(key) { return known(key) ? CLASSES[key].name : ''; }

  // One day's blocks as [{ start, end, kind, label, recess }] (minutes), sorted.
  function blocksOn(key, dow) {
    if (!known(key)) return [];
    var raw = own(CLASSES[key].days, DAYS[dow]) || [];
    return raw.map(function (b) {
      var s = toMinutes(b[0]), e = toMinutes(b[1]);
      return { start: s, end: e, kind: b[2], label: b[3] || '', recess: (b[2] === 'b' && e - s >= MIN_RECESS_MINUTES) || b[2] === 'l' };
    }).filter(function (b) { return b.start >= 0 && b.end > b.start; }).sort(function (x, y) { return x.start - y.start; });
  }
  function hasSchool(key, dow) { return blocksOn(key, dow).some(function (b) { return b.kind === 'c' || b.kind === 'o'; }); }

  // The next recess start after `now` (ms), looking up to a week ahead, or 0 when the class has none.
  function nextRecessStart(key, now) {
    now = Number(now) || Date.now();
    var p = nyParts(now);
    for (var offset = 0; offset <= 7; offset++) {
      var list = blocksOn(key, (p.dow + offset) % 7);
      for (var i = 0; i < list.length; i++) {
        if (!list[i].recess) continue;
        var at = momentAt(now, p, offset, list[i].start);
        if (at > now) return at;
      }
    }
    return 0;
  }
  // When the latest recess started, today, at or before `now` (ms), or 0.
  function lastRecessStart(key, now) {
    now = Number(now) || Date.now();
    var p = nyParts(now), best = 0;
    blocksOn(key, p.dow).forEach(function (b) { if (b.recess && b.start <= p.minutes) best = momentAt(now, p, 0, b.start); });
    return best;
  }

  /*
   * phase(key, now) ->
   *   { known:false }                                                   not a Master Schedule class
   *   { known:true, phase:'free',   noSchool:true }                     no classes at all today: open all day (rule 5)
   *   { known:true, phase:'off',    until }                             before or after the school day
   *   { known:true, phase:'recess', until, label:'Break'|'Lunch' }      recess
   *   { known:true, phase:'class',  until, label }                      class time (until = when this block ends)
   * until = when this phase ends (ms), 0 = not today.
   */
  function phase(key, now) {
    now = Number(now) || Date.now();
    if (!known(key)) return { known: false };
    var p = nyParts(now), list = blocksOn(key, p.dow);
    if (!hasSchool(key, p.dow)) return { known: true, phase: 'free', noSchool: true, day: DAYS[p.dow], until: 0 };
    var first = list[0].start, last = list[list.length - 1].end;
    if (p.minutes < first) return { known: true, phase: 'off', until: momentAt(now, p, 0, first), day: DAYS[p.dow] };
    if (p.minutes >= last) return { known: true, phase: 'off', until: 0, day: DAYS[p.dow] };
    var inside = list.filter(function (b) { return p.minutes >= b.start && p.minutes < b.end; });
    var recess = inside.filter(function (b) { return b.recess; })[0];
    if (recess) return { known: true, phase: 'recess', label: recess.kind === 'l' ? 'Lunch' : 'Break', until: momentAt(now, p, 0, recess.end), day: DAYS[p.dow] };
    // Class time: inside a class block, a short break, or a gap between blocks. It lasts until the next recess or the end of the day.
    var cls = inside.filter(function (b) { return b.kind === 'c' || b.kind === 'o'; })[0];
    var endAt = last;
    for (var i = 0; i < list.length; i++) { if (list[i].recess && list[i].start > p.minutes) { endAt = list[i].start; break; } }
    return { known: true, phase: 'class', label: cls ? cls.label : 'Class time', blockEnd: cls ? momentAt(now, p, 0, cls.end) : 0,
      until: momentAt(now, p, 0, endAt), day: DAYS[p.dow] };
  }

  // The teacher's override, if it still counts now: set, not expired, and no recess has started since it was set.
  function activeOverride(key, override, now) {
    now = Number(now) || Date.now();
    if (!override || typeof override !== 'object') return null;
    var state = override.state, scope = override.scope, at = Number(override.at) || 0, until = Number(override.until) || 0;
    if ((state !== 'open' && state !== 'closed') || (scope !== 'games' && scope !== 'all')) return null;
    if (!at || at > now + 60000 || !until || until <= now) return null;
    var started = lastRecessStart(key, now);
    if (started && started > at) return null;
    return { state: state, scope: scope, at: at, until: until };
  }

  /*
   * decide({ key, site, override, isGame, now }) -> the verdict for one tool or game for the boys of a class that follows the
   * schedule, or null when `key` is not a Master Schedule class (then the caller keeps its old rules).
   *   { open, reason, until, label, phase }
   *   reason: 'no-school' | 'recess' | 'after-school' | 'class' | 'teacher-open' | 'teacher-closed'
   */
  function decide(opts) {
    opts = opts || {};
    var now = Number(opts.now) || Date.now(), key = opts.key, isGame = opts.isGame === true;
    var ph = phase(key, now);
    if (!ph.known) return null;
    if (ph.phase === 'free') return { open: true, reason: 'no-school', until: 0, phase: ph.phase };
    var ov = activeOverride(key, opts.override, now);
    var covers = ov && (ov.scope === 'all' || isGame);
    if (covers && ov.state === 'closed') return { open: false, reason: 'teacher-closed', until: ov.until, phase: ph.phase };
    if (ph.phase === 'recess') return { open: true, reason: 'recess', until: ph.until, label: ph.label, phase: ph.phase };
    if (ph.phase === 'off') return { open: true, reason: 'after-school', until: ph.until, phase: ph.phase };
    // Class time.
    if (covers && ov.state === 'open') return { open: true, reason: 'teacher-open', until: Math.min(ov.until, ph.until || ov.until), phase: ph.phase };
    if (isGame || opts.site === true) return { open: false, reason: 'class', until: ph.until, label: ph.label, phase: ph.phase };
    return { open: true, reason: 'class-tools-open', until: ph.until, label: ph.label, phase: ph.phase };
  }

  // What the teacher's "until next recess" button saves: { state, scope, at, until }.
  function makeOverride(key, state, scope, now) {
    now = Number(now) || Date.now();
    if (!known(key)) throw new Error('This class does not follow the school schedule.');
    if (state !== 'open' && state !== 'closed') throw new Error('Choose open or closed.');
    if (scope !== 'games' && scope !== 'all') throw new Error('Choose games or everything.');
    var until = nextRecessStart(key, now) || (now + 24 * 3600000);
    return { state: state, scope: scope, at: now, until: until };
  }

  // A plain summary of one day for a teacher: "8:45 Davening · 10:15 Break (recess) · ..."
  function formatTime(minutes) {
    var h = Math.floor(minutes / 60), m = minutes % 60, s = h >= 12 ? 'pm' : 'am';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + pad(m) + ' ' + s;
  }
  function daySummary(key, dow) {
    return blocksOn(key, dow).map(function (b) {
      var what = b.recess ? (b.kind === 'l' ? 'Lunch (recess)' : 'Break (recess)') : b.kind === 'b' || b.kind === 't' ? 'Short break' : b.label;
      return formatTime(b.start) + '-' + formatTime(b.end) + ' ' + what;
    }).join(' · ');
  }

  var api = {
    TZ: TZ, DAYS: DAYS, DAY_NAMES: DAY_NAMES, MIN_RECESS_MINUTES: MIN_RECESS_MINUTES, YEAR: YEAR, CLASSES: CLASSES,
    known: known, keys: keys, name: name, blocksOn: blocksOn, hasSchool: hasSchool, phase: phase, nextRecessStart: nextRecessStart,
    lastRecessStart: lastRecessStart, activeOverride: activeOverride, decide: decide, makeOverride: makeOverride,
    daySummary: daySummary, formatTime: formatTime, toText: toText
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.B3SchoolSchedule = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
