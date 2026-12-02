/** @typedef {'amaterasu'|'zora'} RacerId */
/** @typedef {'escape'|'comeback'|'close'} RacePattern */
/** @typedef {{id:RacerId,progress:number,y:number,vy:number,airborne:boolean,hitMs:number,slowdown:number,hits:number,finished:boolean,finishMs:number|null}} RacerState */
/** @typedef {{type:string,action?:string,track?:string,racer?:RacerId,atMs:number}} AudioEvent */

export const RENDER_API_VERSION = '1.0.0';
export const DEFAULT_SCENARIO = Object.freeze({
  version: 1, seed: 20261202, winner: 'amaterasu', pattern: 'comeback', durationMs: 15000,
  title: 'Which kana wins?', answer: 'あ', stage: 1,
});

/** @param {number} value @param {number} min @param {number} max */
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
/** @param {number|string} value */
const hashSeed = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0 || 1;
  let h = 2166136261;
  for (const c of String(value)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0 || 1;
};

export class RaceRandom {
  /** @param {number|string} seed */
  constructor(seed) { this.state = hashSeed(seed); }
  next() { let x=this.state; x^=x<<13; x^=x>>>17; x^=x<<5; this.state=x>>>0; return this.state/0x100000000; }
  /** @param {number} min @param {number} max */
  range(min, max) { return min + (max-min)*this.next(); }
}

/** @param {unknown} raw */
export function normalizeScenario(raw) {
  if (!raw || typeof raw !== 'object') throw new TypeError('Scenario must be an object');
  const value = /** @type {Record<string, unknown>} */ (raw);
  const winner = value.winner;
  const pattern = value.pattern;
  if (winner !== 'amaterasu' && winner !== 'zora') throw new TypeError('winner must be amaterasu or zora');
  if (pattern !== 'escape' && pattern !== 'comeback' && pattern !== 'close') throw new TypeError('pattern must be escape, comeback, or close');
  const durationMs = Number(value.durationMs);
  if (!Number.isFinite(durationMs) || durationMs < 3000 || durationMs > 120000) throw new RangeError('durationMs must be between 3000 and 120000');
  const stage = clamp(Math.trunc(Number(value.stage) || 1), 1, 8);
  return { version: 1, seed: /** @type {number|string} */(value.seed ?? 1), winner, pattern, durationMs,
    title: String(value.title ?? ''), answer: String(value.answer ?? ''), stage };
}

/** @param {RacePattern} pattern @param {boolean} winner @param {number} t */
const curve = (pattern, winner, t) => {
  const lead = pattern === 'escape' ? 0.10*(1-Math.exp(-7*t)) :
    pattern === 'comeback' ? -0.12*Math.sin(Math.PI*t)+0.16*Math.pow(t, 5) :
    0.022*Math.sin(5*Math.PI*t)+0.055*Math.pow(t, 8);
  const base = .94*t;
  return clamp(base + (winner ? lead : -lead) + (winner ? .07*Math.pow(t, 10) : 0), 0, winner ? 1 : .985);
};

