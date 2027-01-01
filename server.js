const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000, DATA=path.join(__dirname,'data.json');
// ---- Storage ---------------------------------------------------------------
// Render's free disk is ephemeral, so when DATABASE_URL is set (Neon Postgres)
// all data (orders/drivers/employees) is persisted in Postgres and survives
// restarts and redeploys. Without DATABASE_URL, behavior is exactly as before:
// in-memory db backed by the local data.json file.
const DEFAULT_STORES=[
 {id:'delivery',name:'Second Chance Delivery'},{id:'finds',name:'Second Chance Finds / Dropshipping Hub'},
 {id:'farm',name:'Second Chance Farm Supply'},{id:'packaging',name:'Second Chance Packaging and Moving Supplies'},
 {id:'workbench',name:'Second Chance Workbench'},{id:'publishing',name:'Second Chance Publishing'},
 {id:'travel',name:'Second Chance Travel'},{id:'schools',name:'Second Chance Schools'}];
const defaultDb=()=>({orders:[],drivers:[],employees:[],stores:DEFAULT_STORES.map(s=>({...s}))});
let db=defaultDb();
try{db={...db,...JSON.parse(fs.readFileSync(DATA))}}catch{}
let pool=null;
if(process.env.DATABASE_URL){
 try{
  const {Pool}=require('pg');
  pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false},connectionTimeoutMillis:10000});
  pool.on('error',e=>console.error('Postgres pool error:',e.message));
 }catch(e){console.error('Postgres unavailable, falling back to data.json:',e.message);pool=null}
}
let pgDirty=false,pgFlushing=false;
const flushPg=async()=>{
 if(!pool||pgFlushing||!pgDirty)return;
 pgFlushing=true;
 try{
  while(pgDirty){
   pgDirty=false;
   const payload=JSON.stringify(db);
   try{await pool.query('INSERT INTO sc_data(id,data) VALUES(1,$1::jsonb) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data',[payload])}
   catch(e){pgDirty=true;console.error('Postgres save failed (will retry):',e.message);break}
  }
 }finally{pgFlushing=false}
};
// Safety net: if a Postgres write failed, keep retrying until it lands.
if(pool){const pgRetry=setInterval(()=>{if(pgDirty)flushPg()},5000);if(pgRetry.unref)pgRetry.unref()}
const save=()=>{
 if(pool){pgDirty=true;flushPg();return}
 try{fs.writeFileSync(DATA,JSON.stringify(db,null,2))}catch{}
};
const loadFromPg=async()=>{
 await pool.query('CREATE TABLE IF NOT EXISTS sc_data(id int primary key, data jsonb not null)');
 const r=await pool.query('SELECT data FROM sc_data WHERE id=1');
 const stored=r.rows.length?r.rows[0].data:null;
 if(stored&&typeof stored==='object'){
  const merged={...defaultDb(),...stored};
  const defIds=new Set(DEFAULT_STORES.map(s=>s.id));
  merged.stores=[...DEFAULT_STORES.map(s=>({...s})),...(Array.isArray(stored.stores)?stored.stores:[]).filter(s=>s&&!defIds.has(s.id))];
  if(!Array.isArray(merged.orders))merged.orders=[];
  if(!Array.isArray(merged.drivers))merged.drivers=[];
  if(!Array.isArray(merged.employees))merged.employees=[];
  db=merged;
  console.log('Loaded data from Postgres:',db.orders.length,'orders,',db.drivers.length,'drivers,',db.employees.length,'employees');
 }else{
  pgDirty=true;await flushPg();
  console.log('Postgres storage initialized with current data');
 }
};
const send=(res,c,o)=>{res.writeHead(c,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type,X-Owner-Code','Access-Control-Allow-Methods':'GET,POST,OPTIONS'});res.end(JSON.stringify(o))};
const body=req=>new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch{r({})}})});
const cleanCode=v=>String(v||'').trim().replace(/^["']|["']$/g,'').trim();
const givenCode=req=>cleanCode(req.headers['x-owner-code']);
const master=req=>{const g=givenCode(req);if(!g)return false;const oc=cleanCode(process.env.OWNER_CODE),rc=cleanCode(process.env.REVIEW_CODE);return (!!oc&&g===oc)||(!!rc&&g===rc)};
// REVIEW_CODE (optional, set in Render by Brian) is a second master-level code, created so
// Google Play reviewers can be given a working owner code for app review WITHOUT Brian's real
// OWNER_CODE. It opens exactly the same owner endpoints as OWNER_CODE. Unset/empty never matches.
// Per-owner codes: set CODE_LAKRISHA, CODE_TERRY, CODE_SAMANTHA etc in Render.
// A store code ONLY opens that one store's orders. OWNER_CODE (Brian) opens all.
const storeCode=(req,st)=>!!st&&!!cleanCode(process.env['CODE_'+st.toUpperCase().replace(/-/g,'_')])&&givenCode(req)===cleanCode(process.env['CODE_'+st.toUpperCase().replace(/-/g,'_')]);
// Owner pages load /api/orders with no ?store= param. Infer the one store from the code itself,
// so CODE_LAKRISHA opens only lakrisha orders even without the param. Never opens other stores.
const codeStore=req=>{const g=givenCode(req);if(!g)return null;for(const k of Object.keys(process.env)){if(k.startsWith('CODE_')&&cleanCode(process.env[k])&&g===cleanCode(process.env[k]))return k.slice(5).toLowerCase().replace(/_/g,'-');}return null;};
const TERRY_SUPPLIERS=[{"name": "Meguiar's Complete Car Care Kit 6-pc", "category": "Wash", "cost": 24.88, "supplier": "Walmart", "retail": 75, "url": "https://www.walmart.com/ip/Meguiar-s-Complete-Car-Care-Kit-Car-Detailing-Gift-Set-for-Car-Lovers-Men-Dads-and-Husbands/280079146"}, {"name": "Turtle Wax Complete Car Care Kit 4-pc", "category": "Wash", "cost": 12.88, "supplier": "Walmart", "retail": 39, "url": "https://www.walmart.com/ip/Turtle-Wax-Complete-Car-Care-4-Piece-Kit-53834/1984512421?classType=VARIANT"}, {"name": "3D Pink Car Soap 1 Gallon", "category": "Wash", "cost": 26.95, "supplier": "The Clean Garage", "retail": 81, "url": ""}, {"name": "Meguiar's D111 Shampoo Plus 1 Gallon", "category": "Wash", "cost": 28.95, "supplier": "The Clean Garage", "retail": 87, "url": ""}, {"name": "Superior Road Warrior Soap / Degreaser 1 Gallon", "category": "Wash", "cost": 16.99, "supplier": "O'Reilly Auto Parts", "retail": 51, "url": "https://www.oreillyauto.com/detail/c/superior-products/superior-products-1-gallon-degreaser/scp0/c461"}, {"name": "Meguiar's Microfiber Wash Mitts 2-Pack", "category": "Wash", "cost": 4.97, "supplier": "Walmart", "retail": 15, "url": ""}, {"name": "P&S Xpress Interior Cleaner 1 Gallon", "category": "Interior", "cost": 24.06, "supplier": "Detailing supply shop", "retail": 72, "url": ""}, {"name": "P&S All Purpose Cleaner 1 Gallon", "category": "Interior", "cost": 16.95, "supplier": "The Clean Garage", "retail": 51, "url": "https://clean-garage.com/all-purpose-cleaners-degreasers/"}, {"name": "Meguiar's D101 All Purpose Cleaner 1 Gallon", "category": "Interior", "cost": 22.95, "supplier": "Detailing supply shop", "retail": 69, "url": ""}, {"name": "Armor All Interior Detailer Spray", "category": "Interior", "cost": 6.97, "supplier": "Walmart", "retail": 21, "url": ""}, {"name": "Turtle Wax Carpet & Upholstery Cleaner", "category": "Interior", "cost": 5.48, "supplier": "Walmart", "retail": 16, "url": ""}, {"name": "Meguiar's Leather Cleaner & Conditioner", "category": "Interior", "cost": 7.97, "supplier": "Walmart / O'Reilly", "retail": 24, "url": ""}, {"name": "Superior Dark Fury Wheel, Tire & Bug Cleaner 1 Gallon", "category": "Wheels & Tires", "cost": 32.99, "supplier": "O'Reilly Auto Parts", "retail": 99, "url": "https://www.oreillyauto.com/detail/c/superior-products/detailing/bug---tar-remover/edb40961db18/superior-products-dark-fury-1-gallon-wheel-tire-and-bug-cleaner/scp0/c661"}, {"name": "Meguiar's Hot Rims Wheel Cleaner Spray", "category": "Wheels & Tires", "cost": 5.97, "supplier": "Walmart", "retail": 18, "url": ""}, {"name": "Armor All Tire Shine Foam", "category": "Wheels & Tires", "cost": 4.48, "supplier": "Walmart", "retail": 13, "url": ""}, {"name": "Meguiar's Endurance Tire Dressing Gel", "category": "Wheels & Tires", "cost": 8.97, "supplier": "Walmart / O'Reilly", "retail": 27, "url": ""}, {"name": "3D BDX Iron Remover Spray", "category": "Wheels & Tires", "cost": 12.97, "supplier": "Walmart / O'Reilly", "retail": 39, "url": ""}, {"name": "Stoner Invisible Glass Cleaner Spray", "category": "Glass", "cost": 3.48, "supplier": "Walmart", "retail": 10, "url": ""}, {"name": "Rain-X Rain Repellent Treatment", "category": "Glass", "cost": 6.47, "supplier": "Walmart", "retail": 19, "url": ""}, {"name": "Meguiar's Perfect Clarity Glass Towels 6-Pack", "category": "Glass", "cost": 5.97, "supplier": "Walmart", "retail": 18, "url": ""}, {"name": "Rain-X Windshield Washer Fluid 1 Gallon", "category": "Glass", "cost": 3.97, "supplier": "Walmart", "retail": 12, "url": ""}, {"name": "Turtle Wax Hybrid Ceramic Spray 16 oz", "category": "Wax & Ceramic", "cost": 12.99, "supplier": "Walmart", "retail": 39, "url": "https://www.walmart.com/ip/Turtle-Wax-53409-16-oz-Hybrid-Solutions-Ceramic-Spray-Coating/423331361"}, {"name": "Meguiar's Ultimate Quik Wax Spray", "category": "Wax & Ceramic", "cost": 6.97, "supplier": "Walmart", "retail": 21, "url": ""}, {"name": "Turtle Wax Super Hard Shell Paste Wax", "category": "Wax & Ceramic", "cost": 9.97, "supplier": "Walmart / O'Reilly", "retail": 30, "url": ""}, {"name": "Meguiar's Smooth Surface Clay Bar Kit", "category": "Wax & Ceramic", "cost": 14.97, "supplier": "Walmart / O'Reilly", "retail": 45, "url": ""}, {"name": "Meguiar's Ultimate Quik Detailer Spray", "category": "Wax & Ceramic", "cost": 7.48, "supplier": "Walmart", "retail": 22, "url": ""}, {"name": "Meguiar's Detailing Brush Set 28-Pc", "category": "Brushes, Towels & Tools", "cost": 15.38, "supplier": "Walmart", "retail": 46, "url": "https://www.walmart.com/ip/15351669880"}, {"name": "Chemical Guys Microfiber Towels 36-Pack", "category": "Brushes, Towels & Tools", "cost": 17.48, "supplier": "Sam's Club / Costco", "retail": 52, "url": "https://www.costco.com/p/-/100356999"}, {"name": "Meguiar's Water Magnet XL Drying Towel", "category": "Brushes, Towels & Tools", "cost": 8.97, "supplier": "Walmart", "retail": 27, "url": ""}, {"name": "Harbor Freight Drill Brush Set", "category": "Brushes, Towels & Tools", "cost": 9.97, "supplier": "Walmart / Harbor Freight", "retail": 30, "url": ""}, {"name": "Armor All Pet Hair Remover Brush", "category": "Brushes, Towels & Tools", "cost": 6.97, "supplier": "Walmart", "retail": 21, "url": ""}, {"name": "Meguiar's Foam Applicator Pads 12-Pack", "category": "Brushes, Towels & Tools", "cost": 4.97, "supplier": "Walmart", "retail": 15, "url": ""}, {"name": "Harbor Freight 5-Gallon Wash Bucket with Grit Guard", "category": "Buckets & Sprayers", "cost": 9.97, "supplier": "Walmart / Harbor Freight", "retail": 30, "url": ""}, {"name": "Harbor Freight Spray Bottles 3-Pack", "category": "Buckets & Sprayers", "cost": 5.97, "supplier": "Walmart / Dollar Tree", "retail": 18, "url": ""}, {"name": "Harbor Freight Pump Sprayer 1 Gallon", "category": "Buckets & Sprayers", "cost": 12.97, "supplier": "Harbor Freight / Walmart", "retail": 39, "url": ""}, {"name": "Harbor Freight Extreme Foaming Spray Gun (Garden Hose)", "category": "Buckets & Sprayers", "cost": 21.99, "supplier": "Harbor Freight", "retail": 66, "url": "https://www.harborfreight.com/extreme-foaming-spray-gun-57457.html"}, {"name": "Harbor Freight Pressure Washer Foam Cannon", "category": "Buckets & Sprayers", "cost": 34.99, "supplier": "Harbor Freight", "retail": 105, "url": "https://www.harborfreight.com/pressure-washer-premium-foam-cannon-58131.html"}, {"name": "BISSELL Little Green Portable Extractor", "category": "Vacuum & Extractor", "cost": 74.62, "supplier": "Walmart", "retail": 224, "url": "https://www.walmart.com/ip/BISSELL-Little-Green-Portable-Carpet-Cleaner-3369/271925562"}, {"name": "Harbor Freight 5-Gallon Shop Vacuum", "category": "Vacuum & Extractor", "cost": 39.97, "supplier": "Walmart / Harbor Freight", "retail": 120, "url": ""}, {"name": "BISSELL Vacuum Detail & Crevice Kit", "category": "Vacuum & Extractor", "cost": 9.97, "supplier": "Walmart / Harbor Freight", "retail": 30, "url": ""}, {"name": "BISSELL Carpet Shampoo Solution", "category": "Vacuum & Extractor", "cost": 8.97, "supplier": "Walmart", "retail": 27, "url": ""}, {"name": "Armor All Vent Clip Air Fresheners 4-Pack", "category": "Air Fresheners", "cost": 4.97, "supplier": "Walmart", "retail": 15, "url": ""}, {"name": "Meguiar's Whole Car Air Re-Fresher Odor Bomb", "category": "Air Fresheners", "cost": 6.97, "supplier": "Walmart / O'Reilly", "retail": 21, "url": ""}, {"name": "Armor All Hanging Air Fresheners 24-Pack", "category": "Air Fresheners", "cost": 5.97, "supplier": "Walmart", "retail": 18, "url": ""}, {"name": "Armor All Interior Detail Kit", "category": "Kits", "cost": 19.97, "supplier": "Walmart", "retail": 60, "url": ""}, {"name": "Meguiar's Wheel & Tire Kit", "category": "Kits", "cost": 17.97, "supplier": "Walmart / O'Reilly", "retail": 54, "url": ""}, {"name": "Turtle Wax Showroom Shine Kit", "category": "Kits", "cost": 39.97, "supplier": "Walmart", "retail": 120, "url": ""}, {"name": "Harbor Freight Mobile Detailer Tote Kit", "category": "Kits", "cost": 24.97, "supplier": "Walmart / Harbor Freight", "retail": 75, "url": ""}];
const server=http.createServer(async(req,res)=>{
 if(req.method==='OPTIONS')return send(res,200,{});
 const u=new URL(req.url,'http://x'),p=u.pathname;
 let am=p.match(/^\/assets\/([a-z0-9-]+\.(?:jpg|jpeg|png|webp|gif|svg))$/i); if(am){try{const f=fs.readFileSync(path.join(__dirname,'assets',am[1]));const e=am[1].split('.').pop().toLowerCase();const ct=e==='png'?'image/png':e==='svg'?'image/svg+xml':e==='webp'?'image/webp':e==='gif'?'image/gif':'image/jpeg';res.writeHead(200,{'Content-Type':ct});return res.end(f)}catch{}}
 let pg=p.match(/^\/([a-z0-9-]+)(?:\.html)?$/); if(pg&&!p.startsWith('/api')){try{const h=fs.readFileSync(path.join(__dirname,pg[1]+'.html'));res.writeHead(200,{'Content-Type':'text/html'});return res.end(h)}catch{}}
 if(p==='/health')return send(res,200,{ok:true,service:'second-chance-backend',orders:db.orders.length,drivers:db.drivers.length,time:new Date().toISOString()});
 if(p==='/' ){const acc=String(req.headers.accept||'');if(acc.indexOf('text/html')>=0||acc.indexOf('application/json')<0){res.writeHead(200,{'Content-Type':'text/html'});return res.end("<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Second Chance Backend</title><meta name=\"sideprojectors-verification\" content=\"8f63be61f2997102ac01648d3b20f668\"></head><body><h1>Second Chance Backend - all businesses</h1><p>I give God all the glory and I couldn't do it without him - Brian J Woods, Second Chance</p><p><a href=\"/workbench\">Second Chance Workbench</a> | <a href=\"/health\">Health</a></p></body></html>")}return send(res,200,{ok:true,name:'Second Chance Backend - all businesses',faith:'I give God all the glory and I couldn\'t do it without him - Brian J Woods, Second Chance',routes:['/health','/api/stores','GET /api/jobs','POST /api/orders','GET /api/orders','POST /api/orders/:id/pickup','POST /api/drivers/checkin','GET /api/drivers','POST /api/employees/paperwork','GET /api/employees']})}
 if(p==='/api/suppliers/terry'){if(!master(req)&&!storeCode(req,'terry'))return send(res,401,{error:'owner code required'});return send(res,200,{suppliers:TERRY_SUPPLIERS})}
 if(p==='/api/stores')return send(res,200,{stores:db.stores});
 if(p==='/api/orders'&&req.method==='POST'){const b=await body(req);const o={id:'SC-'+crypto.randomUUID().slice(0,8),store:b.store||'delivery',customer:b.customer||'',phone:b.phone||'',items:b.items||[],total:b.total||0,notes:b.notes||'',address:b.address||'',status:'new',steps:[],created:new Date().toISOString()};db.orders.push(o);save();return send(res,201,{ok:true,order:o})}
 if(p==='/api/orders'&&req.method==='GET'){let st=u.searchParams.get('store');if(master(req))return send(res,200,{orders:st?db.orders.filter(o=>o.store===st):db.orders});if(!st)st=codeStore(req);if(!storeCode(req,st))return send(res,401,{error:'owner code required'});return send(res,200,{orders:db.orders.filter(o=>o.store===st)})}
 let m=p.match(/^\/api\/orders\/([^/]+)\/(pickup|delivered|cancel)$/);
 if(m&&req.method==='POST'){const o=db.orders.find(x=>x.id===m[1]);if(!o)return send(res,404,{error:'not found'});o.status=m[2]==='pickup'?'picked_up':m[2];o.updated=new Date().toISOString();save();return send(res,200,{ok:true,order:o})}
 // Order step log — the start-to-finish quality-control record. Owner-only:
 // the master code or the code of the store that owns the order. Steps:
 // payment_confirmed, supplier_order_placed (note = supplier + their order ref),
 // shipped, delivered, problem (note = what went wrong).
 let sm=p.match(/^\/api\/orders\/([^/]+)\/step$/);
 if(sm&&req.method==='POST'){const o=db.orders.find(x=>x.id===sm[1]);if(!o)return send(res,404,{error:'not found'});if(!master(req)&&!storeCode(req,o.store))return send(res,401,{error:'owner code required'});const b=await body(req);const step=String(b.step||'');if(['payment_confirmed','supplier_order_placed','shipped','delivered','problem'].indexOf(step)<0)return send(res,400,{error:'unknown step'});if(!Array.isArray(o.steps))o.steps=[];o.steps.push({step:step,note:String(b.note||''),at:new Date().toISOString()});o.updated=new Date().toISOString();save();return send(res,200,{ok:true,order:o})}
 if(p==='/api/drivers/checkin'&&req.method==='POST'){const b=await body(req);let d=db.drivers.find(x=>x.phone===b.phone);if(!d){d={id:crypto.randomUUID().slice(0,8)};db.drivers.push(d)}Object.assign(d,{name:b.name||d.name||'',phone:b.phone||'',vehicle:b.vehicle||'',area:b.area||'',hours:b.hours||'',status:b.status||'available',checkedIn:new Date().toISOString()});save();return send(res,200,{ok:true,driver:d})}
 if(p==='/api/drivers')return send(res,200,{drivers:db.drivers.map(({phone,...d})=>d)});
 if(p==='/api/employees/paperwork'&&req.method==='POST'){const b=await body(req);
   // NEVER store SSN, license numbers, bank numbers. Status only.
   const e={id:crypto.randomUUID().slice(0,8),name:b.name||'',country:b.country||'US',area:b.area||'',stage:b.stage||'applied',w4:!!b.w4,i9:!!b.i9,licenseVerified:!!b.licenseVerified,insuranceVerified:!!b.insuranceVerified,cleared:!!(b.w4&&b.i9&&b.licenseVerified&&b.insuranceVerified),updated:new Date().toISOString()};
   db.employees.push(e);save();return send(res,201,{ok:true,employee:e,note:'No SSN/license/bank numbers stored. Use secure provider for documents.'})}
 if(p==='/api/employees'){if(!master(req))return send(res,401,{error:'owner code required'});return send(res,200,{employees:db.employees})}
 // ---- Usage counters (use / share / like) for the two Workbench pages ----
 // Public, no owner code: page visitors call these. Counts start at an honest
 // zero on 2026-12-31. With Postgres, counts live in their own sc_stats table
 // and every bump is one atomic UPDATE, so simultaneous visitors can never
 // lose a count. Without Postgres, counts ride the normal db/save() path.
 const STAT_APPS=['workbench','workbench-junior'];
 const memStats=app=>{if(!db.stats||typeof db.stats!=='object')db.stats={};if(!db.stats[app])db.stats[app]={use:0,share:0,like:0};return db.stats[app]};
 const statsShape=(app,s)=>({app:app,uses:s.use||0,shares:s.share||0,likes:s.like||0});
 const getStats=async app=>{
  if(pool){const r=await pool.query('SELECT metric,count FROM sc_stats WHERE app=$1',[app]);const o={use:0,share:0,like:0};for(const row of r.rows){if(row.metric in o)o[row.metric]=row.count}return statsShape(app,o)}
  return statsShape(app,memStats(app));
 };
 const bumpStats=async(app,metric,delta)=>{
  if(pool){
   if(delta<0)await pool.query('UPDATE sc_stats SET count=GREATEST(count-1,0) WHERE app=$1 AND metric=$2',[app,metric]);
   else await pool.query('INSERT INTO sc_stats(app,metric,count) VALUES($1,$2,1) ON CONFLICT (app,metric) DO UPDATE SET count=sc_stats.count+1',[app,metric]);
   return getStats(app);
  }
  const s=memStats(app);s[metric]=Math.max(0,(s[metric]||0)+delta);save();return statsShape(app,s);
 };
 let stm=p.match(/^\/api\/stats\/([a-z0-9-]+)$/);
 if(stm&&req.method==='GET'){if(!STAT_APPS.includes(stm[1]))return send(res,400,{error:'unknown app'});try{return send(res,200,await getStats(stm[1]))}catch(e){console.error('Stats read failed:',e.message);return send(res,500,{error:'stats unavailable'})}}
 let trm=p.match(/^\/api\/track\/([a-z0-9-]+)\/([a-z]+)$/);
 if(trm&&req.method==='POST'){const app=trm[1],metric=trm[2];if(!STAT_APPS.includes(app)||!['use','share','like','unlike'].includes(metric))return send(res,400,{error:'unknown app or metric'});try{return send(res,200,await bumpStats(app,metric==='unlike'?'like':metric,metric==='unlike'?-1:1))}catch(e){console.error('Stats track failed:',e.message);return send(res,500,{error:'track failed'})}}
 // ---- Live job feed for the Workbench board (GET /api/jobs) ----
 // Primary: Adzuna Job Search API (developer.adzuna.com) — env ADZUNA_APP_ID + ADZUNA_APP_KEY.
 // Secondary: USAJobs API (developer.usajobs.gov) — env USAJOBS_API_KEY + USAJOBS_USER_AGENT (registered email).
 // No credentials are ever hardcoded. If a source is not configured or errors, it is skipped;
 // if neither works, the endpoint says so and the Workbench page falls back to its built-in board.
 const feedCache=new Map();
 const fetchJson=async(url,headers)=>{const ctl=new AbortController();const t=setTimeout(()=>ctl.abort(),12000);try{const r=await fetch(url,{headers:headers||{},signal:ctl.signal});const txt=await r.text();let j=null;try{j=JSON.parse(txt)}catch{}if(!r.ok)throw new Error('HTTP '+r.status);return j}finally{clearTimeout(t)}};
 const stripHtml=s=>String(s||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
 const truncW=(s,n)=>{s=String(s||'');if(s.length<=n)return s;const c=s.slice(0,n);const sp=c.lastIndexOf(' ');return c.slice(0,sp>40?sp:n)+'…'};
 const MONS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 const fmtDate=iso=>{const d=new Date(iso);if(isNaN(d))return '';return MONS[d.getMonth()]+' '+d.getDate()+', '+d.getFullYear()};
 const normKey=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const catFromText=t=>{t=String(t||'').toLowerCase();
   if(/warehouse|logistics|distribution/.test(t))return 'Warehouse';
   if(/manufactur|production|assembly|factory/.test(t))return 'Manufacturing';
   if(/retail|sales|store|cashier|customer service/.test(t))return 'Retail';
   if(/food|catering|hospitality|cook|restaurant|kitchen/.test(t))return 'Food service';
   if(/health|nurs|medical|care/.test(t))return 'Healthcare support';
   if(/driv|transport|truck|delivery/.test(t))return 'Driving';
   if(/construct|trade|electric|plumb|mechanic|maintenance/.test(t))return 'Trades';
   if(/admin|office|clerical|accounting|finance|it jobs|technology|engineer/.test(t))return 'Office & services';
   if(/federal|government/.test(t))return 'Federal government';
   return 'General'};
 const adzunaJobs=async(q)=>{
   const url='https://api.adzuna.com/v1/api/jobs/us/search/'+q.page
     +'?app_id='+encodeURIComponent(process.env.ADZUNA_APP_ID)+'&app_key='+encodeURIComponent(process.env.ADZUNA_APP_KEY)
     +'&results_per_page='+q.pageSize+'&sort_by=date&max_days_old=30&content-type=application/json'
     +(q.keyword?'&what='+encodeURIComponent(q.keyword):'')
     +(q.location?'&where='+encodeURIComponent(q.location):'')
     +(q.location?'&distance='+encodeURIComponent(q.radius):'');
   const data=await fetchJson(url);
   return (data.results||[]).map(r=>{
     let pay='Pay shown on listing'; const predicted=String(r.salary_is_predicted)==='1';
     if(!predicted&&r.salary_min&&r.salary_max){pay='$'+Math.round(r.salary_min).toLocaleString()+'–$'+Math.round(r.salary_max).toLocaleString()+'/yr'}
     else if(!predicted&&r.salary_min){pay='From $'+Math.round(r.salary_min).toLocaleString()+'/yr'}
     const typeBits=[];
     if(r.contract_time==='full_time')typeBits.push('Full-time'); if(r.contract_time==='part_time')typeBits.push('Part-time');
     if(r.contract_type==='contract')typeBits.push('Contract'); if(r.contract_type==='permanent')typeBits.push('Permanent');
     return {title:stripHtml(r.title),company:(r.company&&r.company.display_name)||'',city:(r.location&&r.location.display_name)||q.location,
       cat:catFromText(((r.category&&r.category.label)||'')+' '+r.title),pay:pay,type:typeBits.join(' · ')||'See listing',
       desc:truncW(stripHtml(r.description),320),url:r.redirect_url||'',posted:fmtDate(r.created),
       badge:'● Live feed — posted '+fmtDate(r.created),src:'Adzuna',feed:true,source:'adzuna'};
   });
 };
 const usajobsJobs=async(q)=>{
   const url='https://data.usajobs.gov/api/search?ResultsPerPage='+q.pageSize+'&Page='+q.page+'&SortField=OpenDate&SortDirection=Desc'
     +(q.keyword?'&Keyword='+encodeURIComponent(q.keyword):'')
     +(q.location?'&LocationName='+encodeURIComponent(q.location)+'&Radius='+encodeURIComponent(q.radius):'');
   const data=await fetchJson(url,{'Host':'data.usajobs.gov','User-Agent':process.env.USAJOBS_USER_AGENT,'Authorization-Key':process.env.USAJOBS_API_KEY});
   const items=(data.SearchResult&&data.SearchResult.SearchResultItems)||[];
   return items.map(it=>{const d=it.MatchedObjectDescriptor||{};
     let pay='Pay shown on listing'; const rem=(d.PositionRemuneration||[])[0];
     if(rem&&rem.MinimumRange){const per=rem.RateIntervalCode==='PH'?'/hr':rem.RateIntervalCode==='PA'?'/yr':'';
       pay='$'+Number(rem.MinimumRange).toLocaleString()+(rem.MaximumRange&&rem.MaximumRange!==rem.MinimumRange?'–$'+Number(rem.MaximumRange).toLocaleString():'')+per}
     const sched=(d.PositionSchedule||[])[0];
     const det=(d.UserArea&&d.UserArea.Details)||{};
     return {title:d.PositionTitle||'',company:d.OrganizationName||'',city:d.PositionLocationDisplay||q.location,
       cat:'Federal government',pay:pay,type:(sched&&sched.Name)||'See listing',
       desc:truncW(stripHtml(det.JobSummary||d.QualificationSummary||''),320),url:d.PositionURI||'',posted:fmtDate(d.PublicationStartDate),
       badge:'● Live feed — posted '+fmtDate(d.PublicationStartDate),src:'USAJobs — federal',feed:true,source:'usajobs'};
   });
 };
 if(p==='/api/jobs'&&req.method==='GET'){
   const hasAdzuna=!!(process.env.ADZUNA_APP_ID&&process.env.ADZUNA_APP_KEY);
   const hasUsa=!!(process.env.USAJOBS_API_KEY&&process.env.USAJOBS_USER_AGENT);
   if(!hasAdzuna&&!hasUsa)return send(res,200,{ok:false,configured:false,error:'live job feed not configured — set ADZUNA_APP_ID/ADZUNA_APP_KEY and/or USAJOBS_API_KEY/USAJOBS_USER_AGENT',sources:[],jobs:[]});
   const q={location:(u.searchParams.get('location')||'Lafayette, IN').slice(0,80),
     radius:Math.min(100,Math.max(1,parseInt(u.searchParams.get('radius')||'25')||25)),
     keyword:(u.searchParams.get('keyword')||'').slice(0,80),
     page:Math.min(10,Math.max(1,parseInt(u.searchParams.get('page')||'1')||1)),
     pageSize:Math.min(50,Math.max(1,parseInt(u.searchParams.get('pageSize')||'25')||25))};
   const ck=JSON.stringify(q),hit=feedCache.get(ck);
   if(hit&&Date.now()-hit.at<5*60*1000)return send(res,200,hit.data);
   const jobs=[],sources=[],sourceErrors={};
   if(hasAdzuna){try{const j=await adzunaJobs(q);jobs.push(...j);sources.push('adzuna')}catch(e){sourceErrors.adzuna=String(e.message||e)}}
   if(hasUsa){try{const j=await usajobsJobs(q);jobs.push(...j);sources.push('usajobs')}catch(e){sourceErrors.usajobs=String(e.message||e)}}
   const seen=new Set(),clean=[];
   for(const j of jobs){if(!j.title||!j.company||!/^https?:\/\//.test(j.url||''))continue;const k=normKey(j.title)+'|'+normKey(j.company)+'|'+normKey(j.city);if(seen.has(k))continue;seen.add(k);clean.push(j)}
   const out={ok:true,configured:true,sources:sources,sourceErrors:Object.keys(sourceErrors).length?sourceErrors:undefined,total:clean.length,jobs:clean,query:q};
   if(sources.length)feedCache.set(ck,{at:Date.now(),data:out});
   return send(res,200,out);
 }
 send(res,404,{error:'not found'});
});
const startServer=()=>server.listen(PORT,()=>console.log('Second Chance backend on',PORT));
if(pool){
 // Load persisted data BEFORE serving traffic, so no request ever sees a
 // half-empty db. If Postgres is unreachable, log it and start anyway with
 // the local defaults/data.json data — never crash-loop the service.
 const withTimeout=(p,ms)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej(new Error('timed out after '+ms+'ms')),ms))]);
 const initStatsPg=async()=>{await pool.query('CREATE TABLE IF NOT EXISTS sc_stats(app text not null, metric text not null, count int not null default 0, PRIMARY KEY(app,metric))');for(const a of ['workbench','workbench-junior'])for(const m of ['use','share','like'])await pool.query('INSERT INTO sc_stats(app,metric,count) VALUES($1,$2,0) ON CONFLICT (app,metric) DO NOTHING',[a,m]);console.log('Stats table ready (workbench, workbench-junior)')};
 withTimeout(loadFromPg(),20000).then(async()=>{try{await initStatsPg()}catch(e){console.error('Stats init failed:',e.message)}startServer()}).catch(e=>{console.error('Postgres load failed, starting with local data:',e.message);startServer()});
}else startServer();
