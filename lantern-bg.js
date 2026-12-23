/* v2.9.2 动态元宵灯会背景（融合外部 Integration.md 代码，位置已调整不遮内容）
   月亮右上缩小 / 灯笼串缩小上提 / 对联仅≥1280px两侧空白 / 烟花孔明灯靠边上空 */
(() => {
  'use strict';
  const scene = document.querySelector('.lantern-scene');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const random = (a,b) => a + Math.random() * (b-a);
  const seconds = (a,b) => random(a,b) + 's';
  const repeat = (count,fn) => Array.from({length:count},(_,i)=>fn(i)).join('');
  const svg = (box,art) => `<svg viewBox="${box}" xmlns="http://www.w3.org/2000/svg">${art}</svg>`;
  function add(parent,name,style='',html='') {
    const el = document.createElement('div');
    el.className = 'lantern-' + name;
    el.style.cssText = style;
    el.innerHTML = html;
    parent.append(el);
    return el;
  }

  // Reuse the ribbed silk, engraved fittings and tassel across all three depths.
  const artwork = `<svg width="0" height="0"><defs>
    <radialGradient id="lantern-silk" r="53%">
      <stop stop-color="var(--lantern-hot)"/><stop offset=".63" stop-color="var(--lantern-red)"/>
      <stop offset="1" stop-color="var(--lantern-edge)"/>
    </radialGradient>
    <radialGradient id="lantern-core">
      <stop stop-color="#ffda47" stop-opacity=".55"/><stop offset="1" stop-color="#ff8e16" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="lantern-metal">
      <stop stop-color="var(--lantern-brass)"/><stop offset=".4" stop-color="#fff1a3"/>
      <stop offset=".67" stop-color="var(--lantern-gold)"/><stop offset="1" stop-color="var(--lantern-brass)"/>
    </linearGradient>
    <g id="lantern-lamp">
      <path d="M50 32V9a5 5 0 1 1 5-5" fill="none" stroke="var(--lantern-gold)" stroke-width="1.8"/>
      <ellipse cx="50" cy="73" rx="50" ry="43" fill="url(#lantern-silk)" stroke="#ff8040"/>
      <g fill="none" stroke="#780011" stroke-opacity=".43" stroke-width="1.6">
        ${[15,30,42].map(r=>`<ellipse cx="50" cy="73" rx="${r}" ry="43"/>`).join('')}
      </g>
      <g id="lantern-fitting">
        <path d="M16 42Q50 29 84 42M12 46Q50 32 88 46" stroke="var(--lantern-gold)" fill="none" stroke-width="1.5"/>
        <rect x="30" y="26" width="40" height="10" rx="3" fill="url(#lantern-metal)"/>
        <path d="M31 30H69" stroke="#98341a" stroke-width="2"/>
      </g>
      <use href="#lantern-fitting" transform="translate(0 146) scale(1 -1)"/>
      <circle cx="50" cy="121" r="3" fill="var(--lantern-gold)"/>
    </g>
    <g id="lantern-fringe" fill="url(#lantern-metal)">
      <path d="M9 0h2v17H9zM6 15h8l4 36-4-2-1 4-3-5-2 5-2-4-4 2z"/>
      <circle cx="10" cy="10" r="5"/><path d="M5 19h10" stroke="var(--lantern-red)" stroke-width="3"/>
    </g>
  </defs></svg>`;

  let w,h,mobile,stars,lamps,air,serial;
  function sky() {
    stars = add(scene,'plane');
    // Each size band has a separate brightness range and independent clocks.
    [95,40,10].forEach((count,layer)=>{
      for(let i=0;i<Math.ceil(count*(mobile ? .42 : 1));i++){
        const d = random(.7,1.5)+layer*.84;
        add(stars,'star'+(layer===2?' lantern-bright':''),
          `left:${random(0,100)}%;top:${random(0,68)}%;width:${d}px;height:${d}px;
           --low:${random(.09,.29)};--high:${random(.38,.59)+layer*.2};
           --time:${seconds(1.4,4.9)};--delay:${seconds(-10,0)}`);
      }
    });
    add(scene,'moon','',svg('0 0 100 100',`<g fill="#ce954c" opacity=".105">
      <path d="M10 44Q10 24 32 12L37 23 28 29Q43 34 32 45L21 43 18 54Z"/>
      <path d="M57 79Q64 68 72 68L77 57 91 55Q88 79 61 88Z"/>
      <circle cx="43" cy="54" r="6"/><circle cx="52" cy="69" r="3"/></g>`));
    [[72,8,72,-32],[80,13,94,-64],[2,16,83,-25]].forEach(([x,y,t,d])=>{
      scene.insertAdjacentHTML('beforeend',svg('0 0 400 62',`
        <path fill="currentColor" d="M0 47Q47 42 89 42Q102 27 130 35C158 0 206 2 225 31Q266 12 288 38L400 44Q321 49 0 47"/>
        <path stroke="currentColor" d="M68 53H324M107 59H204"/>`));
      const cloud = scene.lastElementChild;
      cloud.classList.add('lantern-cloud');
      cloud.style.cssText = `left:${x}%;top:${mobile ? Math.max(4,y-4) : y}%;opacity:.23;--time:${t}s;--delay:${d}s`;
    });
    air = add(scene,'plane');
  }

  function hang(x,y,size,depth) {
    const character = (depth==='far'?'吉祥如意':mobile?'元宵快乐':'花好月圆万家团圆')[serial++%(depth==='far'||mobile?4:8)];
    const el = add(lamps,'hang lantern-'+depth,
      `left:${x-size/2}px;top:${y}px;font-size:${size}px;--period:${seconds(3.6,6.7)};
       --phase:${seconds(-8,0)};--time:${seconds(1.5,3)};--angle:${random(3,8)}deg`,
      '<div class="lantern-halo"></div>'+svg('0 0 100 122',`
        <use href="#lantern-lamp"/>
        <ellipse class="lantern-core" cx="50" cy="73" rx="47" ry="42" fill="url(#lantern-core)"/>
        <text x="50" y="91" text-anchor="middle" font-size="55" font-weight="bold"
          font-family="STKaiti,KaiTi,Kaiti SC,DFKai-SB,serif" fill="var(--lantern-gold)"
          stroke="#9b3013" stroke-width="2" paint-order="stroke">${character}</text>`)+
      svg('0 0 20 53','<use href="#lantern-fringe"/>'));
    el.lastElementChild.classList.add('lantern-tail');
  }

  function garlands() {
    lamps = add(scene,'plane');
    serial=0;
    const size = Math.min(w*(mobile ? .1 : .044),h*.082);
    let paths='';
    // Sample a scaled catenary. Use the same function for the hooks and wire.
    for(const near of [false,true]){
      const n = mobile ? (near?4:6) : (near?8:14);
      const y = u => size*((near?.5:.16) -
        (near?.72:.26)*(Math.cosh((u-.5)*2.8)-1)/(Math.cosh(1.4)-1));
      paths += '<path d="'+repeat(101,i=>{
        const u=i/96-2/96;
        return (i?'L':'M')+u*w+' '+y(u);
      })+'"/>';
      serial=0;
      for(let i=0;i<n;i++){
        const u=(i+.5)/n;
        hang(u*w,y(u),size*(near?(i%2 ? .81 : 1):.43),near?(i%2?'mid':'near'):'far');
      }
    }
    if(w>=1280){
      // Couplets sit in the blank margin beside the 1020px content card, never over it.
      const gap=(w-1052)/2, cw=Math.min(58,gap-28), cx=Math.min(64,gap/2);
      for(const [side,verse] of [['right','灯海映红千里月'],['left','元宵煮沸万家春']]){
        const x=side==='right'?w-cx:cx;
        paths+=`<path d="M${x} 0V${h*.2}"/>`;
        const scroll=add(lamps,'couplet',
          `left:${x}px;width:${cw}px;font-size:${Math.round(cw*.52)}px;line-height:${cw}px`);
        scroll.lang='zh-CN';
        scroll.textContent=verse;
      }
    }
    lamps.insertAdjacentHTML('afterbegin',`<svg width="104%" height="100%" style="left:-2%" overflow="visible">
      <g transform="translate(${w*.02} 0)" fill="none" stroke="var(--lantern-wire)" stroke-width="3">${paths}</g>
      <g transform="translate(${w*.02} -1)" fill="none" stroke="#d29243" opacity=".7">${paths}</g></svg>`);
  }

// Dotted chrysanthemum fireworks behind the drifting lanterns.
  function festival(){
    const points = [[9,20,.8,'#ffd288'],[16,13,.4,'#ff9184'],[90,24,.6,'#ff9980']];
    for(const [x,y,k,color] of points){
      const size=Math.min(w*.2,h*.28)*k;
      const rays=repeat(42,i=>{
        const a=i*Math.PI/21,r=random(60,97);
        return `M0 0Q${Math.cos(a)*r*.55} ${Math.sin(a)*r*.55-6} ${Math.cos(a)*r} ${Math.sin(a)*r+12}`;
      });
      add(scene,'bloom',`left:${x}%;top:${y}%;width:${size}px;color:${color};--time:${seconds(2,4)}`,
        svg('-110 -110 220 220',`<path fill="none" stroke="currentColor" d="${rays}" stroke-dasharray="1 5" stroke-linecap="round" stroke-width="1.35"/>
        <path fill="none" stroke="currentColor" d="${rays}" opacity=".49" stroke-width=".6"/>`));
    }
  }

  // Broken strokes of window light and floating folded-paper lotus lamps.
  function river(){
    const span=1000*w/h;
    const glints=repeat(24,i=>{
      const x=span*(i+.5)/24;
      return `<path stroke="${i%3?'#ff974c':'#ff4762'}" stroke-width="2" opacity=".63" d="${repeat(15,j=>
        `M${x+random(-10,10)-j*.75} ${j*random(6,10)}h${random(4,18)+j}`)}"/>`;
    });
    const lotus=`<g id="lantern-lotus">
      <ellipse cy="6" rx="70" ry="22" fill="url(#lantern-light)"/>
      <path fill="#ff4980" stroke="#ffa98b" d="M0 1Q-34 0 -42 -22Q-20 -24 0 -7Q20 -24 42 -22Q34 0 0 1"/>
      <path fill="#ff865f" stroke="#ffe691" d="M0 0Q-24 -4 -22 -32Q0 -23 0 -8Q0 -23 22 -32Q24 -4 0 0"/>
      <path fill="#fff99f" d="M0 -8Q-15 -18 1 -42Q14 -15 0 -8"/>
      <path fill="#ff4061" stroke="#ffc275" d="M0 2Q-26 2 -33 -11L-10 -8L0 -21L10 -8L33 -11Q26 2 0 2"/>
      <path stroke="#ffd886" d="M-15 7H15M-9 11H7M-11 15H10"/>
    </g>`;
    scene.insertAdjacentHTML('beforeend',svg(`0 0 ${span} 145`,`<defs>${lotus}</defs>
      <g class="lantern-ripples">${glints}</g>
      ${repeat(mobile?4:9,i=>`<use href="#lantern-lotus" transform="translate(${span*(i+.55)/(mobile?4:9)} ${[68,124,43,95][i%4]}) scale(${[.7,1.22,.44,.95][i%4]})"/>`)}`));
    scene.lastElementChild.classList.add('lantern-river');
  }

  function town(){
    // A common roof module, stacked into pagodas and staggered rows of houses.
    const width = Math.max(740,900*w/h);
    const building = (x,y,s,levels) => `<g transform="translate(${x} ${y}) scale(${s})">
      <rect x="-91" width="182" height="520" fill="var(--lantern-roof)"/>
      ${repeat(levels,i=>`<use href="#lantern-house" transform="translate(0 ${-i*78}) scale(${1-i*.12})"/>`)}
      </g>`;
    const row = (step,base,scale) => repeat(Math.ceil(width/step)+2,i=>
      building(step*i,base+random(-17,22),scale*random(.9,1.2),1));
    scene.insertAdjacentHTML('beforeend',svg(`0 0 ${width} 900`,`
      <defs>
        <radialGradient id="lantern-light"><stop stop-color="#ff832a" stop-opacity=".5"/>
          <stop offset="1" stop-color="#ff681b" stop-opacity="0"/></radialGradient>
        <g id="lantern-house">
          <path fill="var(--lantern-roof)" d="M-90 -8H90V80H-90Z"/>
          <ellipse cy="30" rx="112" ry="56" fill="url(#lantern-light)"/>
          <path d="M-120 -17v29M120 -17v29" stroke="#ffbf56" stroke-width="2"/>
          ${[-120,120].map(x=>`<ellipse cx="${x}" cy="6" rx="28" ry="32" fill="url(#lantern-light)"/><ellipse cx="${x}" cy="6" rx="9" ry="12" fill="#ff4020"/><ellipse cx="${x}" cy="6" rx="4" ry="10" fill="#ffad35"/>`).join('')}
          <path fill="var(--lantern-window)" d="${repeat(9,i=>'M'+(i*18-78)+' 15h12v25h-12Z')}"/>
          <path stroke="var(--lantern-roof)" stroke-width="2" d="M-82 23H82M-82 37H82${repeat(9,i=>'M'+(i*18-72)+' 14v27')}"/>
          <path stroke="var(--lantern-tile)" stroke-width="4" d="M-104 5H104M-100 46H100"/>
          <path fill="var(--lantern-roof)" stroke="var(--lantern-tile)" stroke-width="2"
            d="M-144 -50Q-118 -20 -42 -62L-49 -74Q0 -60 49 -74L42 -62Q118 -20 144 -50Q129 -13 98 -4Q0 10 -98 -4Q-129 -13 -144 -50Z"/>
          <path fill="none" stroke="var(--lantern-tile)" stroke-width="1.5"
            d="M-137 -38Q-106 -6 0 -12Q106 -6 137 -38${repeat(25,i=>{
              const u=(i-12)/12;
              return `M${40*u} -61Q${72*u} -24 ${116*u} ${-11-13*u*u}`;
            })}"/>
          <path fill="var(--lantern-roof)" d="M-10 -67L-4 -80 0 -101 4 -80 10 -67Z"/>
        </g>
      </defs>
      <g opacity=".49">${row(104,795,.63)}${building(width*.29,803,.68,3)}${building(width*.76,815,.62,4)}</g>
      <g opacity=".74">${row(168,785,.87)}</g>
      ${building(width*.112,783,1.02,3)}${building(width*.90,780,1.05,3)}
      ${row(207,867,1.06)}`));
    const roofs=scene.lastElementChild;
    roofs.classList.add('lantern-town');
    roofs.setAttribute('preserveAspectRatio','none');
    add(scene,'reflection');
  }

  function rise(progress=0){
    const d=random(13,25), t=random(20,32);
    const el=add(air,'rise',`left:${Math.random()<.5?random(3,20):random(80,96)}%;width:${d}px;height:${1.32*d}px;
      --time:${t}s;--delay:${-progress*t}s;--wave:${seconds(2,4)}`);
    add(el,'float');
    el.onanimationend=()=>el.remove();
  }
  function burst(){
    const x=(Math.random()<.5?random(.05,.2):random(.8,.95))*w, y=random(.1,.34)*h;
    const color=Math.random()<.5?'var(--lantern-gold)':'#ff6553';
    const n=mobile?14:24;
    for(let i=0;i<n;i++){
      const a=2*Math.PI*i/n, r=random(28,Math.min(87,w*.17));
      const dot=add(air,'spark',`left:${x}px;top:${y}px;color:${color};
        --x:${Math.cos(a)*r}px;--y:${Math.sin(a)*r}px`);
      dot.onanimationend=()=>dot.remove();
    }
  }

  // Schedule only while visible. Existing CSS animations resume at their saved phase.
  let skyTimer,fireTimer,resizeTimer;
  function schedule(){
    clearTimeout(skyTimer);
    clearTimeout(fireTimer);
    scene.classList.toggle('lantern-paused',document.hidden);
    if(document.hidden||motion.matches)return;
    function launch(){
      skyTimer=setTimeout(()=>{rise();launch()},random(3600,6200));
    }
    function fireworks(){
      fireTimer=setTimeout(()=>{burst();fireworks()},random(14500,31000));
    }
    launch();
    fireworks();
  }
  function render(){
    scene.innerHTML=artwork;
    w=scene.clientWidth;
    h=scene.clientHeight;
    mobile=w<768;
    sky();
    if(!motion.matches){
      for(let i=0;i<(mobile?5:13);i++)rise(random(.19,.83));
      for(let i=0;i<(mobile?11:25);i++){
        const d=random(1.3,3.3);
        add(air,'mote',`width:${d}px;height:${d}px;left:${random(0,100)}%;
          --time:${seconds(9,19)};--delay:${seconds(-19,0)}`);
      }
    }
    festival();
    town();
    river();
    garlands();
    schedule();
  }
  // Limit pointer writes to one per frame. No continuous JS animation loop.
  let frame=0;
  window.addEventListener('pointermove',e=>{
    if(frame||mobile||e.pointerType!=='mouse'||motion.matches||document.hidden)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      const x=e.clientX/w-.5,y=e.clientY/h-.5;
      stars.style.transform=`translate(${-10*x}px,${-7*y}px)`;
      lamps.style.transform=`translate(${7*x}px,${4*y}px)`;
    });
  });
  window.addEventListener('resize',()=>{
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(render,180);
  });
  motion.addEventListener('change',render);
  document.addEventListener('visibilitychange',schedule);
  render();
})();
