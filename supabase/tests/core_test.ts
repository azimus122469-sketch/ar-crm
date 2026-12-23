import { createHandler, TOOLS, fsDoc, walletBalances, svcRows } from '../functions/ar-mcp/core.ts';
let fails = 0; const check = (n: string, c: any, x: any = '') => { if(!c){ fails++; console.log('FAIL', n, x); } else console.log('ok  ', n); };

// ── фейковая база ──
const tables: Record<string, any[]> = { ar_devices: [], ar_invites: [], ar_tokens: [], ar_actions: [], ar_chat: [], ar_push: [], ar_archive: [], ar_archive_data: [], ar_vapid: [{ id: 1, public_key: null, private_key: null, cron_secret: 'cronsecret1' }] };
let clock = Date.parse('2026-11-12T09:00:00Z'); let n = 0;
const match = (r: any, f: any) => Object.entries(f || {}).every(([k, v]) => v === null ? (r[k] == null) : r[k] === v);
const store = {
  async select(t: string, f: any = {}, o: any = {}) { let xs = tables[t].filter(r => match(r, f)); if (o.order) xs = xs.slice().sort((a, b) => (a[o.order] < b[o.order] ? -1 : a[o.order] > b[o.order] ? 1 : 0) * (o.desc ? -1 : 1)); if (o.limit) xs = xs.slice(0, o.limit); return xs.map(x => ({ ...x })); },
  async insert(t: string, row: any) { const r = { id: 'id' + (++n), created_at: new Date(clock++).toISOString(), last_seen: new Date(clock).toISOString(), revoked_at: null, used_at: null, status: 'pending', ...row }; tables[t].push(r); return { ...r }; },
  async delete(t: string, f: any) { tables[t] = tables[t].filter(r => !match(r, f)); },
  async update(t: string, f: any, p: any) { const xs = tables[t].filter(r => match(r, f)); xs.forEach(r => Object.assign(r, p)); return xs.map(x => ({ ...x })); }
};
// ── фейковые данные Firestore (в декодированном виде) ──
const T = Date.parse('2026-11-10T08:00:00Z');
const FS: any = {
  objects: [
    { id: 'o1', name: 'Квартира', type: 'project', status: 'working', partner: 'aziz', transactions: [
      { id: 1, ts: T, type: 'income', amount: 1000000, desc: 'Аванс', createdBy: 'aziz' }, { id: 2, ts: T, type: 'expense', amount: 200000, desc: 'Профиль', createdBy: 'aziz' } ] },
    { id: 'o2', name: 'Тест', sandbox: true, transactions: [{ id: 9, ts: T, type: 'income', amount: 999999999 }] }
  ],
  cashbox: [
    { id: 'c1', type: 'contribution', desc: 'Вложил', amount: 500000, partner: 'aziz', ts: T },
    { id: 'c2', type: 'overhead', desc: 'Бензин', amount: 100000, partner: 'redvan', ts: T },
    { id: 'c3', type: 'draw', desc: 'Забрал себе', amount: 700000, partner: 'aziz', ts: T }
  ],
  stock: [
    { id: 's1', kind: 'in', sid: 'sA', ts: T, material: 'Багет', unit: 'м', qty: 500, price: 3240, usd: 0.27, rate: 12000, sum: 1620000, partner: 'redvan', src: 'cash', createdBy: 'redvan' },
    { id: 's2', kind: 'in', sid: 'sB', ts: T + 1000, material: 'багет', unit: 'м', qty: 100, price: 3360, sum: 336000, partner: 'redvan', src: 'cash', createdBy: 'redvan' },
    { id: 's3', kind: 'out', sid: 'sC', ts: T + 2000, material: 'Багет', unit: 'м', qty: 120, price: 3260, sum: 391200, objectId: 'o1', objectName: 'Квартира', createdBy: 'aziz' },
    { id: 's4', kind: 'min', ts: T + 3000, material: 'Багет', min: 500 }
  ]
};
let openaiScript: any[] = []; let openaiCalls: any[] = [];
const fakeFetch: any = async (url: string, init: any) => {
  openaiCalls.push(JSON.parse(init.body));
  const out = openaiScript.shift();
  return new Response(JSON.stringify(out), { status: out ? 200 : 500 });
};
const envs: any = { ADMIN_SETUP_CODE: 'setup-123', OPENAI_API_KEY: 'sk-test' };
let failStock = false;
const h = createHandler({ store: store as any, loadCollection: async (c) => { if (c === 'stock' && failStock) throw new Error('stock down'); return FS[c]; }, env: k => envs[k], fetch: fakeFetch, now: () => clock });
const call = async (method: string, path: string, body?: any, headers: any = {}) => { const r = await h(new Request('https://x.supabase.co/functions/v1/ar-mcp' + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined })); return { status: r.status, j: await r.json().catch(() => null) }; };

