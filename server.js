const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000, DATA=path.join(__dirname,'data.json');
let db={orders:[],drivers:[],employees:[],stores:[
 {id:'delivery',name:'Second Chance Delivery'},{id:'finds',name:'Second Chance Finds / Dropshipping Hub'},
 {id:'farm',name:'Second Chance Farm Supply'},{id:'packaging',name:'Second Chance Packaging and Moving Supplies'},
 {id:'workbench',name:'Second Chance Workbench'},{id:'publishing',name:'Second Chance Publishing'},
 {id:'travel',name:'Second Chance Travel'},{id:'schools',name:'Second Chance Schools'}]};
try{db={...db,...JSON.parse(fs.readFileSync(DATA))}}catch{}
const save=()=>{try{fs.writeFileSync(DATA,JSON.stringify(db,null,2))}catch{}};
// NOTE: Render free disk is ephemeral - data resets on redeploy/restart. Add Render Postgres for permanent storage.
const send=(res,c,o)=>{res.writeHead(c,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type,X-Owner-Code','Access-Control-Allow-Methods':'GET,POST,OPTIONS'});res.end(JSON.stringify(o))};
const body=req=>new Promise(r=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{try{r(JSON.parse(d||'{}'))}catch{r({})}})});
const owner=req=>!process.env.OWNER_CODE||req.headers['x-owner-code']===process.env.OWNER_CODE;
http.createServer(async(req,res)=>{
 if(req.method==='OPTIONS')return send(res,200,{});
 const u=new URL(req.url,'http://x'),p=u.pathname;
 if(p==='/delivery'||p==='/delivery.html'){try{const h=fs.readFileSync(path.join(__dirname,'delivery.html'));res.writeHead(200,{'Content-Type':'text/html'});return res.end(h)}catch{return send(res,404,{error:'delivery page not uploaded yet'})}}
 if(p==='/health')return send(res,200,{ok:true,service:'second-chance-backend',orders:db.orders.length,drivers:db.drivers.length,time:new Date().toISOString()});
 if(p==='/' )return send(res,200,{ok:true,name:'Second Chance Backend - all businesses',faith:'I give God all the glory and I couldn\'t do it without him - Brian J Woods, Second Chance',routes:['/health','/api/stores','POST /api/orders','GET /api/orders','POST /api/orders/:id/pickup','POST /api/drivers/checkin','GET /api/drivers','POST /api/employees/paperwork','GET /api/employees']});
 if(p==='/api/stores')return send(res,200,{stores:db.stores});
 if(p==='/api/orders'&&req.method==='POST'){const b=await body(req);const o={id:'SC-'+crypto.randomUUID().slice(0,8),store:b.store||'delivery',customer:b.customer||'',phone:b.phone||'',items:b.items||[],total:b.total||0,status:'new',created:new Date().toISOString()};db.orders.push(o);save();return send(res,201,{ok:true,order:o})}
 if(p==='/api/orders'&&req.method==='GET')return send(res,200,{orders:db.orders});
 let m=p.match(/^\/api\/orders\/([^/]+)\/(pickup|delivered|cancel)$/);
 if(m&&req.method==='POST'){const o=db.orders.find(x=>x.id===m[1]);if(!o)return send(res,404,{error:'not found'});o.status=m[2]==='pickup'?'picked_up':m[2];o.updated=new Date().toISOString();save();return send(res,200,{ok:true,order:o})}
 if(p==='/api/drivers/checkin'&&req.method==='POST'){const b=await body(req);let d=db.drivers.find(x=>x.phone===b.phone);if(!d){d={id:crypto.randomUUID().slice(0,8)};db.drivers.push(d)}Object.assign(d,{name:b.name||d.name||'',phone:b.phone||'',vehicle:b.vehicle||'',area:b.area||'',hours:b.hours||'',status:b.status||'available',checkedIn:new Date().toISOString()});save();return send(res,200,{ok:true,driver:d})}
 if(p==='/api/drivers')return send(res,200,{drivers:db.drivers.map(({phone,...d})=>d)});
 if(p==='/api/employees/paperwork'&&req.method==='POST'){const b=await body(req);
   // NEVER store SSN, license numbers, bank numbers. Status only.
   const e={id:crypto.randomUUID().slice(0,8),name:b.name||'',country:b.country||'US',area:b.area||'',stage:b.stage||'applied',w4:!!b.w4,i9:!!b.i9,licenseVerified:!!b.licenseVerified,insuranceVerified:!!b.insuranceVerified,cleared:!!(b.w4&&b.i9&&b.licenseVerified&&b.insuranceVerified),updated:new Date().toISOString()};
   db.employees.push(e);save();return send(res,201,{ok:true,employee:e,note:'No SSN/license/bank numbers stored. Use secure provider for documents.'})}
 if(p==='/api/employees')return send(res,200,{employees:db.employees});
 send(res,404,{error:'not found'});
}).listen(PORT,()=>console.log('Second Chance backend on',PORT));
