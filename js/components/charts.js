// The Stats screen's bar charts, drawn as SVG. Every bar has its number written next to it.
// They're drawn 340 wide and scaled to fit. `label` is read out in place of the picture.

import { svg } from '../dom.js';

const WIDTH = 340;
const text = (x, y, anchor, className, content) => svg('text', { x, y, 'text-anchor': anchor, class: className }, content);
const chart = (height, label, ...children) =>
    svg('svg', { class: 'chart', viewBox: `0 0 ${WIDTH} ${height}`, role: 'img', 'aria-label': label }, ...children);

/** A bar standing on the baseline, with only its top corners rounded. */
function column(x, y, width, height, className) {
    const r = Math.min(4, height, width / 2);
    return svg('path', { class: className, d: `M${x} ${y + height}V${y + r}q0 ${-r} ${r} ${-r}h${width - 2 * r}q${r} 0 ${r} ${r}V${y + height}z` });
}

/** Upright bars over time. items: [{ label (under the bar), value, text (over it; '' = nothing) }]. */
export function columnChart(items, { label }) {
    const top = 24, plot = 92, base = top + plot;
    const max = Math.max(1, ...items.map(i => i.value));
    const slot = WIDTH / Math.max(items.length, 4), width = Math.min(36, slot - 6);
    return chart(base + 24, label,
        svg('line', { class: 'chart__axis', x1: 0, x2: WIDTH, y1: base + 0.5, y2: base + 0.5 }),
        items.map((item, i) => {
            const x = slot * i + (slot - width) / 2, height = item.value ? Math.max(6, plot * item.value / max) : 3;
            return [
                column(x, base - height, width, height, item.value ? 'chart__bar' : 'chart__none'),
                item.text && text(x + width / 2, base - height - 6, 'middle', 'chart__value', item.text),
                item.label && text(x + width / 2, base + 19, 'middle', 'chart__label', item.label),
            ];
        }));
}

/**
 * Bars side by side in rows, one for each grade. rows: [{ label, parts: [numbers], text }].
 * The second part of a row is drawn in the second color.
 */
export function rowChart(rows, { label, max = null, track = false }) {
    const line = 30, left = 42, right = 58, full = WIDTH - left - right;
    const total = (row) => row.parts.reduce((a, b) => a + b, 0);
    const most = max || Math.max(1, ...rows.map(total));
    return chart(rows.length * line, label, rows.map((row, i) => {
        const y = i * line + 7;
        let x = left;
        return [
            text(0, y + 13.5, 'start', 'chart__grade', row.label),
            track && svg('rect', { class: 'chart__none', x: left, y, width: full, height: 16, rx: 4 }),
            row.parts.map((part, n) => {
                if (!part) return null;
                const width = Math.max(4, full * part / most);
                const bar = svg('rect', { class: n ? 'chart__bar chart__bar--second' : 'chart__bar', x, y, width: Math.max(2, width - (n < row.parts.length - 1 && row.parts[n + 1] ? 2 : 0)), height: 16, rx: 4 });
                x += width;
                return bar;
            }),
            text(WIDTH, y + 13.5, 'end', 'chart__value', row.text),
        ];
    }));
}
