// Run from the directory containing the demonstration captures.
const {createCanvas,GlobalFonts,loadImage}=require('@napi-rs/canvas');
const fs=require('node:fs'),{once}=require('node:events');
const K='#16162e',L='#303058',P='#f2f1ff',W='#ffffff',Y='#c0b4ff',V='#a8ccff',G='#8befb6',R='#ff7257',RD='#ac3728',GR='#117456';
const fps=24,duration=90,X=1920,H=1080;
for(const [f,n] of Object.entries({B:'SpaceGrotesk700',A:'SpaceGrotesk500',M:'JetBrainsMono500',MB:'JetBrainsMono700'})){
 if(!GlobalFonts.registerFromPath('./art/'+n+'.ttf',f))throw Error(n)
}
const canvas=createCanvas(X,H),c=canvas.getContext('2d');
let mascot;
const read=n=>JSON.parse(fs.readFileSync('captures/'+n+'.json','utf8'));
const fail=read('fail'),pass=read('pass'),diff=read('diff'),facts=read('facts'),report=JSON.parse(read('failed-json').output);
const sentence=report.rules[0].states,trigger=report.findings[0].match.premises[0][0][1],missing=report.findings[0].match.expected[1];
const rule=report.findings[0].match.rule.join('#');
const policy=fs.readFileSync('captures/CONTRIBUTING.md','utf8').trim().split('\n');
const cues=require('./cues.json');
const start=[...cues.map(row=>row[0]),duration];
const cap=cues.map(row=>row[2]);
const scenes=cap.length;
const stamp=s=>new Date(Math.round(s*1000)).toISOString().split('T')[1].replace('Z','').replace('.',',');
fs.writeFileSync('captions.srt',cap.map((s,i)=>(i+1)+'\n'+stamp(start[i]+.2)+' --> '+stamp(start[i+1]-.2)+'\n'+s+'\n').join('\n'));
fs.writeFileSync('narration.txt',cap.join('\n')+'\n');
const clamp=(x,l=0,h=1)=>Math.max(l,Math.min(h,x)),ease=x=>1-(1-clamp(x))**4;
const q=(x,s=0,d=.6)=>ease((x-s)/d),smooth=x=>.5-.5*Math.cos(Math.PI*clamp(x)),pop=x=>1-Math.exp(-7*clamp(x))*Math.cos(10*clamp(x));
function save(f){c.save();f();c.restore()}
function layer(a,f){if(a<=0)return;save(()=>{c.globalAlpha*=clamp(a);f()})}
function pose(x,y,r,k,f){save(()=>{c.translate(x,y);c.rotate(r);c.scale(k,k);f()})}
function box(x,y,w,h,bg,rad=0,edge=null,lw=3){
 c.beginPath();c.roundRect(x,y,w,h,Math.min(rad,Math.max(0,w/2),h/2));if(bg){c.fillStyle=bg;c.fill()}if(edge){c.strokeStyle=edge;c.lineWidth=lw;c.stroke()}
}
function disk(x,y,r,col,b=null,lw=3){c.beginPath();c.arc(x,y,Math.max(0,r),0,Math.PI*2);c.fillStyle=col;c.fill();if(b){c.lineWidth=lw;c.strokeStyle=b;c.stroke()}}
function line(x,y,a,b,col=K,w=3){c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.strokeStyle=col;c.lineWidth=w;c.stroke()}
function font(size,f){c.font=size+'px "'+f+'"'}
function measure(t,size,f='B'){font(size,f);return c.measureText(t).width}
function txt(t,x,y,size=48,col=K,f='B',align='left',max=Infinity){
 let w=measure(t,size,f);if(w>max)font(size*max/w,f);c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=col;c.fillText(t,x,y);return Math.min(w,max)
}
function tag(t,x,y,bg=Y,fg=K,s=25){let w=measure(t,s,'MB')+50;box(x,y,w,s+29,bg,40,fg===W?null:K,2.5);txt(t,x+25,y+s+7,s,fg,'MB')}
function paper(x,y,w,h,bg=W,r=23,shadow=11){box(x+shadow,y+shadow,w,h,K,r);box(x,y,w,h,bg,r,K,4)}
function spark(x,y,sz,col,r=0){pose(x,y,r,sz,()=>{c.beginPath();c.moveTo(0,-1);for(let j=0;j<4;j++){c.quadraticCurveTo(.075,-.075,1,0);c.rotate(Math.PI/2)}c.fillStyle=col;c.fill()})}
function check(x,y,k,col=K){line(x-k*.5,y,x-k*.13,y+k*.37,col,k*.17);line(x-k*.13,y+k*.37,x+k*.56,y-k*.39,col,k*.17)}
function xmark(x,y,r,col=K){line(x-r,y-r,x+r,y+r,col,r*.4);line(x+r,y-r,x-r,y+r,col,r*.4)}
function drawLevel(x,y,k,bubble,r=0){pose(x,y,r,k,()=>{
 box(-145,-44,290,97,'#6965b2',16,K,6);box(-145,-51,290,94,Y,16,K,6);
 for(let i=-6;i<=6;i++)line(i*21,41,i*21,i%2?30:21,K,3);
 box(-106,-32,212,46,P,22,K,4);box(-99,-25,198,32,G,15);
 for(const i of [-30,30])line(i,-29,i,12,K,3);
 box(-22+bubble*70,-22,44,26,'#fffddd',13,K,2.5);
 line(-132,-22,-132,10,K,4);line(132,-22,132,10,K,4)
})}
function file(x,y,k,col,suffix,rotate=0,dead=false){pose(x,y,rotate,k,()=>{
 c.beginPath();c.moveTo(-103,-133);c.lineTo(40,-133);c.lineTo(103,-70);c.lineTo(103,133);c.lineTo(-103,133);c.closePath();
 c.fillStyle=col;c.fill();c.lineWidth=6;c.strokeStyle=K;c.stroke();
 line(40,-133,40,-70,K,6);line(40,-70,103,-70,K,6);
 txt(suffix,-78,6,59,K,'MB');for(let i=0;i<3;i++)line(-72,43+24*i,i===2?25:73,43+24*i,K,6)
 if(dead){disk(87,112,50,R,K,6);xmark(87,112,17)}
})}
function grid(bg,ink){box(0,0,X,H,bg);save(()=>{c.globalAlpha=.085;for(let i=0;i<X;i+=54)line(i,0,i,H,ink,1.4);for(let i=0;i<H;i+=54)line(0,i,X,i,ink,1.4)})}
const headings=cues.map(row=>row[1]);
function chrome(i,t,dark){
 const fg=dark?P:K;
 drawLevel(129,81,.39,i<6?.69*Math.cos(t*.9):0,i<6?.03:0)
 txt('code-align',208,99,52,fg);
 txt(String(i+1).padStart(2,'0')+'  /  14     '+headings[i],960,93,27,fg,'MB','center')
 txt(i>8&&i<13?'LEAN 4.37.1    /    EXAMPLE':'SAMPLE REPO   /   CLI REPLAY',1832,93,23,fg,'MB','right')
 line(85,137,1835,137,fg,2.7);
 for(let n=0;n<scenes;n++){
  let p=clamp((t-start[n])/(start[n+1]-start[n])),x=87+126*n;
  box(x,1038,113,7,dark?'#416078':'#d4d2c8',4);
  if(p>0)box(x,1038,p*113,7,n===i?(dark?Y:RD):fg,4)
 }
}
function caption(i,t,dark){
 const str=cap[i],width=measure(str,39,'A');
 let lines=[str];
 if(width>1610){
   let best=Infinity;
   for(let j=0;j<str.length;j++)if(str[j]===' '){
     let words=[str.slice(0,j),str.slice(j+1)],ws=words.map(s=>measure(s,39,'A'));
     let cost=Math.max(...ws)+(/[.?!,]$/.test(words[0])?0:160);
     if(cost<best){best=cost;lines=words}
   }
 }
 let w=Math.max(...lines.map(s=>measure(s,39,'A')))+85;
 layer(Math.min(q(t,.1,.28),q(start[i+1]-start[i]-t,.12,.28)),()=>{
   box(960-w/2,lines.length>1?887:907,w,lines.length>1?120:84,dark?P:K,18);
   lines.forEach((s,j)=>txt(s,960,lines.length===1?963:935+j*47,39,dark?K:P,'A','center',1755))
 })
}
function term(x,y,w,h,ttl){
 paper(x,y,w,h,K,25,12);box(x+3,y+3,w-6,h-6,null,24,L,3);
 for(let j=0;j<3;j++)disk(x+46+j*29,y+43,8,[R,Y,G][j])
 txt(ttl,x+w-41,y+51,23,'#c9e2ed','M','right');line(x+2,y+83,x+w-2,y+83,L,3)
}
function cmd(x,y,str,s,t){const chars=Math.floor(clamp(t/.95)*str.length),v=str.slice(0,chars);
 txt('$',x,y,s,G,'MB');let width=txt(v,x+s,y,s,P,'MB');
 if(t<.98)box(x+s+width+6,y-s*.83,s*.51,s,Y,2)}
