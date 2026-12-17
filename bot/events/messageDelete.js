import {
    AuditLogEvent,
    ContainerBuilder,
    Events,
    MessageFlags,
    SeparatorBuilder,
    SeparatorSpacingSize,
    TextDisplayBuilder,
    escapeMarkdown
} from 'discord.js';

import {
    getMessageLogChannel,
    isDatabaseConfigured
} from '../database/logging.js';

export const name = Events.MessageDelete;

const FLAGS = MessageFlags.IsComponentsV2;
const ACCENT = 0xED4245;
const MAX = 1000;

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

function clean(value) {
    const text = String(value ?? '').trim();

    if (!text)
        return '_No text content_';

    const escaped = escapeMarkdown(text, {
        heading: true,
        maskedLink: true,
        numberedList: true,
        bulletedList: true
    });

    return escaped.length > MAX ? `${escaped.slice(0, MAX - 1)}…` : escaped;
}

async function findDeleter(message) {
    if (!message.guild?.members.me?.permissions.has('ViewAuditLog'))
        return null;

    const logs = await message.guild.fetchAuditLogs({
        type: AuditLogEvent.MessageDelete,
        limit: 6
    }).catch(() => null);

    const entry = logs?.entries.find(entry =>
        entry.target?.id === message.author?.id
        && entry.extra?.channel?.id === message.channelId
        && Date.now() - entry.createdTimestamp < 15_000
    );

    return entry?.executor ?? null;
}

export async function execute(message) {
    if (!message.guildId || message.author?.bot)
        return;

    if (!isDatabaseConfigured())
        return;

    let channelId;

    try {
        channelId = await getMessageLogChannel(message.guildId);
    }
    catch (error) {
        console.error('Failed to load message log channel:', error);
        return;
    }

    if (!channelId)
        return;

    const channel = message.guild.channels.cache.get(channelId)
        ?? await message.guild.channels.fetch(channelId).catch(() => null);

    if (!channel?.isTextBased())
        return;

    const author = message.partial ? null : message.author;
    const authorLabel = author
        ? `${author} (${escapeMarkdown(author.tag)})`
        : 'Unknown user';
    const content = message.partial ? '_Unavailable (message was not cached)_' : clean(message.content);
    const attachments = !message.partial && message.attachments?.size
        ? [...message.attachments.values()].map(a => a.url).join('\n')
        : null;
    const deleter = await findDeleter(message);

    const lines = [
        `**Author:** ${authorLabel}`,
        `**Channel:** <#${message.channelId}>`,
        `**Message ID:** \`${message.id}\``,
        `**Deleted:** <t:${Math.floor(Date.now() / 1000)}:F>`
    ];

    if (deleter && deleter.id !== author?.id)
        lines.push(`**Deleted by (audit log):** ${deleter} (${escapeMarkdown(deleter.tag)})`);

    const container = new ContainerBuilder()
        .setAccentColor(ACCENT)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('## Message deleted')
        )
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(lines.join('\n'))
        )
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`### Content\n${content}`)
        );

    if (attachments)
        container
            .addSeparatorComponents(separator())
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(`### Attachments\n${clean(attachments)}`)
            );

    try {
        await channel.send({
            components: [container],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }
    catch (error) {
        console.error('Failed to send message delete log:', error);
    }
}
