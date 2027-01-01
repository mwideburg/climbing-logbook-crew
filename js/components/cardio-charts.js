// The heart rate line and the route on a cardio workout, drawn as SVG (see charts.js).

import { svg } from '../dom.js';
import { ZONES, stretches, drawn, timeText } from '../logic/cardio.js';

const WIDTH = 340;
const text = (x, y, anchor, className, content) => svg('text', { x, y, 'text-anchor': anchor, class: className }, content);
const line = (points) => `M${points.map(p => p.join(' ')).join('L')}`;

/** max: your max heart rate, or null; with one, the zones are shaded behind the line. */
export function heartChart({ heart, seconds, max }) {
    const left = 34, right = WIDTH - 20, top = 8, base = 168;
    const beats = heart.map(p => p[1]);
    const low = Math.floor((Math.min(...beats) - 5) / 10) * 10, high = Math.ceil((Math.max(...beats) + 5) / 10) * 10;
    const x = (s) => Math.round((left + (right - left) * s / seconds) * 10) / 10;
    const y = (bpm) => Math.round((base - (base - top) * (bpm - low) / (high - low)) * 10) / 10;
    const bands = max ? ZONES.map((z, i) => {
        const from = Math.max(low, z.from * max), to = Math.min(high, i < 4 ? ZONES[i + 1].from * max : high);
        return to > from && [
            svg('rect', { class: `zone-band zone-band--${i + 1}`, x: left, y: y(to), width: right - left, height: y(from) - y(to) }),
            y(from) - y(to) > 14 && text(WIDTH, (y(from) + y(to)) / 2 + 5, 'end', 'chart__label', `Z${i + 1}`),
        ];
    }) : [];
    const marks = [low, Math.round((low + high) / 20) * 10, high];
    return svg('svg', { class: 'chart', viewBox: `0 0 ${WIDTH} ${base + 24}`, role: 'img',
        'aria-label': `Heart rate from ${Math.min(...beats)} to ${Math.max(...beats)} beats per minute over ${timeText(seconds)}` },
        bands,
        marks.map(bpm => text(left - 6, Math.max(13, y(bpm) + 5), 'end', 'chart__label', String(bpm))),
        svg('line', { class: 'chart__axis', x1: left, x2: right, y1: base + 0.5, y2: base + 0.5 }),
        stretches(heart).map(part => (part.length === 1
            ? svg('circle', { class: 'heart-dot', cx: x(part[0][0]), cy: y(part[0][1]), r: 1.5 })
            : svg('path', { class: 'heart-line', d: line(part.map(([s, bpm]) => [x(s), y(bpm)])) }))),
        text(left, base + 19, 'start', 'chart__label', '0'),
        text((left + right) / 2, base + 19, 'middle', 'chart__label', timeText(seconds / 2)),
        text(right, base + 19, 'end', 'chart__label', timeText(seconds)));
}

/** The route's shape, north up. A ring marks the start and a dot the end. */
export function routeChart(route) {
    const height = 220, pad = 12;
    const points = drawn(route, WIDTH - 2 * pad, height - 2 * pad).map(([a, b]) => [Math.round((a + pad) * 10) / 10, Math.round((b + pad) * 10) / 10]);
    const [start, end] = [points[0], points.at(-1)];
    return svg('svg', { class: 'chart', viewBox: `0 0 ${WIDTH} ${height}`, role: 'img', 'aria-label': 'The shape of your route' },
        svg('path', { class: 'route-line', d: line(points) }),
        svg('circle', { class: 'route-end', cx: end[0], cy: end[1], r: 5 }),
        svg('circle', { class: 'route-start', cx: start[0], cy: start[1], r: 7 }));
}