function reveal(t,s,f){const p=q(t,s,.67);layer(p,()=>{c.translate(0,32*(1-p));f()})}
function failIntro(t){
  grid(P,K); const tilt=-.14+.06*Math.sin(2*t);
  tag('PULL REQUEST   /   01',112,213,Y)
  txt('One file gone.',100,435,139,K,'B','left',1110)
  reveal(t,.42,()=>txt('Check failed.',100,590,139,RD,'B','left',1110));
  reveal(t,.78,()=>{box(108,684,1100,108,K,19);txt(fail.output.split('\n')[5].trim(),149,754,41,'#ffae94','MB','left',1020)});
  pose(1490,480,tilt,1,()=>{
   disk(0,0,291,Y,K,5);for(let j=0;j<48;j++){c.rotate(Math.PI/24);line(0,-272,0,j%4?-259:-242,K,j%4?2:5)}
   file(-8,-18,1.42,W,'.md',-.02,true);
  });
  for(const [x,y,r] of [[1194,239,31],[1781,281,50],[1700,767,43]])spark(x,y,r*(.9+.17*Math.cos(t*3)),K,t*.3)
}
function diffShot(t){
 grid(Y,K);txt('What changed?',100,290,99);
 const drop=smooth((t-.9)/.75)
 paper(101,355,813,447);paper(992,355,813,447,drop>.5?'#ffe5dc':W);
 tag('UNCHANGED',141,387,G);tag(drop>.5?'DELETED':'TRACKED',1032,387,drop>.5?R:G)
 file(510,565, .81,V,'.ts',-.06)
 save(()=>{c.setLineDash([13,12]);box(1319,464,162,201,null,7,RD,4)})
 layer(1-drop,()=>file(1399,565+drop*170,.78,P,'.md',drop*.4));
 layer(drop,()=>{xmark(1399,564,35,RD)})
 txt(trigger,507,747,42,K,'MB','center',738)
 txt(missing,1400,747,42,drop>.5?RD:K,'MB','center',738)
 reveal(t,1.15,()=>{pose(1496,242,.01,1,()=>{box(-295,-40,590,80,K,10);txt(diff.output.trim().replace('\t','  '),0,13,33,'#ffac91','MB','center')})})
 disk(953,573,55,K);txt('≠',953,591,52,W,'MB','center')
}
function decision(t){
 grid(P,K);
 pose(965,511,-.015+.007*Math.sin(.85*t),1,()=>{
 paper(-800,-294,1600,600,W,17,15)
 for(let j=0;j<7;j++)line(-797,-134+j*65,795,-134+j*65,'#d6e1ec',2)
 line(-698,-290,-698,300,'#eeada7',2)
 txt('CONTRIBUTING.md',-625,-200,34,L,'MB')
 tag('MARKDOWN',508,-249,V)
 txt(policy[0].slice(2),-627,-60,78,K)
 const a=sentence.indexOf('must')
 const one=sentence.slice(0,a).trim(),two=sentence.slice(a);
 txt(one,-625,66,61,K,'A')
 box(-635,91,Math.max(0,(measure(two,61)+29)*q(t,1.75,.92)),76,Y,4)
 txt(two,-625,151,61,K)
 reveal(t,3.13,()=>{txt('A package named search must be allowed to have an entry point.',-625,267,34,GR,'MB','left',1235)})
 })
 spark(1640,722,49,RD,.4+t*.2);spark(1744,670,29,K,t*.4)
}
function ruleShot(t){
 grid(K,P);txt('The generated check.',102,292,90,P);txt('FROM MARKDOWN',1795,277,32,Y,'MB','right')
 const exp=JSON.parse(report.rules[0].expression),a='when: '+exp.when,b='then: '+exp.then
 const u=q(t,3.5,.7)
 const labelY=[464,725]
 for(let j=0;j<2;j++){
  reveal(t,.28+j*.67,()=>{
   const row=[a,b][j], [left,right]=row.split('{name}'),y=labelY[j];
   box(107,y-98,1700,157,L,20,'#51728c',2);
   txt(left,166,y,52,P,'MB');let x=166+measure(left,52,'MB')
   const ww=measure('{name}',52,'MB')
   box(x-5,y-60,ww+10,80,u<.5?Y:G,13)
   txt(u<.5?'{name}':'search',x,y,52,K,'MB')
   txt(right,x+ww,y,52,P,'MB')
   txt(j===0?'01':'02',1752,y-3,37,V,'M','right')
  })
 }
 let p=q(t,1.8,1.05);layer(p,()=>{const a1=166+measure(a.split('{name}')[0],52,'MB')+94,b1=166+measure(b.split('{name}')[0],52,'MB')+94;c.beginPath();c.moveTo(a1,484);c.bezierCurveTo(a1,581,b1,543,b1,664);c.strokeStyle=u<.5?Y:G;c.lineWidth=7;c.setLineDash([310*p,600]);c.stroke();c.setLineDash([]);disk(a1,484,9,Y);disk(b1,664,9,G);tag(u<.5?'SAME CAPTURE':'NAME = SEARCH',1160,560,u<.5?Y:G)})
}

