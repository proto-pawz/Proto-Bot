import {
    ActionRowBuilder,
    AttachmentBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    MediaGalleryBuilder,
    MediaGalleryItemBuilder,
    MessageFlags,
    SeparatorBuilder,
    SeparatorSpacingSize,
    TextDisplayBuilder,
    escapeMarkdown
} from 'discord.js';
import { renderDashboard } from './fortnitedashboard.js';

export const subcommand = subcommand => subcommand
    .setName('profile')
    .setDescription('Look up a Fortnite player\'s lifetime stats')
    .addStringOption(option => option
        .setName('username')
        .setDescription('Epic Games username to search for')
        .setMaxLength(32)
        .setRequired(true)
    );

const API_BASE = 'https://fnapi.osirion.gg';
const PROFILE_URL = 'https://fortnitetracker.com/fortnite/profile/epic';
const HEADERS = {
    'Accept': 'application/json',
    'User-Agent': 'ProtoBot (https://github.com/proto-pawz/Proto-Bot)'
};
const ACCENT_COLOR = 0x9D4DFF;
const FLAGS = MessageFlags.IsComponentsV2;
const DASHBOARD_FILE = 'fortnite-dashboard.png';
const MODES = ['solo', 'duo', 'squad', 'trio'];
const NUMBER_FORMAT = new Intl.NumberFormat('en-US');

function toNumber(value) {
    const number = Number(value);

    return Number.isFinite(number) ? number : 0;
}

function formatNumber(value) {
    return NUMBER_FORMAT.format(Math.round(toNumber(value)));
}

function formatDecimal(value, digits = 2) {
    return Number.isFinite(value) ? value.toFixed(digits) : '—';
}

function modeLabel(mode) {
    return mode.charAt(0).toUpperCase() + mode.slice(1);
}

function emptyTotals() {
    return {
        matches: 0,
        wins: 0,
        kills: 0,
        score: 0,
        minutes: 0,
        lastPlayed: null
    };
}

function addStats(total, stat) {
    total.matches += toNumber(stat.matchesplayed);
    total.wins += toNumber(stat.placetop1);
    total.kills += toNumber(stat.kills);
    total.score += toNumber(stat.score);
    total.minutes += toNumber(stat.minutesplayed);

    const lastPlayed = Date.parse(stat.lastmodified);

    if (Number.isFinite(lastPlayed))
        total.lastPlayed = Math.max(total.lastPlayed ?? 0, lastPlayed);
}

function aggregateStats(groupedStats) {
    const totals = emptyTotals();
    const modes = Object.fromEntries(MODES.map(mode => [mode, emptyTotals()]));

    for (const inputStats of Object.values(groupedStats ?? {})) {
        for (const [mode, stat] of Object.entries(inputStats ?? {})) {
            if (!stat || typeof stat !== 'object')
                continue;

            addStats(totals, stat);

            if (modes[mode])
                addStats(modes[mode], stat);
        }
    }

    return { totals, modes };
}

function currentSeason(seasonLevels) {
    return [...(seasonLevels ?? [])]
        .filter(season => Number.isFinite(Number(season.season)))
        .sort((a, b) => Number(b.season) - Number(a.season))
        .at(0);
}

