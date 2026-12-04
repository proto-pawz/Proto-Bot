import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import {
    ContainerBuilder,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    MessageFlags,
    SeparatorBuilder,
    SeparatorSpacingSize,
    TextDisplayBuilder,
    escapeMarkdown
} from 'discord.js';

import { getEmoji } from '../music/spotifysearch.js';

// fortnite.gg's item `type` IDs. Discord caps an option at 25 choices.
const COSMETIC_TYPES = {
    outfit: { id: 1, label: 'Skin / Outfit' },
    emote: { id: 6, label: 'Emote' },
    backpack: { id: 2, label: 'Back Bling' },
    pickaxe: { id: 3, label: 'Pickaxe' },
    glider: { id: 4, label: 'Glider' },
    wrap: { id: 7, label: 'Wrap' },
    loadingscreen: { id: 12, label: 'Loading Screen' },
    music: { id: 13, label: 'Music' },
    jamtrack: { id: 20, label: 'Jam Track' },
    contrail: { id: 5, label: 'Contrail' },
    spray: { id: 9, label: 'Spray' },
    emoji: { id: 10, label: 'Emoji' },
    toy: { id: 11, label: 'Toy' },
    banner: { id: 16, label: 'Banner' },
    bundle: { id: 14, label: 'Bundle' },
    car: { id: 17, label: 'Car' },
    decal: { id: 18, label: 'Decal' },
    wheels: { id: 19, label: 'Wheels' },
    kicks: { id: 31, label: 'Kicks' },
    sidekick: { id: 32, label: 'Sidekick' },
    guitar: { id: 23, label: 'Guitar' },
    drums: { id: 22, label: 'Drums' },
    bass: { id: 21, label: 'Bass' },
    keytar: { id: 24, label: 'Keytar' },
    microphone: { id: 25, label: 'Microphone' }
};

const TYPE_CHOICES = Object.entries(COSMETIC_TYPES)
    .map(([value, type]) => ({ name: type.label, value }));

export const subcommand = subcommand => subcommand
    .setName('cosmetic')
    .setDescription('Look up a Fortnite cosmetic')
    .addStringOption(option => option
        .setName('name')
        .setDescription('Cosmetic name to search for')
        .setMaxLength(100)
        .setRequired(true)
    )
    .addStringOption(option => option
        .setName('type')
        .setDescription('Only search within a specific cosmetic type')
        .setRequired(false)
        .addChoices(...TYPE_CHOICES)
    );

const COSMETICS_URL = 'https://fortnite.gg/cosmetics';
const ITEMS_URL = 'https://fortnite.gg/data/items/all.en.js';
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Referer': COSMETICS_URL
};

// Cloudflare blocks Node's TLS fingerprint, so fall back to curl when needed.
const CURL_HEADERS = Object.entries(HEADERS)
    .flatMap(([name, value]) => ['--header', `${name}: ${value}`]);
const execFileAsync = promisify(execFile);
const FLAGS = MessageFlags.IsComponentsV2;
let preferCurl = false;

function stripTags(value) {
    return String(value ?? '').replace(/<[^>]*>/g, '');
}

function decodeEntities(value) {
    return String(value ?? '')
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)))
        .replace(/&(amp|apos|quot|lt|gt|nbsp|ndash|mdash);/g, (_, name) => ({
            amp: '&',
            apos: '\'',
            quot: '"',
            lt: '<',
            gt: '>',
            nbsp: ' ',
            ndash: '–',
            mdash: '—'
        })[name] ?? name);
}

function clean(value) {
    return decodeEntities(stripTags(value)).replace(/\s+/g, ' ').trim();
}

function escapeText(value) {
    return escapeMarkdown(clean(value));
}

