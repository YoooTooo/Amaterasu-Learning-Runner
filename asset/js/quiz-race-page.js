import {DEFAULT_SCENARIO, QuizRaceSimulation, RENDER_API_VERSION, normalizeScenario} from '../../packages/quiz-race/src/index.js';

const canvas=document.querySelector('#race'),ctx=canvas.getContext('2d',{alpha:false});
const errorBox=document.querySelector('#error');
const assets={};let scenario=null,simulation=null,ready=false,animation=0,last=0;
const assetPaths={background:'../background/1.webp',amaterasu:'../charactor/amaterasu/nomal.png',zora:'../charactor/zora/uniform_walk.png'};

function loadImage(path){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error(`Failed to load ${path}`));image.src=new URL(path,import.meta.url).href;});}
async function loadAssets(){const entries=await Promise.all(Object.entries(assetPaths).map(async([key,path])=>[key,await loadImage(path)]));Object.assign(assets,Object.fromEntries(entries));ready=true;return true;}
const assetsPromise=loadAssets().catch(error=>{errorBox.style.display='block';errorBox.textContent=String(error);throw error;});

function roundRect(x,y,w,h,r,fill){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();}
function drawCover(image,x,y,w,h){const scale=Math.max(w/image.width,h/image.height),sw=w/scale,sh=h/scale;ctx.drawImage(image,(image.width-sw)/2,(image.height-sh)/2,sw,sh,x,y,w,h);}
function drawSprite(image,frame,count,x,y,size,flip=false){const fw=image.width/count,fh=image.height;ctx.save();if(flip){ctx.translate(x+size,y);ctx.scale(-1,1);x=0;}ctx.drawImage(image,Math.floor(frame%count)*fw,0,fw,fh,x,y,size,size);ctx.restore();}
function drawLane(id,y,state){
  const racer=state.racers[id],color=id==='amaterasu'?'#ffd66b':'#68e5ff',label=id==='amaterasu'?'AMATERASU':'ZORA';
  ctx.save();ctx.textAlign='left';ctx.beginPath();ctx.rect(0,y,1080,650);ctx.clip();drawCover(assets.background,0,y,1080,650);ctx.fillStyle='rgba(10,8,32,.32)';ctx.fillRect(0,y,1080,650);
  const roadY=y+480;ctx.fillStyle='#342a49';ctx.fillRect(0,roadY,1080,170);ctx.fillStyle='#fff4';for(let x=-100+(state.timeMs*.3)%180;x<1100;x+=180)ctx.fillRect(x,roadY+80,100,10);
  for(const obstacle of state.obstacles)if(obstacle.lane===id){const relative=(obstacle.progress-racer.progress)*1250+790;if(relative>-80&&relative<1150){ctx.fillStyle=obstacle.hit?'#775b67':'#4a314f';ctx.fillRect(relative,roadY-75,56,75);ctx.fillStyle='#ffcf55';ctx.beginPath();ctx.arc(relative+28,roadY-72,22,0,Math.PI*2);ctx.fill();}}
  const px=230,py=roadY-220+racer.y*90,frame=Math.floor(state.timeMs/105);if(id==='amaterasu')drawSprite(assets.amaterasu,racer.hitMs?7:1+frame%4,14,px,py,220);else drawSprite(assets.zora,racer.hitMs?0:frame,8,px,py,220);
  roundRect(52,y+38,976,98,30,'rgba(10,8,28,.84)');ctx.fillStyle=color;ctx.font='900 42px system-ui';ctx.fillText(label,82,y+101);ctx.fillStyle='#fff2';ctx.fillRect(430,y+76,540,20);ctx.fillStyle=color;ctx.fillRect(430,y+76,540*racer.progress,20);ctx.fillStyle='#fff';ctx.font='800 30px monospace';ctx.textAlign='right';ctx.fillText(`${Math.round(racer.progress*100)}%`,990,y+106);ctx.textAlign='left';
  if(racer.hitMs){ctx.fillStyle='#ff5178';ctx.font='900 54px system-ui';ctx.fillText('HIT!',500,roadY-130);}
  ctx.restore();
}
function render(){
  if(!ready||!simulation)return false;const state=simulation.getState();ctx.clearRect(0,0,1080,1920);ctx.fillStyle='#100c22';ctx.fillRect(0,0,1080,1920);
  ctx.textAlign='center';ctx.fillStyle='#ffc94a';ctx.font='900 76px system-ui';ctx.fillText(scenario.title||'QUIZ RACE',540,100);ctx.fillStyle='#fff';ctx.font='900 112px system-ui';ctx.fillText(scenario.answer||'?',540,225);ctx.font='700 28px monospace';ctx.fillStyle='#cfc9e8';ctx.fillText(`${scenario.pattern.toUpperCase()} ・ ${Math.max(0,(scenario.durationMs-state.timeMs)/1000).toFixed(1)}s`,540,285);
  drawLane('amaterasu',330,state);drawLane('zora',1010,state);
  if(state.finished){ctx.fillStyle='rgba(7,5,20,.72)';ctx.fillRect(0,0,1080,1920);roundRect(100,680,880,500,54,'#211a42');ctx.strokeStyle='#ffc94a';ctx.lineWidth=12;ctx.stroke();ctx.fillStyle='#ffc94a';ctx.font='900 64px system-ui';ctx.fillText('WINNER',540,810);ctx.fillStyle='#fff';ctx.font='900 90px system-ui';ctx.fillText(state.winner==='amaterasu'?'AMATERASU':'ZORA',540,950);ctx.font='700 36px system-ui';ctx.fillText('KAMI NIHONGO',540,1080);}
  return true;
}
async function resolveScenario(input){if(typeof input==='string'){const response=await fetch(input,{cache:'no-store'});if(!response.ok)throw new Error(`Scenario request failed: ${response.status}`);return normalizeScenario(await response.json());}return normalizeScenario(input);}
async function loadScenario(input){scenario=await resolveScenario(input);simulation=null;return structuredClone(scenario);}
async function initialize(){await assetsPromise;if(!scenario)scenario=normalizeScenario(DEFAULT_SCENARIO);simulation=new QuizRaceSimulation(scenario);render();return simulation.getState();}
function step(deltaMs){if(!simulation)throw new Error('Call initialize() first');const state=simulation.step(deltaMs);render();return state;}
function startPreview(){cancelAnimationFrame(animation);last=performance.now();const loop=now=>{if(simulation&&!simulation.finished){step(Math.min(50,now-last));last=now;animation=requestAnimationFrame(loop);}};animation=requestAnimationFrame(loop);}

window.KamiQuizRaceRender={version:RENDER_API_VERSION,loadScenario,whenAssetsReady:()=>assetsPromise,initialize,step,render,getState:()=>simulation?.getState()??null,isFinished:()=>simulation?.finished??false,drainAudioEvents:()=>simulation?.drainAudioEvents()??[]};
const params=new URLSearchParams(location.search);loadScenario(params.get('scenario')||DEFAULT_SCENARIO).then(initialize).then(()=>{if(params.get('manual')!=='1')startPreview();}).catch(error=>{errorBox.style.display='block';errorBox.textContent=String(error);});
