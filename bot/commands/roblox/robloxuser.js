import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';

import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    MessageFlags,
    SectionBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    StringSelectMenuBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
    escapeMarkdown
} from 'discord.js';

import * as util from '@lib/util.js';

import { getEmoji } from '../music/spotifysearch.js';
import { BRICK_COLORS } from './brickcolors.js';

export const subcommand = subcommand => subcommand
    .setName('user')
    .setDescription('Get Roblox user information')
    .addStringOption(option => option
        .setName('user')
        .setDescription('Roblox username to look up')
        .setMaxLength(100)
    )
    .addIntegerOption(option => option
        .setName('userid')
        .setDescription('Look up by Roblox user ID instead')
        .setMinValue(1)
    );

const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9'
};

// Optional Roblox session cookie, used only for friends.roblox.com requests.
const ROBLOX_COOKIE = process.env.ROBLOX_COOKIE?.trim();
const ROBLOX_COOKIE_HEADER = ROBLOX_COOKIE
    ? /(?:^|;\s*)\.?ROBLOSECURITY=/.test(ROBLOX_COOKIE)
        ? ROBLOX_COOKIE
        : `.ROBLOSECURITY=${ROBLOX_COOKIE}`
    : null;

const ROBLOX_REFERER = 'https://www.roblox.com/';
const ROLIMONS_REFERER = 'https://www.rolimons.com/';
const ITEM_DETAILS_URL = 'https://www.rolimons.com/itemapi/itemdetails';

const execFileAsync = promisify(execFile);

const ACCENT = 0xd3d6f1;
const FLAGS = MessageFlags.IsComponentsV2;
const SELECT_TIMEOUT = 10 * 60 * 1000;
const SOCIAL_PER_PAGE = 5;

const PREMIUM_EMOJI = { id: '1500587708253474980', fallback: '✨' };
const OFFLINE_EMOJI = { id: '1503168093885825066', fallback: '⚫' };
const LEFT_EMOJI = { id: '1265476224742850633', fallback: '◀️' };
const RIGHT_EMOJI = { id: '1265476229876678768', fallback: '▶️' };
const DELETE_EMOJI = { id: '1317214464231079989', fallback: '🗑️' };
const WARDROBE_EMOJI = { id: '1453212009368649772', fallback: '👕' };

const OPTIONS = [
    { label: 'User Profile', value: 'profile', emojiId: '1453212001416253554', fallback: '👤' },
    { label: 'Avatar', value: 'avatar', emojiId: '1453212005283659818', fallback: '🖼️' },
    { label: 'Groups', value: 'groups', emojiId: '1453500700091875379', fallback: '👥' },
    { label: 'Games', value: 'games', emojiId: '1453560762370101498', fallback: '🎮' },
    { label: 'Currently Wearing', value: 'wearing', emojiId: WARDROBE_EMOJI.id, fallback: WARDROBE_EMOJI.fallback },
    { label: 'Friends', value: 'friends', emojiId: '1453813216416235642', fallback: '🤝' },
    { label: 'Followers', value: 'followers', emojiId: '1453822076652879974', fallback: '📥' },
    { label: 'Following', value: 'following', emojiId: '1453822083032420504', fallback: '📤' },
    { label: 'Rolimons', value: 'rolimons', emojiId: '1453934921293758464', fallback: '📊' }
];

export const VIEW_VALUES = new Set(OPTIONS.map(option => option.value));
export function isValidView(value) {
    return VIEW_VALUES.has(value);
}

const SOCIAL_LISTS = {
    friends: {
        title: 'Friends',
        countKey: 'friendCount',
        listKey: 'friends',
        indexKey: 'friendIndex',
        thumbnailsKey: 'friendThumbnails',
        action: 'friend'
    },
    followers: {
        title: 'Followers',
        countKey: 'followerCount',
        listKey: 'followers',
        indexKey: 'followerIndex',
        thumbnailsKey: 'followerThumbnails',
        action: 'follower'
    },
    following: {
        title: 'Following',
        countKey: 'followingCount',
        listKey: 'following',
        indexKey: 'followingIndex',
        thumbnailsKey: 'followingThumbnails',
        action: 'following'
    }
};

const SOCIAL_ACTION_VIEWS = Object.fromEntries(
    Object.entries(SOCIAL_LISTS).map(([view, config]) => [config.action, view])
);

export function isSocialView(value) {
    return Object.hasOwn(SOCIAL_LISTS, value);
}

export function socialActionView(action) {
    const prefix = String(action ?? '').split('-')[0];

    return SOCIAL_ACTION_VIEWS[prefix] ?? null;
}

function isFriendsUrl(url) {
    try {
        return new URL(url).hostname === 'friends.roblox.com';
    }
    catch {
        return false;
    }
}

function headersWithReferer(referer, url) {
    const headers = referer ? { ...HEADERS, Referer: referer } : { ...HEADERS };

    if (ROBLOX_COOKIE_HEADER && isFriendsUrl(url))
        headers.Cookie = ROBLOX_COOKIE_HEADER;

    return headers;
}

async function fetchBuffer(url, referer) {
    const response = await fetch(url, {
        headers: headersWithReferer(referer, url),
        signal: AbortSignal.timeout(20_000)
    });

    if (!response.ok)
        throw new Error(`HTTP ${response.status}`);

    return Buffer.from(await response.arrayBuffer());
}

async function curlBuffer(url, referer) {
    const headers = headersWithReferer(referer, url);
    const args = [
        '--silent',
        '--show-error',
        '--location',
        '--fail',
        '--max-time', '20',
        ...Object.entries(headers).flatMap(([name, value]) => [
            '--header', `${name}: ${value}`
        ]),
        url
    ];

    const { stdout } = await execFileAsync('curl', args, {
        encoding: 'buffer',
        maxBuffer: 16 * 1024 * 1024
    });

    return stdout;
}

