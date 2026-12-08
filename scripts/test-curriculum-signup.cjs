const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, imports = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    name => imports[name] ?? require(name), module, module.exports,
  );
  return module.exports;
}

const data = load('lib/data/curriculum-data.ts');
const { getSignupSelection } = load('lib/curriculum-signup.ts', {
  '@/lib/data/curriculum-data': data,
});

// Exercise the component's actual event handlers with a small hook harness.
function dialogHarness(curriculumId) {
  const states = [];
  let cursor = 0;
  let destination;
  const { CurriculumSignupDialog } = load('components/curriculum-signup-dialog.tsx', {
    react: { useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = value; }];
    } },
    'next/navigation': { useRouter: () => ({ push: url => { destination = url; } }) },
    '@/components/ui/dialog': Object.fromEntries(
      ['Dialog', 'DialogContent', 'DialogDescription', 'DialogHeader', 'DialogTitle', 'DialogTrigger'].map(name => [name, name]),
    ),
    '@/components/ui/button': { Button: 'Button' },
    '@/lib/data/curriculum-data': data,
    '@/lib/contexts/language-context': { useLanguage: () => ({ language: 'ar' }) },
  });
  function render() {
    cursor = 0;
    return CurriculumSignupDialog({ curriculumId, children: 'Start' });
  }
  function nodes(element) {
    if (!element || typeof element !== 'object') return [];
    const children = [element.props?.children].flat(Infinity);
    return [element, ...children.flatMap(nodes)];
  }
  return {
    open() { render().props.onOpenChange(true); },
    choose(id) {
      const node = nodes(render()).find(item => item.type === 'button' && item.key === id);
      assert.ok(node, `Expected option ${id}`);
      node.props.onClick();
    },
    back() {
      const node = nodes(render()).find(item => item.type === 'Button' && item.props.variant === 'ghost');
      assert.ok(node, 'Expected a back button');
      node.props.onClick();
    },
    options() { return nodes(render()).filter(item => item.type === 'button').map(item => item.key); },
    destination: () => destination,
  };
}

test('every configured grade can be selected and carried into signup', () => {
  for (const curriculum of data.CURRICULA) {
    for (const grade of curriculum.grades) {
      const dialog = dialogHarness(curriculum.id);
      dialog.open();
      assert.deepEqual(dialog.options(), curriculum.levels.map(level => level.id));
      dialog.choose(grade.level);
      if (curriculum.id === 'egyptian') dialog.choose('evening');
      if (curriculum.languages.some(track => track.level === grade.level)) dialog.choose(grade.language);
      dialog.choose(grade.id);
      const url = new URL(dialog.destination(), 'http://localhost');
      assert.equal(url.pathname, '/sign-up');
      assert.deepEqual(getSignupSelection(url.searchParams), {
        curriculum: curriculum.id,
        curriculumType: curriculum.id === 'egyptian' ? 'evening' : null,
        level: grade.level,
        language: grade.language,
        grade: grade.id,
      });
    }
  }
});

test('back navigation and reopening clear dependent selections', () => {
  const dialog = dialogHarness('egyptian');
  dialog.open();
  dialog.choose('primary');
  dialog.choose('morning');
  dialog.choose('languages');
  assert.ok(dialog.options().includes('p1_languages'));
  assert.ok(!dialog.options().includes('p1_arabic'));
  dialog.back();
  assert.deepEqual(dialog.options(), ['arabic', 'languages']);
  dialog.back();
  assert.deepEqual(dialog.options(), ['morning', 'evening']);
  dialog.back();
  dialog.choose('secondary');
  dialog.choose('evening');
  assert.ok(dialog.options().includes('sec1_general'));
  assert.ok(!dialog.options().includes('p1_languages'));
  dialog.open();
  assert.deepEqual(dialog.options(), ['kg', 'primary', 'preparatory', 'secondary']);
});

test('signup rejects unknown and mismatched URL selections', () => {
  for (const query of [
    'curriculum=unknown&level=secondary&grade=sec1_general',
    'curriculum=saudi&level=secondary&grade=sec1_general',
    'curriculum=egyptian&level=kg&grade=sec1_general',
  ]) assert.equal(getSignupSelection(new URLSearchParams(query)).grade, null);
  assert.equal(getSignupSelection(new URLSearchParams('curriculum=egyptian&curriculumType=invalid')).curriculumType, null);
  assert.equal(getSignupSelection(new URLSearchParams('curriculum=egyptian&level=primary&grade=p1_arabic&language=languages')).language, 'arabic');
  assert.equal(getSignupSelection(new URLSearchParams()).curriculum, null);
});
