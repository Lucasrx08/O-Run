import {findPunchGrid} from './punchScan';

// Locate the printed circles relative to the punch grid. Both the ring and
// the centre matter: letters, shadows and two filled circles are ambiguous.
function readFromGrid(image:ImageData,count:number,firstNumber=1){
 const {data,width,height}=image;
 const grid=findPunchGrid(data,width,height,count);
 if(!grid)return {};
 const [left,right]=grid, dx=right[0]-left[0],dy=right[1]-left[1],span=Math.hypot(dx,dy);
 const pixel=(x:number,y:number)=>{
  const px=Math.round(left[0]+x*dx-y*dy),py=Math.round(left[1]+x*dy+y*dx);
  if(px<0||py<0||px>=width||py>=height)return 255;
  const i=4*(py*width+px);return (data[i]+data[i+1]+data[i+2])/3;
 };
 const filled=(x:number,y:number)=>{
  let rim=0,inside=0;
  for(let i=0;i<16;i++){
   const a=i*Math.PI/8,c=Math.cos(a),s=Math.sin(a);
   const paper=pixel(x+.016*c,y+.016*s);
   if(paper-Math.min(...[.009,.0105,.012].map(r=>pixel(x+r*c,y+r*s)))>55)rim++;
   if(paper-pixel(x+.005*c,y+.005*s)>70)inside++;
  }
  return rim>=10&&inside>=9;
 };
 const row=(start:number,y:number,length:number,offset:number)=>{
  const hits:number[]=[];
  for(let i=0;i<length;i++){
   const x=start+i*.03;
   let found=false;
   for(let ox=-.007;ox<=.007&&!found;ox+=.002)
    for(let oy=-.012;oy<=.012&&!found;oy+=.002)found=filled(x+ox,y+oy);
   if(found)hits.push(i+offset);
  }
  return hits;
 };
 if(span<260)return {};
 const cards=row(.132,-.108,count===3?12:count===4?5:6,1);
 const pupils=[...row(.736,-.218,9,firstNumber),...row(.736,-.163,9,firstNumber+9),...row(.646,-.108,12,firstNumber+18)];
 return {card:cards.length===1?cards[0]:undefined,pupil:pupils.length===1?pupils[0]:undefined};
}

// The last row has twelve evenly spaced bubbles even when the punch strip
// is creased. Fit that row independently to recover the header geometry.
function readFromCircles(image:ImageData,count:number,first:number){
 const {width:w,height:h,data}=image, mask=new Uint8Array(w*h);
 for(let i=0;i<mask.length;i++)mask[i]=(data[i*4]+data[i*4+1]+data[i*4+2])/3<110?1:0;
 const circles:{x:number;y:number;r:number}[]=[];
 for(let i=0;i<mask.length;i++){
  if(!mask[i])continue;
  const stack=[i];mask[i]=0;let x0=w,x1=0,y0=h,y1=0,n=0;
  while(stack.length){
   const k=stack.pop()!,x=k%w,y=Math.floor(k/w);n++;
   x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
   for(const j of [k-1,k+1,k-w,k+w])if(mask[j]){mask[j]=0;stack.push(j);}
  }
  const diameter=x1-x0,ratio=(y1-y0)/diameter;
  if(diameter>=6&&diameter<=w*.06&&ratio>.65&&ratio<1.4&&n>diameter*1.7)
   circles.push({x:(x1+x0)/2,y:(y1+y0)/2,r:diameter/2});
 }
 let best=0,base:typeof circles[number]|undefined,dx=0,dy=0;
 for(const a of circles.filter(c=>c.x>w*.35))for(const b of circles){
  const step=(b.x-a.x)/11,rise=(b.y-a.y)/11;
  if(step<a.r*2.15||step>a.r*3.6||Math.abs(rise)>step*.25||Math.abs(a.r-b.r)>a.r*.35)continue;
  let matches=0;
  for(let k=1;k<11;k++)if(circles.some(c=>Math.abs(c.r-a.r)<a.r*.4&&Math.hypot(c.x-a.x-step*k,c.y-a.y-rise*k)<step*.23))matches++;
  if(matches>best){best=matches;base=a;dx=step;dy=rise;}
 }
 if(!base||best<9)return {};
 const origin=base;
 function mark(col:number,row:number){
  const x=origin.x+col*dx-row*dy,y=origin.y+col*dy+row*dx;
  const near=circles.filter(c=>Math.abs(c.r-origin.r)<origin.r*.45&&Math.hypot(c.x-x,c.y-y)<dx*.47).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
  if(!near)return false;
  let dark=0,total=0;
  for(let py=Math.round(near.y-near.r*.7);py<=near.y+near.r*.7;py++)for(let px=Math.round(near.x-near.r*.7);px<=near.x+near.r*.7;px++){
   if(Math.hypot(px-near.x,py-near.y)>near.r*.68)continue;
   const i=(py*w+px)*4;total++;if((data[i]+data[i+1]+data[i+2])/3<140)dark++;
  }
  return total>0&&dark/total>.36;
 }
 const cards=[],pupils=[];
 for(let i=0;i<(count===3?12:count===4?5:6);i++)if(mark(i-17.2,0))cards.push(i+1);
 for(let i=0;i<30;i++)if(mark(i<18?3+i%9:i-18,i<9?-3.65:i<18?-1.82:0))pupils.push(i+first);
 return {card:cards.length===1?cards[0]:undefined,pupil:pupils.length===1?pupils[0]:undefined};
}
export function readCartonHeader(image:ImageData,count:number,first=1){
 const grid=readFromGrid(image,count,first);
 if(grid.card&&grid.pupil!==undefined)return grid;
 const circles=readFromCircles(image,count,first);
 return {card:grid.card??circles.card,pupil:grid.pupil??circles.pupil};
}
