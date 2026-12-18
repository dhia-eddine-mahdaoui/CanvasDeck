// "Apply to source" / export review: line diffs, breaking-change warnings, readiness of the draft.

const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )

const ticks = (text) => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>')
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

function splitLines(text) {
  const s = String(text ?? '')
  if (!s) return []
  const lines = s.split(/\r?\n/)
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

// Above this many DP cells the middle section is shown as one replaced block.
const MAX_CELLS = 16_000_000

/** Line diff of two texts: [{type: 'same'|'add'|'del', text, a, b}] with 1-based line numbers. */
export function diffLines(a, b) {
  const A = splitLines(a)
  const B = splitLines(b)
  const out = []
  const same = (i, j) => out.push({ type: 'same', text: A[i], a: i + 1, b: j + 1 })
  const del = (i) => out.push({ type: 'del', text: A[i], a: i + 1, b: null })
  const add = (j) => out.push({ type: 'add', text: B[j], a: null, b: j + 1 })

  let start = 0
  while (start < A.length && start < B.length && A[start] === B[start]) start++
  let endA = A.length
  let endB = B.length
  while (endA > start && endB > start && A[endA - 1] === B[endB - 1]) {
    endA--
    endB--
  }
  for (let i = 0; i < start; i++) same(i, i)

  const n = endA - start
  const m = endB - start
  if (n && m && n * m <= MAX_CELLS) {
    // LCS lengths from the end, so a forward walk can pick the path directly.
    const W = m + 1
    const T = Math.min(n, m) < 65535 ? new Uint16Array((n + 1) * W) : new Uint32Array((n + 1) * W)
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        T[i * W + j] =
          A[start + i] === B[start + j] ? T[(i + 1) * W + j + 1] + 1 : Math.max(T[(i + 1) * W + j], T[i * W + j + 1])
      }
    }
    let i = 0
    let j = 0
    while (i < n && j < m) {
      if (A[start + i] === B[start + j]) {
        same(start + i, start + j)
        i++
        j++
      } else if (T[(i + 1) * W + j] >= T[i * W + j + 1]) del(start + i++)
      else add(start + j++)
    }
    while (i < n) del(start + i++)
    while (j < m) add(start + j++)
  } else {
    for (let i = start; i < endA; i++) del(i)
    for (let j = start; j < endB; j++) add(j)
  }

  for (let k = 0; k < A.length - endA; k++) same(endA + k, endB + k)
  return out
}

// ---------- view ----------

const CONTEXT = 3
const COLLAPSE_OVER = 6

function lineRow(d) {
  const sign = d.type === 'add' ? '+' : d.type === 'del' ? '−' : ' '
  return `<tr class="ap-line ap-${d.type}">
    <td class="ap-no">${d.a ?? ''}</td><td class="ap-no">${d.b ?? ''}</td>
    <td class="ap-sign" aria-hidden="true">${sign}</td><td class="ap-code">${esc(d.text) || ' '}</td>
  </tr>`
}

function diffTable(diff, fileIndex) {
  const rows = []
  let k = 0
  let fold = 0
  while (k < diff.length) {
    if (diff[k].type !== 'same') {
      rows.push(lineRow(diff[k++]))
      continue
    }
    let end = k
    while (end < diff.length && diff[end].type === 'same') end++
    const run = diff.slice(k, end)
    if (run.length > COLLAPSE_OVER) {
      const head = k === 0 ? 0 : CONTEXT
      const tail = end === diff.length ? 0 : CONTEXT
      const hidden = run.slice(head, run.length - tail)
      if (hidden.length > 1) {
        const id = `ap-f${fileIndex}-${fold++}`
        rows.push(...run.slice(0, head).map(lineRow))
        rows.push(`<tr class="ap-fold" data-ap-fold="${id}"><td colspan="4">
          <button type="button" class="ap-expand" data-ap-expand="${id}">${plural(hidden.length, 'unchanged line')}</button>
        </td></tr>`)
        rows.push(...hidden.map((d) => lineRow(d).replace('<tr ', `<tr hidden data-ap-hidden="${id}" `)))
        rows.push(...run.slice(run.length - tail).map(lineRow))
        k = end
        continue
      }
    }
    rows.push(...run.map(lineRow))
    k = end
  }
  return `<table class="ap-diff"><tbody>${rows.join('')}</tbody></table>`
}

function changesBlock(changes, mode) {
  const breaking = changes?.breaking || []
  const safe = changes?.safe || []
  let html = ''
  if (breaking.length)
    html += `<section class="ap-breaking" role="alert">
      <p class="ap-breaking-title"><span class="ap-mark" aria-hidden="true"></span>Breaking for existing content</p>
      <ul>${breaking.map((c) => `<li>${ticks(c.message)}</li>`).join('')}</ul>
      ${
        mode === 'apply'
          ? `<label class="ap-ack"><input type="checkbox" id="apAck" /> I understand pages using this component may lose content</label>`
          : ''
      }
    </section>`
  if (safe.length)
    html += `<details class="ap-safe"><summary>${plural(safe.length, 'safe change')}</summary>
      <ul>${safe.map((c) => `<li>${ticks(c.message)}</li>`).join('')}</ul>
    </details>`
  return html
}