export class QuizRaceSimulation {
  /** @param {ReturnType<typeof normalizeScenario>|typeof DEFAULT_SCENARIO} scenario */
  constructor(scenario) {
    this.scenario = normalizeScenario(scenario);
    this.timeMs = 0; this.finished = false; this.finishReason = null; this.frame = 0;
    /** @type {AudioEvent[]} */ this.audioEvents = [];
    /** @type {{type:string,racer:RacerId,atMs:number,obstacleId:number}[]} */ this.eventLog = [];
    this.random = new RaceRandom(this.scenario.seed);
    this.racers = { amaterasu: this.makeRacer('amaterasu'), zora: this.makeRacer('zora') };
    this.obstacles = this.makeObstacles();
    this.audioEvents.push({type:'bgm', action:'start', track:`stage${this.scenario.stage}`, atMs:0});
  }
  /** @param {RacerId} id */
  makeRacer(id) { return /** @type {RacerState} */({id, progress:0, y:0, vy:0, airborne:false, hitMs:0, slowdown:0, hits:0, finished:false, finishMs:null}); }
  makeObstacles() {
    return Array.from({length:10}, (_, i) => ({
      id:i, lane:i%2===0?'amaterasu':'zora', progress:.12+i*.078+this.random.range(-.018,.018),
      width:.018, hit:false, cleared:false,
    }));
  }
  /** Advance using caller-owned time. Fixed substeps make the result independent of wall time. @param {number} deltaMs */
  step(deltaMs) {
    if (this.finished) return this.getState();
    if (!Number.isFinite(deltaMs) || deltaMs < 0 || deltaMs > 1000) throw new RangeError('deltaMs must be between 0 and 1000');
    let remaining = deltaMs;
    while (remaining > 0 && !this.finished) { const dt=Math.min(remaining,1000/60); this.tick(dt); remaining-=dt; }
    return this.getState();
  }
  /** @param {number} dt */
  tick(dt) {
    const previousTime=this.timeMs; this.timeMs=Math.min(this.scenario.durationMs,this.timeMs+dt); this.frame++;
    const t=this.timeMs/this.scenario.durationMs;
    for (const id of /** @type {RacerId[]} */(['amaterasu','zora'])) {
      const racer=this.racers[id], before=racer.progress, isWinner=id===this.scenario.winner;
      racer.slowdown=Math.max(0,racer.slowdown-dt*.000006);
      racer.progress=Math.max(before,curve(/** @type {RacePattern} */(this.scenario.pattern),isWinner,t)-racer.slowdown);
      if (racer.hitMs>0) racer.hitMs=Math.max(0,racer.hitMs-dt);
      if (racer.airborne) { racer.vy+=0.000028*dt; racer.y+=racer.vy*dt; if(racer.y>=0){racer.y=0;racer.vy=0;racer.airborne=false;this.emitAudio('land',id);} }
      for (const obstacle of this.obstacles) if(obstacle.lane===id&&!obstacle.cleared&&racer.progress>=obstacle.progress-.032){
        const shouldHit=((obstacle.id+hashSeed(this.scenario.seed))%4===0) && t<.82;
        if(!racer.airborne && !shouldHit){racer.airborne=true;racer.vy=-.0105;this.emitAudio('jump',id);}
        if(racer.progress>=obstacle.progress){
          obstacle.cleared=true;
          if(shouldHit&&!racer.airborne){obstacle.hit=true;racer.hits++;racer.hitMs=420;racer.slowdown+=.025;this.emitAudio('hit',id);this.eventLog.push({type:'collision',racer:id,atMs:Math.round(this.timeMs),obstacleId:obstacle.id});}
        }
      }
      if(before<1&&racer.progress>=1){racer.finished=true;racer.finishMs=Math.round(this.timeMs);}
    }
    const configuredWinner=/** @type {RacerId} */(this.scenario.winner);
    if (this.timeMs>=this.scenario.durationMs || this.racers[configuredWinner].finished) {
      const winnerId=/** @type {RacerId} */(this.scenario.winner), loserId=/** @type {RacerId} */(winnerId==='amaterasu'?'zora':'amaterasu');
      const winner=this.racers[winnerId], loser=this.racers[loserId];
      winner.progress=1;winner.finished=true;winner.finishMs??=Math.round(this.timeMs);loser.progress=Math.min(loser.progress,.985);
      this.finished=true;this.finishReason='goal';this.emitAudio('finish',winnerId);this.audioEvents.push({type:'bgm',action:'stop',atMs:Math.round(this.timeMs)});
    }
    if(previousTime<1000&&this.timeMs>=1000)this.emitAudio('start',/** @type {RacerId} */(this.scenario.winner));
  }
  /** @param {string} type @param {RacerId} racer */
  emitAudio(type,racer){this.audioEvents.push({type,racer,atMs:Math.round(this.timeMs)});}
  drainAudioEvents(){const result=this.audioEvents.map(e=>({...e}));this.audioEvents.length=0;return result;}
  getState(){return JSON.parse(JSON.stringify({version:RENDER_API_VERSION,scenario:this.scenario,timeMs:Math.round(this.timeMs),frame:this.frame,finished:this.finished,finishReason:this.finishReason,winner:this.finished?this.scenario.winner:null,racers:this.racers,obstacles:this.obstacles,eventLog:this.eventLog}));}
}
