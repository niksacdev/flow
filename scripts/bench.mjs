import { related, search, tasks } from '../src/context.ts'
import { cpus } from 'node:os'
const corpus = Array.from({ length: 2000 }, (_, i) => ({
  id: 'p' + i,
  title: 'Entry ' + i,
  folder: 'Research',
  icon: 'file',
  body:
    '#group' +
    (i % 60) +
    ' #topic' +
    (i % 113) +
    '\n\n' +
    'Record the local details for the next walk. '.repeat(18) +
    '\n\nSee [[Entry ' +
    (i + 1) +
    ']].\n\n- [ ] Check trail ' +
    i,
}))
function bench(name, op, runs = 30) {
  const times = []
  for (let i = 0; i < runs; i++) {
    const start = performance.now()
    op(i)
    times.push(performance.now() - start)
  }
  times.sort((a, b) => a - b)
  console.log(
    name,
    'median',
    times[Math.floor(runs / 2)].toFixed(1),
    'ms, p95',
    times[Math.ceil(runs * 0.95) - 1].toFixed(1),
    'ms',
  )
}
console.log(process.platform, process.arch, cpus()[0].model, process.version)
bench('Cold task parse', () => corpus.flatMap(tasks), 1)
bench('Indexed title query', (i) => search(corpus, 'Entry ' + i))
bench('Related notes after edit', (i) =>
  related({ ...corpus[i], body: corpus[i].body + ' edit' }, corpus),
)
