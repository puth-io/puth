export const instance = (process.env.PUTH_INSTANCE_URL ?? 'http://127.0.0.1:7345').replace(/\/+$/, '');

/** What the instance lists for a context, also after it was destroyed. */
export async function listed(id: string): Promise<any> {
    const contexts: any[] = await (await fetch(`${instance}/contexts`)).json();

    return contexts.find(context => context.id === id);
}

export const form = `<title>Form</title><input id="name" value="Ada"><input type="checkbox" name="terms" value="yes">
    <select name="size"><option value="s">Small</option><option value="l">Large</option></select>
    <p id="greeting">Hello World</p>`;