async function fetchJson(url) {
    const response = await fetch(url, {
        headers: HEADERS,
        signal: AbortSignal.timeout(20000)
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        const error = new Error(
            data.errorMessage ?? `Request failed with status ${response.status}`
        );

        error.code = data.errorCode ?? `HTTP_${response.status}`;
        throw error;
    }

    return data;
}

async function lookupAccount(username) {
    const url = new URL(`${API_BASE}/v1/accounts/lookup-by-display-name`);

    url.searchParams.set('displayName', username);
    url.searchParams.set('platform', 'epic');

    const data = await fetchJson(url);
    const account = data.accounts?.find(entry => entry.accountDetails?.epic)
        ?? data.accounts?.[0];

    if (!account?.accountId)
        throw Object.assign(new Error('Account not found'), { code: 'NOT_FOUND' });

    return {
        id: account.accountId,
        name: account.accountDetails?.epic ?? username
    };
}

async function fetchStats(accountId) {
    const url = new URL(`${API_BASE}/v1/stats/account`);

    url.searchParams.set('accountId', accountId);
    url.searchParams.set('timeframe', 'lifetime');

    return fetchJson(url);
}

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

function summarize(stats) {
    const deaths = stats.matches - stats.wins;
    const average = value => stats.matches ? formatDecimal(value / stats.matches, 1) : '—';

    return {
        matches: formatNumber(stats.matches),
        wins: formatNumber(stats.wins),
        kills: formatNumber(stats.kills),
        kd: deaths > 0 ? formatDecimal(stats.kills / deaths) : '—',
        winRate: stats.matches ? `${average(stats.wins * 100)}%` : '—',
        score: formatNumber(stats.score),
        hours: formatNumber(stats.minutes / 60),
        killsPerMatch: average(stats.kills),
        minutesPerMatch: average(stats.minutes)
    };
}

async function buildProfileReply(name, stats) {
    const { totals, modes } = aggregateStats(stats.groupedStats);
    const season = currentSeason(stats.seasonLevels);
    const overall = summarize(totals);
    const seasonLabel = season ? `Season ${Number(season.season)} · Level ${formatNumber(season.level)}` : '—';
    const rows = MODES.filter(mode => modes[mode].matches > 0).map(mode => ({
        label: modeLabel(mode),
        share: modes[mode].matches / totals.matches,
        ...summarize(modes[mode])
    }));
    const profileUrl = `${PROFILE_URL}/${encodeURIComponent(name)}/matchmaking/overview`;

    const statLines = [
        `**Matches:** ${overall.matches} · **Wins:** ${overall.wins} · **Win Rate:** ${overall.winRate}`,
        `**Kills:** ${overall.kills} · **K/D:** ${overall.kd} · **Score:** ${overall.score}`,
        `**Playtime:** ${overall.hours} hours · **Current Season:** ${seasonLabel}`,
        '**Last Match:** '
            + (totals.lastPlayed ? `<t:${Math.floor(totals.lastPlayed / 1000)}:R>` : '—')
    ];

    const modeLines = rows.map(row =>
        `**${row.label}** · ${row.wins} wins / ${row.matches} matches (${row.winRate})`
    );

    const container = new ContainerBuilder()
        .setAccentColor(ACCENT_COLOR)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `## Fortnite Stats — ${escapeMarkdown(name)}\n`
                + '-# Lifetime Battle Royale stats'
            )
        );

    const files = [];

    try {
        const image = await renderDashboard(name, overall, rows, seasonLabel, totals.lastPlayed);

        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems(
                new MediaGalleryItemBuilder()
                    .setURL(`attachment://${DASHBOARD_FILE}`)
                    .setDescription(`Lifetime Fortnite stats and mode breakdown for ${name}`)
            )
        );
        files.push(new AttachmentBuilder(image, { name: DASHBOARD_FILE }));
    }
    catch (error) {
        console.error('Fortnite dashboard rendering failed:', error);
    }

    container.addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(statLines.join('\n'))
        );

    if (modeLines.length)
        container
            .addSeparatorComponents(separator())
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    `### Modes\n${modeLines.join('\n')}`
                )
            );

    container
        .addSeparatorComponents(separator())
        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setStyle(ButtonStyle.Link)
                    .setLabel('View on Fortnite Tracker')
                    .setURL(profileUrl)
            )
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('-# Data: Osirion Fortnite API')
        );

    return { components: [container], files, flags: FLAGS, allowedMentions: { parse: [] } };
}

function createNotice(content) {
    return {
        components: [
            new ContainerBuilder()
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(content)
                )
        ],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

export async function execute(interaction) {
    const username = interaction.options.getString('username', true).trim();
    const escapedName = escapeMarkdown(username);

    if (!username)
        return interaction.reply({
            content: '❌ Provide an Epic Games username.',
            flags: MessageFlags.Ephemeral
        });

    await interaction.deferReply({ flags: FLAGS });

    try {
        const account = await lookupAccount(username);
        const stats = await fetchStats(account.id);

        await interaction.editReply(await buildProfileReply(account.name, stats));
    }
    catch (error) {
        console.error('Fortnite profile lookup failed:', error);

        await interaction.editReply(createNotice(
            error?.code === 'NOT_FOUND'
                ? `❌ No Epic Games account found for **${escapedName}**.`
                : '❌ Could not load those Fortnite stats. Please try again.'
        ));
    }
}
