import {describe,expect,it} from 'vitest';
import {formatShareText} from './index.js';

describe('share engine',()=>{
  it('formats arbitrary game statistics',()=>expect(formatShareText({gameName:'Runner',brandName:'Kami Nihongo',gameUrl:'https://example.test',stats:[{label:'Combo',value:20},{label:'Distance',value:'1,200m'}]})).toBe('Runner — Combo: 20 / Distance: 1,200m'));
});
