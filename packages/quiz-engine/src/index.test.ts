import {describe,expect,it} from 'vitest'; import {N5_QUESTIONS,QuestionDeck,isCorrect} from './index.js'; import {SeededRandom} from '@kami-nihongo/game-core';
describe('quiz engine',()=>{
 it('contains the specified prototype pool',()=>{expect(N5_QUESTIONS.filter(q=>q.category==='grammar')).toHaveLength(20);expect(N5_QUESTIONS.filter(q=>q.category==='kanji')).toHaveLength(10)});
 it('is deterministic and avoids repeats until exhausted',()=>{const a=new QuestionDeck(N5_QUESTIONS,new SeededRandom(8)),b=new QuestionDeck(N5_QUESTIONS,new SeededRandom(8));const aa=Array.from({length:30},()=>a.next().id),bb=Array.from({length:30},()=>b.next().id);expect(aa).toEqual(bb);expect(new Set(aa)).toHaveLength(30)});
 it('keeps the correct id after shuffling',()=>{const item=new QuestionDeck(N5_QUESTIONS).next();expect(isCorrect(item,item.correctChoiceId)).toBe(true)});
});
