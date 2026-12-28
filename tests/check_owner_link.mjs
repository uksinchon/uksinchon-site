/** Owner-only menu link: fictional accounts on a local SQLite stand-in for D1. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {SCHEMA} from '../cms/server/schema.js';
import {handleCMS} from '../cms/server/api.js';
const sql=new DatabaseSync(':memory:');
const wrap=q=>{let a=[];const st={bind(...x){a=x;return st;},async run(){sql.prepare(q).run(...a);return {};},async all(){return {results:sql.prepare(q).all(...a)};},async first(){return sql.prepare(q).get(...a)??null;}};return st;};
const db={prepare:wrap,async batch(l){for(const s of l)await s.run();return [];}};
for(const q of SCHEMA)sql.exec(q);
const stamp=new Date().toISOString(),later=new Date(Date.now()+3600000).toISOString();
sql.prepare('INSERT INTO cms_bootstrap(id,created_at) VALUES(1,?)').run(stamp);
const add=(id,email,role,must=0)=>{
 sql.prepare('INSERT INTO cms_users(id,email,name,role,password_salt,password_hash,must_change,created_at) VALUES(?,?,?,?,?,?,?,?)').run(id,email,id,role,'s','h',must,stamp);
 sql.prepare('INSERT INTO cms_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(createHash('sha256').update('tok-'+id).digest('base64'),id,later);
};
add('owner','owner@example.test','admin');add('second','second@example.test','admin');add('staff','staff@example.test','author');
const URL_='https://claude.ai/artifact/fictional';
const full={OWNER_LINK_EMAIL:' Owner@Example.test ',OWNER_LINK_URL:URL_};
const call=async(id,env=full)=>{const r=await handleCMS({request:new Request('https://site.example.test/api/cms/owner-link',{headers:id?{Cookie:'__Host-cms_session=tok-'+id}:{}}),env:{CMS_DB:db,...env}});return {status:r.status,body:await r.text()};};
const ok=await call('owner');assert.equal(ok.status,200);assert.equal(JSON.parse(ok.body).link.url,URL_);
console.log('PASS the owner account receives the link');
for(const id of ['second','staff']){const r=await call(id);assert.equal(r.status,200);assert.equal(r.body,'{"link":null}');}
const anon=await call(null);assert.equal(anon.status,401);assert(!anon.body.includes('claude.ai'));
console.log('PASS another administrator, staff and signed-out visitors never receive it');
for(const env of [{},{OWNER_LINK_URL:URL_},{OWNER_LINK_EMAIL:'owner@example.test'},{...full,OWNER_LINK_URL:'javascript:alert(1)'},{...full,OWNER_LINK_URL:'https://claude.ai.example.test/x'},{...full,OWNER_LINK_URL:'http://claude.ai/x'}])assert.equal((await call('owner',env)).body,'{"link":null}');
sql.prepare("UPDATE cms_users SET role='author' WHERE id='owner'").run();assert.equal((await call('owner')).body,'{"link":null}');
console.log('PASS missing settings, other hosts and a demoted owner hide the link');
for(const f of ['admin/index.html','admin/editor.js','cms/server/api.js','docs/OWNER_LINK.md']){const s=readFileSync(new URL('../'+f,import.meta.url),'utf8');assert(!/claude\.ai\/artifact\/|@gmail\.com/.test(s),f);}
console.log('PASS public files contain neither the address nor the account');
