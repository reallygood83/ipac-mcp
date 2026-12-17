// Imported first by index.ts. Claude Desktop extensions fill env from the
// settings form; a field left empty can arrive as "" or, in some clients, as
// the unexpanded "${user_config.x}" placeholder. Treat both as "not set" so a
// blank form field never turns a data source on with a bogus key.
export function normalizeEnv(env: NodeJS.ProcessEnv = process.env) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue;
    const trimmed = value.trim();
    if (trimmed === "" || /^\$\{user_config\.[^}]*\}$/.test(trimmed)) delete env[key];
    else if (trimmed !== value) env[key] = trimmed;
  }
  return env;
}

normalizeEnv();