function normalize(value) {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/['".]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function capitalize(value) {
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : null;
}

function formatPrice(value) {
    const price = Number(value);

    return Number.isFinite(price) && price > 0
        ? price.toLocaleString('en-US')
        : null;
}

function priceLabel(detailPrice, indexPrice) {
    const text = String(detailPrice ?? '').trim();

    if (text)
        return /^[\d,]+$/.test(text) ? `${text} V-Bucks` : text;

    const fallback = formatPrice(indexPrice);

    return fallback ? `${fallback} V-Bucks` : null;
}

// The site's item index stores dates as YYMMDD (for example 251215).
function formatIndexDate(value) {
    const digits = String(value ?? '').trim();

    if (!/^\d{6}$/.test(digits))
        return null;

    const year = 2000 + Number(digits.slice(0, 2));
    const month = Number(digits.slice(2, 4));
    const day = Number(digits.slice(4, 6));
    const date = new Date(Date.UTC(year, month - 1, day));

    if (Number.isNaN(date.getTime()))
        return null;

    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(date);
}

async function tryFetch(url) {
    try {
        const response = await fetch(url, {
            headers: HEADERS,
            signal: AbortSignal.timeout(20_000)
        });

        if (response.ok)
            return Buffer.from(await response.arrayBuffer());
    }
    catch { /* EMPTY */ }

    return null;
}

async function requestWithCurl(url) {
    const { stdout } = await execFileAsync('curl', [
        '--silent',
        '--show-error',
        '--location',
        '--fail',
        '--max-time', '20',
        ...CURL_HEADERS,
        url
    ], {
        encoding: 'buffer',
        maxBuffer: 32 * 1024 * 1024
    });

    return stdout;
}

async function requestBuffer(url) {
    if (!preferCurl) {
        const direct = await tryFetch(url);

        if (direct)
            return direct;

        preferCurl = true;
    }

    try {
        return await requestWithCurl(url);
    }
    catch (error) {
        preferCurl = false;

        const direct = await tryFetch(url);

        if (!direct)
            throw error;

        return direct;
    }
}

async function requestText(url) {
    return (await requestBuffer(url)).toString('utf8');
}

// The site stores its item index as bare JavaScript object literals.
function parseDataFile(source) {
    const fixLiterals = value => value
        .trim()
        .replace(/;$/, '')
        .replace(/([{,])(\$?[\w$]+):/g, '$1"$2":')
        .replace(/,\s*([}\]])/g, '$1');

    const itemsMarker = ';Items=';
    const itemsStart = source.indexOf(itemsMarker);
    const setsStart = source.indexOf('Sets=');

    if (setsStart !== 0 || itemsStart < 0)
        throw new Error('Unexpected cosmetics data format.');

    const sets = JSON.parse(fixLiterals(source.slice(setsStart + 'Sets='.length, itemsStart)));
    const items = JSON.parse(fixLiterals(source.slice(itemsStart + itemsMarker.length)));

    return { sets, items };
}

let indexPromise;

function getCosmeticIndex() {
    // The unversioned data file is cached by Cloudflare and can lag behind
    // the live site, so bust the cache when building the in-memory index.
    indexPromise ??= requestText(`${ITEMS_URL}?v=${Date.now()}`)
        .then(parseDataFile)
        .catch(error => {
            indexPromise = undefined;
            throw error;
        });

    return indexPromise;
}

function findCosmetic(items, queryText, typeId = null) {
    const rawQuery = String(queryText ?? '').trim();
    const query = normalize(queryText);

    if (!query)
        return null;

    const words = query.split(' ');
    let best = null;
    let bestScore = 0;

    for (const item of items) {
        if (!item.name || item.id === 9999999)
            continue;

        if (typeId !== null && item.type !== typeId)
            continue;

        const name = normalize(item.name);
        let score = 0;

        // An exact, case-sensitive match always beats partial names such as
        // "Sugarplum" when the user typed "Sugar".
        if (item.name === rawQuery)
            score = 5;
        else if (name === query)
            score = 4;
        else if (name.startsWith(query))
            score = 3;
        else if (name.includes(query))
            score = 2;
        else if (words.every(word => name.includes(word)))
            score = 1;

        if (score > bestScore) {
            best = item;
            bestScore = score;

            if (score === 5)
                break;
        }
    }

    return best;
}

