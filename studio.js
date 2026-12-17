const get = id => document.getElementById(id);
const {props, template, css} = component;
const render = Twig.twig({data:template, rethrow:true});
const en = Object.fromEntries(Object.entries(props.properties).map(([key, spec]) => [key, spec.examples[0]]));
const original = {en, ar:{...en, headline:'صوت النهر الجليدي عند الفجر'}};
const drafts = structuredClone(original);
const locale = get('locale');
const width = get('width');
const fields = {};
for (const [key, spec] of Object.entries(props.properties)) {
  const label = document.createElement('label');
  const input = fields[key] = document.createElement('input');
  input.id = key;
  input.dir = 'auto';
  input.required = props.required.includes(key);
  label.append(spec.title + (input.required ? ' *' : ''), input);
  get('fields').append(label);
  input.oninput = () => {
    drafts[locale.value][key] = input.value.trim();
    update();
  };
}

function preview(id, data) {
  const frame = get(id);
  const lang = locale.value;
  frame.style.width = width.value + 'px';
  frame.onload = () => {
    const doc = frame.contentDocument;
    doc.addEventListener('click', e => e.preventDefault());
    frame.style.height = Math.ceil(doc.body.getBoundingClientRect().height) + 'px';
  };
  frame.srcdoc = `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
    <style>body{margin:0;padding:16px}${css}</style><body>${render.render(data)}</body></html>`;
}

function update() {
  const draft = drafts[locale.value];
  const validPath = /^\/(?![\/\\])[^\s\\]*$/.test(draft.destination);
  const error = !draft.headline ? 'Enter an episode headline.' :
    !validPath ? 'Use a local episode path starting with /.' : '';
  fields.headline.setAttribute('aria-invalid', String(!draft.headline));
  fields.destination.setAttribute('aria-invalid', String(!validPath));
  get('message').textContent = error;
  get('after').hidden = Boolean(error);
  if (!error) preview('after', draft);
}

function refresh() {
  document.querySelector('.pair').classList.toggle('wide', width.value === '1440');
  for (const [key, input] of Object.entries(fields)) input.value = drafts[locale.value][key];
  preview('before', original[locale.value]);
  update();
}
get('reset').onclick = () => {
  drafts[locale.value] = {...original[locale.value]};
  refresh();
};
locale.onchange = width.onchange = refresh;
refresh();
