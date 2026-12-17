import {
    ChannelType,
    ContainerBuilder,
    MessageFlags,
    SeparatorBuilder,
    SeparatorSpacingSize,
    TextDisplayBuilder
} from 'discord.js';

import {
    isDatabaseConfigured,
    setMessageLogChannel
} from '../../../database/logging.js';

export const subcommand = subcommand => subcommand
    .setName('messages')
    .setDescription('Set the channel for message edit and delete logs')
    .addChannelOption(option => option
        .setName('channel')
        .setDescription('Channel to send message logs to')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true)
    );

const FLAGS = MessageFlags.Ephemeral | MessageFlags.IsComponentsV2;
const ACCENT = 0x2B2D31;

function notice(content) {
    return {
        components: [
            new ContainerBuilder()
                .setAccentColor(ACCENT)
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent(content)
                )
        ],
        flags: FLAGS,
        allowedMentions: { parse: [] }
    };
}

function separator() {
    return new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small);
}

export async function execute(interaction) {
    const channel = interaction.options.getChannel('channel', true);
    const permissions = channel.permissionsFor(interaction.client.user);

    if (!permissions?.has(['ViewChannel', 'SendMessages', 'EmbedLinks'])) {
        return interaction.reply(notice(
            `❌ I need **View Channel**, **Send Messages**, and **Embed Links** in ${channel}.`
        ));
    }

    if (!isDatabaseConfigured())
        return interaction.reply(notice('❌ Database is not configured. Set `POSTGRES_URL` to use logging.'));

    try {
        await setMessageLogChannel(interaction.guildId, channel.id);

        return interaction.reply({
            components: [
                new ContainerBuilder()
                    .setAccentColor(ACCENT)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent('## Message logging configured')
                    )
                    .addSeparatorComponents(separator())
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(
                            `**Channel:** ${channel}\n`
                            + '**Events:** Message edits and deletions\n'
                            + '-# This setting applies to this server only.'
                        )
                    )
            ],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }
    catch (error) {
        console.error('Failed to save message log channel:', error);

        return interaction.reply(notice('❌ Could not save the logging channel. Please try again.'));
    }
}

export default { subcommand, execute };
