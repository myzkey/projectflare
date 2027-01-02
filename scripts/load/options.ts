/** The value of `--name=value` on the command line of a load script. */
export function option(name: string): string | undefined {
  return process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
}

/** The same, or `fallback`; an error when there is neither. */
export function requiredOption(name: string, fallback?: string): string {
  const value = option(name) ?? fallback;
  if (value === undefined) throw new Error(`--${name} is required`);
  return value;
}
