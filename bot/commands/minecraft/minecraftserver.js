import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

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
    .setName('server')
    .setDescription('Check a Minecraft server\'s status')
    .addStringOption(option => option
        .setName('address')
        .setDescription('Server IP or hostname, optionally with a port')
        .setMaxLength(255)
        .setRequired(true)
    );

const MC_SRV_STAT_URL = 'https://api.mcsrvstat.us/3';
const MC_STATUS_URL = 'https://api.mcstatus.io/v2/status/java';
const HEADERS = {
    'User-Agent': 'ProtoBot (https://github.com/proto-pawz/Proto-Bot)',
    'Accept': 'application/json'
};
const FLAGS = MessageFlags.IsComponentsV2;
const execFileAsync = promisify(execFile);

function formatNumber(value) {
    return Number(value ?? 0).toLocaleString('en-US');
}

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

function protocolLabel(name, version) {
    if (name && version)
        return `${name} (#${version})`;

    if (name)
        return name;

    if (version)
        return `#${version}`;

    return null;
}

function cleanMotd(value) {
    const text = Array.isArray(value) ? value.join('\n') : value;

    return typeof text === 'string' && text.trim()
        ? text.trim().slice(0, 500)
        : null;
}

async function requestWithCurl(url) {
    const { stdout } = await execFileAsync('curl', [
        '--silent',
        '--show-error',
        '--location',
        '--max-time', '25',
        '--user-agent', HEADERS['User-Agent'],
        '--header', `Accept: ${HEADERS.Accept}`,
        url
    ], {
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024
    });

    return stdout;
}

async function requestJson(url) {
    try {
        const response = await fetch(url, {
            headers: HEADERS,
            signal: AbortSignal.timeout(25_000)
        });
        const text = await response.text();

        if (response.ok)
            return JSON.parse(text);

        if (![403, 429, 503].includes(response.status))
            throw new Error(`Request failed with HTTP ${response.status}`);
    }
    catch (error) {
        if (error?.message?.startsWith('Request failed with HTTP'))
            throw error;
    }

    return JSON.parse(await requestWithCurl(url));
}

function normalizeMcsrvstat(data, address) {
    const hasIp = data.online || (data.debug?.dns?.records?.length ?? 0) > 0;

    return {
        online: Boolean(data.online),
        hostname: data.hostname ?? address,
        ip: hasIp ? data.ip ?? null : null,
        port: hasIp ? data.port ?? null : null,
        version: data.version ?? null,
        protocol: protocolLabel(data.protocol?.name, data.protocol?.version),
        players: data.players
            ? { online: data.players.online ?? 0, max: data.players.max ?? 0 }
            : null,
        query: typeof data.debug?.query === 'boolean' ? data.debug.query : null,
        eulaBlocked: Boolean(data.eula_blocked),
        motd: cleanMotd(data.motd?.clean),
        source: 'mcsrvstat.us'
    };
}

function normalizeMcstatus(data, address) {
    return {
        online: Boolean(data.online),
        hostname: data.host ?? address,
        ip: data.ip_address ?? null,
        port: data.port ?? null,
        version: data.version?.name_clean ?? data.version?.name_raw ?? null,
        protocol: protocolLabel(data.version?.name_clean, data.version?.protocol),
        players: data.players
            ? { online: data.players.online ?? 0, max: data.players.max ?? 0 }
            : null,
        query: null,
        eulaBlocked: Boolean(data.eula_blocked),
        motd: cleanMotd(data.motd?.clean),
        source: 'mcstatus.io'
    };
}

async function lookupServer(address) {
    const encoded = encodeURIComponent(address);

    try {
        const data = await requestJson(`${MC_SRV_STAT_URL}/${encoded}`);

        return normalizeMcsrvstat(data, address);
    }
    catch (error) {
        console.error('mcsrvstat.us lookup failed, trying mcstatus.io:', error);

        const data = await requestJson(`${MC_STATUS_URL}/${encoded}`);

        return normalizeMcstatus(data, address);
    }
}

function buildServerContainer(address, data) {
    const players = data.players
        ? `${formatNumber(data.players.online)} / ${formatNumber(data.players.max)}`
        : '—';
    const details = [
        `**Status:** ${data.online ? 'Online' : 'Offline'}`,
        `**Hostname:** ${escapeMarkdown(data.hostname ?? address)}`,
        `**IP address:** ${data.ip ? `${data.ip}${data.port ? `:${data.port}` : ''}` : '—'}`,
        `**Query:** ${data.query === null ? 'Unknown' : data.query ? 'Enabled' : 'Disabled'}`,
        `**Blocked by Mojang:** ${data.eulaBlocked ? 'Yes' : 'No'}`,
        `**Protocol version:** ${data.protocol ?? '—'}`,
        `**Version:** ${data.version ?? '—'}`,
        `**Players:** ${players}`
    ];

    const container = new ContainerBuilder()
        .setAccentColor(data.online ? 0x57A64E : 0xDB4437)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                [
                    '## Minecraft Server Status',
                    `### ${escapeMarkdown(address)}`,
                    '',
                    ...details
                ].join('\n')
            )
        );

    if (data.motd) {
        container
            .addSeparatorComponents(separator())
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`### MOTD\n${data.motd}`)
            );
    }

    return container
        .addSeparatorComponents(separator())
        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setStyle(ButtonStyle.Link)
                    .setLabel('View on mcsrvstat.us')
                    .setURL(`https://mcsrvstat.us/server/${encodeURIComponent(address)}`)
            )
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`-# Data: ${data.source}`)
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
    const address = interaction.options.getString('address', true).trim();

    if (!address)
        return interaction.reply({
            content: '❌ Provide a server address.',
            flags: MessageFlags.Ephemeral
        });

    await interaction.deferReply({ flags: FLAGS });

    try {
        const data = await lookupServer(address);

        await interaction.editReply({
            components: [buildServerContainer(address, data)],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }
    catch (error) {
        console.error('Minecraft server lookup failed:', error);

        await interaction.editReply(createNotice(
            '❌ Could not check that Minecraft server. Check the address and try again.'
        ));
    }
}
