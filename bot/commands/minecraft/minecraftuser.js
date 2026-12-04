import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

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
import sharp from 'sharp';

export const subcommand = subcommand => subcommand
    .setName('user')
    .setDescription('Look up a Minecraft player')
    .addStringOption(option => option
        .setName('username')
        .setDescription('Minecraft username to search for')
        .setMaxLength(16)
        .setRequired(true)
    );

const CRAFTY_URL = 'https://crafty.gg';
const NMSR_URL = 'https://nmsr.nickac.dev';
const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9'
};
const FLAGS = MessageFlags.IsComponentsV2;
const MAX_SKINS = 6;
const MAX_CAPES = 4;
const execFileAsync = promisify(execFile);

function capitalize(value) {
    return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function formatNumber(value) {
    return Number(value ?? 0).toLocaleString('en-US');
}

function dateLabel(value) {
    if (!value)
        return null;

    const date = new Date(value);

    if (Number.isNaN(date.getTime()))
        return null;

    return new Intl.DateTimeFormat('en-US', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(date);
}

function timestamp(value) {
    const date = Date.parse(value);

    if (!Number.isFinite(date))
        return null;

    return {
        relative: `<t:${Math.floor(date / 1000)}:R>`,
        full: `<t:${Math.floor(date / 1000)}:f>`
    };
}

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

async function requestWithCurl(url) {
    const args = [
        '--silent',
        '--show-error',
        '--location',
        '--max-time', '25',
        '--write-out', '\n%{http_code}'
    ];

    for (const [name, value] of Object.entries(HEADERS))
        args.push('--header', `${name}: ${value}`);

    args.push(url);

    const { stdout } = await execFileAsync('curl', args, {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024
    });
    const index = stdout.lastIndexOf('\n');

    return {
        status: Number(stdout.slice(index + 1)),
        text: stdout.slice(0, index)
    };
}

async function requestText(url) {
    try {
        const response = await fetch(url, {
            headers: HEADERS,
            signal: AbortSignal.timeout(25_000)
        });
        const text = await response.text();

        if (response.ok || response.status === 404)
            return { status: response.status, text };
    }
    catch { /* EMPTY */ }

    return requestWithCurl(url);
}

function extractProfile(html) {
    const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/g;

    for (const match of html.matchAll(pattern)) {
        const attributes = match[1];

        if (!/\btype="application\/json"/.test(attributes) || !/\bdata-sveltekit-fetched\b/.test(attributes))
            continue;

        try {
            const wrapper = JSON.parse(match[2]);

            if (!wrapper?.body)
                continue;

            const profile = JSON.parse(wrapper.body);

            if (profile?.uuid && profile?.username)
                return profile;
        }
        catch { /* EMPTY */ }
    }

    return null;
}

async function lookupProfile(username) {
    const url = `${CRAFTY_URL}/@${encodeURIComponent(username)}`;
    const { status, text } = await requestText(url);

    if (status === 404)
        return null;

    if (status < 200 || status >= 300)
        throw new Error(`Crafty responded with HTTP ${status}`);

    const profile = extractProfile(text);

    if (!profile)
        throw new Error('Crafty player data was not found on the page');

    return profile;
}

async function renderSkin(hash, slim, filename) {
    if (!hash)
        return null;

    const model = slim === true ? '?alex' : slim === false ? '?steve' : '';

    try {
        const response = await fetch(`${NMSR_URL}/fullbody/${encodeURIComponent(hash)}${model}`, {
            headers: {
                'User-Agent': HEADERS['User-Agent'],
                'Accept': 'image/png,image/*'
            },
            signal: AbortSignal.timeout(25_000)
        });

        if (!response.ok)
            throw new Error(`NMSR responded with HTTP ${response.status}`);

        const buffer = Buffer.from(await response.arrayBuffer());

        if (buffer.length < 8 || buffer[0] !== 0x89 || buffer[1] !== 0x50 || buffer[2] !== 0x4E || buffer[3] !== 0x47)
            throw new Error('NMSR did not return a PNG image');

        return new AttachmentBuilder(buffer, { name: filename });
    }
    catch (error) {
        console.error('Minecraft skin render failed:', error);
        return null;
    }
}

async function renderTexture(texture, filename) {
    if (!texture)
        return null;

    try {
        const buffer = Buffer.from(texture, 'base64');
        const image = await sharp(buffer)
            .resize(256, 256, {
                fit: 'contain',
                kernel: 'nearest',
                background: { r: 0, g: 0, b: 0, alpha: 0 }
            })
            .png()
            .toBuffer();

        return new AttachmentBuilder(image, { name: filename });
    }
    catch (error) {
        console.error('Minecraft texture render failed:', error);
        return null;
    }
}

async function buildGallery(entries) {
    const files = [];
    const gallery = new MediaGalleryBuilder();

    for (const entry of entries) {
        let attachment = entry.render
            ? await renderSkin(entry.hash, entry.slim, entry.filename)
            : null;

        if (!attachment)
            attachment = await renderTexture(entry.texture, entry.filename);

        if (!attachment)
            continue;

        files.push(attachment);
        gallery.addItems(
            new MediaGalleryItemBuilder()
                .setURL(`attachment://${entry.filename}`)
                .setDescription(entry.description)
        );
    }

    return { files, gallery };
}

async function buildProfileContainer(profile) {
    const usernames = (profile.usernames ?? []).filter(entry => entry.username);
    const currentUsername = usernames.find(entry =>
        entry.username.toLowerCase() === profile.username.toLowerCase()
    ) ?? usernames[0];
    const previousUsernames = usernames.filter(entry =>
        entry !== currentUsername && !entry.hidden
    );
    const lastChange = timestamp(currentUsername?.changed_at);
    const skins = profile.skins ?? [];
    const capes = [
        ...(profile.capes ?? []).map(cape => ({ cape, kind: 'cape' })),
        ...(profile.optifine_capes ?? []).map(cape => ({ cape, kind: 'optifine' }))
    ];
    const visibleSkins = skins.slice(0, MAX_SKINS);
    const visibleCapes = capes.slice(0, MAX_CAPES);

    const lastChangeLabel = lastChange
        ? `${lastChange.relative} · ${lastChange.full}`
        : Number(profile.name_changes) > 0 ? 'Unknown' : 'Never';

    const infoLines = [
        `**UUID:** \`${profile.uuid}\``,
        `**Username changes:** ${formatNumber(profile.name_changes)}`,
        `**Last username change:** ${lastChangeLabel}`,
        `**Skins:** ${formatNumber(skins.length)} · **Capes:** ${formatNumber(capes.length)}`
    ];

    if (previousUsernames.length) {
        const labels = previousUsernames.slice(0, 5).map(entry => {
            const label = dateLabel(entry.changed_at);

            return `**${escapeMarkdown(entry.username)}**${label ? ` (${label})` : ''}`;
        });

        infoLines.push(
            `**Previous usernames:** ${labels.join(', ')}`
            + (previousUsernames.length > 5 ? ` +${previousUsernames.length - 5} more` : '')
        );
    }
    else
        infoLines.push('**Previous usernames:** None');

    const skinEntries = visibleSkins.map((skin, index) => {
        const label = dateLabel(skin.created_at ?? skin.changed_at);

        return {
            render: true,
            hash: skin.hash,
            slim: skin.slim,
            texture: skin.texture,
            filename: `minecraft-skin-${index}.png`,
            description: index === 0
                ? 'Current skin'
                : `Past skin${label ? ` · ${label}` : ''}`
        };
    });
    const capeEntries = visibleCapes.map(({ cape, kind }, index) => ({
        texture: cape.texture,
        filename: `minecraft-cape-${index}.png`,
        description: `${kind === 'optifine' ? 'OptiFine cape' : escapeMarkdown(cape.name ?? 'Cape')}`
            + (cape.current ? ' (current)' : '')
    }));

    const skinsGallery = await buildGallery(skinEntries);
    const capesGallery = await buildGallery(capeEntries);

    const container = new ContainerBuilder()
        .setAccentColor(0x57A64E)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                [
                    `## ${escapeMarkdown(profile.username)}'s Minecraft Profile`,
                    `-# ${capitalize(profile.type) ?? 'Minecraft'} account`,
                    '',
                    ...infoLines
                ].join('\n')
            )
        )
        .addSeparatorComponents(separator());

    if (skinsGallery.files.length) {
        const hiddenSkins = skins.length - visibleSkins.length;

        container
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    `### Skins\n-# Showing ${visibleSkins.length} of ${formatNumber(skins.length)}`
                    + (hiddenSkins > 0 ? ` · ${hiddenSkins} more not shown` : '')
                )
            )
            .addMediaGalleryComponents(skinsGallery.gallery);
    }
    else
        container.addTextDisplayComponents(
            new TextDisplayBuilder().setContent('### Skins\nNo skins found.')
        );

    container.addSeparatorComponents(separator());

    if (capesGallery.files.length) {
        const hiddenCapes = capes.length - visibleCapes.length;

        container
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    `### Capes\n-# Showing ${visibleCapes.length} of ${formatNumber(capes.length)}`
                    + (hiddenCapes > 0 ? ` · ${hiddenCapes} more not shown` : '')
                )
            )
            .addMediaGalleryComponents(capesGallery.gallery);
    }
    else
        container.addTextDisplayComponents(
            new TextDisplayBuilder().setContent('### Capes\nNo capes found.')
        );

    container
        .addSeparatorComponents(separator())
        .addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setStyle(ButtonStyle.Link)
                    .setLabel('View on Crafty')
                    .setURL(`${CRAFTY_URL}/@${encodeURIComponent(profile.username)}`)
            )
        )
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('-# Data: crafty.gg')
        );

    return {
        container,
        files: [...skinsGallery.files, ...capesGallery.files]
    };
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
            content: '❌ Provide a Minecraft username.',
            flags: MessageFlags.Ephemeral
        });

    await interaction.deferReply({ flags: FLAGS });

    try {
        const profile = await lookupProfile(username);

        if (!profile)
            return interaction.editReply(createNotice(
                `❌ No Minecraft player found for **${escapedName}**.\n`
                + `-# The username **${escapedName}** appears to be available.`
            ));

        const { container, files } = await buildProfileContainer(profile);

        await interaction.editReply({
            components: [container],
            files,
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }
    catch (error) {
        console.error('Minecraft user lookup failed:', error);

        await interaction.editReply(createNotice(
            '❌ Could not look up that Minecraft player. Please try again.'
        ));
    }
}
