import sharp from 'sharp';

const WHITE = '#FAF9FF';
const MUTED = '#BDBDDE';
const GOLD = '#FFDB70';
const CYAN = '#67E7FF';

function text(x, y, value, size, color = WHITE, anchor = 'start', width = 1080) {
    const content = String(value);
    const escaped = content.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const fontSize = Math.min(size, width / (Array.from(content).length * 0.78));

    return `<text x="${x}" y="${y}" font-size="${fontSize}" fill="${color}" text-anchor="${anchor}">${escaped}</text>`;
}

function header(name, season) {
    return `
        <defs>
            <linearGradient id="sky" x2="100%" y2="30%">
                <stop stop-color="#36228A"/>
                <stop offset=".55" stop-color="#713DE4"/>
                <stop offset="1" stop-color="#E86EC9"/>
            </linearGradient>
            <linearGradient id="sun" x2="0" y2="100%">
                <stop stop-color="#FFF2AC"/>
                <stop offset="1" stop-color="#FF899E"/>
            </linearGradient>
        </defs>
        <rect width="1080" height="210" fill="url(#sky)"/>
        <circle cx="850" cy="133" r="101" fill="url(#sun)"/>
        <path fill="#5737AF" d="M400 210L660 83 731 134 797 110 908 167 1038 62 1080 88V210Z"/>
        <path fill="#332578" d="M0 160L322 181 563 118 714 174 831 134 889 149 1080 90V210H0Z"/>
        <path fill="#121229" d="M0 183L294 167 526 196 742 173 885 187 1080 143V235H0Z"/>
        <path fill="${GOLD}" d="M40 23L51 34 60 20 69 34 80 23 76 46H44Z"/>
        ${text(96, 45, 'FORTNITE   /   LIFETIME BATTLE ROYALE', 24)}
        ${text(40, 111, name, 62, WHITE, 'start', 700)}
        ${text(43, 152, season, 27, GOLD)}`;
}

function overview(stats) {
    const cards = [
        ['WINS', stats.wins, GOLD],
        ['WIN RATE', stats.winRate, '#79F4C1'],
        ['KILLS', stats.kills, CYAN],
        ['K/D', stats.kd, '#D3A5FF']
    ];
    const details = [
        ['Matches', stats.matches],
        ['Score', stats.score],
        ['Hours', stats.hours],
        ['Kills / match', stats.killsPerMatch],
        ['Min / match', stats.minutesPerMatch]
    ];

    return cards.map(([label, value, color], index) => {
        const x = 40 + index * 254;

        return `
            <rect x="${x}" y="206" width="238" height="132" rx="16" fill="#272646"/>
            ${text(x + 119, 248, label, 24, color, 'middle')}
            ${text(x + 119, 311, value, 54, WHITE, 'middle', 211)}`;
    }).join('') + details.map(([label, value], index) => {
        const x = 140 + index * 200;

        return text(x, 390, label, 24, MUTED, 'middle')
            + text(x, 433, value, 34, WHITE, 'middle', 188);
    }).join('');
}

function modeTable(rows) {
    if (!rows.length)
        return '';

    const columns = [
        [393, 'Matches', 'matches'],
        [540, 'Wins', 'wins'],
        [720, 'Win rate', 'winRate'],
        [891, 'Kills', 'kills'],
        [1020, 'K/D', 'kd']
    ];

    return text(60, 510, 'Mode', 24, MUTED)
        + columns.map(([x, label]) => text(x, 510, label, 24, MUTED, 'end')).join('')
        + rows.map((row, index) => {
            const y = 531 + index * 80;

            return `
                <rect x="40" y="${y}" width="1000" height="74" rx="10" fill="${index % 2 ? '#1B1B36' : '#232242'}"/>
                ${text(60, y + 37, row.label, 28)}
                <rect x="60" y="${y + 51}" width="152" height="7" rx="3" fill="#484768"/>
                <rect x="60" y="${y + 51}" width="${152 * row.share}" height="7" rx="3" fill="${CYAN}"/>
                ${columns.map(([x, , key]) =>
                    text(x, y + 47, row[key], 29, key === 'wins' ? GOLD : WHITE, 'end', 125)
                ).join('')}`;
        }).join('');
}

export function renderDashboard(name, stats, rows, season, lastPlayed) {
    const height = rows.length ? 606 + rows.length * 80 : 535;
    const date = lastPlayed ? new Date(lastPlayed).toISOString().slice(0, 10) : '—';
    const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}"
            font-family="DejaVu Sans, sans-serif" font-weight="bold">
            <rect width="1080" height="${height}" fill="#121229"/>
            ${header(name, season)}
            ${overview(stats)}
            ${modeTable(rows)}
            ${text(40, height - 28, 'DATA  /  OSIRION', 21, MUTED)}
            ${text(1040, height - 28, `Last match (UTC): ${date}`, 22, MUTED, 'end')}
        </svg>`;

    return sharp(Buffer.from(svg)).png().toBuffer();
}