async function requestBuffer(url, referer, preferCurl = false) {
    if (preferCurl)
        return curlBuffer(url, referer);

    try {
        return await fetchBuffer(url, referer);
    }
    catch {
        return curlBuffer(url, referer);
    }
}

async function requestJson(url, referer, options = {}) {
    const buffer = await requestBuffer(url, referer, options.preferCurl ?? false);
    return JSON.parse(buffer.toString('utf8'));
}

async function maybeJson(url, referer, options) {
    try {
        return await requestJson(url, referer, options);
    }
    catch {
        return null;
    }
}

async function fetchUsersByIds(userIds) {
    if (!userIds.length)
        return [];

    const response = await fetch('https://users.roblox.com/v1/users', {
        method: 'POST',
        headers: {
            ...HEADERS,
            'Content-Type': 'application/json',
            Referer: ROBLOX_REFERER
        },
        body: JSON.stringify({
            userIds,
            excludeBannedUsers: false
        }),
        signal: AbortSignal.timeout(20_000)
    });

    if (!response.ok)
        throw new Error(`HTTP ${response.status}`);

    const data = await response.json();

    return Array.isArray(data?.data) ? data.data : [];
}

async function hydrateUserNames(users) {
    const list = Array.isArray(users) ? users : [];
    const ids = list
        .filter(user => !user?.name || !user?.displayName)
        .map(user => Number(user?.id))
        .filter(id => Number.isInteger(id));

    if (!ids.length)
        return list;

    let details;

    try {
        details = await fetchUsersByIds([...new Set(ids)]);
    }
    catch {
        return list;
    }

    const byId = new Map(details.map(user => [Number(user?.id), user]));

    return list.map(user => {
        const info = byId.get(Number(user?.id));

        return {
            ...user,
            name: user?.name || info?.name || '',
            displayName: user?.displayName || info?.displayName || ''
        };
    });
}

async function fetchPresence(userId) {
    try {
        const response = await fetch('https://presence.roblox.com/v1/presence/users', {
            method: 'POST',
            headers: {
                ...HEADERS,
                'Content-Type': 'application/json',
                Referer: ROBLOX_REFERER
            },
            body: JSON.stringify({ userIds: [userId] }),
            signal: AbortSignal.timeout(15_000)
        });

        if (!response.ok)
            return null;

        return await response.json();
    }
    catch {
        return null;
    }
}

let itemDetailsPromise;

function getRolimonsItemDetails() {
    itemDetailsPromise ??= maybeJson(
        ITEM_DETAILS_URL,
        ROLIMONS_REFERER,
        { preferCurl: true }
    ).catch(() => {
        itemDetailsPromise = undefined;
        return null;
    });

    return itemDetailsPromise;
}

async function getRolimonsStats(rolimons) {
    const stats = { rap: 0, value: 0 };

    if (!rolimons || rolimons.playerPrivacyEnabled)
        return stats;

    const assets = rolimons.playerAssets ?? {};
    const ids = Object.keys(assets).map(Number).filter(Number.isInteger);

    if (!ids.length)
        return stats;

    const details = await getRolimonsItemDetails();

    if (!details?.success)
        return stats;

    for (const [id, uaids] of Object.entries(assets)) {
        const row = details.items?.[id] ?? details.assets?.[id];

        if (!Array.isArray(row))
            continue;

        const copies = Array.isArray(uaids) ? Math.max(1, uaids.length) : 1;
        const rap = Number(row[2]);
        const value = Number(row[3]);

        if (Number.isFinite(rap) && rap > 0)
            stats.rap += rap * copies;

        if (Number.isFinite(value) && value > 0)
            stats.value += value * copies;
    }

    return stats;
}

async function resolveUserId(interaction) {
    const byId = interaction.options.getInteger('userid');

    if (byId !== null) {
        if (!Number.isSafeInteger(byId) || byId <= 0)
            return null;

        return byId;
    }

    const input = interaction.options.getString('user')?.trim();

    if (!input)
        return null;

    const url = `https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(input)}&limit=10`;
    const result = await requestJson(url, ROBLOX_REFERER);
    const users = Array.isArray(result?.data) ? result.data : [];
    const query = input.toLowerCase();
    const exact = users.find(user =>
        String(user.name).toLowerCase() === query ||
        String(user.displayName).toLowerCase() === query
    );
    const match = exact ?? (users.length === 1 ? users[0] : null);

    return Number.isInteger(match?.id) ? match.id : null;
}

function settled(result) {
    return result.status === 'fulfilled' ? result.value : null;
}

function safeUrl(url) {
    return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null;
}

async function fetchGroupDetails(groupId) {
    const [details, info, icons] = await Promise.all([
        maybeJson(
            `https://groups.roblox.com/v2/groups?groupIds=${groupId}`,
            ROBLOX_REFERER
        ),
        maybeJson(
            `https://groups.roblox.com/v1/groups/${groupId}`,
            ROBLOX_REFERER
        ),
        maybeJson(
            `https://thumbnails.roblox.com/v1/groups/icons?groupIds=${groupId}&size=420x420&format=Png&isCircular=false`,
            ROBLOX_REFERER
        )
    ]);

    const group = details?.data?.[0] ?? {};
    const infoData = info ?? {};

    let ownerId = Number.isInteger(infoData.owner?.userId)
        ? infoData.owner.userId
        : null;

    if (ownerId === null && Number.isInteger(group.owner?.id))
        ownerId = group.owner.id;

    let ownerName = infoData.owner?.username ?? null;

    if (!ownerName && Number.isInteger(ownerId)) {
        const owner = await maybeJson(
            `https://users.roblox.com/v1/users/${ownerId}`,
            ROBLOX_REFERER
        );

        ownerName = owner?.name ?? null;
    }

    return {
        name: infoData.name ?? group.name ?? null,
        description: infoData.description ?? group.description ?? '',
        ownerId,
        ownerName,
        memberCount: infoData.memberCount ?? null,
        public: infoData.publicEntryAllowed ?? null,
        created: group.created ?? null,
        iconUrl: safeUrl(icons?.data?.[0]?.imageUrl)
    };
}

