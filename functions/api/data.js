const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});

function authorized(ctx){
  const token=ctx.env.APP_TOKEN;
  if(!token)return true;
  return (ctx.request.headers.get("Authorization")||"")===`Bearer ${token}`;
}
function cleanIndex(v){return ["INDEX","INDEXED"].includes(String(v??"").trim().toUpperCase())?"INDEX":""}
function cleanStatus(v){return String(v??"ACTIVE").trim().toUpperCase()==="INACTIVE"?"INACTIVE":"ACTIVE"}
function num(v){if(v===null||v===undefined||String(v).trim()==="")return null;const n=Number(v);return Number.isFinite(n)?Math.trunc(n):null}
function freshRow(x={}){
  return {date:String(x.date??"").trim().slice(0,30),keyword:String(x.keyword??"").trim().slice(0,200),current_sv:String(x.current_sv??"").trim().slice(0,50),domain:String(x.domain??"").trim().slice(0,500),index_status:cleanIndex(x.index_status),rank:num(x.rank),status:cleanStatus(x.status)}
}
function expiredRow(x={}){
  return {ip:String(x.ip??"").trim().slice(0,80),date:String(x.date??"").trim().slice(0,30),keyword:String(x.keyword??"").trim().slice(0,200),amp_url:String(x.amp_url??"").trim().slice(0,1000),domain:String(x.domain??"").trim().slice(0,1000),index_status:cleanIndex(x.index_status),rank:num(x.rank),status:cleanStatus(x.status),date_ranked:String(x.date_ranked??"").trim().slice(0,30)}
}

