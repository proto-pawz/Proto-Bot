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
    setServerLogChannel
} from '../../../database/logging.js';

export const subcommand = subcommand => subcommand
    .setName('server')
    .setDescription('Set the channel for server change logs')
    .addChannelOption(option => option
        .setName('channel')
        .setDescription('Channel to send server logs to')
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
        await setServerLogChannel(interaction.guildId, channel.id);

        return interaction.reply({
            components: [
                new ContainerBuilder()
                    .setAccentColor(ACCENT)
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent('## Server logging configured')
                    )
                    .addSeparatorComponents(separator())
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(
                            `**Channel:** ${channel}\n`
                            + '**Events:** Server changes (roles, channels, permissions, settings, and more)\n'
                            + '-# This setting applies to this server only.'
                        )
                    )
            ],
            flags: FLAGS,
            allowedMentions: { parse: [] }
        });
    }
    catch (error) {
        console.error('Failed to save server log channel:', error);

        return interaction.reply(notice('❌ Could not save the logging channel. Please try again.'));
    }
}

export default { subcommand, execute };
