import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const dist = join(process.cwd(), "dist"); const manifestPath = join(dist, ".vite", "manifest.json"); const swPath = join(dist, "sw.js");
if (!existsSync(manifestPath) || !existsSync(swPath)) throw new Error("Build manifest or service worker is missing");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")); const entryKey = Object.keys(manifest).find((key) => manifest[key].isEntry); if (!entryKey) throw new Error("Vite entry is missing");
const normalize = (value) => `/${value.replace(/^\/+/, "")}`; const all = new Set(); const required = new Set();
function collect(key, target, staticOnly, visited = new Set()) { if (visited.has(key)) return; visited.add(key); const item=manifest[key]; if(!item) return; [item.file,...(item.css||[]),...(item.assets||[])].filter(Boolean).forEach((v)=>target.add(normalize(v))); for(const child of item.imports||[]) collect(child,target,staticOnly,visited); if(!staticOnly) for(const child of item.dynamicImports||[]) collect(child,target,false,visited); }
collect(entryKey,required,true); Object.keys(manifest).forEach((key)=>collect(key,all,false));
const publicShell=["/index.html","/offline.html","/manifest.webmanifest","/android-chrome-192x192.png","/android-chrome-512x512.png","/apple-touch-icon.png","/notification-icon.png"].filter((path)=>existsSync(join(dist,path.slice(1))));
const precache=[...new Set([...publicShell,...required])].sort(); const runtime=[...all].sort();
for(const value of [...precache,...runtime]) { if(!value.startsWith("/") || value.includes("..") || /\/\/(?:rest|auth|realtime|functions|storage)\/v1/.test(value)) throw new Error(`Unsafe cache entry: ${value}`); if(!existsSync(join(dist,value.slice(1)))) throw new Error(`Missing cache entry: ${value}`); }
const version=createHash("sha256").update(JSON.stringify({precache,runtime})).digest("hex").slice(0,16); let source=readFileSync(swPath,"utf8");
for(const sentinel of ["__CACHE_VERSION__","__PRECACHE_MANIFEST__","__RUNTIME_ASSET_ALLOWLIST__"]) if(!source.includes(sentinel)) throw new Error(`Missing sentinel: ${sentinel}`);
source=source.replace('"__CACHE_VERSION__"',JSON.stringify(version)).replace("__PRECACHE_MANIFEST__",JSON.stringify(precache)).replace("__RUNTIME_ASSET_ALLOWLIST__",JSON.stringify(runtime)); if(source.includes("__CACHE_" )||source.includes("__PRECACHE_")||source.includes("__RUNTIME_")) throw new Error("Unresolved service-worker sentinel"); writeFileSync(swPath,source); console.log(`service worker ${version}: ${precache.length} precache, ${runtime.length} runtime assets`);
