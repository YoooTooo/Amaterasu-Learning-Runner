export const BATTLE_CONFIG={maxHp:100,normalDamage:20,streakDamage:30,questionMs:8000,simultaneousMs:50,resultMs:1200,nextMs:500,maxRounds:15,countdownMs:3000} as const;
export const CPU_CONFIG={easy:{accuracy:.6,minMs:3000,maxMs:6000},normal:{accuracy:.8,minMs:1800,maxMs:4000},hard:{accuracy:.95,minMs:800,maxMs:2500}} as const;
