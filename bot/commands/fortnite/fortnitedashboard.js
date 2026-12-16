import sharp from 'sharp';

const WHITE = '#f6f2fa';
const MUTED = '#ab9dbb';
const ACCENT = '#bd8cff';
const LINE = '#40314d';

function text(x, y, value, size, color = WHITE, anchor = 'start', width = 900, weight = 'normal', extra = '') {
    const content = String(value);
    const escaped = content.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const fontSize = Math.min(size, width / (Array.from(content).length * 0.78));

    return `<text x="${x}" y="${y}" font-size="${fontSize}" fill="${color}" text-anchor="${anchor}" font-weight="${weight}" ${extra}>${escaped}</text>`;
}

function header(name, season) {
    return `
        <path d="M590 0H900V145L815 192H720L800 100H590Z" fill="#21172e"/>
        <path d="M840 0H900V34L747 172H718Z" fill="#38234b"/>
        <rect x="40" y="42" width="5" height="71" fill="${ACCENT}"/>
        ${text(62, 56, 'FORTNITE / PLAYER PROFILE', 13, MUTED, 'start', 500, 'bold', 'letter-spacing="2"')}
        ${text(60, 100, name, 36, WHITE, 'start', 620, 'bold')}
        ${text(60, 130, 'Lifetime statistics', 14, MUTED)}
        <rect x="715" y="111" width="145" height="29" rx="3" fill="#30213e"/>
        ${text(787, 131, season, 12, '#e2d3f1', 'middle', 130, 'bold')}
        <line x1="40" y1="161" x2="860" y2="161" stroke="${LINE}"/>`;
}

function overview(stats) {
    const items = [
        [40, 'Wins', stats.wins, ACCENT],
        [265, 'Win rate', stats.winRate, WHITE],
        [475, 'Eliminations', stats.kills, WHITE],
        [700, 'K/D', stats.kd, WHITE]
    ];

    return text(40, 194, 'CAREER OVERVIEW', 12, MUTED, 'start', 500, 'bold', 'letter-spacing="2"')
        + items.map(([x, label, value, color]) =>
            text(x, 252, value, 38, color, 'start', 175, 'bold')
            + text(x, 277, label, 14, '#c1b4cb')
        ).join('')
        + [240, 450, 675].map(x => `<line x1="${x}" y1="215" x2="${x}" y2="280" stroke="${LINE}"/>`).join('')
        + `<line x1="40" y1="309" x2="860" y2="309" stroke="${LINE}"/>`;
}

function modeTable(rows) {
    const columns = [
        [415, 'MATCHES', 'matches'],
        [550, 'WINS', 'wins'],
        [705, 'ELIMINATIONS', 'kills'],
        [860, 'K/D', 'kd']
    ];

    return text(40, 348, 'Mode breakdown', 18, WHITE, 'start', 300, 'bold')
        + text(40, 389, 'MODE', 12, MUTED, 'start', 150, 'bold')
        + columns.map(([x, label]) => text(x, 389, label, 12, MUTED, 'end', 145, 'bold')).join('')
        + `<line x1="40" y1="403" x2="860" y2="403" stroke="${LINE}"/>`
        + (rows.length ? rows.map((row, index) => {
            const y = 436 + index * 51;

            return (index ? `<line x1="40" y1="${y - 33}" x2="860" y2="${y - 33}" stroke="#2e2437"/>` : '')
                + text(40, y, row.label, 16, WHITE, 'start', 200, 'bold')
                + columns.map(([x, , key]) => text(x, y, row[key], 16, '#e6dfea', 'end', 125)).join('');
        }).join('') : text(40, 436, 'No mode statistics available', 16, MUTED));
}

export function renderDashboard(name, stats, rows, season, lastPlayed) {
    const height = 650 + Math.max(0, rows.length - 3) * 51;
    const timestamp = lastPlayed ? new Date(lastPlayed) : null;
    const date = timestamp && Number.isFinite(timestamp.getTime())
        ? `${timestamp.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][timestamp.getUTCMonth()]} ${timestamp.getUTCFullYear()}`
        : '—';
    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="900" height="${height}" font-family="DejaVu Sans, sans-serif">
            <rect width="900" height="${height}" fill="#100d16"/>
            ${header(name, season)}
            ${overview(stats)}
            ${modeTable(rows)}
            <line x1="40" y1="${height - 72}" x2="860" y2="${height - 72}" stroke="${LINE}"/>
            ${text(860, height - 38, `Last match: ${date} · UTC`, 13, MUTED, 'end')}
        </svg>`;

    return sharp(Buffer.from(svg)).png().toBuffer();
}
