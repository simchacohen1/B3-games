// One SOLS Live game, run by the teacher's page. A boy's page only sends "I tapped answer 2"; the rules check that he was dealt it in
// this round, and this page decides if it is right. The whole game is saved after every step, so a refreshed teacher page goes on.
//   host     which teacher and which of his tabs runs it      private  the game with the right answers: only that teacher
//   view     what the class sees: scores, team names, the question. No ids and no answers.
//   hands    each boy's own answers: only he can read his      players / answers / kicked
import * as C from "./core.mjs";
const AWAY_MS = 8000; // a boy who dropped off for this long gives his answers to his team
const BEAT_MS = 60000;

export class LiveRoom {
  /** names: {boy id: name} from the class list. Someone who is not on it is never let in, and no boy can choose his own name. */
  constructor(host, classId, names) { Object.assign(this, {host, live: host.live, classId, names, players: {}, answers: {}, game: null, teams: null, offs: [], timers: {}, onChange: null, onTaken: null, tab: "t" + Math.random().toString(36).slice(2, 12)}); }
  async open(set, opts) {
    this.setId = set.id; this.title = set.title; this.opts = opts;
    this.cards = set.cards.filter(c => c.term && c.def).map(c => ({id: c.id, term: c.term, def: c.def}));
    await this.live.open(this.classId, {host: {uid: this.host.me.id, name: this.host.me.name, tab: this.tab}, ...this.pack()});
    this.listen();
  }
  async resume() {
    const saved = await this.live.read(this.classId);
    if (!saved) throw new Error("no saved game");
    const s = JSON.parse(saved);
    Object.assign(this, {setId: s.setId, title: s.title, opts: s.opts, cards: s.cards, game: s.game, teams: s.teams});
    await this.live.takeTab(this.classId, this.tab);
    this.listen();
  }
  pack() {
    const {setId, title, opts, cards, game, teams} = this, {view, hands} = game ? C.publicView(game) : C.lobbyView({title, opts, teams});
    return {private: JSON.stringify({setId, title, opts, cards, game, teams}), view: {...view, by: this.host.me.id, byName: this.host.me.name}, hands};
  }
  save() { const p = this.live.write(this.classId, this.pack()); this.onChange?.(); return p; }
  quiet(p) { Promise.resolve(p).catch(e => console.error("SOLS Live was not saved", e)); }
  listen() {
    const c = this.classId;
    this.offs.push(this.live.watchHost(c, h => { if (h && h.tab !== this.tab) { const taken = this.onTaken; this.stop(); taken?.(); } }), // the game went on in another tab
      this.live.watchPlayers(c, j => { this.players = j || {}; this.people(); }), this.live.watchAnswers(c, a => { this.answers = a || {}; this.judge(); }), this.live.hostPresence(c));
    const beat = setInterval(() => this.quiet(this.live.beat(c)), BEAT_MS);
    this.offs.push(() => clearInterval(beat));
  }
  here() { return Object.entries(this.players).filter(([id, j]) => j.here === true && Object.hasOwn(this.names, id)).map(([id]) => ({id, name: this.names[id]})); }
  people() {
    const here = this.here();
    if (!this.game) {
      if (this.teams) {
        const ids = new Set(here.map(p => p.id)), placed = new Set(this.teams.flat().map(p => p.id));
        this.teams = this.teams.map(t => t.filter(p => ids.has(p.id))).filter(t => t.length);
        for (const p of here) if (!placed.has(p.id)) { if (this.teams.length) [...this.teams].sort((a, b) => a.length - b.length)[0].push(p); else this.teams.push([p]); }
        this.quiet(this.save());
      } else this.onChange?.();
      return;
    }
    if (this.game.status !== "play") return this.onChange?.();
    let moved = false;
    for (const p of here) { clearTimeout(this.timers[p.id]); delete this.timers[p.id]; if (C.addPlayer(this.game, p)) moved = true; }
    for (const team of Object.values(this.game.teams)) for (const id of Object.keys(team.members)) if (!here.some(p => p.id === id) && !this.timers[id]) {
      this.timers[id] = setTimeout(() => { delete this.timers[id]; if (this.game?.status === "play" && !this.here().some(p => p.id === id) && C.removePlayer(this.game, id)) this.quiet(this.save()); }, this.awayMs ?? AWAY_MS);
    }
    if (moved) this.quiet(this.save()); else this.onChange?.();
  }
  judge() {
    if (this.game?.status !== "play") return;
    let moved = false;
    for (const [id, a] of Object.entries(this.answers).sort((x, y) => (x[1].at || 0) - (y[1].at || 0))) if (a && a.game === this.game.startedAt && C.applyAnswer(this.game, id, a, Date.now())) moved = true;
    if (moved) this.quiet(this.save());
  }
  makeTeams() { this.teams = C.splitTeams(this.here(), this.opts.size); this.quiet(this.save()); }
  async start() {
    const teams = this.opts.mode === "solo" ? this.here().map(p => [p]) : this.teams || C.splitTeams(this.here(), this.opts.size);
    this.game = C.newGame({title: this.title, cards: this.cards, teams, opts: this.opts, now: Date.now()});
    await this.live.clearAnswers(this.classId);
    await this.save();
  }
  async again() { this.game = null; this.teams = null; await this.live.clearAnswers(this.classId); await this.save(); }
  async kick(id) {
    await this.live.kick(this.classId, id); // he cannot come back into this game
    if (this.game && C.removePlayer(this.game, id)) await this.save();
  }
  async close() {
    this.offs.splice(0).forEach(f => f()); // stop listening first: an ended game may no longer be read
    try { await this.live.close(this.classId); } catch (e) { this.listen(); throw e; }
    this.stop();
  }
  stop() { this.offs.splice(0).forEach(f => f()); Object.values(this.timers).forEach(clearTimeout); this.timers = {}; this.onChange = this.onTaken = null; }
}
