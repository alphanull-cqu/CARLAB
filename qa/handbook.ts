import { marked } from 'marked'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tasks } from '../src/track'
import { instructions, criteria, variants, reflection, access, api, library, hardware } from '../src/programs'

const target = '教学资料/'
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const id = (i: number) => String(i + 1).padStart(2, '0')
const tasksText = tasks
  .map(
    (n, i) => `## ${id(i)}　${n}

${instructions[i]}

- **可用输入**　${access(i)}
- **工况**　${variants[i].join(' / ')}
- **验收条件**　${criteria[i]}
- **复盘问题**　${reflection[i]}
`,
  )
  .join('\n')
writeFileSync(
  target + '01-学生任务单.md',
  '# CARLAB 3.2 · 实训任务单\n\n每项任务提交自己的完整程序、运行报告和一次关键决策的证据。记录你读到的数据、做出判断的语句、发出的指令和车辆实际响应。代码行数不计分。\n\n' +
    tasksText,
)

const source = readFileSync('docs/guide.md', 'utf8').trim()
const chapters = source.split(/^## /m)
const intro = chapters.shift()!.split('\n').slice(1).join('\n').trim()
const items = chapters.map((block) => {
  const [header, ...body] = block.trim().split('\n')
  const [num, ...rest] = header.split(' ')
  return { num, title: rest.join(' '), html: marked.parse(body.join('\n'), { async: false }) }
})
items.push({
  num: '11',
  title: 'Python 接口速查',
  html: `<p>${escape(library)}</p>
  <p>下列代码片段各自演示一次调用。设备权限由任务决定，未开放的读取会触发 PermissionError。每次运行创建一个 Car 实例。需要时从 carlab 导入 Car、plot、show_image。</p>
  <p>单轮计算超时会结束程序。执行跟踪按周期记录最多 512 个不同执行行与 12 个局部量摘要。图像缓存上限为 80 MiB 或 900 帧，较早帧保留数值和调用信息。查看「帧记录」时可用「导出帧」保存需要的调试数据。</p>
  <label class="search" hidden>查接口 <input id="query" type="search" placeholder="输入相机、雷达、drive 或其他关键词" autocomplete="off"><output id="matches" aria-live="polite"></output></label>
  <div class="api">${api.map(([group, sig, info, example, d]) => `<article><small>${group}${d ? '　/　需要' + hardware[d] + '权限' : ''}</small><h3>${escape(sig)}</h3><p>${escape(info)}</p><pre><code>${escape(example)}</code></pre></article>`).join('')}</div>`,
})
items.push({
  num: '12',
  title: '十一项任务验收条件',
  html:
    `<p>正式计时的项目按第 05 节的规则验收。调试时可以单独选择工况。每项练习后，保留能解释一次决策的原始数据、程序行、控制指令与车辆响应。</p>` +
    tasks
      .map(
        (t, i) =>
          `<article id="task-${id(i)}"><small>任务 ${id(i)}　/　${escape(variants[i].join(' · '))}</small><h3>${escape(t)}</h3><p>${escape(instructions[i])}</p><p><strong>可用输入　</strong>${escape(access(i))}</p><p><strong>验收条件　</strong>${escape(criteria[i])}</p><p><strong>复盘　</strong>${escape(reflection[i])}</p></article>`,
      )
      .join(''),
})
const contents = items
  .map(({ num, title }) => `<a href="#s${num}"><span>${num}</span>${escape(title)}</a>`)
  .join('\n')
const main = items
  .map(
    ({ num, title, html }) =>
      `<section id="s${num}"><h2><span>${num}</span>${escape(title)}</h2>\n${html}</section>`,
  )
  .join('\n')
const template = readFileSync('qa/guide.html', 'utf8')
const page = template
  .replace('<!--toc-->', () => contents)
  .replace('<!--intro-->', () => marked.parse(intro, { async: false }))
  .replace('<!--body-->', () => main)
  .replaceAll(
    /<p><img src="(images\/[\w-]+\.jpg)" alt="([^"]*)"><\/p>/g,
    '<figure><img src="$1" alt="$2" loading="lazy"><figcaption>$2</figcaption></figure>',
  )
  .replaceAll('<table>', '<div class="table"><table>')
  .replaceAll('</table>', '</table></div>')
for (const [, src] of page.matchAll(/<img src="([^"]+)"/g)) readFileSync('docs/' + src)
writeFileSync('docs/index.html', page)

// A single file remains readable when sent to a classroom without the images folder.
mkdirSync('release', { recursive: true })
const offline = page.replace(
  /src="(images\/[\w-]+\.jpg)"/g,
  (_, path) => 'src="data:image/jpeg;base64,' + readFileSync('docs/' + path).toString('base64') + '"',
)
writeFileSync('release/CARLAB-3.2-Manual.html', offline)
