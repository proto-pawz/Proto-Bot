import {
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

export const name = Events.MessageUpdate;

const FLAGS = MessageFlags.IsComponentsV2;
const ACCENT = 0xF0B232;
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

function jumpLink(message) {
    return `https://discord.com/channels/${message.guildId}/${message.channelId}/${message.id}`;
}

export async function execute(oldMessage, newMessage) {
    const message = newMessage.partial ? await newMessage.fetch().catch(() => null) : newMessage;

    if (!message?.guildId || message.author?.bot)
        return;

    const oldContent = oldMessage.partial ? null : oldMessage.content;
    const newContent = message.content;

    if (oldContent === newContent)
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

    const author = message.author;
    const authorLabel = author
        ? `${author} (${escapeMarkdown(author.tag)})`
        : 'Unknown user';
    const before = oldContent === null ? '_Unavailable (message was not cached)_' : clean(oldContent);
    const after = clean(newContent);

    const container = new ContainerBuilder()
        .setAccentColor(ACCENT)
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent('## Message edited')
        )
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `**Author:** ${authorLabel}\n`
                + `**Channel:** <#${message.channelId}>\n`
                + `**Message ID:** \`${message.id}\`\n`
                + `**Time:** <t:${Math.floor(Date.now() / 1000)}:F>\n`
                + `**Jump:** [Open message](${jumpLink(message)})`
            )
        )
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`### Before\n${before}`)
        )
        .addSeparatorComponents(separator())
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`### After\n${after}`)
        );

    try {
        await channel.send({
            components: [container],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }
    catch (error) {
        console.error('Failed to send message edit log:', error);
    }
}
