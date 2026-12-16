// Test stand-in for the `server-only` marker package, which throws when
// imported outside React Server Components. In Vitest we want to import server
// actions directly, so we alias it to this empty module.
export {};
