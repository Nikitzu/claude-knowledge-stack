export async function decideCapture(opts: {
  flag?: boolean;
  claude: boolean;
  prior?: boolean;
  ask: (initial: boolean) => Promise<boolean>;
}): Promise<boolean> {
  if (!opts.claude) return false;
  if (opts.flag !== undefined) return opts.flag;
  return opts.ask(opts.prior ?? false);
}