export async function ensureGroupDetails(state) {
    const entry = state?.data?.groups?.[state.groupIndex ?? 0];
    const groupId = entry?.group?.id;

    if (!Number.isInteger(groupId))
        return null;

    state.groupDetails ??= new Map();

    if (!state.groupDetails.has(groupId))
        state.groupDetails.set(groupId, await fetchGroupDetails(groupId));

    return state.groupDetails.get(groupId);
}

export function socialPageCount(state, view) {
    const config = SOCIAL_LISTS[view];

    if (!config)
        return 0;

    const users = state?.data?.[config.listKey] ?? [];

    return Math.ceil(users.length / SOCIAL_PER_PAGE);
}

export function paginateSocialList(state, view, action) {
    const config = SOCIAL_LISTS[view];
    const count = socialPageCount(state, view);

    if (!config || count <= 1)
        return count;

    const index = state[config.indexKey] ?? 0;

    if (String(action).endsWith('-prev'))
        state[config.indexKey] = Math.max(0, index - 1);
    else if (String(action).endsWith('-next'))
        state[config.indexKey] = Math.min(count - 1, index + 1);

    return count;
}

export async function ensureSocialDetails(state, view) {
    const config = SOCIAL_LISTS[view];

    if (!config)
        return;

    const users = state?.data?.[config.listKey] ?? [];
    const index = state[config.indexKey] ?? 0;
    const page = users.slice(
        index * SOCIAL_PER_PAGE,
        (index + 1) * SOCIAL_PER_PAGE
    );
    const ids = page
        .map(user => Number(user?.id))
        .filter(id => Number.isInteger(id));

    state[config.thumbnailsKey] ??= new Map();

    const cache = state[config.thumbnailsKey];
    const missing = ids.filter(id => !cache.has(id));

    if (!missing.length)
        return;

    const thumbnails = await maybeJson(
        `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${missing.join(',')}&size=150x150&format=Png&isCircular=false`,
        ROBLOX_REFERER
    );

    for (const thumbnail of thumbnails?.data ?? []) {
        const id = Number(thumbnail?.targetId);
        const url = safeUrl(thumbnail?.imageUrl);

        if (Number.isInteger(id) && url)
            cache.set(id, url);
    }
}

async function fetchProfileData(userId) {
    const user = await requestJson(
        `https://users.roblox.com/v1/users/${userId}`,
        ROBLOX_REFERER
    );

    const requests = {
        avatar: maybeJson(
            `https://thumbnails.roblox.com/v1/users/avatar?userIds=${userId}&size=420x420&format=Png&isCircular=false`,
            ROBLOX_REFERER
        ),
        avatarHeadshot: maybeJson(
            `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=420x420&format=Png&isCircular=false`,
            ROBLOX_REFERER
        ),
        avatarBust: maybeJson(
            `https://thumbnails.roblox.com/v1/users/avatar-bust?userIds=${userId}&size=420x420&format=Png&isCircular=false`,
            ROBLOX_REFERER
        ),
        friendCount: maybeJson(
            `https://friends.roblox.com/v1/users/${userId}/friends/count`,
            ROBLOX_REFERER
        ),
        followerCount: maybeJson(
            `https://friends.roblox.com/v1/users/${userId}/followers/count`,
            ROBLOX_REFERER
        ),
        followingCount: maybeJson(
            `https://friends.roblox.com/v1/users/${userId}/followings/count`,
            ROBLOX_REFERER
        ),
        primaryGroup: maybeJson(
            `https://groups.roblox.com/v1/users/${userId}/groups/primary/role`,
            ROBLOX_REFERER
        ),
        badges: maybeJson(
            `https://badges.roblox.com/v1/users/${userId}/badges?limit=100&sortOrder=Desc`,
            ROBLOX_REFERER
        ),
        usernameHistory: maybeJson(
            `https://users.roblox.com/v1/users/${userId}/username-history?limit=100&sortOrder=Asc`,
            ROBLOX_REFERER
        ),
        groups: maybeJson(
            `https://groups.roblox.com/v2/users/${userId}/groups/roles`,
            ROBLOX_REFERER
        ),
        games: maybeJson(
            `https://games.roblox.com/v2/users/${userId}/games?limit=10&sortOrder=Desc`,
            ROBLOX_REFERER
        ),
        wearing: maybeJson(
            `https://avatar.roblox.com/v1/users/${userId}/currently-wearing`,
            ROBLOX_REFERER
        ),
        avatarDetails: maybeJson(
            `https://avatar.roblox.com/v1/users/${userId}/avatar`,
            ROBLOX_REFERER
        ),
        friends: maybeJson(
            `https://friends.roblox.com/v1/users/${userId}/friends?limit=100`,
            ROBLOX_REFERER
        ),
        followers: maybeJson(
            `https://friends.roblox.com/v1/users/${userId}/followers?limit=100`,
            ROBLOX_REFERER
        ),
        following: maybeJson(
            `https://friends.roblox.com/v1/users/${userId}/followings?limit=100`,
            ROBLOX_REFERER
        ),
        rolimons: maybeJson(
            `https://api.rolimons.com/players/v1/playerassets/${userId}`,
            ROLIMONS_REFERER,
            { preferCurl: true }
        )
    };

    const keys = Object.keys(requests);
    const results = await Promise.allSettled(
        keys.map(key => requests[key])
    );
    const values = Object.fromEntries(
        keys.map((key, index) => [key, settled(results[index])])
    );

    const rolimons = values.rolimons;
    const rolimonsStats = await getRolimonsStats(rolimons);

    const avatarDetails = values.avatarDetails ?? null;
    const avatarAssets = Array.isArray(avatarDetails?.assets)
        ? avatarDetails.assets
        : [];

    const wearingIds = Array.isArray(values.wearing?.assetIds)
        ? values.wearing.assetIds
        : avatarAssets.map(asset => asset.id);

    let wearingItems;

    if (avatarAssets.length) {
        wearingItems = avatarAssets.map(asset => ({
            id: asset.id,
            name: asset.name,
            assetType: asset.assetType ?? null
        }));
    }
    else {
        const catalogIds = wearingIds.slice(0, 15);
        const wearingResults = await Promise.allSettled(catalogIds.map(assetId =>
            maybeJson(
                `https://catalog.roblox.com/v1/catalog/items/${assetId}/details?itemType=Asset`,
                ROBLOX_REFERER
            )
        ));

        wearingItems = wearingResults
            .map((result, index) => {
                const item = settled(result);
                return item?.name
                    ? { id: catalogIds[index], name: item.name, assetType: null }
                    : null;
            })
            .filter(Boolean);
    }

    const presence = rolimons?.presenceType == null
        ? await fetchPresence(userId)
        : null;

    const [friends, followers, following] = await Promise.all([
        hydrateUserNames(values.friends?.data ?? []),
        hydrateUserNames(values.followers?.data ?? []),
        hydrateUserNames(values.following?.data ?? [])
    ]);

    return {
        id: userId,
        user,
        avatarUrl: safeUrl(values.avatar?.data?.[0]?.imageUrl),
        avatarHeadshotUrl: safeUrl(values.avatarHeadshot?.data?.[0]?.imageUrl),
        avatarBustUrl: safeUrl(values.avatarBust?.data?.[0]?.imageUrl),
        friendCount: values.friendCount?.count ?? 0,
        followerCount: values.followerCount?.count ?? 0,
        followingCount: values.followingCount?.count ?? 0,
        primaryGroup: values.primaryGroup?.group ?? null,
        badges: values.badges?.data ?? [],
        usernameHistory: values.usernameHistory?.data ?? [],
        groups: values.groups?.data ?? [],
        games: values.games?.data ?? [],
        wearing: wearingIds,
        wearingItems,
        avatarDetails,
        friends,
        followers,
        following,
        rolimons,
        rolimonsStats,
        presence
    };
}

