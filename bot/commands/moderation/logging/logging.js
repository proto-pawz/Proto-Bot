import {
    ApplicationIntegrationType,
    InteractionContextType,
    PermissionFlagsBits,
    SlashCommandBuilder
} from 'discord.js';

import {
    execute as executeMessages,
    subcommand as messagesSubcommand
} from './loggingmessages.js';

export const global = true;

export const data = new SlashCommandBuilder()
    .setName('logging')
    .setDescription('Configure moderation logging')
    .addSubcommand(messagesSubcommand)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setIntegrationTypes(
        ApplicationIntegrationType.GuildInstall
    )
    .setContexts(
        InteractionContextType.Guild
    );

export async function execute(interaction) {
    if (interaction.options.getSubcommand() === 'messages')
        return executeMessages(interaction);
}

export default { global, data, execute };