function repair(t){
 grid(G,K);txt('Restore the guide.',108,282,93);
 term(108,332,1696,500,'terminal   /   update-guides')
 layer(q(t,0,.35),()=>{disk(289,374,18,G);check(289,374,18,K);txt('Editor saved  '+missing,328,386,32,G,'MB')});
 cmd(176,511,read('add').argv.join(' '),45,t+.95);
 if(t>.26)cmd(176,583,pass.argv.join(' '),45,t-.26);
 reveal(t,1.22+pass.seconds,()=>{let first=pass.output.split('\n')[0];txt(first,177,678,36,P,'M','left',1540)})
 reveal(t,1.55+pass.seconds,()=>{disk(200,761,25,G);check(200,761,25,K);txt(pass.output.trim().split('\n').at(-1),252,778,45,G,'MB');txt('exit '+pass.status,1745,775,35,G,'MB','right')})
 let p=smooth((t-1.7)/.86)
 drawLevel(1540,245,1.12,1-p,.12*(1-p))
}
function end(t){
 grid(Y,K);disk(1431,487,329,P,K,5)
 const p=pop(t/.9)
 pose(1430,483+Math.sin(t*2)*11,-.046+.03*Math.sin(t*1.5),.87+p*.13,()=>c.drawImage(mascot,-356,-276,712,553))
 spark(1127,290,51,K,t*.34);spark(1738,686,39,K,-t*.56)
 txt('code-align',99,433,157,K,'B','left',962);
 txt('One decision. One check.',110,545,64,K,'A','left',955)
 reveal(t,.65,()=>{paper(113,644,737,119,K,15,7);cmd(160,719,'code-align init',44,t-.8)})
}
const lean=fs.readFileSync('captures/Decision.lean','utf8').split('\n');
const findLean=prefix=>lean.find(l=>l.startsWith(prefix))
const axiom=fs.readFileSync('captures/lean-output.txt','utf8').trim().split('\n').slice(0,2)
const ban="No package may have a guide.";
function factScene(t){
 grid(V,K);txt('What does Git track?',104,277,92);
 term(108,332,1696,503,'recorded output   /   file facts')
 cmd(173,511,facts.argv.join(' '),47,t-.25)
 const rows=facts.output.trim().split('\n').slice(0,3)
 rows.forEach((row,i)=>reveal(t,1.28+i*.33,()=>{
   const [lhs,rhs]=row.split(' · ');
   const y=603+76*i
   if(i===2)box(146,y-50,1610,76,'#254958',13)
   txt(lhs,176,y,42,i===2?G:P,'MB')
   txt(rhs,1734,y,37,i===2?P:'#adbed2','M','right')
 }))
}
function showFailure(t){
 grid(P,K);txt('Check the whole repository.',105,276,87)
 term(107,330,1696,510,'update-guides   /   recorded output')
 cmd(168,501,fail.argv.join(' '),46,t-.2)
 reveal(t,1.63,()=>{
  txt(fail.output.split('\n')[0],170,582,36,P,'M','left',1550)
  txt('Broken rule   '+rule,171,646,39,Y,'MB')
 })
 reveal(t,2.38,()=>txt('Observed   '+trigger,173,719,42,G,'M'))
 reveal(t,3.62,()=>{txt('Missing    '+missing,173,788,42,'#ff9788','MB');tag('EXIT 1',1540,736,R)})
}
function prohibition(t){
 grid('#ffeadd',K);
 txt('Now the decisions conflict.',108,287,90)
 paper(105,354,1700,460,W,20,13)
 tag('CONTRIBUTING.md   /   ADDITION',152,393,R)
 reveal(t,.3,()=>txt('“'+ban+'”',155,551,64,K,'B','left',1545))
 reveal(t,1.2,()=>{
   box(153,613,1550,149,K,15)
   txt('when: file(docs/{name}/index.md)',196,676,43,P,'M')
   txt('then: never',196,733,43,'#ff937f','MB')
 })
 reveal(t,3.18,()=>{pose(1545,689,-.1,1,()=>{file(0,0,.66,P,'.md',.07,true)})})
}
function logic(t){
 grid(P,K);txt('Follow the contradiction.',104,283,90)
 let a=[['POSSIBLE',trigger,'possibility',G],['REQUIRED',missing,'requirement',Y],['FORBIDDEN',missing,'prohibition',R]]
 for(let i=0;i<3;i++){
   const y=345+i*155;
   reveal(t,[.12,2.13,4.78][i],()=>{
    if(i>0)line(207,y-40,207,y+12,K,7)
    paper(115,y,1675,112,i===2?'#ffdfd4':W,15,8)
    box(141,y+19,359,73,a[i][3],10,K,3)
    txt(a[i][0],319,y+69,37,K,'MB','center')
    txt(a[i][1],553,y+72,45,i===2?RD:K,'MB','left',789)
    txt(['1','2','3'][i].padStart(2,'0'),1737,y+68,31,L,'M','right')
   })
 }
 reveal(t,6.4,()=>{disk(153,833,26,R,K,3);xmark(153,833,10);txt('The same fact is required and forbidden.',210,846,43,RD,'B')})
}
function leanFacts(t){
 grid(K,P);txt('Generate a Lean program.',106,279,86,P)
 txt('Playground  /  Decision.lean',1807,276,32,Y,'M','right')
 const f=trigger;
 box(114,329,1685,120,L,19,'#688496',2)
 txt('file('+f+')',170,404,48,G,'MB')
 txt('REPOSITORY FACT',1732,403,30,P,'MB','right')
 const pct=q(t,1.2,.72);
 line(260,449,260,449+52*pct,G,6)
 reveal(t,1.72,()=>{
  paper(117,501,1680,348,P,19,6)
  txt(findLean('def describe'),174,572,43,K,'M')
  txt(findLean('  | entry =>'),174,640,44,GR,'MB','left',1563)
  txt(findLean('  | guide =>'),174,708,44,K,'M','left',1563);reveal(t,3.5,()=>txt(findLean('def requiredFacts'),174,793,45,GR,'MB','left',1550))
 })
}
function leanRules(t){
 grid(P,K);txt('Give each rule a precise meaning.',110,279,80)
 let data=[['01   REQUIRE THE GUIDE',findLean('def rule1'),G,'An entry point forces a guide.'],['02   FORBID THE GUIDE',findLean('def rule2'),R,'The guide would break this rule.']]
 data.forEach(([title,code,col,detail],i)=>reveal(t,i*3.15+.08,()=>{
  let y=344+i*260;paper(111,y,1685,215,W,15,8)
  tag(title,149,y+21,col,K,25)
  txt(detail,1743,y+62,35,L,'A','right')
  const start=code.indexOf('⟨'), prefix=code.slice(0,start)
  txt(prefix,154,y+157,42,K,'M')
  const x=154+measure(prefix,42,'M');
  const rhs=code.slice(start).replace('⟨','').replace('⟩','');
  line(x+19,y+117,x+8,y+142,K,4);line(x+8,y+142,x+19,y+164,K,4);
  const w=measure(rhs,42,'M')
  box(x+24,y+109,w+8,65,col,5)
  txt(rhs,x+28,y+157,42,K,'MB')
  line(x+w+40,y+117,x+w+51,y+142,K,4);line(x+w+51,y+142,x+w+40,y+164,K,4)
 }))
}
function proofScene(t){
 grid(Y,K);txt('Lean verifies the proof.',106,276,90)
 term(108,329,1695,493,'Lean 4.37.1    /    verified output')
 cmd(171,497,'lean Decision.lean',46,t-.18)
 for(let i=0;i<2;i++)reveal(t,1.36+i*1.27,()=>{
   disk(199,577+83*i,23,G);check(199,577+83*i,20)
   txt(axiom[i],248,592+83*i,43,P,'M','left',1495)
 })
 reveal(t,4.18,()=>{line(175,716,1727,716,L,3);txt('Decisions: 1 conflict    /    Empty repo: 0 violations',176,778,39,G,'MB','left',1555)})
}
function compareLean(t){
 grid(K,P);txt('Two implementations. One test.',108,284,83,P)
 const rows=[['TypeScript','Local checks · No Lean install',G],['Lean 4','Checks the method',Y]]
 rows.forEach(([ttl,desc,col],i)=>reveal(t,.1+1.14*i,()=>{
   let x=113+886*i
   paper(x,363,810,279,col,23,8)
   txt(ttl,x+49,478,77,K,'B')
   txt(desc,x+49,567,43,K,'A','left',724)
 }))
 reveal(t,2.96,()=>{
  disk(960,501,59,P,K,4);txt('=',960,524,74,K,'MB','center')
  const count=Math.floor(10000*smooth((t-2.96)/1.35))
  txt(count.toLocaleString('en-US')+' / 10,000 cases agreed',960,773,62,G,'MB','center')
 })
 reveal(t,4.9,()=>txt('5,000 contradictions    ·    5,000 consistent',960,848,36,P,'M','center'))
}
const shots=[failIntro,diffShot,decision,ruleShot,factScene,showFailure,repair,prohibition,logic,leanFacts,leanRules,proofScene,compareLean,end];

