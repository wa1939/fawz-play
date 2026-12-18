import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
const root = css.match(/:root\s*\{([\s\S]*?)\n\s*\}/)?.[1] ?? "";
const values = new Map([...root.matchAll(/--([\w-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/g)].map((m) => [m[1], m.slice(2).map(Number)]));
function rgb([h,s,l]) { s/=100; l/=100; const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2; let p=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x]; return p.map(v=>v+m); }
function lum(v) { const [r,g,b]=rgb(v).map(c=>c<=.03928?c/12.92:((c+.055)/1.055)**2.4); return .2126*r+.7152*g+.0722*b; }
function ratio(a,b) { const [hi,lo]=[lum(a),lum(b)].sort((x,y)=>y-x); return (hi+.05)/(lo+.05); }
const pairs=[["primary","primary-foreground"],["secondary","secondary-foreground"],["accent","accent-foreground"],["destructive","destructive-foreground"],["background","foreground"],["card","card-foreground"],["muted","muted-foreground"],["status-live","status-live-fg"]];
let failed=false; for (const [bg,fg] of pairs) { const score=ratio(values.get(bg),values.get(fg)); console.log(`${bg}/${fg}: ${score.toFixed(2)}:1`); if(score<4.5) failed=true; } if(failed) process.exitCode=1;
