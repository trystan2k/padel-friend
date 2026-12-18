// Phase vocabulary shared by the single-stack launcher (run-integration.mjs), the CI shard helpers
// and the local two-stack launcher. Kept apart from the launcher entry point so the modules the
// entry loads on demand never import the entry itself.
export const PHASES = ['parallel', 'serial'];

// Keep one JSON report per phase: `--outputFile.json=a.json` (or the two-argument form) becomes
// `a.parallel.json` / `a.serial.json`.
export function phaseArgs(args, phase) {
  const suffix = (file) => file.replace(/(\.json)?$/, `.${phase}$1`);
  return args.map((arg, index) => {
    if (arg.startsWith('--outputFile.json=')) return `--outputFile.json=${suffix(arg.slice(18))}`;
    if (args[index - 1] === '--outputFile.json' && !arg.startsWith('-')) return suffix(arg);
    return arg;
  });
}
