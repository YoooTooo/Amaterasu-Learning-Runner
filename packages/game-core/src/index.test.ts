import {describe,expect,it} from 'vitest';
import {SeededRandom,clamp} from './index.js';
describe('game core',()=>{
  it('replays the same random sequence',()=>{const a=new SeededRandom(42),b=new SeededRandom(42);expect([a.next(),a.next(),a.next()]).toEqual([b.next(),b.next(),b.next()])});
  it('clamps values',()=>expect(clamp(12,0,10)).toBe(10));
});
