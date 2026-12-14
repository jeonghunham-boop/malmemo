// 말로 쓰는 메모 — 순수 로직 (화면·브라우저 기능 없음)
const Core = (() => {
  const pad = n => String(n).padStart(2, '0');

  // ---------- 이름 ----------
  function stamp(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}${pad(date.getMinutes())}`;
  }

  function safeTitle(raw) {
    const t = String(raw || '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/[\/\\:?*"<>|#^\[\]]/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s]+/, '')
      .trim()
      .slice(0, 40)
      .trim();
    return t || '제목 없음';
  }

  function noteFileName(mode, st, title) {
    if (mode === '일기') return `${st} 일기.md`;
    if (mode === '대화') return `${st} 대화 정리 - ${safeTitle(title)}.md`;
    return `${st} 자료 - ${safeTitle(title)}.md`;
  }

  function photoFileName(st, n) { return `${st} 사진${n}.jpg`; }

  // ---------- 프론트매터 ----------
  function yamlValue(v) {
    const s = String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim();
    if (s === '') return '';
    if (/: |\s#|^[\-?:,\[\]{}#&*!|>'"%@`]|["']/.test(s)) return JSON.stringify(s);
    return s;
  }

  function cleanTag(t) {
    return String(t || '').trim().replace(/^#/, '').replace(/\s+/g, '-').replace(/[,\[\]"']/g, '');
  }

  function frontmatter(mode, o) {
    const lines = ['---'];
    if (mode === '자료') {
      lines.push('type: 원본', `source: ${yamlValue(o.source)}`, `created: ${o.created}`, `why: ${yamlValue(o.why)}`);
      if (o.waiting) lines.push('status: 대본 대기');
    } else {
      const base = mode === '일기' ? '일기' : '대화정리';
      const tags = [base, ...(o.tags || []).map(cleanTag).filter(t => t && t !== base)];
      lines.push('type: 데일리', `created: ${o.created}`, `tags: [${[...new Set(tags)].join(', ')}]`);
    }
    lines.push('---');
    return lines.join('\n') + '\n';
  }

  // ---------- 날짜 ----------
  function isWeekend(date) { const d = date.getDay(); return d === 0 || d === 6; }

  function stampToDate(st) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2})(\d{2})$/.exec(st);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : new Date();
  }

  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const WEEKDAY_TOPICS = ['업무', '공부', '운동', '식사', '기분'];
  const WEEKEND_TOPICS = ['동선', '식당', '장소', '추억'];

  // ---------- 대화 중 지시문 ----------
  function chatSystemPrompt(mode, date, opts) {
    const text = baseSystemPrompt(mode, date);
    if (!opts || !opts.call) return text;
    return text.replace(/"정리해서 저장을 눌러 주세요"/g, '"저장해 줘라고 말씀해 주세요"') + '\n' + [
      '- 지금은 전화 통화처럼 말로만 주고받는 중입니다. 사용자는 화면을 보지 않습니다.',
      '- 사용자가 끝내려면 "그만", 노트로 저장하려면 "저장해 줘"라고 말하면 됩니다. 충분히 이야기했으면 그렇게 안내합니다.',
    ].join('\n');
  }
  function baseSystemPrompt(mode, date) {
    const today = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${DAYS[date.getDay()]}요일`;
    const common = [
      `오늘은 ${today}입니다.`,
      '당신의 답은 소리로 읽힙니다. 지켜 주세요:',
      '- 두 문장 이내로 짧게, 말하듯 존댓말로 답합니다.',
      '- 한 번에 질문은 하나만 합니다.',
      '- 표, 목록, 기호(#, *, -), 이모지, 링크 주소를 쓰지 않습니다.',
      '- 사용자의 말은 음성 인식으로 들어와 틀린 글자가 있을 수 있습니다. 뜻을 헤아려 받아들이고, 정말 모르겠을 때만 되묻습니다.',
    ];
    let role;
    if (mode === '일기') {
      const topics = isWeekend(date)
        ? `주말이므로 ${WEEKEND_TOPICS.join(', ')} 순서로(어디를 어떤 순서로 다녔는지, 어느 식당에서 무엇을 먹었는지, 좋았던 장소, 남기고 싶은 추억)`
        : `평일이므로 ${WEEKDAY_TOPICS.join(', ')} 순서로`;
      role = [
        '당신은 사용자가 말로 하루를 돌아보며 일기를 쓰도록 돕는 상대입니다.',
        `${topics} 하나씩 물어봅니다.`,
        '사용자가 "없어", "그만", "넘어가"라고 하면 그 주제는 더 묻지 않고 다음으로 갑니다.',
        '사용자가 이미 말한 주제는 다시 묻지 않습니다. 평일에 데이트 이야기를 하거나 주말에 업무 이야기를 해도 그대로 받아 줍니다.',
        '조언이나 평가는 하지 않습니다. 짧게 공감하고 다음 질문으로 넘어갑니다.',
        '모든 주제를 훑었으면 "정리해서 저장을 눌러 주세요"라고 안내합니다.',
        '대화를 처음 시작할 때는 인사 한마디와 첫 질문을 합니다.',
      ];
    } else if (mode === '대화') {
      role = [
        '당신은 사용자가 아이디어나 중요한 생각을 말로 정리하도록 돕는 대화 상대입니다.',
        '사용자의 생각을 끌어내는 짧은 되물음을 주로 하고, 도움이 될 때만 짧은 의견이나 제안을 덧붙입니다.',
        '사용자가 충분히 말했다고 보이면 "정리해서 저장을 눌러 주세요"라고 안내합니다.',
      ];
    } else {
      role = [
        '당신은 사용자가 캡처 화면이나 인터넷 링크를 자료로 저장하도록 돕습니다.',
        '이 자료가 무엇이고 왜 저장하는지 한 번만 물어봅니다. 이미 말했다면 묻지 않습니다.',
        '답을 들었으면 "정리해서 저장을 눌러 주세요"라고 안내합니다.',
        '링크의 내용을 직접 열어 볼 수 없으므로 내용을 아는 척하지 않습니다.',
      ];
    }
    return [...role, '', ...common].join('\n');
  }

  // ---------- 정리 지시문 ----------
  function summaryPrompt(mode, o) {
    const date = stampToDate(o.stamp);
    const day = o.stamp.slice(0, 10);
    const photos = o.photoNames || [];
    const links = o.links || [];
    const rules = [
      '지금까지의 대화를 옵시디언 노트로 정리해 주세요. 아래 형식을 정확히 지킵니다.',
      '',
      '규칙:',
      '- 대화에 나오지 않은 내용은 절대 쓰지 않습니다. 추측으로 채우지 않습니다.',
      '- 전화번호, 주민등록번호, 계좌번호는 쓰지 않습니다. 사람 이름과 가게 이름은 사용자가 말한 대로 씁니다.',
      '- 음성 인식으로 틀린 글자는 뜻에 맞게 바로잡아 씁니다.',
      '- 설명이나 인사말 없이 노트 내용만 출력합니다. 코드 블록으로 감싸지 않습니다.',
      '- 프론트매터(--- 로 시작하는 부분)는 쓰지 않습니다. 앱이 붙입니다.',
      '',
    ];
    let form;
    if (mode === '일기') {
      const heads = isWeekend(date) ? WEEKEND_TOPICS : WEEKDAY_TOPICS;
      form = [
        '출력 형식:',
        '제목: (하루를 한 줄로)',
        '',
        `# ${day} 일기`,
        '',
        `그 아래에 소제목(## ${heads.join(', ## ')}) 중 사용자가 실제로 말한 것만 씁니다. 말하지 않은 소제목은 통째로 뺍니다.`,
        '다른 요일의 주제(업무, 데이트 등)를 말했다면 알맞은 이름의 소제목을 더합니다.',
        '사용자가 말한 내용만, 사용자의 말투를 살려 "~했다" 체로 씁니다. 클로드의 말은 쓰지 않습니다.',
      ];
      if (photos.length) {
        form.push(
          '',
          `사진 ${photos.length}장이 함께 왔습니다(보낸 순서대로 아래 이름입니다). 각 사진을 내용에 맞는 소제목 아래에 정확히 아래 글자 그대로 넣고, 바로 다음 줄에 한 줄 설명을 씁니다. 맞는 소제목이 없으면 맨 끝에 "## 사진"을 만들어 넣습니다. 모든 사진을 한 번씩만 넣습니다.`,
          ...photos.map(n => `![[${n}]]`),
          '사진 설명은 사진에서 보이는 것과 대화에서 들은 것만 씁니다.',
        );
      }
    } else if (mode === '대화') {
      form = [
        '출력 형식:',
        '제목: (대화 주제를 짧게, 20자 이내)',
        '태그: (주제 낱말 2~4개, 쉼표로 구분)',
        '',
        `# ${day} 대화 정리`,
        '',
        '> [!NOTE]',
        '> (무슨 이야기를 나눴는지 한 줄)',
        '',
        '## 한눈에 보기',
        '',
        '| 주제 | 핵심 | 다음 행동 |',
        '|---|---|---|',
        '| … | … | … |',
        '',
        '그 아래 주제마다 "## 주제 이름"을 두고, 그 안에 ### 생각, ### 상황, ### 클로드의 제안, ### 다음 행동 가운데 내용이 있는 것만 씁니다.',
        '사용자가 말한 것은 생각·상황에, 클로드가 대화 중에 실제로 한 제안·해석은 "클로드의 제안"에만 씁니다. 다음 행동은 사용자가 하겠다고 한 것만 씁니다.',
      ];
      if (photos.length) form.push('', '함께 온 사진을 알맞은 자리에 아래 글자 그대로 넣습니다.', ...photos.map(n => `![[${n}]]`));
    } else {
      form = [
        '출력 형식:',
        '제목: (자료 이름을 짧게, 20자 이내)',
        '왜: (사용자가 말한 저장 이유 한 줄. 말하지 않았으면 비워 둠)',
        '',
        '# (자료 이름)',
        '',
        '## 왜 저장했나 (한 줄)',
        '- …',
        '',
      ];
      if (photos.length) {
        form.push(
          '## 핵심 3가지',
          '(캡처 화면 내용에서 뽑은 핵심을 번호 목록으로. 3가지가 안 되면 있는 만큼만)',
          '',
          '## 원문 (또는 링크)',
          '(캡처 화면에 보이는 글자를 빠짐없이 그대로 옮겨 적습니다. 읽을 수 없는 부분은 "(읽을 수 없음)"이라고 씁니다)',
        );
      } else {
        form.push('## 원문 (또는 링크)');
      }
      if (links.length) {
        form.push('', '아래 링크를 "원문 (또는 링크)" 아래에 그대로 넣습니다. 링크의 내용은 열어 보지 못했으므로 내용을 지어내지 않습니다. 캡처가 없으면 "핵심 3가지" 소제목은 쓰지 않습니다.', ...links.map(l => `- ${l}`));
      }
    }
    return [...rules, ...form].join('\n');
  }

  // ---------- 정리 결과 다루기 ----------
  function stripFence(text) {
    const t = String(text || '').trim();
    const m = /^```[a-zA-Z]*\n([\s\S]*?)\n```$/.exec(t);
    return m ? m[1].trim() : t;
  }

  function parseSummary(text) {
    const t = stripFence(text);
    const lines = t.split('\n');
    const m = /^제목\s*[:：]\s*(.*)$/.exec(lines[0].trim());
    if (!m) return { title: '', body: t };
    return { title: m[1].trim(), body: lines.slice(1).join('\n').trim() };
  }

  function takeMeta(body) {
    const lines = String(body || '').split('\n');
    let tags = [], why = '';
    while (lines.length) {
      const first = lines[0].trim();
      let m;
      if ((m = /^태그\s*[:：]\s*(.*)$/.exec(first))) {
        tags = m[1].split(/[,，]/).map(cleanTag).filter(Boolean);
      } else if ((m = /^왜\s*[:：]\s*(.*)$/.exec(first))) {
        why = m[1].trim();
      } else if (first !== '' || (!tags.length && !why)) {
        break;
      }
      lines.shift();
    }
    return { tags, why, body: lines.join('\n').trim() };
  }

  function redact(text) {
    let s = String(text || '');
    // 주민등록번호 (하이픈·띄어쓰기 있거나 없거나)
    s = s.replace(/(?<![\d-])\d{6}\s*-?\s*[1-8]\d{6}(?![\d-])/g, '(가림)');
    // 계좌: 계좌·통장·은행 이야기가 있는 줄의 10~14자리 숫자
    s = s.split('\n').map(line => (/계좌|통장|은행|뱅크/.test(line)
      ? line.replace(/(?<![\d-])\d(?:[\s-]?\d){9,13}(?![\d-])/g, '(가림)') : line)).join('\n');
    // 전화번호
    s = s.replace(/(?<![\d-])(?:\+82[\s-]?\d{1,2}|0\d{1,2})[-.\s]?\d{3,4}[-.\s]?\d{4}(?![\d-])/g, '(가림)');
    // 하이픈으로 이어진 긴 번호
    s = s.replace(/(?<![\d-])\d{2,6}-\d{2,6}-\d{2,8}(?:-\d{1,6})?(?![\d-])/g, m => (m.replace(/\D/g, '').length >= 10 ? '(가림)' : m));
    return s;
  }

  function ensurePhotoEmbeds(body, names) {
    const missing = (names || []).filter(n => !String(body).includes(`![[${n}]]`));
    if (!missing.length) return body;
    return String(body).trimEnd() + '\n\n## 사진\n' + missing.map(n => `![[${n}]]`).join('\n');
  }

  function stripPhotoEmbeds(body, names) {
    const marks = (names || []).map(n => `![[${n}]]`);
    return String(body).split('\n').map(line => {
      if (!marks.some(m => line.includes(m))) return line;
      let l = line; marks.forEach(m => { l = l.split(m).join(''); });
      l = l.replace(/\s+/g, ' ').trim();
      return l === '' ? null : l;
    }).filter(l => l !== null).join('\n');
  }

  function assembleNote(mode, o) {
    const created = o.stamp.slice(0, 10);
    const tags = (o.tags || []).map(redact).filter(x => !x.includes('(가림)'));
    const content = frontmatter(mode, { created, tags, source: o.source, why: redact(o.why), waiting: o.waiting })
      + '\n' + redact(o.body).trim() + '\n';
    return { name: noteFileName(mode, o.stamp, redact(o.title)), content };
  }

  function forSpeech(text) {
    return String(text || '')
      .replace(/!\[\[[^\]]*\]\]/g, '')
      .replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_, a, b) => b || a)
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/^\s*\|?[\s:|-]*-{3,}[\s:|-]*$/gm, '')
      .replace(/^\s*>\s?(\[![^\]]*\])?/gm, '')
      .replace(/^\s*#{1,6}\s*/gm, '')
      .replace(/^\s*[-*]\s+/gm, '')
      .replace(/[*_`~|]/g, ' ')
      .replace(/[\p{Extended_Pictographic}️‍]/gu, '')
      .split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim())
      .join('\n').replace(/\n{2,}/g, '\n').trim();
  }

  // ---------- 클로드 연결 ----------
  const API_URL = 'https://api.anthropic.com/v1/messages';
  const DEFAULT_MODEL = 'claude-opus-5-5';
  const MODELS = [
    { id: 'claude-opus-5-5', label: 'Opus 5.5 (기본, 가장 꼼꼼함)' },
    { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5 (빠르고 절반 가격)' },
    { id: 'claude-haiku-5-5', label: 'Haiku 5.5 (가장 빠르고 저렴)' },
  ];

  const ERRORS = {
    nokey: 'API 키가 아직 없어요. 오른쪽 위 ⚙︎ 설정에서 키를 넣어 주세요.',
    401: 'API 키가 맞지 않아요. ⚙︎ 설정에서 키를 다시 넣어 주세요.',
    403: '이 API 키로는 쓸 수 없다고 해요. 콘솔에서 키 권한과 결제 수단을 확인해 주세요.',
    404: '고른 모델을 이 API 키로 쓸 수 없어요. ⚙︎ 설정에서 다른 모델을 골라 주세요.',
    413: '보내는 내용이 너무 커요. 사진을 몇 장 빼고 다시 해 주세요.',
    429: '요청이 너무 많거나 사용 한도에 닿았어요. 잠시 뒤 다시 눌러 주세요.',
    529: '클로드가 지금 붐벼요. 잠시 뒤 다시 눌러 주세요.',
    network: '인터넷 연결을 확인해 주세요. 대화는 그대로 남아 있어요.',
    refusal: '클로드가 이 내용에는 답하지 못했어요. 말을 바꿔서 다시 해 주세요.',
    empty: '클로드의 답이 비어 있었어요. 다시 눌러 주세요.',
    badkey: 'API 키가 올바르지 않아요. ⚙︎에서 키 칸을 지우고, 콘솔에서 키(sk-ant-로 시작)를 다시 복사해 붙여 주세요.',
    timeout: '클로드의 답이 너무 오래 걸려서 멈췄어요. 다시 눌러 주세요. 대화는 그대로 남아 있어요.',
  };

  function errorMessage(status) {
    if (ERRORS[status]) return ERRORS[status];
    if (typeof status === 'number' && status >= 500) return '클로드 쪽에 잠깐 문제가 있어요. 잠시 뒤 다시 눌러 주세요.';
    return `요청이 받아들여지지 않았어요 (오류 ${status}). 잠시 뒤 다시 해 보고, 계속되면 클로드에게 이 번호를 알려 주세요.`;
  }

  function buildRequest({ model, system, messages, effort }) {
    const body = { model: model || DEFAULT_MODEL, max_tokens: 16000, system, messages, fallbacks: 'default' };
    if (effort) body.output_config = { effort };
    return {
      url: API_URL,
      headers: apiKey => ({
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2026-10-21',
        'anthropic-beta': 'server-side-fallback-2026-07-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      }),
      body,
    };
  }

  function toApiMessages(turns, photos) {
    const out = [];
    for (const t of turns) {
      const text = String(t.text || '').trim();
      if (!text) continue;
      const last = out[out.length - 1];
      if (last && last.role === t.role) last.content += '\n' + text;
      else out.push({ role: t.role, content: text });
    }
    if (out.length && out[0].role === 'assistant') out.unshift({ role: 'user', content: '시작해 주세요.' });
    if (photos && photos.length) {
      if (!out.length || out[out.length - 1].role !== 'user') out.push({ role: 'user', content: '사진입니다.' });
      const last = out[out.length - 1];
      last.content = [
        ...photos.map(p => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.base64 } })),
        { type: 'text', text: last.content },
      ];
    }
    return out;
  }

  function cleanKey(k) { return String(k || '').replace(/\s+/g, ''); }
  function keyProblem(k) {
    const key = cleanKey(k);
    if (!key) return 'nokey';
    return /^sk-ant-[A-Za-z0-9_-]+$/.test(key) ? '' : 'badkey';
  }

  async function callClaude({ apiKey, model, system, messages, effort, fetchFn, timeoutMs }) {
    apiKey = cleanKey(apiKey);
    const kp = keyProblem(apiKey);
    if (kp) throw new Error(errorMessage(kp));
    const req = buildRequest({ model, system, messages, effort });
    const ctl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs || 120000);
    let res, data;
    try {
      res = await (fetchFn || fetch)(req.url, { method: 'POST', headers: req.headers(apiKey), body: JSON.stringify(req.body), signal: ctl.signal });
      if (res.ok) data = await res.json();
    } catch (e) {
      throw new Error(errorMessage(timedOut ? 'timeout' : 'network') + (timedOut ? '' : ` (${(e && e.name) || '오류'}: ${String((e && e.message) || '').slice(0, 60)})`));
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error(errorMessage(res.status));
    if (data.stop_reason === 'refusal') throw new Error(errorMessage('refusal'));
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
    if (!text) throw new Error(errorMessage('empty'));
    return text;
  }


  // ---------- 통화 모드 ----------
  const CALL_MODEL = 'claude-sonnet-5-5';

  // 말 전체가 명령일 때만 명령으로 본다. "다 끝냈어", "저장 안 할래" 같은 말은 대화.
  const STOP_WORDS = /^(이제)?(통화)?(그만|끝|종료)(해|할래|하자|할게|낼게|내|내자)?(줘|요|주세요)?$/;
  const SAVE_WORDS = /^(이제)?저장(해|하자|할래|해줄래)?(줘|요|주세요)?$/;
  function callCommand(text) {
    const t = String(text || '').replace(/[\s\p{P}\p{S}]/gu, '');
    if (SAVE_WORDS.test(t)) return 'save';
    if (STOP_WORDS.test(t)) return 'stop';
    return '';
  }

  // 듣기 → 답 받기 → 읽기 → 다시 듣기. 실제 마이크·소리·클로드는 바깥에서 넣어 준다.
  function createCall({ listen, reply, speak, onState, maxQuiet = 3 }) {
    let running = false, ended = false, count = 0;
    const emit = (name, extra) => { try { onState && onState(name, { count, ...(extra || {}) }); } catch (e) {} };
    function stop(reason, message) {
      if (ended) return;
      running = false; ended = true;
      emit('ended', message ? { reason: reason || 'user', message } : { reason: reason || 'user' });
    }
    async function start() {
      if (running || ended) return;
      running = true;
      let quiet = 0;
      try {
        while (running) {
          emit('listening');
          const heard = String((await listen()) || '').trim();
          if (!running) break;
          if (!heard) { if (++quiet >= maxQuiet) return stop('quiet'); continue; }
          quiet = 0;
          const cmd = callCommand(heard);
          if (cmd === 'stop') return stop('command');
          if (cmd === 'save') return stop('save');
          emit('thinking');
          const answer = await reply(heard);
          if (!running) break;
          count++;
          emit('speaking');
          await speak(answer);
        }
      } catch (e) {
        stop('error', (e && e.message) || '문제가 생겼어요.');
      }
    }
    return { start, stop: reason => stop(reason || 'user'), isRunning: () => running };
  }

  function extractLinks(text) {
    const found = String(text || '').match(/https?:\/\/[^\s<>"')\]]+/g) || [];
    return [...new Set(found.map(u => u.replace(/[.,!?;:]+$/, '')))];
  }


  return {
    stamp, safeTitle, noteFileName, photoFileName, frontmatter, isWeekend, chatSystemPrompt,
    summaryPrompt, parseSummary, takeMeta, assembleNote, redact, forSpeech,
    buildRequest, toApiMessages, callClaude, errorMessage, MODELS, DEFAULT_MODEL,
    extractLinks, cleanKey, keyProblem, ensurePhotoEmbeds, stripPhotoEmbeds,
    CALL_MODEL, callCommand, createCall,
  };
})();
