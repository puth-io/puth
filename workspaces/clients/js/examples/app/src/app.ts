/**
 * The application of the example: one fetch handler, without a framework.
 *
 * Rules:
 * - `createApp()` returns an application of its own, so the tests share nothing. Its state is kept in memory and is
 *   on the object that is returned, where a test reads and changes it.
 * - A visitor is known by the `name` cookie, which `POST /name` sets. Without it the visitor is a guest.
 * - The pages under `/shim` are the files of `pages/shim`. They are what the tests of the browser methods run against.
 */
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

export interface Note {
    author: string;
    body: string;
}

export interface App {
    /** Answers a request. It is the handler of the portal of a test, and would be the one of a server. */
    fetch: (request: Request) => Promise<Response>;
    /** The notes that were added, the oldest first. */
    notes: Note[];
}

const PAGES = new URL('../pages/', import.meta.url);
const SHIM = ['elements', 'forms', 'mouse', 'waiting', 'dialogs', 'frame'];
// The build of Vue that a page loads with a script element. It is the one for development, because Puth's Vue
// assertions read the component of an element, which the production build does not attach.
const VUE = createRequire(import.meta.url).resolve('vue/dist/vue.global.js');

export function createApp(): App {
    const notes: Note[] = [];

    async function fetch(request: Request): Promise<Response> {
        const url = new URL(request.url);
        const route = `${request.method} ${url.pathname}`;
        const name = /(?:^|; )name=([^;]*)/.exec(request.headers.get('cookie') ?? '')?.[1];
        const visitor = name === undefined ? 'guest' : decodeURIComponent(name);

        if (route === 'GET /') {
            return html(layout('Puth JS', `
                <p id="greeting">Hello ${escape(visitor)}</p>
                <form method="post" action="/name">
                    <input name="name">
                    <button type="submit">Save</button>
                </form>
                <a href="/notes">Notes</a>`));
        }
        if (route === 'POST /name') {
            const saved = (await request.formData()).get('name');

            return new Response(null, {status: 303, headers: {
                Location: '/',
                'Set-Cookie': `name=${encodeURIComponent(String(saved ?? ''))}; Path=/; HttpOnly`,
            }});
        }
        if (route === 'GET /notes') {
            return html(layout('Notes', `
                <ul>${notes.map(note => `<li>${escape(note.body)} <small>by ${escape(note.author)}</small></li>`).join('')}</ul>
                <form method="post" action="/notes">
                    <input name="body">
                    <button type="submit">Add</button>
                </form>`));
        }
        if (route === 'POST /notes') {
            const body = String((await request.formData()).get('body') ?? '').trim();
            if (body !== '') {
                notes.push({author: visitor, body});
            }

            return new Response(null, {status: 303, headers: {Location: '/notes'}});
        }
        if (route === 'GET /vendor/vue.js') {
            return new Response(await readFile(VUE), {headers: {'Content-Type': 'text/javascript; charset=utf-8'}});
        }

        const shim = /^GET \/shim\/(\w+)$/.exec(route)?.[1];
        if (shim !== undefined && SHIM.includes(shim)) {
            return html(await readFile(new URL(`shim/${shim}.html`, PAGES), 'utf8'));
        }

        return html(layout('Not found', ''), 404);
    }

    return {fetch, notes};
}

function html(body: string, status = 200): Response {
    return new Response(body, {status, headers: {'Content-Type': 'text/html; charset=utf-8'}});
}

function layout(title: string, body: string): string {
    return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body>
<h1>${title}</h1>${body}
</body>
</html>`;
}

function escape(text: string): string {
    return text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
}
