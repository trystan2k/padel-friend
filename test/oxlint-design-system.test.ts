import { RuleTester } from 'oxlint/plugins-dev';
import { describe, it } from 'vitest';
import plugin from '../scripts/oxlint-design-system.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  cwd: '/repo',
  languageOptions: { parserOptions: { lang: 'tsx' } }
});

const styles = (declaration: string) => `stylex.create({ root: { ${declaration} } });`;
const validStyle = (name: string, declaration: string) => ({ name, code: styles(declaration) });
const invalidStyle = (name: string, declaration: string, errors = 1) => ({
  name,
  code: styles(declaration),
  errors
});

tester.run('no-raw-style-value', plugin.rules['no-raw-style-value'], {
  valid: [
    validStyle('tokens', "gap: 'var(--space-16)', color: 'var(--color-text)'"),
    validStyle('zero and keywords', "margin: 0, padding: '0', color: 'inherit', boxShadow: 'none'"),
    validStyle('auto and percentage spacing', "marginInline: 'auto', paddingBlockEnd: '50%'"),
    validStyle('math over tokens', "padding: 'calc(-1 * var(--space-8))'"),
    validStyle(
      'safe area',
      "paddingBottom: 'max(var(--space-32), env(safe-area-inset-bottom, 0px))'"
    ),
    validStyle(
      'ring built from tokens',
      "boxShadow: 'inset 0 0 0 var(--border-width-sm) var(--color-muted)'"
    ),
    validStyle('glyph box line height', 'lineHeight: 1'),
    validStyle(
      'element size, opacity and motion',
      "height: '44px', opacity: 0.9, transition: 'color 150ms ease'"
    ),
    { name: 'other calls', code: "chart.create({ root: { gap: '16px' } });" },
    { name: 'data-driven size', code: '<div style={{ width: `${percent}%` }} />;' }
  ],
  invalid: [
    invalidStyle('pixels', "gap: '16px'"),
    invalidStyle('unitless number', 'paddingInline: 12'),
    invalidStyle('negative number', 'marginTop: -4'),
    invalidStyle('one raw side', "padding: 'var(--space-8) 12px'"),
    invalidStyle('raw operand in math', "padding: 'calc(var(--space-8) + 3px)'"),
    invalidStyle('raw fallback', "gap: 'var(--space-16, 16px)'"),
    invalidStyle(
      'hex, function and named colors',
      "color: '#fff', fill: 'rgb(0 0 0 / 50%)', backgroundColor: 'red'",
      3
    ),
    invalidStyle(
      'color in a gradient',
      "backgroundImage: 'linear-gradient(#fff, var(--color-bg))'"
    ),
    invalidStyle(
      'type',
      "fontSize: '1rem', fontWeight: 'bold', fontFamily: 'Arial', lineHeight: 1.2",
      4
    ),
    invalidStyle('radius', "borderRadius: '50%'"),
    invalidStyle('border shorthand', "border: '1px solid var(--color-line)'"),
    invalidStyle('conditions', "color: { default: 'var(--color-text)', ':hover': '#000' }"),
    {
      name: 'dynamic style',
      code: "stylex.create({ root: (on) => ({ gap: on ? '4px' : 0 }) });",
      errors: 1
    },
    { name: 'inline style', code: "<div style={{ padding: '8px' }} />;", errors: 1 }
  ]
});

const legacy = { filename: '/repo/src/features/legacy.tsx' };
const options = [{ baseline: { 'src/features/legacy.tsx': 1 } }];

tester.run('no-raw-control', plugin.rules['no-raw-control'], {
  valid: [
    { name: 'shared components', code: '<><Button /><TextField label="x" /></>;' },
    { name: 'file and hidden inputs', code: '<><input type="file" /><input type="hidden" /></>;' },
    {
      name: 'element handed to a component',
      code: '<TextField render={<textarea rows={3} />} />;'
    },
    { ...legacy, name: 'within the baseline', code: '<select />;', options }
  ],
  invalid: [
    {
      name: 'native controls',
      code: '<><button /><select /><textarea /><dialog /></>;',
      errors: 4
    },
    {
      name: 'text and checkbox inputs',
      code: '<><input /><input type="checkbox" /></>;',
      errors: 2
    },
    {
      name: 'control inside a render function',
      code: '<List render={() => <button />} />;',
      errors: 1
    },
    {
      ...legacy,
      name: 'above the baseline',
      code: '<><select /><select /></>;',
      options,
      errors: 2
    },
    { ...legacy, name: 'stale baseline', code: '<Select />;', options, errors: 1 }
  ]
});