async function fetchCosmetic(id) {
    const html = await requestText(`${COSMETICS_URL}?id=${id}`);
    const name = clean(/<h1 class='fn-detail-name'>([\s\S]*?)<\/h1>/.exec(html)?.[1]);

    if (!name)
        throw new Error('Cosmetic details could not be parsed.');

    const typeBlock = /<div class='fn-detail-type'>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '';
    const rarity = clean(/<span[^>]*>([\s\S]*?)<\/span>/.exec(typeBlock)?.[1]) || null;
    const type = clean(typeBlock).replace(rarity ?? '', '').trim() || null;

    const description = clean(
        /<div class='fn-detail-desc grey'>([\s\S]*?)<\/div>/.exec(html)?.[1]
    ) || null;

    const price = clean(
        /<div class='fn-item-price'[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1]
    ) || null;

    const lastSeen = clean(
        /<th scope='row' class='grey'>Last seen:<\/th><td[^>]*>([\s\S]*?)<\/td>/.exec(html)?.[1]
    )?.replace(/\s*\([^)]*\)\s*$/, '') || null;

    const introduced = clean(
        /<th scope='row' class='grey'>Introduced in:<\/th><td[^>]*>([\s\S]*?)<\/td>/.exec(html)?.[1]
    ) || null;

    const collab = clean(
        /<th scope='row' class='grey'>Collab:<\/th><td[^>]*>([\s\S]*?)<\/td>/.exec(html)?.[1]
    ) || null;

    const icon = [...html.matchAll(/<img src='(\/img\/items\/(\d+)\/icon\.[^']+)'/g)]
        .find(match => match[2] === String(id))?.[1] ?? `/img/items/${id}/icon.png`;

    return {
        name,
        type,
        rarity,
        description,
        price,
        lastSeen,
        introduced,
        collab,
        iconUrl: new URL(decodeEntities(icon), COSMETICS_URL).toString()
    };
}

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

function buildPage(client, item, detail, index) {
    const emoji = getEmoji(client, '1506004918538866771', '🎮');
    const emojiMarkup = emoji.id
        ? `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`
        : emoji.name;
    const searchUrl = `${COSMETICS_URL}?search=${encodeURIComponent(detail.name)}`;
    const set = detail.collab ?? capitalize(index.sets[item.set] ?? null);
    const price = priceLabel(detail.price, item.p);
    const lastSeen = detail.lastSeen || formatIndexDate(item.l);

    const info = [
        detail.type ? `**Type:** ${escapeText(detail.type)}` : null,
        detail.rarity ? `**Rarity:** ${escapeText(detail.rarity)}` : null,
        set ? `**Set:** ${escapeText(set)}` : null,
        price ? `**Price:** ${escapeText(price)}` : null,
        detail.introduced ? `**Introduced:** ${escapeText(detail.introduced)}` : null,
        lastSeen ? `**Last Seen:** ${escapeText(lastSeen)}` : null,
        detail.description ? `-# ${escapeText(detail.description)}` : null
    ].filter(Boolean).join('\n');

    const container = new ContainerBuilder()
        .setAccentColor(0xD3D6F1)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `### ${emojiMarkup} [${escapeText(detail.name)}](${searchUrl})`
            )
        )
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(info || 'No additional information available.')
        )
        .addSeparatorComponents(separator())
        .addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder().setURL(detail.iconUrl)
            )
        );

    return {
        components: [container],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

function createNotice(content) {
    return {
        components: [
            new ContainerBuilder().addTextDisplayComponents(
                new TextDisplayBuilder().setContent(content)
            )
        ],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

export async function execute(interaction) {
    const query = interaction.options.getString('name').trim();
    const typeValue = interaction.options.getString('type');
    const type = typeValue ? COSMETIC_TYPES[typeValue] ?? null : null;

    if (!query)
        return interaction.reply(createNotice('❌ Provide a cosmetic name to search for.'));

    await interaction.deferReply({ flags: FLAGS });

    try {
        const index = await getCosmeticIndex();
        const item = findCosmetic(index.items, query, type?.id ?? null);

        if (!item)
            return interaction.editReply(createNotice(
                `❌ No ${type ? `${type.label} ` : ''}cosmetic found for \`${escapeText(query)}\`.`
            ));

        const detail = await fetchCosmetic(item.id);

        await interaction.editReply(
            buildPage(interaction.client, item, detail, index)
        );
    }
    catch (error) {
        console.error('Fortnite cosmetic lookup failed:', error);

        await interaction.editReply(createNotice(
            '❌ Could not look up that cosmetic. Please try again.'
        ));
    }
}

export default { subcommand, execute };
