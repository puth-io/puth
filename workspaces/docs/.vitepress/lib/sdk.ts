export const sdks = ['laravel', 'spring', 'php', 'java', 'js', 'laravel-rust', 'rust', 'laravel-go', 'go'] as const;
export type Sdk = typeof sdks[number];

// Pages are written for Laravel and plain PHP. A page lists further variants in
// its `sdks` frontmatter; clients without a variant show the PHP one with a note.
export const defaultContentSdks: readonly Sdk[] = ['laravel', 'php'];

export interface Client {
  id: Sdk;
  label: string;
  /** The name next to its language, where it differs from the label: "Laravel" in "Rust / Laravel". */
  framework?: string;
  language: string;
  status: 'Primary' | 'Supported' | 'Beta';
  description: string;
  install: string;
  run: string;
}

export const clients: Client[] = [
  { id: 'laravel', label: 'Laravel', language: 'PHP', status: 'Primary', description: 'Dusk-style API, runs with php artisan test.', install: 'composer require --dev puth/php', run: 'php artisan test' },
  { id: 'spring', label: 'Spring Boot', language: 'Java', status: 'Beta', description: '@PuthTest answers the browser with MockMvc inside the test, no server needed.', install: 'io.puth:puth-spring (Maven)', run: 'mvn test' },
  { id: 'php', label: 'PHP', language: 'PHP', status: 'Supported', description: 'Standalone client for any PHPUnit project.', install: 'composer require --dev puth/php', run: 'vendor/bin/phpunit' },
  { id: 'java', label: 'Java', language: 'Java', status: 'Beta', description: 'The io.puth:puth artifact with PuthExtension for JUnit, for any Java project.', install: 'io.puth:puth (Maven)', run: 'mvn test' },
  { id: 'js', label: 'JS', language: 'JavaScript', status: 'Beta', description: 'The @puth/client package with a Vitest fixture, for any JavaScript or TypeScript project.', install: 'npm install --save-dev @puth/client', run: 'npm test' },
  { id: 'laravel-rust', label: 'Laravel Rust', framework: 'Laravel', language: 'Rust', status: 'Beta', description: 'Your application answers the browser inside the test, no server needed.', install: 'cargo add --dev puth --features laravel', run: 'cargo test' },
  { id: 'rust', label: 'Rust', language: 'Rust', status: 'Beta', description: 'The puth crate with #[puth::test], for any Rust project.', install: 'cargo add --dev puth', run: 'cargo test' },
  { id: 'laravel-go', label: 'Laravel Go', framework: 'Laravel', language: 'Go', status: 'Beta', description: 'Your application answers the browser on the goroutine of the test, no server needed.', install: 'go get go.puth.io/laravel', run: 'go test ./...' },
  { id: 'go', label: 'Go', language: 'Go', status: 'Beta', description: 'The go.puth.io module with puth.NewBrowser(t), for any Go project.', install: 'go get go.puth.io', run: 'go test ./...' },
];

// Languages of the client selector and the start page. Those that have the least to offer for browser tests
// otherwise come first. Planned ones have no clients yet.
export const languages = ['Rust', 'Go', 'PHP', 'Java', 'JavaScript'] as const;
export const plannedLanguages = new Set<string>();

// Pages that only apply to one client. Readers see them for that client.
export const clientPages: Record<string, Sdk> = {
  '/guide/laravel': 'laravel',
  '/guide/laravel-cookies': 'laravel',
  '/guide/laravel-debugging': 'laravel',
  '/guide/migration-from-dusk': 'laravel',
  '/guide/spring-boot': 'spring',
  '/guide/java': 'java',
  '/guide/js': 'js',
  '/guide/laravel-rust': 'laravel-rust',
  '/guide/rust': 'rust',
  '/guide/laravel-go': 'laravel-go',
  '/guide/go': 'go',
};
export const laravelPages = new Set(Object.keys(clientPages).filter(page => clientPages[page] === 'laravel'));

