import {describe,expect,it} from 'vitest';
import {DEFAULT_SCENARIO,QuizRaceSimulation,normalizeScenario} from './index.js';

const run=(scenario,step=1000/60)=>{const race=new QuizRaceSimulation(scenario);while(!race.finished)race.step(step);return race.getState()};
describe('QuizRaceSimulation',()=>{
  it('is deterministic across different caller step sizes',()=>{
    const a=run(DEFAULT_SCENARIO,1000/60),b=run(DEFAULT_SCENARIO,100);
    expect(a.winner).toBe('amaterasu');expect(b.winner).toBe('amaterasu');
    expect(a.racers.amaterasu.progress).toBe(1);expect(b.racers.amaterasu.progress).toBe(1);
    expect(a.eventLog).toEqual(b.eventLog);
  });
  it.each(['escape','comeback','close'])('always honors the configured winner for %s',pattern=>{
    const state=run({...DEFAULT_SCENARIO,winner:'zora',pattern,seed:'video-7'});
    expect(state.winner).toBe('zora');expect(state.racers.zora.progress).toBe(1);expect(state.racers.amaterasu.progress).toBeLessThan(1);
  });
  it('rejects invalid scenarios',()=>expect(()=>normalizeScenario({...DEFAULT_SCENARIO,winner:'random'})).toThrow());
});
