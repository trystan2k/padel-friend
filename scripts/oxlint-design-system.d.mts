import type { Rule } from 'oxlint/plugins-dev';

declare const plugin: {
  meta: { name: string };
  rules: { 'no-raw-style-value': Rule; 'no-raw-control': Rule };
};
export default plugin;