export function createSelectId(state, id = randomBytes(16).toString('hex')) {
    return state.client.bot.createId({
        id,
        module: 'robloxuser.js',
        state,
        userId: state.userId
    }, SELECT_TIMEOUT);
}

export function createButtonId(state, action, id = randomBytes(16).toString('hex')) {
    return state.client.bot.createId({
        id,
        module: 'robloxuser.js',
        state,
        userId: state.userId,
        action
    }, SELECT_TIMEOUT);
}

function emojiString(client, emoji, fallback) {
    const resolved = getEmoji(client, emoji.id, fallback);

    if (!resolved.id)
        return resolved.name;

    return `<${resolved.animated ? 'a' : ''}:${resolved.name}:${resolved.id}>`;
}

function formatNumber(value) {
    const number = Number(value);

    if (!Number.isFinite(number) || number <= 0)
        return '0';

    return Math.floor(number).toLocaleString('en-US');
}

function mdLink(text, url) {
    return `[${escapeMarkdown(String(text ?? 'Unknown'))}](<${url}>)`;
}

function formatCreated(value) {
    const time = Date.parse(value);

    if (!Number.isFinite(time))
        return 'Unknown';

    const seconds = Math.floor(time / 1000);
    return `<t:${seconds}:f> (<t:${seconds}:R>)`;
}

function formatDateOnly(value) {
    const time = Date.parse(value);

    if (!Number.isFinite(time))
        return 'Unknown';

    return `<t:${Math.floor(time / 1000)}:D>`;
}

function formatLastOnline(value) {
    const seconds = Number(value);

    if (!Number.isFinite(seconds) || seconds <= 0)
        return 'Unknown';

    return `<t:${Math.floor(seconds)}:D>`;
}

function statusText(state) {
    const data = state.data;
    const type = Number(
        data.rolimons?.presenceType ??
        data.presence?.userPresences?.[0]?.userPresenceType ??
        0
    );
    const label = ['Offline', 'Online', 'In Game', 'In Studio'][type] ?? 'Offline';
    const emoji = type === 0
        ? emojiString(state.client, OFFLINE_EMOJI, OFFLINE_EMOJI.fallback)
        : type === 1 ? '🟢' : type === 2 ? '🎮' : '🛠️';

    return `${label} ${emoji}`;
}

function inventoryText(data) {
    if (!data.rolimons)
        return 'Unknown';

    return data.rolimons.playerPrivacyEnabled ? 'Private' : 'Public';
}

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

function createSelectRow(state) {
    const select = new StringSelectMenuBuilder()
        .setCustomId(state.selectId)
        .setPlaceholder('View')
        .setMinValues(1)
        .setMaxValues(1)
        .addOptions(OPTIONS.map(option => ({
            label: option.label,
            value: option.value,
            default: option.value === state.view,
            emoji: getEmoji(state.client, option.emojiId, option.fallback)
        })));

    return new ActionRowBuilder().addComponents(select);
}

function createGroupPaginationRow(state) {
    const index = state.groupIndex ?? 0;
    const count = state.data.groups.length;

    return new ActionRowBuilder()
        .addComponents(
            new ButtonBuilder()
                .setCustomId(createButtonId(state, 'group-prev'))
                .setEmoji(getEmoji(state.client, LEFT_EMOJI.id, LEFT_EMOJI.fallback))
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(index <= 0),
            new ButtonBuilder()
                .setCustomId(createButtonId(state, 'group-page'))
                .setLabel(`${index + 1}/${count}`)
                .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
                .setCustomId(createButtonId(state, 'group-next'))
                .setEmoji(getEmoji(state.client, RIGHT_EMOJI.id, RIGHT_EMOJI.fallback))
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(index >= count - 1),
            new ButtonBuilder()
                .setCustomId(createButtonId(state, 'group-delete'))
                .setEmoji(getEmoji(state.client, DELETE_EMOJI.id, DELETE_EMOJI.fallback))
                .setStyle(ButtonStyle.Danger)
        );
}