// The sidebar group for each client's own pages, shown for the selected client.
export const clientSidebar: Partial<Record<Sdk, { text: string; link: string }[]>> = {
  laravel: [
    { text: 'Laravel integration', link: '/guide/laravel' },
    { text: 'Laravel cookies', link: '/guide/laravel-cookies' },
    { text: 'Laravel test artifacts', link: '/guide/laravel-debugging' },
    { text: 'Migrating from Dusk', link: '/guide/migration-from-dusk' },
  ],
  // The Spring Boot integration is an artifact on top of the Java client, so its readers get both pages.
  spring: [
    { text: 'Spring Boot integration', link: '/guide/spring-boot' },
    { text: 'Java client', link: '/guide/java' },
  ],
  java: [
    { text: 'Java client', link: '/guide/java' },
  ],
  js: [
    { text: 'JS client', link: '/guide/js' },
  ],
  // The Laravel Rust integration is a feature of the Rust client, so its readers get both pages.
  'laravel-rust': [
    { text: 'Laravel Rust integration', link: '/guide/laravel-rust' },
    { text: 'Rust client', link: '/guide/rust' },
  ],
  rust: [
    { text: 'Rust client', link: '/guide/rust' },
  ],
  // The Laravel Go integration is a module on top of the Go client, so its readers get both pages.
  'laravel-go': [
    { text: 'Laravel Go integration', link: '/guide/laravel-go' },
    { text: 'Go client', link: '/guide/go' },
  ],
  go: [
    { text: 'Go client', link: '/guide/go' },
  ],
};

// Shared pages about something only some clients have. The others get no link to them in the sidebar or between
// pages; the page itself says so to who opens it directly.
const pagesOfClients: Record<string, readonly Sdk[]> = {
  '/api/remote-objects': ['laravel', 'php'],
};

/** Whether links to a page are left out for a client. */
export function isHiddenFor(path: string, sdk: Sdk): boolean {
  const normalized = path.replace(/\.html$/, '').replace(/\/$/, '');
  const page = Object.keys(pagesOfClients).find(candidate => normalized.endsWith(candidate));
  return page !== undefined && !pagesOfClients[page].includes(sdk);
}

export function isSdk(value: unknown): value is Sdk {
  return typeof value === 'string' && (sdks as readonly string[]).includes(value);
}

/** Whether the client is the one of its language itself, like PHP, and not an integration, like Laravel. */
export function isBaseClient(client: Client): boolean {
  return baseClients.has(client.id);
}
const baseClients = new Set<Sdk>(['php', 'java', 'js', 'rust', 'go']);

/** What a client is called next to its language: "Laravel" for Rust / Laravel, "Plain" for the client of the language itself. */
export function frameworkName(client: Client): string {
  return isBaseClient(client) ? 'Plain' : client.framework ?? client.label;
}

export function client(sdk: Sdk): Client {
  return clients.find(c => c.id === sdk)!;
}

/** The variant shown for a client on a page that has the given variants. Spring Boot uses the Java client, Laravel Rust the Rust one and Laravel Go the Go one. */
export function contentSdk(sdk: Sdk, available: readonly Sdk[] = defaultContentSdks): Sdk {
  if (available.includes(sdk)) return sdk;
  if (sdk === 'spring' && available.includes('java')) return 'java';
  if (sdk === 'laravel-rust' && available.includes('rust')) return 'rust';
  if (sdk === 'laravel-go' && available.includes('go')) return 'go';
  return 'php';
}

export function hasOwnExamples(sdk: Sdk, available: readonly Sdk[] = defaultContentSdks): boolean {
  return contentSdk(sdk, available) !== 'php' || sdk === 'php' || sdk === 'laravel';
}

/** The language of a client's code blocks. */
export type CodeLanguage = 'php' | 'java' | 'ts' | 'rust' | 'go';
export function codeLanguage(sdk: Sdk): CodeLanguage {
  if (sdk === 'java' || sdk === 'spring') return 'java';
  if (sdk === 'js') return 'ts';
  if (sdk === 'rust' || sdk === 'laravel-rust') return 'rust';
  if (sdk === 'go' || sdk === 'laravel-go') return 'go';
  return 'php';
}

