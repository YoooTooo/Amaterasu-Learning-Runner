export class SeededRandom {
  private state: number;
  constructor(seed = 1) { this.state = seed >>> 0 || 1; }
  next(): number { let x=this.state; x^=x<<13; x^=x>>>17; x^=x<<5; this.state=x>>>0; return this.state/0x100000000; }
  int(min:number,max:number):number { return min+Math.floor(this.next()*(max-min+1)); }
  pick<T>(items:readonly T[]):T { if(!items.length) throw new Error('Cannot pick from an empty list'); return items[this.int(0,items.length-1)]!; }
  shuffle<T>(items:readonly T[]):T[]{ const copy=[...items]; for(let i=copy.length-1;i>0;i--){const j=this.int(0,i);[copy[i],copy[j]]=[copy[j]!,copy[i]!];} return copy; }
}

export const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));

export function safeStorage(){
  return {
    get(key:string){try{return globalThis.localStorage?.getItem(key)??null}catch{return null}},
    set(key:string,value:string){try{globalThis.localStorage?.setItem(key,value)}catch{/* memory-only fallback */}}
  };
}
