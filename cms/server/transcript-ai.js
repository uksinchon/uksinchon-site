// 영국 약대 자가진단 — 학생부 성적 쪽 이미지를 Claude(Haiku 5.5)로 읽어 과목·원점수만 돌려준다.
// 원칙: 이미지·결과를 저장하지 않는다(DB에는 IP 해시 기반 사용 횟수만). 내용은 로그에 남기지 않는다.
//
// 필요한 Cloudflare Pages 환경 변수
//   UKP_ANTHROPIC_API_KEY (권장, 암호화 변수 — 약대 기능 전용 키. 없으면 쇼릴용 ANTHROPIC_API_KEY를 함께 씀)
//   UKP_AI_MODEL        (선택, 기본 claude-haiku-5-5)
//   UKP_AI_DAILY_LIMIT  (선택, 사이트 전체 하루 최대 호출 수, 기본 300)
//   UKP_AI_IP_LIMIT     (선택, 같은 IP의 6시간 최대 호출 수, 기본 6)
//   ANTHROPIC_BASE_URL  (선택, 시험용 모의 서버 주소)

const MAX_IMAGES = 8;
const MAX_IMAGE_B64 = 1_800_000;      // 이미지 한 장(base64) 약 1.3MB
const MAX_BODY = 12_000_000;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const SYSTEM = `You extract subject grades from photos or scans of a Korean high-school record (학교생활기록부, 교과학습발달상황 tables) for a student who wants to check their raw-score average.
Return data ONLY through the record_subjects tool.
Rules:
- One entry per table row that shows a raw score in the "원점수/과목평균(표준편차)" column, e.g. "85/70.2(15.3)" → raw 85, avg 70.2, sd 15.3. A row like "85/70.2" has no sd.
- year: the 학년 of the table the row belongs to (from headers such as "[1학년]"), else null. semester: the 학기 column (1 or 2), else null.
- group: the 교과 column (e.g. 국어, 수학, 과학). subject: the 과목 column exactly as printed (e.g. 화학Ⅰ, 생명과학Ⅱ, 확률과 통계).
- units: the 단위수 or 학점수 column as a number, else null.
- Skip rows without a raw score (P/F, 체육·예술 achievement-only rows, 합계 rows, 이수단위 합계).
- Never guess or fill in numbers you cannot read; leave a row out instead and mention it in notes.
- Ignore names, ID numbers and any other personal details; do not repeat them anywhere.`;

const TOOL = {
  name: 'record_subjects',
  description: 'Record every subject row that has a raw score (원점수).',
  input_schema: {
    type: 'object',
    properties: {
      subjects: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            year: { type: ['integer', 'null'] },
            semester: { type: ['integer', 'null'] },
            group: { type: 'string' },
            subject: { type: 'string' },
            units: { type: ['number', 'null'] },
            raw: { type: 'number' },
            avg: { type: ['number', 'null'] },
            sd: { type: ['number', 'null'] }
          },
          required: ['subject', 'raw']
        }
      },
      notes: { type: 'string', description: 'Short Korean note about unreadable parts, if any. No personal details.' }
    },
    required: ['subjects']
  }
};

class Failure extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (s, m) => { throw new Failure(s, m); };
const reply = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});

async function sha(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(d)));
}

const USAGE_SCHEMA = 'CREATE TABLE IF NOT EXISTS ukp_ai_usage (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at TEXT NOT NULL)';

async function bump(db, key, ttlMs) {
  const stamp = new Date().toISOString(), exp = new Date(Date.now() + ttlMs).toISOString();
  await db.prepare('INSERT INTO ukp_ai_usage(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires_at<? THEN 1 ELSE count+1 END, expires_at=CASE WHEN expires_at<? THEN excluded.expires_at ELSE expires_at END')
    .bind(key, exp, stamp, stamp).run();
  const row = await db.prepare('SELECT count FROM ukp_ai_usage WHERE key=?').bind(key).first();
  return row ? row.count : 1;
}

async function limits(request, env) {
  const db = env.CMS_DB;
  if (!db) {
    // 미리보기 주소(*.pages.dev)는 DB 없이도 시험할 수 있게 한다. 운영 도메인은 반드시 DB로 사용량을 관리한다.
    if (new URL(request.url).hostname.endsWith('.pages.dev')) { console.log('ukp-ai preview without usage limits'); return; }
    fail(503, 'AI 읽기 사용량 관리를 위한 DB 연결이 없습니다.');
  }
  await db.prepare(USAGE_SCHEMA).run();
  const day = new Date().toISOString().slice(0, 10);
  const daily = Number(env.UKP_AI_DAILY_LIMIT) || 300, perIp = Number(env.UKP_AI_IP_LIMIT) || 6;
  if (await bump(db, 'day:' + day, 26 * 3600e3) > daily) fail(429, '오늘 AI 읽기 사용량이 모두 찼습니다. 원점수를 직접 입력하거나 카카오톡으로 성적표를 보내 주세요.');
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (await bump(db, 'ip:' + await sha(ip + ':' + day.slice(0, 7)), 6 * 3600e3) > perIp) fail(429, '짧은 시간에 요청이 많았습니다. 몇 시간 뒤 다시 시도하거나 원점수를 직접 입력해 주세요.');
}