// Methods the Rust client names differently than their snake case: keywords, and what `Clone` already means.
const RUST_NAMES: Record<string, string> = {
  type: 'type_',
  move: 'move_',
  clone: 'clone_browser',
  create_browser_shim: 'create_browser',
};

/** `assertSeeIn` as the Rust client names it: `assert_see_in`. */
function snakeCase(name: string): string {
  return name.replace(/XPath/g, 'Xpath').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
}

/** Text in quotes stays as it is, apart from the quotes, which Rust needs to be double. */
function rustCall(call: string): string {
  return call
    .split(/('[^']*'|"[^"]*")/)
    .map((part, index) => {
      if (index % 2) return `"${part.slice(1, -1)}"`;
      return snakeCase(part).replace(/\.(\w+)\(/g, (_, name: string) => `.${RUST_NAMES[name] ?? name}(`);
    })
    .join('');
}

/** Go exports a method by its capital letter, and has no single quotes for text. */
function goCall(call: string): string {
  return call
    .split(/('[^']*'|"[^"]*")/)
    .map((part, index) => {
      if (index % 2) return `"${part.slice(1, -1)}"`;
      return part.replace(/\.(\w)(\w*)\(/g, (_, first: string, rest: string) => `.${first.toUpperCase()}${rest}(`);
    })
    .join('');
}

/**
 * Writes a PHP method reference, like `$browser->_keys($selector, $keys = [])`, as the Java and JavaScript clients
 * call it: `browser.keys(selector, keys = [])`. Their methods have no underscore prefix. The Rust client has them
 * in snake case: `$browser->assertSee($text)` is `browser.assert_see(text)`, and the Go client in Pascal case:
 * `browser.AssertSee(text)`.
 */
export function clientCall(php: string, sdk: Sdk): string {
  const language = codeLanguage(sdk);
  if (language === 'php') return php;
  const call = php
    .replace(/\$(\w+)->_?/g, '$1.')
    .replace(/->_?/g, '.')
    .replace(/\$(\w+)/g, '$1');
  if (language === 'go') return goCall(call);
  return language === 'rust' ? rustCall(call) : call;
}

export function pageSdks(frontmatter: { sdks?: unknown }): readonly Sdk[] {
  const listed = Array.isArray(frontmatter.sdks) ? frontmatter.sdks.filter(isSdk) : [];
  return [...new Set([...defaultContentSdks, ...listed])];
}

export function isDocsPath(path: string): boolean {
  return /\/(guide|api)\//.test(path);
}

/** The client a page is fixed to, or undefined for shared pages. */
export function pageSdk(path: string): Sdk | undefined {
  const normalized = path.replace(/\.html$/, '').replace(/\/$/, '');
  const page = Object.keys(clientPages).find(candidate => normalized.endsWith(candidate));
  return page ? clientPages[page] : undefined;
}

export function isLaravelPage(path: string): boolean {
  return pageSdk(path) === 'laravel';
}

/** The SDK a URL asks for, or undefined when it does not choose one. */
export function sdkParam(url: URL): Sdk | undefined {
  const fixed = pageSdk(url.pathname);
  if (fixed) return fixed;
  if (!url.searchParams.has('sdk')) return undefined;
  const value = url.searchParams.get('sdk');
  return isSdk(value) ? value : 'laravel';
}

export function sdkFromUrl(url: URL): Sdk {
  return sdkParam(url) ?? 'laravel';
}

export function sdkHref(href: string, current: Sdk, origin: string): string {
  const url = new URL(href, origin);
  if (url.origin !== new URL(origin).origin || !isDocsPath(url.pathname)) return href;
  const sdk = pageSdk(url.pathname)
    ?? (url.searchParams.has('sdk') ? sdkFromUrl(url) : current);
  url.searchParams.set('sdk', sdk);
  return url.pathname + url.search + url.hash;
}
