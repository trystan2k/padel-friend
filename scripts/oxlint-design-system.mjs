// Oxlint JS plugin that enforces the design-system rules a machine can check
// (.opencode/skills/design-system/SKILL.md). It runs inside `pnpm lint`; .oxlintrc.json sets the scope.
//
//   no-raw-style-value  token-backed StyleX properties (and inline `style`) use var(--token), not a
//                       literal. Free by design: 0, keywords, element sizes (width/height), opacity,
//                       z-index, motion, % spacing, env() insets, and `lineHeight: 1` (glyph boxes).
//   no-raw-control      native controls belong in src/components/ui; features and routes use those.
//                       Free by design: file and hidden inputs, and `render={<textarea />}`, which
//                       hands the element to a component that owns its behavior and style.
//
// `baseline` maps a file to the violations it had when the rule landed. More than that fails, and so
// does fewer: lower the number (or drop the entry) in the same change, so the debt only shrinks.
// A justified exception uses `// oxlint-disable-next-line design-system/<rule> -- <reason>`.

const SPACING = /^(gap|rowGap|columnGap|(padding|margin|scrollPadding|scrollMargin)[A-Za-z]*)$/;
const RADIUS = /^border[A-Za-z]*Radius$/;
const STROKE =
  /^(border[A-Za-z]*Width|outlineWidth|outlineOffset|outline|border(Top|Right|Bottom|Left|Block|Inline)?(Start|End)?)$/;
const TYPE = /^(fontFamily|fontSize|fontWeight|lineHeight|letterSpacing)$/;
const COLOR = /^(color|fill|stroke|[a-z][A-Za-z]*Color)$/;
const SHADOW = /^(boxShadow|textShadow)$/;
const PAINT = /^(background|backgroundImage)$/;
const GROUPS = [SPACING, RADIUS, STROKE, TYPE, COLOR, SHADOW, PAINT];

const KEYWORDS =
  /\b(inherit|initial|unset|revert|normal|none|auto|inset|transparent|currentcolor|canvas|canvastext|highlight|highlighttext|buttontext|buttonface|linktext|graytext)\b/gi;
const MATH = /\b(calc|min|max|clamp)\b/g;
const RAW_COLOR = /#[\da-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i;
const NUMBER = /(?<![\w.-])[-+]?(\d*\.?\d+)([a-z]+|%)?/gi;

const isTokenProperty = (name) => GROUPS.some((group) => group.test(name));