const num = (v, lo, hi) => (typeof v === 'number' && isFinite(v) && v >= lo && v <= hi) ? Math.round(v * 100) / 100 : null;
const str = v => typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) : '';

function clean(input) {
  const list = Array.isArray(input?.subjects) ? input.subjects.slice(0, 150) : [];
  const rows = [];
  for (const r of list) {
    const raw = num(r?.raw, 0, 100), subject = str(r?.subject);
    if (raw == null || !subject) continue;
    const year = num(r?.year, 1, 3), sem = num(r?.semester, 1, 2);
    rows.push({ year: year == null ? null : Math.round(year), sem: sem == null ? null : Math.round(sem), group: str(r?.group), subject,
      units: num(r?.units, 0.5, 10), raw, avg: num(r?.avg, 0, 100), sd: num(r?.sd, 0, 60) });
  }
  return { rows, notes: typeof input?.notes === 'string' ? input.notes.replace(/[<>\u0000-\u001f]/g, '').slice(0, 200) : '' };
}

export async function onRequestPost({ request, env }) {
  try {
    const key = env.UKP_ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY;
    if (typeof key !== 'string' || key.length < 20) fail(503, 'AI 읽기가 아직 설정되지 않았습니다. 원점수를 직접 입력하거나 "이 기기에서만 읽기"를 이용해 주세요.');
    const origin = request.headers.get('Origin');
    if (origin && new URL(origin).host !== new URL(request.url).host) fail(403, '허용되지 않은 요청입니다.');
    const len = Number(request.headers.get('Content-Length') || 0);
    if (len > MAX_BODY) fail(413, '이미지가 너무 큽니다. 쪽 수를 줄여 주세요.');
    const text = await request.text();
    if (text.length > MAX_BODY) fail(413, '이미지가 너무 큽니다. 쪽 수를 줄여 주세요.');
    let body; try { body = JSON.parse(text); } catch { fail(400, '요청 형식이 올바르지 않습니다.'); }
    if (body?.consent !== true) fail(400, 'AI 전송 동의가 필요합니다.');
    const images = Array.isArray(body?.images) ? body.images : [];
    if (!images.length) fail(400, '성적표 쪽을 하나 이상 골라 주세요.');
    if (images.length > MAX_IMAGES) fail(400, `한 번에 ${MAX_IMAGES}쪽까지 보낼 수 있습니다.`);
    for (const im of images) {
      if (!TYPES.has(im?.media_type) || typeof im?.data !== 'string' || im.data.length > MAX_IMAGE_B64 || !/^[A-Za-z0-9+/=]+$/.test(im.data)) fail(400, '이미지 형식이 올바르지 않습니다.');
    }
    await limits(request, env);

    const base = (env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
    const content = images.map(im => ({ type: 'image', source: { type: 'base64', media_type: im.media_type, data: im.data } }));
    content.push({ type: 'text', text: '이 학교생활기록부 성적 쪽에서 원점수가 있는 과목을 모두 record_subjects 도구로 기록해 주세요.' });
    const upstream = await fetch(base + '/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: env.UKP_AI_MODEL || 'claude-haiku-5-5', max_tokens: 6000, system: SYSTEM,
        tools: [TOOL], tool_choice: { type: 'tool', name: 'record_subjects' },
        messages: [{ role: 'user', content }]
      })
    });
    if (!upstream.ok) {
      const status = upstream.status;
      console.log('ukp-ai upstream error', status); // 내용은 남기지 않는다
      fail(status === 429 || status === 529 ? 503 : 502, 'AI가 잠시 응답하지 않습니다. 잠시 뒤 다시 시도하거나 원점수를 직접 입력해 주세요.');
    }
    const data = await upstream.json();
    const use = (data.content || []).find(b => b.type === 'tool_use' && b.name === 'record_subjects');
    const out = clean(use?.input);
    return reply({ rows: out.rows, notes: out.notes, model: data.model || null, usage: data.usage ? { input: data.usage.input_tokens, output: data.usage.output_tokens } : null });
  } catch (e) {
    if (e instanceof Failure) return reply({ error: e.message }, e.status);
    console.log('ukp-ai error', e && e.name);
    return reply({ error: '성적을 읽는 중 문제가 생겼습니다. 원점수를 직접 입력해 주세요.' }, 500);
  }
}

export function onRequest({ request }) {
  return reply({ error: 'POST만 받습니다.' }, 405);
}