async function schema(db){
  await db.prepare(`CREATE TABLE IF NOT EXISTS seo_records(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL DEFAULT '',
    keyword TEXT NOT NULL DEFAULT '',
    current_sv TEXT NOT NULL DEFAULT '',
    domain TEXT NOT NULL DEFAULT '',
    index_status TEXT NOT NULL DEFAULT '',
    rank INTEGER,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS expired_records(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ip TEXT NOT NULL DEFAULT '',
    date TEXT NOT NULL DEFAULT '',
    keyword TEXT NOT NULL DEFAULT '',
    amp_url TEXT NOT NULL DEFAULT '',
    domain TEXT NOT NULL DEFAULT '',
    index_status TEXT NOT NULL DEFAULT '',
    rank INTEGER,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    date_ranked TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS domain_legs(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fresh_id INTEGER NOT NULL,
    expired_id INTEGER NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(fresh_id,expired_id)
  )`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_fresh_kw ON seo_records(keyword)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_expired_kw ON expired_records(keyword)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_legs_fresh ON domain_legs(fresh_id)`).run();
}

async function all(db){
  const [f,e,l]=await Promise.all([
    db.prepare(`SELECT * FROM seo_records ORDER BY id DESC LIMIT 20000`).all(),
    db.prepare(`SELECT * FROM expired_records ORDER BY id DESC LIMIT 30000`).all(),
    db.prepare(`SELECT * FROM domain_legs ORDER BY id ASC`).all()
  ]);
  return reply({fresh:f.results||[],expired:e.results||[],links:l.results||[]})
}

async function insertFresh(db,x){
  const r=freshRow(x),q=await db.prepare(`INSERT INTO seo_records(date,keyword,current_sv,domain,index_status,rank,status) VALUES(?,?,?,?,?,?,?)`).bind(r.date,r.keyword,r.current_sv,r.domain,r.index_status,r.rank,r.status).run();
  return db.prepare(`SELECT * FROM seo_records WHERE id=?`).bind(q.meta.last_row_id).first()
}
async function insertExpired(db,x){
  const r=expiredRow(x),q=await db.prepare(`INSERT INTO expired_records(ip,date,keyword,amp_url,domain,index_status,rank,status,date_ranked) VALUES(?,?,?,?,?,?,?,?,?)`).bind(r.ip,r.date,r.keyword,r.amp_url,r.domain,r.index_status,r.rank,r.status,r.date_ranked).run();
  return db.prepare(`SELECT * FROM expired_records WHERE id=?`).bind(q.meta.last_row_id).first()
}
async function bulk(db,kind,rows){
  rows=(Array.isArray(rows)?rows:[]).slice(0,10000);let inserted=0;
  for(let i=0;i<rows.length;i+=150){
    const part=rows.slice(i,i+150),stmts=part.map(x=>{
      if(kind==="fresh"){const r=freshRow(x);return db.prepare(`INSERT INTO seo_records(date,keyword,current_sv,domain,index_status,rank,status) VALUES(?,?,?,?,?,?,?)`).bind(r.date,r.keyword,r.current_sv,r.domain,r.index_status,r.rank,r.status)}
      const r=expiredRow(x);return db.prepare(`INSERT INTO expired_records(ip,date,keyword,amp_url,domain,index_status,rank,status,date_ranked) VALUES(?,?,?,?,?,?,?,?,?)`).bind(r.ip,r.date,r.keyword,r.amp_url,r.domain,r.index_status,r.rank,r.status,r.date_ranked)
    });
    await db.batch(stmts);inserted+=part.length
  }
  return inserted
}
async function links(db){const r=await db.prepare(`SELECT * FROM domain_legs ORDER BY id ASC`).all();return r.results||[]}

async function validatePair(db,freshId,expiredId){
  const [f,e]=await Promise.all([
    db.prepare(`SELECT id,keyword FROM seo_records WHERE id=?`).bind(freshId).first(),
    db.prepare(`SELECT id,keyword,status FROM expired_records WHERE id=?`).bind(expiredId).first()
  ]);
  if(!f||!e)return {error:"Fresh atau Expired Domain tidak ditemukan."};
  if(String(f.keyword||"").trim().toLowerCase()!==String(e.keyword||"").trim().toLowerCase())return {error:`Keyword berbeda. Fresh "${f.keyword}" tidak boleh dipasangkan dengan Expired "${e.keyword}".`};
  const c=await db.prepare(`SELECT COUNT(*) n FROM domain_legs WHERE fresh_id=?`).bind(freshId).first();
  if(Number(c?.n||0)>=3)return {error:"Fresh Domain ini sudah memiliki 3 kaki."};
  const used=await db.prepare(`SELECT id FROM domain_legs WHERE expired_id=?`).bind(expiredId).first();
  if(used)return {error:"Expired Domain ini sudah dipakai sebagai kaki Fresh Domain lain."};
  return {f,e}
}
async function manualLink(db,freshId,expiredId){
  freshId=Number(freshId);expiredId=Number(expiredId);
  if(!freshId||!expiredId)return reply({error:"ID tidak valid."},400);
  const v=await validatePair(db,freshId,expiredId);if(v.error)return reply({error:v.error},400);
  await db.prepare(`INSERT INTO domain_legs(fresh_id,expired_id) VALUES(?,?)`).bind(freshId,expiredId).run();
  return reply({ok:true,links:await links(db)},201)
}
async function autoLink(db,freshId){
  freshId=Number(freshId);const f=await db.prepare(`SELECT id,keyword,status FROM seo_records WHERE id=?`).bind(freshId).first();
  if(!f)return reply({error:"Fresh Domain tidak ditemukan."},404);
  const c=await db.prepare(`SELECT COUNT(*) n FROM domain_legs WHERE fresh_id=?`).bind(freshId).first(),need=Math.max(0,3-Number(c?.n||0));
  if(!need)return reply({added:0,message:"Fresh Domain sudah lengkap 3/3.",links:await links(db)});
  const cand=await db.prepare(`
    SELECT e.* FROM expired_records e
    LEFT JOIN domain_legs l ON l.expired_id=e.id
    WHERE l.id IS NULL
      AND e.status='ACTIVE'
      AND lower(trim(e.keyword))=lower(trim(?))
    ORDER BY CASE WHEN e.index_status='INDEX' THEN 0 ELSE 1 END,
             CASE WHEN e.rank IS NULL OR e.rank<=0 THEN 999999 ELSE e.rank END ASC,
             e.id DESC
    LIMIT ?
  `).bind(f.keyword,need).all();
  const arr=cand.results||[];
  if(arr.length)await db.batch(arr.map(e=>db.prepare(`INSERT INTO domain_legs(fresh_id,expired_id) VALUES(?,?)`).bind(freshId,e.id)));
  return reply({added:arr.length,message:arr.length?undefined:"Tidak ada Expired Domain ACTIVE yang belum dipakai dengan keyword yang sama.",links:await links(db)})
}
async function autoAll(db){
  const fr=await db.prepare(`SELECT id FROM seo_records WHERE status='ACTIVE' ORDER BY id ASC`).all();let added=0;
  for(const f of fr.results||[]){
    const count=await db.prepare(`SELECT COUNT(*) n FROM domain_legs WHERE fresh_id=?`).bind(f.id).first(),need=Math.max(0,3-Number(count?.n||0));if(!need)continue;
    const ff=await db.prepare(`SELECT keyword FROM seo_records WHERE id=?`).bind(f.id).first();
    const cand=await db.prepare(`
      SELECT e.id FROM expired_records e LEFT JOIN domain_legs l ON l.expired_id=e.id
      WHERE l.id IS NULL AND e.status='ACTIVE' AND lower(trim(e.keyword))=lower(trim(?))
      ORDER BY CASE WHEN e.index_status='INDEX' THEN 0 ELSE 1 END,
               CASE WHEN e.rank IS NULL OR e.rank<=0 THEN 999999 ELSE e.rank END ASC,
               e.id DESC LIMIT ?
    `).bind(ff.keyword,need).all();
    const arr=cand.results||[];if(arr.length){await db.batch(arr.map(e=>db.prepare(`INSERT INTO domain_legs(fresh_id,expired_id) VALUES(?,?)`).bind(f.id,e.id)));added+=arr.length}
  }
  return reply({ok:true,added,links:await links(db)})
}

export async function onRequest(ctx){
  try{
    if(!authorized(ctx))return reply({error:"Unauthorized. Masukkan APP_TOKEN yang benar."},401);
    if(!ctx.env.DB)return reply({error:"D1 binding belum ada. Gunakan Variable name: DB lalu redeploy."},500);
    await schema(ctx.env.DB);
    const method=ctx.request.method.toUpperCase(),db=ctx.env.DB;
    if(method==="GET")return all(db);

    let body={};try{body=await ctx.request.json()}catch{}
    if(method==="POST"){
      if(body.action==="bulk_fresh")return reply({inserted:await bulk(db,"fresh",body.rows)},201);
      if(body.action==="bulk_expired")return reply({inserted:await bulk(db,"expired",body.rows)},201);
      if(body.action==="link")return manualLink(db,body.fresh_id,body.expired_id);
      if(body.action==="auto_link")return autoLink(db,body.fresh_id);
      if(body.action==="auto_link_all")return autoAll(db);
      if(body.entity==="fresh")return reply({row:await insertFresh(db,body)},201);
      if(body.entity==="expired")return reply({row:await insertExpired(db,body)},201);
      return reply({error:"POST action tidak dikenali."},400)
    }
    if(method==="PATCH"){
      const id=Number(body.id);if(!id)return reply({error:"ID tidak valid."},400);
      if(body.entity==="fresh"){
        const r=freshRow(body),q=await db.prepare(`UPDATE seo_records SET date=?,keyword=?,current_sv=?,domain=?,index_status=?,rank=?,status=?,updated_at=datetime('now') WHERE id=?`).bind(r.date,r.keyword,r.current_sv,r.domain,r.index_status,r.rank,r.status,id).run();
        if(!q.meta.changes)return reply({error:"Data tidak ditemukan."},404);
        const row=await db.prepare(`SELECT * FROM seo_records WHERE id=?`).bind(id).first();return reply({row})
      }
      if(body.entity==="expired"){
        const r=expiredRow(body),q=await db.prepare(`UPDATE expired_records SET ip=?,date=?,keyword=?,amp_url=?,domain=?,index_status=?,rank=?,status=?,date_ranked=?,updated_at=datetime('now') WHERE id=?`).bind(r.ip,r.date,r.keyword,r.amp_url,r.domain,r.index_status,r.rank,r.status,r.date_ranked,id).run();
        if(!q.meta.changes)return reply({error:"Data tidak ditemukan."},404);
        const row=await db.prepare(`SELECT * FROM expired_records WHERE id=?`).bind(id).first();return reply({row})
      }
      return reply({error:"Entity tidak dikenali."},400)
    }
    if(method==="DELETE"){
      const id=Number(body.id);if(!id)return reply({error:"ID tidak valid."},400);
      if(body.entity==="link"){await db.prepare(`DELETE FROM domain_legs WHERE id=?`).bind(id).run();return reply({ok:true})}
      if(body.entity==="fresh"){await db.prepare(`DELETE FROM domain_legs WHERE fresh_id=?`).bind(id).run();await db.prepare(`DELETE FROM seo_records WHERE id=?`).bind(id).run();return reply({ok:true})}
      if(body.entity==="expired"){await db.prepare(`DELETE FROM domain_legs WHERE expired_id=?`).bind(id).run();await db.prepare(`DELETE FROM expired_records WHERE id=?`).bind(id).run();return reply({ok:true})}
      return reply({error:"Entity tidak dikenali."},400)
    }
    return reply({error:"Method not allowed."},405)
  }catch(err){console.error(err);return reply({error:err?.message||"Server error."},500)}
}