function hasRawNumber(text, { percentAllowed }) {
  const inMath = /\b(calc|min|max|clamp)\(/.test(text);
  for (const [, amount, unit] of text.matchAll(NUMBER)) {
    if (Number(amount) === 0) continue;
    if (!unit && inMath) continue; // calc() multiplier
    if (unit === '%' && percentAllowed) continue;
    return true;
  }
  return false;
}

function isRaw(property, value) {
  if (typeof value === 'number') return value !== 0 && !(property === 'lineHeight' && value === 1);
  if (typeof value !== 'string') return false;
  // A var() with a fallback keeps the fallback, which must itself be free of literals.
  const rest = value
    .replace(/var\(\s*--[\w-]+\s*\)/g, ' ')
    .replace(/env\(\s*[\w-]+\s*(,\s*0(px)?\s*)?\)/g, ' ');
  if (RAW_COLOR.test(rest)) return true;
  if (PAINT.test(property)) return false;
  if (hasRawNumber(rest, { percentAllowed: SPACING.test(property) })) return true;
  // These accept only a token or a keyword: 'bold', 'red' and 'Arial' are literals too.
  if (COLOR.test(property) || SHADOW.test(property) || /^font/.test(property))
    return /[a-z]/i.test(rest.replace(KEYWORDS, '').replace(MATH, ''));
  return false;
}

const keyName = (property) =>
  property.computed ? undefined : (property.key.name ?? String(property.key.value));

// Visits each literal reachable from a style value: conditions, arrays, ternaries, dynamic styles.
function visitValues(node, property, onRaw) {
  const visit = (child, name = property) => visitValues(child, name, onRaw);
  switch (node?.type) {
    case 'ObjectExpression':
      for (const entry of node.properties) {
        if (entry.type !== 'Property') continue;
        // Below a token property the keys are conditions (`default`, ':hover', '@media …').
        const name = keyName(entry);
        visit(entry.value, property ?? (name && isTokenProperty(name) ? name : undefined));
      }
      return;
    case 'ArrowFunctionExpression':
      visit(node.body);
      return;
    case 'ParenthesizedExpression':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
      visit(node.expression);
      return;
    case 'ConditionalExpression':
      visit(node.consequent);
      visit(node.alternate);
      return;
    case 'LogicalExpression':
      visit(node.left);
      visit(node.right);
      return;
    case 'ArrayExpression':
      for (const element of node.elements) visit(element);
      return;
    case 'CallExpression':
      if (node.callee.property?.name === 'firstThatWorks')
        for (const argument of node.arguments) visit(argument);
      return;
    case 'UnaryExpression':
      visit(node.argument);
      return;
    case 'Literal':
      if (property && isRaw(property, node.value)) onRaw(node, property);
      return;
    case 'TemplateLiteral': {
      const text = node.quasis.map((quasi) => quasi.value.cooked).join('var(--dynamic)');
      if (property && isRaw(property, text)) onRaw(node, property);
      return;
    }
    default:
  }
}

const schema = [
  {
    type: 'object',
    properties: { baseline: { type: 'object', additionalProperties: { type: 'integer' } } },
    additionalProperties: false
  }
];

// Collects a file's violations and compares their number with its baseline.
function withBaseline(context, visitors) {
  const found = [];
  const cwd = context.cwd.replaceAll('\\', '/');
  const file = context.filename.replaceAll('\\', '/').replace(`${cwd}/`, '');
  const allowed = context.options[0]?.baseline?.[file] ?? 0;
  return {
    ...visitors((node, message) => found.push({ node, message })),
    'Program:exit'(program) {
      if (found.length > allowed) {
        const note = allowed ? ` (${found.length} in this file, baseline ${allowed})` : '';
        for (const { node, message } of found) context.report({ node, message: message + note });
      } else if (found.length < allowed) {
        context.report({
          node: program,
          message: `Baseline is ${allowed} but only ${found.length} remain: update ${file} in .oxlintrc.json.`
        });
      }
    }
  };
}

const noRawStyleValue = {
  meta: { type: 'problem', schema },
  create: (context) =>
    withBaseline(context, (add) => {
      const onRaw = (node, property) =>
        add(node, `Raw value for \`${property}\`: use a design token, var(--…).`);
      return {
        CallExpression(node) {
          const { object, property } = node.callee;
          if (object?.name === 'stylex' && ['create', 'keyframes'].includes(property?.name))
            for (const argument of node.arguments) visitValues(argument, undefined, onRaw);
        },
        JSXAttribute(node) {
          if (node.name.name === 'style' && node.value?.type === 'JSXExpressionContainer')
            visitValues(node.value.expression, undefined, onRaw);
        }
      };
    })
};

const CONTROLS = new Set(['button', 'input', 'select', 'textarea', 'dialog']);

function isAllowedControl(node) {
  const container = node.parent?.parent;
  if (
    container?.type === 'JSXExpressionContainer' &&
    container.parent?.type === 'JSXAttribute' &&
    container.parent.name.name === 'render'
  )
    return true;
  const type = node.attributes.find((attribute) => attribute.name?.name === 'type');
  return node.name.name === 'input' && ['file', 'hidden'].includes(type?.value?.value);
}

const noRawControl = {
  meta: { type: 'problem', schema },
  create: (context) =>
    withBaseline(context, (add) => ({
      JSXOpeningElement(node) {
        if (CONTROLS.has(node.name.name) && !isAllowedControl(node))
          add(
            node,
            `Native <${node.name.name}>: use the shared component in src/components/ui, or add one there.`
          );
      }
    }))
};

export default {
  meta: { name: 'design-system' },
  rules: { 'no-raw-style-value': noRawStyleValue, 'no-raw-control': noRawControl }
};
