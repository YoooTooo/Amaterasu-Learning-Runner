export interface ShareResultData {
  gameName: string;
  brandName: string;
  gameUrl: string;
  title?: string;
  stats: Array<{ label: string; value: string | number }>;
  accent?: string;
}

export function formatShareText(data:ShareResultData):string{return `${data.gameName} — ${data.stats.map(stat=>`${stat.label}: ${stat.value}`).join(' / ')}`;}

export async function createResultPng(data: ShareResultData, size={width:1080,height:1080}): Promise<Blob> {
  const canvas=document.createElement('canvas');canvas.width=size.width;canvas.height=size.height;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas 2D is unavailable');
  const gradient=ctx.createLinearGradient(0,0,size.width,size.height);gradient.addColorStop(0,'#17132e');gradient.addColorStop(1,'#3a2450');ctx.fillStyle=gradient;ctx.fillRect(0,0,size.width,size.height);
  ctx.textAlign='center';ctx.fillStyle=data.accent??'#ffc94a';ctx.font='900 48px system-ui';ctx.fillText(data.brandName,size.width/2,100);
  ctx.fillStyle='#fff';ctx.font='900 76px system-ui';ctx.fillText(data.title??data.gameName,size.width/2,220);
  ctx.font='800 42px system-ui';data.stats.forEach((stat,index)=>{const y=360+index*105;ctx.fillStyle='#bbb4d5';ctx.fillText(stat.label.toUpperCase(),size.width/2,y);ctx.fillStyle='#fff';ctx.font='900 58px system-ui';ctx.fillText(String(stat.value),size.width/2,y+60);ctx.font='800 42px system-ui';});
  ctx.fillStyle='#d8d2e8';ctx.font='700 28px system-ui';ctx.fillText(data.gameUrl,size.width/2,size.height-60);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG encoding failed')),'image/png'));
}

export function downloadPng(blob: Blob, filename='result.png'): void { const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),0); }

export async function shareResult(data: ShareResultData, png?: Blob): Promise<'shared'|'copied'> {
  const text=formatShareText(data);
  const file=png&&typeof File!=='undefined'?new File([png],'result.png',{type:'image/png'}):undefined;
  const payload:ShareData={title:data.gameName,text,url:data.gameUrl,...(file&&navigator.canShare?.({files:[file]})?{files:[file]}:{})};
  if(navigator.share){await navigator.share(payload);return 'shared';}
  await navigator.clipboard.writeText(`${text} ${data.gameUrl}`);return 'copied';
}

export async function copyGameUrl(url:string):Promise<void>{await navigator.clipboard.writeText(url);}