function createSocialPaginationRow(state, view) {
    const config = SOCIAL_LISTS[view];
    const index = state[config.indexKey] ?? 0;
    const count = socialPageCount(state, view);
    const prefix = config.action;

    return new ActionRowBuilder()
        .addComponents(
            new ButtonBuilder()
                .setCustomId(createButtonId(state, `${prefix}-prev`))
                .setEmoji(getEmoji(state.client, LEFT_EMOJI.id, LEFT_EMOJI.fallback))
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(index <= 0),
            new ButtonBuilder()
                .setCustomId(createButtonId(state, `${prefix}-page`))
                .setLabel(`${index + 1}/${count}`)
                .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
                .setCustomId(createButtonId(state, `${prefix}-next`))
                .setEmoji(getEmoji(state.client, RIGHT_EMOJI.id, RIGHT_EMOJI.fallback))
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(index >= count - 1),
            new ButtonBuilder()
                .setCustomId(createButtonId(state, `${prefix}-delete`))
                .setEmoji(getEmoji(state.client, DELETE_EMOJI.id, DELETE_EMOJI.fallback))
                .setStyle(ButtonStyle.Danger)
        );
}

function createTemplateRow(state) {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(createButtonId(state, 'template'))
            .setLabel('Template')
            .setEmoji(getEmoji(state.client, WARDROBE_EMOJI.id, WARDROBE_EMOJI.fallback))
            .setStyle(ButtonStyle.Secondary)
    );
}

const BODY_PART_LABELS = {
    Head: 'Head',
    DynamicHead: 'Head',
    Face: 'Face',
    Torso: 'Torso',
    RightArm: 'Right Arm',
    LeftArm: 'Left Arm',
    RightLeg: 'Right Leg',
    LeftLeg: 'Left Leg'
};

const ANIMATION_TYPES = new Set([
    'ClimbAnimation',
    'FallAnimation',
    'IdleAnimation',
    'JumpAnimation',
    'RunAnimation',
    'SwimAnimation',
    'WalkAnimation'
]);

const SCALE_FIELDS = [
    ['height', 'height'],
    ['width', 'width'],
    ['head', 'head'],
    ['depth', 'depth'],
    ['proportion', 'proportion'],
    ['bodyType', 'bodyType']
];

const BODY_COLOR_FIELDS = [
    ['headColorId', 'Head'],
    ['torsoColorId', 'Torso'],
    ['leftArmColorId', 'Left Arm'],
    ['rightArmColorId', 'Right Arm'],
    ['leftLegColorId', 'Left Leg'],
    ['rightLegColorId', 'Right Leg']
];

function avatarParts(data) {
    const assets = Array.isArray(data.avatarDetails?.assets)
        ? data.avatarDetails.assets
        : data.wearingItems;

    const bodyParts = [];
    const animations = [];
    const items = [];

    for (const asset of assets) {
        const typeName = String(asset.assetType?.name ?? '');
        const label = BODY_PART_LABELS[typeName];

        if (label) {
            const index = bodyParts.findIndex(part => part.label === label);

            if (index === -1)
                bodyParts.push({ label, asset });
            else if (typeName === 'DynamicHead')
                bodyParts[index] = { label, asset };

            continue;
        }

        if (ANIMATION_TYPES.has(typeName)) {
            animations.push({
                label: typeName.replace(/Animation$/, '') || typeName,
                asset
            });

            continue;
        }

        items.push(asset);
    }

    return { bodyParts, animations, items };
}

function truncateLabel(value, limit) {
    const text = String(value ?? 'Unknown');

    return text.length > limit ? `${text.slice(0, limit - 3)}...` : text;
}

function assetLink(asset, limit) {
    return mdLink(
        truncateLabel(asset.name ?? 'Unknown item', limit),
        `https://www.roblox.com/catalog/${asset.id}`
    );
}

function formatScale(value) {
    const fixed = Number(value).toFixed(2);

    return fixed.endsWith('0') ? fixed.slice(0, -1) : fixed;
}

function bodyPartsSection(data, bodyParts) {
    const links = bodyParts.map(part => assetLink(part.asset, 30));

    return [
        `**Body Parts:** ${links.length ? links.join(', ') : 'None'}`,
        `**Scales:** ${scalesText(data.avatarDetails)}`
    ].join('\n');
}

function scalesText(avatar) {
    if (!avatar?.scales)
        return 'Unknown';

    const parts = [];

    for (const [key] of SCALE_FIELDS) {
        const value = Number(avatar.scales[key]);

        if (Number.isFinite(value))
            parts.push(`\`\`${key}\`\`: ${formatScale(value)}`);
    }

    return parts.length ? parts.join(', ') : 'Unknown';
}

function itemsSection(items) {
    const links = items.map(item => assetLink(item, 26));

    return `**Items:** ${links.length ? links.join(', ') : 'None'}`;
}

function bodyColorsSection(avatar) {
    const lines = ['**Body Colors:**'];

    if (!avatar?.bodyColors) {
        lines.push('Unknown');
        return lines.join('\n');
    }

    for (const [key, label] of BODY_COLOR_FIELDS) {
        const id = Number(avatar.bodyColors[key]);
        const color = BRICK_COLORS[id];

        lines.push(color
            ? `**${label}**: \`\`${color.hex}\`\` (${id})`
            : `**${label}**: Unknown${Number.isFinite(id) ? ` (${id})` : ''}`
        );
    }

    return lines.join('\n');
}

