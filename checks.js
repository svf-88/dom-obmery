// Т23. Источник порядка и операндов — ведомость проверок из проекта.
(() => {
  'use strict';
  const valid = value => /^-?\d+(?:[.,]\d+)?$/.test(value) &&
    Number.isFinite(Number(String(value).replace(',', '.')));
  const numeric = v => String(v).replace(',', '.');
  // Вычитаем в целых долях мм, чтобы 0,3 − 0,2 − 0,1 было ровно нулём.
  function subtract(values) {
    const parts = values.map(v => numeric(v).split('.'));
    const digits = Math.max(...parts.map(([, f = '']) => f.length));
    const ints = parts.map(([i, f = '']) => BigInt(i + f.padEnd(digits, '0')));
    const result = ints.reduce((a, b) => a - b);
    return Number(result + 'e-' + digits);
  }
  const signed = n => n == null ? '' : (n > 0 ? '+' : '') + String(n).replace('.', ',');
  function checks(project, visit) {
    const get = id => visit.records[id] || {};
    function test(kind, ids, center = false) {
      const entries = ids.map(get);
      const missing = ids.filter(id => !valid(get(id).value) ||
        ['Пропуск', 'Нет доступа'].includes(get(id).status));
      const section = ids.length === 4 || (ids.length === 2 && /-[234]$/.test(ids[0]));
      const surfaces = entries.map(e => (e.surface || visit.meta.surface || '').trim().toLowerCase());
      let state, diff = null;
      if (entries.some(e => e.status === 'Неприменимо')) state = 'Проверить исключение';
      else if (missing.length) state = 'Нет исходных данных';
      else if (section && entries.some(e => !valid(e.section) ||
        subtract([e.section, entries[0].section]) !== 0)) state = 'Сверить высоту сечения';
      else if (center && (!surfaces[0] || new Set(surfaces).size !== 1))
        state = 'Несопоставимо · проверьте общую базу и поверхности';
      else {
        diff = subtract(entries.map(e => e.value));
        state = diff === 0 ? 'Арифметика совпала' : 'Сверить на объекте';
      }
      return { kind, ids, diff, state, ok: diff === 0, missing, center };
    }
    const rows = project.formulas.map(([kind, formula]) => test(kind, formula.split(/\s*−\s*/)));
    for (const { id } of project.extra) {
      if (!/^[1-8]-[^-]+-6-01$/.test(id)) continue;
      rows.push(test('Высота посередине от R', ['03', '02', '01'].map(n => id.slice(0, -2) + n), true));
    }
    return rows;
  }

  const join = parts => parts.filter(Boolean).join(' · ');
  const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  function csv(rows) {
    return '\uFEFF' + rows.map(row => row.map(value => {
      let s = String(value ?? '');
      // Текстовые поля с формулой остаются текстом при открытии таблицы.
      if (/^\s*[=+@-]/.test(s) && !valid(s.replace(/^\+/, ''))) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    }).join(';')).join('\r\n') + '\r\n';
  }
  function reports(project, visit, tasks, issues) {
    const { meta, records } = visit;
    const byId = new Map(tasks.map(t => [t.id, t]));
    const baseIds = new Set(project.base.map(t => t.id));
    const extras = tasks.filter(t => !baseIds.has(t.id));
    const checksList = checks(project, visit);
    const details = t => {
      const r = records[t.id] || {};
      const diff = t.unit === 'мм' && valid(r.value) && valid(r.repeat) ?
        Math.abs(subtract([r.value, r.repeat])) : '';
      const task = byId.get(t.id) || t;
      const note = join([...new Set([task.note, r.note, r.reason, task.hidden])]);
      return [r.date || meta.date, r.author || meta.author, r.device || meta.device,
        r.surface || meta.surface, r.from, r.to, r.section, r.value, r.repeat, diff,
        (r.photos || []).join(' | '), r.status || (task.hidden ? 'Исключение на проверку' : ''), r.reviewer, note];
    };
    const base = project.base.map(t =>
      [t.id, t.room, t.base, t.title, t.unit, t.photo, t.control, ...details(t)]);
    const extra = extras.map(t => [t.id, t.parent, t.base, t.condition, t.title, t.unit,
      t.room, t.hidden, ...details(t)]);
    const formulas = checksList.map(c =>
      [c.kind, c.ids.join(' − '), signed(c.diff), c.state, c.missing.join(', ')]);
    const outstanding = new Map(issues.map(({ id, reason }) => [id, reason]));
    const repeat = [];
    for (const t of tasks) {
      const r = records[t.id] || {};
      if (/нет доступа/i.test(t.hidden)) repeat.push([t.room,t.id,t.title,'Нет доступа',t.hidden]);
      if (t.hidden || r.status === 'Неприменимо') continue;
      const skipped = ['Пропуск', 'Нет доступа'].includes(r.status);
      const absent = t.photoOnly ? !r.photos?.length :
        t.unit === 'мм' ? !valid(r.value) || !valid(r.repeat) : !String(r.value ?? '').trim();
      if (skipped || (outstanding.has(t.id) && (absent || (t.photo && !r.photos?.length))))
        repeat.push([t.room, t.id, t.title, skipped ? r.status : 'Доснять', r.reason || outstanding.get(t.id)]);
    }
    const problems = issues.map(({ id, reason }) => [byId.get(id)?.room, id, reason]);
    for (const c of checksList) if (!c.ok && !c.missing.length)
      problems.push([c.ids[0][0], c.ids.join(' − '), join([c.state, c.diff == null ? '' : signed(c.diff) + ' мм'])]);
    for (const t of tasks) {
      const r = records[t.id];
      if (t.unit !== 'мм' || !valid(r?.value) || !valid(r.repeat)) continue;
      const delta = subtract([r.value, r.repeat]);
      if (delta !== 0) problems.push([t.room, t.id, join(['Замер − повтор', signed(delta) + ' мм', r.note])]);
    }
    const files = {
      'Для-выезда.csv': csv([project.header, ...base]),
      'Уточнения.csv': csv([['ID', 'Родитель', 'База', 'Условие', 'Поле', 'Единицы', '№ И01',
        'Причина скрытия', ...project.header.slice(7)], ...extra]),
      'Результат-сверки.csv': csv([['Вид', 'Формула', 'Разность_мм', 'Состояние', 'Пропуски'], ...formulas]),
      'Расхождения.csv': csv([['№ И01', 'ID', 'Проверить'], ...problems]),
      'Повторный-выезд.csv': csv([['№ И01', 'ID', 'Что снять', 'Статус', 'Причина'], ...repeat])
    };
    const table = (heads, rows) => rows.length ? '<table><thead><tr>' +
      heads.map(h => '<th>' + escape(h) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(row => '<tr>' + row.map(cell => '<td>' + escape(cell) + '</td>').join('') +
        '</tr>').join('') + '</tbody></table>' : '<p>Нет записей</p>';
    let html = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>ДОМ · Обмеры · Т23</title><style>
body{font:15px/1.45 system-ui,sans-serif;color:#142d34;margin:4% auto;max-width:980px;padding:0 12px}
h1,h2{break-after:avoid}h2{border-top:2px solid #197569;padding-top:.45em}
table{border-collapse:collapse;width:100%;font-size:.87em}th,td{text-align:left;padding:.4em;border:1px solid #aebebe;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}
th{background:#edf5f3}tr{break-inside:avoid}@media print{body{font-size:10pt;margin:0;padding:0}@page{margin:12mm}}
</style><h1>ДОМ · Обмеры / Т23</h1><p>${escape(join([meta.date, meta.author, meta.device, meta.surface]))}</p>
<p>Полевая ведомость. Базовых позиций ${base.length}. Уточнений ${extras.length}.
Арифметика совпала в ${checksList.filter(c => !c.center && c.ok).length} из ${project.formulas.length} базовых сверок.
Дополнительно проверяются высоты в середине проёмов.</p>
<p>Для приёмки специалисту проверить репер R, обратный ход, П15, связи с 5A, 5B и 5C,
диагонали, совпадение поверхностей и сечений, исключения и фотографии. Допуски не назначены.</p>
<h2>Повторный выезд</h2>${table(['№', 'ID', 'Задание', 'Статус', 'Причина'], repeat)}
<h2>Открытые вопросы и расхождения</h2>${table(['№', 'ID', 'Проверить'], problems)}
<h2>Сверка размеров</h2>${table(['Вид', 'Формула', 'Δ мм', 'Состояние', 'Пропуски'], formulas)}`;
    for (let room = 1; room <= 8; room++) {
      const measured = tasks.filter(t => +t.room === room && records[t.id]).map(t => {
        const r = records[t.id];
        return [t.id, t.title, [r.value, r.repeat].filter(v => v !== '' && v != null).join(' / '),
          t.unit, join([r.status, r.reviewer]), join([details(t).at(-1), ...(r.photos || [])])];
      });
      if (measured.length) html += '<h2>№ ' + room + ' · записи</h2>' +
        table(['ID', 'Что снять', 'Факт / повтор', 'Ед.', 'Проверка', 'Пояснение и фото'], measured);
    }
    files['Отчёт.html'] = html + '</html>';
    return files;
  }
  Object.assign(window, { checks, reports });
})();

