import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    MessageFlags,
    SeparatorBuilder,
    SeparatorSpacingSize,
    TextDisplayBuilder,
    escapeMarkdown
} from 'discord.js';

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

function buildProfileContainer(name, stats) {
    const { totals, modes } = aggregateStats(stats.groupedStats);
    const season = currentSeason(stats.seasonLevels);
    const deaths = Math.max(0, totals.matches - totals.wins);
    const kd = deaths > 0 ? totals.kills / deaths : null;
    const winRate = totals.matches > 0 ? totals.wins / totals.matches * 100 : null;
    const playtime = Math.round(totals.minutes / 60);
    const profileUrl = `${PROFILE_URL}/${encodeURIComponent(name)}/matchmaking/overview`;

    const statLines = [
        `**Matches:** ${formatNumber(totals.matches)} · `
            + `**Wins:** ${formatNumber(totals.wins)} · `
            + `**Win Rate:** ${winRate === null ? '—' : `${formatDecimal(winRate, 1)}%`}`,
        `**Kills:** ${formatNumber(totals.kills)} · `
            + `**K/D:** ${formatDecimal(kd)} · `
            + `**Score:** ${formatNumber(totals.score)}`,
        `**Playtime:** ${formatNumber(playtime)} hours · `
            + '**Current Season:** '
            + (season ? `Season ${season.season} · Level ${formatNumber(season.level)}` : '—'),
        '**Last Match:** '
            + (totals.lastPlayed ? `<t:${Math.floor(totals.lastPlayed / 1000)}:R>` : '—')
    ];

    const modeLines = MODES
        .map(mode => ({ mode, stats: modes[mode] }))
        .filter(({ stats }) => stats.matches > 0)
        .map(({ mode, stats }) => {
            const rate = stats.matches > 0 ? stats.wins / stats.matches * 100 : 0;

            return `**${modeLabel(mode)}** · ${formatNumber(stats.wins)} wins / `
                + `${formatNumber(stats.matches)} matches (${formatDecimal(rate, 1)}%)`;
        });

    const container = new ContainerBuilder()
        .setAccentColor(ACCENT_COLOR)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `## Fortnite Stats — ${escapeMarkdown(name)}\n`
                + '-# Lifetime Battle Royale stats'
            )
        )
        .addSeparatorComponents(separator())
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

    return container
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

        await interaction.editReply({
            components: [buildProfileContainer(account.name, stats)],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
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
