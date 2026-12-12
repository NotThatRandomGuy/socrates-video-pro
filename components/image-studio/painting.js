'use strict';
const ImagePainting = (() => {
  const D=ImageDocument;
  function line(ctx,points){ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);}
  function wand(source,point,tolerance) {
    const w=source.width,h=source.height,x0=Math.floor(point[0]),y0=Math.floor(point[1]);
    const mask=D.canvas(w,h),ctx=mask.getContext('2d'),result=ctx.createImageData(w,h);
    if(x0<0||x0>=w||y0<0||y0>=h)return mask;
    const src=source.getContext('2d').getImageData(0,0,w,h).data,first=y0*w+x0,color=src.slice(first*4,first*4+4);
    const queue=new Uint32Array(w*h),seen=new Uint8Array(w*h);let head=0,tail=0;
    function visit(i){
      if(seen[i])return;seen[i]=1;
      for(let k=0;k<4;k++)if(Math.abs(src[4*i+k]-color[k])>tolerance)return;
      result.data[4*i+3]=255;queue[tail++]=i;
    }
    visit(first);
    while(head<tail){const i=queue[head++],x=i%w;if(x)visit(i-1);if(x<w-1)visit(i+1);if(i>=w)visit(i-w);if(i<w*(h-1))visit(i+w);}
    ctx.putImageData(result,0,0);return mask;
  }
  function selection(source,tool,points,feather,tolerance){
    let mask=D.canvas(source.width,source.height);
    const ctx=mask.getContext('2d'),[x,y]=points[0],[ex,ey]=points.at(-1);
    if(tool==='Magic wand')mask=wand(source,points[0],tolerance);
    else if(tool==='Rectangle select')ctx.fillRect(x,y,ex-x,ey-y);
    else if(tool==='Ellipse select'){ctx.beginPath();ctx.ellipse((x+ex)/2,(y+ey)/2,Math.abs(ex-x)/2,Math.abs(ey-y)/2,0,0,Math.PI*2);ctx.fill();}
    else{line(ctx,points);ctx.closePath();ctx.fill();}
    if(!feather)return mask;
    const soft=D.canvas(mask.width,mask.height),s=soft.getContext('2d');s.filter='blur('+feather+'px)';s.drawImage(mask,0,0);return soft;
  }
  function bounds(mask){
    const w=mask.width,h=mask.height,a=mask.getContext('2d').getImageData(0,0,w,h).data;
    let left=w,top=h,right=-1,bottom=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(a[(y*w+x)*4+3]){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
    if(right<left)throw Error('Please select an area of the image first.');
    return {x:left,y:top,w:right-left+1,h:bottom-top+1};
  }
  function retouch(ctx,source,tool,points,anchor,diameter){
    if(tool!=='Blemish removal'&&!anchor)throw Error('Alt-click the image to choose a sample point first.');
    const r=Math.max(1,diameter/2),w=source.width,h=source.height;
    const src=source.getContext('2d').getImageData(0,0,w,h).data;
    const tip=D.canvas(Math.ceil(r*2),Math.ceil(r*2)),brush=tip.getContext('2d'),pixels=brush.createImageData(tip.width,tip.height);
    const index=(x,y)=>4*(U.clamp(Math.floor(y),0,h-1)*w+U.clamp(Math.floor(x),0,w-1));
    function stamp(x,y){
      const sx=anchor?anchor[0]+x-points[0][0]:x,sy=anchor?anchor[1]+y-points[0][1]:y;
      const correction=[0,0,0],ring=[0,0,0];
      for(let n=0;n<12;n++){const angle=n*Math.PI/6,dx=Math.cos(angle)*r,dy=Math.sin(angle)*r;
        const a=index(x+dx,y+dy),b=index(sx+dx,sy+dy);
        for(let k=0;k<3;k++){correction[k]+=(src[a+k]-src[b+k])/12;ring[k]+=src[a+k]/12;}
      }
      for(let j=0;j<tip.height;j++)for(let i=0;i<tip.width;i++){
        const dx=i+.5-r,dy=j+.5-r,coverage=U.clamp((1-Math.hypot(dx,dy)/r)*4,0,1);
        const from=index(sx+dx,sy+dy),out=(j*tip.width+i)*4;
        for(let k=0;k<3;k++)pixels.data[out+k]=tool==='Blemish removal'?ring[k]:src[from+k]+(tool==='Healing brush'?correction[k]:0);
        pixels.data[out+3]=coverage*src[from+3];
      }
      brush.putImageData(pixels,0,0);ctx.drawImage(tip,x-r,y-r);
    }
    stamp(...points[0]);
    for(let i=1;i<points.length;i++){const [x,y]=points[i-1],[ex,ey]=points[i],n=Math.ceil(Math.hypot(ex-x,ey-y)/Math.max(1,r/2));for(let j=1;j<=n;j++)stamp(x+(ex-x)*j/n,y+(ey-y)*j/n);}
  }
  function marks(source,tool,points,options,mask){
    const c=D.canvas(source.width,source.height),ctx=c.getContext('2d'),[x,y]=points[0],[ex,ey]=points.at(-1);
    ctx.fillStyle=ctx.strokeStyle=options.color;
    if(tool==='Gradient'){
      if(x===ex&&y===ey)throw Error('Drag to set the gradient direction.');
      const grad=ctx.createLinearGradient(x,y,ex,ey);grad.addColorStop(0,options.color);grad.addColorStop(1,options.second);ctx.fillStyle=grad;ctx.fillRect(0,0,c.width,c.height);
    }else if(tool==='Rectangle')ctx.fillRect(x,y,ex-x,ey-y);
    else if(tool==='Ellipse'){ctx.beginPath();ctx.ellipse((x+ex)/2,(y+ey)/2,Math.abs(ex-x)/2,Math.abs(ey-y)/2,0,0,Math.PI*2);ctx.fill();}
    else if(['Clone stamp','Healing brush','Blemish removal'].includes(tool))retouch(ctx,source,tool,points,options.anchor,options.size);
    else{
      ctx.lineWidth=tool==='Pencil'?1:options.size;ctx.lineCap=ctx.lineJoin='round';
      if(points.length===1||points.every(p=>p[0]===x&&p[1]===y)){ctx.beginPath();ctx.arc(x,y,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();}
      else{line(ctx,points);ctx.stroke();}
    }
    if(mask){ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);}
    return c;
  }
  function local(ctx,l){const inverse=new DOMMatrix(l.matrix).inverse();ctx.setTransform(inverse);}
  function apply(l,stroke,eraser){
    const c=D.raw(l),ctx=c.getContext('2d');local(ctx,l);
    ctx.globalCompositeOperation=eraser?'destination-out':'source-over';ctx.drawImage(stroke,0,0);l.pixels=D.store(c);
  }
  function maskLayer(l,selection){
    if(!selection)throw Error('Make a selection to define the visible part of this layer.');
    const c=D.canvas(l.w,l.h),ctx=c.getContext('2d');local(ctx,l);ctx.drawImage(selection,0,0);l.mask=D.store(c);
  }
  return {selection,bounds,marks,apply,maskLayer,line};
})();
