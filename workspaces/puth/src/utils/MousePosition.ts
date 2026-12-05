import type { Mouse, Page, Point } from 'puppeteer-core';

/**
 * Where the mouse of a page is.
 *
 * Puppeteer keeps the position to itself, and only Mouse.click takes a click count, which needs a position. Every
 * change of the position goes through Mouse.move, also those of click, hover, drag and reset, so it is recorded there.
 * A mouse that never moved is at 0,0, like in Puppeteer. The context tracks every page it gets to know.
 */
const positions = new WeakMap<Mouse, Point>();

export function trackMousePosition(page: Page): void {
    const mouse = page.mouse;
    if (positions.has(mouse)) {
        return;
    }

    positions.set(mouse, { x: 0, y: 0 });

    const move = mouse.move.bind(mouse);
    mouse.move = (x, y, options) => {
        positions.set(mouse, { x, y });

        return move(x, y, options);
    };
}

export function mousePosition(page: Page): Point {
    return positions.get(page.mouse) ?? { x: 0, y: 0 };
}