function animationsSection(avatar, animations) {
    const lines = [
        '**Animations:**',
        `**Animation Type**: ${avatar?.playerAvatarType
            ? escapeMarkdown(avatar.playerAvatarType)
            : 'Unknown'}`
    ];

    const emotes = Array.isArray(avatar?.emotes) ? [...avatar.emotes] : [];

    emotes.sort((left, right) =>
        Number(left.position ?? 0) - Number(right.position ?? 0)
    );

    const emoteLinks = emotes.map(emote => {
        const name = truncateLabel(emote.assetName ?? 'Emote', 15);

        return mdLink(
            `${name} (${emote.position ?? '?'})`,
            `https://roblox.com/catalog/${emote.assetId}`
        );
    });
    const animationLinks = animations.map(animation =>
        assetLink(animation.asset, 15)
    );

    lines.push(`**Emotes**: ${emoteLinks.length ? emoteLinks.join(', ') : 'None'}`);
    lines.push(`**Animations**: ${animationLinks.length ? animationLinks.join(', ') : 'None'}`);

    return lines.join('\n');
}

export function buildAvatarTemplate(state) {
    const data = state.data;
    const avatar = data.avatarDetails;
    const { bodyParts, animations, items } = avatarParts(data);
    const scales = SCALE_FIELDS
        .filter(([key]) => Number.isFinite(Number(avatar?.scales?.[key])))
        .map(([key]) => `${key}=${formatScale(avatar.scales[key])}`)
        .join(', ');
    const colors = BODY_COLOR_FIELDS
        .filter(([key]) => Number.isFinite(Number(avatar?.bodyColors?.[key])))
        .map(([key, label]) => `${label}=${Number(avatar.bodyColors[key])}`)
        .join(', ');

    const lines = [
        `@${data.user?.name ?? 'unknown'}`,
        `Rig: ${avatar?.playerAvatarType ?? 'Unknown'}`,
        `Scales: ${scales || 'Unknown'}`,
        `Body Colors: ${colors || 'Unknown'}`
    ];

    if (bodyParts.length) {
        lines.push(`Body Parts: ${bodyParts
            .map(part => `${part.label}=${part.asset.id}`)
            .join(', ')}`);
    }

    if (animations.length) {
        lines.push(`Animations: ${animations
            .map(animation => `${animation.label}=${animation.asset.id}`)
            .join(', ')}`);
    }

    if (items.length)
        lines.push(`Items: ${items.map(item => item.id).join(', ')}`);

    return lines.join('\n');
}

