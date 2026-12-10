// Сборка сайта QA-тренажёра из базы знаний D:\Project\doc
// Читает markdown-файлы doc, рендерит в HTML (marked), извлекает флешкарточки (03)
// и задания (04), подставляет данные в шаблон tools/template.html -> index.html
//
// Запуск:  node tools/build.js
// Опции:   --doc <путь>  --out <путь>  --template <путь>

const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

marked.setOptions({ gfm: true });

// --- разбор аргументов ---
const args = process.argv.slice(2);
function arg(name, def) {
  const i = args.indexOf('--' + name);
  return i !== -1 && args[i + 1] ? args[i + 1] : def;
}
const ROOT = path.resolve(__dirname, '..');
const DOC = arg('doc', 'D:\\Project\\doc');
const OUT = arg('out', path.join(ROOT, 'index.html'));
const TEMPLATE = arg('template', path.join(ROOT, 'tools', 'template.html'));

function readMd(file) {
  return fs.readFileSync(path.join(DOC, file), 'utf8');
}

// Добавляет id к h2/h3 и собирает оглавление (id по индексу — безопасный слаг)
function withHeadingIds(html) {
  const toc = [];
  let n = 0;
  const out = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (m, lvl, inner) => {
    const id = 'h-' + (n++);
    const text = inner.replace(/<[^>]+>/g, '').trim();
    toc.push({ level: Number(lvl), text, id });
    return `<h${lvl} id="${id}">${inner}</h${lvl}>`;
  });
  return { html: out, toc };
}

// --- секции для чтения (01, 02, 03, istochniki) ---
function buildSections() {
  const files = [
    { id: '01', title: 'Теория тестирования', file: '01-teoriya-testirovaniya.md' },
    { id: '02', title: 'Автоматизация на Java', file: '02-avtomatizaciya-na-java.md' },
    { id: '03', title: 'Вопросы на собеседованиях', file: '03-voprosy-sobesedovaniya.md' },
    { id: 'istochniki', title: 'Источники', file: 'istochniki.md' },
  ];
  return files.map(f => {
    const { html, toc } = withHeadingIds(marked.parse(readMd(f.file)));
    return { id: f.id, title: f.title, html, toc };
  });
}

// --- флешкарточки из 03 (блоки A/B/C + блиц D) ---
function parseCards() {
  const lines = readMd('03-voprosy-sobesedovaniya.md').split(/\r?\n/);
  const cards = [];
  const blitz = [];
  let block = null, blockTitle = null, cur = null;

  for (const ln of lines) {
    const blockM = ln.match(/^## Блок ([A-D])\.\s*(.+)$/);
    if (blockM) { block = blockM[1]; blockTitle = blockM[2].trim(); cur = null; continue; }
    if (/^## /.test(ln) && !blockM) { block = null; cur = null; continue; }

    const cardM = ln.match(/^### ([A-D]\d+)\.\s*(.+)$/);
    if (cardM && /^[ABC]/.test(cardM[1])) {
      cur = { id: cardM[1], block, blockTitle, q: cardM[2].trim(), answer: [] };
      cards.push(cur);
      continue;
    }
    if (cur) {
      if (ln.trim() !== '') cur.answer.push(ln);
    } else if (block === 'D') {
      const b = ln.match(/^-\s*\*\*(.+?)\*\*\s*[—–-]\s*(.+)$/);
      if (b) blitz.push({ term: b[1].trim(), def: b[2].trim() });
    }
  }
  cards.forEach(c => { c.a = marked.parse(c.answer.join('\n')).trim(); });
  return { cards, blitz, blocks: [
    { id: 'A', title: 'Теория тестирования' },
    { id: 'B', title: 'Java-автоматизация' },
    { id: 'C', title: 'Поведенческие вопросы' },
    { id: 'D', title: 'Блиц-глоссарий' },
  ] };
}

// --- задания из 04 (условие / решение) ---
function parseTasks() {
  const src = readMd('04-zadaniya-sobesedovaniya.md');
  const parts = src.split(/^## (?=Задание \d+\.)/m);
  const tasks = [];
  for (let i = 1; i < parts.length; i++) {
    const chunk = parts[i];
    const titleM = chunk.match(/^Задание (\d+)\.\s*(.+)$/);
    const title = titleM ? `Задание ${titleM[1]}. ${titleM[2].trim()}` : chunk.split('\n')[0];
    // Условие = всё после заголовка до первого маркера решения/тестов/разбора
    const bodyStart = chunk.indexOf('\n');
    const body = chunk.slice(bodyStart + 1);
    const splitM = body.match(/\*\*(Решение|Тесты|Разбор)/);
    let conditionRaw, solutionRaw = '';
    if (splitM) {
      conditionRaw = body.slice(0, splitM.index);
      solutionRaw = body.slice(splitM.index);
    } else {
      conditionRaw = body;
    }
    const conditionHtml = marked.parse(conditionRaw).trim();
    const solutionHtml = solutionRaw ? marked.parse(solutionRaw).trim() : '';
    tasks.push({ id: 'task-' + (titleM ? titleM[1] : i), title, conditionHtml, solutionHtml });
  }
  return tasks;
}

// --- памятки из 05 (краткий конспект по темам) ---
function parsePamyatki() {
  const src = readMd('05-pamyatki.md');
  const parts = src.split(/^##\s+/m);
  const topics = [];
  for (let i = 1; i < parts.length; i++) {
    const chunk = parts[i];
    const nl = chunk.indexOf('\n');
    const title = (nl === -1 ? chunk : chunk.slice(0, nl)).trim();
    const body = nl === -1 ? '' : chunk.slice(nl + 1);
    topics.push({ id: 'pam-' + i, title, html: marked.parse(body).trim() });
  }
  return topics;
}

// --- сборка ---
function main() {
  const sections = buildSections();
  const { cards, blitz, blocks } = parseCards();
  const tasks = parseTasks();
  const pamyatki = parsePamyatki();

  const DATA = { sections, cards, blitz, blocks, tasks, pamyatki };
  // Экранируем '<' как \u003c, чтобы literal '</script>' внутри JSON не закрыл <script>.
  const json = JSON.stringify(DATA).replace(/</g, '\\u003c');

  const template = fs.readFileSync(TEMPLATE, 'utf8');
  if (!template.includes('/*__DATA__*/')) {
    throw new Error('В шаблоне нет маркера /*__DATA__*/');
  }
  // Функция-replace: '$' в json не интерпретируется как спецпоследовательности.
  const out = template.replace('/*__DATA__*/', () => json);

  fs.writeFileSync(OUT, out, 'utf8');

  console.log('Сборка завершена.');
  console.log('  секций (чтение):', sections.length);
  console.log('  карточек (A/B/C):', cards.length);
  console.log('  блиц-пар:', blitz.length);
  console.log('  заданий:', tasks.length);
  console.log('  памяток (тем):', pamyatki.length);
  console.log('  размер index.html:', (out.length / 1024).toFixed(1), 'КБ');
  console.log('  ->', OUT);
}

main();