// ── Firestore-декодер ──
const d = fsDoc({ name: 'projects/p/databases/(default)/documents/objects/abc', fields: { name: { stringValue: 'X' }, n: { integerValue: '5' }, t: { arrayValue: { values: [{ mapValue: { fields: { amount: { integerValue: '100' }, ts: { integerValue: '7' } } } }] } }, createdAt: { timestampValue: '2026-11-10T00:00:00Z' } } });
check('декодер Firestore', d.id === 'abc' && d.n === 5 && d.t[0].amount === 100 && d.createdAt === Date.parse('2026-11-10T00:00:00Z'), JSON.stringify(d));

(async () => {
  // регистрация
  let r = await call('POST', '/register', { setup_code: 'wrong', name: 'Телефон Азиза' });
  check('неверный код настройки отклонён', r.status === 401, JSON.stringify(r));
  r = await call('POST', '/register', { setup_code: 'setup-123', name: 'Телефон Азиза', platform: 'Android' });
  check('главное устройство зарегистрировано', r.j.ok && r.j.is_main && r.j.who === 'aziz' && /^ard_/.test(r.j.token), JSON.stringify(r.j));
  const A = { 'x-ar-device': r.j.token };
  check('токен в базе только хэшем', !JSON.stringify(tables.ar_devices).includes(r.j.token));
  r = await call('POST', '/register', { setup_code: 'setup-123', name: 'Второй' });
  check('второе главное устройство нельзя', r.status === 409, JSON.stringify(r));
  // без токена
  r = await call('GET', '/devices'); check('без токена устройства нельзя', r.status === 401);
  // приглашение для Редвана (iPhone)
  r = await call('POST', '/invite', { who: 'redvan' }, A); check('приглашение создано', r.j.ok && /^[A-Z2-9]{8}$/.test(r.j.code), JSON.stringify(r.j));
  const code = r.j.code;
  r = await call('POST', '/join', { code: 'AAAAAAAA', name: 'iPhone Редвана' }); check('неверный код приглашения', r.status === 401);
  r = await call('POST', '/join', { code: code.toLowerCase(), name: 'iPhone Редвана', platform: 'iPhone' });
  check('телефон Редвана подключён', r.j.ok && r.j.who === 'redvan' && !r.j.is_main, JSON.stringify(r.j));
  const R = { 'x-ar-device': r.j.token }; const redvanId = r.j.device_id;
  r = await call('POST', '/join', { code, name: 'ещё' }); check('код приглашения одноразовый', r.status === 401);
  r = await call('POST', '/invite', { who: 'redvan' }, R); check('партнёр тоже может приглашать (равные права)', r.status === 200 && r.j.code);
  // список устройств
  r = await call('GET', '/devices', undefined, A);
  check('главный видит 2 устройства', r.j.devices.length === 2 && r.j.is_main && r.j.devices.filter((x: any) => x.me).length === 1, JSON.stringify(r.j));
  r = await call('GET', '/devices', undefined, R); check('партнёр видит тот же список', r.j.devices.length === 2 && r.j.is_main);
  r = await call('POST', '/devices/revoke', { id: redvanId }, R); check('партнёр не может отозвать своё же устройство', r.status === 400);
  // токены MCP
  r = await call('POST', '/tokens/create', { name: 'Claude' }, R); check('партнёр создаёт токены (равные права)', r.status === 200 && /^arm_/.test(r.j.token));
  r = await call('POST', '/tokens/create', { name: 'Claude' }, A); check('токен MCP создан', r.j.ok && /^arm_/.test(r.j.token), JSON.stringify(r.j));
  const MT = r.j.token;
  check('MCP-токен в базе только хэшем', !JSON.stringify(tables.ar_tokens).includes(MT));
  // MCP: Claude (JSON-RPC)
  r = await call('POST', '/', { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, { authorization: 'Bearer ' + MT });
  check('MCP initialize', r.j.result.serverInfo.name === 'ar-tetrad', JSON.stringify(r.j));
  r = await call('POST', '/', { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { authorization: 'Bearer ' + MT });
  check('MCP tools/list', r.j.result.tools.length === TOOLS.length && r.j.result.tools.some((t: any) => t.name === 'propose_add_cash'));
  r = await call('POST', '/', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_overview', arguments: {} } }, { authorization: 'Bearer ' + MT });
  const ov = JSON.parse(r.j.result.content[0].text);
  // клиенты 1 000 000, расход объекта 200 000, общий 100 000, вложил 500 000, взял 700 000 → остаток 500 000, прибыль 700 000
  check('MCP overview: остаток и прибыль как в приложении', ov.cash_total === 500000 && ov.main_cash === 500000 && ov.purchase_budget === 0 && ov.profit === 700000, JSON.stringify(ov));
  check('MCP overview: песочница не считается', ov.clients_income === 1000000);
  check('MCP overview: расчёт Азиза (доля 350 000 + вложил 500 000 − взял 700 000 = 150 000)', ov.partners.aziz.owed === 150000 && ov.partners.aziz.contribution_returned === 0 && ov.partners.aziz.contribution_left_to_return === 500000 && ov.partners.aziz.taken_from_profit_share === 700000, JSON.stringify(ov.partners.aziz));
  check('MCP overview: расчёт Редвана (доля 350 000)', ov.partners.redvan.owed === 350000);
  // n8n: простой HTTP тем же токеном (разные способы передачи)
  r = await call('GET', '/tools', undefined, { 'x-ar-token': MT }); check('HTTP /tools (заголовок x-ar-token)', r.j.tools.length === TOOLS.length);
  r = await call('POST', '/call?token=' + MT, { tool: 'month_report', arguments: { ym: '2026-11' } });
  check('HTTP /call (токен в адресе): отчёт за месяц', r.j.ok && r.j.result.month_totals.profit === 700000 && r.j.result.end_of_month_cumulative.main_cash === 500000, JSON.stringify(r.j).slice(0, 300));
  r = await call('POST', '/call', { tool: 'get_overview' }, { 'x-ar-token': 'arm_bad' }); check('чужой токен отклонён', r.status === 401);
  r = await call('POST', '/call', { tool: 'get_overview' }, A); check('токен устройства не открывает MCP', r.status === 401);
  // предложения
  r = await call('POST', '/call', { tool: 'propose_add_cash', arguments: { kind: 'overhead', partner: 'aziz', usd: 50, rate: 12000, desc: 'клей', from_own_pocket: true } }, { 'x-ar-token': MT });
  check('предложение «из своих» в долларах', r.j.ok && r.j.result.status === 'pending' && /600 000/.test(r.j.result.summary), JSON.stringify(r.j));
  const pid = r.j.result.proposal_id; const act = tables.ar_actions.find(a => a.id === pid);
  check('в предложении пара: вложение + расход с общим pairId', act.ops.length === 2 && act.ops[0].rec.type === 'contribution' && act.ops[1].rec.type === 'overhead' && act.ops[0].rec.pairId === act.ops[1].rec.pairId && act.ops[0].rec.createdBy === 'assistant' && act.ops[0].rec.amount === 600000 && act.ops[0].rec.usd === 50);
  check('ничего в данных не изменено', FS.cashbox.length === 3);
  r = await call('POST', '/call', { tool: 'propose_add_cash', arguments: { kind: 'overhead', partner: 'aziz', usd: 50, desc: 'клей' } }, { 'x-ar-token': MT }); check('доллары без курса отклонены', !r.j.ok && /rate/.test(r.j.error), JSON.stringify(r.j));
  r = await call('POST', '/call', { tool: 'propose_add_object_tx', arguments: { object_id: 'o2', type: 'income', amount: 1000, desc: 'x' } }, { 'x-ar-token': MT }); check('песочница недоступна', !r.j.ok);
  r = await call('POST', '/call', { tool: 'propose_update_record', arguments: { key: 'c:c2', amount: 120000 } }, { 'x-ar-token': MT });
  check('предложение исправить запись', r.j.ok && tables.ar_actions.at(-1).ops[0].patch.editedBy === 'assistant' && tables.ar_actions.at(-1).ops[0].patch.amount === 120000, JSON.stringify(r.j));
  // склад
  r = await call('POST', '/call', { tool: 'get_stock', arguments: {} }, { 'x-ar-token': MT });
  const st = r.j.result.materials[0];
  check('склад: «Багет» и «багет» — один материал, остаток 480 м', r.j.result.materials.length === 1 && st.left === 480 && st.in_qty === 600 && st.out_qty === 120, JSON.stringify(r.j.result));
  check('склад: средняя цена по покупкам (1 956 000 / 600 = 3 260), стоимость остатка', st.avg_price === 3260 && st.value === 1564800, JSON.stringify(st));
  check('склад: минимум 500, значит мало', st.min === 500 && st.low === true);
  r = await call('POST', '/call', { tool: 'propose_stock_in', arguments: { material: 'Вставка чёрная', unit: 'м', qty: 100, price_usd: 0.65, rate: 12000, partner: 'redvan', pay: 'own' } }, { 'x-ar-token': MT });
  const sa = tables.ar_actions.at(-1);
  check('приход из своих: склад + вложение + расход в паре', r.j.ok && sa.ops.length === 3 && sa.ops[0].op === 'addStock' && sa.ops[0].rec.sum === 780000 && sa.ops[1].rec.type === 'contribution' && sa.ops[2].rec.type === 'overhead' && sa.ops[1].rec.pairId === sa.ops[2].rec.pairId && sa.ops[1].rec.stockId === sa.ops[0].rec.sid && sa.ops[1].rec.usd === 65, JSON.stringify(sa.ops));
  r = await call('POST', '/call', { tool: 'propose_stock_in', arguments: { material: 'Кольцо', qty: 10, price: 5000, partner: 'aziz', pay: 'none' } }, { 'x-ar-token': MT });
  check('приход без кассы: только склад', r.j.ok && tables.ar_actions.at(-1).ops.length === 1);
  r = await call('POST', '/call', { tool: 'propose_stock_in', arguments: { material: 'Кольцо', qty: 10, partner: 'aziz' } }, { 'x-ar-token': MT }); check('приход без цены отклонён', !r.j.ok && /price/.test(r.j.error), JSON.stringify(r.j));
  r = await call('POST', '/call', { tool: 'propose_stock_out', arguments: { material: 'багет', qty: 500 } }, { 'x-ar-token': MT }); check('списание больше остатка отклонено', !r.j.ok && /480/.test(r.j.error), JSON.stringify(r.j));
  r = await call('POST', '/call', { tool: 'propose_stock_out', arguments: { material: 'Багет', qty: 80, object_id: 'o1', partner: 'redvan' } }, { 'x-ar-token': MT });
  check('расход со склада: по средней цене (нет в прайсе), на объект пишется расход «со склада»', r.j.ok && tables.ar_actions.at(-1).ops.length === 2 && tables.ar_actions.at(-1).ops[0].rec.sum === 260800 && tables.ar_actions.at(-1).ops[0].rec.objectName === 'Квартира' && tables.ar_actions.at(-1).ops[1].op === 'addTx' && tables.ar_actions.at(-1).ops[1].tx.fromStock === true && tables.ar_actions.at(-1).ops[1].tx.amount === 260800, JSON.stringify(tables.ar_actions.at(-1).ops));
  r = await call('POST', '/call', { tool: 'propose_delete', arguments: { keys: ['o:o1:2'] } }, { 'x-ar-token': MT });
  check('предложение удалить расход объекта', r.j.ok && tables.ar_actions.at(-1).ops[0].op === 'removeTx' && tables.ar_actions.at(-1).ops[0].oid === 'o1', JSON.stringify(r.j));
  // приложение: чат и одобрение
  r = await call('GET', '/chat', undefined, R); check('чат виден партнёру, предложения в списке', r.j.ok && r.j.actions.length === 6 && r.j.messages.length === 6, JSON.stringify(r.j).slice(0, 200));
  r = await call('POST', '/actions/claim', { id: pid }, R); check('одобрение: операции переданы', r.j.ok && r.j.ops.length === 2);
  r = await call('POST', '/actions/claim', { id: pid }, A); check('повторное одобрение невозможно', r.status === 409);
  r = await call('POST', '/actions/reject', { id: tables.ar_actions[1]?.id || 'x' }, A);
  r = await call('POST', '/actions/result', { id: pid, ok: false, error: 'нет связи' }, R); check('ошибка исполнения фиксируется', tables.ar_actions.find(a => a.id === pid).status === 'failed');
  // внутренний ИИ
  openaiScript = [
    { status: 'completed', output: [{ type: 'function_call', name: 'get_overview', arguments: '{}', call_id: 'k1' }] },
    { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'В кассе 500 000 сум.' }] }] }
  ];
  r = await call('POST', '/chat/send', { content: 'сколько в кассе?' }, R);
  check('ИИ ответил по данным', r.j.ok && tables.ar_chat.at(-1).role === 'assistant' && tables.ar_chat.at(-1).content === 'В кассе 500 000 сум.', JSON.stringify(r.j));
  check('ИИ получил результат инструмента', JSON.stringify(openaiCalls[1].input).includes('function_call_output') && JSON.stringify(openaiCalls[1].input).includes('500000'));
  check('в запрос к ИИ не попал ключ в тексте', !JSON.stringify(openaiCalls).includes('sk-test'));
  check('сообщение помечено кто написал', tables.ar_chat.find(m => m.role === 'user').who === 'redvan');
  check('у ИИ нет send_chat_message и describe_crm как инструментов', !openaiCalls[0].tools.some((t: any) => t.name === 'send_chat_message' || t.name === 'describe_crm'));
  // ключа нет
  delete envs.OPENAI_API_KEY; r = await call('POST', '/chat/send', { content: 'привет' }, A);
  check('без ключа ИИ понятно сообщает', /нет ключа OpenAI/.test(tables.ar_chat.at(-1).content), tables.ar_chat.at(-1).content); envs.OPENAI_API_KEY = 'sk-test';
  // модели: список, выбор, защита от чужой модели
  r = await call('GET', '/models', undefined, A);
  check('список моделей: luna и terra, по умолчанию luna', r.j.ok && r.j.default === 'gpt-6-luna' && r.j.models.some((m: any) => m.id === 'gpt-6.1-terra') && r.j.models.some((m: any) => m.id === 'gpt-6-luna'), JSON.stringify(r.j));
  openaiCalls = []; openaiScript = [{ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'ок' }] }] }];
  r = await call('POST', '/chat/send', { content: 'привет' }, A);
  check('без выбора модели идёт luna', openaiCalls[0].model === 'gpt-6-luna', openaiCalls[0]?.model);
  check('у запроса есть лимит ответа', openaiCalls[0].max_output_tokens === 4000);
  check('ответ помечен моделью', tables.ar_chat.at(-1).model === 'gpt-6-luna');
  openaiCalls = []; openaiScript = [{ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'ок' }] }] }];
  r = await call('POST', '/chat/send', { content: 'подумай', model: 'gpt-6.1-terra' }, A);
  check('выбранная модель terra применена', openaiCalls[0].model === 'gpt-6.1-terra', openaiCalls[0]?.model);
  openaiCalls = []; openaiScript = [{ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'ок' }] }] }];
  r = await call('POST', '/chat/send', { content: 'подмена', model: 'gpt-6.1-sol-pro-max' }, A);
  check('чужая модель не принимается, идёт модель по умолчанию', openaiCalls[0].model === 'gpt-6-luna', openaiCalls[0]?.model);
  envs.OPENAI_MODEL = 'gpt-custom-x';
  r = await call('GET', '/models', undefined, A); check('модель из секрета появляется в списке и становится по умолчанию', r.j.default === 'gpt-custom-x' && r.j.models.some((m: any) => m.id === 'gpt-custom-x'));
  delete envs.OPENAI_MODEL;
  // контекст урезан: в запрос уходит не больше 10 последних сообщений
  for (let i = 0; i < 14; i++) tables.ar_chat.push({ id: 'h' + i, role: 'user', who: 'aziz', content: 'старое ' + i, created_at: new Date(clock++ - 1e9).toISOString() });
  openaiCalls = []; openaiScript = [{ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'ок' }] }] }];
  r = await call('POST', '/chat/send', { content: 'проверка истории' }, A);
  check('история для ИИ не длиннее 10 сообщений', openaiCalls[0].input.length <= 10, String(openaiCalls[0]?.input.length));
  // вложения
  const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==', pdf = 'JVBERi0xLjQK';
  openaiCalls = []; openaiScript = [{ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'вижу' }] }] }];
  r = await call('POST', '/chat/send', { content: 'что тут?', files: [{ name: 'чек.jpg', kind: 'image', data: jpg }, { name: 'смета', kind: 'pdf', data: pdf }, { name: 'цены.xlsx', kind: 'text', data: 'Багет;3240\nВставка;7800' }] }, A);
  const last = openaiCalls[0].input.at(-1), parts = last.content;
  check('вложения: фото ушло как input_image', Array.isArray(parts) && parts.some((x: any) => x.type === 'input_image' && x.image_url === jpg));
  check('вложения: PDF ушёл как input_file с data URL', parts.some((x: any) => x.type === 'input_file' && x.file_data.startsWith('data:application/pdf;base64,') && x.filename === 'смета.pdf'));
  check('вложения: таблица вставлена текстом', parts[0].type === 'input_text' && parts[0].text.includes('Багет;3240') && parts[0].text.includes('что тут?'));
  const um = tables.ar_chat.filter(m => m.role === 'user').at(-1);
  check('в базе только пометки о вложениях, без содержимого', um.attachments.length === 3 && !JSON.stringify(tables.ar_chat).includes('JVBERi0xLjQK') && !JSON.stringify(tables.ar_chat).includes('/9j/4AAQ'));
  openaiCalls = []; openaiScript = [{ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'ок' }] }] }];
  r = await call('POST', '/chat/send', { content: 'а ещё?' }, A);
  check('в следующем запросе вложений нет, только пометка', !JSON.stringify(openaiCalls[0].input).includes('input_image') && JSON.stringify(openaiCalls[0].input).includes('вложения: чек.jpg'));
  r = await call('POST', '/chat/send', { content: 'x', files: [{ name: 'a.exe', kind: 'exe', data: 'zz' }] }, A); check('неизвестный тип файла отклонён', r.status === 500 && /не поддерживается/.test(r.j.error || ''), JSON.stringify(r));
  r = await call('POST', '/chat/send', { content: 'x', files: [{ name: 'a.jpg', kind: 'image', data: 'data:text/html;base64,PHNjcmlwdD4=' }] }, A); check('под видом фото нельзя прислать другое', r.status === 500, JSON.stringify(r));
  r = await call('POST', '/chat/send', { content: 'x', files: [1, 2, 3, 4].map(i => ({ name: i + '.jpg', kind: 'image', data: jpg })) }, A); check('больше 3 файлов отклонено', r.status === 500 && /не больше 3/.test(r.j.error || ''));
  r = await call('POST', '/chat/send', { content: '', files: [{ name: 'a.jpg', kind: 'image', data: jpg }] }, A); check('вложение без текста принимается', r.status === 200, JSON.stringify(r).slice(0, 200));
  // отзыв устройства
  r = await call('POST', '/devices/revoke', { id: redvanId }, A); check('отзыв устройства', r.j.ok);
  r = await call('GET', '/chat', undefined, R); check('отозванное устройство больше не имеет доступа', r.status === 401);
  r = await call('POST', '/devices/revoke', { id: tables.ar_devices[0].id }, A); check('своё устройство отозвать нельзя', r.status === 400);
  // отзыв MCP-токена
  r = await call('POST', '/tokens/revoke', { id: tables.ar_tokens[1].id }, A); check('отзыв MCP-токена', r.j.ok);
  r = await call('POST', '/call', { tool: 'get_overview' }, { 'x-ar-token': MT }); check('отозванный MCP-токен не работает', r.status === 401);
  // ── архив ──
  r = await call('GET', '/archive'); check('архив без токена закрыт', r.status === 401);
  r = await call('GET', '/archive', undefined, A); check('архив пуст до первой копии', r.j.ok && r.j.months.length === 0, JSON.stringify(r.j));
  r = await call('POST', '/archive/now', {}, A);
  check('копия сохранена, тестовые объекты не попали', r.j.status === 'saved' && r.j.counts.objects === 1 && r.j.counts.cashbox === 3 && r.j.counts.stock === 4 && r.j.counts.stock_ok === true, JSON.stringify(r.j));
  const mon = r.j.month;
  r = await call('GET', '/archive', undefined, A);
  check('список месяцев без самих данных', r.j.months.length === 1 && r.j.months[0].month === mon && r.j.months[0].data === undefined && r.j.months[0].counts.cashbox === 3, JSON.stringify(r.j));
  r = await call('GET', '/archive/' + mon, undefined, A);
  check('копия месяца содержит объекты, кассу и склад', r.j.ok && r.j.data.objects.length === 1 && r.j.data.objects[0].id === 'o1' && r.j.data.cashbox.length === 3 && r.j.data.stock.length === 4, JSON.stringify(r.j).slice(0, 200));
  check('копия месяца содержит и коллекцию smeta (сметы, долги, обмены)', Array.isArray(r.j.data.smeta), JSON.stringify(Object.keys(r.j.data)));
  check('в копии нет sandbox-объекта', !JSON.stringify(r.j.data).includes('999999999'));
  r = await call('POST', '/archive/now', {}, A); check('повторное сохранение сразу не дублирует (пауза 5 минут)', r.j.status === 'fresh' && tables.ar_archive.length === 1, JSON.stringify(r.j));
  r = await call('GET', '/archive/2026-13x', undefined, A); check('неверный месяц отклонён', r.status === 400);
  r = await call('GET', '/archive/2020-01', undefined, A); check('нет копии: 404', r.status === 404);
  // склад не прочитался: прежняя копия склада сохраняется
  clock += 6 * 60_000; failStock = true;
  r = await call('POST', '/archive/now', {}, A);
  check('склад недоступен: копия обновилась, склад взят из прежней', r.j.status === 'saved' && r.j.counts.stock === 4 && r.j.counts.stock_ok === false, JSON.stringify(r.j));
  failStock = false;
  // пустое чтение не затирает хорошую копию
  clock += 6 * 60_000; const bak = { o: FS.objects, c: FS.cashbox, s: FS.stock }; FS.objects = []; FS.cashbox = []; FS.stock = [];
  r = await call('POST', '/archive/now', {}, A);
  check('пустое чтение не затирает копию', r.j.status === 'empty_skipped' && tables.ar_archive[0].counts.cashbox === 3, JSON.stringify(r.j));
  FS.objects = bak.o; FS.cashbox = bak.c; FS.stock = bak.s;
  // новый месяц: отдельная строка
  clock = Date.parse('2026-12-02T09:00:00Z');
  r = await call('POST', '/archive/now', {}, A);
  check('новый месяц: отдельная копия, старая цела', r.j.status === 'saved' && r.j.month === '2026-12' && tables.ar_archive.length === 2 && tables.ar_archive_data.length === 2, JSON.stringify(r.j));
  r = await call('GET', '/archive', undefined, A); check('месяцы идут от нового к старому', r.j.months[0].month === '2026-12' && r.j.months[1].month === mon, JSON.stringify(r.j.months.map((m: any) => m.month)));
  // ── кошельки ──
  {
    const data = { objects: [{ id: 'w1', transactions: [{ type: 'income', amount: 1200000, ts: 1, wallet: 'card_uzs' }, { type: 'expense', amount: 600000, usd: 50, rate: 12000, ts: 2, wallet: 'cash_usd' }, { type: 'info', ts: 3 }] }],
      cashbox: [{ type: 'overhead', amount: 100000, ts: 4 }, { type: 'contribution', amount: 1200000, usd: 100, rate: 12000, ts: 5, wallet: 'cash_usd' }, { type: 'draw', amount: 50000, ts: 6, wallet: 'card_uzs' }] };
    const sm = [{ kind: 'wstart', starts: { cash_uzs: 500000, cash_usd: 10 } }, { kind: 'exch', from: 'cash_uzs', to: 'cash_usd', give: 126000, get: 10 }, { kind: 'est', no: 1 }];
    const w = walletBalances(data as any, sm as any);
    check('кошельки: нал сум = старт − расход − обмен', w.cash_uzs === 500000 - 100000 - 126000, JSON.stringify(w));
    check('кошельки: карта сум = приход − забрал', w.card_uzs === 1200000 - 50000, JSON.stringify(w));
    check('кошельки: нал $ в долларах', w.cash_usd === 10 - 50 + 100 + 10, JSON.stringify(w));
    check('кошельки: без поля wallet считается наличкой сум, карта $ пуста', w.card_usd === 0, JSON.stringify(w));
  }
  // ── служебная запись: обмены, старт кошельков, прайс ──
  {
    const svc = { id: 'ar_service', service: 'ar', sandbox: true, exch: [{ id: 'x1', from: 'cash_usd', to: 'cash_uzs', give: 200, get: 2400000, ts: 5 }], starts: { cash_uzs: 100000 }, startsTs: 3, prices: [{ id: 'p1', material: 'Багет', unit: 'м', buy: 3300, cur: 'uzs' }] };
    const rows = svcRows(svc as any);
    const w = walletBalances({ objects: [], cashbox: [] } as any, rows as any);
    check('служебная запись: обмен $200 → сумы учтён', w.cash_usd === -200 && w.cash_uzs === 100000 + 2400000, JSON.stringify(w));
    check('служебная запись: прайс виден как price', rows.some((r: any) => r.kind === 'price' && r.material === 'Багет'), JSON.stringify(rows));
    check('без служебной записи пусто', svcRows(null).length === 0);
  }
  // ── v5.27: две кассы, закуп, расход со склада, «забрал себе» в счёт вложения, перенос на объект (как в приложении) ──
  {
    const MT = (await call('POST', '/tokens/create', { name: 'v527' }, A)).j.token;
    const o1 = FS.objects[0];
    o1.transactions.push({ id: 3, ts: T, type: 'income', amount: 1000000, desc: 'Расчёт', createdBy: 'aziz' });
    o1.transactions.push({ id: 4, ts: T, type: 'expense', amount: 50000, desc: 'Бензин (перенесён)', createdBy: 'aziz', movedFrom: 'c6' });
    o1.transactions.push({ id: 5, ts: T, type: 'expense', amount: 300000, desc: 'Со склада: Багет', cat: '📦 Материал (склад)', createdBy: 'redvan', fromStock: true, stockId: 'sW' });
    FS.cashbox.push({ id: 'c4', type: 'overhead', desc: 'Закуп: Багет', amount: 300000, partner: 'redvan', cat: '📦 Закуп материала', stockId: 'sA', buy: true, ts: T });
    FS.cashbox.push({ id: 'c5', type: 'draw', desc: 'Вернул вложение', amount: 100000, partner: 'aziz', vs: 'contrib', ts: T });
    FS.cashbox.push({ id: 'c6', type: 'overhead', desc: 'Бензин', amount: 50000, partner: 'aziz', ts: T, movedTo: 'o1' });
    FS.cashbox.push({ id: 'c7', type: 'overhead', desc: 'Списание со склада: Площадка', amount: 100000, partner: 'redvan', cat: '📦 Материал (склад)', fromStock: true, stockId: 'sX', ts: T });
    const r2 = await call('POST', '/call', { tool: 'get_overview', arguments: {} }, { 'x-ar-token': MT });
    const v = r2.j.result; if (!v) console.log('OVERVIEW', JSON.stringify(r2.j));
    // клиенты 2 000 000; расходы объекта 550 000 (из них со склада 300 000); общие 100 000; закуп 300 000; со склада без объекта 100 000; вложил 500 000; взял 800 000
    check('v5.27: прибыль 1 250 000', v.profit === 1250000, JSON.stringify(v));
    check('v5.27: вся касса 1 050 000, бюджет 100 000, основная 950 000', v.cash_total === 1050000 && v.purchase_budget === 100000 && v.main_cash === 950000, JSON.stringify(v));
    check('v5.27: Азиз должен получить 325 000, вернули вложений 100 000', v.partners.aziz.owed === 325000 && v.partners.aziz.contribution_returned === 100000 && v.partners.aziz.contribution_left_to_return === 400000, JSON.stringify(v.partners.aziz));
    check('v5.27: доли партнёров вместе = основная касса', v.partners.aziz.owed + v.partners.redvan.owed === v.main_cash, JSON.stringify(v.partners));
    check('v5.27: кошелёк налички = вся касса (склад деньги не двигает)', v.wallets.cash_uzs === 1050000, JSON.stringify(v.wallets));
    const lc = (await call('POST', '/call', { tool: 'list_cash', arguments: {} }, { 'x-ar-token': MT })).j.result;
    check('v5.27: перенесённая на объект запись в кассе не показывается', !lc.records.some((x: any) => x.key === 'c:c6') && lc.records.find((x: any) => x.key === 'c:c5').draw_from === 'contribution', JSON.stringify(lc.records.slice(0, 3)));
    let rr = await call('POST', '/call', { tool: 'propose_add_cash', arguments: { kind: 'draw', partner: 'aziz', amount: 100000, desc: 'забрал' } }, { 'x-ar-token': MT });
    check('v5.27: «забрал себе» без пометки отклонён с вопросом', !rr.j.ok && /draw_from/.test(rr.j.error), JSON.stringify(rr.j));
    rr = await call('POST', '/call', { tool: 'propose_add_cash', arguments: { kind: 'draw', partner: 'aziz', amount: 100000, desc: 'забрал', draw_from: 'contribution' } }, { 'x-ar-token': MT });
    check('v5.27: «забрал себе» в счёт вложения пишет vs: contrib', rr.j.ok && tables.ar_actions.at(-1).ops[0].rec.vs === 'contrib', JSON.stringify(tables.ar_actions.at(-1).ops));
    const lo = (await call('POST', '/call', { tool: 'list_objects', arguments: {} }, { 'x-ar-token': MT })).j.result;
    check('v5.27: у объекта есть дни и заработок в день', lo[0].days >= 1 && typeof lo[0].per_day === 'number', JSON.stringify(lo[0]));
  }
  console.log(fails ? 'CORE FAILED ' + fails : 'ALL CORE TESTS PASSED'); process.exit(fails ? 1 : 0);
})();