function buildWearingPage(state) {
    const data = state.data;
    const container = new ContainerBuilder()
        .setAccentColor(ACCENT);
    const avatar = data.avatarDetails;
    const { bodyParts, animations, items } = avatarParts(data);

    const displayName = escapeMarkdown(
        data.user?.displayName || data.user?.name || 'Unknown'
    );
    const username = escapeMarkdown(data.user?.name || 'unknown');
    const premium = data.rolimons?.premium
        ? ` ${emojiString(state.client, PREMIUM_EMOJI, PREMIUM_EMOJI.fallback)}`
        : '';

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            `**[${displayName} (@${username})${premium}](<https://roblox.com/users/${data.id}/profile>)**`
        )
    );

    container.addSeparatorComponents(separator());

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(bodyPartsSection(data, bodyParts))
    );

    container.addSeparatorComponents(separator());

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(itemsSection(items))
    );

    container.addSeparatorComponents(separator());

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(bodyColorsSection(avatar))
    );

    container.addSeparatorComponents(separator());

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(animationsSection(avatar, animations))
    );

    container.addActionRowComponents(createSelectRow(state));
    container.addActionRowComponents(createTemplateRow(state));

    return {
        components: [container],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

function buildViewText(state) {
    const data = state.data;

    switch (state.view) {
        case 'profile': {
            const description = String(data.user?.description ?? '').trim();

            return description
                ? `### About\n${escapeMarkdown(util.shorten(description, 1800))}`
                : '### About\nNo description set.';
        }

        case 'avatar':
            return data.avatarUrl
                ? `### Avatar\n[Open full-size avatar](<${data.avatarUrl}>)`
                : '### Avatar\nNo avatar available.';

        case 'games': {
            if (!data.games.length)
                return '### Games\nNo public games found.';

            const lines = data.games.slice(0, 10).map(game => {
                const placeId = game.rootPlaceId ?? game.id;

                return [
                    `-# ${mdLink(game.name ?? 'Unknown game', `https://www.roblox.com/games/${placeId}`)}`,
                    `-# ${formatNumber(game.playing)} playing • ${formatNumber(game.visits)} visits`
                ].join('\n');
            });

            return [`### Games (${formatNumber(data.games.length)})`, ...lines].join('\n');
        }

        case 'wearing': {
            if (!data.wearingItems.length)
                return '### Currently Wearing\nNo wearable items found.';

            const lines = data.wearingItems.slice(0, 15).map(item =>
                `-# ${mdLink(item.name, `https://www.roblox.com/catalog/${item.id}`)} (\`${item.id}\`)`
            );

            if (data.wearing.length > 15)
                lines.push('-# Showing the first 15 items.');

            return [
                `### Currently Wearing (${formatNumber(data.wearing.length)})`,
                ...lines
            ].join('\n');
        }

        default:
            return '';
    }
}

function buildSocialPage(state, view) {
    const config = SOCIAL_LISTS[view];
    const data = state.data;
    const container = new ContainerBuilder()
        .setAccentColor(ACCENT);

    const username = data.user?.name || 'unknown';
    const users = data[config.listKey] ?? [];
    const index = state[config.indexKey] ?? 0;
    const page = users.slice(
        index * SOCIAL_PER_PAGE,
        (index + 1) * SOCIAL_PER_PAGE
    );
    const count = data[config.countKey] || users.length;
    const thumbnails = state[config.thumbnailsKey];

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            `**${config.title} (${formatNumber(count)})** — [@${username}](https://roblox.com/users/${data.id}/profile)`
        )
    );

    container.addSeparatorComponents(separator());

    if (!page.length) {
        container.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '-# Roblox does not expose this list publicly.'
            )
        );
    }
    else {
        page.forEach((user, position) => {
            const userId = Number(user?.id);
            const displayName = user?.displayName || user?.name || 'Unknown user';
            const userName = user?.name || 'unknown';
            const text = new TextDisplayBuilder().setContent(
                `[${displayName}](https://roblox.com/users/${userId}/profile) @${userName}\n-# **\`${userId}\`**`
            );
            const thumbnail = thumbnails?.get(userId);

            if (thumbnail) {
                container.addSectionComponents(
                    new SectionBuilder()
                        .addTextDisplayComponents(text)
                        .setThumbnailAccessory(
                            new ThumbnailBuilder().setURL(thumbnail)
                        )
                );
            }
            else {
                container.addTextDisplayComponents(text);
            }

            if (position < page.length - 1)
                container.addSeparatorComponents(separator());
        });
    }

    container.addActionRowComponents(createSelectRow(state));

    if (socialPageCount(state, view) > 1)
        container.addActionRowComponents(createSocialPaginationRow(state, view));

    return {
        components: [container],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

function buildGroupsPage(state) {
    const data = state.data;
    const container = new ContainerBuilder()
        .setAccentColor(ACCENT);

    const index = state.groupIndex ?? 0;
    const entry = data.groups[index] ?? {};
    const group = entry.group ?? {};
    const role = entry.role ?? {};
    const details = state.groupDetails?.get(group.id) ?? {};

    const groupName = escapeMarkdown(
        details.name ?? group.name ?? 'Unknown group'
    );
    const username = escapeMarkdown(data.user?.name ?? 'unknown');
    const description = String(details.description ?? '').trim();

    const headerLines = [
        `**[${groupName}](https://www.roblox.com/groups/${group.id ?? ''}) **`,
        `${username}'s Joined Groups (${formatNumber(data.groups.length)})`
    ];

    if (description)
        headerLines.push(`-# ${escapeMarkdown(util.shorten(description, 500))}`);

    const header = new TextDisplayBuilder().setContent(headerLines.join('\n'));

    if (details.iconUrl) {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(header)
                .setThumbnailAccessory(
                    new ThumbnailBuilder().setURL(details.iconUrl)
                )
        );
    }
    else {
        container.addTextDisplayComponents(header);
    }

    container.addSeparatorComponents(separator());

    const ownerId = Number.isInteger(details.ownerId) ? details.ownerId : null;

    let ownerText = 'Unknown';

    if (details.ownerName) {
        ownerText = escapeMarkdown(details.ownerName);

        if (ownerId)
            ownerText = `[${ownerText}](https://www.roblox.com/users/${ownerId}/profile)`;
    }

    let publicText = 'Unknown';

    if (typeof details.public === 'boolean')
        publicText = details.public ? 'True' : 'False';

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent([
            `> **Owner:** ${ownerText} `,
            `> **Members:** ${formatNumber(details.memberCount ?? group.memberCount)}`,
            `> **Public:** ${publicText}`,
            `> **Group ID:** ${group.id ?? 'Unknown'}`,
            `> **Created:** ${formatDateOnly(details.created)}`
        ].join('\n'))
    );

    container.addSeparatorComponents(separator());

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent([
            `> **Role:** ${escapeMarkdown(role.name ?? 'Unknown')}`,
            `> **Rank:** ${Number.isInteger(role.rank) ? role.rank : 'Unknown'}`,
            `> **Role ID:** ${role.id ?? 'Unknown'}`
        ].join('\n'))
    );

    container.addActionRowComponents(createSelectRow(state));

    if (data.groups.length)
        container.addActionRowComponents(createGroupPaginationRow(state));

    return {
        components: [container],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

function buildAvatarPage(state) {
    const data = state.data;
    const container = new ContainerBuilder()
        .setAccentColor(ACCENT);

    const displayName = escapeMarkdown(
        data.user?.displayName || data.user?.name || 'Unknown'
    );
    const username = escapeMarkdown(data.user?.name || 'unknown');
    const premium = data.rolimons?.premium
        ? ` ${emojiString(state.client, PREMIUM_EMOJI, PREMIUM_EMOJI.fallback)}`
        : '';

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            `**[${displayName} (@${username})${premium}](<https://roblox.com/users/${data.id}/profile>)**`
        )
    );

    container.addSeparatorComponents(separator());

    const images = [
        { label: 'Full', url: data.avatarUrl },
        { label: 'Headshot', url: data.avatarHeadshotUrl },
        { label: 'Bust', url: data.avatarBustUrl }
    ].filter(image => image.url);

    if (images.length) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(...images.map(image =>
                new MediaGalleryItemBuilder()
                    .setURL(image.url)
                    .setDescription(image.label)
            ))
        );

        container.addActionRowComponents(
            new ActionRowBuilder().addComponents(...images.map(image =>
                new ButtonBuilder()
                    .setLabel(image.label)
                    .setStyle(ButtonStyle.Link)
                    .setURL(image.url)
            ))
        );
    }
    else {
        container.addTextDisplayComponents(
            new TextDisplayBuilder().setContent('No avatar available.')
        );
    }

    container.addActionRowComponents(createSelectRow(state));

    return {
        components: [container],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

function buildRolimonsPage(state) {
    const data = state.data;
    const container = new ContainerBuilder()
        .setAccentColor(ACCENT);

    const username = data.user?.name || 'unknown';
    const rolimonsUrl = `https://www.rolimons.com/player/${data.id}`;

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            `**Rolimons** — [@${username}](https://roblox.com/users/${data.id}/profile)`
        )
    );

    container.addSeparatorComponents(separator());

    if (!data.rolimons) {
        container.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                '-# Rolimons data is unavailable for this user.'
            )
        );
    }
    else {
        container.addTextDisplayComponents(
            new TextDisplayBuilder().setContent([
                `-# [Open Rolimons player page](${rolimonsUrl})`,
                `-# RAP: **${formatNumber(data.rolimonsStats.rap)}** • Value: **${formatNumber(data.rolimonsStats.value)}**`,
                `-# Premium: **${data.rolimons.premium ? 'Yes' : 'No'}**`,
                `-# Inventory: **${inventoryText(data)}**`,
                `-# Last online: **${formatLastOnline(data.rolimons.lastOnline)}**`
            ].join('\n'))
        );
    }

    container.addActionRowComponents(createSelectRow(state));

    return {
        components: [container],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

export function buildPage(state) {
    if (state.view === 'wearing')
        return buildWearingPage(state);

    if (state.view === 'avatar')
        return buildAvatarPage(state);

    if (state.view === 'rolimons')
        return buildRolimonsPage(state);

    if (isSocialView(state.view))
        return buildSocialPage(state, state.view);

    if (state.view === 'groups')
        return buildGroupsPage(state);

    const data = state.data;
    const container = new ContainerBuilder()
        .setAccentColor(ACCENT);

    const displayName = escapeMarkdown(
        data.user?.displayName || data.user?.name || 'Unknown'
    );
    const username = escapeMarkdown(data.user?.name || 'unknown');
    const premium = data.rolimons?.premium
        ? ` ${emojiString(state.client, PREMIUM_EMOJI, PREMIUM_EMOJI.fallback)}`
        : '';
    const rolimonsUrl = `https://www.rolimons.com/player/${data.id}`;

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent([
        `### [${displayName} (@${username})](<https://roblox.com/users/${data.id}/profile>)${premium}`,
        `-# [${formatNumber(data.friendCount)}](<https://roblox.com/users/${data.id}/friends>) friends • ` +
            `[${formatNumber(data.followerCount)}](<https://roblox.com/users/${data.id}/followers>) followers • ` +
            `[${formatNumber(data.followingCount)}](<https://roblox.com/users/${data.id}/following>) following`,
        `-# [${formatNumber(data.rolimonsStats.rap)}](<${rolimonsUrl}>) RAP • ` +
            `[${formatNumber(data.rolimonsStats.value)}](<${rolimonsUrl}>) Value`
    ].join('\n')));

    container.addSeparatorComponents(separator());

    const primaryGroup = data.primaryGroup;
    const groupLine = primaryGroup
        ? `-# Primary Group: ${mdLink(
            primaryGroup.name ?? 'Unknown group',
            `https://www.roblox.com/groups/${primaryGroup.id}`
        )} (\`${primaryGroup.id}\`)`
        : '-# Primary Group: **None**';

    const previousUsernames = data.usernameHistory
        .map(entry => entry.name)
        .filter(Boolean);
    const previousNamesLine = previousUsernames.length
        ? `-# Previous Usernames: ${previousUsernames
            .slice(0, 10)
            .map(name => `**${escapeMarkdown(name)}**`)
            .join(', ')}${previousUsernames.length > 10
            ? ` (+${formatNumber(previousUsernames.length - 10)} more)`
            : ''}`
        : '-# Previous Usernames: **None**';

    const detailText = new TextDisplayBuilder().setContent([
        `-# ID: **\`${data.id}\`**`,
        `-# Status: **${statusText(state)}**`,
        `-# Inventory: **${inventoryText(data)}**`,
        '-# Email Verified: **Unknown**',
        groupLine,
        '-# Language: **English (US) 🇺🇸**',
        previousNamesLine
    ].join('\n'));

    if (data.avatarUrl) {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(detailText)
                .setThumbnailAccessory(
                    new ThumbnailBuilder().setURL(data.avatarUrl)
                )
        );
    }
    else {
        container.addTextDisplayComponents(detailText);
    }

    container.addSeparatorComponents(separator());

    const badgeNames = data.badges
        .slice(0, 5)
        .map(badge => escapeMarkdown(badge.name ?? 'Badge'))
        .join(', ');
    const badgeLine = data.badges.length
        ? `-# Badges (${formatNumber(data.badges.length)}): ${badgeNames}`
        : '-# Badges (0): None';

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent([
        `-# Created: ${formatCreated(data.user?.created)}`,
        badgeLine,
        `-# Last Seen (Est.): ${formatLastOnline(data.rolimons?.lastOnline)}`
    ].join('\n')));

    if (state.view === 'avatar' && data.avatarUrl) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder().setURL(data.avatarUrl)
            )
        );
    }

    const viewText = buildViewText(state);

    if (viewText) {
        container.addSeparatorComponents(separator());
        container.addTextDisplayComponents(
            new TextDisplayBuilder().setContent(util.shorten(viewText, 1900))
        );
    }

    container.addActionRowComponents(createSelectRow(state));

    return {
        components: [container],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

function createNotice(text) {
    return {
        components: [
            new ContainerBuilder()
                .setAccentColor(ACCENT)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(text)
                )
        ],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

export async function execute(interaction) {
    let userId;

    try {
        userId = await resolveUserId(interaction);
    }
    catch (error) {
        console.error('Roblox username lookup failed:', error);

        return interaction.reply({
            content: '❌ Could not look up that Roblox user. Please try again.',
            flags: MessageFlags.Ephemeral
        });
    }

    if (!userId)
        return interaction.reply({
            content: '❌ Provide a Roblox `user` or `userid`.',
            flags: MessageFlags.Ephemeral
        });

    await interaction.deferReply({ flags: FLAGS });

    try {
        const data = await fetchProfileData(userId);
        const state = {
            client: interaction.client,
            userId: interaction.user.id,
            data,
            view: 'profile',
            groupIndex: 0,
            groupDetails: new Map(),
            friendIndex: 0,
            friendThumbnails: new Map(),
            followerIndex: 0,
            followerThumbnails: new Map(),
            followingIndex: 0,
            followingThumbnails: new Map(),
            selectId: null
        };

        state.selectId = createSelectId(state);
        await ensureGroupDetails(state);
        await interaction.editReply(buildPage(state));
    }
    catch (error) {
        console.error('Roblox user lookup failed:', error);
        await interaction.editReply(
            createNotice('❌ Could not load that Roblox user. Please try again.')
        );
    }
}