function frame(t){
 c.save();c.lineJoin='round';c.lineCap='round';
 const i=start.findIndex(x=>x>t)-1,s=t-start[i],dark=[3,9,12].includes(i);
 shots[i](s);chrome(i,t,dark);caption(i,s,dark);
 for(const cut of start.slice(1,-1)){
  let k=t-cut;if(Math.abs(k)>.34)continue;
  const a=smooth((k+.34)/.34),b=smooth(k/.34);
  pose(0,0,-.08,1,()=>{
   let lo=-220+b*2240,hi=-220+a*2390;
   box(lo,-35,Math.max(0,hi-lo),1410,K);
   box(lo+22,-35,Math.max(0,hi-lo-48),1410,Y)
   save(()=>{c.beginPath();c.rect(lo+22,0,Math.max(0,hi-lo-48),1400);c.clip()
     for(let j=-100;j<2200;j+=48)line(j,486,j,j%240===0?575:527,K,5)
     line(-100,481,2200,481,K,6);line(-100,780,2200,780,K,6)
     drawLevel(874+k*1250,640,1.81,Math.sin(k*7))
   })
  })
 }
 c.restore();
}
async function main(){
 let svg=fs.readFileSync('art/level.svg','utf-8').replace('viewBox=','width="1040" height="808" viewBox=');
 mascot=await loadImage(Buffer.from(svg));
 if(process.argv[2]==='frames'){
  const sheet=createCanvas(1000,1974),sc=sheet.getContext('2d');
  for(let i=0;i<scenes;i++){
   frame(start[i+1]-.7);sc.drawImage(canvas,(i%2)*500,Math.floor(i/2)*282,500,282)
   if(i===0)fs.writeFileSync('cover.png',canvas.toBuffer('image/png'))
  }
  fs.writeFileSync('preview.png',sheet.toBuffer('image/png'));return
 }
 for(let n=0;n<duration*fps;n++){
  frame(n/fps)
  if(!process.stdout.write(canvas.data()))await once(process.stdout,'drain')
 }
}
main().catch(e=>{console.error(e);process.exitCode=1})