function readinessLine(readiness) {
  if (!readiness) return ''
  const issues = readiness.issues || []
  const blockers = issues.filter((x) => x.severity === 'blocker')
  const warnings = issues.length - blockers.length
  if (readiness.status === 'hidden' || blockers.length)
    return `<section class="ap-ready ap-ready-hidden">
      <p><span class="ap-mark" aria-hidden="true"></span>Canvas will hide this component: ${plural(blockers.length, 'blocker')}</p>
      <ul>${blockers.map((x) => `<li>${ticks(x.message)}</li>`).join('')}</ul>
    </section>`
  return `<section class="ap-ready ${warnings ? 'ap-ready-warn' : 'ap-ready-ok'}">
    <p><span class="ap-mark" aria-hidden="true"></span>Canvas: ready${warnings ? `, ${plural(warnings, 'warning')}` : ''}</p>
  </section>`
}

/** HTML for the apply/export review modal body. */
export function applyView({ name, path, files = [], changes = null, readiness = null, mode = 'apply' } = {}) {
  const diffs = files.map((f) => ({ ...f, diff: diffLines(f.before, f.after), changed: (f.before ?? '') !== (f.after ?? '') }))
  const added = diffs.reduce((n, f) => n + f.diff.filter((d) => d.type === 'add').length, 0)
  const removed = diffs.reduce((n, f) => n + f.diff.filter((d) => d.type === 'del').length, 0)
  const changedCount = diffs.filter((f) => f.changed).length
  const needsAck = mode === 'apply' && (changes?.breaking || []).length > 0

  const title =
    mode === 'apply' ? `Apply changes to <code>${esc(path)}</code>` : `Export ${esc(name)}`
  const first = Math.max(0, diffs.findIndex((f) => f.changed))

  const tabs = diffs.length
    ? `<div class="ap-tabs" role="tablist">${diffs
        .map(
          (f, i) => `<button type="button" role="tab" class="ap-tab" data-ap-tab="${i}" aria-selected="${i === first}">
            ${esc(f.name)}${f.changed ? '<span class="ap-dot" aria-hidden="true"></span>' : ''}</button>`,
        )
        .join('')}</div>
      ${diffs
        .map(
          (f, i) => `<div class="ap-panel" role="tabpanel" data-ap-panel="${i}"${i === first ? '' : ' hidden'}>
            ${f.changed ? diffTable(f.diff, i) : '<p class="ap-nochange">No changes</p>'}
          </div>`,
        )
        .join('')}`
    : '<p class="ap-nochange">No files</p>'

  return `<div class="ap">
    <h2 class="ap-title">${title}</h2>
    <p class="ap-summary">${plural(changedCount, 'file')} changed, <span class="ap-plus">+${added}</span> <span class="ap-minus">−${removed}</span></p>
    ${changesBlock(changes, mode)}
    ${readinessLine(readiness)}
    ${tabs}
    ${mode === 'apply' ? '<p class="ap-note">The current files are copied to a backup folder first.</p>' : ''}
    <p class="ap-error" id="apError" role="alert" hidden></p>
    <div class="ap-buttons">
      <button type="button" class="ap-btn" id="cancel">Cancel</button>
      <button type="button" class="ap-btn ap-primary" id="apConfirm"${needsAck ? ' disabled' : ''}>${
        mode === 'apply' ? 'Apply and back up originals' : 'Export'
      }</button>
    </div>
  </div>`
}

/** Wire tabs, folds, acknowledgement and confirm. Returns a detach function. */
export function bindApply(root, { onConfirm } = {}) {
  const confirm = root.querySelector('#apConfirm')
  const ack = root.querySelector('#apAck')
  const error = root.querySelector('#apError')
  let busy = false

  const sync = () => {
    if (confirm) confirm.disabled = busy || (ack ? !ack.checked : false)
  }

  const onClick = async (e) => {
    const tab = e.target.closest('[data-ap-tab]')
    if (tab && root.contains(tab)) {
      const i = tab.dataset.apTab
      root.querySelectorAll('[data-ap-tab]').forEach((t) => t.setAttribute('aria-selected', String(t === tab)))
      root.querySelectorAll('[data-ap-panel]').forEach((p) => (p.hidden = p.dataset.apPanel !== i))
      return
    }
    const expand = e.target.closest('[data-ap-expand]')
    if (expand && root.contains(expand)) {
      const id = expand.dataset.apExpand
      root.querySelectorAll(`[data-ap-hidden="${id}"]`).forEach((r) => (r.hidden = false))
      root.querySelector(`[data-ap-fold="${id}"]`)?.remove()
      return
    }
    if (e.target.closest('#apConfirm') === confirm && confirm && !confirm.disabled) {
      busy = true
      sync()
      if (error) error.hidden = true
      try {
        await onConfirm?.()
      } catch (err) {
        if (error) {
          error.textContent = err?.message || String(err)
          error.hidden = false
        }
      } finally {
        busy = false
        if (confirm.isConnected) sync()
      }
    }
  }
  const onChange = (e) => {
    if (e.target === ack) sync()
  }

  root.addEventListener('click', onClick)
  root.addEventListener('change', onChange)
  sync()
  return () => {
    root.removeEventListener('click', onClick)
    root.removeEventListener('change', onChange)
  }
}
